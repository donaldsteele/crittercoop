import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, SPECIES } from '../data';
import type { Egg, PetEntry, Size, Stage } from '../core/types';
import { recordingCtx } from '../test/recordingCtx';

// Every species, its egg and its hats are drawn in the soft style (soft art, phase 2), from no sheet: the pet, egg and
// hat sheets are gone. The soft draw path is real and watched; the overlays, expedition and game art (pixel sheets,
// phase 3) are stubbed.
const drawOverlay = vi.fn();
let preloads = { overlays: 0, expedition: 0, games: 0 }; // counted by hand: mock call history does not survive beforeAll
vi.mock('./overlays', () => ({ preloadOverlays: async () => { preloads.overlays++; }, drawOverlay }));
vi.mock('./expeditionArt', () => ({ preloadExpeditionArt: async () => { preloads.expedition++; } }));
vi.mock('./gameArt', () => ({ preloadGameArt: async () => { preloads.games++; } }));
// Hats keep their real placement; drawHat is spied on (each test that needs the real one says so).
const drawHat = vi.fn();
vi.mock('./hats', async (importOriginal) => ({ ...(await importOriginal<typeof import('./hats')>()), drawHat }));
// The soft eggs are real, and watched.
vi.mock('./soft/softEgg', async (importOriginal) => {
  const egg = await importOriginal<typeof import('./soft/softEgg')>();
  return { ...egg, drawSoftEgg: vi.fn(egg.drawSoftEgg), softEggSilhouette: vi.fn(egg.softEggSilhouette) };
});
// The soft draw path is real, and watched: what each soft pet was asked to draw.
vi.mock('./soft/softPetDraw', async (importOriginal) => {
  const draw = await importOriginal<typeof import('./soft/softPetDraw')>();
  return { ...draw, drawSoftPet: vi.fn(draw.drawSoftPet), softPetSilhouette: vi.fn(draw.softPetSilhouette) };
});

const { ADULT_OVERLAY_SCALE, SILHOUETTE_COLOR, drawEgg, drawPet, drawPetStill, drawSilhouette, drawSpeciesEgg, drawSpeciesStill, drawsAdultArt, eggFormOf, preloadSprites, spriteSize } = await import('./petRenderer');

const { softHatPlace } = await import('./soft/softHats');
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
  const drawn: { img: unknown; x: number; y: number; w: number; h: number }[] = [];
  const ctx = {
    imageSmoothingEnabled: true,
    drawImage: (img: unknown, x: number, y: number, w: number, h: number) => { drawn.push({ img, x, y, w, h }); },
    save() {}, restore() {}, translate() {}, scale() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

/** Soft pictures are made on canvases whose 2D context records and draws nothing (jsdom has no 2D context). */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  return { width: w, height: h, getContext: () => recordingCtx().ctx } as unknown as HTMLCanvasElement;
}
/** A soft picture (a canvas the soft cache made), not anything else. */
const isPicture = (img: unknown) => typeof img === 'object' && img !== null && 'getContext' in img;

beforeAll(() => { setCanvasFactory(recordingCanvas); });
beforeEach(() => {
  drawOverlay.mockClear(); drawHat.mockClear();
  drawSoftPet.mockClear(); softPetSilhouette.mockClear(); drawSoftEgg.mockClear(); softEggSilhouette.mockClear();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('preloadSprites', () => {
  it('loads the overlays, the expedition icons and the game art, and requests no pet, egg or hat sheet', async () => {
    const srcs: string[] = [];
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(v: string) { srcs.push(v); queueMicrotask(() => this.onerror?.()); }
      decode(): Promise<void> { return Promise.reject(new Error('no image')); }
    });
    preloads = { overlays: 0, expedition: 0, games: 0 };
    await preloadSprites();
    expect(preloads).toEqual({ overlays: 1, expedition: 1, games: 1 });
    expect(srcs).toEqual([]);
  });
});

describe('every species', () => {
  it('draws each stage as one soft picture, from no sheet, and its adult with the 24 px adult art', () => {
    expect(Object.keys(SOFT_SPECIES).sort()).toEqual(SPECIES.map((s) => s.key).sort());
    for (const s of SPECIES) {
      for (const stage of ['baby', 'adult'] as const) {
        const { ctx, drawn } = fakeCtx();
        drawPetStill(ctx, entry(s.key, stage), 0, 0, 2);
        expect(drawn, `${s.key} ${stage}`).toHaveLength(1);
        expect(isPicture(drawn[0]!.img), `${s.key} ${stage}`).toBe(true);
      }
      expect(drawsAdultArt(entry(s.key, 'adult').pet), s.key).toBe(true);
      expect(drawsAdultArt(entry(s.key, 'baby').pet), s.key).toBe(false);
    }
  });

  it('an unknown species draws nothing and has no adult art', () => {
    const { ctx, drawn } = fakeCtx();
    const e = entry('fox', 'adult', 'normal', 0, { sleeping: true });
    e.pet.genes.speciesId = 9999;
    drawPet(ctx, e, 0, 0, 2, 0, true);
    drawPetStill(ctx, e, 0, 0, 2);
    expect(drawn).toHaveLength(0);
    expect(drawOverlay).not.toHaveBeenCalled();
    expect(drawsAdultArt(e.pet)).toBe(false);
  });
});

