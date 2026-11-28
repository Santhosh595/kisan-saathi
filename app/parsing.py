"""Language detection, intent extraction and entity extraction.

Pure, key-based parsing that works with no API keys. The optional LLM hook
lives in integrations.py; this module always provides the rule-based path.

Language detection uses Unicode script ranges:
  Kannada U+0C80-U+0CFF, Telugu U+0C00-U+0C7F, Devanagari U+0900-U+097F,
  anything else = English. Romanised Kannada falls back to a keyword list.
"""
from __future__ import annotations

import difflib
import json
import re
from pathlib import Path

LANGUAGES = ("kn", "te", "hi", "en")

# Unicode script ranges (inclusive).
_KN_RANGE = (0x0C80, 0x0CFF)
_TE_RANGE = (0x0C00, 0x0C7F)
_HI_RANGE = (0x0900, 0x097F)

INTENTS = ("price", "sell_or_wait", "scheme", "payment_problem", "out_of_scope", "unknown")

CONFIDENCE_THRESHOLD = 0.6  # below this, ask the user to repeat

_ASCII_KW_RE_CACHE: dict[str, re.Pattern] = {}


def _ascii_pattern(kw: str) -> re.Pattern:
    """Word-boundary regex for ASCII keywords (so 'no' != 'not', 'hoo' != 'school')."""
    pat = _ASCII_KW_RE_CACHE.get(kw)
    if pat is None:
        pat = re.compile(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])")
        _ASCII_KW_RE_CACHE[kw] = pat
    return pat


def match_keyword(text_lower: str, keyword: str) -> bool:
    """Keyword match: word-boundary for ASCII keywords, substring for Indic scripts."""
    kw = keyword.lower().strip()
    if not kw:
        return False
    if kw.isascii():
        return bool(_ascii_pattern(kw).search(text_lower))
    return kw in text_lower


def _matches_any(text_lower: str, keywords) -> bool:
    return any(match_keyword(text_lower, kw) for kw in keywords)


def normalize(text: str) -> str:
    """Lowercase, strip punctuation/extra spaces. Keeps all Unicode letters."""
    text = text.strip().lower()
    text = re.sub(r"[\u200b\u200c\u200d\ufeff]", "", text)  # zero-width chars
    text = re.sub(r"[^\w\s\u0C80-\u0CFF\u0C00-\u0C7F\u0900-\u097F'-]", " ", text, flags=re.UNICODE)
    return re.sub(r"\s+", " ", text).strip()


def _script_counts(text: str) -> dict[str, int]:
    counts = {"kn": 0, "te": 0, "hi": 0}
    for ch in text:
        cp = ord(ch)
        if _KN_RANGE[0] <= cp <= _KN_RANGE[1]:
            counts["kn"] += 1
        elif _TE_RANGE[0] <= cp <= _TE_RANGE[1]:
            counts["te"] += 1
        elif _HI_RANGE[0] <= cp <= _HI_RANGE[1]:
            counts["hi"] += 1
    return counts


def detect_language(text: str, romanized_kannada=None) -> str:
    """Detect dominant language of one utterance.

    Returns 'kn' (Kannada), 'te' (Telugu), 'hi' (Hindi) or 'en' (English).
    Native script with the most characters wins (code-mixing tolerated);
    Latin-only text is checked against a romanised-Kannada keyword list,
    else treated as English.
    """
    if not text or not text.strip():
        return "en"
    counts = _script_counts(text)
    total = counts["kn"] + counts["te"] + counts["hi"]
    if total > 0:
        # dominant native script wins
        return max(counts.items(), key=lambda kv: kv[1])[0]
    # Latin-only: romanised Kannada keyword fallback
    norm = normalize(text)
    words = set(norm.split())
    kn_words = romanized_kannada or []
    for kw in kn_words:
        kw = kw.lower().strip()
        if not kw:
            continue
        if kw in words or match_keyword(norm, kw):
            return "kn"
    return "en"


