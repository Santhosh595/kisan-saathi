"""Tests for the expanded multi-state, multi-crop demo registry and SAMPLE DATA."""
import json
from pathlib import Path

from app import integrations, knowledge, parsing, recommend

DATA = Path(__file__).resolve().parent.parent / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


SYN = load("synonyms.json")
STATES = load("states.json")["states"]
CROPS_DOC = load("crops.json")
CROPS = CROPS_DOC["crops"]
SAMPLE = load("sample_prices.json")
KB = load("knowledge_base.json")
MANDIS = sorted({m for s in STATES for d in s["districts"] for m in d["mandis"]})


def parse(text):
    return parsing.parse_utterance(text, SYN, canonical_mandis=MANDIS, states=STATES, crops=CROPS)


def slice_for(state, district, crop):
    payload = integrations._sample_payload(state=state, district=district, crop=crop)
    assert payload["is_sample"] is True
    return payload


DEMO = [
    ("Karnataka", "Kolar", "kn", "tomato", "Kolar tomato bele"),
    ("Uttar Pradesh", "Lucknow", "hi", "wheat", "लखनऊ गेहूँ भाव"),
    ("Maharashtra", "Nashik", "mr", "onion", "नाशिक कांदा भाव"),
    ("Punjab", "Ludhiana", "hi", "rice", "लुधियाना चावल भाव"),
    ("Madhya Pradesh", "Indore", "hi", "soybean", "इंदौर सोयाबीन भाव"),
    ("Tamil Nadu", "Chennai", "en", "banana", "Chennai banana price"),
    ("Telangana", "Hyderabad", "te", "chilli", "Hyderabad mirapakaya dhara"),
    ("Bihar", "Patna", "hi", "potato", "पटना आलू भाव"),
]


def test_registry_covers_demo_states():
    assert len(STATES) == 8
    assert {s["name"] for s in STATES} == {d[0] for d in DEMO}
    assert sum(len(s["districts"]) for s in STATES) >= 19
    assert len(CROPS) >= 25
    assert {c["category"] for c in CROPS} == {
        "Grains", "Vegetables", "Fruits", "Pulses", "Cash crops"
    }


def test_every_demo_combo_parses_and_recommends():
    for state, district, lang, crop, text in DEMO:
        p = parse(text)
        assert p["lang"] == lang, (text, p["lang"])
        assert p["crop"] == crop, (text, p["crop"])
        assert p["state"] == state, (text, p["state"])
        assert p["district"] == district, (text, p["district"])
        assert p["understood"] is True
        payload = slice_for(state, district, crop)
        assert payload["mandis"] and payload["fallback_reason"] is None
        assert payload["data_date"] == "2026-11-27"
        rec = recommend.recommend(payload["mandis"], crop=crop, place=district,
                                  baseline_mandi=district)
        assert rec["ok"] and rec["action"] in ("SELL_TODAY", "WAIT", "GO_TO")
        assert rec["mandi_table"] and rec["series"]


def test_all_slices_are_labelled_seven_day_samples():
    assert len(SAMPLE["slices"]) >= 35
    assert SAMPLE["is_sample"] is True
    for s in SAMPLE["slices"]:
        assert s["data_date"] == "2026-11-27"
        assert s["mandis"]
        for m in s["mandis"]:
            assert len(m["prices_7d"]) == 7
            assert all(isinstance(p["price"], (int, float)) and p["price"] > 0
                       for p in m["prices_7d"])


def test_no_msp_amount_anywhere():
    for crop in CROPS:
        assert crop["msp_value"] is None
        assert crop["verify_flag"] is True
        assert crop["msp_note"]
        assert crop["unit"] == "INR per quintal"


def test_msp_crop_advice_is_pure():
    payload = slice_for("Uttar Pradesh", "Lucknow", "wheat")
    crop = next(c for c in CROPS if c["name"] == "wheat")
    rec = recommend.recommend(payload["mandis"], crop="wheat", place="Lucknow",
                              baseline_mandi="Lucknow", is_msp_crop=crop["is_msp_crop"],
                              msp_value=crop["msp_value"], msp_note=crop["msp_note"])
    assert rec["is_msp_crop"] is True
    assert rec["msp_reason_key"] == "msp_check_official"
    assert "check" in rec["msp_advice"].lower()


def test_state_scheme_entries_and_legal_entry():
    for state, *_ in DEMO:
        ans = knowledge.answer_query(f"{state} current scheme", KB, lang="en")
        assert ans["matched"]
        assert ans["verify_flag"] is True
        assert ans["disclaimer"].endswith("your local Raitha Samparka Kendra.")
    legal = knowledge.answer_query("legal advice helpline", KB, lang="en")
    assert legal["matched"] and legal["id"] == "legal_advice_basics"


def test_missing_slice_never_fabricates_prices():
    payload = integrations._sample_payload(state="Uttar Pradesh", district="Meerut", crop="wheat")
    assert payload["mandis"] == []
    assert payload["data_date"] is None
    assert payload["fallback_reason"]
    rec = recommend.recommend(payload["mandis"], crop="wheat", place="Meerut")
    assert rec["ok"] is False


def test_mango_without_local_slice_has_helpful_fallback():
    payload = integrations._sample_payload(state="Karnataka", district="Kolar", crop="mango")
    assert payload["mandis"] == []
    # Mango has no local slice; the app never invents a price for it.
    elsewhere = [s for s in SAMPLE["slices"] if s["crop"] == "mango"]
    assert elsewhere == []  # no invented mango slice exists
    local = sorted({s["crop"] for s in SAMPLE["slices"]
                    if s["state"] == "Karnataka" and s["district"] == "Kolar"})
    assert "tomato" in local and "mango" not in local


def test_english_is_safe_default_when_unsure():
    assert parsing.detect_language("what is the price", SYN["romanized_kannada"],
                                   SYN["language_disambiguation"]) == "en"
