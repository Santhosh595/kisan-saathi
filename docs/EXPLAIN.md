# Kisan Saathi — plain-language module guide (viva)

One-screen explanations of every module. All code is hand-written for this prototype.

## Round 2 changes (multi-state / multi-crop)
- **data/states.json** holds states → districts → mandis + spellings; **data/crops.json**
  holds crop, unit, `storable`, `is_msp_crop`, synonyms and emoji. Python no longer
  hardcodes Kolar or tomato: `app/main.py` loads both registries and passes them to
  parsing and recommendation. `app/parsing.py::extract_location` finds district/state;
  the UI asks once and stores `ks_state` / `ks_district` in browser localStorage.
- **data/sample_prices.json** has 35 labelled SAMPLE DATA slices across 8 states,
  7 days each. Missing slice → no data message, never guessed numbers.
- **data/crops.json** has categories (Grains, Vegetables, Fruits, Pulses, Cash crops)
  and 25 crops; the UI setup wizard walks state → district → category → crop.
  Add a state or crop by extending the JSON registries.
- **Marathi** uses Devanagari like Hindi; `data/synonyms.json` keyword lists decide
  (`language_disambiguation`), English remains the fallback when unsure. Browser
  voice codes include `mr-IN`. All added translations are flagged
  "not native-speaker reviewed".
- **`app/recommend.py` stays pure** and adds `msp_advice` for MSP crops. Every
  `msp_value` in the registry is `null` with `verify_flag: true`: the app tells the
  farmer to check the official MSP. If a caller ever supplies a real value, a price
  near/below it adds "check official procurement". Non-MSP crops keep old rules.

---

## app/main.py
**What it does:** builds the FastAPI app, loads JSON data once at startup, serves
`static/` and `GET /`, exposes the `/api/*` endpoints, adds a simple per-IP rate
limit, and constructs integration status. **No secrets are ever returned.**
**How it works:** `RecommendRequest` → canonical mandi match → `integrations.get_prices()`
→ `recommend.recommend(...)` → attach source/date/fallback. `/api/stt` & `/api/tts`
return 501 in demo mode. Env keys read per-request from `os.environ`.
**3 viva questions:**
1. *How do keys stay safe?* Only read server-side via `os.environ`; `/api/config`
   returns booleans, never values; `.env` git-ignored. 2. *What happens with no
   keys?* Demo mode; browser speech; sample data; no crash. 3. *Why in-memory
   rate limit?* Simple per-IP sliding window, no extra service; documented as a
   cost control.

## app/parsing.py
**What it does:** language detection + rule-based intent/entity extraction +
fuzzy matching + yes/no parsing. Pure, key-free, tested.
**How it works:** count chars in Unicode script ranges (kn U+0C80-U+0CFF, te
U+0C00-U+0C7F, hi U+0900-U+097F); else Latin + romanised-Kannada keyword list;
dominant wins. Intent priority scheme > payment_problem > out_of_scope >
sell_or_wait > price; keyword tables per language in `synonyms.json`, matched
across ALL languages (code-mixing); ASCII keywords use word boundaries, Indic
use substring (agglutinative suffixes). Crop = tomato; mandi match substring +
`difflib.get_close_matches`. Quantity regex. Confidence <0.6 → unclear.
**3 viva questions:**
1. *Why not just use an LLM?* Demo must work with no keys; rule-based is
   transparent + testable; LLM is optional enrichment. 2. *How do you handle
   Kannada suffixes like ಕೋಲಾರಲ್ಲಿ?* Substring match before fuzzy. 3. *Code-mixing?*
   Match keyword tables of every language simultaneously; reply in dominant script.

## app/recommend.py
**What it does:** the pure, tested recommendation engine. No I/O, no keys.
**How it works:** per mandi, last-7-day modal price series → today, 7-day
average, trend (±3% over 3 days). Rules in order: GO TO if a non-baseline mandi
today ≥ Kolar today + transport_threshold (150, configurable); SELL TODAY if
today ≥ avg and not rising; WAIT 2-3 days if rising + can_store; else SELL TODAY
(weak note). needs_can_store when rising + can_store unknown. No-data →
ok=false; never fabricates numbers. One-sentence reason. Outputs mandi table +
top3 + chart series.
**3 viva questions:**
1. *Why pure?* Testable, deterministic, no keys, no network. 2. *Trend math?*
   pct change today vs 3-days-ago; ±3% threshold; needs 4 points. 3. *Storage?*
   WAIT only if farmer confirms can store; asked once.

