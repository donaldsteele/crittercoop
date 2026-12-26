import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, SPECIES } from '../data';
import type { PatternDef } from '../data';
import type { Egg, PetEntry, Size, Stage } from '../core/types';
import type { IndexedSprite } from './sprites';
import { recordingCtx } from '../test/recordingCtx';

// Sheets are hand-built: frame f of every sheet is filled with role 1 (outline), except the mask frames
// of the baby and adult sheets, which hold one pattern pixel each at (n, n) for pattern n. The Puddleguin has no adult
// sheet, the Rustgriff no Baby sheet and no egg of its own (its egg sheet fails to load). Every species has its art now, so the
// test injects a pending species (Sunjelly) to prove that pending art is never requested or drawn. A species with soft
// art (SOFT_SPECIES) draws a soft picture, not its sheets, so the tests that pin sheet calls use SHEET: the first
// species, in order, still drawn from sheets that all load, found at run time. SHEET_2, a second species for the
// silhouette cache, need only have a Baby sheet that loads (a silhouette is drawn from the Baby sheet alone).
//
// Every species has soft art now, but the sheet path stays until it is retired (soft art, Task 9), and these tests pin
// it. So the test injects four species without soft art (SHEET_PATH): SOFT_SPECIES, as the renderer and these tests
// see it, leaves them out. They are the last four to get soft art, and real species: each has a Baby and an adult
// sheet in the game (ADULT_ART), which a made-up key could not have, as ADULT_ART is the renderer's own fixed list.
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
const FAILING = ['/sprites/puddleguin-adult.png', '/sprites/rustgriff.png', '/sprites/rustgriff-egg.png'];
const loadSpriteSheet = vi.fn(async (url: string, w: number, h: number) => {
  loads.push([url, w, h]);
  if (FAILING.includes(url)) throw new Error(`Failed to load sprite sheet ${url}`);
  const s = url.endsWith('egg.png') ? sheet(w, 3) : sheet(w, 9); // pet sheets (baby and adult) carry 3 masks
  loaded.set(url, s);
  return s;
});
vi.mock('./artPending', () => ({ ART_PENDING: new Set(['sunjelly']) }));
vi.mock('./soft/pets', async (importOriginal) => {
  const SHEET_PATH = ['puddleguin', 'rustgriff', 'sunjelly', 'bogalotl']; // drawn from their sheets here (see above)
  const { SOFT_SPECIES } = await importOriginal<typeof import('./soft/pets')>();
  return { SOFT_SPECIES: Object.fromEntries(Object.entries(SOFT_SPECIES).filter(([key]) => !SHEET_PATH.includes(key))) };
});
vi.mock('./sprites', async (importOriginal) => ({ ...(await importOriginal<typeof import('./sprites')>()), loadSpriteSheet }));

interface Painted { sprite: IndexedSprite; frame: number; form: unknown; pattern: PatternDef; width: number; height: number }
const paintFrame = vi.fn((sprite: IndexedSprite, frame: number, form: unknown, pattern: PatternDef): Painted => (
  { sprite, frame, form, pattern, width: sprite.w, height: sprite.h }
));
const paintSilhouette = vi.fn((sprite: IndexedSprite, frame: number, color: string) => (
  { sprite, frame, color, width: sprite.w, height: sprite.h }
));
vi.mock('./recolor', async (importOriginal) => ({ ...(await importOriginal<typeof import('./recolor')>()), paintFrame, paintSilhouette }));
const drawOverlay = vi.fn();
vi.mock('./overlays', () => ({ preloadOverlays: async () => {}, drawOverlay }));
vi.mock('./expeditionArt', () => ({ preloadExpeditionArt: async () => {} }));
vi.mock('./gameArt', () => ({ preloadGameArt: async () => {} }));
// Hats keep their real placement maths; drawHat is spied on (it draws nothing, as no hat sheet is loaded).
const drawHat = vi.fn();
let hatPreloads = 0; // counted by hand, like loads
const preloadHats = async () => { hatPreloads++; };
vi.mock('./hats', async (importOriginal) => ({ ...(await importOriginal<typeof import('./hats')>()), drawHat, preloadHats }));
// Eggs are soft too (soft art, Task 7), for a species with soft art: the soft eggs are real, and watched.
vi.mock('./soft/softEgg', async (importOriginal) => {
  const egg = await importOriginal<typeof import('./soft/softEgg')>();
  return { ...egg, drawSoftEgg: vi.fn(egg.drawSoftEgg), softEggSilhouette: vi.fn(egg.softEggSilhouette) };
});
// The soft draw path is real, and watched: what each soft pet was asked to draw.
vi.mock('./soft/softPetDraw', async (importOriginal) => {
  const draw = await importOriginal<typeof import('./soft/softPetDraw')>();
  return { ...draw, drawSoftPet: vi.fn(draw.drawSoftPet), softPetSilhouette: vi.fn(draw.softPetSilhouette) };
});

