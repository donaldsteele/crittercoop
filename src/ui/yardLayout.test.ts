import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SPECIES, YARD_SLOTS } from '../data';
import type { Pet } from '../core/types';
import type { IndexedSprite } from '../render/sprites';

// Pins the yard's geometry against the usual full coop: four 72 px adults in their lanes, feet 164 to 188. Hilltop
// pieces read above the heads with their feet behind the ridge, ground pieces stay visible beside the pets, and with
// every spot filled each pet stays visible with its head clear.

const blank = (size: number, frames: number): IndexedSprite => ({ w: size, h: size, frames: Array.from({ length: frames }, () => new Uint8Array(size * size)) });
vi.mock('../render/sprites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../render/sprites')>()),
  loadSpriteSheet: async (url: string, w: number) => blank(w, url.endsWith('-adult.png') ? 9 : 6),
}));
vi.mock('../render/overlays', () => ({ preloadOverlays: async () => {}, drawOverlay: () => {} }));
vi.mock('../render/expeditionArt', () => ({ preloadExpeditionArt: async () => {} }));
vi.mock('../render/gameArt', () => ({ preloadGameArt: async () => {} }));

const { preloadSprites } = await import('../render/petRenderer');
const { PET_CANVASES, drawnSize, feetY, sceneLane } = await import('./layout');
const { DECOR_SLOTS, editOrder, slotBox, slotFeet } = await import('../render/decorArt');
const { ridgeTop } = await import('../render/scenery');

beforeAll(async () => { await preloadSprites(); });

const { w: W, h: H, ground: G, base: P } = PET_CANVASES.scene;
const PET = 72;
const HEAD = 24;

interface Box { x: number; y: number; w: number; h: number }

function adult(): Pet {
  const s = SPECIES.find((d) => d.key === 'fox')!;
  return {
    id: 'yard-adult', name: 'T', seed: 0, stage: 'adult',
    genes: { speciesId: s.id, formId: 1, patternId: 0, size: 'normal', traits: [1, 2], favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0 },
    stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
    bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
    origin: { coopId: 'test', coopName: 'Test', how: 'hatched' },
  };
}

/** The four pets' boxes: each fills its 72 px lane, feet at feetY('scene', i). */
const pets: (Box & { feet: number })[] = [0, 1, 2, 3].map((i) => {
  const lane = sceneLane(i, 4);
  const feet = feetY('scene', i);
  return { x: lane.x, y: feet - PET, w: PET, h: PET, feet };
});
const spots = DECOR_SLOTS.map((_, s) => ({ slot: s, box: slotBox(s, W, G, P), ...slotFeet(s, W, G, P) }));
const ground = spots.filter((s) => YARD_SLOTS[s.slot] === 'ground');
const hilltop = spots.filter((s) => YARD_SLOTS[s.slot] === 'back');

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The share of `box` not covered by any of `covers`, counted pixel by pixel. */
function clear(box: Box, covers: readonly Box[]): number {
  let open = 0;
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
    if (!covers.some((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)) open++;
  }
  return open / (box.w * box.h);
}

describe('the yard beside a full coop', () => {
  it('the usual 4-pet layout is four 72 px normal adults, feet 164 to 188', () => {
    expect(drawnSize(adult(), 'scene')).toBe(PET);
    expect(pets.map((p) => p.feet)).toEqual([164, 172, 180, 188]);
  });

  it('each hilltop piece tops out at least 24 px above every pet it overlaps', () => {
    for (const s of hilltop) {
      for (const p of pets.filter((q) => overlaps(q, s.box))) expect(p.y - s.box.y, `slot ${s.slot}`).toBeGreaterThanOrEqual(HEAD);
    }
  });

  it("each hilltop piece's feet are hidden by the ridge at its centre", () => {
    for (const s of hilltop) expect(s.feet, `slot ${s.slot}`).toBeGreaterThanOrEqual(ridgeTop(s.x, W, G, P));
  });

  it('each ground spot keeps at least 40% of its box clear of the pets drawn after it', () => {
    for (const s of ground) expect(clear(s.box, pets.filter((p) => p.feet > s.feet)), `slot ${s.slot}`).toBeGreaterThanOrEqual(0.4);
  });

  it('with all ten spots filled, each pet keeps 40% of its box and its top 24 px clear of the pieces drawn after it', () => {
    for (const p of pets) {
      const after = ground.filter((s) => s.feet >= p.feet).map((s) => s.box); // a piece is drawn first on a tie
      const nearer = ground.filter((s) => s.feet > p.feet).map((s) => s.box);
      expect(clear(p, nearer), `pet at ${p.feet}`).toBeGreaterThanOrEqual(0.4);
      expect(clear({ x: p.x, y: p.y, w: p.w, h: HEAD }, after), `head of pet at ${p.feet}`).toBe(1);
    }
  });

  it('every spot box is inside the canvas', () => {
    for (const s of spots) {
      expect(s.box.x, `slot ${s.slot}`).toBeGreaterThanOrEqual(0);
      expect(s.box.y, `slot ${s.slot}`).toBeGreaterThanOrEqual(0);
      expect(s.box.x + s.box.w, `slot ${s.slot}`).toBeLessThanOrEqual(W);
      expect(s.box.y + s.box.h, `slot ${s.slot}`).toBeLessThanOrEqual(H);
    }
  });

  it('edit mode checks the spots nearest first (greater feet first, hilltop last)', () => {
    const order = editOrder(W, G, P);
    expect([...order].sort((a, b) => a - b)).toEqual(YARD_SLOTS.map((_, i) => i));
    const feet = order.map((s) => slotFeet(s, W, G, P).feet);
    for (let i = 1; i < feet.length; i++) expect(feet[i]!).toBeLessThanOrEqual(feet[i - 1]!);
    expect(order.slice(-2).sort()).toEqual([0, 1]);
  });
});