describe('eggs', () => {
  it('eggFormOf is the species\' form 1 with the pattern role taken by extra, the speckles\' colour', () => {
    for (const s of SPECIES) {
      const f = eggFormOf(s);
      expect(f, s.key).toEqual({ ...s.forms[0]!, colors: { ...s.forms[0]!.colors, pattern: s.forms[0]!.colors.extra } });
    }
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
    drawEgg(ctx, egg('wyrmlotl'), 0, 0, 2, 0);
    expect(drawSoftEgg).toHaveBeenLastCalledWith(ctx, 'wyrmlotl', 'egg0', eggTones('wyrmlotl'), 0, 0, 32);
    expect(eggTones('fox').pattern).toBe(eggTones('fox').extra);
    expect(drawn).toHaveLength(3);
    for (const d of drawn) expect(isPicture(d.img)).toBe(true);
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
});

describe('drawing adults', () => {
  // Re-targeted (soft art, Task 9): these pinned the sheet frame and its mask pixels; the same behaviour is the stage's
  // box and the pet's own pattern in what the soft pet is asked to draw.
  it('an adult draws in its 24 px layout box and a baby in its 16 px one, each with its own pattern (none for patternId 0)', () => {
    const { ctx } = fakeCtx();
    for (const [stage, side, pattern] of [['adult', 48, 2], ['adult', 48, 0], ['baby', 32, 1]] as const) {
      drawPetStill(ctx, entry('owl', stage, 'normal', pattern), 0, 0, 2);
      expect(drawSoftPet, `${stage} ${pattern}`).toHaveBeenLastCalledWith(ctx, 'owl', { stage, frame: 'idle0', tones: petTones(species('owl').forms[0]!), pattern }, 1, 0, 0, side, false);
    }
  });

  it('the picture cache keys on the stage: baby and adult of the same genes are two pictures, each made once', () => {
    const { ctx, drawn } = fakeCtx();
    const baby = entry('owl', 'baby', 'normal', 3);
    const adult = entry('owl', 'adult', 'normal', 3);
    drawPetStill(ctx, baby, 0, 0, 2);
    drawPetStill(ctx, adult, 0, 0, 2);
    drawPetStill(ctx, baby, 0, 0, 2);
    drawPetStill(ctx, adult, 0, 0, 2);
    expect(drawn.map((d) => d.img)).toEqual([drawn[0]!.img, drawn[1]!.img, drawn[0]!.img, drawn[1]!.img]);
    expect(drawn[1]!.img).not.toBe(drawn[0]!.img);
  });

  it('with bounds, drawPet keeps a swaying sprite inside them and its overlay inside its own limits', () => {
    const { ctx } = fakeCtx();
    // A sleeping adult at x 0, scale 2: the zzz would start at 0 + 14·2 = 28 and run 16 px wide.
    const bounds = { left: 0, right: 48, overlayLeft: 0, overlayRight: 40 };
    drawPet(ctx, entry('owl', 'adult', 'normal', 0, { sleeping: true }), 0, 100, 2, 0, true, bounds);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 40 - 16, 100 - 12, 2);
    // A swaying pet (habit 5, sway) drawn flush against both bounds never crosses them: its box (x, size) stays inside.
    const sway = entry('owl', 'adult', 'normal');
    sway.pet.genes.habit = 5;
    const box = () => { const c = drawSoftPet.mock.calls.at(-1)!; return { x: c[4], w: c[6] }; };
    for (let t = 0; t < 3000; t += 100) {
      drawPet(ctx, sway, 0, 0, 2, t, false, { left: 0, right: 48, overlayLeft: 0, overlayRight: 48 });
      const d = box();
      expect(d.x, `t ${t}`).toBeGreaterThanOrEqual(0);
      expect(d.x + d.w, `t ${t}`).toBeLessThanOrEqual(48);
    }
    // Without bounds, the same sway does leave the box: the clamp is what keeps it in.
    const xs = Array.from({ length: 30 }, (_, i) => { drawPet(ctx, sway, 0, 0, 2, i * 100, false); return box().x; });
    expect(Math.min(...xs)).toBeLessThan(0);
  });

  it(`adult overlay offsets are the baby offsets × ${ADULT_OVERLAY_SCALE}, rounded, in art pixels`, () => {
    const { ctx } = fakeCtx();
    // A sleeping pet shows the zzz at OVERLAY_HOME (9, -4): an adult moves it to (14, -6).
    drawPet(ctx, entry('owl', 'adult', 'normal', 0, { sleeping: true }), 10, 100, 2, 0, true);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 14 * 2, 100 - 6 * 2, 2);
    drawPet(ctx, entry('owl', 'baby', 'normal', 0, { sleeping: true }), 10, 100, 2, 0, true);
    expect(drawOverlay).toHaveBeenLastCalledWith(ctx, 'zzz', 10 + 9 * 2, 100 - 4 * 2, 2);
  });
});