const { ADULT_ART, ADULT_OVERLAY_SCALE, ART_PENDING, EGG_ART, SILHOUETTE_COLOR, drawEgg, drawPet, drawPetStill, drawSilhouette, drawSpeciesEgg, drawSpeciesStill, hasAdultArt, preloadSprites, spriteSize } = await import('./petRenderer');

const { hatBox } = await import('./hats');
const { setCanvasFactory } = await import('./soft/softCache');
const { SOFT_SPECIES } = await import('./soft/pets');
const { petTones } = await import('./soft/softPet');
const softDraw = await import('./soft/softPetDraw');
const drawSoftPet = vi.mocked(softDraw.drawSoftPet);
const softPetSilhouette = vi.mocked(softDraw.softPetSilhouette);
const softEgg = await import('./soft/softEgg');
const drawSoftEgg = vi.mocked(softEgg.drawSoftEgg);
const softEggSilhouette = vi.mocked(softEgg.softEggSilhouette);

const species = (key: string) => SPECIES.find((s) => s.key === key)!;
const SHEET_KEYS = SPECIES.map((s) => s.key)
  .filter((key) => !SOFT_SPECIES[key] && !ART_PENDING.has(key) && !FAILING.some((url) => url.startsWith(`/sprites/${key}`)));
const SHEET = SHEET_KEYS[0]!;
const SHEET_2 = SPECIES.map((s) => s.key)
  .find((key) => key !== SHEET && !SOFT_SPECIES[key] && !ART_PENDING.has(key) && !FAILING.includes(`/sprites/${key}.png`))!;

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

/** Soft pictures are made on canvases whose 2D context records and draws nothing (jsdom has no 2D context). */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  return { width: w, height: h, getContext: () => recordingCtx().ctx } as unknown as HTMLCanvasElement;
}

beforeAll(async () => { setCanvasFactory(recordingCanvas); await preloadSprites(); });
beforeEach(() => {
  paintFrame.mockClear(); paintSilhouette.mockClear(); drawOverlay.mockClear(); drawHat.mockClear();
  drawSoftPet.mockClear(); softPetSilhouette.mockClear(); drawSoftEgg.mockClear(); softEggSilhouette.mockClear();
});

