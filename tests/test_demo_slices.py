"""Tests for the three Round-2 demo slices (state/crop/language) and MSP rules."""
import json
from pathlib import Path

from app import integrations, parsing, recommend

DATA = Path(__file__).resolve().parent.parent / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


SYNONYMS = load("synonyms.json")
STATES = load("states.json")["states"]
CROPS = load("crops.json")["crops"]
SAMPLE = load("sample_prices.json")
MANDIS = sorted({m for s in STATES for d in s["districts"] for m in d["mandis"]})
CROP_BY_NAME = {c["name"]: c for c in CROPS}


def slice_for(state, district, crop):
    payload = integrations._sample_payload(state=state, district=district, crop=crop)
    assert payload["is_sample"] is True
    assert payload["fallback_reason"] is None
    return payload


def parse(text):
    return parsing.parse_utterance(text, SYNONYMS, canonical_mandis=MANDIS,
                                   states=STATES, crops=CROPS)


# ------------------------------------------------------------------ slice 1: Karnataka / tomato / Kannada
def test_karnataka_tomato_kannada():
    p = parse("Kolar tomato bele")
    assert p["lang"] == "kn"
    assert p["crop"] == "tomato"
    assert p["district"] == "Kolar" and p["state"] == "Karnataka"
    payload = slice_for("Karnataka", "Kolar", "tomato")
    assert len(payload["mandis"]) == 5
    rec = recommend.recommend(payload["mandis"], crop="tomato", place="Kolar",
                              baseline_mandi="Kolar",
                              is_msp_crop=CROP_BY_NAME["tomato"]["is_msp_crop"],
                              msp_value=CROP_BY_NAME["tomato"]["msp_value"],
                              msp_note=CROP_BY_NAME["tomato"]["msp_note"])
    assert rec["ok"] and rec["action"] == "SELL_TODAY"
    assert rec["today"] == 2010 and rec["avg_7d"] == 1975
    assert rec["is_msp_crop"] is False and rec["msp_advice"] is None


# ------------------------------------------------------------------ slice 2: Uttar Pradesh / wheat / Hindi
def test_uttar_pradesh_wheat_hindi():
    p = parse("कल लखनऊ में गेहूँ की कीमत क्या है?")
    assert p["lang"] == "hi"
    assert p["crop"] == "wheat"
    assert p["district"] == "Lucknow" and p["state"] == "Uttar Pradesh"
    payload = slice_for("Uttar Pradesh", "Lucknow", "wheat")
    assert len(payload["mandis"]) == 3
    info = CROP_BY_NAME["wheat"]
    rec = recommend.recommend(payload["mandis"], crop="wheat", place="Lucknow",
                              baseline_mandi="Lucknow",
                              is_msp_crop=info["is_msp_crop"], msp_value=info["msp_value"],
                              msp_note=info["msp_note"])
    assert rec["ok"] and rec["action"] == "SELL_TODAY"
    assert rec["today"] == 2390 and rec["trend"] == "flat"
    assert rec["is_msp_crop"] is True
    assert rec["msp_reason_key"] == "msp_check_official"
    assert "check" in rec["msp_advice"].lower()


# ------------------------------------------------------------------ slice 3: Maharashtra / onion / Marathi
def test_maharashtra_onion_marathi():
    text = "नाशिकमध्ये कांद्याचा भाव किती आहे?"
    assert parsing.detect_language(text, SYNONYMS["romanized_kannada"],
                                   disambiguation=SYNONYMS["language_disambiguation"]) == "mr"
    p = parse(text)
    assert p["lang"] == "mr"
    assert p["crop"] == "onion"
    assert p["district"] == "Nashik" and p["state"] == "Maharashtra"
    payload = slice_for("Maharashtra", "Nashik", "onion")
    assert len(payload["mandis"]) == 5
    rec = recommend.recommend(payload["mandis"], crop="onion", place="Nashik",
                              baseline_mandi="Nashik",
                              is_msp_crop=CROP_BY_NAME["onion"]["is_msp_crop"],
                              msp_value=CROP_BY_NAME["onion"]["msp_value"],
                              msp_note=CROP_BY_NAME["onion"]["msp_note"])
    assert rec["ok"] and rec["action"] == "SELL_TODAY"
    assert rec["reason_key"] == "sell_today_weak"
    assert rec["today"] == 2025 and rec["today"] < rec["avg_7d"]
    assert rec["is_msp_crop"] is False and rec["msp_advice"] is None


