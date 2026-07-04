/**
 * Shared voice synthesis / transcription for the Vercel routes and the Vite
 * dev middleware.
 *
 * TTS: Microsoft Edge neural voices via msedge-tts — free, no API key.
 * (Unofficial API: it's the same service Edge's Read Aloud uses. If it ever
 * breaks, set OPENAI_API_KEY and the routes fall back to OpenAI TTS.)
 * STT: OpenAI Whisper (requires OPENAI_API_KEY).
 */

import { MsEdgeTTS, OUTPUT_FORMAT, ProsodyOptions } from 'msedge-tts';

/** Warm, kid-friendly voice; keep in sync with the client cache version (TTS_VERSION in src/lib/tts.ts). */
const EDGE_VOICE = 'en-US-JennyNeural';
const OPENAI_VOICE = 'nova';
const MAX_TTS_CHARS = 500;

function clampSpeed(speed?: number): number | undefined {
  if (speed === undefined || !Number.isFinite(speed)) return undefined;
  return Math.min(2, Math.max(0.5, speed));
}

export async function synthesizeWithEdge(text: string, speed?: number): Promise<Buffer> {
  const trimmed = text.trim().slice(0, MAX_TTS_CHARS);
  if (!trimmed) return Buffer.alloc(0);

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(EDGE_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const prosody = new ProsodyOptions();
    const clamped = clampSpeed(speed);
    if (clamped !== undefined) prosody.rate = clamped;
    const { audioStream } = tts.toStream(trimmed, prosody);

    return await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      audioStream.on('data', (c: Buffer) => chunks.push(c));
      audioStream.on('end', () => resolve(Buffer.concat(chunks)));
      audioStream.on('error', reject);
    });
  } finally {
    tts.close();
  }
}

function formatOpenAiAudioError(status: number, bodyText: string): string {
  try {
    const j = JSON.parse(bodyText) as {
      error?: { message?: string; code?: string; type?: string };
    };
    const code = j.error?.code ?? j.error?.type;
    const msg = j.error?.message;
    if (status === 429 && (code === 'insufficient_quota' || /quota|billing/i.test(msg ?? ''))) {
      return (
        'OpenAI quota or billing issue (429). Add a payment method or check limits: ' +
        'https://platform.openai.com/account/billing'
      );
    }
    if (msg) return `OpenAI audio API (${status}): ${msg}`;
  } catch {
    /* body not JSON */
  }
  if (bodyText.length > 200) return `OpenAI audio API (${status}): ${bodyText.slice(0, 200)}…`;
  return `OpenAI audio API (${status}): ${bodyText || String(status)}`;
}

export async function synthesizeWithOpenAi(
  text: string,
  apiKey: string,
  speed?: number,
): Promise<Buffer> {
  const trimmed = text.trim().slice(0, MAX_TTS_CHARS);
  if (!trimmed) return Buffer.alloc(0);
  const clamped = clampSpeed(speed);

  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'tts-1',
      voice: OPENAI_VOICE,
      input: trimmed,
      response_format: 'mp3',
      ...(clamped !== undefined ? { speed: clamped } : {}),
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(formatOpenAiAudioError(response.status, err));
  }

  return Buffer.from(await response.arrayBuffer());
}

/** Edge TTS (free) with OpenAI fallback when a key is configured. */
export async function synthesizeSpeech(
  text: string,
  speed?: number,
  openAiApiKey?: string,
): Promise<Buffer> {
  try {
    return await synthesizeWithEdge(text, speed);
  } catch (e) {
    if (!openAiApiKey) throw e;
    console.warn(
      `Edge TTS failed (${e instanceof Error ? e.message : 'unknown'}); falling back to OpenAI.`,
    );
    return synthesizeWithOpenAi(text, openAiApiKey, speed);
  }
}

const SPELLING_PROMPT =
  'The speaker is a child spelling an English word. They may say single letters (like "C" "A" "T"), the full word, or phonetic letter names. Transcribe exactly what was spoken.';

function pickExtension(mimeType: string): string {
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('mp4')) return 'mp4';
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  return 'webm';
}

export async function transcribeAudioBuffer(
  audioBuffer: Buffer,
  mimeType: string,
  apiKey: string,
): Promise<string> {
  const form = new FormData();
  const u8 = new Uint8Array(audioBuffer);
  const blob = new Blob([u8], { type: mimeType || 'audio/webm' });
  form.append('file', blob, `recording.${pickExtension(mimeType)}`);
  form.append('model', 'whisper-1');
  form.append('language', 'en');
  form.append('prompt', SPELLING_PROMPT);

  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(formatOpenAiAudioError(response.status, err));
  }

  const data = (await response.json()) as { text?: string };
  return (data.text ?? '').trim();
}
