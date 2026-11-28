"""Tests for the pure recommendation engine (app.recommend)."""
import math

from app.recommend import (
    ACTION_GO_TO, ACTION_SELL_TODAY, ACTION_WAIT,
    TREND_THRESHOLD_PCT, mandi_stats, recommend, trend_of,
)

KOLAR = "Kolar"


def mandi(name, prices, dates=None):
    days = dates or [f"2026-11-{21 + i}" for i in range(len(prices))]
    return {"mandi": name, "prices_7d": [{"date": d, "price": p} for d, p in zip(days, prices)]}


# ---------------- trend ----------------
def test_trend_rising_threshold():
    trend, pct = trend_of([100, 100, 100, 100, 103.0])
    assert trend == "rising" and pct >= TREND_THRESHOLD_PCT


def test_trend_falling_threshold():
    trend, pct = trend_of([100, 100, 100, 100, 96.0])
    assert trend == "falling" and pct <= -TREND_THRESHOLD_PCT


def test_trend_flat_inside_threshold():
    trend, _ = trend_of([100, 101, 99, 100, 102.0])  # +2% < 3%
    assert trend == "flat"
    trend, _ = trend_of([100, 100, 100, 100, 100.0])
    assert trend == "flat"


def test_trend_needs_window():
    assert trend_of([100, 101, 102]) == ("flat", 0.0)


def test_mandi_stats():
    s = mandi_stats(mandi("Kolar", [10, 20, 30, 40, 50, 60, 70]))
    assert s["today"] == 70
    assert s["n_days"] == 7
    assert math.isclose(s["avg_7d"], 40.0)
    assert s["mandi"] == "Kolar"


def test_mandi_stats_no_fabrication_on_empty():
    assert mandi_stats(mandi("Kolar", [])) is None
    assert mandi_stats({"mandi": "X"}) is None


# ---------------- GO TO rule ----------------
def test_go_to_when_nearby_mandi_above_threshold():
    mandis = [
        mandi("Kolar", [2000] * 7),
        mandi("Chintamani", [2100, 2100, 2100, 2100, 2100, 2100, 2150]),  # +150 exactly
        mandi("Mulbagal", [1900] * 7),
    ]
    rec = recommend(mandis, place=KOLAR, can_store=False, transport_threshold=150.0)
    assert rec["action"] == ACTION_GO_TO
    assert rec["mandi"] == "Chintamani"
    assert rec["reason"].endswith(".") and rec["reason"].count(".") >= 1


def test_go_to_requires_at_least_threshold():
    mandis = [mandi("Kolar", [2000] * 7), mandi("Chintamani", [2149] * 7)]  # +149
    rec = recommend(mandis, place=KOLAR, transport_threshold=150.0)
    assert rec["action"] != ACTION_GO_TO


def test_go_to_picks_highest_paying_candidate():
    mandis = [
        mandi("Kolar", [2000] * 7),
        mandi("Chintamani", [2200] * 7),
        mandi("Bengaluru-Yeshwanthpur", [2400] * 7),
    ]
    rec = recommend(mandis, place=KOLAR, transport_threshold=150.0)
    assert rec["mandi"] == "Bengaluru-Yeshwanthpur"


def test_go_to_threshold_configurable():
    mandis = [mandi("Kolar", [2000] * 7), mandi("Chintamani", [2060] * 7)]  # +60
    assert recommend(mandis, transport_threshold=150.0)["action"] != ACTION_GO_TO
    assert recommend(mandis, transport_threshold=50.0)["action"] == ACTION_GO_TO


def test_go_to_excludes_baseline_mandi():
    mandis = [mandi("Kolar", [2000] * 7)]
    rec = recommend(mandis, place=KOLAR, transport_threshold=150.0)
    assert rec["action"] != ACTION_GO_TO


def test_go_to_takes_precedence_over_sell_today():
    mandis = [mandi("Kolar", [1900, 1910, 1920, 1930, 1940, 1950, 2000]), mandi("Chintamani", [2300] * 7)]
    rec = recommend(mandis, transport_threshold=150.0)
    assert rec["action"] == ACTION_GO_TO


