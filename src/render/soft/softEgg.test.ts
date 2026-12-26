import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SPECIES } from '../../data';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { EGG_FRAME_ORDER, type EggFrameKey } from '../sprites';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { SOFT_EGGS, drawSoftEgg, paintSoftEgg, softEggNestLift, softEggSilhouette } from './softEgg';
import { petTones, type PetTones } from './softPet';

const HYBRIDS = SPECIES.filter((s) => s.kind === 'hybrid').map((s) => s.key);
const KINDS = ['plain', ...HYBRIDS];

/** One colour per role, none used for anything else; as an egg's, `pattern` is `extra`. */
const MARKED: PetTones = {
  dark: '#201018', main: '#d07030', light: '#f0e0c0', accent: '#c05070', eye: '#102040', shine: '#f8f8f0', pattern: '#a0a040', extra: '#a0a040',
};
/** Another set, every role a different colour from MARKED's. */
const OTHER: PetTones = {
  dark: '#182028', main: '#3070d0', light: '#c0e0f0', accent: '#50c070', eye: '#402010', shine: '#f0f8f8', pattern: '#40a0a0', extra: '#40a0a0',
};

/** A species' egg tones, as petRenderer gives them: form 1, `pattern` replaced by `extra`. */
function eggTones(key: string): PetTones {
  const form = SPECIES.find((s) => s.key === key)!.forms[0]!;
  return petTones({ ...form, colors: { ...form.colors, pattern: form.colors.extra } });
}

