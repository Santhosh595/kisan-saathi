# Kisan Saathi — 3-minute Round 2 demo script

**Theme:** livelihoods and small business. One flow, eight states, 25 crops.
Run `docker compose up --build`, open http://localhost:8000. No `.env`, no keys.
The app starts in English; language chips switch kn/hi/mr/te/en.

## 0:00–0:30 — Problem (30s)
> "A small farmer standing in a noisy mandi needs one answer: *should I sell
> today, wait, or go to another mandi?* Reading-heavy apps fail; language,
> low literacy and patchy data get in the way. Kisan Saathi is voice-first,
> asks one district question, confirms, and gives one colour-coded answer with
> source and date. Round 2 shows **any farmer**, not one district: Karnataka
> tomato, Uttar Pradesh wheat, Maharashtra onion — all from data files."

Show: mic button, language chips (kn/te/hi/mr/en), **"Demo mode, sample data"**,
key-not-set notice, disclaimer, and the one-time district prompt.

## 0:30–2:00 — Live flow (90s)
0. **Ask-column + Setup + Voice check** (20s): on the right, tap any of the 24
   example questions in English/Kannada/Hindi/Marathi/Telugu. The agent speaks
   back through the offline demo voice and shows the same text in the 🔊 panel.
   Setup: English-first setup shows **state → district →
   crop category → crop**. Tap Punjab → Ludhiana → Grains → rice. Tap **Check
   voice** to hear and read a phrase and repeat it → honest PASS/FAIL. Language
   chips can switch to Kannada, Hindi, Marathi or Telugu at any time.
1. **District** (first open): say "Kolar" or tap 📍 Kolar. Stored in browser
   localStorage only. Mic pulses, greeting spoken.
2. **Karnataka / tomato / Kannada** (≈30s): type or say `Kolar tomato bele`
   → language detected kn → confirm " tomato near Kolar, correct?" ✓ →
   **SELL TODAY** card, ₹2010 vs ₹1975 avg, inline 7-day chart, top-3 mandis,
   "Source: SAMPLE DATA …, date: 2026-11-27", replay + copy/share, "Anything else?".
3. **Uttar Pradesh / wheat / Hindi** (≈30s): tap language chip हिन्दी or type
   `कल लखनऊ में गेहूँ की कीमत क्या है?` → district Lucknow, crop गेहूँ →
   SELL TODAY plus **"check official MSP"** note. Emphasise: **no MSP amount is
   stored** — wheat `msp_value` is `null`, the app tells the farmer to verify.
4. **Maharashtra / onion / Marathi** (≈30s): type
   `नाशिकमध्ये कांद्याचा भाव किती आहे?` → Devanagari disambiguation picks
   **Marathi** (not Hindi) → onion → falling trend → SELL TODAY "prices are weak".
   Then ask `PMFBY विमा योजना?` → short KB answer with source, date, verify and
   helpline 1800-180-1551. Note translations are **not native-speaker reviewed**.

## 2:00–2:30 — Failure handling (30s)
- Say nothing / garbage / recognition confidence <0.6 → "I couldn't hear clearly,
  please say it again closer to the phone" + retry. After **2 failures** →
  tap-to-choose with crop icons (🍅 tomato / 🌾 wheat / 🧅 onion) and mandis from
  the selected district's registry. Typing always works.
- Missing voice pack or unsupported browser recognition → clear on-screen note +
  type/tap fallback. Specific errors are shown (mic blocked / no sound / network)
  in the selected language **and English**; a live meter shows mic input.
  Open **/?debug=1** to show the browser, permission state, last error and the
  **Test mic** results for en/hi/kn/mr/te (real tests, never simulated).
  A district with **no sample slice** → honest "no price data" message, never
  invented numbers. All prices labelled **SAMPLE DATA**.

## 2:30–3:00 — Dependencies & launch plan (30s)
- Python 3.11 FastAPI + uvicorn, vanilla JS, JSON registries, one Docker image.
- `docker compose up --build` → http://localhost:8000; no keys needed; optional
  `.env.example` lists **every** env var with placeholders (treated as unset).
- Optional: `SARVAM_API_KEY` (voice; fallback browser), `DATA_GOV_API_KEY`
  (Agmarknet; fallback cached-with-date → sample), `OPENAI_API_KEY` (fallback
  rule-based), `TRANSPORT_THRESHOLD` (GO TO).
- Safety/cost: keys server-side, per-IP rate limit, 8s timeouts, price cache,
  no audio/transcript storage, visible disclaimer.
- Launch: pilot with one mandi per state; verify scheme text with Kisan Call
  Centre 1800-180-1551; collect native-speaker translations; add live API keys
  only after field names are verified. `pytest -q` → 64 tests.
