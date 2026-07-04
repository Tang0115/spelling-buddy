// Text-to-speech, in fallback order:
//   1. Cloud TTS via /api/tts (free Edge neural voices; on by default, opt out
//      with VITE_USE_CLOUD_VOICE=false) — same voice on every device, cached
//      by URL in the browser and on the Vercel edge.
//   2. Puter.js neural TTS (VITE_USE_PUTER_AI).
//   3. Browser Speech Synthesis (quality varies by device; poor on iOS).

import { isPuterAiEnabled } from './puter-config';
import { isCloudVoiceEnabled, ttsEndpoint } from './voice-config';

export const ttsSupported =
  typeof window !== 'undefined' &&
  ('speechSynthesis' in window || isPuterAiEnabled() || isCloudVoiceEnabled());

let puterAudio: HTMLAudioElement | null = null;

const PUTER_TTS_MS = 12_000;
const CLOUD_TTS_MS = 15_000;

/** Bump when the server voice/model changes to bust cached audio URLs. */
const TTS_VERSION = '2';

function cloudSpeechUrl(text: string, rate?: number): string {
  const params = new URLSearchParams({ text, v: TTS_VERSION });
  if (rate !== undefined) params.set('speed', String(rate));
  return `${ttsEndpoint()}?${params.toString()}`;
}

// Playback uses the Web Audio API rather than an HTMLAudioElement: media
// elements can silently stall (never firing `error` or loading blob data),
// while decodeAudioData either plays or rejects promptly so the fallback
// chain stays fast. The AudioContext unlocks on the first tap-initiated call
// (iOS) and stays unlocked.
let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;

async function unlockedAudioContext(): Promise<AudioContext> {
  audioCtx ??= new AudioContext();
  const ctx = audioCtx;
  if (ctx.state !== 'running') {
    // resume() can stay pending forever when the browser wants a user
    // gesture first — don't let that stall the fallback chain.
    await Promise.race([
      ctx.resume(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Audio locked pending user gesture')), 1_500),
      ),
    ]);
  }
  return ctx;
}

// Fetch-first: the mp3 lands in the browser HTTP cache (same URL as
// prefetchSpeech), so repeats are instant, and HTTP errors reject fast.
async function speakWithCloud(text: string, rate?: number): Promise<void> {
  const res = await fetch(cloudSpeechUrl(text, rate));
  if (!res.ok) throw new Error(`TTS endpoint returned ${res.status}`);
  const data = await res.arrayBuffer();

  const ctx = await unlockedAudioContext();
  // Rejects on non-audio bytes (e.g. an HTML error page) — caller falls back.
  const buffer = await ctx.decodeAudioData(data);

  puterAudio?.pause();
  // onended fires for stopped sources too, so the interrupted call resolves.
  currentSource?.stop();

  await new Promise<void>((resolve, reject) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.onended = () => {
      if (currentSource === src) currentSource = null;
      resolve();
    };
    currentSource = src;
    try {
      src.start();
    } catch (e) {
      if (currentSource === src) currentSource = null;
      reject(e instanceof Error ? e : new Error('TTS playback failed'));
    }
  });
}

/**
 * Warm the HTTP cache for a word before the child taps Play, so cloud TTS
 * starts instantly. No-op when cloud voice is disabled.
 */
export function prefetchSpeech(text: string): void {
  const trimmed = text.trim();
  if (!trimmed || !isCloudVoiceEnabled()) return;
  void fetch(cloudSpeechUrl(trimmed)).catch(() => {
    /* best effort */
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** iPhone / iPad / iPod Safari (and iPadOS desktop UA). */
function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const appleMobile = isAppleMobile();

  if (appleMobile && en.length > 0) {
    const enhanced = en.find((v) => /enhanced|premium|improved/i.test(v.name));
    if (enhanced) return enhanced;

    const natural = en.find((v) =>
      /samantha|allison|aaron|nicky|jamie|ellie|daniel|melina|flo|fred|shelley|susan/i.test(
        v.name,
      ),
    );
    if (natural) return natural;

    const notCompact = en.find((v) => !/compact|speech\s*synthesis|robo/i.test(v.name));
    if (notCompact) return notCompact;
  }

  const preferred = voices.find(
    (v) => v.lang.startsWith('en') && /female|samantha|zira|karen|moira/i.test(v.name),
  );
  if (preferred) return preferred;

  return voices.find((v) => v.lang.startsWith('en')) ?? voices[0];
}

function defaultBrowserRate(explicit?: number): number {
  if (explicit !== undefined) return explicit;
  // iOS often uses a harsher default engine; slower rate reads more naturally for kids.
  return isAppleMobile() ? 0.66 : 0.85;
}

async function speakWithPuter(text: string): Promise<void> {
  const { puter } = await import('@heyputer/puter.js');
  puterAudio?.pause();
  const audio = await puter.ai.txt2speech(text.trim(), {
    voice: 'Joanna',
    engine: 'neural',
    language: 'en-US',
  });
  puterAudio = audio;
  await new Promise<void>((resolve) => {
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
    void audio.play().catch(() => resolve());
    setTimeout(resolve, 120_000);
  });
  if (puterAudio === audio) {
    puterAudio = null;
  }
}

async function speakWithBrowser(text: string, opts: { rate?: number }): Promise<void> {
  if (!('speechSynthesis' in window)) return;

  await warmUpVoices();

  await new Promise<void>((resolve) => {
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = pickVoice();
    utterance.rate = defaultBrowserRate(opts.rate);
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();

    window.speechSynthesis.speak(utterance);
  });
}

export function speak(text: string, opts: { rate?: number } = {}): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return Promise.resolve();

  if (isCloudVoiceEnabled()) {
    return withTimeout(speakWithCloud(trimmed, opts.rate), CLOUD_TTS_MS, 'Cloud TTS')
      .catch(() => speakAfterCloudFailed(trimmed, opts));
  }

  return speakAfterCloudFailed(trimmed, opts);
}

function speakAfterCloudFailed(text: string, opts: { rate?: number }): Promise<void> {
  if (isPuterAiEnabled()) {
    return withTimeout(speakWithPuter(text), PUTER_TTS_MS, 'Puter TTS')
      .catch(() => speakWithBrowser(text, opts));
  }
  return speakWithBrowser(text, opts);
}

export async function spellWordAloud(word: string): Promise<void> {
  const letters = word.toUpperCase().replace(/[^A-Z]/g, '').split('');
  for (const letter of letters) {
    await speak(letter, { rate: 0.75 });
    await new Promise<void>((resolve) => setTimeout(resolve, 280));
  }
}

export function warmUpVoices(): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();

    // Safari (especially iOS) often returns an empty list until getVoices() runs once or `voiceschanged` fires.
    void window.speechSynthesis.getVoices();
    if (window.speechSynthesis.getVoices().length > 0) return resolve();

    const done = () => {
      window.speechSynthesis.removeEventListener('voiceschanged', done);
      resolve();
    };
    window.speechSynthesis.addEventListener('voiceschanged', done);

    const maxWait = isAppleMobile() ? 1800 : 1000;
    setTimeout(() => {
      window.speechSynthesis.removeEventListener('voiceschanged', done);
      void window.speechSynthesis.getVoices();
      resolve();
    }, maxWait);
  });
}
