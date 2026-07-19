import type { Transition } from 'framer-motion';

/**
 * Spring vocabulary, expressed the way Apple's designers talk about it:
 * damping ratio (overshoot) + response (how fast it reaches the target).
 *
 * Framer Motion's `bounce` is the inverse of damping ratio — bounce 0 is
 * critically damped — and `duration` here is perceptual, not a hard stop:
 * springs are interruptible and settle when the physics says so.
 *
 * Rule of thumb: bounce only when the user's own gesture carried momentum.
 * A menu that merely appeared should not overshoot.
 */
export const spring = {
  /** Default for anything the user can touch. Damping 1.0, response 0.4. */
  standard: { type: 'spring', bounce: 0, duration: 0.4 },
  /** Snappier default for small elements (letters, chips). */
  quick: { type: 'spring', bounce: 0, duration: 0.28 },
  /** Momentum interactions — a flick, a throw, a release. Damping ~0.8. */
  momentum: { type: 'spring', bounce: 0.22, duration: 0.4 },
  /** Sheets and drawers: damping 0.8, response 0.3. */
  sheet: { type: 'spring', bounce: 0.2, duration: 0.3 },
} satisfies Record<string, Transition>;

/** Non-vestibular equivalent used when the user asks for reduced motion. */
export const crossFade: Transition = { duration: 0.2, ease: 'easeOut' };

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

/**
 * Picks between a spring and a plain cross-fade. Callers still pass reduced
 * variants for the *properties* they animate — this only handles timing.
 */
export function motionSafe(transition: Transition): Transition {
  return prefersReducedMotion() ? crossFade : transition;
}

type HapticKind = 'select' | 'commit' | 'error';

const HAPTIC_PATTERN: Record<HapticKind, number | number[]> = {
  select: 8,
  commit: [12, 40, 18],
  error: [24, 60, 24],
};

/**
 * Fire-and-forget haptic. Must be called on the same frame as the visual and
 * audible feedback — a delay between the senses breaks the illusion that one
 * physical event caused all three.
 */
export function haptic(kind: HapticKind = 'select') {
  if (prefersReducedMotion()) return;
  navigator.vibrate?.(HAPTIC_PATTERN[kind]);
}
