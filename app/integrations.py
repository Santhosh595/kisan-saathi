"""External integrations: Sarvam voice, data.gov.in Agmarknet, optional OpenAI LLM.

Every external call has a timeout and an automatic fallback to demo behaviour
(browser speech on the frontend, sample/cached data for prices). Keys are read
from environment variables, server-side only, never sent to the browser.
No audio is stored; no transcripts are logged by default.
"""
from __future__ import annotations

import base64
import json
import os
import time
from datetime import datetime
from pathlib import Path

import httpx

SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions"
DATAGOV_URL_TEMPLATE = "https://api.data.gov.in/resource/{resource_id}"
AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a304-0f065b4a54c9"

HTTP_TIMEOUT_SECONDS = 8.0
CACHE_TTL_SECONDS = 300.0

LANG_TO_SARVAM = {"kn": "kn-IN", "te": "te-IN", "hi": "hi-IN", "mr": "mr-IN", "en": "en-IN"}

SAMPLE_PRICES_FILENAME = "sample_prices.json"
SAMPLE_SOURCE_NAME = "SAMPLE DATA (placeholder, not real market prices)"

_price_cache: dict = {"key": None, "at": 0.0, "payload": None}  # last-good live payload
_ttl_cache: dict[str, tuple[float, object]] = {}


# ---------------------------------------------------------------- keys
def _env_key(name: str) -> str | None:
    """Read a key from env; treat .env.example placeholders as 'not set'."""
    value = os.environ.get(name, "").strip()
    if not value or "your-" in value.lower() or "placeholder" in value.lower():
        return None
    return value


def sarvam_key() -> str | None:
    return _env_key("SARVAM_API_KEY")


def data_gov_key() -> str | None:
    return _env_key("DATA_GOV_API_KEY")


def openai_key() -> str | None:
    return _env_key("OPENAI_API_KEY")


def transport_threshold() -> float:
    raw = os.environ.get("TRANSPORT_THRESHOLD", "").strip()
    try:
        return float(raw) if raw else 150.0
    except ValueError:
        return 150.0


def data_dir() -> Path:
    env = os.environ.get("DATA_DIR", "").strip()
    if env:
        return Path(env)
    repo_data = Path(__file__).resolve().parent.parent / "data"
    if repo_data.exists():
        return repo_data
    return Path("/data")


# ---------------------------------------------------------------- sample data
def load_sample_prices() -> dict:
    with open(data_dir() / SAMPLE_PRICES_FILENAME, encoding="utf-8") as f:
        return json.load(f)


def _sample_payload(fallback_reason: str | None = None, state=None, district=None, crop=None) -> dict:
    """Return the SAMPLE DATA slice for state/district/crop.

    No slice => empty mandi list and an honest reason, never guessed numbers.
    With no location/crop args, the legacy first (Kolar tomato) slice is used.
    """
    sample = load_sample_prices()
    mandis: list = []
    data_date = sample.get("data_date")
    if not (state or district or crop):
        mandis = sample.get("mandis", [])
    else:
        for slice_ in sample.get("slices", []):
            if ((not state or str(slice_.get("state", "")).lower() == str(state).lower())
                    and (not district or str(slice_.get("district", "")).lower() == str(district).lower())
                    and (not crop or str(slice_.get("crop", "")).lower() == str(crop).lower())):
                mandis = slice_.get("mandis", [])
                data_date = slice_.get("data_date", data_date)
                break
        else:
            mandis = []
    reason = fallback_reason
    if not mandis:
        reason = (fallback_reason or "no sample price data for this state/district/crop")
    return {
        "source_name": sample.get("source_name", SAMPLE_SOURCE_NAME),
        "is_sample": True,
        "mode": "demo",
        "data_source": "sample",
        "data_date": data_date if mandis else None,
        "mandis": mandis,
        "state": state,
        "district": district,
        "crop": crop,
        "fallback_reason": reason,
    }


# ---------------------------------------------------------------- tiny TTL cache
def cache_get(key: str):
    hit = _ttl_cache.get(key)
    if hit and (time.time() - hit[0]) < CACHE_TTL_SECONDS:
        return hit[1]
    return None


def cache_set(key: str, value) -> None:
    _ttl_cache[key] = (time.time(), value)


# ---------------------------------------------------------------- Agmarknet (data.gov.in)
def _get_ci(record: dict, *names):
    lower = {str(k).lower(): v for k, v in record.items()}
    for n in names:
        v = lower.get(n.lower())
        if v not in (None, ""):
            return v
    return None


