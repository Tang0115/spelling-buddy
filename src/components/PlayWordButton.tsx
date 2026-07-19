import { Pressable } from './Pressable';

type Props = { onClick: () => void; disabled?: boolean };

export function PlayWordButton({ onClick, disabled }: Props) {
  return (
    <Pressable
      onPress={onClick}
      disabled={disabled}
      pressScale={0.98}
      className="w-full py-5 px-6 rounded-2xl bg-coral-400 text-white text-lg font-semibold tracking-title shadow-raised disabled:opacity-50 disabled:pointer-events-none"
    >
      Play word
    </Pressable>
  );
}
