# Kisan Saathi (किसान साथी / किसान साथी)

**Repo:** https://github.com/Santhosh595/kisan-saathi

**Voice-first "where and when to sell" assistant for small farmers.** Round 2 demo
covers **8 states, 19 districts, 25 crops in 5 categories**, driven by registries in
`data/*.json`, not hardcoded in code. It starts in **English**; language chips switch
kn/hi/mr/te/en. ONE core flow only:
voice (or typed/tapped) question → confirmation → colour-coded advice card with
7-day chart, top-3 mandis, source + date, replay/share, then "Anything else?".
The result card also shows **all mandis** with prices and differences, an inline
7-day line chart, a price-share donut chart, and a clearly labelled trend-based
indication (never a fabricated forecast).
Scheme and payment-rights questions come from a local knowledge base only.

**Voice is primary.** Typing and tapping are fallbacks. No API keys are needed.
The exact spoken answer is also shown in a highlighted "🔊" text panel with a
**Repeat** button, so the user can read/replay what was said even when the
device has no voice pack. Browser speech uses an exact language voice when
available, otherwise the closest installed voice; audio still depends on the
device/browser. If a crop
has no sample price in the chosen district, the app says so and lists the
sample crops that *are* available there instead of showing nothing.

---

## 1. One-command start

```bash
git clone https://github.com/Santhosh595/kisan-saathi.git
cd kisan-saathi
docker compose up --build
# open http://localhost:8000
```

`docker compose up` also works: no `.env` file, no real keys. If a live feature
needs a key, the UI shows **"API key not set, running in demo mode"** and keeps
working with browser speech + SAMPLE DATA.

Without Docker: `pip install -r requirements.txt` then
`uvicorn app.main:app --host 0.0.0.0 --port 8000`.

### Voice troubleshooting (read this before judging the mic)
**Use Google Chrome on desktop for voice; allow the microphone; internet is
needed for browser speech.** Chrome's Web Speech API sends audio to **Google's
online speech service** (no API key, no billing for this app). Firefox/Safari
often lack or limit it; typing and tapping still work. This app does not store
audio or transcripts.

### Guided Voice check (do this first)
Tap the big **"Check voice"** button under the mic. The app **says a short
sentence** and shows the same text; repeat it aloud. It then listens **once**
with the selected language and shows an honest result:
- **PASS** — what it heard matched the phrase;
- **FAIL** — the exact error ("No sound detected…", "Microphone is blocked…",
  low confidence, or a percentage match) **plus what it actually heard**.
Nothing is simulated. The check uses Google Chrome's speech service, so it
needs internet; audio is never stored. If it fails, try another language chip
or type/tap below.

- Open **http://localhost:8000** (or an HTTPS deployment). Browsers block the
  mic on plain-HTTP LAN addresses. Chrome asks for mic permission — click Allow.
- The bar beside the mic is a **live level meter** (`getUserMedia` +
  `AnalyserNode`). If it stays empty, the UI shows the *actual* reason, e.g.
  "Microphone is blocked, allow it in the address bar", "No microphone found…",
  or "No sound detected…" — in the selected language **and English**.
- If a specific language (`kn-IN`, `mr-IN`, `te-IN`, `hi-IN`) errors or hears
  nothing, the app retries once (no-speech auto-restart), then tries
  `hi-IN`/`en-IN` and tells you which recognition language was used. That is
  the "Trying Hindi/English recognition" message — you can also tap a language
  chip or type at any time; you are not required to switch.
- If browser recognition is missing or keeps failing, the mic records up to
  ~8 seconds and posts it to `/api/stt`. With no key that endpoint honestly
  returns **501 "key not set"** and the UI shows the tap/type fallback. Audio is
  never stored; no transcript is logged.
- Typing and tapping always work, so the demo is never blocked by a bad mic.

**Debug panel:** open **http://localhost:8000/?debug=1** to see browser,
SpeechRecognition support, mic permission, selected language, last error and the
recognition language used. **Test mic** runs a real 4-second recognition test
for `en-IN`, `hi-IN`, `kn-IN`, `mr-IN`, `te-IN` and prints what was heard or the
exact error for each. No result is simulated.

Tests: `pytest -q` (or `docker compose exec kisan-saathi pytest -q`).

## 2. Demo mode vs live mode

