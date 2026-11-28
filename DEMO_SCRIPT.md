# Kisan Saathi — 3-minute demo script

Total 3:00. Run `docker compose up --build`, open **http://localhost:8000**.
Default language chip = **ಕನ್ನಡ (Kannada)**. No keys set = demo mode.

---

## 0:00–0:30 — Problem (30s)

> "Kolar has ~50,000 small tomato farmers. They sell to a local mandi or
> commission agent on a phone in a noisy, crowded market. They can't read dense
> apps; they need a voice answer to ONE question — *where and when to sell* —
> plus quick answers about schemes and 'did the trader really pay me?'.
> Kannada first, Telugu/Hindi/English, works with patchy data and no reading.
> Kisan Saathi answers by voice + one big colour-coded card, with honest
> sample-data labelling and no invented numbers."

Show screen: one big mic, language chips, **Demo mode, sample data** banner,
**API key not set, running in demo mode**, disclaimer footer.

## 0:30–2:00 — Live flow in Kannada (90s)

1. **Greeting** (auto-spoken on open): ನಮಸ್ಕಾರ! ನಾನು ಕಿಸಾನ್ ಸಾಥಿ… *(mic pulses)*.
2. Press mic (or type) and say / type:
   **"ನಾಳೆ ಕೋಲಾರಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?"**
   *(Naale Kolar-alli tomato bele eshtu? — note romanised + code-mixing works too:
   "Naale Kolar-alli tomato bele eshtu?")*
3. **Language detected = kn.** If mandi/crop were missing, exactly **one**
   follow-up; default **ಕೋಲಾರ್ (Kolar)**. Say **"ಹೌದು"** or press **✓**.
   *(any quantity you said, e.g. "100 kg", is repeated back before use.)*
4. Result card in Kannada, <20s spoken:
   **ಇಂದೇ ಮಾರಿ / SELL TODAY** (or WAIT 2-3 days / GO TO [mandi]),
   reason in one sentence, today vs 7-day avg, trend, **inline 7-day chart**,
   **top-3 mandis**, **replay**, **copy/share**, and
   **ಮೂಲ: SAMPLE DATA … ದಿನಾಂಕ …** (source + date).
   *(If trend rising, it asks once: "ನೀವು 2-3 ದಿನ ಸಂಗ್ರಹ ಮಾಡಬಹುದೇ?" ✓/✗.)*
5. **Follow-up in same conversation** — **"ಯಾವ ಯೋಜನೆಗಳಿವೆ?" /
   "PMFBY ವಿಮೆ?" / "PM-ಕಿಸಾನ್?" / "ವ್ಯಾಪಾರಿ ಪಾವತಿ ಮಾಡಲಿಲ್ಲ"** → short answer
   **only** from the knowledge base, source + date + verify + helpline
   **1800-180-1551** + disclaimer. (English works too; chips switch language.)
6. **"ಬೇರೇನಾದರೂ ಕೇಳಬೇಕೇ? Anything else?"** + button; copy/share summary.

## 2:00–2:30 — Failure handling (30s)

1. **Noise / misheard**: speak garbage, or say nothing.
   → **"ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ, ದಯವಿಟ್ಟು ಫೋನ್‌ಗೆ ಹತ್ತಿರ ಮತ್ತೆ ಹೇಳಿ"**
   *(I couldn't hear clearly, please say it again closer to the phone)* +
   **retry** button. Type `zzzzz` → same. Confidence <0.6 → same.
2. **After 2 consecutive failures** → **tap-to-choose** screen:
   big **🍅 tomato** + **mandi icons** (Kolar / Chintamani / Srinivaspur /
   Mulbagal / Bengaluru-Yeshwanthpur). No reading required.
3. **Sample-data label**: prices always shown **SAMPLE DATA** + source + date;
   on data/network failure → cached **with date** → sample; guessed numbers
   never shown; banner shows Demo/Live. (Typed + tap keep working if the
   microphone or voice pack is missing.)

## 2:30–3:00 — Dependencies & launch plan (30s)

- **Stack**: Python 3.11 FastAPI + uvicorn; plain HTML/CSS/vanilla JS; JSON
  files; no DB; one Docker container.
- **Run**: `docker compose up --build` → http://localhost:8000. No keys = demo.
- **Optional keys** (server-side `.env`, never committed): `SARVAM_API_KEY`
  (Sarvam voice, fallback to browser speech), `DATA_GOV_API_KEY` (Agmarknet
  live prices, fallback to cached + sample, banner shows live + date),
  `OPENAI_API_KEY` (optional LLM, rule-based fallback).
- **Safety/cost**: keys never reach the browser; per-IP rate limit; 8s timeouts;
  price cache TTL; no audio stored; no transcripts logged; visible disclaimer.
- **Launch plan**: start in Kolar with a local Raitha Samparka Kendra; pilot
  offline-first on basic Android + local language packs; verify scheme text with
  the Kisan Call Centre **1800-180-1551**; add more mandis/languages later.
- **Tests**: `pytest -q` — recommend rules, language detection, intent
  extraction, fuzzy matching.
