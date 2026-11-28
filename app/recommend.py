"""Recommendation engine: pure, deterministic, no I/O, no API keys.

Rules (all per mandi, any registered crop, modal price per quintal, 7-day series):

  today      = latest price
  avg_7d     = mean of available prices (up to 7 days)
  trend      = price change over last 3 days vs 3 days before:
                 rising  if pct >= +TREND_THRESHOLD_PCT (3%)
                 falling if pct <= -TREND_THRESHOLD_PCT
                 flat    otherwise

  1. GO TO      - a nearby mandi today >= baseline(Kolar) today + TRANSPORT_THRESHOLD
                  (default 150 INR/quintal; configurable). Pick highest price.
  2. SELL TODAY - today >= 7-day average AND trend is not rising.
  3. WAIT       - trend rising AND farmer can store (can_store=True) -> WAIT 2-3 days.
                  If trend rising and can_store is None, output needs_can_store=True
                  (caller asks once) with provisional action SELL_TODAY.
  4. SELL TODAY - otherwise; 'prices are weak' note when today < 7-day average.

MSP crops: the existing advice is unchanged, but an extra `msp_advice` is added.
No MSP amount is stored in this demo (msp_value is always null): we tell the
farmer to check the official MSP. If a real value is supplied by a caller and
today's price is near/below it, we advise checking official procurement.
Always exactly one sentence of reason. Never fabricates numbers: mandis with no
usable price series are dropped; empty data -> error result, not guessed numbers.
"""
from __future__ import annotations

from datetime import datetime

TREND_THRESHOLD_PCT = 3.0
TREND_WINDOW_DAYS = 3
TRANSPORT_THRESHOLD_DEFAULT = 150.0
BASELINE_MANDI = "Kolar"
WAIT_DAYS = "2-3 days"

ACTION_SELL_TODAY = "SELL_TODAY"
ACTION_WAIT = "WAIT"
ACTION_GO_TO = "GO_TO"

SERIES_MIN_POINTS = 1


def _parse_date(s):
    if not s:
        return None
    s = str(s).strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%d.%m.%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _series(mandi: dict) -> list[tuple]:
    """Extract sorted [(date_or_None, price)] chronological series."""
    raw = mandi.get("prices_7d") or mandi.get("prices") or []
    pts = []
    for item in raw:
        if isinstance(item, (int, float)):
            pts.append((None, float(item)))
        elif isinstance(item, dict):
            price = item.get("price", item.get("modal_price", item.get("Modal_Price")))
            if price is None:
                continue
            try:
                pts.append((_parse_date(item.get("date", item.get("Arrival_Date"))), float(price)))
            except (TypeError, ValueError):
                continue
    # stable sort by date when dates are present; undated keep input order
    if any(d for d, _ in pts):
        pts.sort(key=lambda x: (x[0] is None, x[0] or datetime.min.date()))
    return pts


def _mandi_name(mandi: dict) -> str:
    return str(mandi.get("mandi") or mandi.get("name") or mandi.get("Market") or "").strip()


def trend_of(prices, threshold: float = TREND_THRESHOLD_PCT, window: int = TREND_WINDOW_DAYS) -> tuple[str, float]:
    """Return (trend, pct_change_over_window). Needs window+1 points else ('flat', 0.0)."""
    pts = [float(p) for p in prices]
    if len(pts) < window + 1 or pts[-window - 1] == 0:
        return ("flat", 0.0)
    pct = (pts[-1] - pts[-window - 1]) / abs(pts[-window - 1]) * 100.0
    if pct >= threshold:
        return ("rising", round(pct, 2))
    if pct <= -threshold:
        return ("falling", round(pct, 2))
    return ("flat", round(pct, 2))


def mandi_stats(mandi: dict) -> dict | None:
    """Per-mandi stats; None if no usable price series (never fabricate)."""
    pts = _series(mandi)
    if len(pts) < SERIES_MIN_POINTS:
        return None
    prices = [p for _, p in pts]
    recent = prices[-7:]
    today = recent[-1]
    avg = sum(recent) / len(recent)
    trend, pct = trend_of(recent)
    return {
        "mandi": _mandi_name(mandi),
        "today": round(today, 2),
        "avg_7d": round(avg, 2),
        "n_days": len(recent),
        "trend": trend,
        "pct_3day": pct,
        "series": [{"date": d.isoformat() if d else None, "price": p} for d, p in pts[-7:]],
        "prices": recent,
    }


