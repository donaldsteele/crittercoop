import { sfx } from '../../audio/sfx';
import { isTiredHint } from '../kitchenText';

/** A link to the Kitchen, shown beside a refusal that points a tired pet there. Nothing for any other text. */
export function KitchenLink({ text }: { text: string | null | undefined }) {
  if (!isTiredHint(text)) return null;
  return (
    <a href="#/kitchen" class="pixel-btn notch plain" onClick={() => sfx.play('tap')}>
      Open the Kitchen
    </a>
  );
}
