import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPECIES } from '../data';
import type { PatternDef } from '../data';
import type { Egg, PetEntry, Size, Stage } from '../core/types';
import type { IndexedSprite } from './sprites';

// Sheets are hand-built: frame f of every sheet is filled with role 1 (outline), except the adult
// mask frames, which hold one pattern pixel each at (n, n) for pattern n. The dragon has no adult sheet,
// the griffin no Baby sheet, and the Wyrmlotl's own egg fails to load. Every species has its art now, so the
// test injects a pending species (Sunjelly) to prove that pending art is never requested or drawn.
const sheet = (size: number, frames: number): IndexedSprite => ({
  w: size, h: size,
  frames: Array.from({ length: frames }, (_, f) => {
    const px = new Uint8Array(size * size);
    if (f < 6) px.fill(1);
    else px[(f - 5) * size + (f - 5)] = 7; // pattern1 → (1, 1), pattern2 → (2, 2), pattern3 → (3, 3)
    return px;
  }),
});

const loads: [string, number, number][] = []; // recorded by hand: beforeAll loads, and mock call history does not survive into the tests
const loaded = new Map<string, IndexedSprite>(); // url → the sheet the mock returned
const FAILING = ['/sprites/dragon-adult.png', '/sprites/griffin.png', '/sprites/wyrmlotl-egg.png'];
const loadSpriteSheet = vi.fn(async (url: string, w: number, h: number) => {
  loads.push([url, w, h]);
  if (FAILING.includes(url)) throw new Error(`Failed to load sprite sheet ${url}`);
  const s = url.endsWith('-adult.png') ? sheet(w, 9) : sheet(w, 6);
  loaded.set(url, s);
  return s;
});
vi.mock('./artPending', () => ({ ART_PENDING: new Set(['sunjelly']) }));
vi.mock('./sprites', async (importOriginal) => ({ ...(await importOriginal<typeof import('./sprites')>()), loadSpriteSheet }));

interface Painted { sprite: IndexedSprite; frame: number; pattern: PatternDef; width: number; height: number }
const paintFrame = vi.fn((sprite: IndexedSprite, frame: number, _form: unknown, pattern: PatternDef): Painted => (
  { sprite, frame, pattern, width: sprite.w, height: sprite.h }
));
vi.mock('./recolor', () => ({ paintFrame }));
const drawOverlay = vi.fn();
vi.mock('./overlays', () => ({ preloadOverlays: async () => {}, drawOverlay }));
vi.mock('./expeditionArt', () => ({ preloadExpeditionArt: async () => {} }));
vi.mock('./gameArt', () => ({ preloadGameArt: async () => {} }));

const { ADULT_ART, ADULT_OVERLAY_SCALE, ART_PENDING, EGG_ART, drawEgg, drawPet, drawPetStill, hasAdultArt, preloadSprites, spriteSize } = await import('./petRenderer');

const species = (key: string) => SPECIES.find((s) => s.key === key)!;

function entry(key: string, stage: Stage, size: Size = 'normal', patternId = 0, extra: { sleeping?: boolean; seed?: number } = {}): PetEntry {
  const s = species(key);
  return {
    pet: {
      id: `t-${key}-${stage}-${size}-${patternId}`, name: 'T', seed: extra.seed ?? 0, stage,
      genes: { speciesId: s.id, formId: 1, patternId, size, traits: [1, 2], favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0 },
      stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
      bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
      origin: { coopId: 'test', coopName: 'Test', how: 'hatched' },
    },
    life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: extra.sleeping ?? false },
  };
}

