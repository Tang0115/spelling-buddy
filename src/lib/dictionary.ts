// Looks up definition and example from Free Dictionary API, caches in localStorage.
// Example sentences prefer the bundled, kid-written set (the API often has no
// example, and its examples aren't always child-friendly); custom words fall
// back to a free-LLM-generated sentence (Puter.js), then a stock phrase.

import exampleSentences from '../data/example-sentences.json';
import { generateSentence } from './sentence-gen';

export interface DictionaryEntry {
  word: string;
  /** May be empty when the API had no entry but a bundled example exists. */
  definition: string;
  example: string;
  fetchedAt: number;
}

const CURATED: Record<string, string> = exampleSentences;

const CACHE_KEY_PREFIX = 'dict:cache:v4:';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

type RawDef = { definition?: string; example?: string };

type RawEntry = {
  meanings?: Array<{ definitions?: RawDef[] }>;
};

function pickDefinitionAndExample(
  data: RawEntry[],
): { definition: string; example: string | undefined } | null {
  let definition: string | undefined;
  let example: string | undefined;

  for (const entry of data) {
    for (const meaning of entry.meanings ?? []) {
      for (const def of meaning.definitions ?? []) {
        if (typeof def.definition === 'string' && def.definition.trim() && !definition) {
          definition = def.definition.trim();
        }
        const ex = def.example?.trim();
        if (ex && !example) {
          example = ex;
        }
        if (definition && example) {
          return { definition, example };
        }
      }
    }
  }

  if (!definition) {
    return null;
  }

  return { definition, example };
}

async function resolveExample(
  normalized: string,
  apiExample: string | undefined,
): Promise<string> {
  const curated = CURATED[normalized];
  if (curated) return curated;
  if (apiExample) return apiExample;
  // Custom word with no dictionary example — generate one (cached per device).
  const generated = await generateSentence(normalized);
  return generated ?? `My teacher asked me to spell the word ${normalized}.`;
}

export async function lookupWord(word: string): Promise<DictionaryEntry | null> {
  const normalized = word.toLowerCase().trim();
  const cacheKey = CACHE_KEY_PREFIX + normalized;

  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    try {
      const entry = JSON.parse(cached) as DictionaryEntry;
      if (Date.now() - entry.fetchedAt < CACHE_TTL_MS) {
        return entry;
      }
      // Cache expired — fall through to re-fetch
    } catch {
      // fall through to refetch on parse error
    }
  }

  let picked: { definition: string; example: string | undefined } | null = null;
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(normalized)}`
    );
    if (res.ok) {
      const data = (await res.json()) as RawEntry[];
      picked = pickDefinitionAndExample(data);
    }
  } catch {
    // network failure — fall through; a curated example may still make an entry
  }

  const entry: DictionaryEntry = {
    word: normalized,
    definition: picked?.definition ?? '',
    example: await resolveExample(normalized, picked?.example),
    fetchedAt: Date.now(),
  };

  // Only cache complete entries: a missing definition may just be a transient
  // network failure, so retry it next time.
  if (picked) {
    localStorage.setItem(cacheKey, JSON.stringify(entry));
  }
  return entry;
}
