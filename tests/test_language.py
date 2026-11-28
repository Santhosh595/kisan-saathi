"""Tests for language detection (app.parsing.detect_language)."""
import json
from pathlib import Path

from app.parsing import detect_language

DATA = Path(__file__).resolve().parent.parent / "data"
SYNONYMS = json.loads((DATA / "synonyms.json").read_text(encoding="utf-8"))
ROMAN_KN = SYNONYMS["romanized_kannada"]


def detect(text):
    return detect_language(text, ROMAN_KN)


# ---- Unicode script ranges ----
def test_kannada_range():
    assert detect("ನಾಳೆ ಕೋಲಾರಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?") == "kn"
    assert detect("ಕೋಲಾರ") == "kn"
    assert detect_language("ಅ") == "kn"  # U+0C85 inside U+0C80-U+0CFF


def test_telugu_range():
    assert detect("రేపు కోలార్ లో టమాటా ధర ఎంత?") == "te"
    assert detect("కోలార్") == "te"
    assert detect_language("అ") == "te"  # U+0C05 inside U+0C00-U+0C7F


def test_devanagari_range():
    assert detect("कल कोलार में टमाटर की कीमत क्या है?") == "hi"
    assert detect("कोलार") == "hi"
    assert detect_language("अ") == "hi"  # U+0905 inside U+0900-U+097F


def test_english_fallback():
    assert detect("What is the tomato price in Kolar?") == "en"
    assert detect("hello") == "en"
    assert detect("") == "en"
    assert detect("12345 !!!") == "en"


def test_script_ranges_exact_boundaries():
    assert detect_language("ಀ") == "kn"   # U+0C80
    assert detect_language("೿") == "kn"   # U+0CFF
    assert detect_language("ఀ") == "te"   # U+0C00
    assert detect_language("౿") == "te"   # U+0C7F
    assert detect_language("ऀ") == "hi"   # U+0900
    assert detect_language("ॿ") == "hi"   # U+097F


# ---- dominant language in code-mixed sentences ----
def test_code_mixed_kannada_with_english_words():
    # code-mixed Kannada + English loan words -> dominant kn
    assert detect("Kolar-alli tomato mandi rate eshtu?") == "kn"
    assert detect("ನಾಳೆ Kolar mandi-alli tomato bele eshtu?") == "kn"


def test_code_mixed_romanized_kannada():
    # romanised Kannada, Latin script, keyword list fallback
    assert detect("Naale Kolar-alli tomato bele eshtu?") == "kn"
    assert detect("kolar tomato bele") == "kn"
    assert detect("indu kolar-alli tomato bele eshtu") == "kn"


def test_code_mixed_telugu_with_english():
    assert detect("రేపు Kolar-lo tomato mandi rate ఎంత?") == "te"


def test_dominant_script_wins():
    # mostly Kannada + small English word stays kn
    assert detect("ಟೊಮೆಟೊ ಬೆಲೆ insurance ಯೋಜನೆ") == "kn"
    # mostly Telugu + small English word stays te
    assert detect("టమాటా ధర insurance పథకం") == "te"