def _parse_ddmmyyyy(s):
    s = str(s or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def _agmarknet_records_to_mandis(records: list, limit_days: int = 7, crop: str | None = None) -> list[dict]:
    """Group raw Agmarknet records into mandi -> last N days modal prices. No fabrication."""
    per_market: dict[str, dict[str, float]] = {}
    wanted = str(crop or "").lower()
    for rec in records:
        if not isinstance(rec, dict):
            continue
        commodity = str(_get_ci(rec, "commodity", "Commodity") or "").lower()
        if wanted and commodity and wanted not in commodity:
            continue
        market = str(_get_ci(rec, "market", "Market", "mandi") or "").strip()
        price_raw = _get_ci(rec, "modal_price", "Modal_Price", "modal price", "price")
        day = _parse_ddmmyyyy(_get_ci(rec, "arrival_date", "Arrival_Date", "date"))
        if not market or price_raw in (None, "") or day is None:
            continue
        try:
            price = float(str(price_raw).replace(",", ""))
        except ValueError:
            continue
        if price <= 0:
            continue
        per_market.setdefault(market, {})[day] = price  # last record for a day wins
    mandis = []
    for market, days in per_market.items():
        ordered = sorted(days.items())[-limit_days:]
        mandis.append({
            "mandi": market,
            "prices_7d": [{"date": d, "price": p} for d, p in ordered],
        })
    return mandis


async def fetch_agmarknet_prices(state: str | None = None, district: str | None = None,
                                 crop: str | None = None) -> dict | None:
    """Fetch prices from data.gov.in Agmarknet for a crop/location; None on failure."""
    key = data_gov_key()
    if not key:
        return None
    commodity = crop or "tomato"
    state_name = state or os.environ.get("AGMARKNET_STATE", "Karnataka")
    cache_key = f"agmarknet:{commodity}:{state_name}:{district or ''}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    resource = os.environ.get("AGMARKNET_RESOURCE_ID", "").strip() or AGMARKNET_RESOURCE_ID
    url = DATAGOV_URL_TEMPLATE.format(resource_id=resource)
    params = {
        "api-key": key,
        "format": "json",
        "limit": "200",
        "filters[commodity]": commodity.title(),
        "filters[state]": state_name,
    }
    if district:
        params["filters[district]"] = district
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            body = resp.json()
        records = body.get("records", []) if isinstance(body, dict) else []
        mandis = _agmarknet_records_to_mandis(records, crop=commodity)
        if not mandis:
            return None
        latest = max(
            (d for m in mandis for d in [p["date"] for p in m["prices_7d"]]),
            default=None,
        )
        payload = {
            "source_name": "Agmarknet (data.gov.in), Government of India",
            "is_sample": False,
            "mode": "live",
            "data_source": "agmarknet",
            "data_date": latest,
            "mandis": mandis,
            "fallback_reason": None,
        }
        cache_set(cache_key, payload)
        return payload
    except Exception:
        return None  # caller falls back to cached / sample data


async def get_prices(state: str | None = None, district: str | None = None,
                     crop: str | None = None) -> dict:
    """Price fetch with fallback chain: live Agmarknet -> last-good cache -> sample data."""
    location_key = f"{state or ''}|{district or ''}|{crop or ''}"
    if data_gov_key():
        live = await fetch_agmarknet_prices(state, district, crop)
        if live is not None:
            _price_cache["key"] = location_key
            _price_cache["payload"] = live
            _price_cache["at"] = time.time()
            return live
        # automatic fallback with visible reason, only for the same location/crop
        cached = _price_cache.get("payload")
        if cached is not None and _price_cache.get("key") == location_key:
            out = dict(cached)
            out["fallback_reason"] = "live data unavailable, showing last cached data with its date"
            return out
        return _sample_payload(
            fallback_reason="live data unavailable, showing sample data with its date",
            state=state, district=district, crop=crop,
        )
    return _sample_payload(state=state, district=district, crop=crop)


# ---------------------------------------------------------------- Sarvam voice
async def sarvam_stt(audio_bytes: bytes, filename: str, content_type: str | None,
                     language_code: str) -> dict | None:
    """Proxy audio to Sarvam speech-to-text (saaras:v4, current REST API).

    Returns {transcript, language_code, detected_language, language_probability}
    or None on any failure. Audio is forwarded in memory only, never stored.
    """
    key = sarvam_key()
    if not key:
        return None
    mime = (content_type or "audio/webm").split(";")[0].strip().lower()
    codec = "webm" if "webm" in mime else (
        "wav" if "wav" in mime or "x-wav" in mime or "wave" in mime else
        "mp3" if "mp3" in mime or "mpeg" in mime else None
    )
    form = {
        "language_code": language_code,
        "model": "saaras:v4",
        "mode": "transcribe",
    }
    if codec:
        form["input_audio_codec"] = codec
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                SARVAM_STT_URL,
                headers={"api-subscription-key": key},
                files={"file": (filename or "audio.webm", audio_bytes, content_type or "audio/webm")},
                data=form,
            )
            resp.raise_for_status()
            body = resp.json()
        transcript = str(body.get("transcript") or "").strip()
        if not transcript:
            return None
        return {
            "transcript": transcript,
            "language_code": language_code,
            "detected_language": body.get("language_code"),
            "language_probability": body.get("language_probability"),
        }
    except Exception:
        return None


async def sarvam_tts(text: str, target_language_code: str) -> bytes | None:
    """Proxy text to Sarvam text-to-speech; returns audio bytes (wav). None on failure."""
    key = sarvam_key()
    if not key:
        return None
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                SARVAM_TTS_URL,
                headers={"api-subscription-key": key, "Content-Type": "application/json"},
                json={
                    "text": text[:1500],
                    "language_code": target_language_code,
                    "speaker": "simran_en_customer",
                    "model": "bulbul:v4-flash",
                },
            )
            resp.raise_for_status()
            body = resp.json()
        audios = body.get("audios") or []
        if not audios:
            return None
        return base64.b64decode("".join(audios))
    except Exception:
        return None


# ---------------------------------------------------------------- optional OpenAI LLM
_LLM_PROMPT = (
    "You extract farmer intent. Reply ONLY with JSON keys: intent (one of "
    "price, sell_or_wait, scheme, payment_problem, out_of_scope, unknown), "
    "crop (tomato or null), place (mandi name or null), lang (kn, te, hi, en), "
    "quantity_value (number or null), quantity_unit (kg, quintal, tonne or null). "
    "No other text."
)


async def llm_parse_hints(text: str, lang: str) -> dict | None:
    """Optional LLM enrichment; rule-based parsing always remains the fallback."""
    key = openai_key()
    if not key:
        return None
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                OPENAI_CHAT_URL,
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json={
                    "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
                    "messages": [
                        {"role": "system", "content": _LLM_PROMPT},
                        {"role": "user", "content": text[:1000]},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0,
                },
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
        hints = json.loads(content)
        return hints if isinstance(hints, dict) else None
    except Exception:
        return None
