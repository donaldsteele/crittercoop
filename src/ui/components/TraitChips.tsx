import { TRAITS } from '../../data';
import { isDriftTrait } from '../growthText';

/**
 * A pet's two personality traits as chips. A trait that care gave the pet (aloof or clingy) gets a dashed outline,
 * and says so to screen readers.
 */
export function TraitChips({ traits }: { traits: readonly number[] }) {
  return (
    <div class="chips">
      {traits.map((id, i) => {
        const name = TRAITS.find((d) => d.id === id)?.name ?? '?';
        return isDriftTrait(id) ? (
          <span key={i} class="chip drift">
            {name}
            <span class="visually-hidden">, shaped by care</span>
          </span>
        ) : (
          <span key={i} class="chip">
            {name}
          </span>
        );
      })}
    </div>
  );
}