describe('Journal still art and silhouettes', () => {
  it('drawSpeciesStill draws nothing for an unknown species', () => {
    const { ctx, drawn } = fakeCtx();
    drawSpeciesStill(ctx, 9999, 'baby', 0, 0, 4);
    expect(drawn).toHaveLength(0);
  });

  it("drawSilhouette('egg') and an unknown species both draw the soft egg silhouette in dusk, one cached picture", () => {
    const { ctx, drawn } = fakeCtx();
    drawSilhouette(ctx, 'egg', 0, 0, 4);
    drawSilhouette(ctx, 9999, 2, 3, 3);
    expect(softEggSilhouette.mock.calls).toEqual([[ctx, 0, 0, 64, SILHOUETTE_COLOR], [ctx, 2, 3, 48, SILHOUETTE_COLOR]]);
    expect(drawn).toHaveLength(2);
    drawSilhouette(ctx, 'egg', 8, 8, 4);
    expect(drawn[2]!.img).toBe(drawn[0]!.img);
  });

  it('every species\' silhouette is its own soft Baby shape in dusk, never the egg\'s', () => {
    for (const s of SPECIES) {
      const { ctx, drawn } = fakeCtx();
      drawSilhouette(ctx, s.id, 1, 2, 3);
      expect(softPetSilhouette, s.key).toHaveBeenLastCalledWith(ctx, s.key, 'baby', 1, 2, 48, SILHOUETTE_COLOR);
      expect(drawn, s.key).toHaveLength(1);
    }
    expect(softEggSilhouette).not.toHaveBeenCalled();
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

  it('drawPet draws the worn hat after the sprite and before the overlay, placed for the pose frame', () => {
    const { ctx, order } = orderCtx();
    const e = wearing(entry('owl', 'adult', 'normal', 0, { sleeping: true }), 4);
    drawPet(ctx, e, 10, 100, 2, 0, true);
    expect(order).toEqual(['sprite', 'hat', 'overlay']);
    expect(drawHat).toHaveBeenCalledWith(ctx, 4, 'owl', 'adult', 'sleep', 10, 100, 2, false);
    // and the args are ones the soft hat is placed from
    expect(softHatPlace(4, 'owl', 'adult', 'sleep')).toBeDefined();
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

  it('the fox has soft art, and so has adult art', () => {
    expect(SOFT_SPECIES.fox).toBeDefined();
    expect(drawsAdultArt(entry('fox', 'adult').pet)).toBe(true);
  });

  it('a soft pet draws one soft picture in the same box, its feet on the box bottom', () => {
    for (const [stage, side] of [['baby', 32], ['adult', 48]] as const) {
      const { ctx, drawn } = blitCtx();
      drawPetStill(ctx, entry('fox', stage, 'normal', 2), 10, 20, 2);
      expect(drawn, stage).toHaveLength(1);
      expect(isPicture(drawn[0]!.img), stage).toBe(true);
      const m = margin(side, stage);
      expect([drawn[0]!.x, drawn[0]!.y, drawn[0]!.w, drawn[0]!.h], stage).toEqual([10 - m, 20 - m, side + 2 * m, side + m]);
    }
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

  it('an unknown form id draws the first form, and an unknown pattern id no pattern, through drawPet and drawPetStill, without throwing', () => {
    for (const key of ['fox', 'slime', 'owl']) {
      const s = species(key);
      const first = s.forms[0]!;
      for (const stage of ['baby', 'adult'] as const) {
        // the fallback itself: the first form, no pattern
        const plain = blitCtx();
        const known = entry(key, stage, 'normal', 0, { sleeping: true });
        known.pet.genes.formId = first.id;
        drawPetStill(plain.ctx, known, 10, 20, 2);
        drawPet(plain.ctx, known, 10, 20, 2, 0, true);
        expect(plain.drawn, `${key} ${stage}`).toHaveLength(2);
        for (const [formId, patternId] of [[0, 0], [99, 0], [Number.NaN, 0], [first.id, 7], [first.id, -1], [first.id, Number.NaN], [-3, 99]] as [number, number][]) {
          const where = `${key} ${stage} form ${formId} pattern ${patternId}`;
          const odd = entry(key, stage, 'normal', patternId, { sleeping: true });
          odd.pet.genes.formId = formId;
          const { ctx, drawn } = blitCtx();
          drawSoftPet.mockClear();
          expect(() => drawPetStill(ctx, odd, 10, 20, 2), where).not.toThrow();
          expect(() => drawPet(ctx, odd, 10, 20, 2, 0, true), where).not.toThrow();
          // the very pictures the fallback drew, from the first form's colours and no pattern
          expect(drawn.map((d) => d.img), where).toEqual(plain.drawn.map((d) => d.img));
          for (const call of drawSoftPet.mock.calls) {
            expect(call[2], where).toEqual({ stage, frame: call[2].frame, tones: petTones(first), pattern: 0 });
            expect(call[3], where).toBe(first.id);
          }
          expect(drawSoftPet, where).toHaveBeenCalledTimes(2);
        }
      }
    }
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
  });
});