def _all_keywords(table: dict, key: str):
    """Collect keywords for `key` across every language list (code-mixing!)."""
    out = []
    for lang_list in table.get(key, {}).values():
        out.extend(lang_list)
    return out


def extract_intent(text: str, synonyms: dict) -> str:
    """Rule-based intent extraction.

    Priority: scheme > payment_problem > out_of_scope > sell_or_wait > price > unknown.
    Keywords from ALL languages are matched at once (code-mixed sentences).
    """
    norm = normalize(text)
    kw = synonyms.get("intent_keywords", {})
    if not norm:
        return "unknown"
    for intent in ("scheme", "payment_problem", "out_of_scope", "sell_or_wait", "price"):
        if _matches_any(norm, _all_keywords(kw, intent)):
            return intent
    return "unknown"


def _crop_synonyms(synonyms: dict) -> list[str]:
    crop = synonyms.get("crop", {}).get("tomato", {})
    out = ["tomato"]
    for lst in crop.values():
        out.extend(lst)
    return out


def _mandi_synonyms(synonyms: dict, canonical_mandis=None) -> dict[str, list[str]]:
    """canonical mandi name -> list of synonym spellings (all languages)."""
    table = synonyms.get("mandi", {})
    out: dict[str, list[str]] = {}
    for canon, langs in table.items():
        variants = [canon]
        for lst in langs.values():
            variants.extend(lst)
        out[canon] = variants
    for m in canonical_mandis or []:
        out.setdefault(m, [m])
        out[m] = out.get(m, [m]) + [m]
    return out


def fuzzy_match(token: str, candidates, cutoff: float = 0.72):
    """Fuzzy match a token against candidates using difflib; returns match or None."""
    token = token.lower().strip()
    if not token or not candidates:
        return None
    cand_lower = {c.lower(): c for c in candidates}
    # exact / substring first
    for low, orig in cand_lower.items():
        if token == low or (len(token) >= 3 and token in low) or (len(low) >= 3 and low in token):
            return orig
    close = difflib.get_close_matches(token, list(cand_lower.keys()), n=1, cutoff=cutoff)
    if close:
        return cand_lower[close[0]]
    return None


def extract_crop(text: str, synonyms: dict):
    """Return canonical crop name ('tomato') or None. Tomato-only for now, fuzzy matched."""
    norm = normalize(text)
    syns = _crop_synonyms(synonyms)
    syns_lower = {s.lower(): "tomato" for s in syns}
    for s in syns:
        if match_keyword(norm, s):
            return "tomato"
    # fuzzy match tokens against synonyms
    for token in re.split(r"[\s,]+", norm):
        token = token.strip("-'")
        if len(token) < 3:
            continue
        hit = fuzzy_match(token, list(syns_lower.keys()))
        if hit:
            return syns_lower[hit]
    return None


def extract_place(text: str, synonyms: dict, canonical_mandis=None):
    """Return canonical mandi name or None. Substring + fuzzy match, all languages."""
    norm = normalize(text)
    table = _mandi_synonyms(synonyms, canonical_mandis)
    # 1) substring match of any synonym anywhere in the utterance
    flat = []
    for canon, variants in table.items():
        for v in variants:
            flat.append((v.lower(), canon))
    flat.sort(key=lambda x: len(x[0]), reverse=True)  # longest synonym first
    for variant, canon in flat:
        if not variant:
            continue
        if match_keyword(norm, variant):
            return canon
    # 2) fuzzy match individual tokens
    all_variants = [(v.lower(), canon) for canon, vs in table.items() for v in vs]
    variant_names = [v for v, _ in all_variants]
    variant_to_canon = {v: c for v, c in all_variants}
    for token in re.split(r"[\s,]+", norm):
        token = token.strip("-'")
        if len(token) < 3:
            continue
        hit = fuzzy_match(token, variant_names)
        if hit:
            return variant_to_canon[hit]
    return None


