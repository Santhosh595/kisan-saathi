# Kisan Saathi

**Repo:** https://github.com/Santhosh595/kisan-saathi

Kisan Saathi is a **voice-first "where and when to sell" assistant** for a small tomato farmer near Kolar. This repository is now a focused Round 2 demo: one core flow, four tappable example questions, and no setup screen.

The app starts in **Kannada**. The **English** chip switches the whole interface and voice. Other language chips are kept in code but hidden for the demo. Typing and tapping always work; the microphone is the primary input.

## What the judge sees

1. Clean main screen: one mic, language chips, a small "i" popover, and four example chips. No technical banners.
2. Tap **Tap to start** once. The greeting plays from a committed audio clip. No autoplay on page load.
3. Tap an example chip (or press the mic and speak):
   - **Kolar tomato price?** → spoken price, inline result card with whole-number price, one-line reason, 7-day chart with day labels and price axis, three mandi rows, and "Sample data, 27 Nov 2026".
   - **Crop insurance?** → two-sentence spoken answer; full qualitative text, source, date, verify note, helpline and disclaimer on screen.
   - **Trader did not pay me** → two-sentence spoken answer; payment-rights guidance on screen.
   - **Should I sell today or wait?** → the same price/selling recommendation.
4. Unclear audio, blocked mic, or an out-of-scope crop/place gives one friendly sentence in the selected language and one next action. No card and no guessed number.

Everything not on this path is hidden. Only tomato near Kolar is in scope. Other crops and places receive: "For now I help with tomato prices near Kolar."

## One-command start

```bash
git clone https://github.com/Santhosh595/kisan-saathi.git
cd kisan-saathi
docker compose up --build
# open http://localhost:8000
```

No `.env`, no API key, no account, no database, no build step, no npm, and no external font or CDN. `docker compose up` also works after the first build.

Without Docker:

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Voice design

- `static/audio.js` is the **only** place that calls `speechSynthesis.speak()` or creates an audio element. Its `AudioManager` exposes `play({audio_url, spoken_text, lang})` and `stop()`.
- Every play calls stop first: cancel speech, pause/reset the reused audio element, and abort any pending fetch.
- Every response has an incrementing `requestId`; late responses are discarded silently.
- Audio stops on a new question, mic tap, language change, card close, New question, `pagehide`, and hidden `visibilitychange`.
- `BroadcastChannel("kisan-audio")` stops other open tabs when one starts speaking.
- Mic and speaker are mutually exclusive: recognition stops before playback and resumes only after playback ends.
- No autoplay. The greeting plays once after the Tap to start button.
- Replay and Stop are on the result card.

### Natural voice without device voices

`data/voice_script.json` holds the spoken phrases for Kannada and English. `app/voice.py` builds the exact sentence from a template, writes numbers as words, rounds spoken prices to the nearest 5 rupees (the screen keeps the exact integer), and returns `/static/audio/{lang}/{hash}.mp3` only when that committed clip exists. If text changes, the hash changes and the app falls back safely.

`scripts/generate_audio.py` is **dev-time only** and is not run in Docker. It first tries Sarvam TTS when `SARVAM_API_KEY` is set (`bulbul:v4-flash`, current REST fields `text`, `language_code`, `speaker`). Otherwise it uses `edge-tts` with `kn-IN-SapnaNeural` and `en-IN-NeerjaNeural` at about -7% rate. `edge-tts` lives in `requirements-dev.txt`, not `requirements.txt`. 30 clips are committed under `static/audio/`.

If a clip is missing and no browser voice exists, the answer text remains large on screen and a small "Voice not available on this device" note appears. Nothing is simulated as a successful recognition.

## Backend

- `app/main.py` — routes, rate limit, public config, audio endpoints.
- `app/parsing.py` — language detection, intent, crop/place/quantity extraction, fuzzy matching.
- `app/recommend.py` — pure, tested recommendation rules (GO TO / SELL TODAY / WAIT).
- `app/knowledge.py` — local knowledge-base answers and disclaimers.
- `app/integrations.py` — optional Sarvam, Agmarknet and LLM calls with timeouts and fallbacks.
- `app/voice.py` — spoken text and clip lookup.
- Static UI: `static/index.html`, `static/style.css`, `static/config.js`, `static/audio.js`, `static/app.js`.
- Data: `data/sample_prices.json`, `data/knowledge_base.json`, `data/synonyms.json`, `data/states.json`, `data/crops.json`, `data/voice_script.json`. Registries remain extendable, but the visible demo is scoped to tomato/Kolar.

### API

| Path | Purpose |
|---|---|
| `GET /api/health` | status, demo mode, active integrations |
| `GET /api/config` | safe config: enabled languages, demo scope, no secrets |
| `POST /api/parse` | text to language, intent and entities |
| `POST /api/recommend` | recommendation, mandi table, spoken text, clip URL |
| `POST /api/knowledge` | knowledge answer, spoken text, clip URL |
| `GET /api/voice/{phrase_id}?lang=` | phrase text and clip URL |
| `POST /api/stt`, `/api/tts` | optional Sarvam proxy; 501 with a clear fallback in demo mode |
| `GET /` | the UI |

## Environment variables

All are listed with placeholder values in `.env.example`. No key is needed for the demo. Keys are read server-side only and never sent to the browser. `.env` is git-ignored.

Optional keys: `SARVAM_API_KEY`, `DATA_GOV_API_KEY`, `OPENAI_API_KEY`. Optional overrides: `AGMARKNET_RESOURCE_ID`, `AGMARKNET_STATE`, `OPENAI_MODEL`, `TRANSPORT_THRESHOLD`, `DATA_DIR`, `PORT`. `SARVAM_API_KEY` enables paid live speech; without it the app uses committed clips. `DATA_GOV_API_KEY` enables live Agmarknet prices; without it the app uses clearly labelled sample data. `OPENAI_API_KEY` only enriches parsing; the rule-based path always works.

## Fallback chain

- **Sarvam down or key missing** → committed natural clips → browser speech → visible text.
- **Agmarknet down or key missing** → cached data with date → labelled sample data.
- **LLM down or key missing** → rule-based parser.
- **Rising cost** → per-IP rate limit, request timeouts, price caching, no audio storage.

## Tests

```bash
pytest -q
docker compose exec kisan-saathi pytest -q
```

67 tests pass, including recommendation rules, language detection, fuzzy matching, demo-slice data, and voice text/clip behaviour.

## Limitations

- Prototype only: tomato near Kolar; other crops and places get an honest scope reply.
- Sample prices are placeholders, not live market quotes. Dates and sources are shown.
- Scheme and legal text is qualitative; no invented amounts, dates or eligibility rules; verify on the official site.
- Live Sarvam, Agmarknet and OpenAI calls are not verified without keys.
- Kannada and English text are not native-speaker reviewed.
- Browser speech recognition needs Chrome and microphone permission; typing and tapping cover unsupported browsers.
- The app stores no audio and does not log transcripts by default.

See `DEMO_SCRIPT.md` for the exact four-step demonstration script.
