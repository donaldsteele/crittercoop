import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HATS, PALETTE } from '../../data';
import type { Stage } from '../../core/types';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import type { Pet, Size } from '../../core/types';
import { PET_CANVASES, feetY, petScale } from '../../ui/layout';
import { HOP_RISE } from '../habits';
import { sizeScale, spriteSize } from '../petRenderer';
import { ADULT_SIZE, BABY_SIZE, FRAME_ORDER, type FrameKey } from '../sprites';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { SOFT_SPECIES } from './pets';
import {
  NECK_FLOOR, SOFT_HATS, SOFT_HAT_RISE, drawSoftHat, drawSoftHatIcon, paintSoftHat, softHatOf, softHatPlace, softHatSquare,
} from './softHats';

/**
 * The kit's eyes and mouth (and beak), watched, as softPet.test.ts watches them: while `probe.parts` is a list each
 * call a species makes is kept with the transform it was drawn under, so a test can paint that part alone and see
 * where the face is.
 */
const probe = vi.hoisted(() => ({ parts: null as null | { name: string; run: (g: CanvasRenderingContext2D) => void; m: DOMMatrix2DInit }[] }));
vi.mock('./softPet', async (importOriginal) => {
  const kit = await importOriginal<typeof import('./softPet')>();
  const watch = <A extends unknown[], R>(name: string, fn: (g: CanvasRenderingContext2D, ...a: A) => R) =>
    (g: CanvasRenderingContext2D, ...a: A): R => {
      probe.parts?.push({ name, run: (h) => void fn(h, ...a), m: g.getTransform() });
      return fn(g, ...a);
    };
  return { ...kit, eyes: watch('eyes', kit.eyes), mouth: watch('mouth', kit.mouth), beak: watch('beak', kit.beak) };
});

const KEYS = Object.keys(SOFT_SPECIES);
const STAGES: readonly Stage[] = ['baby', 'adult'];
const SIDE: Record<Stage, number> = { baby: BABY_SIZE, adult: ADULT_SIZE };
const HEAD = HATS.filter((h) => h.spot === 'head');
const NECK = HATS.filter((h) => h.spot === 'neck');
const UNKNOWN = [0, 23, 99, NaN, -1, 1.5, Infinity];

const PLUM = PALETTE[0]!, CREAM = PALETTE[2]!, SAND = PALETTE[3]!, ROSE = PALETTE[5]!, GOLD = PALETTE[7]!;
const TEAL = PALETTE[9]!, LAVENDER = PALETTE[13]!, DUSK = PALETTE[14]!;

/** The main colours of each old hat cell (HAT_COLORS in the retired scripts/build-sprites.mjs), which its soft hat keeps. */
const MAIN: Record<string, string[]> = {
  'party-hat': [ROSE, GOLD, TEAL, CREAM], daisy: [CREAM, GOLD], bandana: [ROSE, CREAM], 'top-hat': [DUSK, LAVENDER, ROSE],
  nightcap: [LAVENDER, CREAM], crown: [GOLD, ROSE, SAND], 'chef-hat': [CREAM], 'explorer-hat': [SAND, DUSK], 'big-bow': [ROSE],
  scarf: [TEAL, CREAM], 'bow-tie': [LAVENDER, DUSK], 'star-hat': [LAVENDER, GOLD], 'cherry-clip': [ROSE, TEAL],
  'acorn-cap': [SAND, DUSK, CREAM], rosette: [GOLD, SAND, CREAM, ROSE], 'propeller-cap': [ROSE, TEAL, GOLD],
  'flower-crown': [TEAL, CREAM, ROSE, GOLD], locket: [GOLD, ROSE], 'sun-hat': [SAND, ROSE], 'moon-clip': [GOLD, LAVENDER],
  'bobble-hat': [TEAL, CREAM], 'apple-cap': [ROSE, DUSK, TEAL],
};

