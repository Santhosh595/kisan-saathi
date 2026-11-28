"""Kisan Saathi - FastAPI backend.

Voice-first tomato-selling assistant for small farmers in Kolar district, Karnataka.
One core flow, no database, JSON data files, no API keys required (demo mode).

Keys are read from environment variables, server-side only. They are never sent
to the browser, never logged, and no audio or transcripts are stored.
"""
from __future__ import annotations

import time
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, Form, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import integrations, knowledge, parsing, recommend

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
SYNONYMS = parsing.load_synonyms(DATA_DIR)
KB = knowledge.load_knowledge_base(DATA_DIR)
try:
    _sample = integrations.load_sample_prices()
    _sample_mandis = [m.get("mandi") for m in _sample.get("mandis", []) if m.get("mandi")]
except Exception:
    _sample_mandis = []
CANONICAL_MANDIS = sorted(set(list(SYNONYMS.get("mandi", {}).keys()) + _sample_mandis))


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
    place: str | None = DEFAULT_PLACE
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
        "crop": "tomato",
        "languages": list(parsing.LANGUAGES),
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
        "language_names": {"kn": "ಕನ್ನಡ", "te": "తెలుగు", "hi": "हिन्दी", "en": "English"},
        "speech_langs": {"kn": "kn-IN", "te": "te-IN", "hi": "hi-IN", "en": "en-IN"},
        "intents": list(parsing.INTENTS),
        "mandis": CANONICAL_MANDIS,
        "default_place": DEFAULT_PLACE,
        "crop": "tomato",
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


@app.post("/api/parse")
async def parse_endpoint(req: ParseRequest):
    text = (req.text or "").strip()
    confidence = req.confidence if req.confidence is not None else 1.0
    result = parsing.parse_utterance(
        text, SYNONYMS, canonical_mandis=CANONICAL_MANDIS,
        confidence=confidence, lang_hint=req.lang_hint,
    )
    # optional LLM enrichment; rule-based result is always the fallback
    hints = await integrations.llm_parse_hints(text, result["lang"])
    if hints:
        if hints.get("intent") in parsing.INTENTS and result["intent"] == "unknown":
            result["intent"] = hints["intent"]
        if hints.get("crop") == "tomato" and result["crop"] is None:
            result["crop"] = "tomato"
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
    place = req.place or DEFAULT_PLACE
    canon = parsing.extract_place(place, SYNONYMS, CANONICAL_MANDIS) or place
    threshold = req.transport_threshold if req.transport_threshold is not None else integrations.transport_threshold()
    prices = await integrations.get_prices()
    rec = recommend.recommend(
        prices.get("mandis", []),
        crop=req.crop or "tomato",
        place=canon,
        can_store=req.can_store,
        transport_threshold=threshold,
        baseline_mandi=DEFAULT_PLACE,
    )
    rec["source_name"] = prices.get("source_name")
    rec["source"] = prices.get("source_name")
    rec["is_sample"] = prices.get("is_sample", True)
    rec["data_date"] = prices.get("data_date")
    rec["mode"] = prices.get("mode", "demo")
    rec["data_source"] = prices.get("data_source", "sample")
    rec["fallback_reason"] = prices.get("fallback_reason")
    rec["unit"] = "INR per quintal"
    rec["sample_label"] = "SAMPLE DATA" if prices.get("is_sample") else None
    return rec


@app.post("/api/knowledge")
async def knowledge_endpoint(req: KnowledgeRequest):
    lang = req.lang if req.lang in parsing.LANGUAGES else None
    if lang is None:
        lang = parsing.detect_language(req.query, SYNONYMS.get("romanized_kannada"))
    return knowledge.answer_query(req.query, KB, lang=lang)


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
    transcript = await integrations.sarvam_stt(audio, file.filename or "audio.webm", file.content_type, lang_code)
    if transcript is None:
        return JSONResponse(
            status_code=503,
            content={"detail": "Sarvam speech-to-text unavailable, falling back to demo mode.",
                     "fallback": "browser_speech"},
        )
    return {"transcript": transcript, "language_code": lang_code}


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


@app.get("/", include_in_schema=False)
async def index():
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def main():
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000)


if __name__ == "__main__":
    main()
