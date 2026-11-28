"""Tests for intent extraction, entity extraction, confirmation, quantity."""
import json
from pathlib import Path

from app.parsing import (
    extract_crop, extract_intent, extract_place, extract_quantity,
    parse_confirmation, parse_utterance,
)

DATA = Path(__file__).resolve().parent.parent / "data"
SYNONYMS = json.loads((DATA / "synonyms.json").read_text(encoding="utf-8"))
MANDIS = ["Kolar", "Chintamani", "Srinivaspur", "Mulbagal", "Bengaluru-Yeshwanthpur"]

PRICE_QUERIES = [
    ("Kolar tomato bele", "kn"),
    ("ಕೋಲಾರಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?", "kn"),
    ("కోలార్ లో టమాటా ధర ఎంత?", "te"),
    ("कोलार में टमाटर की कीमत क्या है?", "hi"),
    ("What is the tomato price in Kolar?", "en"),
    ("Naale Kolar-alli tomato bele eshtu?", "kn"),  # code-mixed romanised Kannada
]


def test_price_intent_across_languages():
    for text, _ in PRICE_QUERIES:
        assert extract_intent(text, SYNONYMS) in ("price", "sell_or_wait"), text


def test_kolar_tomato_bele_is_kannada_price():
    p = parse_utterance("Kolar tomato bele", SYNONYMS, canonical_mandis=MANDIS)
    assert p["lang"] == "kn"
    assert p["intent"] == "price"
    assert p["crop"] == "tomato"
    assert p["place"] == "Kolar"
    assert p["understood"] is True


def test_crop_extraction_tomato_only():
    assert extract_crop("tomato", SYNONYMS) == "tomato"
    assert extract_crop("ಟೊಮೆಟೊ", SYNONYMS) == "tomato"
    assert extract_crop("టమాటా", SYNONYMS) == "tomato"
    assert extract_crop("टमाटर", SYNONYMS) == "tomato"
    assert extract_crop("tamatar", SYNONYMS) == "tomato"
    assert extract_crop("Kolar", SYNONYMS) is None
    assert extract_crop("asdfgh", SYNONYMS) is None


def test_place_extraction_all_languages():
    assert extract_place("Kolar", SYNONYMS, MANDIS) == "Kolar"
    assert extract_place("kolar", SYNONYMS, MANDIS) == "Kolar"
    assert extract_place("ಕೋಲಾರಲ್ಲಿ", SYNONYMS, MANDIS) == "Kolar"
    assert extract_place("కోలార్ లో", SYNONYMS, MANDIS) == "Kolar"
    assert extract_place("कोलार में", SYNONYMS, MANDIS) == "Kolar"
    assert extract_place("Chintamani", SYNONYMS, MANDIS) == "Chintamani"
    assert extract_place("Srinivaspur", SYNONYMS, MANDIS) == "Srinivaspur"
    assert extract_place("Mulbagal", SYNONYMS, MANDIS) == "Mulbagal"
    assert extract_place("Yeshwanthpur", SYNONYMS, MANDIS) == "Bengaluru-Yeshwanthpur"
    assert extract_place("Bengaluru", SYNONYMS, MANDIS) == "Bengaluru-Yeshwanthpur"
    assert extract_place("nowhereville", SYNONYMS, MANDIS) is None


def test_sell_or_wait_intent():
    assert extract_intent("Should I sell today or wait?", SYNONYMS) == "sell_or_wait"
    assert extract_intent("ನಾಳೆ ಮಾರಬೇಕಾ ಕಾಯಬೇಕಾ?", SYNONYMS) == "sell_or_wait"
    assert extract_intent("రేపు అమ్మాలా వేచి ఉండాలా?", SYNONYMS) == "sell_or_wait"
    assert extract_intent("कल बेचें या रुकें?", SYNONYMS) == "sell_or_wait"
    assert extract_intent("Naale madkoli kaayabeku?", SYNONYMS) == "sell_or_wait"


def test_scheme_intent():
    for text in [
        "PMFBY crop insurance scheme", "Is tomato covered by MSP?",
        "PM-Kisan scheme", "e-NAM", "ಬೆಳೆ ವಿಮೆ ಯೋಜನೆ", "ಪಿಎಂ ಕಿಸಾನ್",
        "పంట బీమా పథకం", "PM-కిసాన్", "फसल बीमा योजना", "पीएम किसान",
    ]:
        assert extract_intent(text, SYNONYMS) == "scheme", text