describe('adult art loading', () => {
  it('preloads /sprites/<key>-adult.png at 48×48 for every species in ADULT_ART, and no other', () => {
    expect(loads.filter(([url]) => url.endsWith('-adult.png'))).toEqual(ADULT_ART.filter((key) => !ART_PENDING.has(key)).map((key) => [`/sprites/${key}-adult.png`, 48, 48]));
  });

  it('a failed adult load leaves the species without adult art, and the preload still resolves', () => {
    expect(hasAdultArt('fox')).toBe(true);
    expect(hasAdultArt('puddleguin')).toBe(false);
  });

  it('preloads every Baby sheet at 32×32', () => {
    const babies = loads.filter(([url]) => !/-(adult|egg)\.png$|^\/sprites\/egg\.png$/.test(url));
    expect(babies.length).toBeGreaterThan(0);
    for (const [url, w, h] of babies) expect([url, w, h]).toEqual([url, 32, 32]);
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
    drawPetStill(ctx, entry('rustgriff', 'baby'), 0, 0, 2);
    expect(drawn).toHaveLength(0);
    drawPetStill(ctx, entry(SHEET, 'baby'), 0, 0, 2); // a species still drawn from its sheet
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.img.sprite).toBe(loaded.get(`/sprites/${SHEET}.png`));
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

  it('preloads /sprites/<key>-egg.png at 32×32 for every hybrid with art (EGG_ART), and no other', () => {
    // Every hybrid but the injected pending Sunjelly (art.test pins the real list to all eight).
    expect(EGG_ART).toEqual(['emberfox', 'wyrmlotl', 'thistlehog', 'hootalope', 'puddleguin', 'rustgriff', 'bogalotl']);
    expect(loads.filter(([url]) => url.endsWith('-egg.png'))).toEqual(EGG_ART.map((key) => [`/sprites/${key}-egg.png`, 32, 32]));
  });

  // Re-targeted (soft art, Task 7): an egg of a species with soft art is soft now, so the sheet path is pinned on the
  // hybrids drawn from their sheets here (SHEET_PATH): the Puddleguin for the Emberfox, the Rustgriff for the Wyrmlotl
  // (its own egg fails to load). The Fox's line moved to the soft eggs below: a base species hatches from the plain egg.
  it('a hybrid egg draws from its own sheet, any other egg from the shared egg', () => {
    expect(drawnSheet('puddleguin')).toBe(loaded.get('/sprites/puddleguin-egg.png'));
    expect(drawnSheet('bogalotl')).toBe(loaded.get('/sprites/bogalotl-egg.png'));
    expect(drawnSheet('sunjelly')).toBe(loaded.get('/sprites/egg.png')); // pending art (injected): shared egg
  });

  it('a hybrid whose own egg fails to load draws the shared egg', () => {
    expect(drawnSheet('rustgriff')).toBe(loaded.get('/sprites/egg.png'));
  });
});

describe('soft eggs', () => {
  const egg = (key: string, extra: Partial<Egg> = {}): Egg => ({
    id: `e-${key}`, speciesId: species(key).id, parents: [], hatchSeed: 0, incubating: false, arrivedAt: 0,
    origin: { coopId: 'test', coopName: 'Test', how: 'hatched' }, ...extra,
  });
  /** The species' form 1 colours with the pattern role replaced by extra, as eggs have always been coloured. */
  const eggTones = (key: string) => {
    const form = species(key).forms[0]!;
    return petTones({ ...form, colors: { ...form.colors, pattern: form.colors.extra } });
  };
  /** The frame drawEgg asks for at tMs. */
  const frameAt = (e: Egg, tMs: number) => {
    drawSoftEgg.mockClear();
    drawEgg(fakeCtx().ctx, e, 0, 0, 2, tMs);
    expect(drawSoftEgg).toHaveBeenCalledTimes(1);
    return drawSoftEgg.mock.calls[0]![2];
  };

  it('a base species hatches from the plain soft egg, a hybrid from its own, in form 1 with the pattern as extra, 16 layout px at base', () => {
    const { ctx, drawn } = fakeCtx();
    drawEgg(ctx, egg('fox'), 10, 20, 2, 0);
    expect(drawSoftEgg).toHaveBeenLastCalledWith(ctx, 'plain', 'egg0', eggTones('fox'), 10, 20, 32);
    drawEgg(ctx, egg('emberfox'), 10, 20, 4, 0);
    expect(drawSoftEgg).toHaveBeenLastCalledWith(ctx, 'emberfox', 'egg0', eggTones('emberfox'), 10, 20, 64);
    drawEgg(ctx, egg('wyrmlotl'), 0, 0, 2, 0); // its egg sheet failing to load does not matter: no sheet is drawn
    expect(drawSoftEgg).toHaveBeenLastCalledWith(ctx, 'wyrmlotl', 'egg0', eggTones('wyrmlotl'), 0, 0, 32);
    expect(eggTones('fox').pattern).toBe(eggTones('fox').extra);
    expect(drawn).toHaveLength(3);
    expect(paintFrame).not.toHaveBeenCalled();
  });

  it('egg0 and egg1 alternate every 600 ms; an unknown species draws nothing', () => {
    const e = egg('owl');
    expect([0, 599, 600, 1199, 1200, 1800, 6_000_599].map((t) => frameAt(e, t))).toEqual(['egg0', 'egg0', 'egg1', 'egg1', 'egg0', 'egg1', 'egg0']);
    drawSoftEgg.mockClear();
    drawEgg(fakeCtx().ctx, { ...e, speciesId: 9999 }, 0, 0, 2, 0);
    expect(drawSoftEgg).not.toHaveBeenCalled();
  });

  it('the crack shows within 60 s of hatching, while incubating: not before, and not for an egg that is not incubating', () => {
    const at = 1_000_000;
    const warm = egg('fox', { incubating: true, hatchAt: at });
    expect(frameAt(warm, at - 60_001)).not.toBe('crack');
    expect(frameAt(warm, at - 60_000)).not.toBe('crack');
    expect(frameAt(warm, at - 59_999)).toBe('crack');
    expect(frameAt(warm, at)).toBe('crack');
    expect(frameAt(warm, at + 5_000)).toBe('crack');
    expect(frameAt(egg('fox', { incubating: false, hatchAt: at }), at - 1_000)).not.toBe('crack');
    expect(frameAt(egg('fox', { incubating: true }), at)).not.toBe('crack');
  });

  it('drawSpeciesEgg draws the soft egg0, as drawEgg colours it', () => {
    const { ctx } = fakeCtx();
    drawSpeciesEgg(ctx, species('thistlehog').id, 3, 4, 1);
    expect(drawSoftEgg).toHaveBeenLastCalledWith(ctx, 'thistlehog', 'egg0', eggTones('thistlehog'), 3, 4, 16);
    drawSpeciesEgg(ctx, species('penguin').id, 3, 4, 3);
    expect(drawSoftEgg).toHaveBeenLastCalledWith(ctx, 'plain', 'egg0', eggTones('penguin'), 3, 4, 48);
    drawSoftEgg.mockClear();
    drawSpeciesEgg(ctx, 9999, 0, 0, 1);
    expect(drawSoftEgg).not.toHaveBeenCalled();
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
    expect(spriteSize(entry('puddleguin', 'adult').pet, 2)).toBe(32);
  });
});

describe('drawing adults', () => {
  it('an adult draws its 48 px adult frame in a 24 px layout box, and its pattern comes from the mask frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry(SHEET, 'adult', 'normal', 2), 0, 0, 2);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.img.sprite.w).toBe(48);
    expect(drawn[0]!.img.frame).toBe(0); // idle0
    expect([drawn[0]!.w, drawn[0]!.h]).toEqual([48, 48]);
    const p = paintFrame.mock.calls[0]![3];
    expect(p.id).toBe(2);
    expect(p.pixels).toEqual([[2, 2]]); // pattern2's mask, not the species' retired 16 px pattern pixels
  });

  it('patternId 0 paints no pattern pixels', () => {
    const { ctx } = fakeCtx();
    drawPetStill(ctx, entry(SHEET, 'adult', 'normal', 0), 0, 0, 2);
    expect(paintFrame.mock.calls[0]![3].pixels).toEqual([]);
  });

  it('a baby draws its 32 px baby frame in a 16 px layout box, and its pattern comes from the baby mask frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry(SHEET, 'baby', 'normal', 1), 0, 0, 2);
    expect(drawn[0]!.img.sprite.w).toBe(32);
    expect([drawn[0]!.w, drawn[0]!.h]).toEqual([32, 32]);
    const p = paintFrame.mock.calls[0]![3];
    expect([p.id, p.key]).toEqual([1, species(SHEET).patterns[1]!.key]);
    expect(p.pixels).toEqual([[1, 1]]); // pattern1's mask on the baby sheet
  });

  it('an adult without an adult sheet falls back to the baby frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPetStill(ctx, entry('puddleguin', 'adult', 'normal', 1), 0, 0, 2);
    expect(drawn[0]!.img.sprite.w).toBe(32);
    expect([drawn[0]!.w, drawn[0]!.h]).toEqual([32, 32]);
    expect(paintFrame.mock.calls[0]![3].pixels).toEqual([[1, 1]]); // the baby sheet's pattern1 mask
  });

  it('the paint cache keys on the stage: baby and adult of the same genes paint separately, once each', () => {
    const { ctx } = fakeCtx();
    const baby = entry(SHEET, 'baby', 'normal', 3);
    const adult = entry(SHEET, 'adult', 'normal', 3);
    drawPetStill(ctx, baby, 0, 0, 2);
    drawPetStill(ctx, adult, 0, 0, 2);
    drawPetStill(ctx, baby, 0, 0, 2);
    drawPetStill(ctx, adult, 0, 0, 2);
    expect(paintFrame).toHaveBeenCalledTimes(2);
    expect(paintFrame.mock.calls.map((c) => c[0].w)).toEqual([32, 48]);
  });

  it('drawPet uses the adult sheet for the pose frame', () => {
    const { ctx, drawn } = fakeCtx();
    drawPet(ctx, entry(SHEET, 'adult', 'normal', 0, { sleeping: true }), 0, 0, 2, 0, true);
    expect(drawn[0]!.img.sprite.w).toBe(48);
    expect(drawn[0]!.img.frame).toBe(3); // sleep
  });

  it('with bounds, drawPet keeps a swaying sprite inside them and its overlay inside its own limits', () => {
    const { ctx, drawn } = fakeCtx();
    // A sleeping adult at x 0, scale 2: the zzz would start at 0 + 14·2 = 28 and run 16 px wide.
    const bounds = { left: 0, right: 48, overlayLeft: 0, overlayRight: 40 };
    drawPet(ctx, entry(SHEET, 'adult', 'normal', 0, { sleeping: true }), 0, 100, 2, 0, true, bounds);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 40 - 16, 100 - 12, 2);
    // A swaying pet (habit 5, sway) drawn flush against both bounds never crosses them.
    const sway = entry(SHEET, 'adult', 'normal');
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
    drawPet(ctx, entry('puddleguin', 'adult', 'normal', 0, { sleeping: true }), 10, 100, 2, 0, true);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 9 * 2, 100 - 4 * 2, 2); // baby art, baby offsets
  });
});

