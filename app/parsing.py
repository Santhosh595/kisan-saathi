"""Language detection, intent extraction and entity extraction.

Pure, key-based parsing that works with no API keys. The optional LLM hook
lives in integrations.py; this module always provides the rule-based path.

Language detection uses Unicode script ranges:
  Kannada U+0C80-U+0CFF, Telugu U+0C00-U+0C7F, Devanagari U+0900-U+097F
  (shared by Hindi and Marathi, disambiguated with keyword lists),
  anything else = English. Romanised Kannada/Marathi use keyword lists.
When unsure (no script, no distinguishing keyword) we fall back to English.
"""
from __future__ import annotations

import difflib
import json
import re
from pathlib import Path

LANGUAGES = ("kn", "te", "hi", "mr", "en")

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


def _matches_any(text_lower: str, keywords, fuzzy: bool = False) -> bool:
    if any(match_keyword(text_lower, kw) for kw in keywords):
        return True
    if not fuzzy:
        return False
    # Slips / misheard romanised words: "belee", "bhaav", "tometo", "kolaar"
    ascii_kws = [str(k).lower() for k in keywords
                 if str(k).isascii() and len(str(k)) >= 3 and " " not in str(k)]
    for token in re.split(r"[\s,]+", text_lower):
        token = token.strip("-'?")
        if len(token) < 3:
            continue
        if difflib.get_close_matches(token, ascii_kws, n=1, cutoff=0.82):
            return True
    return False


def _strip_suffix(token: str) -> str:
    """Remove common spoken case-markers from romanised words before fuzzy matching."""
    suffixes = ("allige", "yalli", "alli", "madhe", "mein", "wala", "wali",
                "indda", "nalli", "kadu", "undi", "te", "lo", "la", "le",
                "me", "ke", "ki", "ka", "ce", "cha", "chi", "se", "ta")
    for suf in suffixes:
        if token.endswith(suf) and len(token) >= len(suf) + 3:
            return token[:-len(suf)]
    return token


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


def _keyword_hits(norm: str, words) -> int:
    """Count distinct disambiguation keywords present in a normalized utterance."""
    return sum(1 for kw in (words or []) if match_keyword(norm, str(kw).lower()))


def _fuzzy_list_hit(norm: str, words, cutoff: float = 0.82) -> bool:
    """True if a spoken token closely matches a romanised language keyword."""
    candidates = [str(k).lower() for k in (words or [])
                  if len(str(k)) >= 3 and " " not in str(k)]
    if not candidates:
        return False
    for token in re.split(r"[\s,]+", norm):
        token = _strip_suffix(token.strip("-'"))
        if len(token) < 3:
            continue
        if difflib.get_close_matches(token, candidates, n=1, cutoff=cutoff):
            return True
    return False