## app/knowledge.py
**What it does:** loads `knowledge_base.json`, scores relevance, returns a
localized (kn/te/hi/en) answer + source + last_checked + verify flag + exact
disclaimer.
**How it works:** score keyword(3) + title(1) + body(0.5) token overlap; best
match; nothing matched → matched=false. Disclaimer constant appended; no web.
**3 viva questions:**
1. *Why no open web?* Grounding + safety; can't hallucinate schemes. 2. *No
   invented numbers?* KB is qualitative + verify; price numbers only from data.
   3. *Disclaimer?* Exact required sentence + helpline 1800-180-1551 + Raitha
   Samparka Kendra.

## app/integrations.py
**What it does:** Sarvam STT/TTS, data.gov.in Agmarknet, optional OpenAI;
timeouts; caching; graceful fallback. Keys from env; nothing stored.
**How it works:** `httpx` async, 8s timeout; Sarvam headers `api-subscription-key`;
Agmarknet grouped per market/day → 7-day series, no fabrication; TTL cache +
last-good + sample fallback with `fallback_reason`. `get_prices()` chain.
LLM returns JSON hints, merged only to fill gaps, any error ignored.
**3 viva questions:**
1. *Sarvam down?* Browser speech fallback + note + 501/503. 2. *Agmarknet down?*
   Cached with date → sample labelled. 3. *No audio/transcript storage?* Forwarded
   in memory only.

## static/ (index.html, style.css, app.js)
**What it does:** accessible no-reading UI: one big pulsing mic, language chips
(kn/te/hi/en), typed input, status banner, confirmation ✓/✗, store ✓/✗, retry,
tap-to-choose, big colour-coded result card + inline-SVG 7-day chart + top-3 +
replay + copy/share + anything-else, disclaimer. Voice via Web Speech API +
speechSynthesis (kn-IN/te-IN/hi-IN/en-IN); Sarvam path in live mode; voice
fallback note. i18n strings. No build step, no keys in browser, no CDN.
**How it works:** explicit stage machine; consecutive-failure counter (retry →
tap-to-choose at 2); one follow-up; confirm-before-act; can_store re-ask;
renders spoken==shown; safe DOM (textContent).
**3 viva questions:**
1. *Spoken == shown?* Same string. 2. *Noisy mandi / low confidence?* <0.6 /
   empty / not-understood → retry; after 2 → tap-to-choose; typed always works.
   3. *No voice pack for kn-IN?* Voice note + prominent text; still usable.

## data/*.json
**What it does:** `sample_prices.json` (SAMPLE DATA, 7d × 5 mandis, INR/quintal),
`knowledge_base.json` (16 entries incl. state scheme notes + legal help),
`synonyms.json` (per-language keyword + synonym + romanised-Kannada + units).
**3 viva questions:**
1. *Sample vs live?* Clearly labelled SAMPLE; live needs key + fallback. 2. *No
   invented numbers in schemes?* Qualitative + verify. 3. *Tomato MSP?* Not an
   MSP crop; mentions possible market intervention; check local office.

## tests/ (pytest)
recommend rules + thresholds + boundary + no-fabrication; language detection
(script boundaries, code-mixing, romanised kn, dominant); intent extraction
(4 languages + code-mixing + unknown + confidence); confirmation; quantity;
fuzzy matching + pronunciation variants. `pytest -q` → 50 passed.

## Infrastructure
`Dockerfile` (python:3.11-slim, no build step, no keys needed); `docker-compose.yml`
(one service :8000, optional `.env`, required:false); `requirements.txt`;
`.env.example` (empty); `.gitignore` (`.env`, caches); `README.md`;
`DEMO_SCRIPT.md`.