describe('Journal still art and silhouettes', () => {
  // What was drawn, not what was painted: the painted-canvas cache outlives each test.
  const spriteOf = (drawn: { img: Painted }[], i = 0) => drawn[i]!.img.sprite;
  const sheetOf = (url: string) => loaded.get(url)!;

  it('drawSpeciesStill paints form 1 with no pattern', () => {
    const { ctx, drawn } = fakeCtx();
    drawSpeciesStill(ctx, species(SHEET).id, 'baby', 0, 0, 4);
    expect(drawn).toHaveLength(1);
    expect(spriteOf(drawn)).toBe(sheetOf(`/sprites/${SHEET}.png`));
    expect(drawn[0]!.img.frame).toBe(0);
    expect(drawn[0]!.img.pattern.id).toBe(0);
    expect(drawn[0]!.img.form).toBe(species(SHEET).forms[0]);
  });

  it('drawSpeciesStill uses the adult sheet, and falls back when it is missing', () => {
    const { ctx, drawn } = fakeCtx();
    drawSpeciesStill(ctx, species(SHEET).id, 'adult', 0, 0, 4);
    drawSpeciesStill(ctx, species('puddleguin').id, 'adult', 0, 0, 4);
    expect(spriteOf(drawn, 0)).toBe(sheetOf(`/sprites/${SHEET}-adult.png`));
    expect(spriteOf(drawn, 1)).toBe(sheetOf('/sprites/puddleguin.png'));
  });

  it('drawSpeciesStill draws nothing for an unknown species', () => {
    const { ctx, drawn } = fakeCtx();
    drawSpeciesStill(ctx, 9999, 'baby', 0, 0, 4);
    expect(drawn).toHaveLength(0);
  });

  it('drawSilhouette paints the baby idle0 in dusk', () => {
    const { ctx, drawn } = fakeCtx();
    drawSilhouette(ctx, species(SHEET).id, 0, 0, 4);
    expect(SILHOUETTE_COLOR).toBe(PALETTE[14]);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.img).toMatchObject({ sprite: sheetOf(`/sprites/${SHEET}.png`), frame: 0, color: PALETTE[14] });
  });

  // Replaced (soft art, Task 7): these two pinned the shared egg sheet's egg0 as the egg silhouette. The egg silhouette
  // is the soft plain egg's shape now, so the same behaviour (an egg for 'egg', for an unknown species, and for a species
  // whose sheet failed, never blank) is pinned on the soft egg silhouette.
  it("drawSilhouette('egg') and an unknown species both draw the soft egg silhouette in dusk, one cached picture", () => {
    const { ctx, drawn } = fakeCtx();
    drawSilhouette(ctx, 'egg', 0, 0, 4);
    drawSilhouette(ctx, 9999, 2, 3, 3);
    expect(softEggSilhouette.mock.calls).toEqual([[ctx, 0, 0, 64, SILHOUETTE_COLOR], [ctx, 2, 3, 48, SILHOUETTE_COLOR]]);
    expect(drawn).toHaveLength(2);
    expect(paintSilhouette).not.toHaveBeenCalled();
    drawSilhouette(ctx, 'egg', 8, 8, 4);
    expect(drawn[2]!.img).toBe(drawn[0]!.img);
  });

  it('drawSilhouette falls back to the egg silhouette when the species sheet failed to load (never blank)', () => {
    const { ctx, drawn } = fakeCtx();
    drawSilhouette(ctx, species('rustgriff').id, 0, 0, 4);
    expect(drawn).toHaveLength(1);
    expect(softEggSilhouette).toHaveBeenCalledWith(ctx, 0, 0, 64, SILHOUETTE_COLOR);
  });

  // Re-targeted (soft art, Task 7): the Emberfox and Wyrmlotl draw soft eggs now; the Puddleguin and Rustgriff (whose
  // egg sheet fails to load) are drawn from their sheets here.
  it("drawSpeciesEgg uses a hybrid's own egg sheet, and the shared egg when it failed to load", () => {
    const { ctx, drawn } = fakeCtx();
    drawSpeciesEgg(ctx, species('puddleguin').id, 0, 0, 4);
    drawSpeciesEgg(ctx, species('rustgriff').id, 0, 0, 4);
    expect(spriteOf(drawn, 0)).toBe(sheetOf('/sprites/puddleguin-egg.png'));
    expect(spriteOf(drawn, 1)).toBe(sheetOf('/sprites/egg.png'));
  });

  it('silhouettes are cached', () => {
    const { ctx, drawn } = fakeCtx();
    drawSilhouette(ctx, species(SHEET_2).id, 0, 0, 4);
    drawSilhouette(ctx, species(SHEET_2).id, 8, 8, 4);
    expect(paintSilhouette).toHaveBeenCalledTimes(1);
    expect(drawn[1]!.img).toBe(drawn[0]!.img);
  });
});

