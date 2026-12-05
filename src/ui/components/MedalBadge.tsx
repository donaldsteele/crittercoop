import type { Medal } from '../../core/medals';
import { medalName } from '../playText';

/** A small silver or gold badge; nothing for no medal. */
export function MedalBadge({ medal }: { medal: Medal }) {
  if (medal === 'none') return null;
  return <span class={`medal medal-${medal}`} role="img" aria-label={medalName(medal)}>
      <span aria-hidden="true">{medal === 'gold' ? 'G' : 'S'}</span>
    </span>;
}
