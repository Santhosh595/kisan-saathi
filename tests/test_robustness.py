"""Robustness tests: slips, romanised speech, confidence 0, no fake matches."""
import json
from pathlib import Path

from app import parsing

DATA = Path(__file__).resolve().parent.parent / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


SYN = load("synonyms.json")
STATES = load("states.json")["states"]
CROPS = load("crops.json")["crops"]
MANDIS = sorted({m for s in STATES for d in s["districts"] for m in d["mandis"]})


def parse(text, confidence=1.0):
    return parsing.parse_utterance(text, SYN, canonical_mandis=MANDIS,
                                   states=STATES, crops=CROPS, confidence=confidence)


SLIPS = [
    # (utterance, language, crop, mandi, district)
    ("kollar tamato belee", "kn", "tomato", "Kolar", "Kolar"),
    ("kolaar tomato belee eshtu", "kn", "tomato", "Kolar", "Kolar"),
    ("nashikk kandy bhav kiti", "mr", "onion", "Nashik", "Nashik"),
    ("lakhnow gehu bhav kya", "hi", "wheat", "Lucknow", "Lucknow"),
    ("chintamni tomato rate", "en", "tomato", "Chintamani", "Kolar"),
    ("srinivaspuram tomato price", "en", "tomato", "Srinivaspur", "Kolar"),
    ("wheet bhav lakhnow", "hi", "wheat", "Lucknow", "Lucknow"),
    ("onins bhav nashik", "mr", "onion", "Nashik", "Nashik"),
    ("aaj kolar tamatar bhav kya", "hi", "tomato", "Kolar", "Kolar"),
]


def test_slips_still_parse_entities():
    for text, lang, crop, mandi, district in SLIPS:
        p = parse(text)
        assert p["lang"] == lang, (text, p["lang"], lang)
        assert p["crop"] == crop, (text, p["crop"], crop)
        assert p["place"] == mandi, (text, p["place"], mandi)
        assert p["district"] == district, (text, p["district"], district)
        assert p["intent"] in ("price", "sell_or_wait"), text
        assert p["understood"] is True


def test_romanised_language_detection():
    dis = SYN["language_disambiguation"]
    assert parsing.detect_language("kollar tamato belee", SYN["romanized_kannada"], disambiguation=dis) == "kn"
    assert parsing.detect_language("nashik kanda bhav kiti", SYN["romanized_kannada"], disambiguation=dis) == "mr"
    assert parsing.detect_language("aaj kolar tamatar bhav kya", SYN["romanized_kannada"], disambiguation=dis) == "hi"
    assert parsing.detect_language("reppu enta dhara", SYN["romanized_kannada"], disambiguation=dis) == "te"
    assert parsing.detect_language("What is the tomato price in Kolar?", SYN["romanized_kannada"], disambiguation=dis) == "en"


def test_chrome_confidence_zero_is_not_fake_low_confidence():
    # Chrome frequently reports confidence 0 when it does not supply a score.
    p = parse("Kolar tomato bele", confidence=0)
    assert p["confidence"] == 0
    assert p["confidence_reported"] is False
    assert p["confidence_ok"] is True
    assert p["understood"] is True
    # a genuinely low score is still honest
    p2 = parse("Kolar tomato bele", confidence=0.4)
    assert p2["confidence_ok"] is False and p2["understood"] is False


def test_garbage_does_not_become_a_match():
    for text in ("asdfgh qwerty", "xyzzy uiop", ""):
        p = parse(text)
        assert p["understood"] is False
        assert p["crop"] is None and p["place"] is None


def test_out_of_scope_not_turned_into_price():
    p = parse("What is the weather in Kolar?")
    assert p["intent"] == "out_of_scope"