/** A context that records what was drawn. */
function fakeCtx() {
  const drawn: { img: Painted; x: number; y: number; w: number; h: number }[] = [];
  const ctx = {
    imageSmoothingEnabled: true,
    drawImage: (img: Painted, x: number, y: number, w: number, h: number) => { drawn.push({ img, x, y, w, h }); },
    save() {}, restore() {}, translate() {}, scale() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

beforeAll(async () => { await preloadSprites(); });
beforeEach(() => { paintFrame.mockClear(); drawOverlay.mockClear(); });

describe('adult art loading', () => {
  it('preloads /sprites/<key>-adult.png at 24×24 for every species in ADULT_ART, and no other', () => {
    expect(loads.filter(([url]) => url.endsWith('-adult.png'))).toEqual(ADULT_ART.filter((key) => !ART_PENDING.has(key)).map((key) => [`/sprites/${key}-adult.png`, 24, 24]));
  });

  it('a failed adult load leaves the species without adult art, and the preload still resolves', () => {
    expect(hasAdultArt('fox')).toBe(true);
    expect(hasAdultArt('dragon')).toBe(false);
  });

  it('requests no sheet for a species whose art is pending', () => {
    expect([...ART_PENDING]).toEqual(['sunjelly']); // injected above
    expect(ADULT_ART).toContain('sunjelly'); // so the adult filter is exercised too
    for (const key of ART_PENDING) {
      expect(loads.filter(([url]) => [`/sprites/${key}.png`, `/sprites/${key}-adult.png`, `/sprites/${key}-egg.png`].includes(url)), key).toEqual([]);
    }
    expect(loads.some(([url]) => url === '/sprites/fox.png')).toBe(true);
  });

  it('a pending species draws nothing', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry('sunjelly', 'baby'), 0, 0, 2);
    expect(drawn).toHaveLength(0);
  });

  it('a failed Baby sheet load is skipped: that species draws nothing, the others still draw, and the preload resolves', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry('griffin', 'baby'), 0, 0, 2);
    expect(drawn).toHaveLength(0);
    drawPetStill(ctx, entry('fox', 'baby'), 0, 0, 2);
    expect(drawn).toHaveLength(1);
  });
});

describe('eggs', () => {
  const egg = (key: string): Egg => ({
    id: `e-${key}`, speciesId: species(key).id, parents: [], hatchSeed: 0, incubating: false, arrivedAt: 0,
    origin: { coopId: 'test', coopName: 'Test', how: 'hatched' },
  });
  const drawnSheet = (key: string) => {
    const { ctx, drawn } = fakeCtx();
    drawEgg(ctx, egg(key), 0, 0, 2, 0);
    expect(drawn, key).toHaveLength(1);
    return drawn[0]!.img.sprite;
  };

  it('preloads /sprites/<key>-egg.png at 16×16 for every hybrid with art (EGG_ART), and no other', () => {
    // Every hybrid but the injected pending Sunjelly (art.test pins the real list to all eight).
    expect(EGG_ART).toEqual(['emberfox', 'wyrmlotl', 'thistlehog', 'hootalope', 'puddleguin', 'rustgriff', 'bogalotl']);
    expect(loads.filter(([url]) => url.endsWith('-egg.png'))).toEqual(EGG_ART.map((key) => [`/sprites/${key}-egg.png`, 16, 16]));
  });

  it('a hybrid egg draws from its own sheet, any other egg from the shared egg', () => {
    expect(drawnSheet('emberfox')).toBe(loaded.get('/sprites/emberfox-egg.png'));
    expect(drawnSheet('fox')).toBe(loaded.get('/sprites/egg.png'));
    expect(drawnSheet('bogalotl')).toBe(loaded.get('/sprites/bogalotl-egg.png'));
    expect(drawnSheet('sunjelly')).toBe(loaded.get('/sprites/egg.png')); // pending art (injected): shared egg
  });

  it('a hybrid whose own egg fails to load draws the shared egg', () => {
    expect(drawnSheet('wyrmlotl')).toBe(loaded.get('/sprites/egg.png'));
  });
});

describe('spriteSize', () => {
  it('a baby normal at base 2 → 32; an adult normal at base 2 → 48', () => {
    expect(spriteSize(entry('fox', 'baby').pet, 2)).toBe(32);
    expect(spriteSize(entry('fox', 'adult').pet, 2)).toBe(48);
  });

  it('an adult chonky at base 3 → 96; an adult small at base 0 → 24', () => {
    expect(spriteSize(entry('fox', 'adult', 'chonky').pet, 3)).toBe(96);
    expect(spriteSize(entry('fox', 'adult', 'small').pet, 0)).toBe(24);
  });

  it('falls back to the baby size when the adult sheet is missing', () => {
    expect(spriteSize(entry('dragon', 'adult').pet, 2)).toBe(32);
  });
});

