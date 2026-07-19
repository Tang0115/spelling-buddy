import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { ReactNode, PointerEvent as ReactPointerEvent } from 'react';
import { haptic, motionSafe, spring } from '../lib/motion';

/** How far the pointer may stray before the press is treated as a drag-away. */
const SLOP = 12;

type Props = {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  className?: string;
  /** How far the surface sinks under the finger. Big surfaces move less. */
  pressScale?: number;
  /** Suppress the tap haptic where the action already produces its own. */
  silent?: boolean;
  type?: 'button' | 'submit';
  'aria-label'?: string;
};

/**
 * A button that answers on pointer-*down* rather than on click, and keeps
 * answering continuously: the scale is a spring, so a press that is released
 * mid-travel reverses from wherever the surface currently is instead of
 * snapping. Commit still happens on release, and dragging beyond `SLOP`
 * cancels — with the press re-arming if the finger comes back.
 */
export function Pressable({
  children,
  onPress,
  disabled,
  className = '',
  pressScale = 0.97,
  silent = false,
  type = 'button',
  ...rest
}: Props) {
  const [pressed, setPressed] = useState(false);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const inBounds = useRef(true);

  const handleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY };
    inBounds.current = true;
    setPressed(true);
    if (!silent) haptic('select');
  };

  const handleMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!origin.current) return;
    const dx = e.clientX - origin.current.x;
    const dy = e.clientY - origin.current.y;
    const within = Math.hypot(dx, dy) <= SLOP;
    if (within !== inBounds.current) {
      inBounds.current = within;
      setPressed(within);
    }
  };

  const handleUp = () => {
    if (!origin.current) return;
    const commit = inBounds.current;
    origin.current = null;
    setPressed(false);
    if (commit) onPress?.();
  };

  const handleCancel = () => {
    origin.current = null;
    setPressed(false);
  };

  // Keyboard activation still arrives as a click with no pointer behind it
  // (detail 0); pointer-driven clicks are already handled on release.
  const handleClick = (e: { detail: number }) => {
    if (e.detail === 0 && !disabled) onPress?.();
  };

  return (
    <motion.button
      {...rest}
      type={type}
      disabled={disabled}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleCancel}
      onClick={handleClick}
      onContextMenu={(e) => e.preventDefault()}
      animate={{ scale: pressed && !disabled ? pressScale : 1 }}
      transition={motionSafe(spring.quick)}
      className={`select-none touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-400 focus-visible:ring-offset-2 focus-visible:ring-offset-cream ${className}`}
    >
      {children}
    </motion.button>
  );
}
