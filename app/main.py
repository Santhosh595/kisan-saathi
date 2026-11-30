"""Kisan Saathi - FastAPI backend.

Voice-first selling assistant for small farmers. Demo slice: Karnataka/tomato,
Uttar Pradesh/wheat, Maharashtra/onion. Registries live in data/*.json; one core
flow, no database, no API keys required (demo mode).

Keys are read from environment variables, server-side only. They are never sent
to the browser, never logged, and no audio or transcripts are stored.
"""
from __future__ import annotations

import shutil
import subprocess
import time
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, Form, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import integrations, knowledge, parsing, recommend, voice

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = integrations.data_dir()

APP_TITLE = "Kisan Saathi"
VERSION = "1.0.0"
DEFAULT_PLACE = "Kolar"
HELPLINE = knowledge.HELPLINE
DISCLAIMER = knowledge.DISCLAIMER
DEMO_MODE_MESSAGE = "API key not set, running in demo mode"

RATE_LIMIT_PER_MINUTE = 120
_rate_buckets: dict[str, list[float]] = defaultdict(list)

app = FastAPI(title=APP_TITLE, version=VERSION)

# ------------------------------------------------------------ load data (JSON files, no DB)
def _load_json(filename: str):
    import json
    with open(DATA_DIR / filename, encoding="utf-8") as f:
        return json.load(f)


SYNONYMS = parsing.load_synonyms(DATA_DIR)
KB = knowledge.load_knowledge_base(DATA_DIR)
STATES = _load_json("states.json").get("states", [])
CROPS = _load_json("crops.json").get("crops", [])
CROP_BY_NAME = {str(c.get("name", "")).lower(): c for c in CROPS}
try:
    _sample = integrations.load_sample_prices()
    _sample_mandis = [m.get("mandi") for m in _sample.get("mandis", []) if m.get("mandi")]
except Exception:
    _sample_mandis = []
_all_mandis = [m for s in STATES for d in s.get("districts", []) for m in d.get("mandis", [])]
CANONICAL_MANDIS = sorted(set(list(SYNONYMS.get("mandi", {}).keys()) + _sample_mandis + _all_mandis))


def crop_info(name: str | None) -> dict:
    return CROP_BY_NAME.get(str(name or "").lower(), {})


def baseline_for(district: str | None, state: str | None) -> str:
    """Baseline mandi = the district's own mandi if it exists, else its first mandi."""
    for s in STATES:
        if state and s.get("name", "").lower() != str(state).lower():
            continue
        for d in s.get("districts", []):
            if district and d.get("name", "").lower() == str(district).lower():
                mandis = d.get("mandis", [])
                if district in mandis:
                    return district
                return mandis[0] if mandis else DEFAULT_PLACE
    return DEFAULT_PLACE


# ------------------------------------------------------------ rate limiting (simple per-IP)
@app.middleware("http")
async def rate_limit(request: Request, call_next):
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    bucket = _rate_buckets[ip]
    cutoff = now - 60.0
    while bucket and bucket[0] < cutoff:
        bucket.pop(0)
    if len(bucket) >= RATE_LIMIT_PER_MINUTE:
        return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded, please slow down."})
    bucket.append(now)
    return await call_next(request)


# ------------------------------------------------------------ models
class ParseRequest(BaseModel):
    text: str = Field(..., description="Farmer utterance (any supported language)")
    confidence: float | None = Field(default=None, description="Speech recognition confidence 0..1; <0.6 = unclear")
    lang_hint: str | None = None


class RecommendRequest(BaseModel):
    crop: str = "tomato"
    lang: str = "kn"
    place: str | None = None
    state: str | None = None
    district: str | None = None
    can_store: bool | None = None
    transport_threshold: float | None = None


class KnowledgeRequest(BaseModel):
    query: str
    lang: str | None = None


class TTSRequest(BaseModel):
    text: str
    lang: str = "kn"


# ------------------------------------------------------------ integration status
def integration_status() -> dict:
    sarvam = integrations.sarvam_key() is not None
    agmarknet = integrations.data_gov_key() is not None
    openai = integrations.openai_key() is not None
    notices = []
    if not sarvam:
        notices.append("SARVAM_API_KEY not set, running in demo mode (browser speech)")
    if not agmarknet:
        notices.append("DATA_GOV_API_KEY not set, running in demo mode (sample data)")
    if not sarvam and not agmarknet and not openai:
        notices.append(DEMO_MODE_MESSAGE)
    return {
        "sarvam_active": sarvam,
        "agmarknet_active": agmarknet,
        "openai_active": openai,
        "notices": notices,
    }