describe('drawing adults', () => {
  it('an adult draws its 24 px adult frame, and its pattern comes from the mask frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry('fox', 'adult', 'normal', 2), 0, 0, 2);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.img.sprite.w).toBe(24);
    expect(drawn[0]!.img.frame).toBe(0); // idle0
    expect([drawn[0]!.w, drawn[0]!.h]).toEqual([48, 48]);
    const p = paintFrame.mock.calls[0]![3];
    expect(p.id).toBe(2);
    expect(p.pixels).toEqual([[2, 2]]); // pattern2's mask, not the baby's 16 px pattern pixels
  });

  it('patternId 0 paints no pattern pixels', () => {
    const { ctx } = fakeCtx();
    drawPetStill(ctx, entry('owl', 'adult', 'normal', 0), 0, 0, 2);
    expect(paintFrame.mock.calls[0]![3].pixels).toEqual([]);
  });

  it('a baby keeps the baby frame and the species pattern pixels', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry('owl', 'baby', 'normal', 1), 0, 0, 2);
    expect(drawn[0]!.img.sprite.w).toBe(16);
    expect(paintFrame.mock.calls[0]![3]).toBe(species('owl').patterns[1]);
  });

  it('an adult without an adult sheet falls back to the baby frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry('dragon', 'adult', 'normal', 1), 0, 0, 2);
    expect(drawn[0]!.img.sprite.w).toBe(16);
    expect([drawn[0]!.w, drawn[0]!.h]).toEqual([32, 32]);
    expect(paintFrame.mock.calls[0]![3]).toBe(species('dragon').patterns[1]);
  });

  it('the paint cache keys on the stage: baby and adult of the same genes paint separately, once each', () => {
    const { ctx } = fakeCtx();
    const baby = entry('axolotl', 'baby', 'normal', 3);
    const adult = entry('axolotl', 'adult', 'normal', 3);
    drawPetStill(ctx, baby, 0, 0, 2);
    drawPetStill(ctx, adult, 0, 0, 2);
    drawPetStill(ctx, baby, 0, 0, 2);
    drawPetStill(ctx, adult, 0, 0, 2);
    expect(paintFrame).toHaveBeenCalledTimes(2);
    expect(paintFrame.mock.calls.map((c) => c[0].w)).toEqual([16, 24]);
  });

  it('drawPet uses the adult sheet for the pose frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPet(ctx, entry('owl', 'adult', 'normal', 0, { sleeping: true }), 0, 0, 2, 0, true);
    expect(drawn[0]!.img.sprite.w).toBe(24);
    expect(drawn[0]!.img.frame).toBe(3); // sleep
  });

  it('with bounds, drawPet keeps a swaying sprite inside them and its overlay inside its own limits', () => {
    const { ctx, drawn } = fakeCtx();
    // A sleeping adult at x 0, scale 2: the zzz would start at 0 + 14·2 = 28 and run 16 px wide.
    const bounds = { left: 0, right: 48, overlayLeft: 0, overlayRight: 40 };
    drawPet(ctx, entry('owl', 'adult', 'normal', 0, { sleeping: true }), 0, 100, 2, 0, true, bounds);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 40 - 16, 100 - 12, 2);
    // A swaying pet (habit 5, sway) drawn flush against both bounds never crosses them.
    const sway = entry('owl', 'adult', 'normal');
    sway.pet.genes.habit = 5;
    for (let t = 0; t < 3000; t += 100) {
      drawPet(ctx, sway, 0, 0, 2, t, false, { left: 0, right: 48, overlayLeft: 0, overlayRight: 48 });
      const d = drawn[drawn.length - 1]!;
      expect(d.x, `t ${t}`).toBeGreaterThanOrEqual(0);
      expect(d.x + d.w, `t ${t}`).toBeLessThanOrEqual(48);
    }
    // Without bounds, the same sway does leave the box: the clamp is what keeps it in.
    const xs = Array.from({ length: 30 }, (_, i) => { drawPet(ctx, sway, 0, 0, 2, i * 100, false); return drawn[drawn.length - 1]!.x; });
    expect(Math.min(...xs)).toBeLessThan(0);
  });

  it(`adult overlay offsets are the baby offsets × ${ADULT_OVERLAY_SCALE}, rounded, in art pixels`, () => {
    const { ctx } = fakeCtx();
    // A sleeping pet shows the zzz at OVERLAY_HOME (9, -4): an adult moves it to (14, -6).
    drawPet(ctx, entry('owl', 'adult', 'normal', 0, { sleeping: true }), 10, 100, 2, 0, true);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 14 * 2, 100 - 6 * 2, 2);
    drawPet(ctx, entry('owl', 'baby', 'normal', 0, { sleeping: true }), 10, 100, 2, 0, true);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 9 * 2, 100 - 4 * 2, 2);
    drawPet(ctx, entry('dragon', 'adult', 'normal', 0, { sleeping: true }), 10, 100, 2, 0, true);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 9 * 2, 100 - 4 * 2, 2); // baby art, baby offsets
  });
});