function painted(kind: string, frame: EggFrameKey, tones: PetTones = MARKED) {
  const rec = recordingCtx();
  paintSoftEgg(rec.ctx, kind, frame, tones);
  return rec;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
type Poly = readonly (readonly [number, number])[];
const boxOf = (polys: readonly Poly[]): Box | null => {
  const pts = polys.flat();
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/**
 * Where a paint put paint, clips counted: each fill's box cut to the boxes of the clips it was filled inside (a mark
 * laid over the whole box but kept to the shell paints only the shell). Strokes count only inside their clips (the
 * crack is stroked inside the shell), so they are left out. In the context's outermost units.
 */
function paintedBox(paint: (g: CanvasRenderingContext2D) => void, setup?: (g: CanvasRenderingContext2D) => void): Box | null {
  const f = fillCtx();
  setup?.(f.ctx);
  paint(f.ctx);
  return boxOfFills(f.fills);
}

/** The box of some fills, each cut to the boxes of its clips. */
function boxOfFills(fills: ReturnType<typeof fillCtx>['fills']): Box | null {
  let all: Box | null = null;
  for (const fill of fills) {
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
const eggBox = (kind: string, frame: EggFrameKey): Box | null => paintedBox((g) => paintSoftEgg(g, kind, frame, MARKED));

/** The egg alone: its paint less its contact shadow (the first fill, a flat ellipse under it), and the shadow's box. */
function shellAndShadow(kind: string, frame: EggFrameKey): { shell: Box; shadow: Box } {
  const f = fillCtx();
  paintSoftEgg(f.ctx, kind, frame, MARKED);
  const [shadow, ...rest] = f.fills;
  return { shell: boxOfFills(rest)!, shadow: boxOfFills([shadow!])! };
}

/** Every colour a paint used: flat fill and stroke styles and gradient stops. */
function coloursUsed(ops: unknown[][]): Set<string> {
  const out = new Set<string>();
  for (const o of ops) {
    if (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle') && typeof o[2] === 'string') out.add(o[2]);
    if (o[0] === 'addColorStop') out.add(o[2] as string);
  }
  return out;
}

/** A paint's geometry alone: its ops with every colour taken out, so two paints that differ only in colour are equal. */
const geometry = (ops: unknown[][]): string => JSON.stringify(ops.filter((o) => o[0] !== 'addColorStop' && !(o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle'))));

const isBlack = (c: string): boolean => /^#0{6}$/i.test(c) || c === 'black' || /^rgba?\(0,\s*0,\s*0[,)]/.test(c);

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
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

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('the soft eggs', () => {
  it('are the plain egg and each hybrid\'s own, by its species key', () => {
    expect(HYBRIDS).toHaveLength(8);
    expect(Object.keys(SOFT_EGGS).sort()).toEqual([...KINDS].sort());
  });

  it('the eight hybrid eggs differ from the plain egg and from each other in shape or marking, not only in colour', () => {
    for (const frame of EGG_FRAME_ORDER) {
      const shapes = KINDS.map((k) => geometry(painted(k, frame).ops));
      expect(new Set(shapes).size, frame).toBe(KINDS.length);
    }
    // and each is wider or taller than the plain egg somewhere, or marked where the plain egg is not: its bounds or paint differ
    const plain = eggBox('plain', 'egg0')!;
    for (const k of HYBRIDS) {
      const b = eggBox(k, 'egg0')!;
      const sameBox = (['x0', 'y0', 'x1', 'y1'] as const).every((s) => Math.abs(b[s] - plain[s]) < 0.5);
      expect(sameBox, `${k} has the plain egg's outline`).toBe(false);
    }
  });
});

describe.each(KINDS)('the %s egg', (kind) => {
  it('paints every frame inside its box, the egg itself resting on its bottom edge over a flat contact shadow, filling most of it across', () => {
    for (const frame of EGG_FRAME_ORDER) {
      const { ops } = painted(kind, frame);
      expect(ops.filter((o) => o[0] === 'fill').length, frame).toBeGreaterThan(6);
      const b = eggBox(kind, frame)!;
      expect(b.x0, frame).toBeGreaterThanOrEqual(0);
      expect(b.y0, frame).toBeGreaterThanOrEqual(0);
      expect(b.x1, frame).toBeLessThanOrEqual(100);
      expect(b.y1, frame).toBeLessThanOrEqual(100);
      // the egg itself, its shadow left out (its own-colour edge counted): on the bottom edge, within a unit of it
      const { shell, shadow } = shellAndShadow(kind, frame);
      expect(shell.y1, frame).toBeGreaterThan(99);
      expect(shell.y1, frame).toBeLessThanOrEqual(100);
      expect(shell.x1 - shell.x0, frame).toBeGreaterThan(60);
      // the shadow: flat, under the egg's bottom, inside the box
      expect(shadow.y1 - shadow.y0, frame).toBeLessThan(6);
      expect(shadow.y0, frame).toBeGreaterThan(93);
      expect(shadow.y1, frame).toBeGreaterThanOrEqual(shell.y1 - 1);
      expect(shadow.y1, frame).toBeLessThanOrEqual(100);
    }
  });

  it('its three frames differ: egg1 rocks, crack adds a crack kept to the shell', () => {
    const egg0 = painted(kind, 'egg0'), egg1 = painted(kind, 'egg1'), crack = painted(kind, 'crack');
    expect(new Set([egg0, egg1, crack].map((r) => JSON.stringify(r.ops))).size).toBe(3);
    expect(egg1.ops.some((o) => o[0] === 'rotate')).toBe(true);
    // crack is egg0 with more on it, painted where egg0 is (before the set-down is undone): the crack, stroked inside a clip
    const n = egg0.ops.length - 1;
    expect(egg0.ops[n]).toEqual(['restore']);
    expect(JSON.stringify(crack.ops.slice(0, n))).toBe(JSON.stringify(egg0.ops.slice(0, n)));
    expect(crack.ops.at(-1)).toEqual(['restore']);
    const extra = crack.ops.slice(n, -1);
    expect(extra.some((o) => o[0] === 'clip')).toBe(true);
    expect(extra.filter((o) => o[0] === 'stroke').length).toBeGreaterThan(0);
  });

  it('every colour comes from its tones: two sets of tones, every role different, share no colour at all', () => {
    for (const frame of EGG_FRAME_ORDER) {
      const a = coloursUsed(painted(kind, frame, MARKED).ops), b = coloursUsed(painted(kind, frame, OTHER).ops);
      expect(a.size, frame).toBeGreaterThan(3);
      // a colour not made from the tones (a fixed white, a fixed shadow) would show in both
      expect([...a].filter((c) => b.has(c)), frame).toEqual([]);
    }
    const fox = coloursUsed(painted(kind, 'egg0', eggTones('fox')).ops);
    expect(fox.has(eggTones('fox').main)).toBe(true);
  });

  it('nothing is black; no stroke on the egg is over 2 units; the crack is a groove 2.6 to 3 units wide', () => {
    for (const key of ['fox', 'penguin', ...HYBRIDS]) {
      const t = eggTones(key);
      for (const frame of EGG_FRAME_ORDER) {
        const { ops } = painted(kind, frame, t);
        for (const c of coloursUsed(ops)) expect(isBlack(c), `${key} ${frame} ${c}`).toBe(false);
        // the egg's own strokes: all of egg0 and egg1, and the crack frame up to its crack (egg0's ops)
        const own = frame === 'crack' ? ops.slice(0, painted(kind, 'egg0', t).ops.length - 1) : ops;
        let width = 1;
        for (const o of own) {
          if (o[0] === 'set' && o[1] === 'lineWidth') width = o[2] as number;
          if (o[0] === 'stroke') expect(width, `${key} ${frame}`).toBeLessThanOrEqual(2);
        }
      }
    }
    // the crack: a lit lip, then the groove over it, the widest stroke there
    const { ops } = painted(kind, 'crack');
    const crack = ops.slice(painted(kind, 'egg0').ops.length - 1);
    const widths: number[] = [];
    let width = 1;
    for (const o of crack) {
      if (o[0] === 'set' && o[1] === 'lineWidth') width = o[2] as number;
      if (o[0] === 'stroke') widths.push(width);
    }
    const groove = Math.max(...widths);
    expect(groove).toBeGreaterThanOrEqual(2.6);
    expect(groove).toBeLessThanOrEqual(3);
    expect(widths.at(-1)).toBe(groove);
  });

  it('is marked in its extra colour (the egg\'s pattern), kept to the egg', () => {
    const { ops } = painted(kind, 'egg0');
    expect(coloursUsed(ops).has(MARKED.extra)).toBe(true);
  });
});

describe('softEggNestLift', () => {
  it("lifts the puddleguin's egg in the nest, its feet and puddle being its lowest part; every other egg sits at 0", () => {
    for (const k of KINDS) expect(softEggNestLift(k), k).toBe(k === 'puddleguin' ? 6 : 0);
    expect(softEggNestLift('unicorn')).toBe(0);
    expect(softEggNestLift('toString')).toBe(0);
  });
});

describe('drawSoftEgg', () => {
  it('under scale(2, 2) blits one picture made at the size it lands, unscaled, in its square', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    for (const density of [1, 2]) {
      clearPictures();
      made.length = 0;
      const rec = canvasCtx(density);
      rec.ctx.scale(2, 2);
      drawSoftEgg(rec.ctx, 'emberfox', 'egg0', MARKED, 10, 20, 32, density);
      const box = 32 * 2 * density;
      expect(made).toEqual([[box, box]]);
      const [b] = blits(rec.ops);
      const [, img, x, y, w, h] = b! as [string, HTMLCanvasElement, number, number, number, number];
      expect(w).toBe(img.width / density / 2);
      expect(h).toBe(img.height / density / 2);
      expect([x, y, w, h]).toEqual([10, 20, 32, 32]);
    }
  });

  it('honours the context scale, and a context without getTransform draws at the density', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const zoomed = canvasCtx(2);
    zoomed.ctx.scale(3, 3);
    drawSoftEgg(zoomed.ctx, 'plain', 'egg1', MARKED, 0, 0, 16, 2);
    expect(made[0]).toEqual([96, 96]);
    const plain = { drawImage: () => {}, save() {}, restore() {}, translate() {}, scale() {} } as unknown as CanvasRenderingContext2D;
    drawSoftEgg(plain, 'plain', 'egg1', MARKED, 0, 0, 16, 2);
    expect(made[1]).toEqual([32, 32]);
  });

  it('lands on a device pixel', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    rec.ctx.translate(0.3, 0);
    drawSoftEgg(rec.ctx, 'plain', 'egg0', MARKED, 10.1, 20.6, 32, 2);
    const [, , x, y] = blits(rec.ops)[0]! as [string, unknown, number, number];
    const whole = (v: number): number => Math.abs(v - Math.round(v));
    expect(whole((x + 0.3) * 2)).toBeLessThan(1e-9);
    expect(whole(y * 2)).toBeLessThan(1e-9);
  });

  it('keeps one picture per kind, frame and tones; an unknown kind is the plain egg', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    drawSoftEgg(rec.ctx, 'plain', 'egg0', MARKED, 0, 0, 32, 2);
    drawSoftEgg(rec.ctx, 'plain', 'egg0', MARKED, 40, 0, 32, 2);
    drawSoftEgg(rec.ctx, 'unicorn', 'egg0', MARKED, 80, 0, 32, 2);
    drawSoftEgg(rec.ctx, 'toString', 'egg0', MARKED, 80, 0, 32, 2);
    expect(pictureCount()).toBe(1);
    const imgs = blits(rec.ops).map((o) => o[1]);
    expect(new Set(imgs).size).toBe(1);
    drawSoftEgg(rec.ctx, 'plain', 'crack', MARKED, 0, 0, 32, 2);
    drawSoftEgg(rec.ctx, 'bogalotl', 'egg0', MARKED, 0, 0, 32, 2);
    drawSoftEgg(rec.ctx, 'plain', 'egg0', eggTones('fox'), 0, 0, 32, 2);
    expect(pictureCount()).toBe(4);
  });

  it('without a canvas for the picture, paints straight onto the context inside its square, never throwing', () => {
    setCanvasFactory(() => undefined);
    for (const kind of KINDS) for (const frame of EGG_FRAME_ORDER) {
      const rec = canvasCtx(2);
      drawSoftEgg(rec.ctx, kind, frame, MARKED, 100, 60, 64, 2);
      expect(blits(rec.ops)).toEqual([]);
      expect(rec.ops.filter((o) => o[0] === 'fill').length).toBeGreaterThan(6);
      // device px: the context is scaled by the density
      const b = paintedBox((g) => drawSoftEgg(g, kind, frame, MARKED, 100, 60, 64, 2), (g) => g.setTransform(2, 0, 0, 2, 0, 0))!;
      expect(b.x0, `${kind} ${frame}`).toBeGreaterThanOrEqual(200 - 1e-6);
      expect(b.x1, `${kind} ${frame}`).toBeLessThanOrEqual(328 + 1e-6);
      expect(b.y0, `${kind} ${frame}`).toBeGreaterThanOrEqual(120 - 1e-6);
      expect(b.y1, `${kind} ${frame}`).toBeLessThanOrEqual(248 + 1e-6);
    }
  });

  it('leaves the smoothing setting as it found it', () => {
    setCanvasFactory(recordingCanvas);
    for (const smooth of [false, true]) {
      const rec = canvasCtx(2);
      rec.ctx.imageSmoothingEnabled = smooth;
      rec.ops.length = 0;
      drawSoftEgg(rec.ctx, 'plain', 'egg0', MARKED, 0, 0, 32, 2);
      expect(rec.ctx.imageSmoothingEnabled).toBe(smooth);
      expect(rec.ops.some((o) => o[0] === 'set' && o[1] === 'imageSmoothingEnabled')).toBe(false);
    }
  });
});

describe('softEggSilhouette', () => {
  it('is the plain egg\'s shape in one colour, with the plain egg\'s bounds', () => {
    setCanvasFactory(() => undefined); // painted straight on, so every call can be seen
    const rec = canvasCtx(1);
    softEggSilhouette(rec.ctx, 0, 0, 100, '#6a5a7a', 1);
    expect([...coloursUsed(rec.ops)]).toEqual(['#6a5a7a']);
    expect(rec.ops.some((o) => o[0] === 'set' && o[1] === 'globalAlpha')).toBe(false);
    const b = paintedBox((g) => softEggSilhouette(g, 0, 0, 100, '#6a5a7a', 1))!;
    const egg = shellAndShadow('plain', 'egg0').shell;
    // the egg's own bounds (its contact shadow left out), less its own-colour edge to the lower right
    expect(b.x0).toBeCloseTo(egg.x0, 6);
    expect(b.y0).toBeCloseTo(egg.y0, 6);
    expect(b.x1).toBeLessThanOrEqual(egg.x1);
    expect(b.y1).toBeLessThanOrEqual(egg.y1);
    expect(egg.x1 - b.x1).toBeLessThan(2);
    expect(egg.y1 - b.y1).toBeLessThan(2);
  });

  it('blits one cached picture', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = canvasCtx(2);
    softEggSilhouette(rec.ctx, 0, 0, 48, '#6a5a7a', 2);
    softEggSilhouette(rec.ctx, 50, 0, 48, '#6a5a7a', 2);
    expect(made).toEqual([[96, 96]]);
    expect(blits(rec.ops)).toHaveLength(2);
  });
});
