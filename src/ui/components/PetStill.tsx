import type { Pet } from '../../core/types';
import { drawPetStill, spriteSize } from '../../render/petRenderer';
import { PET_CANVASES, feetY, petBase } from '../layout';
import { PixelCanvas } from './PixelCanvas';
import { displayEntry } from './SparFight';

const { w: W, h: H } = PET_CANVASES.preview;

/** A pet's still sprite. With no label it is decorative (its name is written beside it). `size` picks the CSS size. */
export function PetStill({ pet, label = '', size = 'small' }: { pet: Pet; label?: string; size?: 'tiny' | 'small' | 'large' }) {
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const base = petBase(pet, 'preview');
    const s = spriteSize(pet, base);
    drawPetStill(ctx, displayEntry(pet), Math.round((W - s) / 2), feetY('preview') - s, base);
  };
  const cls = size === 'large' ? 'preview-sprite' : size === 'tiny' ? 'tiny-sprite' : 'live-sprite';
  const canvas = <PixelCanvas soft width={W} height={H} label={label} class={cls} draw={draw} />;
  return label ? canvas : <span aria-hidden="true" class="still-wrap">{canvas}</span>;
}