| | Demo (default, no keys) | Live (optional keys) |
|---|---|---|
| Voice in | Browser Web Speech API: `kn-IN`, `hi-IN`, `mr-IN`, `te-IN`, `en-IN` (chips; microphone) | Sarvam STT through `POST /api/stt` |
| Voice out | Keyless offline TTS (`espeak-ng`) via `POST /api/local-tts` → browser `speechSynthesis`; exact text always shown in a 🔊 panel with Repeat | Sarvam TTS through `POST /api/tts`; on error falls back to offline/browser speech |
| Prices | `data/sample_prices.json`, **clearly labelled SAMPLE DATA**, 7 days × 5/3/5 mandis with dates | Agmarknet via `DATA_GOV_API_KEY`, timeout + cache |
| LLM | Rule-based parsing only | Optional OpenAI enrichment; rule-based path always works |

Status banner: **"Demo mode, sample data"** or **"Live: Sarvam voice / Agmarknet data (date)"**.
`POST /api/stt` and `/api/tts` return **HTTP 501** when no key is set
(`{"fallback": "browser_speech"}`), which the UI handles.

**Fallback chain:** Sarvam down → browser speech; Agmarknet down → last cached
data **with its date** → SAMPLE DATA; LLM down → rule-based. Rate limiting
(per-IP), 8s timeouts and price caching keep costs bounded. No audio stored,
no transcripts logged, keys server-side only and never sent to the browser.

### State, district and crop selection
On first open the app shows a clean setup: **state → district → crop category →
crop**. Mandis come from `data/states.json`; crop categories and synonyms come
from `data/crops.json`. Type a state/crop at any time to skip taps, or press
**Change location** to restart setup. Add another state by extending the JSON
registries; add a sample price slice in `data/sample_prices.json` when ready.
Prices are always labelled **SAMPLE DATA**; a crop/district without a slice gets
an honest "no sample price data" result, never a guessed number.

Scheme and legal questions are answered from `data/knowledge_base.json`, which
includes qualitative **state-specific scheme notes** and a legal/helpline entry.
No scheme amount, MSP amount, eligibility rule or date is invented; every answer
says to verify on the official site.

### Askable questions (side column)
A side column lists **24 tap-to-try questions** in en/kn/hi/mr/te: prices, sell/wait,
schemes, payment problems, legal/helpline and out-of-scope. Tap one and the agent
runs the real flow, speaks the answer and shows the same text in the 🔊 panel.
This is the "what can I ask" guide for judges and farmers.

### Slips, accents and confidence 0
The parser is deliberately tolerant. Romanised/misheard words such as
`kollar tamato belee`, `nashikk kandy bhav kiti`, `lakhnow gehu bhav kya`,
`wheet bhav lakhnow` and `onins bhav nashik` resolve to the right crop, mandi
and language via expanded synonym tables plus `difflib` fuzzy matching. Chrome
often reports speech confidence as **0** ("not supplied"); the app does not
treat that as a failure — it checks whether a real intent/entity was found. A
genuine low score (`0 < confidence < 0.6`) still triggers the honest retry.
What was understood is shown next to the mic (`Understood: …`).

## 3. Three demo combos (typed input works without a mic)

1. **Karnataka / tomato / ಕನ್ನಡ:** type `Kolar tomato bele` → confirm ✓ →
   SELL TODAY card, today ₹2010 vs 7-day avg ₹1975, source + date + SAMPLE DATA.
2. **Uttar Pradesh / wheat / हिन्दी:** type `कल लखनऊ में गेहूँ की कीमत क्या है?`
   → SELL TODAY + **"check official MSP"** note (wheat is an MSP crop; no MSP
   amount is stored).
3. **Maharashtra / onion / मराठी:** type `नाशिकमध्ये कांद्याचा भाव किती आहे?`
   → SELL TODAY with "prices are weak" note (falling trend).

Location is asked **once** by voice ("which district?") or tap-to-choose on first
open and stored in **browser localStorage only** (`ks_state`, `ks_district`,
`ks_lang`); the server stores no user data. Mandis and crop icons come from the
registries. Changing a spoken district updates it.

## 4. Registries and data files

- `data/states.json` — states, language codes, districts, mandis per district,
  name synonyms. Adds Marathi spellings. No location logic in Python.
- `data/crops.json` — crop, unit, `storable`, `is_msp_crop`, multilingual
  synonyms and emoji. **`msp_value` is `null` for every crop**, with
  `verify_flag: true` and a "check official MSP" note — no invented MSP numbers,
  dates or eligibility rules.
