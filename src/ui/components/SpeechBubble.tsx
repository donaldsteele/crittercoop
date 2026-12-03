import type { SpeechContext } from '../../core/speech';

/** What the pet just said, in its own voice. */
export function SpeechBubble({ name, text, context }: { name: string; text: string; context: SpeechContext }) {
  return (
    <p class="speech notch" data-testid="speech" data-context={context} aria-live="polite">
      {name}: “{text}”
    </p>
  );
}
