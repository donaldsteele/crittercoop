// Beta announcement card, drawn with the game's own renderers. Open /marketing/beta/promo.html?size=wide|square on the dev server.
import type { Egg, Size, Stage } from '../../src/core/types';
import { SPECIES } from '../../src/data';
import { cardSize, promoPet, setupCanvas, whenReady } from '../shared';
import { drawEgg, drawPet, spriteSize } from '../../src/render/petRenderer';
import { drawGameSprite } from '../../src/render/gameArt';
import { drawExpeditionIcon } from '../../src/render/expeditionArt';
import { drawSparIcon } from '../../src/render/sparArt';
import { drawBackdrop } from '../../src/ui/components/Scene';

const size = cardSize();


type Cast = [key: string, stage: Stage, form: number, pattern: number, size: Size, x: number, dy: number];
const SCALE = 4; // CSS px per canvas px
const BASE = 2; // canvas px per art pixel
const LAYOUT = {
  wide: {
    w: 300, h: 158, ground: 104, feet: 124, egg: [4, 'owl'] as const,
    cast: [
      ['fox', 'baby', 1, 1, 'normal', 26, 0], ['dragon', 'adult', 1, 1, 'normal', 62, 2], ['mossling', 'baby', 1, 0, 'normal', 114, -2],
      ['owl', 'adult', 1, 1, 'normal', 150, 2], ['axolotl', 'baby', 1, 1, 'normal', 202, 0], ['phoenix', 'adult', 1, 0, 'normal', 240, 2],
    ] as Cast[],
  },
  square: {
    w: 270, h: 270, ground: 152, feet: 186, egg: [8, 'dragon'] as const,
    cast: [
      ['fox', 'baby', 1, 1, 'normal', 38, 0], ['dragon', 'adult', 1, 1, 'normal', 70, 2], ['owl', 'adult', 1, 1, 'normal', 120, 0],
      ['mossling', 'baby', 1, 0, 'normal', 172, 2], ['phoenix', 'adult', 1, 0, 'normal', 210, 0],
    ] as Cast[],
  },
}[size];


function scene(): void {
  const { w, h, ground, feet } = LAYOUT;
  const ctx = setupCanvas(document.getElementById('scene') as HTMLCanvasElement, w, h, SCALE);
  drawBackdrop(ctx, w, h, ground, BASE, 0, true);
  const sp = SPECIES.find((s) => s.key === LAYOUT.egg[1])!;
  const egg: Egg = { id: 'promo-egg', speciesId: sp.id, parents: [], hatchSeed: 0, origin: { coopId: 'promo', coopName: 'Promo', how: 'hatched' }, incubating: false, arrivedAt: 0 };
  drawEgg(ctx, egg, LAYOUT.egg[0], feet - 16 * BASE + 2, BASE, 0);
  const sorted = [...LAYOUT.cast].sort((a, b) => a[6] - b[6]);
  for (const [key, stage, form, pattern, sz, x, dy] of sorted) {
    const e = promoPet(key, stage, form, pattern, sz, x + 7);
    const s = spriteSize(e.pet, BASE);
    drawPet(ctx, e, x, feet + dy - s, BASE, 0, true);
  }
}

function icons(): void {
  for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas[data-icon]')) {
    const ctx = setupCanvas(c, 22, 22, 1);
    c.style.width = ''; c.style.height = '';
    const k = c.dataset.icon;
    if (k === 'ads') drawGameSprite(ctx, 'heart', 3, 3, 1);
    else if (k === 'private') drawSparIcon(ctx, 'shield', 3, 3, 2);
    else if (k === 'offline') drawExpeditionIcon(ctx, 'signpost', 3, 3, 1);
    else drawSparIcon(ctx, 'ribbon', 3, 3, 2);
  }
}

await whenReady(() => { scene(); icons(); });