- `data/sample_prices.json` — 35 labelled SAMPLE DATA slices (state/district/crop): Kolar + Chikkaballapur tomato, Lucknow + Kanpur wheat, Nashik + Pune onion,
  7 days of modal prices per quintal. Missing slice → honest "no sample price
  data" result, never guessed numbers.
- `data/knowledge_base.json` — 16 scheme/payment/state/legal answers in en/kn/te/hi/**mr** (including two payment-rights scenarios),
  source, last_checked, verify flag and the exact disclaimer + helpline
  **1800-180-1551**. Includes a generic "check official MSP" entry. Tomato is
  **not** an MSP crop; state/central intervention schemes may exist — ask your
  local agriculture office.
- `data/synonyms.json` — intent keywords, confirmation words, units, romanised
  Kannada/Marathi and Hindi↔Marathi Devanagari disambiguation lists.

All human translations are flagged **`"not native-speaker reviewed"`** in the
data and `/api/config`. If language is unsure (no script, no distinguishing
keyword), detection falls back to English.

## 5. Recommendation (pure function, `app/recommend.py`)

Per mandi: modal price per quintal, last 7 days → today, 7-day average, trend
(±3% over 3 days). Rules in order:
1. **GO TO** a nearby mandi today ≥ baseline mandi + `TRANSPORT_THRESHOLD` (150).
2. **SELL TODAY** if today ≥ 7-day average and trend is not rising.
3. **WAIT 2-3 days** if trend rising **and** farmer can store (asked once).
4. **SELL TODAY** otherwise ("prices are weak" note).
For **MSP crops**, advice is unchanged plus an extra `msp_advice`: with MSP
`null`, say to check the official MSP; if a caller supplies a real value and the
price is near/below it, advise checking official procurement. One-sentence
reason. Non-MSP crops keep the original logic.

## 6. Architecture

Single FastAPI/uvicorn Docker container; static HTML/CSS/vanilla JS; JSON files;
no database, no build step, no npm, no CDN (inline SVG chart).

`app/main.py` endpoints: `GET /api/health`, `GET /api/config` (registries,
languages, mandis, no secrets), `POST /api/parse`, `POST /api/recommend`,
`POST /api/knowledge`, `POST /api/stt`, `POST /api/tts`, `GET /`.
`app/parsing.py` (language/intent/entities/fuzzy), `app/recommend.py` (pure
rules), `app/knowledge.py` (KB + disclaimer), `app/integrations.py` (live APIs,
timeouts, cache, fallbacks). `tests/` = 64 pytest cases, including one per demo
slice, Devanagari disambiguation and MSP handling.

## 7. Environment variables

All are listed with placeholder values in **`.env.example`** (committed, no real
keys). Placeholders are treated as "not set". `.env` is git-ignored.

| Variable | Purpose |
|---|---|
| `SARVAM_API_KEY` | Sarvam STT/TTS; empty → browser speech |
| `DATA_GOV_API_KEY` | Agmarknet live prices; empty → SAMPLE DATA |
| `AGMARKNET_RESOURCE_ID` | data.gov.in resource override |
| `AGMARKNET_STATE` | state filter override (default Karnataka) |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | optional LLM enrichment; rule-based fallback |
| `TRANSPORT_THRESHOLD` | GO TO threshold, ₹/quintal (default 150) |
| `DATA_DIR`, `PORT` | data path (Docker `/data`) and port (8000) |

## 8. Safety, limitations, unverified
- No secrets in repo or git history; keys read only from env server-side;
  per-IP rate limit; timeouts; cache; no audio/transcript storage; escaped DOM.
- Hackathon prototype: **35 demo slices** across 8 states; the remaining
  registry districts (e.g. Bengaluru Rural, Meerut, Aurangabad) have **no sample
  prices** and the app says so. One crop flow at a time.
- **SAMPLE DATA prices are placeholders**, not market quotes. No MSP amount,
  scheme amount or eligibility rule is stored anywhere.
- **Unverified here:** Sarvam/Agmarknet/OpenAI live calls (no keys in the build
  environment). Sarvam REST request shapes/models were checked against current
  docs (`saaras:v4` STT, `bulbul:v4-flash` TTS, WebM codec) but not called with a
  real key; native-speaker quality of
  translations, microphone/SpeechRecognition voice support per browser
  (typed/tap fallback always works), official-site re-verification of scheme
  text (`verify_flag: true`).
- **Not legal or financial advice** — disclaimer shown in UI and on every
  scheme/legal answer.

See `DEMO_SCRIPT.md` (3-minute script) and `docs/EXPLAIN.md` (viva notes).