_QUANTITY_UNITS_ALL = (
    "kg kilo kilogram kilograms quintal quintals qtl tonne ton tonnes tonne "
    "ಕಿಲೋ ಕಿಲೊ ಕಿಲೋಗ್ರಾಂ ಕ್ವಿಂಟಲ್ ಕ್ವಿಂಟಲ ಟನ್ನು ಟನ್ కిలో కిలోలు కిలోగ్రాములు క్వింటాల్ టన్ను టన్ "
    "किलो किलोग्राम क्विंटल क्विण्टल टन"
).split()

_QTY_RE = re.compile(
    r"(\d+(?:[.,]\d+)?)\s*(" + "|".join(re.escape(u) for u in sorted(set(_QUANTITY_UNITS_ALL), key=len, reverse=True)) + r")",
    re.IGNORECASE | re.UNICODE,
)


def extract_quantity(text: str, synonyms: dict | None = None):
    """Extract quantity+unit, e.g. '100 kg', '2 ಕ್ವಿಂಟಲ್'. Returns dict or None."""
    m = _QTY_RE.search(text)
    if not m:
        return None
    value = float(m.group(1).replace(",", "."))
    unit_raw = m.group(2)
    unit = "kg"
    u = unit_raw.lower()
    if any(x in u for x in ("quintal", "qtl", "ಕ್ವಿಂಟಲ", "క్వింటాల్", "క్వింటాల", "क्विंटल", "क्विण्टल")) or u == "q":
        unit = "quintal"
    elif any(x in u for x in ("ton", "ಟನ್ನು", "ಟನ್", "టన్", "టన్ను", "टन")):
        unit = "tonne"
    return {"value": value, "unit": unit, "raw": m.group(0).strip()}


def parse_confirmation(text: str, synonyms: dict):
    """Parse yes/no confirmation. Returns True / False / None."""
    norm = normalize(text)
    if not norm:
        return None
    # check 'no' first: 'not correct' contains 'correct'
    if _matches_any(norm, _confirm_list(synonyms, "confirmation_no")):
        return False
    if _matches_any(norm, _confirm_list(synonyms, "confirmation_yes")):
        return True
    return None


def _confirm_list(synonyms: dict, key: str):
    out = []
    for lst in synonyms.get(key, {}).values():
        out.extend(lst)
    return out


def parse_utterance(text: str, synonyms: dict, canonical_mandis=None,
                    confidence: float = 1.0, lang_hint: str | None = None) -> dict:
    """Full rule-based parse of one utterance.

    Returns language, intent, entities (crop/place/quantity), confidence_ok,
    `understood` flag (any intent or entity found) for retry handling.
    """
    detected = detect_language(text, synonyms.get("romanized_kannada"))
    # dominant language of the utterance wins; an explicit hint only breaks English-fallback ties
    lang = detected if detected != "en" else (lang_hint if lang_hint in LANGUAGES else detected)
    intent = extract_intent(text, synonyms)
    crop = extract_crop(text, synonyms)
    place = extract_place(text, synonyms, canonical_mandis)
    quantity = extract_quantity(text, synonyms)
    confidence_ok = (confidence is None) or (confidence >= CONFIDENCE_THRESHOLD)
    # a clear scheme/payment question needs no crop or place
    topical = intent in ("scheme", "payment_problem", "out_of_scope")
    understood = topical or (intent != "unknown") or crop is not None or place is not None
    return {
        "lang": lang,
        "intent": intent,
        "crop": crop,
        "place": place,
        "quantity": quantity,
        "confidence": confidence,
        "confidence_ok": bool(confidence_ok),
        "understood": bool(understood and confidence_ok and text.strip() != ""),
    }


def load_synonyms(data_dir: Path) -> dict:
    with open(Path(data_dir) / "synonyms.json", encoding="utf-8") as f:
        return json.load(f)
