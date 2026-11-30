# Kisan Saathi — 3-minute demo script

Four steps only. Open http://localhost:8000 after `docker compose up --build`.
No `.env`, no API keys, no setup screen. Voice clips are committed, so the demo
does not depend on a device voice pack.

## 0:00–0:30 — the farmer's problem
> "A small tomato farmer near Kolar stands in a noisy mandi. She needs one answer:
> sell today, wait, or carry the crop to a better mandi. Reading a dashboard is
> slow; speaking one question is natural."

Point at the clean main screen: one mic, one language chip pair, four example
chips. Tap **Tap to start** once — the greeting is spoken after that tap only.

## 0:30–1:20 — Step 1: price, in Kannada
Tap the first chip, **"ಕೋಲಾರ ಟೊಮೆಟೊ ಬೆಲೆ?"** (or press the mic and say it).
The agent speaks a two-sentence clip: price spoken as words; the card shows the
exact whole number, a one-line reason, a 7-day chart with day labels and price
axis, three mandi rows, and "Sample data, 27 Nov 2026". Use **Replay** to repeat,
**Stop** to interrupt, **New question** to clear.

Switch the chip to English and repeat the same question — the card and voice
switch to English.

## 1:20–1:50 — Step 2: crop insurance
Tap **"ಬೆಳೆ ವಿಮೆ?"** / **"Crop insurance?"**. The agent speaks two short
sentences. The card shows the full qualitative answer, source, last-checked
date, verify note, helpline and disclaimer. No invented amount or date.

## 1:50–2:20 — Step 3: payment problem
Tap **"ವ್ಯಾಪಾರಿ ಹಣ ಕೊಡಲಿಲ್ಲ"** / **"Trader did not pay me"**. The agent speaks
two sentences; the card shows the full payment-rights answer, source, helpline
and disclaimer. Keep the sale slip, ask the trader, then the mandi office.

## 2:20–2:50 — Step 4: failure and fallback
Tap the mic but stay silent, or deny microphone permission. The app shows ONE
friendly message in the selected language with ONE button (Try again / Type).
After two failures focus moves to the text box. Type **"Onion price in Nashik"**
(or ask about weather/wheat): the agent replies in one sentence — "For now I
help with tomato prices near Kolar." No card, no guessed number.

## 2:50–3:00 — close
> "One voice flow, three answer types, honest failure, no keys. Public repo:
> github.com/Santhosh595/kisan-saathi. `docker compose up --build` → localhost:8000."

The small **i** chip explains demo mode and key details; no technical banner sits
on the main screen.
