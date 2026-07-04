import type { VercelRequest, VercelResponse } from '@vercel/node';
import { synthesizeSpeech } from '../server/voice-core';

/**
 * GET /api/tts?text=...&speed=0.9
 *
 * Synthesizes speech with Microsoft Edge neural voices (free, no API key);
 * falls back to OpenAI TTS when OPENAI_API_KEY is set.
 *
 * GET (rather than POST) so the mp3 is cacheable by URL: the browser HTTP
 * cache makes repeat plays instant and Vercel's edge cache (s-maxage) shares
 * generated audio across users, and so the client can assign the URL straight
 * to an <audio> element inside a tap gesture (required on iOS Safari).
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const text = typeof req.query.text === 'string' ? req.query.text.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'Missing text' });
    return;
  }
  if (text.length > 500) {
    res.status(400).json({ error: 'Text too long (max 500 characters)' });
    return;
  }
  const speedRaw = typeof req.query.speed === 'string' ? Number(req.query.speed) : undefined;
  const speed = speedRaw !== undefined && Number.isFinite(speedRaw) ? speedRaw : undefined;

  try {
    const audio = await synthesizeSpeech(text, speed, process.env.OPENAI_API_KEY);
    res.setHeader('Content-Type', 'audio/mpeg');
    // Browser caches for a day; Vercel edge caches for a year (bust via the client's `v` param).
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
    res.status(200).send(audio);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'TTS failed' });
  }
}
