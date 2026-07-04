# Spelling Buddy

A voice-first spelling practice app for kids (K–5). The app reads a word aloud, the child holds a button and spells it letter by letter out loud, and the app checks the spelling and gives instant, friendly feedback. A type-to-spell mode is available as a fallback for browsers without speech recognition (or kids who prefer typing).

## Features

- **Voice spelling** — hold to spell, powered by the Web Speech API (Chrome/Edge). Optional cloud transcription via Puter Whisper.
- **Type mode** — hidden input with a letter-tray display and a "Check my spelling" button; works everywhere.
- **Hints** — hear the word again, its definition (Free Dictionary API), an example sentence, or have it spelled out. Built-in words use a bundled kid-friendly sentence set; custom words get a sentence generated once by Puter.js's free LLM API (cached per device; the first call shows Puter's one-time consent dialog).
- **Grade filters (K–5)** — 283 built-in words tagged by grade level.
- **Custom word lists** — parents paste their own words (optionally with a grade), practiced like built-in words even if they aren't in the dictionary.
- **Missed-words practice** — words spelled wrong go into a review queue; two correct spellings graduate a word out.
- **Stats** — total attempts, accuracy, and the current missed-word list.
- **Progress sync** — progress and custom words persist to localStorage and, when signed in with Clerk, to user metadata so they follow the child across devices. Local and cloud progress are merged on sign-in.
- **Session flow** — streaks, best-streak tracking, and a session-complete summary.
- **PWA** — installable, offline-capable shell via `vite-plugin-pwa`.

## Tech stack

React 19 + TypeScript + Vite, Tailwind CSS, Framer Motion, Clerk (auth + metadata storage), free Microsoft Edge neural TTS via Vercel function (unified voice, no key), Web Speech API (TTS/STT fallback), optional OpenAI/Puter.js cloud AI.

## Getting started

```bash
npm install
npm run dev
```

Create `.env.local`:

```bash
# Required for sign-in / cloud sync (app still works signed-out with localStorage)
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...

# Cloud voice is ON by default and completely free — /api/tts uses Microsoft
# Edge neural voices (no API key). Opt out to force device-local voices:
# VITE_USE_CLOUD_VOICE=false

# Optional: OpenAI as TTS fallback + Whisper for /api/transcribe
# OPENAI_API_KEY=sk-...        # server-side only (no VITE_ prefix); also set on Vercel

# Optional: Puter.js cloud AI (fallback tier below cloud voice)
# VITE_USE_PUTER_AI=true
# VITE_STT_PUTER=true          # Puter Whisper for speech-to-text
```

Voice fallback order: Edge TTS via `/api/tts` (free, cached by URL in the browser and on the Vercel edge; OpenAI server-side fallback if a key is set) → Puter neural TTS → browser speech synthesis. In dev, a Vite middleware serves `/api/tts`; in production the Vercel function `api/tts.ts` handles it. Edge TTS is an unofficial API (the same service Edge's Read Aloud uses) — if it ever breaks, the app degrades gracefully to device voices.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck (`tsc -b`) + production build (regenerates PWA icons first) |
| `npm run lint` | ESLint |
| `npm run preview` | Serve the production build locally |

## Browser support

- **Voice spelling** needs the Web Speech API — Chrome or Edge (or enable the Puter STT path). Other browsers automatically get type mode.
- **Word audio** works everywhere and uses the same free neural voice on every device by default; it falls back to the device's built-in speech synthesis if the cloud is unreachable.
- The microphone permission is requested once up front so the first spelling attempt isn't lost.

## Project layout

```
src/
  components/   PracticeScreen, MissedWordsScreen, CustomWordsScreen, StatsScreen, ...
  lib/          tts, stt, dictionary (cached lookups), progress, customWords, useSyncedProgress
  data/         word-list.json (283 words, grades K–5)
scripts/        PWA icon generation, word-list trimming
```
