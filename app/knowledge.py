"""Knowledge base: scheme and payment-rights answers from data/knowledge_base.json ONLY.

No web browsing, no invented numbers. Every answer ends with the exact
disclaimer sentence and carries source + last_checked + verify_flag.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .parsing import LANGUAGES, match_keyword, normalize

DISCLAIMER = (
    "This is information, not legal advice. For your case contact the Kisan Call Centre "
    "1800-180-1551 or your local Raitha Samparka Kendra."
)
HELPLINE = "Kisan Call Centre 1800-180-1551"
RAITHA_SAMPARKA = "Raitha Samparka Kendra"

KB_FILENAME = "knowledge_base.json"

# minimal localized wrapper lines (answers themselves are stored per language in the KB)
VERIFY_NOTE = {
    "en": "verify on the official site",
    "kn": "ಅಧಿಕೃತ ತಾಣದಲ್ಲಿ ಪರಿಶೀಲಿಸಿ",
    "te": "అధికారిక సైట్‌లో ధృవీకరించండి",
    "hi": "आधिकारिक साइट पर जाँचें",
    "mr": "अधिकृत संकेतस्थळावर तपासा",
}


def load_knowledge_base(data_dir: Path) -> list[dict]:
    with open(Path(data_dir) / KB_FILENAME, encoding="utf-8") as f:
        return json.load(f)


def _tokens(s: str) -> set[str]:
    return {t for t in re.split(r"[\s,;:!?.()/\"']+", normalize(s)) if len(t) >= 2}


def score_entry(query: str, entry: dict) -> float:
    """Simple relevance score; keyword hit = 3, title token = 1, body token = 0.5."""
    norm = normalize(query)
    score = 0.0
    for kw in entry.get("keywords", []):
        if match_keyword(norm, kw.lower()):
            score += 3.0
    q_tokens = _tokens(query)
    titles = entry.get("titles", {})
    texts = entry.get("texts", {})
    hay_title = " ".join(str(titles.get(l, "")) for l in LANGUAGES)
    hay_body = " ".join(" ".join(texts.get(l, [])) for l in LANGUAGES)
    title_tokens = _tokens(hay_title)
    body_tokens = _tokens(hay_body)
    for tok in q_tokens:
        if tok in title_tokens:
            score += 1.0
        if tok in body_tokens:
            score += 0.5
        if tok == entry.get("id", "").replace("_", " "):
            score += 2.0
    return score


def answer_query(query: str, kb: list[dict], lang: str = "en") -> dict:
    """Return best matching KB entry localized to `lang`, or matched=False."""
    lang = lang if lang in LANGUAGES else "en"
    best, best_score = None, 0.0
    for entry in kb:
        s = score_entry(query, entry)
        if s > best_score:
            best, best_score = entry, s
    if best is None:
        return {"matched": False, "lang": lang, "query": query, "disclaimer": DISCLAIMER,
                "helpline": HELPLINE, "raitha_samparka_kendra": RAITHA_SAMPARKA}
    titles = best.get("titles", {})
    texts = best.get("texts", {})
    sentences = texts.get(lang) or texts.get("en") or []
    return {
        "matched": True,
        "id": best.get("id"),
        "lang": lang,
        "title": titles.get(lang) or titles.get("en"),
        "sentences": list(sentences),
        "source_name": best.get("source_name"),
        "source_url": best.get("source_url"),
        "last_checked": best.get("last_checked"),
        "checked_online": best.get("checked_online", False),
        "verify_flag": best.get("verify_flag", True),
        "verify_note": VERIFY_NOTE.get(lang, VERIFY_NOTE["en"]),
        "disclaimer": DISCLAIMER,
        "helpline": HELPLINE,
        "raitha_samparka_kendra": RAITHA_SAMPARKA,
        "score": best_score,
    }
