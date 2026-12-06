// Shared helpers for the marketing cards: each release's promo.ts draws its card with the game's own renderers.
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import { SPECIES } from '../src/data';
import type { PetEntry, Size, Stage } from '../src/core/types';
import { preloadSprites } from '../src/render/petRenderer';
import { preloadSparArt } from '../src/render/sparArt';

export type CardSize = 'wide' | 'square';

/** The card size from `?size=wide|square` (default wide), also set as the <html> class for the CSS. */
export function cardSize(): CardSize {
  const size: CardSize = new URLSearchParams(location.search).get('size') === 'square' ? 'square' : 'wide';
  document.documentElement.className = size;
  return size;
}

/** A display-only pet of `key`, full needs; `sleeping` draws it asleep with the zzz overlay. */
export function promoPet(key: string, stage: Stage, formId: number, patternId: number, size: Size, seed: number, sleeping = false): PetEntry {
  const species = SPECIES.find((s) => s.key === key)!;
  return {
    pet: {
      id: `promo-${key}-${seed}`, name: 'Promo', seed, stage,
      genes: { speciesId: species.id, formId, patternId, size, traits: [1, 2], favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0 },
      stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
      bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
      origin: { coopId: 'promo', coopName: 'Promo', how: 'hatched' },
    },
    life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping },
  };
}

/** A 2x-backed canvas of `w`×`h` layout px shown at `css` CSS px per layout px, smoothing off. */
export function setupCanvas(c: HTMLCanvasElement, w: number, h: number, css: number): CanvasRenderingContext2D {
  c.width = w * 2; c.height = h * 2;
  c.style.width = `${w * css}px`; c.style.height = `${h * css}px`;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.scale(2, 2);
  return ctx;
}

/** Load the sprites and the font, then mark the page ready (body[data-ready]) after `draw`. */
export async function whenReady(draw: () => void | Promise<void>): Promise<void> {
  await Promise.all([preloadSprites(), preloadSparArt(), document.fonts.load("700 40px 'Pixelify Sans'"), document.fonts.load("400 40px 'Pixelify Sans'")]);
  await draw();
  document.body.dataset.ready = '1';
}
