import { useEffect, useMemo, useRef, useState } from 'react';
import { SignInButton, SignUpButton, UserButton, useAuth } from '@clerk/react';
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
import { PlayWordButton } from './PlayWordButton';
import { HelperButtons } from './HelperButtons';
import { LetterTray } from './LetterTray';
import { HoldToSpellButton } from './HoldToSpellButton';
import { FeedbackOverlay } from './FeedbackOverlay';

type Phase = 'idle' | 'spelling' | 'result';
type MicGate = 'pending' | 'ready' | 'blocked' | 'skipped';

type Props = {
  onBack: () => void;
};

const gradeByWordLookup = (() => {
  const m = new Map<string, number>();
  for (const e of wordList) {
    m.set(e.word.toLowerCase(), e.grade);
  }
  return m;
})();

export function MissedWordsScreen({ onBack }: Props) {
  const { user, progress, setProgress } = useSyncedProgress();
  const { userId } = useAuth({ treatPendingAsSignedOut: true });

  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [letters, setLetters] = useState<string[]>([]);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [lastSpellWord, setLastSpellWord] = useState('');
  const [micGate, setMicGate] = useState<MicGate>(() => (sttSupported ? 'pending' : 'skipped'));

  const [dictEntry, setDictEntry] = useState<DictionaryEntry | null>(null);
  const [dictLoading, setDictLoading] = useState(true);

  // ── type mode ─────────────────────────────────────────────────────────────
  const [typeMode, setTypeMode] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [sttUnavailable, setSttUnavailable] = useState(false);

  // ── streak ────────────────────────────────────────────────────────────────
  const [streak, setStreak] = useState(0);
  const streakRef = useRef(0);

  const stopListeningRef = useRef<(() => void) | null>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);

  const missedWords = progress.missedWords;
  const missedSetKey = [...missedWords].map((m) => m.word).sort().join('|');
  const shuffledMissed = useMemo(() => {
    if (missedWords.length === 0) return [];
    return shuffledCopy(missedWords);
  }, [missedSetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derived clamp — the list shrinks when a word graduates
  const safeIdx = shuffledMissed.length === 0 ? 0 : Math.min(idx, shuffledMissed.length - 1);
  const currentWordStr = shuffledMissed[safeIdx]?.word ?? '';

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

  const grade = useMemo(
    () => gradeByWordLookup.get(currentWordStr.toLowerCase()) ?? 0,
    [currentWordStr],
  );

  useEffect(() => {
    void warmUpVoices();
  }, []);

  useEffect(() => {
    if (typeMode && phase !== 'result') {
      hiddenInputRef.current?.focus();
    }
  }, [typeMode, phase]);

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

  // A failed lookup no longer skips the word — it stays practiceable
  // (Definition/Sentence just disable). Matters for custom words and offline.
  useEffect(() => {
    if (!currentWordStr) return;
    let cancelled = false;
    prefetchSpeech(currentWordStr);
    void (async () => {
      setDictLoading(true);
      setDictEntry(null);
      const entry = await lookupWord(currentWordStr);
      if (cancelled) return;
      if (!entry) {
        console.warn(`Dictionary lookup failed for "${currentWordStr}" — practicing without hints.`);
      }
      setDictEntry(entry);
      setDictLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentWordStr]);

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
      setStreak(streakRef.current);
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

  const handlePlayWord = () => void speak(currentWordStr);
  const handleDefinition = () => { if (dictEntry?.definition) void speak(dictEntry.definition); };
  const handleSentence = () => { if (dictEntry?.example) void speak(dictEntry.example); };
  const handleSpellItOut = () => void spellWordAloud(currentWordStr);

  // ── voice mode ────────────────────────────────────────────────────────────
  const handleSpellStart = () => {
    if (!sttSupported) {
      setSttUnavailable(true);
      return;
    }
    if (micGate !== 'ready' || !currentWordStr) return;
    setLetters([]);
    setPhase('spelling');

    const wordBeingSpelled = currentWordStr;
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
    processResult(cleanLetters, currentWordStr);
  };

  const handleNext = () => {
    setLetters([]);
    setIsCorrect(null);
    setPhase('idle');
    setTypedInput('');
    // Use shuffledMissed.length — the index is into shuffledMissed, not missedWords
    const len = shuffledMissed.length;
    if (len === 0) return;
    setIdx((i) => {
      if (len <= 1) return 0;
      return (Math.min(i, len - 1) + 1) % len;
    });
  };

  const handleRetryMic = () => {
    setMicGate('pending');
    void (async () => {
      const ok = await retryMicrophonePrime();
      setMicGate(ok ? 'ready' : 'blocked');
    })();
  };

  const playBusy = phase === 'spelling' || phase === 'result' || micGate === 'pending';

  return (
    <div className="min-h-[100dvh] bg-cream flex items-center justify-center box-border pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-sm overflow-hidden border border-coral-50 relative">

        {/* Mic gate overlay */}
        {(micGate === 'pending' || micGate === 'blocked') && sttSupported && missedWords.length > 0 && !typeMode && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-cream/95 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mic-gate-missed-title"
            aria-describedby="mic-gate-missed-desc"
          >
            <div className="max-w-md w-full rounded-2xl border border-coral-100 bg-white p-8 shadow-lg text-center">
              <h2 id="mic-gate-missed-title" className="text-lg font-bold text-coral-900 mb-2">
                {micGate === 'pending' ? 'Microphone setup' : 'Microphone blocked'}
              </h2>
              <p id="mic-gate-missed-desc" className="text-sm text-coral-800/90 mb-6">
                {micGate === 'pending'
                  ? "Spelling Buddy needs the microphone when your browser asks. Please tap Allow so your first word isn't missed."
                  : "We can't hear your spelling without the microphone. Allow access in your browser settings, then try again."}
              </p>
              {micGate === 'blocked' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleRetryMic}
                    className="w-full py-3 rounded-xl bg-coral-400 hover:bg-coral-600 text-white font-semibold transition-colors"
                  >
                    Try again
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTypeMode(true); setMicGate('skipped'); }}
                    className="w-full py-3 rounded-xl border-2 border-coral-200 text-coral-800 hover:bg-coral-50 font-semibold text-sm transition-colors"
                  >
                    Type instead
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Header */}
        <div className="p-5 border-b border-coral-50 space-y-3">
          <button
            type="button"
            onClick={onBack}
            className="text-sm font-semibold text-coral-700 hover:text-coral-900 transition-colors mb-1"
          >
            ← Back to all words
          </button>

          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 bg-amber-50 rounded-md flex items-center justify-center shrink-0">
                <span className="text-amber-800" aria-hidden>😊</span>
              </div>
              <div className="min-w-0">
                <span className="font-medium text-sm text-coral-900 block">Spelling Buddy</span>
                <span className="text-xs text-coral-800/80">Missed words</span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              {!userId ? (
                <>
                  <SignInButton mode="modal">
                    <button type="button" className="py-1.5 px-3 rounded-full text-xs font-semibold bg-coral-400 text-white hover:bg-coral-600 transition-colors">
                      Sign in
                    </button>
                  </SignInButton>
                  <SignUpButton mode="modal">
                    <button type="button" className="py-1.5 px-3 rounded-full text-xs font-semibold border-2 border-amber-300 text-amber-900 bg-amber-50/80 hover:bg-amber-50 transition-colors">
                      Sign up
                    </button>
                  </SignUpButton>
                </>
              ) : (
                <UserButton />
              )}
            </div>
          </div>
        </div>

        {/* Keep the practice UI up during the result phase so the child sees
            the success feedback for the last word before "All caught up". */}
        {missedWords.length === 0 && phase !== 'result' ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-lg font-semibold text-coral-900">All caught up!</p>
            <p className="text-sm text-coral-800/85">You don't have any missed words to practice right now.</p>
            <button
              type="button"
              onClick={onBack}
              className="w-full py-3 rounded-xl bg-coral-400 hover:bg-coral-600 text-white font-semibold transition-colors"
            >
              Back to all words
            </button>
          </div>
        ) : (
          <>
            <div className="px-5 pt-3 flex items-center gap-3 text-sm flex-wrap justify-end border-b border-coral-50 pb-3">
              {streak >= 2 && (
                <span className="bg-amber-50 text-amber-800 px-2.5 py-1 rounded-full font-semibold text-xs">
                  🔥 {streak} streak
                </span>
              )}
              <span className="bg-amber-50 text-amber-800 px-2.5 py-1 rounded-full font-medium">
                Word {Math.min(safeIdx + 1, shuffledMissed.length)} of {shuffledMissed.length}
              </span>
              <span className="bg-coral-50 text-coral-800 px-2.5 py-1 rounded-full font-medium">
                Grade {grade === 0 ? 'K' : grade}
              </span>
            </div>

            <div className="p-8">
              {dictLoading && (
                <p className="text-sm text-coral-800/80 text-center mb-2">Loading word…</p>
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
                  expectedLength={(phase === 'result' ? lastSpellWord : currentWordStr).length}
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
                    <button
                      type="button"
                      onClick={handleTypedSubmit}
                      disabled={phase === 'result' || trayLetters.length === 0}
                      className="w-full py-4 rounded-2xl font-semibold text-white transition-all active:scale-[0.99] select-none disabled:opacity-50 bg-coral-600 hover:bg-coral-800 shadow-md"
                    >
                      Check my spelling
                    </button>
                    <p className="text-center text-sm text-coral-800/70 mt-2">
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
          </>
        )}
      </div>
    </div>
  );
}
