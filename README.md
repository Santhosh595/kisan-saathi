# Kisan Saathi (ಕಿಸಾನ್ ಸಾಥಿ)

**Repo:** https://github.com/Santhosh595/kisan-saathi

**Voice-first assistant for small tomato farmers in Kolar district, Karnataka.**
Ask — by voice or by tapping — *where and when to sell your tomato*, get a clear
SELL TODAY / WAIT / GO TO [mandi] answer with reasons, plus basic scheme and
payment-rights questions. Works offline-first in **demo mode with no API keys**.

Kannada (primary), Telugu, Hindi, English — with code-mixing. One large mic
button; typed input and tap-to-choose always work. Spoken answer == shown text.

---

## 1. One-command start

```bash
git clone https://github.com/Santhosh595/kisan-saathi.git
cd kisan-saathi
docker compose up --build
# open http://localhost:8000
```

That's it. **No `.env` file is needed** — the app starts with no API keys in
demo mode. (Compose `env_file` is marked optional.)

**Quick typed demo (no mic needed):** type `Kolar tomato bele` → confirm ✓ →
SELL TODAY card in Kannada (the UI follows the utterance language); then type
`PMFBY crop insurance scheme` → knowledge answer with source, date and helpline.
Native script works too: `ನಾಳೆ ಕೋಲಾರಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?`.
See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for the full 3-minute script.

Running without Docker (Python 3.11+):

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Run the tests:

```bash
pytest -q                      # local
docker compose exec kisan-saathi pytest -q   # inside the container
```

---

## 2. Demo mode (default, no keys)

With **no keys set** the app is fully usable:

- Voice input: **browser Web Speech API** (`SpeechRecognition`, lang `kn-IN` /
  `te-IN` / `hi-IN` / `en-IN`, user-selectable language chips). Low recognition
  confidence (<0.6), empty transcript, or nothing understood → *"I couldn't hear
  clearly, please say it again closer to the phone"* + retry; after 2 consecutive
  failures a **tap-to-choose** screen with crop + mandi icons. Typed input always
  works. If your browser has no SpeechRecognition, typing/tap still works.
- Voice output: **browser `speechSynthesis`**. If the device has no voice for
  the selected language, the text is shown prominently plus a
  *"voice not available on this device"* note.
- Prices: `data/sample_prices.json`, **labelled "SAMPLE DATA"** (7 days of
  placeholder tomato modal prices per quintal for Kolar, Chintamani,
  Srinivaspur, Mulbagal, Bengaluru-Yeshwanthpur). Source + date always shown.
- Scheme / payment answers: **only** from `data/knowledge_base.json`, never the
  open web, with source, last-checked date, "verify on the official site", and
  the disclaimer below.
- Status banner shows **"Demo mode, sample data"**, and a
  **"API key not set, running in demo mode"** notice.
- `POST /api/stt` / `POST /api/tts` return **HTTP 501** with a clear JSON
  message (`"fallback": "browser_speech"`) that the frontend handles by falling
  back to browser speech.

Any missing key **never crashes the app**.

### Live mode (optional keys)

Copy `.env.example` → `.env`, fill in values, restart. Keys are read **server-side
only from environment variables**; they are never sent to the browser, never
logged, and `.env` is git-ignored.

| Key | Effect when set |
|---|---|
| `SARVAM_API_KEY` | **Sarvam** speech-to-text + text-to-speech via `POST /api/stt` / `POST /api/tts`. On any Sarvam error/timeout → automatic fallback to browser speech + visible note. |
| `DATA_GOV_API_KEY` | **Agmarknet** mandi prices from the data.gov.in resource (timeout + fallback). Status banner shows **"Live: Sarvam voice / Agmarknet data (date)"**. On error → last cached data with its date → sample data. |
| `OPENAI_API_KEY` | Optional LLM enrichment of intent parsing. **Rule-based parsing always remains the fallback**; any LLM error/timeout is ignored. |
| `TRANSPORT_THRESHOLD` | Rupees/quintal; GO TO rule threshold. Default **150**. |
| `AGMARKNET_RESOURCE_ID`, `AGMARKNET_STATE`, `OPENAI_MODEL`, `DATA_DIR` | Optional overrides. |

---

## 3. The core flow (one end-to-end path)

1. **Greeting** spoken in the selected language; mic button pulses.
2. Farmer speaks/types, e.g. `Naale Kolar-alli tomato bele eshtu?`.
3. **Language detection** per utterance (Unicode ranges: Kannada U+0C80–U+0CFF,
   Telugu U+0C00–U+0C7F, Devanagari U+0900–U+097F, else English; romanised
   Kannada keyword list; dominant script wins; code-mixed accepted; reply in
   dominant language).
4. **Rule-based intent + entity extraction**: intent `price`, `sell_or_wait`,
   `scheme`, `payment_problem`, `out_of_scope`; crop **tomato** only; mandi;
   quantity (kg/quintal/tonne). Keyword + synonym tables per language
   (`data/synonyms.json`), **fuzzy matching** (`difflib`). Optional LLM if keyed.
5. **Exactly one follow-up** if crop or mandi is missing; default place **Kolar**
   if the farmer agrees. **Confirm before acting**: repeat crop + mandi (and any
   quantity), big **✓ / ✗**, yes/no by voice.
6. Per mandi, modal price per quintal, last 7 days: **today**, **7-day average**,
   **trend** (rising/falling/flat; **±3% over 3 days**).
