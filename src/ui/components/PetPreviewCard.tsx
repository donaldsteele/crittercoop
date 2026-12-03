import type { ShareKind } from '../../core/sharecode';
import type { Pet, PetEntry } from '../../core/types';
import { TRAITS, getSpecies } from '../../data';
import { drawPet } from '../../render/petRenderer';
import { now } from '../state';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

const SCALE = 4;
const SPRITE = 16;

const KIND_LABELS = { copy: 'Copy', egg: 'Egg', spar: 'Spar' } as const;

/** A pet arriving by link: animated sprite, name, species, traits, where it's from and whether it's a copy, an egg or a spar opponent. */
export function PetPreviewCard({ pet, kind, fromCoop }: { pet: Pet; kind: ShareKind | 'spar'; fromCoop: string }) {
  const species = getSpecies(pet.genes.speciesId)?.name ?? 'Critter';
  const t = now();
  const entry: PetEntry = {
    pet,
    life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: t, lastCareAt: t, sleeping: false },
  };
  return (
    <section class="panel notch preview-card" aria-label={`${pet.name} from ${fromCoop}`}>
      <span class="kind-label notch">{KIND_LABELS[kind]}</span>
      <PixelCanvas
        width={SPRITE * SCALE}
        height={SPRITE * SCALE}
        label={`${pet.name} the ${species.toLowerCase()}`}
        draw={(ctx) => drawPet(ctx, entry, 0, 0, SCALE - 1, now(), prefersReducedMotion())}
      />
      <h2 class="preview-name">{pet.name}</h2>
      <p class="sub">{species}</p>
      <div class="chips">
        {pet.genes.traits.map((id, i) => (
          <span key={i} class="chip">
            {TRAITS.find((d) => d.id === id)?.name ?? '?'}
          </span>
        ))}
      </div>
      <p class="from">From {fromCoop}</p>
    </section>
  );
}