def recommend(mandis, crop: str = "tomato", place: str | None = None,
              can_store=None, transport_threshold: float = TRANSPORT_THRESHOLD_DEFAULT,
              baseline_mandi: str = BASELINE_MANDI, is_msp_crop: bool = False,
              msp_value=None, msp_note: str | None = None) -> dict:
    """Pure recommendation. `mandis`: list of {mandi, prices_7d:[{date,price}...]}.

    can_store: True / False / None (None => needs_can_store when trend rising).
    msp_value is never invented: None means 'check the official MSP'.
    """
    place = (place or baseline_mandi or "").strip()
    stats = []
    for m in mandis or []:
        s = mandi_stats(m)
        if s and s["mandi"]:
            stats.append(s)

    if not stats:
        return {
            "ok": False, "action": None, "crop": crop, "place": place,
            "reason": "No price data available right now; please check again later.",
            "reason_key": "no_data", "mandi_table": [], "top3": [], "needs_can_store": False,
            "is_msp_crop": is_msp_crop, "msp_value": None,
            "msp_reason_key": "msp_check_official" if is_msp_crop else None,
            "msp_advice": (msp_note or "Official MSP is not stored here; check the official MSP and procurement option.")
                          if is_msp_crop else None,
        }

    def find(name):
        low = name.lower()
        for s in stats:
            if s["mandi"].lower() == low:
                return s
        return None

    table = sorted(stats, key=lambda s: s["today"], reverse=True)
    public_table = [{k: v for k, v in s.items() if k != "prices"} for s in table]

    # chosen mandi: user's place if we have data, else baseline, else best
    chosen = find(place) or find(baseline_mandi) or table[0]

    # baseline for GO TO: Kolar if present, else the user's mandi, else first
    base = find(baseline_mandi) or find(place) or table[0]
    base_today = base["today"]

    # ---- Rule 1: GO TO a nearby mandi paying >= transport_threshold above baseline
    candidates = [s for s in stats
                  if s["mandi"].lower() != base["mandi"].lower()
                  and s["today"] >= base_today + transport_threshold]
    candidates.sort(key=lambda s: s["today"], reverse=True)

    needs_can_store = False
    if candidates:
        target = candidates[0]
        diff = round(target["today"] - base_today, 2)
        action = ACTION_GO_TO
        mandi_out = target["mandi"]
        reason = (f"{target['mandi']} pays {diff:.0f} rupees more per quintal than {base['mandi']} today; "
                  f"that is above your transport cost of {transport_threshold:.0f}, so go to {target['mandi']}.")
        reason_key = "go_to"
    else:
        mandi_out = chosen["mandi"]
        today = chosen["today"]
        avg = chosen["avg_7d"]
        trend = chosen["trend"]
        # ---- Rule 2: SELL TODAY (today >= 7-day average, not rising)
        if today >= avg and trend != "rising":
            action = ACTION_SELL_TODAY
            reason = f"Today's price {today:.0f} is at or above the 7-day average {avg:.0f} and not rising; sell today."
            reason_key = "sell_today_strong"
        # ---- Rule 3: WAIT 2-3 days when rising and farmer can store
        elif trend == "rising" and can_store is True:
            action = ACTION_WAIT
            reason = f"Prices are rising ({chosen['pct_3day']:+.1f}% over 3 days); if you can store safely, wait 2-3 days."
            reason_key = "wait_rising"
        else:
            # ---- Rule 4: SELL TODAY otherwise
            action = ACTION_SELL_TODAY
            if trend == "rising":
                if can_store is None:
                    needs_can_store = True
                reason = ("Prices are rising; you can wait 2-3 days only if you can store safely. "
                          "Otherwise sell today.") if can_store is None else \
                        f"Prices are rising but you cannot store; sell today at {today:.0f}."
                reason_key = "wait_rising" if can_store is None else "sell_today_rising_no_storage"
            elif today < avg:
                reason = f"Today's price {today:.0f} is below the 7-day average {avg:.0f}; prices are weak, sell today."
                reason_key = "sell_today_weak"
            else:
                reason = f"Sell today at {today:.0f}; no strong reason to wait."
                reason_key = "sell_today_weak"
            if can_store is None and trend == "rising":
                needs_can_store = True

    # ---- MSP handling: no invented amounts; advice is in addition to the sale rule
    msp_reason_key, msp_advice = None, None
    if is_msp_crop:
        if msp_value is None:
            msp_reason_key = "msp_check_official"
            msp_advice = (msp_note or "Official MSP is not stored here; check the official MSP and procurement option.")
        else:
            try:
                official = float(msp_value)
                if chosen["today"] <= official * 1.05:
                    msp_reason_key = "msp_near_or_below"
                    msp_advice = "Today's price is near or below the official MSP; check the official procurement option."
                else:
                    msp_reason_key = "msp_above"
                    msp_advice = "Today's price is above the official MSP; you may also check official procurement terms."
            except (TypeError, ValueError):
                msp_reason_key = "msp_check_official"
                msp_advice = "Official MSP is not available; check the official MSP and procurement option."

    src_series = chosen["series"]
    return {
        "ok": True,
        "action": action,
        "mandi": mandi_out,
        "days": WAIT_DAYS if action == ACTION_WAIT else None,
        "reason": reason,
        "reason_key": reason_key,
        "weak": bool(chosen["today"] < chosen["avg_7d"]),
        "needs_can_store": needs_can_store,
        "crop": crop,
        "place": place,
        "can_store": can_store,
        "transport_threshold": transport_threshold,
        "baseline_mandi": base["mandi"],
        "baseline_today": base_today,
        # chosen-mandi facts (also at top level for convenience)
        "today": chosen["today"],
        "avg_7d": chosen["avg_7d"],
        "trend": chosen["trend"],
        "pct_3day": chosen["pct_3day"],
        "series": src_series,
        "series_mandi": chosen["mandi"],
        # comparison + chart data
        "mandi_table": public_table,
        "top3": public_table[:3],
        "is_msp_crop": is_msp_crop,
        "msp_value": msp_value if is_msp_crop else None,
        "msp_reason_key": msp_reason_key,
        "msp_advice": msp_advice,
    }
