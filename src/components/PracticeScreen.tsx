import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  SignInButton,
  SignUpButton,
  UserButton,
  useAuth,
} from '@clerk/react';
import wordList from '../data/word-list.json';
import { lookupWord, type DictionaryEntry } from '../lib/dictionary';
import { shuffledCopy } from '../lib/shuffle';
import { recordAttempt, saveProgress } from '../lib/progress';
import { useSyncedProgress } from '../lib/useSyncedProgress';
import { prefetchSpeech, speak, spellWordAloud, warmUpVoices } from '../lib/tts';
import {
  primeMicrophoneForSpelling,
  retryMicrophonePrime,
  startListening,
  sttSupported,
} from '../lib/stt';
import { loadCustomWords, type CustomWordEntry } from '../lib/customWords';
import { PlayWordButton } from './PlayWordButton';
import { HelperButtons } from './HelperButtons';
import { LetterTray } from './LetterTray';
import { HoldToSpellButton } from './HoldToSpellButton';
import { FeedbackOverlay } from './FeedbackOverlay';
import { SessionCompleteOverlay } from './SessionCompleteOverlay';
import { Pressable } from './Pressable';
import { motionSafe, prefersReducedMotion, spring } from '../lib/motion';

type WordEntry = { word: string; grade: number };
type Phase = 'idle' | 'spelling' | 'result';
type MicGate = 'pending' | 'ready' | 'blocked' | 'skipped';

