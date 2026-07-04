// Generates a kid-friendly example sentence for words that have no bundled or
// dictionary example (i.e. parent-added custom words), using Puter.js's free
// chat API. Results are cached in localStorage so each word is generated once
// per device. Failures return null — the caller falls back to a stock phrase.

const CACHE_KEY_PREFIX = 'sentence:gen:v1:';
const GENERATION_TIMEOUT_MS = 12_000;
const MAX_SENTENCE_CHARS = 140;

function extractText(resp: unknown): string {
  if (typeof resp === 'string') return resp;
  if (resp && typeof resp === 'object') {
    const content = (resp as { message?: { content?: unknown } }).message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((c) => (typeof c === 'string' ? c : ((c as { text?: string }).text ?? '')))
        .join('');
    }
    if (content && typeof content === 'object') {
      return String((content as { text?: unknown }).text ?? '');
    }
  }
  return '';
}

/** First line, quotes stripped, must actually contain the word, sane length. */
function sanitizeSentence(raw: string, word: string): string | null {
  const line = raw
    .split('\n')
    .map((l) => l.trim().replace(/^["'“”]+|["'“”]+$/g, ''))
    .find(Boolean);
  if (!line) return null;
  if (line.length > MAX_SENTENCE_CHARS) return null;
  if (!new RegExp(`\\b${word}\\b`, 'i').test(line)) return null;
  return line;
}

export async function generateSentence(word: string): Promise<string | null> {
  const normalized = word.toLowerCase().trim();
  if (!normalized || !/^[a-z]+$/.test(normalized)) return null;

  const cacheKey = CACHE_KEY_PREFIX + normalized;
  const cached = localStorage.getItem(cacheKey);
  if (cached) return cached;

  try {
    const { puter } = await import('@heyputer/puter.js');
    const resp = await Promise.race([
      puter.ai.chat(
        `Write one short, simple example sentence for a young child who is learning to spell. ` +
          `The sentence must contain the exact word "${normalized}" and be easy to understand when read aloud. ` +
          `Reply with only the sentence — no quotes, no explanation.`,
      ),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('sentence generation timed out')), GENERATION_TIMEOUT_MS),
      ),
    ]);

    const sentence = sanitizeSentence(extractText(resp), normalized);
    if (!sentence) return null;
    localStorage.setItem(cacheKey, sentence);
    return sentence;
  } catch (e) {
    console.warn(`Sentence generation failed for "${normalized}":`, e);
    return null;
  }
}
