import { isGrownUp } from '../../core/growth';
import type { ShareKind } from '../../core/sharecode';
import type { Pet, PetEntry } from '../../core/types';
import { TRAITS, getSpecies } from '../../data';
import { drawPet, spriteSize } from '../../render/petRenderer';
import { PET_CANVASES, feetY, petBase } from '../layout';
import { now } from '../state';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

const { w: W, h: H } = PET_CANVASES.preview;

const KIND_LABELS = { copy: 'Copy', egg: 'Egg', spar: 'Spar' } as const;

/** A pet arriving by link: animated sprite, name, species, traits, where it's from and whether it's a copy, an egg or a spar opponent. */
export function PetPreviewCard({ pet, kind, fromCoop }: { pet: Pet; kind: ShareKind | 'spar'; fromCoop: string }) {
  const species = getSpecies(pet.genes.speciesId)?.name ?? 'Critter';
  const t = now();
  const entry: PetEntry = {
    pet,
    life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: t, lastCareAt: t, sleeping: false },
  };
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const base = petBase(pet, 'preview');
    const size = spriteSize(pet, base);
    drawPet(ctx, entry, Math.round((W - size) / 2), feetY('preview') - size, base, now(), prefersReducedMotion());
  };
  return (
    <section class="panel notch preview-card" aria-label={`${pet.name} from ${fromCoop}`}>
      <span class="kind-label notch">{KIND_LABELS[kind]}</span>
      <PixelCanvas
        width={W}
        height={H}
        label={`${pet.name} the ${species.toLowerCase()}`}
        class="preview-sprite"
        draw={draw}
      />
      <h2 class="preview-name">{pet.name}</h2>
      <p class="sub">{isGrownUp(pet) ? `${species} · Adult` : species}</p>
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
