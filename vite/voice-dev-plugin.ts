import type { ServerResponse } from 'node:http';
import type { Connect } from 'vite';
import type { Plugin } from 'vite';
import { loadEnv } from 'vite';
import { transcribeAudioBuffer, synthesizeSpeech } from '../server/voice-core';

function readBody(req: Connect.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

/**
 * Dev-only: handles GET /api/tts (Edge TTS — free, no key needed; optional
 * OpenAI fallback) and POST /api/transcribe (Whisper — needs OPENAI_API_KEY
 * in .env.local). Mirrors the Vercel functions in api/.
 */
export function voiceDevPlugin(): Plugin {
  return {
    name: 'voice-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathOnly = req.url?.split('?')[0] ?? '';
        if (pathOnly !== '/api/transcribe' && pathOnly !== '/api/tts') {
          next();
          return;
        }
        const expectedMethod = pathOnly === '/api/tts' ? 'GET' : 'POST';
        if (req.method !== expectedMethod) {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }

        const env = loadEnv(server.config.mode, process.cwd(), '');
        const apiKey = env.OPENAI_API_KEY as string | undefined;

        try {
          if (pathOnly === '/api/transcribe') {
            if (!apiKey) {
              sendJson(res, 500, {
                error:
                  'OPENAI_API_KEY is missing. Add it to .env.local (no VITE_ prefix) for Whisper transcription.',
              });
              return;
            }
            const raw = await readBody(req);
            const body = JSON.parse(raw.toString('utf8')) as { audioBase64?: string; mimeType?: string };
            if (!body.audioBase64) {
              sendJson(res, 400, { error: 'Missing audioBase64' });
              return;
            }
            const buffer = Buffer.from(body.audioBase64, 'base64');
            const text = await transcribeAudioBuffer(buffer, body.mimeType ?? 'audio/webm', apiKey);
            sendJson(res, 200, { text });
            return;
          }

          const query = new URL(req.url ?? '', 'http://localhost').searchParams;
          const text = (query.get('text') ?? '').trim();
          if (!text) {
            sendJson(res, 400, { error: 'Missing text' });
            return;
          }
          if (text.length > 500) {
            sendJson(res, 400, { error: 'Text too long (max 500 characters)' });
            return;
          }
          const speedRaw = Number(query.get('speed'));
          const speed = Number.isFinite(speedRaw) && query.get('speed') !== null ? speedRaw : undefined;
          const audio = await synthesizeSpeech(text, speed, apiKey);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.end(audio);
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Request failed';
          console.warn(`[voice-dev] ${pathOnly}: ${message}`);
          sendJson(res, 500, { error: message });
        }
      });
    },
  };
}
