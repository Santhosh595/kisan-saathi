"""Tests for the keyless demo voice script and clip lookup."""
from app import voice


def test_number_words_are_words_not_digits():
    assert voice.number_words(2039, "en") == "two thousand forty"  # rounded to nearest 5
    assert voice.number_words(150, "en") == "one hundred fifty"
    assert voice.number_words(2040, "kn") == "ಎರಡು ಸಾವಿರ ನಲವತ್ತು"
    assert voice.round5(2039.4) == 2040


def test_spoken_text_is_short_and_has_no_source_or_date():
    text = voice.spoken_text("price_sell", "en", mandi="Kolar", price=2039)
    assert len(text.split()) <= 25
    assert text.count(".") <= 2
    for hidden in ("SAMPLE", "2026", "1800", "http", "verify"):
        assert hidden not in text


def test_clips_exist_for_core_demo_phrases():
    for phrase in ("greeting", "crop_insurance", "payment_problem", "out_of_scope"):
        for lang in voice.SUPPORTED_LANGS:
            text = voice.spoken_text(phrase, lang)
            assert voice.clip_url(lang, text)
    assert voice.clip_url("kn", "text with no clip") is None