# ---------------- SELL TODAY rule ----------------
def test_sell_today_when_at_or_above_average_and_not_rising():
    mandis = [mandi("Kolar", [1950, 1960, 1955, 1975, 1980, 1990, 2010])]
    rec = recommend(mandis, place=KOLAR, transport_threshold=150.0)
    assert rec["action"] == ACTION_SELL_TODAY
    assert rec["reason_key"] == "sell_today_strong"
    assert rec["today"] >= rec["avg_7d"]


def test_sell_today_weak_when_below_average_not_rising():
    mandis = [mandi("Kolar", [2100, 2080, 2060, 2040, 2020, 2000, 1980])]  # falling
    rec = recommend(mandis, place=KOLAR, transport_threshold=150.0)
    assert rec["action"] == ACTION_SELL_TODAY
    assert rec["reason_key"] == "sell_today_weak"
    assert rec["weak"] is True


# ---------------- WAIT rule ----------------
def test_wait_when_rising_and_can_store():
    mandis = [mandi("Kolar", [1900, 1910, 1920, 1930, 1950, 1970, 2010])]  # rising
    rec = recommend(mandis, place=KOLAR, can_store=True, transport_threshold=150.0)
    assert rec["action"] == ACTION_WAIT
    assert rec["days"] == "2-3 days"


def test_rising_no_storage_sells_today():
    mandis = [mandi("Kolar", [1900, 1910, 1920, 1930, 1950, 1970, 2010])]
    rec = recommend(mandis, place=KOLAR, can_store=False, transport_threshold=150.0)
    assert rec["action"] == ACTION_SELL_TODAY
    assert rec["reason_key"] == "sell_today_rising_no_storage"


def test_rising_unknown_storage_asks_once():
    mandis = [mandi("Kolar", [1900, 1910, 1920, 1930, 1950, 1970, 2010])]
    rec = recommend(mandis, place=KOLAR, can_store=None, transport_threshold=150.0)
    assert rec["needs_can_store"] is True
    assert rec["action"] == ACTION_SELL_TODAY  # provisional until caller re-asks with can_store
    # re-evaluate with answer
    assert recommend(mandis, place=KOLAR, can_store=True, transport_threshold=150.0)["action"] == ACTION_WAIT


def test_rising_today_above_average_still_waits_if_can_store():
    # rising trend blocks rule 2; waits only if can store
    mandis = [mandi("Kolar", [1900, 1910, 1920, 1930, 1950, 1970, 2010])]
    rec = recommend(mandis, place=KOLAR, can_store=True, transport_threshold=150.0)
    assert rec["today"] >= rec["avg_7d"]
    assert rec["action"] == ACTION_WAIT


# ---------------- output shape ----------------
def test_mandi_table_sorted_and_top3():
    mandis = [mandi("Kolar", [2000] * 7), mandi("Chintamani", [2100] * 7),
              mandi("Srinivaspur", [1900] * 7), mandi("Mulbagal", [1800] * 7),
              mandi("Bengaluru-Yeshwanthpur", [2200] * 7)]
    rec = recommend(mandis, place=KOLAR, transport_threshold=150.0)
    todays = [m["today"] for m in rec["mandi_table"]]
    assert todays == sorted(todays, reverse=True)
    assert len(rec["top3"]) == 3
    assert rec["series"] and len(rec["series"]) <= 7
    # no fabricated data keys
    for m in rec["mandi_table"]:
        assert "prices" not in m


def test_no_data_never_fabricates():
    rec = recommend([], place=KOLAR)
    assert rec["ok"] is False and rec["mandi_table"] == [] and rec["top3"] == []
    rec = recommend([mandi("Kolar", [])], place=KOLAR)
    assert rec["ok"] is False
    rec = recommend([{"mandi": "Kolar", "prices_7d": [{"date": "x", "price": None}]}], place=KOLAR)
    assert rec["ok"] is False


def test_reason_is_one_sentence():
    mandis = [mandi("Kolar", [2000] * 7)]
    rec = recommend(mandis, place=KOLAR)
    assert rec["reason"].strip().endswith(".")
    assert len(rec["reason"].split(".")) <= 3  # one sentence (+abbrev tolerance)
