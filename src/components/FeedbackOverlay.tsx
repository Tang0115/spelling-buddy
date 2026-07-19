import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { haptic, motionSafe, prefersReducedMotion, spring } from '../lib/motion';
import { Pressable } from './Pressable';

type Props = {
  isCorrect: boolean;
  correctWord: string;
  /** What the child actually spelled, letter by letter. */
  guessLetters: string[];
  streak: number;
  onNext: () => void;
  onSpellItOut: () => void;
};

export function FeedbackOverlay({
  isCorrect,
  correctWord,
  guessLetters,
  streak,
  onNext,
  onSpellItOut,
}: Props) {
  const target = correctWord.toUpperCase().split('');
  const guess = guessLetters.map((l) => l.toUpperCase());
  const cells = Math.max(target.length, guess.length);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    haptic(isCorrect ? 'commit' : 'error');
  }, [isCorrect]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="absolute inset-0 bg-coral-900/30 backdrop-blur-[2px] flex items-center justify-center p-6 z-10 rounded-2xl"
    >
      <motion.div
        // The panel materialises — blur and scale resolve together — and it
        // leaves along the same path it arrived by.
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 12, filter: 'blur(8px)' }}
        animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8, filter: 'blur(6px)' }}
        transition={motionSafe(isCorrect ? spring.momentum : spring.standard)}
        className={`max-w-sm w-full rounded-3xl p-8 text-center shadow-sheet material-sheet border ${
          isCorrect ? 'border-amber-200' : 'border-coral-200'
        }`}
      >
        <div className="text-5xl mb-3">{isCorrect ? '⭐' : '🤔'}</div>
        <h2
          className={`text-xl font-bold tracking-title mb-2 ${
            isCorrect ? 'text-amber-800' : 'text-coral-800'
          }`}
        >
          {isCorrect ? 'Nice spelling!' : 'Not quite'}
        </h2>

        {isCorrect && streak >= 2 && (
          <p className="text-amber-800 font-semibold mb-4 text-sm tracking-caption">🔥 {streak} in a row!</p>
        )}
        {isCorrect && streak < 2 && <p className="vibrant-secondary mb-6">You got it!</p>}

        {!isCorrect && (
          <div className="mb-5 space-y-3">
            {guess.length > 0 && (
              <div>
                <p className="text-xs vibrant-secondary mb-1.5">You spelled</p>
                <div className="flex flex-wrap gap-1 justify-center">
                  {Array.from({ length: cells }, (_, i) => {
                    const g = guess[i];
                    const ok = g !== undefined && g === target[i];
                    return (
                      <motion.span
                        key={i}
                        initial={reduced ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...motionSafe(spring.quick), delay: reduced ? 0 : i * 0.03 }}
                        className={`w-7 h-9 rounded-lg border flex items-center justify-center text-sm font-bold ${
                          g === undefined
                            ? 'border-dashed border-coral-200 bg-coral-50/40 text-coral-300'
                            : ok
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-coral-300 bg-coral-50 text-coral-600 line-through'
                        }`}
                      >
                        {g ?? '·'}
                      </motion.span>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="text-coral-800">
              The word is <span className="font-semibold tracking-wide">{correctWord}</span>
            </p>
            <Pressable
              onPress={onSpellItOut}
              className="w-full py-2.5 rounded-xl border border-coral-200 text-coral-800 bg-coral-50/80 text-sm font-semibold tracking-caption"
            >
              🔤 Hear it spelled out
            </Pressable>
          </div>
        )}

        {isCorrect && streak >= 2 && <div className="mb-2" />}

        <Pressable
          onPress={onNext}
          className="w-full py-3 rounded-xl bg-coral-400 text-white font-semibold tracking-title shadow-raised"
        >
          Next word
        </Pressable>
      </motion.div>
    </motion.div>
  );
}