def _mode() -> str:
    st = integration_status()
    return "live" if (st["sarvam_active"] or st["agmarknet_active"]) else "demo"


# ------------------------------------------------------------ endpoints
@app.get("/api/health")
async def health():
    st = integration_status()
    return {
        "status": "ok",
        "app": APP_TITLE,
        "version": VERSION,
        "mode": _mode(),
        "integrations": st,
        "transport_threshold": integrations.transport_threshold(),
        "default_place": DEFAULT_PLACE,
        "crops": [c.get("name") for c in CROPS],
        "states": [s.get("name") for s in STATES],
        "languages": list(parsing.LANGUAGES),
        "translation_review": "not native-speaker reviewed",
        "data_date": _sample.get("data_date"),
        "data_source": "sample" if not st["agmarknet_active"] else "agmarknet-with-sample-fallback",
        "demo_mode_message": DEMO_MODE_MESSAGE,
    }


@app.get("/api/config")
async def config():
    """Safe public config. NO keys or secrets are ever included."""
    st = integration_status()
    return {
        "app": APP_TITLE,
        "version": VERSION,
        "mode": _mode(),
        "languages": list(parsing.LANGUAGES),
        "language_names": {"kn": "ಕನ್ನಡ", "te": "తెలుగు", "hi": "हिन्दी", "mr": "मराठी", "en": "English"},
        "speech_langs": integrations.LANG_TO_SARVAM,
        "intents": list(parsing.INTENTS),
        "states": STATES,
        "crops": CROPS,
        "categories": _load_json("crops.json").get("categories", []),
        "mandis": CANONICAL_MANDIS,
        "default_language": "kn",
        "enabled_languages": ["kn", "en"],
        "always_confirm": False,
        "demo_scope": {"crop": "tomato", "state": "Karnataka", "district": "Kolar"},
        "default_place": DEFAULT_PLACE,
        "translation_review": "not native-speaker reviewed",
        "transport_threshold": integrations.transport_threshold(),
        "confidence_threshold": parsing.CONFIDENCE_THRESHOLD,
        "sarvam_active": st["sarvam_active"],
        "agmarknet_active": st["agmarknet_active"],
        "openai_active": st["openai_active"],
        "notices": st["notices"],
        "demo_mode_message": DEMO_MODE_MESSAGE,
        "disclaimer": DISCLAIMER,
        "helpline": HELPLINE,
        "raitha_samparka_kendra": knowledge.RAITHA_SAMPARKA,
        "confirmation_yes": _confirm_words("confirmation_yes"),
        "confirmation_no": _confirm_words("confirmation_no"),
    }


def _confirm_words(key: str) -> list[str]:
    out: list[str] = []
    for lst in SYNONYMS.get(key, {}).values():
        out.extend(lst)
    return out


def add_spoken(data: dict, phrase_id: str, lang: str, **values) -> dict:
    """Attach the short spoken sentence and its committed clip URL, when present."""
    lang = lang if lang in voice.SUPPORTED_LANGS else "kn"
    text = voice.spoken_text(phrase_id, lang, **values)
    data["phrase_id"] = phrase_id
    data["spoken_text"] = text
    data["audio_url"] = voice.clip_url(lang, text)
    return data


def recommendation_phrase(rec: dict) -> tuple[str, dict]:
    if rec.get("action") == recommend.ACTION_GO_TO:
        return "price_go_to", {"mandi": rec.get("mandi"),
                               "diff": rec.get("today", 0) - rec.get("baseline_today", 0)}
    if rec.get("action") == recommend.ACTION_WAIT:
        return "price_wait", {}
    if rec.get("trend") == "falling":
        return "price_falling", {"mandi": rec.get("series_mandi"), "price": rec.get("today", 0)}
    return "price_sell", {"mandi": rec.get("series_mandi"), "price": rec.get("today", 0)}


@app.get("/api/voice/{phrase_id}")
async def voice_endpoint(phrase_id: str, lang: str = "kn", request: Request = None):
    values = dict(request.query_params) if request is not None else {}
    values.pop("lang", None)
    return add_spoken({"phrase_id": phrase_id, "lang": lang}, phrase_id, lang, **values)


