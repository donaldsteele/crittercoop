// Account art (profile picture, banner or header, itch.io cover), drawn with the game's own renderers.
// Open /marketing/accounts/art.html?art=avatar|banner|cover on the dev server; capture.ts exports the PNGs.
import type { Egg, Size, Stage } from '../../src/core/types';
import { SPECIES } from '../../src/data';
import { drawEgg, drawPet, spriteSize } from '../../src/render/petRenderer';
import { drawBackdrop } from '../../src/ui/components/Scene';
import { promoPet, setupCanvas, whenReady } from '../shared';

type Art = 'avatar' | 'banner' | 'cover';
const param = new URLSearchParams(location.search).get('art');
const art: Art = param === 'banner' || param === 'cover' ? param : 'avatar';
document.documentElement.className = art;

type Cast = [key: string, stage: Stage, form: number, pattern: number, size: Size, x: number, dy: number];
const SCALE = 4; // CSS px per canvas px

/** Canvas size (layout px), ground and feet lines, art scale, and the pets. Banner keeps its bottom-left clear for the avatar overlay. */
const LAYOUT: Record<Art, { w: number; h: number; ground: number; feet: number; base: number; cast: Cast[]; egg?: [x: number, species: string] }> = {
  avatar: { w: 100, h: 100, ground: 58, feet: 86, base: 4, cast: [['fox', 'baby', 1, 1, 'normal', 18, 0]] },
  banner: {
    w: 375, h: 125, ground: 80, feet: 112, base: 2, egg: [128, 'owl'],
    cast: [
      ['mossling', 'baby', 1, 0, 'normal', 148, -2], ['fox', 'baby', 1, 1, 'normal', 176, 0], ['dragon', 'adult', 1, 1, 'normal', 204, 2],
      ['owl', 'adult', 1, 1, 'normal', 252, 2], ['axolotl', 'baby', 1, 1, 'normal', 296, 0], ['phoenix', 'adult', 1, 0, 'normal', 322, 2],
    ],
  },
  cover: {
    w: 158, h: 125, ground: 72, feet: 112, base: 2, egg: [6, 'dragon'],
    cast: [['fox', 'baby', 1, 1, 'normal', 22, 0], ['owl', 'adult', 1, 1, 'normal', 50, 2], ['axolotl', 'baby', 1, 1, 'normal', 96, 0], ['mossling', 'baby', 1, 0, 'normal', 124, -2]],
  },
};

function draw(): void {
  const { w, h, ground, feet, base, cast, egg } = LAYOUT[art];
  const ctx = setupCanvas(document.getElementById('scene') as HTMLCanvasElement, w, h, SCALE);
  drawBackdrop(ctx, w, h, ground, art === 'avatar' ? 2 : base, 0, true);
  if (egg) {
    const sp = SPECIES.find((s) => s.key === egg[1])!;
    const e: Egg = { id: 'promo-egg', speciesId: sp.id, parents: [], hatchSeed: 0, origin: { coopId: 'promo', coopName: 'Promo', how: 'hatched' }, incubating: false, arrivedAt: 0 };
    drawEgg(ctx, e, egg[0], feet - 16 * base + 2, base, 0);
  }
  for (const [key, stage, form, pattern, sz, x, dy] of [...cast].sort((a, b) => a[6] - b[6])) {
    const e = promoPet(key, stage, form, pattern, sz, x + 7);
    drawPet(ctx, e, x, feet + dy - spriteSize(e.pet, base), base, 0, true);
  }
}

await whenReady(draw);
