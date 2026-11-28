"""Tests for fuzzy matching (app.parsing.fuzzy_match + crop/mandi matching)."""
import json
from pathlib import Path

from app.parsing import extract_crop, extract_place, fuzzy_match

DATA = Path(__file__).resolve().parent.parent / "data"
SYNONYMS = json.loads((DATA / "synonyms.json").read_text(encoding="utf-8"))
MANDIS = ["Kolar", "Chintamani", "Srinivaspur", "Mulbagal", "Bengaluru-Yeshwanthpur"]

KOLAR_VARIANTS = SYNONYMS["mandi"]["Kolar"]["kn"] + SYNONYMS["mandi"]["Kolar"]["te"] + \
    SYNONYMS["mandi"]["Kolar"]["hi"] + SYNONYMS["mandi"]["Kolar"]["en"]
TOMATO_VARIANTS = sum(SYNONYMS["crop"]["tomato"].values(), [])


def test_fuzzy_exact_and_close():
    assert fuzzy_match("kolar", ["kolar", "chintamani"]) == "kolar"
    assert fuzzy_match("kollar", ["kolar", "chintamani"]) == "kolar"     # misspelling
    assert fuzzy_match("chintamni", ["kolar", "chintamani"]) == "chintamani"
    assert fuzzy_match("mulbagle", ["kolar", "mulbagal"]) == "mulbagal"
    assert fuzzy_match("xyzzy", ["kolar", "chintamani"], cutoff=0.72) is None


def test_fuzzy_kannada_variant():
    # Kannada spelling variant still maps to canonical synonym
    hit = fuzzy_match("ಕೋಲರ್", KOLAR_VARIANTS)
    assert hit is not None and hit in KOLAR_VARIANTS


def test_fuzzy_telugu_variant():
    hit = fuzzy_match("కోలార్", KOLAR_VARIANTS)
    assert hit is not None


def test_crop_pronunciation_variants():
    for variant in ["tomato", "tomate", "tomoto", "tamatar", "tamata", "ಟೊಮೆಟೊ", "ಟೊಮ್ಯಾಟೊ",
                    "ಟಮಾಟೊ", "టమాటా", "టమాట", "टमाटर"]:
        assert extract_crop(variant, SYNONYMS) == "tomato", variant


def test_crop_unknown_not_tomato():
    assert extract_crop("onion", SYNONYMS) is None
    assert extract_crop("ಈರುಳ್ಳಿ", SYNONYMS) is None  # onion in Kannada


def test_mandi_pronunciation_variants():
    cases = {
        "kollar": "Kolar", "kolar": "Kolar", "ಕೋಲಾರ": "Kolar", "ಕೋಲರ್": "Kolar", "కోలార్": "Kolar", "कोलार": "Kolar",
        "chintamni": "Chintamani", "chintamani": "Chintamani", "ಚಿಂತಾಮಣಿ": "Chintamani", "చింతమణి": "Chintamani", "चिंतामणि": "Chintamani",
        "srinivaspur": "Srinivaspur", "shrinivaspur": "Srinivaspur", "ಶ್ರೀನಿವಾಸಪುರ": "Srinivaspur", "శ్రీనివాసపుర": "Srinivaspur",
        "mulbagal": "Mulbagal", "mulbagilu": "Mulbagal", "ಮುಲಬಾಗಿಲು": "Mulbagal", "ముల్బగల్": "Mulbagal",
        "yeshwanthpur": "Bengaluru-Yeshwanthpur", "yashwantpur": "Bengaluru-Yeshwanthpur",
        "bengaluru": "Bengaluru-Yeshwanthpur", "bangalore": "Bengaluru-Yeshwanthpur",
        "ಯಶವಂತಪುರ": "Bengaluru-Yeshwanthpur", "ಬೆಂಗಳೂರು": "Bengaluru-Yeshwanthpur", "బెంగళూరు": "Bengaluru-Yeshwanthpur", "बेंगलूरु": "Bengaluru-Yeshwanthpur",
    }
    for variant, canon in cases.items():
        got = extract_place(variant, SYNONYMS, MANDIS)
        assert got == canon, f"{variant!r} -> {got!r}, expected {canon!r}"
