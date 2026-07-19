import { Pressable } from './Pressable';

type Props = {
  onDefinition: () => void;
  onSentence: () => void;
  onSpellItOut: () => void;
  /** Disables everything (e.g. while listening or showing a result). */
  disabled?: boolean;
  /** Disables only Definition — no dictionary definition for this word. */
  defDisabled?: boolean;
  /** Disables only Sentence — no example sentence for this word. */
  sentenceDisabled?: boolean;
};

const helper =
  'flex-1 py-3 px-4 rounded-xl border border-coral-200/70 text-coral-800 bg-white/70 font-medium text-sm tracking-caption shadow-chip disabled:opacity-40';

export function HelperButtons({
  onDefinition,
  onSentence,
  onSpellItOut,
  disabled,
  defDisabled,
  sentenceDisabled,
}: Props) {
  return (
    <div className="mt-4 space-y-2">
      <div className="flex gap-3">
        <Pressable onPress={onDefinition} disabled={disabled || defDisabled} className={helper}>
          Definition
        </Pressable>
        <Pressable onPress={onSentence} disabled={disabled || sentenceDisabled} className={helper}>
          Sentence
        </Pressable>
      </div>
      <Pressable
        onPress={onSpellItOut}
        disabled={disabled}
        className="w-full py-2.5 px-4 rounded-xl border border-amber-200/70 text-amber-900 bg-amber-50/70 font-medium text-sm tracking-caption shadow-chip disabled:opacity-40"
      >
        🔤 Spell it out
      </Pressable>
    </div>
  );
}
