"""Spoken text and pre-generated clip lookup for the 4-step demo.

Only Kannada and English are enabled. Numbers are spoken as words, rounded to
the nearest 5 rupees; the screen keeps the exact integer. Clips are committed
under static/audio/{lang}/{sha1-12}.mp3 by scripts/generate_audio.py.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
STATIC_AUDIO = BASE_DIR / "static" / "audio"
SUPPORTED_LANGS = ("kn", "en")

_SCRIPT = json.loads((DATA_DIR / "voice_script.json").read_text(encoding="utf-8"))
TEMPLATES = _SCRIPT["templates"]

_EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
            "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
            "seventeen", "eighteen", "nineteen"]
_EN_TENS = {20: "twenty", 30: "thirty", 40: "forty", 50: "fifty", 60: "sixty",
            70: "seventy", 80: "eighty", 90: "ninety"}

_KN_ONES = {0: "ಸೊನ್ನೆ", 1: "ಒಂದು", 2: "ಎರಡು", 3: "ಮೂರು", 4: "ನಾಲ್ಕು", 5: "ಐದು",
            6: "ಆರು", 7: "ಏಳು", 8: "ಎಂಟು", 9: "ಒಂಭತ್ತು", 10: "ಹತ್ತು",
            11: "ಹನ್ನೊಂದು", 12: "ಹನ್ನೆರಡು", 13: "ಹನ್ನಮೂರು", 14: "ಹನ್ನಾಲ್ಕು",
            15: "ಹನ್ನೈದು", 16: "ಹನ್ನಾರು", 17: "ಹನ್ನೇಳು", 18: "ಹನ್ನೆಂಟು", 19: "ಹನ್ನೊಂಭತ್ತು"}
_KN_TENS = {20: "ಇಪ್ಪತ್ತು", 30: "ಮೂವತ್ತು", 40: "ನಲವತ್ತು", 50: "ಐವತ್ತು",
            60: "ಅರವತ್ತು", 70: "ಎಪ್ಪತ್ತು", 80: "ಎಂಬತ್ತು", 90: "ತೊಂಬತ್ತು"}


def round5(value) -> int:
    """Round to the nearest 5 rupees for speech. Screen values stay exact."""
    try:
        return int(round(float(value) / 5.0) * 5)
    except (TypeError, ValueError):
        return 0


def _en_words(n: int) -> str:
    n = int(n)
    if n < 20:
        return _EN_ONES[n]
    if n < 100:
        tens, rem = (n // 10) * 10, n % 10
        return _EN_TENS[tens] + ("-" + _EN_ONES[rem] if rem else "")
    if n < 1000:
        h, rem = n // 100, n % 100
        return _EN_ONES[h] + " hundred" + (" " + _en_words(rem) if rem else "")
    thousands, rem = n // 1000, n % 1000
    return _EN_ONES[thousands] + " thousand" + (" " + _en_words(rem) if rem else "")


def _kn_under100(n: int) -> str:
    if n < 20:
        return _KN_ONES[n]
    tens, rem = (n // 10) * 10, n % 10
    word = _KN_TENS[tens]
    if not rem:
        return word
    return word[:-1] + _KN_ONES[rem]  # ಇಪ್ಪತ್ತು + ಐದು -> ಇಪ್ಪತ್ತೈದು


def _kn_words(n: int) -> str:
    n = int(n)
    if n < 100:
        return _kn_under100(n)
    if n < 1000:
        h, rem = n // 100, n % 100
        return (_KN_ONES[h] + " ನೂರು") + (" " + _kn_under100(rem) if rem else "")
    thousands, rem = n // 1000, n % 1000
    if rem == 0:
        return _KN_ONES[thousands] + " ಸಾವಿರ"
    if rem < 100:
        return _KN_ONES[thousands] + " ಸಾವಿರ " + _kn_under100(rem)
    return _KN_ONES[thousands] + " ಸಾವಿರ " + _kn_words(rem)


def number_words(value, lang: str) -> str:
    """Speak a rounded price as words in the selected language."""
    rounded = round5(value)
    return _en_words(rounded) if lang == "en" else _kn_words(rounded)


def spoken_text(phrase_id: str, lang: str = "kn", **values) -> str:
    """Build the exact sentence to speak for a phrase and values."""
    lang = lang if lang in SUPPORTED_LANGS else "kn"
    template = (TEMPLATES.get(phrase_id) or {}).get(lang)
    if template is None:
        template = (TEMPLATES.get("out_of_scope") or {}).get(lang, "")
    safe = dict(values)
    for key in ("price", "diff", "value"):
        if key in safe:
            safe[key] = number_words(safe[key], lang)
    return template.format(**safe).strip()


def clip_url(lang: str, text: str) -> str | None:
    """Return the committed clip URL only when that exact text has a clip."""
    if lang not in SUPPORTED_LANGS or not text:
        return None
    digest = hashlib.sha1((lang + "\0" + text).encode("utf-8")).hexdigest()[:12]
    path = STATIC_AUDIO / lang / f"{digest}.mp3"
    return f"/static/audio/{lang}/{digest}.mp3" if path.is_file() else None


def phrase_ids() -> list[str]:
    return sorted(TEMPLATES)