describe('hats', () => {
  /** A fake context that also records the order of drawImage calls against drawHat and drawOverlay. */
  function orderCtx() {
    const order: string[] = [];
    const ctx = {
      imageSmoothingEnabled: true,
      drawImage: () => { order.push('sprite'); },
      save() {}, restore() {}, translate() {}, scale() {},
    } as unknown as CanvasRenderingContext2D;
    drawHat.mockImplementation(() => { order.push('hat'); });
    drawOverlay.mockImplementation(() => { order.push('overlay'); });
    return { ctx, order };
  }
  const wearing = (e: PetEntry, hat: number): PetEntry => ({ ...e, life: { ...e.life, hat } });

  it('preloadSprites loads the hat sheets', () => {
    expect(hatPreloads).toBe(1);
  });

  it('drawPet draws the worn hat after the sprite and before the overlay, at hatBox for the pose frame', () => {
    const { ctx, order } = orderCtx();
    const e = wearing(entry('owl', 'adult', 'normal', 0, { sleeping: true }), 4);
    drawPet(ctx, e, 10, 100, 2, 0, true);
    expect(order).toEqual(['sprite', 'hat', 'overlay']);
    expect(drawHat).toHaveBeenCalledWith(ctx, 4, 'owl', 'adult', 'sleep', 10, 100, 2, false);
    // and the args are the ones hatBox places from
    expect(hatBox(4, 'owl', 'adult', 'sleep', 10, 100, 2, false)).toBeDefined();
    // a chonky baby: s = base + 1
    drawHat.mockClear();
    drawPet(ctx, wearing(entry('fox', 'baby', 'chonky'), 1), 0, 0, 2, 0, true);
    expect(drawHat).toHaveBeenCalledWith(ctx, 1, 'fox', 'baby', expect.stringMatching(/^idle[01]$/), 0, 0, 3, false);
  });

  it('drawPet with a flipped pose draws the hat mirrored', () => {
    const { ctx } = orderCtx();
    const e = wearing(entry('fox', 'adult'), 6);
    e.pet.genes.habit = 6; // spin: flipped for the first 400 ms of every 4 s
    drawPet(ctx, e, 20, 30, 2, 0, false);
    expect(drawHat).toHaveBeenLastCalledWith(ctx, 6, 'fox', 'adult', expect.any(String), 20, 30, 2, true);
    drawPet(ctx, e, 20, 30, 2, 1000, false);
    expect(drawHat).toHaveBeenLastCalledWith(ctx, 6, 'fox', 'adult', expect.any(String), 20, 30, 2, false);
  });

  it('a pet with no hat, or an unknown hat id, makes exactly the same draw calls as before', async () => {
    const { drawHat: realDrawHat } = await vi.importActual<typeof import('./hats')>('./hats');
    drawHat.mockImplementation(realDrawHat);
    const run = (e: PetEntry) => {
      const { ctx, drawn } = fakeCtx();
      drawPet(ctx, e, 5, 6, 2, 0, true);
      drawPetStill(ctx, e, 5, 6, 2);
      return drawn;
    };
    const bare = entry('owl', 'adult', 'normal', 0, { sleeping: true });
    expect(run(wearing(bare, 99))).toEqual(run(bare));
    expect(run(bare)).toHaveLength(2);
    drawHat.mockClear();
    run(bare);
    expect(drawHat).not.toHaveBeenCalled();
  });

  it('drawPetStill draws the hat on idle0, and not with { hat: false }', () => {
    const { ctx, order } = orderCtx();
    const e = wearing(entry('fox', 'baby', 'small'), 2);
    drawPetStill(ctx, e, 4, 8, 3);
    expect(order).toEqual(['sprite', 'hat']);
    expect(drawHat).toHaveBeenCalledWith(ctx, 2, 'fox', 'baby', 'idle0', 4, 8, 2, false);
    drawHat.mockClear();
    drawPetStill(ctx, e, 4, 8, 3, { hat: false });
    drawPetStill(ctx, e, 4, 8, 3, {});
    expect(drawHat).toHaveBeenCalledTimes(1);
  });

  it('an adult drawn with its baby art (no adult sheet) gets the baby cell and baby anchors', () => {
    const { ctx } = orderCtx();
    drawPetStill(ctx, wearing(entry('puddleguin', 'adult'), 5), 0, 0, 2);
    expect(drawHat).toHaveBeenCalledWith(ctx, 5, 'puddleguin', 'baby', 'idle0', 0, 0, 2, false);
    expect(hatBox(5, 'puddleguin', 'baby', 'idle0', 0, 0, 2, false)!.cell).toBe(16);
  });
});