def detect_language(text: str, romanized_kannada=None, lang_hint: str | None = None,
                    disambiguation: dict | None = None) -> str:
    """Detect dominant language of one utterance.

    Returns 'kn', 'te', 'hi', 'mr' or 'en'. Native script with the most
    characters wins. Devanagari is shared by Hindi and Marathi, so keyword
    lists from data/synonyms.json decide (legacy default: hi). Latin-only text
    is checked against romanised Kannada / Marathi keyword lists; if unsure,
    return English (an explicit `lang_hint` can break the English tie).
    """
    if not text or not text.strip():
        return "en"
    counts = _script_counts(text)
    total = counts["kn"] + counts["te"] + counts["hi"]
    if total > 0:
        if counts["kn"] > counts["te"] and counts["kn"] > counts["hi"]:
            return "kn"
        if counts["te"] > counts["kn"] and counts["te"] > counts["hi"]:
            return "te"
        # Devanagari (hi key) present: Marathi/Hindi keyword disambiguation
        dis = disambiguation or {}
        norm = normalize(text)
        mr_hits = _keyword_hits(norm, dis.get("mr"))
        hi_hits = _keyword_hits(norm, dis.get("hi"))
        if mr_hits > hi_hits:
            return "mr"
        if hi_hits > mr_hits:
            return "hi"
        if lang_hint in ("hi", "mr"):
            return lang_hint
        return "hi"  # legacy default for Devanagari when no keyword distinguishes
    # Latin-only: romanised keyword lists (including slips). Fall back to English if unsure.
    norm = normalize(text)
    dis = disambiguation or {}
    # Marathi and Kannada have distinctive markers; check them before Hindi/Telugu.
    for key, code in (("roman_mr", "mr"), ("kn", "kn"), ("roman_hi", "hi"), ("roman_te", "te")):
        words = (romanized_kannada or []) if key == "kn" else dis.get(key)
        if _keyword_hits(norm, words) > 0 or _fuzzy_list_hit(norm, words):
            return code
    words = set(norm.split())
    for kw in (romanized_kannada or []):
        kw = str(kw).lower().strip()
        if not kw:
            continue
        if kw in words or match_keyword(norm, kw):
            return "kn"
    if _keyword_hits(norm, dis.get("roman_kn")) > 0 or _fuzzy_list_hit(norm, dis.get("roman_kn")):
        return "kn"
    if lang_hint in LANGUAGES:
        return lang_hint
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
        if _matches_any(norm, _all_keywords(kw, intent), fuzzy=True):
            return intent
    return "unknown"


def _crop_synonyms(synonyms: dict, crops: list | None = None) -> dict[str, str]:
    """synonym -> canonical crop name.

    With `crops` (data/crops.json) all registered crops are matched. Without it,
    the legacy tomato-only table is used (keeps original callers/tests intact).
    """
    if crops:
        out: dict[str, str] = {}
        for crop in crops:
            name = crop.get("name")
            if not name:
                continue
            out[str(name).lower()] = name
            for lst in (crop.get("synonyms") or {}).values():
                for s in lst:
                    out[str(s).lower()] = name
        return out
    out = {"tomato": "tomato"}
    crop = synonyms.get("crop", {}).get("tomato", {})
    for lst in crop.values():
        for s in lst:
            out[str(s).lower()] = "tomato"
    return out


def _mandi_synonyms(synonyms: dict, canonical_mandis=None, states: list | None = None) -> dict[str, list[str]]:
    """canonical mandi name -> list of synonym spellings (all languages).

    Mandis and their spellings come from data/states.json when supplied; the
    legacy synonyms.json table is kept for original callers/tests.
    """
    table = {}
    if states:
        for state in states:
            for district in state.get("districts", []):
                for mandi in district.get("mandis", []):
                    table.setdefault(mandi, [mandi])
                    for lst in (district.get("mandi_synonyms", {}).get(mandi) or {}).values():
                        table[mandi].extend(lst)
                    # a mandi named after its district inherits the district spellings
                    if mandi == district.get("name"):
                        for lst in (district.get("synonyms") or {}).values():
                            table[mandi].extend(lst)
    for canon, langs in (synonyms.get("mandi", {}) or {}).items():
        table.setdefault(canon, [canon])
        for lst in langs.values():
            table[canon].extend(lst)
    for m in canonical_mandis or []:
        table.setdefault(m, [m]).append(m)
    return table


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


def extract_crop(text: str, synonyms: dict, crops: list | None = None):
    """Return canonical crop name from data/crops.json, or None.

    Without `crops` the legacy tomato-only behaviour is kept.
    """
    norm = normalize(text)
    syns = _crop_synonyms(synonyms, crops)
    for s, canon in sorted(syns.items(), key=lambda kv: len(kv[0]), reverse=True):
        if match_keyword(norm, s):
            return canon
    # fuzzy match tokens against synonyms (tolerant of slips / mispronunciation)
    for token in re.split(r"[\s,]+", norm):
        token = _strip_suffix(token.strip("-'"))
        if len(token) < 3:
            continue
        hit = fuzzy_match(token, list(syns.keys()), cutoff=0.74)
        if hit:
            return syns[hit]
    return None


