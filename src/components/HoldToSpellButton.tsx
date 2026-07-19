import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { haptic, motionSafe, prefersReducedMotion, spring } from '../lib/motion';

type Props = {
  onPressStart: () => void;
  onPressEnd: () => void;
  isListening: boolean;
  disabled?: boolean;
};

export function HoldToSpellButton({ onPressStart, onPressEnd, isListening, disabled }: Props) {
  const [held, setHeld] = useState(false);
  const activePointer = useRef<number | null>(null);

  const start = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || activePointer.current !== null) return;
    e.preventDefault();
    // Capture so a finger that slides off the button keeps the mic open —
    // letting go is the release gesture, not wandering.
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointer.current = e.pointerId;
    setHeld(true);
    haptic('select');
    onPressStart();
  };

  const end = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointer.current === null) return;
    e.preventDefault();
    activePointer.current = null;
    setHeld(false);
    haptic('commit');
    onPressEnd();
  };

  const reduced = prefersReducedMotion();

  return (
    <div className="mt-8">
      <div className="relative">
        {/* Listening halo: growing outward from the button, in the direction
            the interaction is going. Purely decorative, so it never blocks
            the pointer. */}
        {isListening && !reduced && (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-2xl bg-amber-200/60 pointer-events-none"
            initial={{ opacity: 0.5, scale: 1 }}
            animate={{ opacity: [0.45, 0.15, 0.45], scale: [1, 1.045, 1] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}

        <motion.button
          type="button"
          disabled={disabled}
          onPointerDown={start}
          onPointerUp={end}
          onPointerCancel={end}
          onContextMenu={(e) => e.preventDefault()}
          animate={{ scale: held && !disabled ? 0.985 : 1 }}
          transition={motionSafe(spring.quick)}
          className={`relative w-full py-4 rounded-2xl font-semibold tracking-title text-white select-none touch-none disabled:opacity-50 ${
            isListening
              ? 'bg-amber-400 shadow-sheet'
              : 'bg-coral-600 shadow-raised'
          }`}
        >
          {isListening ? 'Listening… let go when done' : 'Hold to spell'}
        </motion.button>
      </div>

      <p className="text-center text-sm vibrant-secondary mt-2">
        Press and hold, say each letter, then release
      </p>
    </div>
  );
}