# ------------------------------------------------------------------ language disambiguation
def test_devanagari_hindi_vs_marathi():
    dis = SYNONYMS["language_disambiguation"]
    assert parsing.detect_language("क्या कीमत है?", SYNONYMS["romanized_kannada"], disambiguation=dis) == "hi"
    assert parsing.detect_language("भाव किती आहे?", SYNONYMS["romanized_kannada"], disambiguation=dis) == "mr"
    # unsure -> legacy Hindi default for Devanagari, English for Latin script
    assert parsing.detect_language("कोलार", SYNONYMS["romanized_kannada"], disambiguation=dis) == "hi"
    assert parsing.detect_language("xyz abc", SYNONYMS["romanized_kannada"], disambiguation=dis) == "en"
    # romanised Marathi
    assert parsing.detect_language("Nashik kanda bhav kiti", SYNONYMS["romanized_kannada"],
                                   disambiguation=dis) == "mr"


# ------------------------------------------------------------------ MSP handling
def test_msp_value_is_never_invented():
    for crop in CROPS:
        assert crop["msp_value"] is None
        assert crop["verify_flag"] is True
        assert crop["msp_note"]


def test_msp_near_or_below_when_value_supplied():
    wheat = slice_for("Uttar Pradesh", "Lucknow", "wheat")
    assert recommend.recommend(wheat["mandis"], crop="wheat", place="Lucknow",
                               baseline_mandi="Lucknow", is_msp_crop=True,
                               msp_value=2400.0)["msp_reason_key"] == "msp_near_or_below"
    assert recommend.recommend(wheat["mandis"], crop="wheat", place="Lucknow",
                               baseline_mandi="Lucknow", is_msp_crop=True,
                               msp_value=2000.0)["msp_reason_key"] == "msp_above"


def test_no_slice_never_fabricates_prices():
    # Meerut is in the registry but has no SAMPLE DATA slice.
    payload = integrations._sample_payload(state="Uttar Pradesh", district="Meerut", crop="wheat")
    assert payload["mandis"] == []
    assert payload["data_date"] is None
    assert payload["fallback_reason"]
    rec = recommend.recommend(payload["mandis"], crop="wheat", place="Meerut")
    assert rec["ok"] is False and rec["mandi_table"] == []


# ------------------------------------------------------------------ registry-driven data
def test_registries_cover_all_slices():
    assert {s["name"] for s in STATES} == {"Karnataka", "Uttar Pradesh", "Maharashtra"}
    assert {c["name"] for c in CROPS} == {"tomato", "wheat", "onion"}
    assert {(s["state"], s["district"], s["crop"]) for s in SAMPLE["slices"]} == {
        ("Karnataka", "Kolar", "tomato"),
        ("Karnataka", "Chikkaballapur", "tomato"),
        ("Uttar Pradesh", "Lucknow", "wheat"),
        ("Uttar Pradesh", "Kanpur", "wheat"),
        ("Maharashtra", "Nashik", "onion"),
        ("Maharashtra", "Pune", "onion"),
    }
    for s in SAMPLE["slices"]:
        for m in s["mandis"]:
            assert len(m["prices_7d"]) == 7
            assert all(isinstance(p["price"], (int, float)) and p["price"] > 0 for p in m["prices_7d"])


def test_extra_slices_are_usable():
    for state, district, crop in [
        ("Karnataka", "Chikkaballapur", "tomato"),
        ("Uttar Pradesh", "Kanpur", "wheat"),
        ("Maharashtra", "Pune", "onion"),
    ]:
        payload = slice_for(state, district, crop)
        assert payload["fallback_reason"] is None
        assert payload["data_date"] == "2026-11-27"
        rec = recommend.recommend(payload["mandis"], crop=crop, place=district,
                                  baseline_mandi=district)
        assert rec["ok"] and rec["action"] == recommend.ACTION_SELL_TODAY


def test_second_payment_rights_entry():
    from app import knowledge
    kb = load("knowledge_base.json")
    ans = knowledge.answer_query("no receipt and unexplained deduction", kb, lang="en")
    assert ans["matched"] and ans["id"] == "payment_receipt_deduction"
    assert ans["source_name"] and ans["last_checked"] and ans["verify_flag"] is True
    assert ans["disclaimer"].endswith("your local Raitha Samparka Kendra.")
