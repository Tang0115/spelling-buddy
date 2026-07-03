# Spelling Buddy

A voice-first spelling practice app for kids (K–5). The app reads a word aloud, the child holds a button and spells it letter by letter out loud, and the app checks the spelling and gives instant, friendly feedback. A type-to-spell mode is available as a fallback for browsers without speech recognition (or kids who prefer typing).

## Features

- **Voice spelling** — hold to spell, powered by the Web Speech API (Chrome/Edge). Optional cloud transcription via Puter Whisper.
- **Type mode** — hidden input with a letter-tray display and a "Check my spelling" button; works everywhere.
- **Hints** — hear the word again, its definition, an example sentence (Free Dictionary API), or have it spelled out.
- **Grade filters (K–5)** — 283 built-in words tagged by grade level.
- **Custom word lists** — parents paste their own words (optionally with a grade), practiced like built-in words even if they aren't in the dictionary.
- **Missed-words practice** — words spelled wrong go into a review queue; two correct spellings graduate a word out.
- **Stats** — total attempts, accuracy, and the current missed-word list.
- **Progress sync** — progress and custom words persist to localStorage and, when signed in with Clerk, to user metadata so they follow the child across devices. Local and cloud progress are merged on sign-in.
- **Session flow** — streaks, best-streak tracking, and a session-complete summary.
- **PWA** — installable, offline-capable shell via `vite-plugin-pwa`.

## Tech stack

React 19 + TypeScript + Vite, Tailwind CSS, Framer Motion, Clerk (auth + metadata storage), Web Speech API (TTS/STT) with optional Puter.js cloud AI (neural TTS / Whisper STT).

## Getting started

```bash
npm install
npm run dev
```

Create `.env.local`:

```bash
# Required for sign-in / cloud sync (app still works signed-out with localStorage)
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...

# Optional: use Puter.js cloud AI for neural TTS (falls back to browser TTS)
VITE_USE_PUTER_AI=true

# Optional: use Puter Whisper for speech-to-text instead of the Web Speech API
VITE_STT_PUTER=true
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck (`tsc -b`) + production build (regenerates PWA icons first) |
| `npm run lint` | ESLint |
| `npm run preview` | Serve the production build locally |

## Browser support

- **Voice spelling** needs the Web Speech API — Chrome or Edge (or enable the Puter STT path). Other browsers automatically get type mode.
- **Word audio** uses browser speech synthesis everywhere; Puter neural TTS when enabled.
- The microphone permission is requested once up front so the first spelling attempt isn't lost.

## Project layout

```
src/
  components/   PracticeScreen, MissedWordsScreen, CustomWordsScreen, StatsScreen, ...
  lib/          tts, stt, dictionary (cached lookups), progress, customWords, useSyncedProgress
  data/         word-list.json (283 words, grades K–5)
scripts/        PWA icon generation, word-list trimming
```