def extract_place(text: str, synonyms: dict, canonical_mandis=None, states=None):
    """Return canonical mandi name or None. Substring + fuzzy match, all languages."""
    norm = normalize(text)
    table = _mandi_synonyms(synonyms, canonical_mandis, states)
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
        token = _strip_suffix(token.strip("-'"))
        if len(token) < 3:
            continue
        hit = fuzzy_match(token, variant_names, cutoff=0.74)
        if hit:
            return variant_to_canon[hit]
    return None


def extract_location(text: str, states: list | None = None) -> dict:
    """Find {state, district} from an utterance using data/states.json.

    District names are more specific than state names. Returns None-valued keys
    when nothing matches (the caller then asks the farmer once).
    """
    found = {"state": None, "district": None}
    if not states:
        return found
    norm = normalize(text)
    # districts first (longest alias first to avoid partial hits)
    candidates = []
    for state in states:
        for dist in state.get("districts", []):
            for alias in [dist.get("name") or ""] + sum((lst for lst in (dist.get("synonyms") or {}).values()), []):
                if alias:
                    candidates.append((str(alias).lower(), state.get("name"), dist.get("name")))
    candidates.sort(key=lambda x: len(x[0]), reverse=True)
    for alias, state_name, dist_name in candidates:
        if match_keyword(norm, alias):
            found["state"], found["district"] = state_name, dist_name
            return found
    for state in states:
        for alias in [state.get("name") or ""] + sum((lst for lst in (state.get("synonyms") or {}).values()), []):
            if alias and match_keyword(norm, str(alias).lower()):
                found["state"] = state.get("name")
                return found
    return found


def district_for_mandi(mandi: str | None, states: list | None = None):
    """Return (state, district) for a canonical mandi name, or (None, None)."""
    if not mandi or not states:
        return (None, None)
    for state in states:
        for dist in state.get("districts", []):
            if mandi in dist.get("mandis", []):
                return (state.get("name"), dist.get("name"))
    return (None, None)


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
                    confidence: float = 1.0, lang_hint: str | None = None,
                    states: list | None = None, crops: list | None = None) -> dict:
    """Full rule-based parse of one utterance.

    Returns language, intent, entities (crop/place/state/district/quantity),
    confidence_ok and `understood` (any intent or entity found) for retry handling.
    `states` = data/states.json, `crops` = data/crops.json. Both optional so the
    original Kolar/tomato-only callers keep working unchanged.
    """
    detected = detect_language(
        text, synonyms.get("romanized_kannada"), lang_hint,
        synonyms.get("language_disambiguation"),
    )
    # dominant language of the utterance wins; hint only breaks English ties
    lang = detected if detected != "en" else (lang_hint if lang_hint in LANGUAGES else detected)
    intent = extract_intent(text, synonyms)
    crop = extract_crop(text, synonyms, crops)
    place = extract_place(text, synonyms, canonical_mandis, states)
    location = extract_location(text, states)
    state_from_place, district_from_place = district_for_mandi(place, states)
    state = location["state"] or state_from_place
    district = location["district"] or district_from_place
    quantity = extract_quantity(text, synonyms)
    # Chrome often reports confidence 0 (= not supplied). Treat 0/None as
    # unknown, not 'unclear'; the parser must still find a real intent/entity.
    confidence_ok = (confidence is None) or (confidence == 0) or (confidence >= CONFIDENCE_THRESHOLD)
    # a clear scheme/payment question needs no crop or place
    topical = intent in ("scheme", "payment_problem", "out_of_scope")
    understood = topical or (intent != "unknown") or crop is not None or place is not None
    return {
        "lang": lang,
        "intent": intent,
        "crop": crop,
        "place": place,
        "state": state,
        "district": district,
        "quantity": quantity,
        "confidence": confidence,
        "confidence_reported": bool(confidence and confidence > 0),
        "confidence_ok": bool(confidence_ok),
        "understood": bool(understood and confidence_ok and text.strip() != ""),
    }


def load_synonyms(data_dir: Path) -> dict:
    with open(Path(data_dir) / "synonyms.json", encoding="utf-8") as f:
        return json.load(f)
