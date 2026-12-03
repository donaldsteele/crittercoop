import type { Pet } from '../../core/types';
import { FEARS, FOODS, GAMES, HABITS, QUIRKS, TRAITS, getSpecies } from '../../data';
import { isDriftTrait } from '../growthText';
import { Segments } from './NeedsBars';

const STATS: readonly { key: keyof Pet['stats']; label: string; color: string }[] = [
  { key: 'brawn', label: 'Brawn', color: 'orange' },
  { key: 'speed', label: 'Speed', color: 'teal' },
  { key: 'wits', label: 'Wits', color: 'lavender' },
  { key: 'charm', label: 'Charm', color: 'rose' },
];

const nameIn = (table: readonly { id: number; name: string }[], id: number): string =>
  table.find((d) => d.id === id)?.name ?? '?';

/** Looks, personality, likes and stats, laid out like the pet-variety card. `ribbons` (spar wins against friends and rivals) shows when given. */
export function TraitCard({ pet, homeCoopId, ribbons }: { pet: Pet; homeCoopId: string; ribbons?: number }) {
  const { genes } = pet;
  const species = getSpecies(genes.speciesId);
  const form = species?.forms.find((f) => f.id === genes.formId);
  const pattern = species?.patterns.find((p) => p.id === genes.patternId);
  const looks = [form && species ? `${form.name} ${species.name.toLowerCase()}` : undefined, pattern && pattern.id !== 0 ? `pattern: ${pattern.name.toLowerCase()}` : undefined]
    .filter(Boolean)
    .join(' · ');
  const rows: [string, string][] = [
    ['Loves', nameIn(FOODS, genes.favFood)],
    ['Hates', nameIn(FOODS, genes.hatedFood)],
    ['Fear', nameIn(FEARS, genes.fear)],
    ['Habit', nameIn(HABITS, genes.habit)],
    ['Quirk', nameIn(QUIRKS, genes.quirk)],
    ['Fave game', nameIn(GAMES, genes.favGame)],
  ];
  return (
    <section class="trait-card panel notch" aria-label={`About ${pet.name}`}>
      <p class="looks">
        {looks}
        {form?.rare && <span class="rare">Rare</span>}
      </p>
      <div class="chips">
        {genes.traits.map((id, i) => {
          const name = nameIn(TRAITS, id);
          // A trait that care gave the pet (aloof or clingy) gets a dashed outline, and says so to screen readers.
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
      <dl class="rows">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div class="stats">
        {STATS.map((s) => (
          <div key={s.key} class="stat">
            <span>{s.label}</span>
            <Segments label={s.label} value={pet.stats[s.key]} count={5} color={s.color} />
          </div>
        ))}
      </div>
      {ribbons !== undefined && <p class="from">Ribbons: {ribbons}</p>}
      {pet.origin.coopId !== homeCoopId && <p class="from">From {pet.origin.coopName}</p>}
    </section>
  );
}