@app.post("/api/parse")
async def parse_endpoint(req: ParseRequest):
    text = (req.text or "").strip()
    confidence = req.confidence if req.confidence is not None else 1.0
    result = parsing.parse_utterance(
        text, SYNONYMS, canonical_mandis=CANONICAL_MANDIS,
        confidence=confidence, lang_hint=req.lang_hint,
        states=STATES, crops=CROPS,
    )
    # optional LLM enrichment; rule-based result is always the fallback
    hints = await integrations.llm_parse_hints(text, result["lang"])
    if hints:
        if hints.get("intent") in parsing.INTENTS and result["intent"] == "unknown":
            result["intent"] = hints["intent"]
        if hints.get("crop") and result["crop"] is None:
            hinted = CROP_BY_NAME.get(str(hints["crop"]).lower())
            if hinted:
                result["crop"] = hinted["name"]
        if hints.get("place") and result["place"] is None:
            canon = parsing.extract_place(str(hints["place"]), SYNONYMS, CANONICAL_MANDIS)
            result["place"] = canon or hints["place"]
        if hints.get("lang") in parsing.LANGUAGES:
            result["lang"] = hints["lang"]
        if result["quantity"] is None and hints.get("quantity_value") is not None:
            try:
                result["quantity"] = {
                    "value": float(hints["quantity_value"]),
                    "unit": hints.get("quantity_unit") or "kg",
                    "raw": "",
                }
            except (TypeError, ValueError):
                pass
        result["llm_enriched"] = True
        result["understood"] = bool(result["understood"] or result["intent"] != "unknown")
    result["text_len"] = len(text)  # no transcript stored or logged
    return result


@app.post("/api/recommend")
async def recommend_endpoint(req: RecommendRequest):
    state = req.state
    district = req.district
    crop_name = (req.crop or "tomato").lower()
    info = crop_info(crop_name)
    if not info:
        # unknown crop: no fabricated advice, no guessed prices
        return add_spoken({"ok": False, "crop": req.crop, "reason_key": "no_data",
                           "reason": "This crop is not in the demo registry.",
                           "action": None, "mandi_table": [], "top3": [],
                           "needs_can_store": False}, "out_of_scope", req.lang)
    place = req.place or district or DEFAULT_PLACE
    canon = parsing.extract_place(place, SYNONYMS, CANONICAL_MANDIS, STATES) or place
    # if no mandi was spoken, use the district's own mandi as the place
    if canon == place and district and canon not in [m for s in STATES for d in s.get("districts", [])
                                                     if d.get("name", "").lower() == str(district).lower()
                                                     for m in d.get("mandis", [])]:
        mandis_for_district = next((d.get("mandis", []) for s in STATES for d in s.get("districts", [])
                                    if d.get("name", "").lower() == str(district).lower()), [])
        if mandis_for_district:
            canon = district if district in mandis_for_district else mandis_for_district[0]
    threshold = req.transport_threshold if req.transport_threshold is not None else integrations.transport_threshold()
    prices = await integrations.get_prices(state=state, district=district, crop=info.get("name"))
    rec = recommend.recommend(
        prices.get("mandis", []),
        crop=info.get("name", req.crop),
        place=canon,
        can_store=req.can_store,
        transport_threshold=threshold,
        baseline_mandi=baseline_for(district, state),
        is_msp_crop=bool(info.get("is_msp_crop")),
        msp_value=info.get("msp_value"),
        msp_note=info.get("msp_note"),
    )
    rec["source_name"] = prices.get("source_name")
    rec["source"] = prices.get("source_name")
    rec["is_sample"] = prices.get("is_sample", True)
    rec["data_date"] = prices.get("data_date")
    rec["mode"] = prices.get("mode", "demo")
    rec["data_source"] = prices.get("data_source", "sample")
    rec["fallback_reason"] = prices.get("fallback_reason")
    rec["unit"] = info.get("unit", "INR per quintal")
    rec["crop_emoji"] = info.get("emoji", "🌱")
    rec["state"] = state
    rec["district"] = district
    rec["sample_label"] = "SAMPLE DATA" if prices.get("is_sample") else None
    # If this crop has no local slice, tell the farmer what IS available here and
    # where a labelled demo slice for the requested crop exists. Never invent data.
    if not rec["ok"]:
        slices = _sample.get("slices", [])
        rec["available_crops"] = sorted({s.get("crop") for s in slices
                                         if s.get("state") == state and s.get("district") == district})
        elsewhere = []
        for s in slices:
            if s.get("crop") == info.get("name") and s.get("mandis"):
                stats = recommend.mandi_stats(s["mandis"][0])
                if stats:
                    elsewhere.append({"state": s.get("state"), "district": s.get("district"),
                                      "today": stats["today"], "data_date": s.get("data_date")})
        rec["crop_elsewhere"] = elsewhere
    phrase_id, values = recommendation_phrase(rec)
    return add_spoken(rec, phrase_id, req.lang, **values)


