import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { haptic, motionSafe, prefersReducedMotion, spring } from '../lib/motion';
import { Pressable } from './Pressable';

type Props = {
  wordsAttempted: number;
  correctCount: number;
  bestStreak: number;
  missedCount: number;
  onRestart: () => void;
  onMissed: () => void;
};

export function SessionCompleteOverlay({
  wordsAttempted,
  correctCount,
  bestStreak,
  missedCount,
  onRestart,
  onMissed,
}: Props) {
  const pct = wordsAttempted > 0 ? Math.round((correctCount / wordsAttempted) * 100) : 0;
  const reduced = prefersReducedMotion();

  useEffect(() => {
    haptic('commit');
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="absolute inset-0 bg-coral-900/30 backdrop-blur-[2px] flex items-center justify-center p-6 z-10 rounded-2xl"
    >
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 12, filter: 'blur(8px)' }}
        animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8, filter: 'blur(6px)' }}
        transition={motionSafe(spring.momentum)}
        className="max-w-sm w-full material-sheet rounded-3xl p-8 text-center shadow-sheet border border-amber-200"
      >
        <div className="text-5xl mb-3">{pct === 100 ? '🏆' : pct >= 70 ? '🌟' : '💪'}</div>
        <h2 className="text-xl font-bold tracking-title text-amber-800 mb-1">Session complete!</h2>
        <p className="text-sm vibrant-secondary mb-5">
          You practiced {wordsAttempted} word{wordsAttempted !== 1 ? 's' : ''}
        </p>

        <div className="bg-white/70 rounded-2xl p-4 mb-6 space-y-2 text-sm border border-amber-100">
          <div className="flex justify-between">
            <span className="vibrant-secondary">Correct</span>
            <span className="font-semibold text-coral-900">
              {correctCount} / {wordsAttempted}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="vibrant-secondary">Score</span>
            <span className="font-semibold text-coral-900">{pct}%</span>
          </div>
          {bestStreak >= 3 && (
            <div className="flex justify-between">
              <span className="vibrant-secondary">Best streak</span>
              <span className="font-semibold text-coral-900">🔥 {bestStreak}</span>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <Pressable
            onPress={onRestart}
            className="w-full py-3 rounded-xl bg-coral-400 text-white font-semibold tracking-title shadow-raised"
          >
            Practice again
          </Pressable>
          {missedCount > 0 && (
            <Pressable
              onPress={onMissed}
              className="w-full py-3 rounded-xl border border-amber-300 text-amber-900 bg-white/70 font-semibold tracking-title"
            >
              Practice missed words ({missedCount})
            </Pressable>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
