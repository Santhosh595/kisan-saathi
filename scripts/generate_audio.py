"""Dev-time generator for the committed demo voice clips.

Not run in Docker. Provider order:
  1. Sarvam TTS when SARVAM_API_KEY is set (bulbul:v4-flash, current REST docs)
  2. edge-tts with Indian neural voices (kn-IN-SapnaNeural, en-IN-NeerjaNeural)

Run: python3 scripts/generate_audio.py   (needs edge-tts from requirements-dev.txt)
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import recommend, voice  # noqa: E402

SARVAM_URL = "https://api.sarvam.ai/text-to-speech"
EDGE_VOICES = {"kn": "kn-IN-SapnaNeural", "en": "en-IN-NeerjaNeural"}
SARVAM_VOICES = {"kn": "aparna_hi_customer", "en": "simran_en_customer"}

SAMPLE = json.loads((ROOT / "data" / "sample_prices.json").read_text(encoding="utf-8"))
SLICE = next(s for s in SAMPLE["slices"]
             if s["state"] == "Karnataka" and s["district"] == "Kolar" and s["crop"] == "tomato")
MANDIS = SLICE["mandis"]


def demo_texts() -> list[tuple[str, str, str]]:
    """Return (phrase_id, lang, text) for every sentence the demo can speak."""
    out = []
    for phrase_id in voice.phrase_ids():
        if phrase_id.startswith("price_"):
            continue
        for lang in voice.SUPPORTED_LANGS:
            out.append((phrase_id, lang, voice.spoken_text(phrase_id, lang)))
    for lang in voice.SUPPORTED_LANGS:
        for mandi in MANDIS:
            rec = recommend.recommend(MANDIS, crop="tomato", place=mandi["mandi"],
                                      baseline_mandi="Kolar", can_store=True)
            if rec["action"] == recommend.ACTION_GO_TO:
                phrase_id = "price_go_to"
                values = {"mandi": rec["mandi"], "diff": rec["today"] - rec["baseline_today"]}
            elif rec["trend"] == "falling":
                phrase_id = "price_falling"
                values = {"mandi": rec["series_mandi"], "price": rec["today"]}
            elif rec["action"] == recommend.ACTION_WAIT:
                phrase_id = "price_wait"
                values = {}
            else:
                phrase_id = "price_sell"
                values = {"mandi": rec["series_mandi"], "price": rec["today"]}
            out.append((phrase_id, lang, voice.spoken_text(phrase_id, lang, **values)))
    # de-duplicate exact text, keeping order
    seen, unique = set(), []
    for item in out:
        if item[2] not in seen:
            seen.add(item[2]); unique.append(item)
    return unique


def clip_path(lang: str, text: str) -> Path:
    digest = hashlib.sha1((lang + "\0" + text).encode("utf-8")).hexdigest()[:12]
    return ROOT / "static" / "audio" / lang / f"{digest}.mp3"


def save_sarvam(text: str, lang: str, key: str, dest: Path) -> bool:
    resp = httpx.post(SARVAM_URL, headers={"api-subscription-key": key}, json={
        "text": text, "language_code": "kn-IN" if lang == "kn" else "en-IN",
        "model": "bulbul:v4-flash", "speaker": SARVAM_VOICES[lang],
    }, timeout=20.0)
    resp.raise_for_status()
    audios = resp.json().get("audios") or []
    if not audios:
        return False
    wav = base64.b64decode("".join(audios))
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg needed to convert Sarvam WAV to mp3")
    tmp = dest.with_suffix(".wav")
    tmp.write_bytes(wav)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp),
                    "-ac", "1", "-b:a", "48k", str(dest)], check=True)
    tmp.unlink(missing_ok=True)
    return True


async def save_edge(text: str, lang: str, dest: Path) -> bool:
    import edge_tts
    await edge_tts.Communicate(text, EDGE_VOICES[lang], rate="-7%").save(str(dest))
    return dest.is_file()


async def main() -> None:
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    provider = "Sarvam bulbul:v4-flash" if key else "edge-tts"
    print(f"provider: {provider}")
    for lang in voice.SUPPORTED_LANGS:
        (ROOT / "static" / "audio" / lang).mkdir(parents=True, exist_ok=True)
    made = 0
    for phrase_id, lang, text in demo_texts():
        dest = clip_path(lang, text)
        if dest.exists():
            continue
        if key:
            ok = save_sarvam(text, lang, key, dest)
        else:
            ok = await save_edge(text, lang, dest)
        if ok:
            made += 1
            print(f"[{lang}] {phrase_id}: {dest.name}")
    print(f"generated {made} clips")


if __name__ == "__main__":
    asyncio.run(main())