def test_payment_problem_intent():
    for text in [
        "trader didn't pay me", "payment delayed", "cheated on weight",
        "ವ್ಯಾಪಾರಿ ಪಾವತಿ ಮಾಡಲಿಲ್ಲ", "ತೂಕ ಮೋಸ ಮಾಡಿದರು", "ಬಾಕಿ ಹಣ",
        "వ్యాపారి చెల్లించలేదు", "తూకంలో మోసం", "డబ్బు ఇవ్వలేదు",
        "व्यापारी ने भुगतान नहीं किया", "वजन में धोखा", "पैसे नहीं मिले",
    ]:
        assert extract_intent(text, SYNONYMS) == "payment_problem", text


def test_out_of_scope_intent():
    assert extract_intent("What is the weather today?", SYNONYMS) == "out_of_scope"
    assert extract_intent("Tell me a cricket joke", SYNONYMS) == "out_of_scope"
    assert extract_intent("ಹವಾಮಾನ ಹೇಗಿದೆ?", SYNONYMS) == "out_of_scope"


def test_unknown_for_garbage_and_empty():
    assert extract_intent("asdfghjkl qwerty", SYNONYMS) == "unknown"
    assert extract_intent("", SYNONYMS) == "unknown"
    assert extract_intent("   ", SYNONYMS) == "unknown"
    p = parse_utterance("asdfghjkl", SYNONYMS, canonical_mandis=MANDIS)
    assert p["understood"] is False


def test_low_confidence_marks_unclear():
    p = parse_utterance("Kolar tomato bele", SYNONYMS, canonical_mandis=MANDIS, confidence=0.4)
    assert p["confidence_ok"] is False and p["understood"] is False
    p = parse_utterance("Kolar tomato bele", SYNONYMS, canonical_mandis=MANDIS, confidence=0.59)
    assert p["confidence_ok"] is False
    p = parse_utterance("Kolar tomato bele", SYNONYMS, canonical_mandis=MANDIS, confidence=0.6)
    assert p["confidence_ok"] is True


def test_confirmation_yes_no():
    assert parse_confirmation("yes", SYNONYMS) is True
    assert parse_confirmation("houdu", SYNONYMS) is True
    assert parse_confirmation("ಹೌದು", SYNONYMS) is True
    assert parse_confirmation("ಸರಿ", SYNONYMS) is True
    assert parse_confirmation("అవును", SYNONYMS) is True
    assert parse_confirmation("हाँ", SYNONYMS) is True
    assert parse_confirmation("no", SYNONYMS) is False
    assert parse_confirmation("illa", SYNONYMS) is False
    assert parse_confirmation("ಇಲ್ಲ", SYNONYMS) is False
    assert parse_confirmation("కాదు", SYNONYMS) is False
    assert parse_confirmation("नहीं", SYNONYMS) is False
    assert parse_confirmation("maybe", SYNONYMS) is None


def test_quantity_extraction_repeat_back():
    q = extract_quantity("I have 100 kg tomato", SYNONYMS)
    assert q and q["value"] == 100 and q["unit"] == "kg"
    q = extract_quantity("2 quintals", SYNONYMS)
    assert q and q["value"] == 2 and q["unit"] == "quintal"
    q = extract_quantity("5 tonnes", SYNONYMS)
    assert q and q["unit"] == "tonne"
    q = extract_quantity("50 ಕಿಲೋ", SYNONYMS)
    assert q and q["value"] == 50 and q["unit"] == "kg"
    q = extract_quantity("3 ಕ್ವಿಂಟಲ್", SYNONYMS)
    assert q and q["unit"] == "quintal"
    assert extract_quantity("no number here", SYNONYMS) is None


def test_quantity_carried_in_parse():
    p = parse_utterance("Kolar tomato bele 100 kg eshtu?", SYNONYMS, canonical_mandis=MANDIS)
    assert p["quantity"] and p["quantity"]["value"] == 100


def test_code_mixed_sentence_accepted():
    p = parse_utterance("Naale Kolar-alli tomato mandi rate eshtu?", SYNONYMS, canonical_mandis=MANDIS)
    assert p["lang"] == "kn"          # dominant language
    assert p["place"] == "Kolar"      # code-mixed place
    assert p["crop"] == "tomato"      # English word inside kn sentence