7. **Recommendation** (pure, tested `app/recommend.py::recommend`):
   - **GO TO** — a nearby mandi today ≥ Kolar today + `TRANSPORT_THRESHOLD` (150).
   - **SELL TODAY** — today ≥ 7-day average and trend not rising.
   - **WAIT 2-3 days** — trend rising **and** farmer can store (asked once).
   - **SELL TODAY** otherwise ("prices are weak" note).
   One-sentence reason always. Kolar baseline.
8. **Answer spoken <20s + identical shown content**: big colour-coded card, small
   inline-SVG 7-day chart (no CDN), top-3 mandis, **replay**, **copy/share
   summary**, **source + date**, **"Anything else?"**.
9. Scheme/payment follow-ups answered **only** from the knowledge base.
10. Ends with *"Anything else?"* + button.

### Out of scope
"I can help with selling price, schemes and payment problems for now" + helpline.
### Data/network failure
Cached or sample data **with its date**; guessed numbers are never shown; missing
data says so.

---

## 4. Architecture

Single FastAPI + uvicorn container; plain HTML + CSS + vanilla JS static files;
JSON data files; **no database, no build step, no npm**.

```
app/
  main.py          FastAPI app, endpoints, per-IP rate limit, static hosting, no secret leaks
  parsing.py       language detection, intent + entity extraction, fuzzy matching, confirmation
  recommend.py     PURE recommendation engine (trend + 4 rules), no I/O, no keys, fully tested
  knowledge.py     knowledge_base.json loading + matching + exact disclaimer
  integrations.py  Sarvam STT/TTS, data.gov.in Agmarknet, optional OpenAI; timeouts; caching; fallbacks
static/
  index.html  style.css  app.js    voice UI + state machine (kn/te/hi/en strings, inline SVG chart)
data/
  sample_prices.json    SAMPLE DATA, 7 days x 5 mandis, INR/quintal
  knowledge_base.json   5 entries: tomato price support, PMFBY, PM-Kisan, e-NAM, payment rights
  synonyms.json         per-language keyword + synonym + romanised-Kannada tables
tests/  pytest: recommend rules, language detection, intent extraction, fuzzy matching
```

### HTTP API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | status, mode, which integrations are active (no secrets) |
| GET | `/api/config` | safe public config: languages, mandis, threshold, confirmation words, disclaimer |
| POST | `/api/parse` | text → `{lang, intent, crop, place, quantity, confidence_ok, understood}` |
| POST | `/api/recommend` | `{crop, place, can_store}` → recommendation + mandi table + source/date + fallback info |
| POST | `/api/knowledge` | query → KB entry (localized) + source + disclaimer, or `matched:false` |
| POST | `/api/stt` | multipart audio → Sarvam STT; **501** in demo mode |
| POST | `/api/tts` | `{text, lang}` → Sarvam TTS audio; **501** in demo mode |
| GET | `/` | UI |

### Fallback chain (documented)
- **Sarvam down / key missing** → browser Web Speech API + speechSynthesis;
  `POST /api/stt|tts` 501 handled client-side; visible status note.
- **Agmarknet down / key missing** → last cached data **with its date** →
  sample data **labelled**; `fallback_reason` returned. Never guessed numbers.
- **LLM down / key missing** → pure rule-based parsing.
- **Costs rising** → simple per-IP **rate limit** (`429`), **request timeouts**
  (8s), **response caching** for price lookups (TTL 300s + last-good), no audio
  storage, no transcript logging.

---

## 5. Knowledge base & disclaimer

`data/knowledge_base.json` — 5 entries (tomato price support, PMFBY crop
insurance, PM-Kisan, e-NAM, payment rights for trader delay/weight cheating),
each with `id`, `titles`, 2-3 plain sentences in **en/kn/te/hi**, `source_name`,
`source_url`, `last_checked`, `verify_flag`, keywords. **No invented rupee
amounts, dates or eligibility rules**; descriptions are qualitative; "verify on
the official site". **Tomato is not an MSP crop**; state/central market
intervention or price-stabilisation schemes *may* exist — check your local
agriculture office.

**Tomato price support note + every scheme/legal answer ends with:**
> This is information, not legal advice. For your case contact the Kisan Call
> Centre 1800-180-1551 or your local Raitha Samparka Kendra.

A visible disclaimer is shown in the UI. Scheme questions are answered **only**
from the local knowledge base; the app **never browses the open web**.

---

## 6. Safety & privacy
- Keys **server-side only**, from env vars; `.env.example` (empty) committed,
  `.env` git-ignored; `grep` confirms no secrets in repo.
- Simple per-IP rate limit; request timeouts; price caching.
- **No audio stored; no transcripts logged by default.**
- All user text rendered escaped (DOM `textContent`, no `innerHTML` injection).

## 7. Limitations (honest)
- Hackathon **one core flow**, not a full product; crop = tomato only; Kolar focus.
- Price data in demo mode is **SAMPLE DATA**, not live; live mode needs keys and
  hasn't been verified against the real Sarvam/Agmarknet/OpenAI services offline
  (field names are best-effort; robust fallbacks). Knowledge base couldn't be
  re-verified online here; entries are qualitative + `verify_flag`.
- Machine translations (kn/te/hi) not reviewed by native speakers.
- Browser voice quality/availability varies; patchy data/noise handled by retry +
  tap-to-choose, not perfect recognition. Mandi synonym/fuzzy matching is heuristic.
- In-memory rate limit + cache (per process); no database; no persistence.
- **Not legal/financial advice.**

## 8. Demo
See **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** for a 3-minute script.
Per-module explanations for viva: **[docs/EXPLAIN.md](docs/EXPLAIN.md)**.