const ALL_GRADES = [0, 1, 2, 3, 4, 5];
const GRADE_LABEL: Record<number, string> = { 0: 'K', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5' };

type Props = {
  onOpenMissed: () => void;
  onOpenCustomWords: () => void;
  onOpenStats: () => void;
  customWordsVersion: number;
};

export function PracticeScreen({ onOpenMissed, onOpenCustomWords, onOpenStats, customWordsVersion }: Props) {
  const { user, isLoaded, progress, setProgress } = useSyncedProgress();
  const { userId, isLoaded: authLoaded } = useAuth({ treatPendingAsSignedOut: true });

  // ── grade filter (persisted) ──────────────────────────────────────────────
  const [gradeFilter, setGradeFilter] = useState<number[]>(() => {
    try {
      const s = localStorage.getItem('spelling-buddy:gradeFilter');
      return s ? (JSON.parse(s) as number[]) : ALL_GRADES;
    } catch {
      return ALL_GRADES;
    }
  });

  // ── custom words ──────────────────────────────────────────────────────────
  const [customWordsList, setCustomWordsList] = useState<CustomWordEntry[]>(() =>
    loadCustomWords(),
  );
  const [useCustomWords, setUseCustomWords] = useState(false);

  // Re-read custom words when the edit screen saved (version bump) or the
  // signed-in user resolves (cloud copy). Render-time adjustment, not an effect.
  const [seenWordsKey, setSeenWordsKey] = useState<string | null>(null);
  const wordsKey = `${customWordsVersion}:${isLoaded ? user?.id ?? 'anon' : 'loading'}`;
  if (wordsKey !== seenWordsKey) {
    setSeenWordsKey(wordsKey);
    const fresh = loadCustomWords(user ?? undefined);
    setCustomWordsList(fresh);
    // If custom list was cleared externally, turn off the toggle
    if (fresh.length === 0) setUseCustomWords(false);
  }

  // ── session words ─────────────────────────────────────────────────────────
  const [sessionKey, setSessionKey] = useState(0);
  const gradeFilterKey = gradeFilter.slice().sort().join(',');

  const sessionWords = useMemo((): WordEntry[] => {
    if (useCustomWords && customWordsList.length > 0) {
      return shuffledCopy(customWordsList);
    }
    const filtered = (wordList as WordEntry[]).filter((w) => gradeFilter.includes(w.grade));
    const source = filtered.length > 0 ? filtered : (wordList as WordEntry[]);
    return shuffledCopy(source);
    // sessionKey forces a reshuffle on restart; gradeFilterKey + useCustomWords on filter change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, gradeFilterKey, useCustomWords, customWordsList.length]);

  // ── core spelling state ───────────────────────────────────────────────────
  const [wordIndex, setWordIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [letters, setLetters] = useState<string[]>([]);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [lastSpellWord, setLastSpellWord] = useState('');
  const [micGate, setMicGate] = useState<MicGate>(() => (sttSupported ? 'pending' : 'skipped'));

  // ── streak + session stats ────────────────────────────────────────────────
  const [streak, setStreak] = useState(0);
  const streakRef = useRef(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [sessionAttempts, setSessionAttempts] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [showSessionComplete, setShowSessionComplete] = useState(false);

  // ── dictionary ────────────────────────────────────────────────────────────
  const [dictEntry, setDictEntry] = useState<DictionaryEntry | null>(null);
  const [dictLoading, setDictLoading] = useState(true);

  // ── type-mode (keyboard fallback) ─────────────────────────────────────────
  const [typeMode, setTypeMode] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [sttUnavailable, setSttUnavailable] = useState(false);

  const stopListeningRef = useRef<(() => void) | null>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const currentWord: WordEntry = sessionWords[Math.min(wordIndex, sessionWords.length - 1)];

  const trayLetters = useMemo(() => {
    if (phase === 'result') return letters;
    if (typeMode) {
      return typedInput
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .split('')
        .filter(Boolean);
    }
    return letters;
  }, [phase, typeMode, typedInput, letters]);

  useEffect(() => {
    void warmUpVoices();
  }, []);

  useEffect(() => {
    if (typeMode && phase !== 'result') {
      hiddenInputRef.current?.focus();
    }
  }, [typeMode, phase]);

  // ── prime microphone ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!sttSupported) return;
    let cancelled = false;
    void (async () => {
      const ok = await primeMicrophoneForSpelling();
      if (cancelled) return;
      setMicGate(ok ? 'ready' : 'blocked');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── dictionary lookup ─────────────────────────────────────────────────────
  // Depends only on currentWord.word — wordIndex is intentionally excluded so
  // changing index without changing the word (impossible with current data, but
  // possible with custom lists) doesn't double-fetch. A failed lookup no longer
  // skips the word: it stays practiceable (Definition/Sentence just disable),
  // which matters for custom words and offline use.
  useEffect(() => {
    let cancelled = false;
    prefetchSpeech(currentWord.word);
    void (async () => {
      setDictLoading(true);
      setDictEntry(null);
      const entry = await lookupWord(currentWord.word);
      if (cancelled) return;
      if (!entry) {
        console.warn(`Dictionary lookup failed for "${currentWord.word}" — practicing without hints.`);
      }
      setDictEntry(entry);
      setDictLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentWord.word]);

  // ── shared result handler ─────────────────────────────────────────────────
  const processResult = (allLetters: string[], word: string) => {
    const guess = allLetters.join('').toLowerCase();
    const correct = guess === word.toLowerCase();

    setLastSpellWord(word);
    setLetters(allLetters);
    setIsCorrect(correct);
    setPhase('result');
    stopListeningRef.current = null;

    if (correct) {
      streakRef.current += 1;
      setBestStreak((b) => Math.max(b, streakRef.current));
      setStreak(streakRef.current);
      setSessionCorrect((c) => c + 1);
    } else {
      streakRef.current = 0;
      setStreak(0);
    }

    setProgress((prev) => {
      const next = recordAttempt(prev, word, correct);
      saveProgress(user ?? undefined, next);
      return next;
    });
  };

  // ── voice mode ────────────────────────────────────────────────────────────
  const handlePlayWord = () => void speak(currentWord.word);
  const handleDefinition = () => { if (dictEntry?.definition) void speak(dictEntry.definition); };
  const handleSentence = () => { if (dictEntry?.example) void speak(dictEntry.example); };
  const handleSpellItOut = () => void spellWordAloud(currentWord.word);

  const handleSpellStart = () => {
    if (!sttSupported) {
      setSttUnavailable(true);
      return;
    }
    if (micGate !== 'ready') return;
    setLetters([]);
    setPhase('spelling');

    const wordBeingSpelled = currentWord.word;
    const stop = startListening(wordBeingSpelled, {
      onLetter: (letter) => {
        setLetters((prev) => [...prev, letter]);
      },
      onEnd: (allLetters) => {
        processResult(allLetters, wordBeingSpelled);
      },
    });
    stopListeningRef.current = stop;
  };

  const handleSpellEnd = () => {
    stopListeningRef.current?.();
    stopListeningRef.current = null;
  };

  // ── type mode ─────────────────────────────────────────────────────────────
  const handleTypedSubmit = () => {
    const cleanLetters = typedInput
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .split('')
      .filter(Boolean);
    if (cleanLetters.length === 0) return;
    setTypedInput('');
    processResult(cleanLetters, currentWord.word);
  };

  // ── navigation ────────────────────────────────────────────────────────────
  const handleNext = () => {
    setLetters([]);
    setIsCorrect(null);
    setPhase('idle');
    setTypedInput('');

    if (sessionAttempts + 1 >= sessionWords.length) {
      setShowSessionComplete(true);
      return;
    }
    setSessionAttempts((a) => a + 1);
    setWordIndex((i) => (i + 1) % sessionWords.length);
  };

  const resetSession = () => {
    setSessionAttempts(0);
    setSessionCorrect(0);
    streakRef.current = 0;
    setStreak(0);
    setBestStreak(0);
    setWordIndex(0);
    setSessionKey((k) => k + 1);
  };

  const handleSessionRestart = () => {
    setShowSessionComplete(false);
    resetSession();
  };

  // ── grade filter ──────────────────────────────────────────────────────────
  const handleGradeToggle = (grade: number) => {
    setGradeFilter((prev) => {
      const next = prev.includes(grade)
        ? prev.filter((g) => g !== grade)
        : [...prev, grade];
      const result = next.length > 0 ? next : prev;
      localStorage.setItem('spelling-buddy:gradeFilter', JSON.stringify(result));
      return result;
    });
    resetSession();
  };

  const handleToggleCustomWords = () => {
    setUseCustomWords((u) => !u);
    resetSession();
  };

  const handleRetryMic = () => {
    setMicGate('pending');
    void (async () => {
      const ok = await retryMicrophonePrime();
      setMicGate(ok ? 'ready' : 'blocked');
    })();
  };

  const playBusy = phase === 'spelling' || phase === 'result' || micGate === 'pending';
  const missedCount = progress.missedWords.length;
  const reducedMotion = prefersReducedMotion();
  const micGateOpen =
    (micGate === 'pending' || micGate === 'blocked') && sttSupported && !typeMode;
  const modalOpen = micGateOpen || showSessionComplete || phase === 'result';

  return (
    <div className="min-h-[100dvh] bg-cream flex flex-col items-center justify-center box-border pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">

      {/* Grade filter + word source controls */}
      <div className="w-full max-w-xl mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium tracking-caption vibrant-secondary shrink-0">Grades:</span>
          {ALL_GRADES.map((g) => (
            <Pressable
              key={g}
              onPress={() => handleGradeToggle(g)}
              disabled={useCustomWords}
              pressScale={0.92}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold tracking-micro transition-colors duration-200 disabled:opacity-40 ${
                gradeFilter.includes(g)
                  ? 'bg-coral-400 text-white shadow-chip'
                  : 'bg-white/70 text-coral-800 border border-coral-200/70'
              }`}
            >
              {GRADE_LABEL[g]}
            </Pressable>
          ))}
          {customWordsList.length > 0 && (
            <Pressable
              onPress={handleToggleCustomWords}
              pressScale={0.94}
              className={`ml-auto px-2.5 py-1 rounded-full text-xs font-semibold tracking-micro border transition-colors duration-200 ${
                useCustomWords
                  ? 'bg-amber-400 text-white border-amber-400 shadow-chip'
                  : 'border-amber-300/80 text-amber-900 bg-white/70'
              }`}
            >
              {useCustomWords ? 'My words ✓' : 'My words'}
            </Pressable>
          )}
        </div>
      </div>

      <div className="w-full max-w-xl material-card rounded-3xl shadow-card overflow-hidden border border-white/70 relative">

        {/* Mic gate overlay */}
        <AnimatePresence>
          {micGateOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-coral-900/30 backdrop-blur-md"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mic-gate-title"
              aria-describedby="mic-gate-desc"
            >
              <motion.div
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 10, filter: 'blur(6px)' }}
                animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6, filter: 'blur(5px)' }}
                transition={motionSafe(spring.standard)}
                className="max-w-md w-full rounded-3xl border border-coral-100 bg-white p-8 shadow-sheet text-center"
              >
                <h2 id="mic-gate-title" className="text-lg font-bold tracking-title text-coral-900 mb-2">
                  {micGate === 'pending' ? 'Microphone setup' : 'Microphone blocked'}
                </h2>
                <p id="mic-gate-desc" className="text-sm vibrant-secondary mb-6">
                  {micGate === 'pending'
                    ? "Spelling Buddy needs the microphone when your browser asks. Please tap Allow so your first word isn’t missed."
                    : "We can’t hear your spelling without the microphone. Allow access in your browser settings, then try again."}
                </p>
                {micGate === 'blocked' && (
                  <div className="space-y-3">
                    <Pressable
                      onPress={handleRetryMic}
                      className="w-full py-3 rounded-xl bg-coral-400 text-white font-semibold tracking-title shadow-raised"
                    >
                      Try again
                    </Pressable>
                    <Pressable
                      onPress={() => { setTypeMode(true); setMicGate('skipped'); }}
                      className="w-full py-3 rounded-xl border border-coral-200 text-coral-800 bg-white/60 font-semibold text-sm tracking-caption"
                    >
                      Type instead
                    </Pressable>
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Session complete overlay */}
        <AnimatePresence>
          {showSessionComplete && (
            <SessionCompleteOverlay
              wordsAttempted={sessionAttempts + 1}
              correctCount={sessionCorrect}
              bestStreak={bestStreak}
              missedCount={missedCount}
              onRestart={handleSessionRestart}
              onMissed={() => { setShowSessionComplete(false); onOpenMissed(); }}
            />
          )}
        </AnimatePresence>

        <motion.div
          // A modal task pushes its parent back and dims it, so the layer
          // that owns the moment is unambiguous.
          animate={{
            // The scrim already does the dimming; the parent only needs to
            // step back so the modal reads as the layer in front.
            scale: modalOpen && !reducedMotion ? 0.985 : 1,
            opacity: modalOpen ? 0.92 : 1,
          }}
          transition={motionSafe(spring.standard)}
          style={{ transformOrigin: 'center' }}
        >
        <Header
          wordIndex={wordIndex}
          total={sessionWords.length}
          grade={currentWord.grade}
          streak={streak}
          onOpenCustomWords={onOpenCustomWords}
          onOpenStats={onOpenStats}
        />

        {authLoaded && !userId && (
          <p className="px-5 pt-2 pb-0 text-xs vibrant-secondary text-center">
            Sign in to save your progress and practice missed words on any device.
          </p>
        )}

        {authLoaded && !!userId && missedCount > 0 && (
          <div className="px-5 pt-3">
            <Pressable
              onPress={onOpenMissed}
              className="w-full py-2 rounded-xl text-sm font-semibold tracking-caption border border-amber-200 bg-amber-50/70 text-amber-900"
            >
              Practice missed words ({missedCount})
            </Pressable>
          </div>
        )}

        <div className="p-8">
          {dictLoading && (
            <p className="text-sm vibrant-secondary text-center mb-2">Loading word…</p>
          )}

          <PlayWordButton onClick={handlePlayWord} disabled={playBusy} />

          <HelperButtons
            onDefinition={handleDefinition}
            onSentence={handleSentence}
            onSpellItOut={handleSpellItOut}
            disabled={playBusy || dictLoading}
            defDisabled={!dictEntry?.definition}
            sentenceDisabled={!dictEntry?.example}
          />

          <div
            onClick={() => typeMode && phase !== 'result' && hiddenInputRef.current?.focus()}
            className={typeMode && phase !== 'result' ? 'cursor-text' : ''}
          >
            <LetterTray
              letters={trayLetters}
              expectedLength={currentWord.word.length}
              overflowContext={typeMode ? 'type' : 'voice'}
              showCursor={typeMode && phase !== 'result'}
            />
          </div>

          {!typeMode && (
            <HoldToSpellButton
              onPressStart={handleSpellStart}
              onPressEnd={handleSpellEnd}
              isListening={phase === 'spelling'}
              disabled={phase === 'result' || (sttSupported ? micGate !== 'ready' : false)}
            />
          )}

          {typeMode && (
            <>
              <input
                ref={hiddenInputRef}
                type="text"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleTypedSubmit()}
                disabled={phase === 'result'}
                aria-hidden="true"
                className="absolute w-0 h-0 opacity-0 pointer-events-none"
              />
              <div className="mt-8">
                <Pressable
                  onPress={handleTypedSubmit}
                  disabled={phase === 'result' || trayLetters.length === 0}
                  pressScale={0.985}
                  className="w-full py-4 rounded-2xl font-semibold tracking-title text-white disabled:opacity-50 bg-coral-600 shadow-raised"
                >
                  Check my spelling
                </Pressable>
                <p className="text-center text-sm vibrant-secondary mt-2">
                  Type the word, then press Enter or tap the button
                </p>
              </div>
            </>
          )}

          {/* Voice / type toggle */}
          <div className="mt-3 text-center">
            {sttUnavailable && !typeMode && (
              <p className="text-xs text-coral-700 mb-1">
                Voice spelling needs Chrome or Edge.
              </p>
            )}
            {sttSupported ? (
              <button
                type="button"
                onClick={() => { setTypeMode((t) => !t); setLetters([]); setTypedInput(''); setSttUnavailable(false); }}
                className="text-xs text-coral-700/70 hover:text-coral-900 underline"
              >
                {typeMode ? 'Switch to voice' : 'Type instead'}
              </button>
            ) : (
              !typeMode && (
                <button
                  type="button"
                  onClick={() => setTypeMode(true)}
                  className="text-xs text-coral-700/70 hover:text-coral-900 underline"
                >
                  Type instead
                </button>
              )
            )}
          </div>
        </div>
        </motion.div>

        <AnimatePresence>
          {phase === 'result' && isCorrect !== null && (
            <FeedbackOverlay
              isCorrect={isCorrect}
              correctWord={lastSpellWord}
              guessLetters={letters}
              streak={streak}
              onNext={handleNext}
              onSpellItOut={() => void spellWordAloud(lastSpellWord)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Header({
  wordIndex,
  total,
  grade,
  streak,
  onOpenCustomWords,
  onOpenStats,
}: {
  wordIndex: number;
  total: number;
  grade: number;
  streak: number;
  onOpenCustomWords: () => void;
  onOpenStats: () => void;
}) {
  const { userId } = useAuth({ treatPendingAsSignedOut: true });

  return (
    <div className="material-chrome p-5 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 bg-amber-50 rounded-xl flex items-center justify-center shrink-0 shadow-chip">
            <span className="text-amber-800" aria-hidden>
              😊
            </span>
          </div>
          <span className="font-semibold text-sm tracking-title text-coral-900">Spelling Buddy</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <Pressable
            onPress={onOpenCustomWords}
            pressScale={0.94}
            className="py-1.5 px-3 rounded-full text-xs font-semibold tracking-micro border border-coral-200/70 text-coral-800 bg-white/60"
          >
            My word list
          </Pressable>
          {!userId ? (
            <>
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="py-1.5 px-3 rounded-full text-xs font-semibold tracking-micro bg-coral-400 text-white shadow-chip transition-transform active:scale-95"
                >
                  Sign in
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button
                  type="button"
                  className="py-1.5 px-3 rounded-full text-xs font-semibold tracking-micro border border-amber-300 text-amber-900 bg-amber-50/70 transition-transform active:scale-95"
                >
                  Sign up
                </button>
              </SignUpButton>
            </>
          ) : (
            <>
              <Pressable
                onPress={onOpenStats}
                pressScale={0.94}
                className="py-1.5 px-3 rounded-full text-xs font-semibold tracking-micro border border-coral-200/70 text-coral-800 bg-white/60"
              >
                Stats
              </Pressable>
              <UserButton />
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 text-sm flex-wrap justify-end">
        <AnimatePresence initial={false}>
          {streak >= 2 && (
            <motion.span
              // The streak badge is earned by momentum, so it arrives with a
              // little of it, and leaves the way it came.
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={motionSafe(spring.momentum)}
              className="bg-amber-50 text-amber-800 px-2.5 py-1 rounded-full font-semibold text-xs tracking-micro"
            >
              🔥 {streak} streak
            </motion.span>
          )}
        </AnimatePresence>
        <span className="bg-amber-50/80 text-amber-800 px-2.5 py-1 rounded-full font-medium tracking-caption">
          Word {wordIndex + 1} of {total}
        </span>
        <span className="bg-coral-50/80 text-coral-800 px-2.5 py-1 rounded-full font-medium tracking-caption">
          Grade {grade === 0 ? 'K' : grade}
        </span>
      </div>
    </div>
  );
}