@app.post("/api/knowledge")
async def knowledge_endpoint(req: KnowledgeRequest):
    lang = req.lang if req.lang in parsing.LANGUAGES else None
    if lang is None:
        lang = parsing.detect_language(
            req.query, SYNONYMS.get("romanized_kannada"),
            disambiguation=SYNONYMS.get("language_disambiguation"),
        )
    ans = knowledge.answer_query(req.query, KB, lang=lang)
    phrase_id = "out_of_scope"
    if ans.get("matched"):
        entry_id = ans.get("id", "")
        if "insurance" in entry_id:
            phrase_id = "crop_insurance"
        elif "payment" in entry_id:
            phrase_id = "payment_problem"
    return add_spoken(ans, phrase_id, lang)


@app.post("/api/stt")
async def stt_endpoint(file: UploadFile, language_code: str = Form(default="kn-IN")):
    """Proxy to Sarvam speech-to-text. 501 in demo mode; frontend uses browser speech."""
    if not integrations.sarvam_key():
        return JSONResponse(
            status_code=501,
            content={"detail": f"SARVAM_API_KEY not set. {DEMO_MODE_MESSAGE}; use browser speech.",
                     "fallback": "browser_speech"},
        )
    audio = await file.read()  # audio is forwarded in-memory only; never stored or logged
    lang_code = language_code if language_code.endswith("-IN") else integrations.LANG_TO_SARVAM.get(language_code, "kn-IN")
    result = await integrations.sarvam_stt(audio, file.filename or "audio.webm", file.content_type, lang_code)
    if result is None:
        return JSONResponse(
            status_code=503,
            content={"detail": "Sarvam speech-to-text unavailable, falling back to demo mode.",
                     "fallback": "browser_speech"},
        )
    return result


@app.post("/api/tts")
async def tts_endpoint(req: TTSRequest):
    """Proxy to Sarvam text-to-speech. 501 in demo mode; frontend uses speechSynthesis."""
    if not integrations.sarvam_key():
        return JSONResponse(
            status_code=501,
            content={"detail": f"SARVAM_API_KEY not set. {DEMO_MODE_MESSAGE}; use browser speech synthesis.",
                     "fallback": "browser_speech"},
        )
    lang_code = integrations.LANG_TO_SARVAM.get(req.lang, "kn-IN")
    audio = await integrations.sarvam_tts(req.text, lang_code)
    if audio is None:
        return JSONResponse(
            status_code=503,
            content={"detail": "Sarvam text-to-speech unavailable, falling back to demo mode.",
                     "fallback": "browser_speech"},
        )
    return Response(content=audio, media_type="audio/wav")


@app.post("/api/local-tts")
async def local_tts_endpoint(req: TTSRequest):
    """Keyless offline speech fallback using espeak-ng. No audio is stored.

    Used when no Sarvam key is set and the browser has no voice pack. The voice
    is robotic, but it lets the agent actually talk back in demo mode.
    """
    exe = shutil.which("espeak-ng") or shutil.which("espeak")
    if not exe:
        return JSONResponse(status_code=501, content={"detail": "offline TTS not installed",
                                                      "fallback": "browser_speech"})
    voices = {"kn": "kn", "hi": "hi", "mr": "mr", "te": "te", "en": "en"}
    voice = voices.get(req.lang, "en")
    try:
        result = subprocess.run(
            [exe, "--stdout", "-v", voice, "-s", "145", str(req.text)[:800]],
            capture_output=True, timeout=8, check=False,
        )
        if result.returncode != 0 or not result.stdout:
            raise RuntimeError("espeak-ng produced no audio")
        return Response(content=result.stdout, media_type="audio/wav")
    except Exception:
        return JSONResponse(status_code=503, content={"detail": "offline TTS unavailable",
                                                      "fallback": "browser_speech"})


@app.get("/", include_in_schema=False)
async def index():
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def main():
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000)


if __name__ == "__main__":
    main()