type Box = { x0: number; y0: number; x1: number; y1: number };
type Poly = readonly (readonly [number, number])[];
const boxOf = (polys: readonly Poly[]): Box | null => {
  const pts = polys.flat();
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/** Where a paint put paint, clips counted (each fill's box cut to its clips' boxes), in the context's outermost units. */
function paintedBox(paint: (g: CanvasRenderingContext2D) => void, setup?: (g: CanvasRenderingContext2D) => void): Box | null {
  const f = fillCtx();
  setup?.(f.ctx);
  paint(f.ctx);
  let all: Box | null = null;
  for (const fill of f.fills) {
    let b = boxOf(fill.polys);
    for (const clip of fill.clips) {
      const c = boxOf(clip);
      if (!b || !c) continue;
      b = { x0: Math.max(b.x0, c.x0), y0: Math.max(b.y0, c.y0), x1: Math.min(b.x1, c.x1), y1: Math.min(b.y1, c.y1) };
      if (b.x0 > b.x1 || b.y0 > b.y1) b = null;
    }
    if (b) all = all ? { x0: Math.min(all.x0, b.x0), y0: Math.min(all.y0, b.y0), x1: Math.max(all.x1, b.x1), y1: Math.max(all.y1, b.y1) } : b;
  }
  return all;
}

/** Every colour a paint used, lower case: flat fill and stroke styles and gradient stops. */
function coloursUsed(ops: unknown[][]): Set<string> {
  const out = new Set<string>();
  for (const o of ops) {
    if (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle') && typeof o[2] === 'string') out.add(o[2].toLowerCase());
    if (o[0] === 'addColorStop') out.add(String(o[2]).toLowerCase());
  }
  return out;
}
/** A paint's geometry alone: its ops with every colour taken out. */
const geometry = (ops: unknown[][]): string => JSON.stringify(ops.filter((o) => o[0] !== 'addColorStop' && !(o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle'))));

function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}
/** A recording context set up as a canvas is: drawing units scaled by the canvas density. */
function canvasCtx(density: number) {
  const rec = recordingCtx();
  rec.ctx.setTransform(density, 0, 0, density, 0, 0);
  rec.ops.length = 0;
  return rec;
}
const blits = (ops: unknown[][]) => ops.filter((o) => o[0] === 'drawImage');

/**
 * Where a species' face is on a frame, in its unit box: the top of its eyes (open, the eyes themselves; shut, the lids
 * and lashes), the top of everything the eyes paint (with the worried brows of the sad frame), and the bottom of its
 * mouth (or beak).
 */
interface Face { eyeTop: number; browTop: number; mouthBottom: number }
const faces = new Map<string, Face>();
function faceOf(key: string, stage: Stage, frame: FrameKey): Face {
  const id = `${key} ${stage} ${frame}`;
  const known = faces.get(id);
  if (known) return known;
  probe.parts = [];
  SOFT_SPECIES[key]!.paint(recordingCtx().ctx, { stage, frame, tones: TONES, pattern: 0 });
  const calls = probe.parts;
  probe.parts = null;
  const fills = (...names: string[]) => {
    const f = fillCtx();
    for (const c of calls.filter((k) => names.includes(k.name))) {
      f.ctx.save();
      f.ctx.setTransform(c.m.a!, c.m.b!, c.m.c!, c.m.d!, c.m.e!, c.m.f!);
      c.run(f.ctx);
      f.ctx.restore();
    }
    return f.fills;
  };
  /** A part's bounds, strokes and all (a smile is stroked). */
  const bounds = (...names: string[]) => {
    const rec = recordingCtx();
    for (const c of calls.filter((k) => names.includes(k.name))) {
      rec.ctx.save();
      rec.ctx.setTransform(c.m.a!, c.m.b!, c.m.c!, c.m.d!, c.m.e!, c.m.f!);
      c.run(rec.ctx);
      rec.ctx.restore();
    }
    return rec.bounds()!;
  };
  const eyes = fills('eyes');
  const own = eyes.filter((e) => e.style === TONES.eye);
  const face = {
    eyeTop: boxOf((own.length ? own : eyes).flatMap((e) => e.polys))!.y0,
    browTop: boxOf(eyes.flatMap((e) => e.polys))!.y0,
    mouthBottom: bounds('mouth', 'beak').y1,
  };
  faces.set(id, face);
  return face;
}
const TONES = { dark: '#201018', main: '#d07030', light: '#f0e0c0', accent: '#c05070', eye: '#102040', shine: '#f8f8f0', pattern: '#40a0a0', extra: '#a0a040' };

/** A pet for the layout's sums (as layout.test.ts makes one). */
function pet(stage: Stage, size: Size): Pet {
  return {
    id: `t-${stage}-${size}`, name: 'T', seed: 0, stage,
    genes: { speciesId: 1, formId: 1, patternId: 0, size, traits: [1, 2], favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0 },
    stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
    bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
    origin: { coopId: 'test', coopName: 'Test', how: 'hatched' },
  };
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('the soft hats', () => {
  it('are the 22 hats, each worn where its hat is', () => {
    expect(HATS).toHaveLength(22);
    expect(Object.keys(SOFT_HATS).sort()).toEqual(HATS.map((h) => h.key).sort());
    for (const h of HATS) {
      expect(softHatOf(h.id), h.key).toBe(SOFT_HATS[h.key]);
      expect(SOFT_HATS[h.key]!.spot, h.key).toBe(h.spot);
    }
  });

  it('every hat paints, and differs from every other in shape', () => {
    const shapes = HATS.map((h) => {
      const rec = recordingCtx();
      paintSoftHat(rec.ctx, h.id, 100);
      expect(rec.ops.filter((o) => o[0] === 'fill').length, h.key).toBeGreaterThan(5);
      return geometry(rec.ops);
    });
    expect(new Set(shapes).size).toBe(HATS.length);
  });

  it('each paints inside its box, which hugs it; a head hat rises from its origin, a neck item hangs from it', () => {
    for (const h of HATS) {
      const art = SOFT_HATS[h.key]!;
      const [x0, y0, x1, y1] = art.box;
      const b = paintedBox((g) => paintSoftHat(g, h.id, 100))!;
      expect(b.x0, h.key).toBeGreaterThanOrEqual(x0 - 0.01);
      expect(b.y0, h.key).toBeGreaterThanOrEqual(y0 - 0.01);
      expect(b.x1, h.key).toBeLessThanOrEqual(x1 + 0.01);
      expect(b.y1, h.key).toBeLessThanOrEqual(y1 + 0.01);
      // the box is the paint's own, within a unit or two (the icons centre on it, the room is kept with it)
      for (const [painted, declared] of [[b.x0, x0], [b.y0, y0], [b.x1, x1], [b.y1, y1]] as const) {
        expect(Math.abs(painted - declared), `${h.key} box [${x0}, ${y0}, ${x1}, ${y1}] vs [${b.x0.toFixed(1)}, ${b.y0.toFixed(1)}, ${b.x1.toFixed(1)}, ${b.y1.toFixed(1)}]`).toBeLessThan(2);
      }
      // a sane box: about as wide as the head (or neck) it fits (a clip, the daisy, a little narrower), centred on the origin
      expect(x1 - x0, h.key).toBeGreaterThan(50);
      expect(x1 - x0, h.key).toBeLessThan(150);
      expect(Math.abs((x0 + x1) / 2), h.key).toBeLessThan(8);
      if (h.spot === 'head') {
        expect(y0, h.key).toBeGreaterThanOrEqual(-75); // rises at most 3/4 of its width
        expect(y0, h.key).toBeLessThan(-30);
        expect(y1, h.key).toBeLessThanOrEqual(10); // dips a little round the head, never far down it
        expect(y1, h.key).toBeGreaterThan(0);
      } else {
        expect(y0, h.key).toBeGreaterThanOrEqual(-6); // tucked under the chin
        expect(y1, h.key).toBeGreaterThan(25);
        expect(y1, h.key).toBeLessThanOrEqual(70);
      }
    }
  });

  it('scales with the width it fits', () => {
    for (const h of HATS) {
      const one = paintedBox((g) => paintSoftHat(g, h.id, 100))!;
      const half = paintedBox((g) => paintSoftHat(g, h.id, 50))!;
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(half[k], `${h.key} ${k}`).toBeCloseTo(one[k] / 2, 6);
    }
  });

  it('keeps its old cell\'s main colours, in the soft style: no outline in plum or black', () => {
    const missing: string[] = [];
    for (const h of HATS) {
      const rec = recordingCtx();
      paintSoftHat(rec.ctx, h.id, 100);
      const used = coloursUsed(rec.ops);
      missing.push(...MAIN[h.key]!.filter((c) => !used.has(c.toLowerCase())).map((c) => `${h.key} ${c}`));
      expect(used.has(PLUM.toLowerCase()), `${h.key} plum`).toBe(false);
      for (const c of used) expect(/^#0{6}$|^black$|^rgba?\(0,\s*0,\s*0[,)]/.test(c), `${h.key} ${c}`).toBe(false);
      expect(rec.ops.some((o) => o[0] === 'stroke'), `${h.key} strokes`).toBe(false);
    }
    expect(missing).toEqual([]);
  });

  it('paints the same every time: no randomness', () => {
    for (const h of HATS) {
      const a = recordingCtx(), b = recordingCtx();
      paintSoftHat(a.ctx, h.id, 40);
      paintSoftHat(b.ctx, h.id, 40);
      expect(JSON.stringify(a.ops), h.key).toBe(JSON.stringify(b.ops));
    }
  });

  it('an unknown id (0, 23, 99, NaN, ...) paints nothing and has no art or place', () => {
    for (const id of UNKNOWN) {
      expect(softHatOf(id), String(id)).toBeUndefined();
      const rec = recordingCtx();
      paintSoftHat(rec.ctx, id, 100);
      expect(rec.ops, String(id)).toEqual([]);
      expect(softHatPlace(id, 'fox', 'adult', 'idle0'), String(id)).toBeUndefined();
    }
  });
});

describe('a hat worn on a soft pet', () => {
  // Where a hat lands is tested on what is drawn (`is drawn with its origin on the anchor ...`, below), against the
  // species' own anchors; here, the width.
  it('has a width that follows the idle anchor\'s, damped: a wider head wears a wider hat, by less than the heads differ', () => {
    for (const stage of STAGES) for (const h of [HATS[0]!, HATS[2]!]) {
      const worn = KEYS.map((key) => ({ a: SOFT_SPECIES[key]!.anchor(stage, 'idle0', h.spot).w, w: softHatPlace(h.id, key, stage, 'idle0')!.w }));
      const roomy = worn.filter(({ a }) => a > 0);
      const [narrow, wide] = [roomy.reduce((m, x) => (x.a < m.a ? x : m)), roomy.reduce((m, x) => (x.a > m.a ? x : m))];
      expect(wide.w, `${h.key} ${stage}`).toBeGreaterThan(narrow.w);
      // and it is damped: the widths differ less than the heads do
      expect(wide.w / narrow.w, `${h.key} ${stage}`).toBeLessThan(wide.a / narrow.a);
    }
  });

  it('is the same size in every frame: it does not grow or shrink as its pet moves', () => {
    for (const key of KEYS) for (const stage of STAGES) for (const h of HATS) {
      const ws = FRAME_ORDER.map((frame) => softHatPlace(h.id, key, stage, frame)!.w);
      expect(new Set(ws).size, `${h.key} on ${key} ${stage}`).toBe(1);
    }
  });

  it('is about the same size on every species: within a third of the stage\'s middling width', () => {
    for (const stage of STAGES) for (const h of HATS) {
      const ws = KEYS.map((key) => softHatPlace(h.id, key, stage, 'idle0')!.w);
      const mid = [...ws].sort((p, q) => p - q)[ws.length >> 1]!;
      for (const w of ws) {
        expect(w / mid, `${h.key} ${stage}`).toBeGreaterThan(0.66);
        expect(w / mid, `${h.key} ${stage}`).toBeLessThan(1.34);
      }
    }
  });

  it('a head hat sits above the eyes, every hat on every species, stage and frame; at most it touches a worried brow\'s tip', () => {
    for (const key of KEYS) for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const { eyeTop, browTop } = faceOf(key, stage, frame);
      const a = SOFT_SPECIES[key]!.anchor(stage, frame, 'head');
      expect(a.y, `${key} ${stage} ${frame}`).toBeLessThan(browTop);
      for (const h of HEAD) {
        const p = softHatPlace(h.id, key, stage, frame)!;
        const lowest = p.y + (SOFT_HATS[h.key]!.box[3] * p.w) / 100;
        const where = `${h.key} on ${key} ${stage} ${frame}: reaches ${lowest.toFixed(1)}, eyes from ${eyeTop.toFixed(1)}, brows from ${browTop.toFixed(1)}`;
        expect(lowest, where).toBeLessThan(eyeTop - 1);
        expect(lowest, where).toBeLessThan(browTop + 1);
      }
    }
  });

  it('a neck item hangs under the chin, below the mouth, above the feet', () => {
    for (const key of KEYS) for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const { mouthBottom } = faceOf(key, stage, frame);
      for (const h of NECK) {
        const p = softHatPlace(h.id, key, stage, frame)!;
        const [, y0, , y1] = SOFT_HATS[h.key]!.box;
        const where = `${h.key} on ${key} ${stage} ${frame}`;
        expect(p.y + (y0 * p.w) / 100, `${where}: top vs mouth ${mouthBottom.toFixed(1)}`).toBeGreaterThanOrEqual(mouthBottom - 1);
        expect(p.y + (y1 * p.w) / 100, where).toBeLessThanOrEqual(NECK_FLOOR + 1e-9);
      }
    }
  });

  it('keeps to the room over the pet\'s box: a head hat rises at most SOFT_HAT_RISE layout px where the pet may hop (an adult\'s other frames, SOFT_HAT_RISE + HOP_RISE); no hat reaches 2 px past a side', () => {
    expect(SOFT_HAT_RISE).toBe(3);
    for (const key of KEYS) for (const stage of STAGES) for (const frame of FRAME_ORDER) for (const h of HATS) {
      const p = softHatPlace(h.id, key, stage, frame)!;
      const [x0, y0, x1] = SOFT_HATS[h.key]!.box;
      const px = 100 / SIDE[stage]; // units per layout px
      const where = `${h.key} on ${key} ${stage} ${frame}`;
      const hops = frame === 'idle0' || frame === 'idle1';
      const rise = stage === 'baby' || hops ? SOFT_HAT_RISE : SOFT_HAT_RISE + HOP_RISE;
      // a quarter px under the room: a picture snapped to a device pixel may sit a fraction of one higher than drawn
      expect(p.y + (y0 * p.w) / 100, where).toBeGreaterThanOrEqual(-(rise - 0.25) * px - 1e-9);
      for (const flip of [false, true]) {
        const x = flip ? 100 - p.x : p.x;
        const [left, right] = flip ? [x - (x1 * p.w) / 100, x - (x0 * p.w) / 100] : [x + (x0 * p.w) / 100, x + (x1 * p.w) / 100];
        expect(left, where).toBeGreaterThanOrEqual(-2 * px);
        expect(right, where).toBeLessThanOrEqual(100 + 2 * px);
      }
    }
  });

  it('fits the room every pet canvas keeps over its pet: a hop and SOFT_HAT_RISE (an adult not hopping, SOFT_HAT_RISE + HOP_RISE)', () => {
    const moving: Record<string, boolean> = { scene: true, pet: true, preview: true, sparFight: false, sparResult: false };
    const short: string[] = [];
    for (const stage of STAGES) for (const size of ['small', 'normal', 'chonky'] as const) for (const key of Object.keys(PET_CANVASES) as (keyof typeof PET_CANVASES)[]) {
      const p = pet(stage, size);
      const { base, zoom } = petScale(p, key);
      const s = sizeScale(size, base);
      const room = (feetY(key) - zoom * spriteSize(p, base)) / (zoom * s); // layout px over the box
      // a hopping pet's hat, and an adult's in a frame where it does not hop
      const need = Math.max(moving[key] ? HOP_RISE + SOFT_HAT_RISE : SOFT_HAT_RISE, stage === 'adult' ? SOFT_HAT_RISE + HOP_RISE : 0);
      if (room < need - 1e-9) short.push(`${stage} ${size} ${key}: ${room.toFixed(2)} of ${need}`);
    }
    // The spar result's chonky adult fills its box to the top (its own art's 2 px over the box have the StillCanvas's room). Spar
    // canvases never show a hat, though: SparFight and SparResultCard draw a displayEntry, whose life has no hat.
    expect(short).toEqual(['adult chonky sparResult: 0.00 of 6']);
  });

  it('never paints outside its picture: every hat\'s paint, on every species and stage, lies inside the square it is cached in', () => {
    const made: { w: number; h: number; f: ReturnType<typeof fillCtx> }[] = [];
    setCanvasFactory((w, h) => {
      const f = fillCtx();
      made.push({ w, h, f });
      return { width: w, height: h, getContext: () => f.ctx } as unknown as HTMLCanvasElement;
    });
    for (const key of KEYS) for (const stage of STAGES) for (const h of HATS) for (const frame of ['idle0', 'sleep'] as const) {
      clearPictures();
      made.length = 0;
      drawSoftHat(canvasCtx(2).ctx, h.id, key, stage, frame, 3, 5, SIDE[stage] * 3, false, 2);
      expect(made, `${h.key} on ${key} ${stage}`).toHaveLength(1);
      const [{ w, h: ht, f }] = made as [{ w: number; h: number; f: ReturnType<typeof fillCtx> }];
      let b: Box | null = null;
      for (const fill of f.fills) {
        let fb = boxOf(fill.polys);
        for (const clip of fill.clips) {
          const c = boxOf(clip);
          if (fb && c) fb = { x0: Math.max(fb.x0, c.x0), y0: Math.max(fb.y0, c.y0), x1: Math.min(fb.x1, c.x1), y1: Math.min(fb.y1, c.y1) };
          if (fb && (fb.x0 > fb.x1 || fb.y0 > fb.y1)) fb = null;
        }
        if (fb) b = b ? { x0: Math.min(b.x0, fb.x0), y0: Math.min(b.y0, fb.y0), x1: Math.max(b.x1, fb.x1), y1: Math.max(b.y1, fb.y1) } : fb;
      }
      const where = `${h.key} on ${key} ${stage} ${frame}: paint ${JSON.stringify(b)} in ${w}x${ht}`;
      expect(b, where).not.toBeNull();
      expect(b!.x0, where).toBeGreaterThanOrEqual(0);
      expect(b!.y0, where).toBeGreaterThanOrEqual(0);
      expect(b!.x1, where).toBeLessThanOrEqual(w);
      expect(b!.y1, where).toBeLessThanOrEqual(ht);
    }
  });

  it('is drawn with its origin on the anchor scaled to the drawn pet, mirrored when flipped, for every species, stage, frame and spot', () => {
    setCanvasFactory(() => undefined); // painted straight on, so where its paint lands can be measured exactly
    const x = 30, y = 12, s = 3;
    for (const key of KEYS) for (const stage of STAGES) for (const frame of FRAME_ORDER) for (const id of [5, 10]) { // the nightcap and the scarf: neither is symmetric
      const size = SIDE[stage] * s;
      const spot = HATS[id - 1]!.spot;
      const a = SOFT_SPECIES[key]!.anchor(stage, frame, spot);
      const w = softHatPlace(id, key, stage, frame)!.w;
      for (const flip of [false, true]) {
        const where = `${HATS[id - 1]!.key} on ${key} ${stage} ${frame}${flip ? ' flipped' : ''}`;
        const ox = x + ((flip ? 100 - a.x : a.x) * size) / 100, oy = y + (a.y * size) / 100;
        const drawn = paintedBox((g) => expect(drawSoftHat(g, id, key, stage, frame, x, y, size, flip, 1)).toBe(true))!;
        // the hat alone at its origin, as wide as it is worn, mirrored about it when flipped
        const own = paintedBox((g) => paintSoftHat(g, id, (w * size) / 100), (g) => { g.translate(ox, oy); if (flip) g.scale(-1, 1); })!;
        for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(drawn[k], `${where} ${k}`).toBeCloseTo(own[k], 6);
        const sq = softHatSquare(softHatPlace(id, key, stage, frame)!, x, y, size, flip);
        expect(sq.ox, where).toBeCloseTo(ox, 9);
        expect(sq.oy, where).toBeCloseTo(oy, 9);
      }
    }
  });

  it('is one picture per hat and size, made at the size it lands, blitted unscaled on a device pixel; mirrored, the same picture mirrored', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = canvasCtx(2);
    rec.ctx.translate(0.3, 0);
    expect(drawSoftHat(rec.ctx, 1, 'fox', 'adult', 'idle0', 10.1, 20.6, 72, false, 2)).toBe(true);
    expect(drawSoftHat(rec.ctx, 1, 'fox', 'adult', 'idle0', 110.1, 20.6, 72, true, 2)).toBe(true);
    expect(drawSoftHat(rec.ctx, 1, 'fox', 'adult', 'idle1', 210.1, 20.6, 72, false, 2)).toBe(true);
    expect(pictureCount()).toBe(1);
    const sq = softHatSquare(softHatPlace(1, 'fox', 'adult', 'idle0')!, 10.1, 20.6, 72, false);
    expect(made).toEqual([[Math.round(sq.side * 2), Math.round(sq.side * 2)]]);
    const [plain, mirrored] = blits(rec.ops) as [string, HTMLCanvasElement, number, number, number, number][];
    expect(plain![1]).toBe(mirrored![1]);
    // unscaled: its size on the canvas is its size in device px
    expect(plain![4] * 2).toBeCloseTo(plain![1].width, 9);
    expect(plain![5] * 2).toBeCloseTo(plain![1].height, 9);
    const whole = (v: number): number => Math.abs(v - Math.round(v));
    expect(whole((plain![2] + 0.3) * 2)).toBeLessThan(1e-9);
    expect(whole(plain![3] * 2)).toBeLessThan(1e-9);
    // and it lands on its square, within a device px
    expect(Math.abs(plain![2] - sq.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(plain![3] - sq.y)).toBeLessThanOrEqual(0.5);
    // the mirrored blit is a scale(-1, 1) about its square
    const i = rec.ops.indexOf(mirrored!);
    expect(rec.ops[i - 1]).toEqual(['scale', -1, 1]);
    // another hat, or the same hat at another size, is another picture
    drawSoftHat(rec.ctx, 2, 'fox', 'adult', 'idle0', 0, 0, 72, false, 2);
    drawSoftHat(rec.ctx, 1, 'fox', 'baby', 'idle0', 0, 0, 48, false, 2);
    expect(pictureCount()).toBe(3);
  });

  it('an unknown hat draws nothing on a soft pet; a species without soft art gets no hat (false, nothing drawn)', () => {
    setCanvasFactory(recordingCanvas);
    for (const id of UNKNOWN) {
      const rec = canvasCtx(2);
      expect(drawSoftHat(rec.ctx, id, 'fox', 'baby', 'idle0', 0, 0, 32, false, 2), String(id)).toBe(true);
      expect(rec.ops, String(id)).toEqual([]);
    }
    const rec = canvasCtx(2);
    expect(drawSoftHat(rec.ctx, 1, 'nope', 'baby', 'idle0', 0, 0, 32, false, 2)).toBe(false);
    expect(drawSoftHat(rec.ctx, 1, 'toString', 'baby', 'idle0', 0, 0, 32, false, 2)).toBe(false);
    expect(rec.ops).toEqual([]);
  });
});

describe('drawSoftHatIcon', () => {
  it('draws each hat centred in its tile, filling about four fifths of it, as one unscaled blit', () => {
    for (const h of HATS) {
      setCanvasFactory(() => undefined);
      const b = paintedBox((g) => drawSoftHatIcon(g, h.id, 6, 4, 24, 1))!;
      const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      expect(Math.abs(cx - 18), `${h.key} across`).toBeLessThan(1);
      expect(Math.abs(cy - 16), `${h.key} down`).toBeLessThan(1);
      const fill = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 24;
      expect(fill, h.key).toBeGreaterThan(0.72);
      expect(fill, h.key).toBeLessThan(0.86);
      setCanvasFactory(recordingCanvas);
      const rec = canvasCtx(2);
      drawSoftHatIcon(rec.ctx, h.id, 6, 4, 24, 2);
      const [blit] = blits(rec.ops) as [string, HTMLCanvasElement, number, number, number, number][];
      expect(blits(rec.ops), h.key).toHaveLength(1);
      expect([blit![2], blit![3], blit![4], blit![5]], h.key).toEqual([6, 4, 24, 24]);
      expect(blit![1].width, h.key).toBe(48);
    }
  });

  it('an unknown id draws nothing', () => {
    setCanvasFactory(recordingCanvas);
    for (const id of UNKNOWN) {
      const rec = canvasCtx(2);
      drawSoftHatIcon(rec.ctx, id, 0, 0, 24, 2);
      expect(rec.ops, String(id)).toEqual([]);
    }
  });
});