describe('mirror', () => {
  /** A context that records every call with its arguments, in order. */
  function callCtx() {
    const calls: unknown[][] = [];
    const rec = (op: string) => (...args: unknown[]) => { calls.push([op, ...args]); };
    const ctx = { imageSmoothingEnabled: true, drawImage: rec('drawImage'), save: rec('save'), restore: rec('restore'), translate: rec('translate'), scale: rec('scale') };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const wearing = (e: PetEntry, hat: number): PetEntry => ({ ...e, life: { ...e.life, hat } });

  it('drawPet with mirror false makes the same calls as without it; with mirror true the sprite and hat flip, and a flipping pose unflips', () => {
    drawHat.mockReset();
    const e = wearing(entry('fox', 'adult'), 6);
    e.pet.genes.habit = 6; // spin: flipped for the first 400 ms of every 4 s
    const run = (tMs: number, mirror?: boolean) => {
      const { ctx, calls } = callCtx();
      drawHat.mockClear();
      if (mirror === undefined) drawPet(ctx, e, 20, 30, 2, tMs, false);
      else drawPet(ctx, e, 20, 30, 2, tMs, false, undefined, mirror);
      return { calls, hat: drawHat.mock.calls.map((c) => c.slice(1)) };
    };
    for (const t of [0, 1000]) expect(run(t, false)).toEqual(run(t));
    // t = 1000: the pose is not flipped, so mirror flips the sprite and the hat
    const plain = run(1000);
    const mirrored = run(1000, true);
    expect(plain.calls.map((c) => c[0])).toEqual(['drawImage']);
    expect(mirrored.calls.map((c) => c[0])).toEqual(['save', 'translate', 'scale', 'drawImage', 'restore']);
    expect(mirrored.calls[1]).toEqual(['translate', 20 + 48, 30]);
    expect(plain.hat[0]![7]).toBe(false);
    expect(mirrored.hat[0]![7]).toBe(true);
    // t = 0: the spin flips the pose, and mirror unflips it
    const spun = run(0);
    const unspun = run(0, true);
    expect(spun.calls.map((c) => c[0])).toEqual(['save', 'translate', 'scale', 'drawImage', 'restore']);
    expect(unspun.calls.map((c) => c[0])).toEqual(['drawImage']);
    expect(spun.hat[0]![7]).toBe(true);
    expect(unspun.hat[0]![7]).toBe(false);
  });
});

describe('soft pets', () => {
  /** A context that records every drawImage with its destination box, and the smoothing it was drawn with. */
  function blitCtx() {
    const drawn: { img: unknown; x: number; y: number; w: number; h: number; smooth: boolean }[] = [];
    const ctx = {
      imageSmoothingEnabled: true,
      drawImage(img: unknown, x: number, y: number, w: number, h: number) { drawn.push({ img, x, y, w, h, smooth: this.imageSmoothingEnabled }); },
      save() {}, restore() {}, translate() {}, scale() {},
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn, raw: ctx };
  }
  /** The soft picture's margin in canvas px at device scale 2: 2 layout px of the stage's box (16 or 24), none below. */
  const margin = (box: number, stage: Stage) => Math.ceil((box * 2 * 2) / (stage === 'adult' ? 24 : 16)) / 2;
  const isPicture = (img: unknown) => typeof img === 'object' && img !== null && !('sprite' in img);

  it('the fox has soft art, and so has adult art, whatever its sheets did', () => {
    expect(SOFT_SPECIES.fox).toBeDefined();
    expect(hasAdultArt('fox')).toBe(true);
  });

  it('a soft pet draws one soft picture in the same box, its feet on the box bottom, and paints no sheet frame', () => {
    for (const [stage, side] of [['baby', 32], ['adult', 48]] as const) {
      const { ctx, drawn } = blitCtx();
      drawPetStill(ctx, entry('fox', stage, 'normal', 2), 10, 20, 2);
      expect(drawn, stage).toHaveLength(1);
      expect(isPicture(drawn[0]!.img), stage).toBe(true);
      const m = margin(side, stage);
      expect([drawn[0]!.x, drawn[0]!.y, drawn[0]!.w, drawn[0]!.h], stage).toEqual([10 - m, 20 - m, side + 2 * m, side + m]);
    }
    expect(paintFrame).not.toHaveBeenCalled();
  });

  it('drawPet keeps its box, smoothing off, the hat and the overlay for a soft pet', () => {
    const { ctx, drawn, raw } = blitCtx();
    const e = entry('fox', 'adult', 'chonky', 0, { sleeping: true });
    drawPet(ctx, { ...e, life: { ...e.life, hat: 3 } }, 10, 100, 2, 0, true);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.smooth).toBe(false);
    expect(raw.imageSmoothingEnabled).toBe(false);
    const m = margin(72, 'adult');
    expect([drawn[0]!.x, drawn[0]!.y + drawn[0]!.h]).toEqual([10 - m, 100 + 72]);
    expect(drawHat).toHaveBeenCalledWith(ctx, 3, 'fox', 'adult', 'sleep', 10, 100, 3, false);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 14 * 3, 100 - 6 * 3, 3);
    expect(paintFrame).not.toHaveBeenCalled();
  });

  it('drawPet asks for the pet\'s own form, pattern, stage and pose frame, mirrored with its pose', () => {
    const { ctx } = blitCtx();
    const fox = species('fox');
    const e = entry('fox', 'adult', 'normal', 2, { sleeping: true });
    e.pet.genes.formId = fox.forms[2]!.id;
    drawPet(ctx, e, 10, 100, 2, 0, true, undefined, true);
    expect(drawSoftPet).toHaveBeenCalledTimes(1);
    expect(drawSoftPet).toHaveBeenCalledWith(ctx, 'fox', { stage: 'adult', frame: 'sleep', tones: petTones(fox.forms[2]!), pattern: 2 }, fox.forms[2]!.id, 10, 100, 48, true);
  });

  it('drawSpeciesStill draws the fox in form 1 with no pattern, and drawSilhouette its baby in dusk, both soft', () => {
    const { ctx } = blitCtx();
    const fox = species('fox');
    drawSpeciesStill(ctx, fox.id, 'adult', 3, 4, 4);
    expect(drawSoftPet).toHaveBeenLastCalledWith(ctx, 'fox', { stage: 'adult', frame: 'idle0', tones: petTones(fox.forms[0]!), pattern: 0 }, fox.forms[0]!.id, 3, 4, 96, false);
    drawSpeciesStill(ctx, fox.id, 'baby', 3, 4, 4);
    expect(drawSoftPet).toHaveBeenLastCalledWith(ctx, 'fox', { stage: 'baby', frame: 'idle0', tones: petTones(fox.forms[0]!), pattern: 0 }, fox.forms[0]!.id, 3, 4, 64, false);
    drawSilhouette(ctx, fox.id, 3, 4, 4);
    expect(softPetSilhouette).toHaveBeenLastCalledWith(ctx, 'fox', 'baby', 3, 4, 64, SILHOUETTE_COLOR);
    expect(SILHOUETTE_COLOR).toBe(PALETTE[14]);
  });

  it('drawSpeciesStill and drawSilhouette draw the fox soft, from no sheet', () => {
    const { ctx, drawn } = blitCtx();
    drawSpeciesStill(ctx, species('fox').id, 'adult', 0, 0, 4);
    drawSilhouette(ctx, species('fox').id, 0, 0, 4);
    drawSilhouette(ctx, species('fox').id, 8, 8, 4);
    expect(drawn).toHaveLength(3);
    for (const d of drawn) expect(isPicture(d.img)).toBe(true);
    expect(drawn[2]!.img).toBe(drawn[1]!.img); // the silhouette is cached
    expect(drawn[1]!.img).not.toBe(drawn[0]!.img);
    expect(paintFrame).not.toHaveBeenCalled();
    expect(paintSilhouette).not.toHaveBeenCalled();
  });
});
