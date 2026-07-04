/**
 * Cloud voice via /api/* — Edge TTS (free, no key) with optional OpenAI
 * fallback/Whisper. On by default; set VITE_USE_CLOUD_VOICE=false to force
 * device-local speech synthesis only.
 */
export function isCloudVoiceEnabled(): boolean {
  const v = import.meta.env.VITE_USE_CLOUD_VOICE;
  return v !== 'false' && v !== '0';
}

/** Optional absolute origin if the API is hosted separately (must allow CORS for this app). */
export function voiceApiOrigin(): string {
  return (import.meta.env.VITE_VOICE_API_URL ?? '').replace(/\/$/, '');
}

export function transcribeEndpoint(): string {
  const o = voiceApiOrigin();
  return o ? `${o}/api/transcribe` : '/api/transcribe';
}

export function ttsEndpoint(): string {
  const o = voiceApiOrigin();
  return o ? `${o}/api/tts` : '/api/tts';
}
