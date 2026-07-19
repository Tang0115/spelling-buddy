import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { haptic, motionSafe, prefersReducedMotion, spring } from '../lib/motion';

type Props = {
  letters: string[];
  expectedLength: number;
  /** When the user types too many letters, message wording differs from voice STT overflow */
  overflowContext?: 'voice' | 'type';
  /** When true, pulse the next empty cell to show where typing will appear */
  showCursor?: boolean;
};

export function LetterTray({ letters, expectedLength, overflowContext = 'voice', showCursor = false }: Props) {
  const overflow = letters.length - expectedLength;
  const overflowHint =
    overflowContext === 'type'
      ? `+${overflow} extra letter${overflow !== 1 ? 's' : ''} — this word has ${expectedLength} letters`
      : `+${overflow} extra letter${overflow !== 1 ? 's' : ''} heard — try saying one letter at a time`;

  // A letter landing is a discrete physical event; the tick fires with the
  // same frame that shows it.
  const prevCount = useRef(letters.length);
  useEffect(() => {
    if (letters.length > prevCount.current) haptic('select');
    prevCount.current = letters.length;
  }, [letters.length]);

  const reduced = prefersReducedMotion();

  return (
    <div className="mt-8">
      <div className="flex flex-wrap gap-2 justify-center min-h-[3.5rem]">
        {Array.from({ length: expectedLength }, (_, i) => {
          const letter = letters[i];
          const isCursorCell = showCursor && !letter && i === Math.min(letters.length, expectedLength - 1);
          return (
            <motion.div
              key={i}
              animate={{ scale: letter ? 1 : 0.97 }}
              transition={motionSafe(spring.quick)}
              className={`w-11 h-14 rounded-xl border-2 flex items-center justify-center text-xl font-bold transition-colors duration-200 ${
                letter
                  ? 'border-coral-400 bg-coral-50 text-coral-900 shadow-chip'
                  : isCursorCell
                    ? 'border-coral-400 bg-white/80 text-transparent animate-pulse'
                    : 'border-coral-100 bg-white/60 text-transparent'
              }`}
            >
              <AnimatePresence mode="popLayout">
                {letter && (
                  <motion.span
                    key={`${i}-${letter}`}
                    // Letters arrive from below — the direction they came
                    // from — rather than materialising in place.
                    initial={reduced ? { opacity: 0 } : { scale: 0.5, opacity: 0, y: 6 }}
                    animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={motionSafe(spring.momentum)}
                    className="select-none"
                  >
                    {letter}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>
      {overflow > 0 && (
        <p className="mt-2 text-center text-xs text-coral-600 font-medium tracking-caption">
          {overflowHint}
        </p>
      )}
    </div>
  );
}
