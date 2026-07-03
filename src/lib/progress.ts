import type { UserResource } from '@clerk/shared/types';

export interface MissedWord {
  word: string;
  missedCount: number;
  correctSinceMissed: number;
  lastMissedAt: string;
}

export interface Progress {
  version: 1;
  missedWords: MissedWord[];
  stats: {
    totalAttempts: number;
    totalCorrect: number;
  };
}

const LOCAL_KEY = 'spelling-buddy:progress:v1';

const EMPTY: Progress = {
  version: 1,
  missedWords: [],
  stats: { totalAttempts: 0, totalCorrect: 0 },
};

function loadLocalProgress(): Progress | null {
  const local = localStorage.getItem(LOCAL_KEY);
  if (!local) return null;
  try {
    const parsed = JSON.parse(local) as Progress;
    if (parsed.version === 1) return parsed;
  } catch {
    // corrupted — treat as missing
  }
  return null;
}

/**
 * Combine cloud and local progress without losing either side: stats take the
 * pairwise max (attempts made offline before signing in aren't wiped by an
 * older cloud copy), missed words are unioned with the most recent entry
 * winning per word.
 */
function mergeProgress(a: Progress, b: Progress): Progress {
  const byWord = new Map<string, MissedWord>();
  for (const m of [...a.missedWords, ...b.missedWords]) {
    const prev = byWord.get(m.word);
    if (!prev) {
      byWord.set(m.word, { ...m });
      continue;
    }
    const newer = m.lastMissedAt >= prev.lastMissedAt ? m : prev;
    byWord.set(m.word, {
      ...newer,
      missedCount: Math.max(prev.missedCount, m.missedCount),
    });
  }
  return {
    version: 1,
    missedWords: [...byWord.values()],
    stats: {
      totalAttempts: Math.max(a.stats.totalAttempts, b.stats.totalAttempts),
      totalCorrect: Math.max(a.stats.totalCorrect, b.stats.totalCorrect),
    },
  };
}

export function loadProgress(user: UserResource | null | undefined): Progress {
  const local = loadLocalProgress();

  if (user) {
    const cloud = user.unsafeMetadata?.spellingProgress as Progress | undefined;
    if (cloud?.version === 1) {
      const merged = local ? mergeProgress(cloud, local) : cloud;
      localStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
      return merged;
    }
  }

  if (local) return local;

  return { ...EMPTY, missedWords: [], stats: { ...EMPTY.stats } };
}

export function saveProgress(user: UserResource | null | undefined, progress: Progress): void {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(progress));
  if (user) {
    // Deep-merges with existing metadata; arrays are replaced wholesale.
    void user.updateMetadata({ unsafeMetadata: { spellingProgress: progress } });
  }
}

export function recordAttempt(prev: Progress, word: string, isCorrect: boolean): Progress {
  const key = word.toLowerCase().trim();

  const next: Progress = {
    ...prev,
    stats: {
      totalAttempts: prev.stats.totalAttempts + 1,
      totalCorrect: prev.stats.totalCorrect + (isCorrect ? 1 : 0),
    },
    missedWords: [...prev.missedWords],
  };

  const existingIdx = next.missedWords.findIndex((m) => m.word === key);

  if (!isCorrect) {
    if (existingIdx >= 0) {
      next.missedWords[existingIdx] = {
        ...next.missedWords[existingIdx],
        missedCount: next.missedWords[existingIdx].missedCount + 1,
        correctSinceMissed: 0,
        lastMissedAt: new Date().toISOString(),
      };
    } else {
      next.missedWords.push({
        word: key,
        missedCount: 1,
        correctSinceMissed: 0,
        lastMissedAt: new Date().toISOString(),
      });
    }
  } else if (existingIdx >= 0) {
    const updated = {
      ...next.missedWords[existingIdx],
      correctSinceMissed: next.missedWords[existingIdx].correctSinceMissed + 1,
    };
    if (updated.correctSinceMissed >= 2) {
      next.missedWords.splice(existingIdx, 1);
    } else {
      next.missedWords[existingIdx] = updated;
    }
  }

  return next;
}
