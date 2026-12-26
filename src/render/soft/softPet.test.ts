import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPECIES } from '../../data';
import type { Stage } from '../../core/types';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { FRAME_ORDER, type FrameKey } from '../sprites';
import { rgba } from './softKit';
import { clearPictures, hasPicture, picture, pictureBytes, pictureCount, SOFT_CACHE_BYTES, setCanvasFactory } from './softCache';
import {
  FACES, antler, antlerEnds, baseBand, batWing, beak, bubble, capPath, clover, crownAnchors, ear, eggPath, eyeRing, faceMask, faceOf, featherAt, featherWing, fillIn, flame, gill, gillFrills, gloss, horn, jelly, jellyAnchors, jellyLook, jellyTop, leaf,
  lerp, limb, mouth, oval, longEar, owlWings, paintFlat, petTones, quillStreaks, ruffPath, scallop, speckles, spikes, spinePath, spines, spiral, squashed, tailBands, tailPath, toes, tone, tuft,
  turned, wing, type PetPaint, type PetTones, type Pt, type SpineRing,
} from './softPet';
import { drawSoftPet, softPetMargin, softPetSilhouette } from './softPetDraw';
import { SOFT_SPECIES } from './pets';

/**
 * The kit's head, eyes, mouth and beak, watched: while `probe.parts` is a list, each call a species makes is kept (with
 * the transform it was drawn under), so a test can paint that one part alone and see where it went. The shared tests
 * find a species' head, face and mouth this way, so every species paints them with these parts.
 */
const probe = vi.hoisted(() => ({
  parts: null as null | { name: string; run: (g: CanvasRenderingContext2D) => void; m: DOMMatrix2DInit }[],
  /** Parts left unpainted while set (only parts that return nothing): a paint without them, to compare the rest. */
  skip: null as null | Set<string>,
}));
vi.mock('./softPet', async (importOriginal) => {
  const kit = await importOriginal<typeof import('./softPet')>();
  const watch = <A extends unknown[], R>(name: string, fn: (g: CanvasRenderingContext2D, ...a: A) => R) =>
    (g: CanvasRenderingContext2D, ...a: A): R => {
      probe.parts?.push({ name, run: (h) => void fn(h, ...a), m: g.getTransform() });
      if (probe.skip?.has(name)) return undefined as R;
      return fn(g, ...a);
    };
  return { ...kit, head: watch('head', kit.head), eyes: watch('eyes', kit.eyes), mouth: watch('mouth', kit.mouth), beak: watch('beak', kit.beak) };
});

// Every species with soft art runs these tests (Tasks 3 to 6 add theirs to SOFT_SPECIES).
const KEYS = Object.keys(SOFT_SPECIES);
const STAGES: readonly Stage[] = ['baby', 'adult'];
const PATTERNS = [0, 1, 2, 3] as const;
/** 2 layout px in the 100-unit box: a baby's box is 16 layout px, an adult's 24. */
const REACH: Record<Stage, number> = { baby: 200 / 16, adult: 200 / 24 };

/** One colour per role, none of them used for anything else, so a colour tells which role painted it. */
const MARKED: PetTones = {
  dark: '#201018', main: '#d07030', light: '#f0e0c0', accent: '#c05070', eye: '#102040', shine: '#f8f8f0', pattern: '#40a0a0', extra: '#a0a040',
};

const speciesOf = (key: string) => SPECIES.find((s) => s.key === key)!;
const paintOf = (stage: Stage, frame: FrameKey, pattern: PetPaint['pattern'] = 0, tones: PetTones = MARKED): PetPaint => ({ stage, frame, tones, pattern });

/** Paints a species into its unit box on a recording context. */
function painted(key: string, p: PetPaint) {
  const rec = recordingCtx();
  SOFT_SPECIES[key]!.paint(rec.ctx, p);
  return rec;
}

/** A gradient stand-in that remembers its colours. */
interface Grad { stops: string[]; addColorStop(o: number, c: string): void }

/**
 * The bounds of only what is filled in `colour` (flat, or a gradient with it as a stop): every other fill and every
 * stroke is skipped, so the recording context's bounds hold just those shapes.
 */
function boundsOf(key: string, p: PetPaint, colour: string) {
  const rec = recordingCtx();
  const grad = (): Grad => { const g: Grad = { stops: [], addColorStop: (_o, c) => void g.stops.push(c) }; return g; };
  const real = rec.ctx as unknown as Record<string, unknown>;
  const only = new Proxy(real, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return grad;
      if (k === 'stroke' || k === 'fillRect' || k === 'drawImage') return () => {};
      if (k === 'fill') {
        return () => {
          const style = t.fillStyle as string | Grad;
          const colours = typeof style === 'string' ? [style] : style?.stops ?? [];
          if (colours.includes(colour)) (t.fill as () => void)();
        };
      }
      const v = t[k as string];
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
    set(t, k, v) { t[k as string] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  SOFT_SPECIES[key]!.paint(only, p);
  return rec.bounds();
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

type Box = { x0: number; y0: number; x1: number; y1: number };
const union = (bs: (Box | null)[]): Box | null => bs.reduce<Box | null>((u, b) => (!b ? u : !u ? b : {
  x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1),
}), null);

/** A paint flattened (to ask where it painted), and each of its watched parts painted alone: their fills and bounds. */
function anatomy(key: string, p: PetPaint) {
  const all = fillCtx();
  probe.parts = [];
  SOFT_SPECIES[key]!.paint(all.ctx, p);
  const calls = probe.parts;
  probe.parts = null;
  const part = (...names: string[]) => {
    const fill = fillCtx(), rec = recordingCtx();
    for (const c of calls.filter((k) => names.includes(k.name))) {
      for (const g of [fill.ctx, rec.ctx]) {
        g.save();
        g.setTransform(c.m.a!, c.m.b!, c.m.c!, c.m.d!, c.m.e!, c.m.f!);
        c.run(g);
        g.restore();
      }
    }
    return { fill, bounds: rec.bounds() };
  };
  return { all, head: part('head'), eyes: part('eyes'), mouth: part('mouth', 'beak') };
}
const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('petTones', () => {
  it('gives the form its eight colours, the outline role as the dark tone', () => {
    const red = speciesOf('fox').forms[0]!;
    expect(petTones(red)).toEqual({ dark: '#3d2b40', main: '#ef8f4f', light: '#fff4e0', accent: '#e46a8c', eye: '#2a1d2e', shine: '#fff4e0', pattern: '#f3e2c4', extra: '#f7c84a' });
  });
});

describe.each(KEYS)('soft %s', (key) => {
  const species = SOFT_SPECIES[key]!;

  it('paints something in every stage × frame × pattern, inside the box plus 2 layout px at the top and sides, nothing below y = 100', () => {
    for (const stage of STAGES) for (const frame of FRAME_ORDER) for (const pattern of PATTERNS) {
      const where = `${stage} ${frame} ${pattern}`;
      const { ops, bounds } = painted(key, paintOf(stage, frame, pattern));
      expect(ops.filter((o) => o[0] === 'fill').length, where).toBeGreaterThan(10);
      const b = bounds()!;
      const m = REACH[stage] + 1e-6;
      expect(b.x0, where).toBeGreaterThanOrEqual(-m);
      expect(b.x1, where).toBeLessThanOrEqual(100 + m);
      expect(b.y0, where).toBeGreaterThanOrEqual(-m);
      expect(b.y1, where).toBeLessThanOrEqual(100 + 1e-6);
      // it stands on the bottom of its box, and fills most of it across
      expect(b.y1, where).toBeGreaterThan(97);
      expect(b.x1 - b.x0, where).toBeGreaterThan(60);
    }
  });

  it('idle1 is not idle0, and each of the six frames differs from idle0', () => {
    for (const stage of STAGES) {
      const idle = JSON.stringify(painted(key, paintOf(stage, 'idle0')).ops);
      for (const frame of FRAME_ORDER.slice(1)) expect(JSON.stringify(painted(key, paintOf(stage, frame)).ops), `${stage} ${frame}`).not.toBe(idle);
      // and the frames differ from each other too
      const all = FRAME_ORDER.map((f) => JSON.stringify(painted(key, paintOf(stage, f)).ops));
      expect(new Set(all).size, stage).toBe(FRAME_ORDER.length);
    }
  });

  it('idle1 is idle0 with its eyes closed: the eyes differ, and with the eyes left out every op is the same', () => {
    const eyesOf = (p: PetPaint): string => {
      probe.parts = [];
      painted(key, p);
      const calls = probe.parts.filter((c) => c.name === 'eyes');
      probe.parts = null;
      const rec = recordingCtx();
      for (const c of calls) c.run(rec.ctx);
      return JSON.stringify(rec.ops);
    };
    for (const stage of STAGES) for (const pattern of PATTERNS) {
      const where = `${stage} ${pattern}`;
      expect(eyesOf(paintOf(stage, 'idle1', pattern)), where).not.toBe(eyesOf(paintOf(stage, 'idle0', pattern)));
      probe.skip = new Set(['eyes']);
      try {
        const rest0 = JSON.stringify(painted(key, paintOf(stage, 'idle0', pattern)).ops);
        expect(JSON.stringify(painted(key, paintOf(stage, 'idle1', pattern)).ops), where).toBe(rest0);
      } finally {
        probe.skip = null;
      }
    }
  });

  it('two forms differ in the colours used, and every colour comes from the form', () => {
    const forms = speciesOf(key).forms;
    for (const stage of STAGES) {
      const used = forms.map((f) => coloursUsed(painted(key, paintOf(stage, 'idle0', 0, petTones(f))).ops));
      for (let i = 0; i < forms.length; i++) for (let j = i + 1; j < forms.length; j++) {
        expect([...used[i]!].sort(), `${stage} ${forms[i]!.key} / ${forms[j]!.key}`).not.toEqual([...used[j]!].sort());
      }
    }
    // the main colour itself is painted
    const red = petTones(forms[0]!);
    expect(coloursUsed(painted(key, paintOf('baby', 'idle0', 0, red)).ops).has(red.main)).toBe(true);
  });

  it('patterns 0 to 3 give four different paints, each pattern in the pattern colour, inside the body', () => {
    for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const where = `${stage} ${frame}`;
      const lists = PATTERNS.map((n) => JSON.stringify(painted(key, paintOf(stage, frame, n)).ops));
      expect(new Set(lists).size, where).toBe(4);
      expect(boundsOf(key, paintOf(stage, frame, 0), MARKED.pattern), `${where}: no pattern colour without a pattern`).toBeNull();
      const body = painted(key, paintOf(stage, frame, 0)).bounds()!;
      for (const n of [1, 2, 3] as const) {
        const pb = boundsOf(key, paintOf(stage, frame, n), MARKED.pattern);
        expect(pb, `${where} pattern ${n}`).not.toBeNull();
        expect(pb!.x0, `${where} ${n}`).toBeGreaterThanOrEqual(body.x0 - 1e-6);
        expect(pb!.x1, `${where} ${n}`).toBeLessThanOrEqual(body.x1 + 1e-6);
        expect(pb!.y0, `${where} ${n}`).toBeGreaterThanOrEqual(body.y0 - 1e-6);
        expect(pb!.y1, `${where} ${n}`).toBeLessThanOrEqual(body.y1 + 1e-6);
        // a pattern adds nothing outside the pet
        expect(painted(key, paintOf(stage, frame, n)).bounds(), `${where} ${n}`).toEqual(body);
      }
    }
  });

  it('every pattern fill is clipped to the body', () => {
    for (const stage of STAGES) for (const n of [1, 2, 3] as const) {
      const { ops } = painted(key, paintOf(stage, 'idle0', n));
      const clipped: boolean[] = [false];
      let style: unknown;
      for (const o of ops) {
        if (o[0] === 'save') clipped.push(clipped.at(-1)!);
        else if (o[0] === 'restore') clipped.pop();
        else if (o[0] === 'clip') clipped[clipped.length - 1] = true;
        else if (o[0] === 'set' && o[1] === 'fillStyle') style = o[2];
        else if (o[0] === 'fill' && style === MARKED.pattern) expect(clipped.at(-1), `${stage} ${n}`).toBe(true);
      }
    }
  });

  it('no black, no outline: black only when the form says so, and no stroke wider than 2 units in the dark tone', () => {
    for (const form of speciesOf(key).forms) for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const t = petTones(form);
      const { ops } = painted(key, paintOf(stage, frame, 3, t));
      if (!isBlack(t.dark)) for (const c of coloursUsed(ops)) expect(isBlack(c), `${form.key} ${stage} ${frame} ${c}`).toBe(false);
      const darkRgb = rgba(t.dark, 1).replace(/,1\)$/, ',');
      let stroke: unknown, width = 1;
      for (const o of ops) {
        if (o[0] === 'set' && o[1] === 'strokeStyle') stroke = o[2];
        if (o[0] === 'set' && o[1] === 'lineWidth') width = o[2] as number;
        if (o[0] === 'stroke' && typeof stroke === 'string' && (stroke.startsWith(t.dark) || stroke.startsWith(darkRgb))) expect(width, `${form.key} ${stage} ${frame}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it('the head anchor is where a hat\'s bottom centre sits: on top of the head, as wide as the head there, the eyes all below it', () => {
    for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const where = `${stage} ${frame}`;
      const a = species.anchor(stage, frame, 'head');
      const { all, head, eyes } = anatomy(key, paintOf(stage, frame));
      // painted directly below it, within 3 units
      const under = steps(0, 3, 0.25).find((d) => all.paintedAt(a.x, a.y + d));
      expect(under, `${where}: nothing painted within 3 units under (${a.x}, ${a.y})`).toBeDefined();
      // on the head itself, and w is the head's own width there
      const onHead = steps(0, 3, 0.25).find((d) => head.fill.paintedAt(a.x, a.y + d));
      expect(onHead, `${where}: the head is not under the anchor`).toBeDefined();
      const [h0, h1] = head.fill.span(a.y + onHead!, a.x)!;
      const width = h1 - h0;
      expect(Math.abs(a.w - width), `${where}: w ${a.w}, the head is ${width.toFixed(1)} wide at y ${(a.y + onHead!).toFixed(1)}`).toBeLessThanOrEqual(Math.max(2, width * 0.15));
      // none of the face above it
      expect(eyes.bounds, where).not.toBeNull();
      expect(a.y, `${where}: eyes from y ${eyes.bounds!.y0.toFixed(1)}`).toBeLessThanOrEqual(eyes.bounds!.y0);
    }
  });

  it('the head painted with head() is solid at and above the head anchor, one run a row: quills, tufts, gills and ears are other parts, so w is the solid head\'s width', () => {
    for (const stage of STAGES) for (const frame of ['idle0', 'sleep', 'happy'] as const) {
      const where = `${stage} ${frame}`;
      const a = species.anchor(stage, frame, 'head');
      const { head } = anatomy(key, paintOf(stage, frame));
      const b = head.bounds!;
      for (let y = Math.max(b.y0, a.y - 14); y <= a.y + 1; y += 0.5) {
        let runs = 0, inRun = false;
        for (let x = b.x0 - 1; x <= b.x1 + 1; x += 0.5) {
          const on = head.fill.paintedAt(x, y);
          if (on && !inRun) runs++;
          inRun = on;
        }
        expect(runs, `${where}: the head is in ${runs} pieces at y ${y.toFixed(1)}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('the neck anchor is where a neck item\'s top centre sits: under the chin and the mouth, inside the body\'s painted width', () => {
    for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const where = `${stage} ${frame}`;
      const n = species.anchor(stage, frame, 'neck');
      const { all, head, mouth } = anatomy(key, paintOf(stage, frame));
      expect(mouth.bounds, where).not.toBeNull();
      expect(n.y, `${where}: the mouth reaches y ${mouth.bounds!.y1.toFixed(1)}`).toBeGreaterThan(mouth.bounds!.y1);
      expect(n.y, `${where}: the head reaches y ${head.bounds!.y1.toFixed(1)}`).toBeGreaterThanOrEqual(head.bounds!.y1);
      const row = all.span(n.y + 0.5, n.x);
      expect(row, `${where}: nothing painted under the neck anchor`).not.toBeNull();
      expect(n.w, where).toBeGreaterThan(10);
      expect(n.x - n.w / 2, `${where}: the body spans ${row![0].toFixed(1)} to ${row![1].toFixed(1)}`).toBeGreaterThanOrEqual(row![0]);
      expect(n.x + n.w / 2, `${where}: the body spans ${row![0].toFixed(1)} to ${row![1].toFixed(1)}`).toBeLessThanOrEqual(row![1]);
    }
  });

  it('an unknown frame or pattern paints idle0 without a pattern, and never throws', () => {
    for (const stage of STAGES) {
      const plain = JSON.stringify(painted(key, paintOf(stage, 'idle0', 0)).ops);
      expect(JSON.stringify(painted(key, paintOf(stage, 'yawn' as FrameKey, 0)).ops)).toBe(plain);
      expect(JSON.stringify(painted(key, paintOf(stage, 'idle0', 9 as PetPaint['pattern'])).ops)).toBe(plain);
      expect(() => species.anchor(stage, 'yawn' as FrameKey, 'head')).not.toThrow();
    }
  });
});

describe('drawSoftPet', () => {
  const RED = petTones(speciesOf('fox').forms[0]!);
  const FOX: PetPaint = { stage: 'baby', frame: 'idle0', tones: RED, pattern: 0 };

  it('under scale(2, 2) blits one picture made at the size it lands, unscaled, covering the box and its margin', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    for (const density of [1, 2]) {
      clearPictures();
      made.length = 0;
      const rec = canvasCtx(density);
      rec.ctx.scale(2, 2);
      expect(drawSoftPet(rec.ctx, 'fox', FOX, 1, 10, 20, 32, false, density)).toBe(true);
      // the box is 32 units × 2 (the context's scale) × density device px, with the margin round its top and sides
      const box = 32 * 2 * density;
      const m = Math.ceil(box * softPetMargin('baby'));
      expect(made).toEqual([[box + 2 * m, box + m]]);
      const [b] = blits(rec.ops);
      const [, img, x, y, w, h] = b! as [string, HTMLCanvasElement, number, number, number, number];
      // destination = backing ÷ density ÷ scale: never resampled
      expect(w).toBe(img.width / density / 2);
      expect(h).toBe(img.height / density / 2);
      expect(x + m / (2 * density)).toBeCloseTo(10, 9);
      expect(y + m / (2 * density)).toBeCloseTo(20, 9);
      expect(y + h).toBeCloseTo(20 + 32, 9); // nothing below the box
    }
  });

  it('honours the context scale it is drawn under, and a context without getTransform draws at the density', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const zoomed = canvasCtx(2);
    zoomed.ctx.scale(3, 3);
    drawSoftPet(zoomed.ctx, 'fox', FOX, 1, 0, 0, 16, false, 2);
    expect(made[0]![0]).toBe(16 * 3 * 2 + 2 * Math.ceil(16 * 3 * 2 * softPetMargin('baby')));
    // a stub with no getTransform (and one whose getTransform gives nothing usable)
    const plain = { drawImage: () => {}, save() {}, restore() {}, translate() {}, scale() {} } as unknown as CanvasRenderingContext2D;
    drawSoftPet(plain, 'fox', FOX, 1, 0, 0, 16, false, 2);
    expect(made[1]![0]).toBe(32 + 2 * Math.ceil(32 * softPetMargin('baby')));
    const odd = { ...plain, getTransform: () => ({ addColorStop() {} }) } as unknown as CanvasRenderingContext2D;
    drawSoftPet(odd, 'fox', FOX, 1, 0, 0, 16, false, 2);
    expect(made).toHaveLength(2); // the same picture as the stub's
  });

  it('the margin is 2 layout px of the stage: an eighth of a baby\'s 16, a twelfth of an adult\'s 24', () => {
    expect(softPetMargin('baby')).toBe(2 / 16);
    expect(softPetMargin('adult')).toBe(2 / 24);
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = canvasCtx(2);
    rec.ctx.scale(2, 2);
    drawSoftPet(rec.ctx, 'fox', { ...FOX, stage: 'adult' }, 1, 10, 20, 48, false, 2);
    // 48 units × 2 × 2 = 192 device px; 2 layout px of the adult's 24 is 16 of them
    expect(made).toEqual([[192 + 2 * 16, 192 + 16]]);
    const [, , x, y, w, h] = blits(rec.ops)[0]! as [string, unknown, number, number, number, number];
    expect([x, y, w, h]).toEqual([10 - 4, 20 - 4, 48 + 8, 48 + 4]);
  });

  it('reads the context transform once per draw', () => {
    setCanvasFactory(recordingCanvas);
    for (const flip of [false, true]) {
      const rec = canvasCtx(2);
      let reads = 0;
      const counted = new Proxy(rec.ctx, {
        get(t, k) {
          if (k === 'getTransform') return () => (reads++, t.getTransform());
          const v = (t as unknown as Record<string | symbol, unknown>)[k];
          return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
        },
      });
      drawSoftPet(counted, 'fox', FOX, 1, 10.3, 20.6, 32, flip, 2);
      expect(reads, `flip ${flip}`).toBe(1);
    }
  });

  it('lands on a device pixel', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    rec.ctx.translate(0.3, 0);
    drawSoftPet(rec.ctx, 'fox', FOX, 1, 10.1, 20.6, 32, false, 2);
    const [, , x, y] = blits(rec.ops)[0]! as [string, unknown, number, number];
    const whole = (v: number): number => Math.abs(v - Math.round(v));
    expect(whole((x + 0.3) * 2)).toBeLessThan(1e-9);
    expect(whole(y * 2)).toBeLessThan(1e-9);
  });

  it('with flip, blits the same picture mirrored into the same square', () => {
    setCanvasFactory(recordingCanvas);
    const plain = canvasCtx(2);
    drawSoftPet(plain.ctx, 'fox', FOX, 1, 10, 20, 32, false, 2);
    const flipped = canvasCtx(2);
    drawSoftPet(flipped.ctx, 'fox', FOX, 1, 10, 20, 32, true, 2);
    expect(pictureCount()).toBe(1);
    expect(blits(flipped.ops)[0]![1]).toBe(blits(plain.ops)[0]![1]);
    expect(flipped.ops.some((o) => o[0] === 'scale' && o[1] === -1 && o[2] === 1)).toBe(true);
    expect(plain.ops.some((o) => o[0] === 'scale')).toBe(false);
    const a = plain.bounds()!, b = flipped.bounds()!;
    for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(b[k]).toBeCloseTo(a[k], 9);
    // and under a context that is itself mirrored (a spar fight's right side), it still makes one picture for its size
    const mirrored = canvasCtx(2);
    mirrored.ctx.scale(-1, 1);
    drawSoftPet(mirrored.ctx, 'fox', FOX, 1, 0, 20, 32, false, 2);
    expect(pictureCount()).toBe(1);
  });

  it('an unknown species returns false and draws nothing', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    expect(drawSoftPet(rec.ctx, 'unicorn', FOX, 1, 0, 0, 32)).toBe(false);
    expect(drawSoftPet(rec.ctx, 'toString', FOX, 1, 0, 0, 32)).toBe(false);
    expect(rec.ops).toEqual([]);
    expect(softPetSilhouette(rec.ctx, 'unicorn', 'baby', 0, 0, 32, '#6a5a7a')).toBe(false);
    expect(rec.ops).toEqual([]);
  });

  it('without a canvas for the picture, paints straight onto the context inside its square, never throwing', () => {
    setCanvasFactory(() => undefined);
    for (const flip of [false, true]) {
      const rec = canvasCtx(2);
      expect(drawSoftPet(rec.ctx, 'fox', { ...FOX, stage: 'adult' }, 1, 100, 60, 48, flip, 2)).toBe(true);
      expect(blits(rec.ops)).toEqual([]);
      const b = rec.bounds()!; // in device px: the context is scaled by the density
      const reach = 2 * 2 * 2; // 2 layout px of an adult's 24 at 2 units each, × density
      expect(b.x0).toBeGreaterThanOrEqual(200 - reach - 1e-6);
      expect(b.x1).toBeLessThanOrEqual(296 + reach + 1e-6);
      expect(b.y0).toBeGreaterThanOrEqual(120 - reach - 1e-6);
      expect(b.y1).toBeLessThanOrEqual(216 + 1e-6);
    }
  });

  it('leaves the smoothing setting as it found it', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    rec.ctx.imageSmoothingEnabled = false;
    rec.ops.length = 0;
    drawSoftPet(rec.ctx, 'fox', FOX, 1, 0, 0, 32, true, 2);
    expect(rec.ctx.imageSmoothingEnabled).toBe(false);
    expect(rec.ops.some((o) => o[0] === 'set' && o[1] === 'imageSmoothingEnabled')).toBe(false);
  });

  it('400 different pet pictures over many frames stay under the budget and never evict the ground stamped each frame', async () => {
    setCanvasFactory(recordingCanvas);
    const ground = (): HTMLCanvasElement | undefined => picture('test-ground', 1000, 1000, () => {}, 2); // 16 MB
    const forms = speciesOf('fox').forms;
    let n = 0;
    for (let frame = 0; frame < 20; frame++) {
      expect(ground(), `frame ${frame}`).toBeDefined();
      for (let i = 0; i < 20; i++, n++) {
        const rec = canvasCtx(2);
        rec.ctx.scale(2, 2);
        const p: PetPaint = { stage: n % 2 ? 'adult' : 'baby', frame: FRAME_ORDER[n % 6]!, tones: petTones(forms[n % 4]!), pattern: (n % 4) as PetPaint['pattern'] };
        // each a size of its own: 64 to 463 device px across
        drawSoftPet(rec.ctx, 'fox', p, forms[n % 4]!.id, 0, 0, 16 + n / 4, false, 2);
      }
      expect(pictureBytes(), `frame ${frame}`).toBeLessThanOrEqual(SOFT_CACHE_BYTES);
      expect(hasPicture('test-ground', 2), `frame ${frame}`).toBe(true);
      // the next frame: the cache's frame is a browser frame, which ends at the next task (a message the cache posts to
      // itself), so a message posted after it comes after it
      await new Promise<void>((resolve) => {
        const c = new MessageChannel();
        c.port1.onmessage = () => {
          c.port1.close();
          resolve();
        };
        c.port2.postMessage(0);
      });
    }
    expect(n).toBe(400);
  });
});

describe('softPetSilhouette', () => {
  it('is the pet\'s shape in one colour, with no ground shadow, in the pet\'s own square', () => {
    setCanvasFactory(() => undefined); // painted straight on, so every call can be seen
    for (const key of KEYS) {
      const rec = canvasCtx(1);
      expect(softPetSilhouette(rec.ctx, key, 'baby', 0, 0, 100, '#6a5a7a', 1)).toBe(true);
      const colours = coloursUsed(rec.ops);
      for (const c of colours) expect(c, key).toBe('#6a5a7a'); // one solid colour: nothing translucent
      expect(rec.ops.some((o) => o[0] === 'set' && o[1] === 'globalAlpha'), key).toBe(false);
      const b = rec.bounds()!;
      const pet = painted(key, paintOf('baby', 'idle0')).bounds()!;
      // the pet's bounds, less its shadow
      expect(b.x0).toBeGreaterThanOrEqual(pet.x0 - 1e-6);
      expect(b.x1).toBeLessThanOrEqual(pet.x1 + 1e-6);
      expect(b.y0).toBeCloseTo(pet.y0, 6);
    }
  });

  it('blits one cached picture', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = canvasCtx(2);
    softPetSilhouette(rec.ctx, 'fox', 'baby', 0, 0, 16, '#6a5a7a', 2);
    softPetSilhouette(rec.ctx, 'fox', 'baby', 30, 0, 16, '#6a5a7a', 2);
    expect(made).toHaveLength(1);
    expect(blits(rec.ops)).toHaveLength(2);
  });
});

describe('limb', () => {
  /** The linear gradient a limb is shaded with: from its lit side (stop 0) to its shaded side. */
  const shading = (a: Pt, b: Pt) => {
    const rec = recordingCtx();
    limb(rec.ctx, tone(MARKED.main), a, b, 12, 6);
    const g = rec.ops.find((o) => o[0] === 'createLinearGradient') as [string, number, number, number, number];
    return { from: [g[1], g[2]] as Pt, to: [g[3], g[4]] as Pt };
  };

  it('is shaded across its own length, lit on the side toward the top left, whichever way it points', () => {
    const cases: [Pt, Pt, (from: Pt, to: Pt) => boolean][] = [
      [[20, 50], [80, 50], (f, t) => f[1] < t[1]], // sideways (a flipper, a wing): lit along its top
      [[80, 50], [20, 50], (f, t) => f[1] < t[1]],
      [[50, 20], [50, 80], (f, t) => f[0] < t[0]], // a leg: lit down its left
      [[80, 20], [20, 80], (f, t) => f[0] + f[1] < t[0] + t[1]], // slanting down to the left
      [[20, 20], [80, 80], () => true], // slanting toward the light: either side
    ];
    for (const [a, b, litFirst] of cases) {
      const { from, to } = shading(a, b);
      const along: Pt = [b[0] - a[0], b[1] - a[1]], across: Pt = [to[0] - from[0], to[1] - from[1]];
      const cos = (along[0] * across[0] + along[1] * across[1]) / (Math.hypot(...along) * Math.hypot(...across));
      expect(Math.abs(cos), `${a} → ${b}`).toBeLessThan(1e-9);
      expect(litFirst(from, to), `${a} → ${b}: lit ${from}, shaded ${to}`).toBe(true);
    }
  });

  it('tapers from w0 at its start to w1 at its end', () => {
    const f = fillCtx();
    const shape = limb(recordingCtx().ctx, tone(MARKED.main), [50, 20], [50, 80], 12, 6);
    f.ctx.beginPath();
    shape(f.ctx);
    f.ctx.fill();
    const width = (y: number) => { const r = f.span(y, 50)!; return r[1] - r[0]; };
    expect(width(22)).toBeCloseTo(12, 0);
    expect(width(78)).toBeCloseTo(6, 0);
    expect(width(50)).toBeCloseTo(9, 0);
  });
});

describe('beak and wing', () => {
  it('a beak, closed or open, stays in its box, is lit from the top left and has an own-colour edge, never black', () => {
    const ops: string[] = [];
    for (const open of [false, true]) {
      const rec = recordingCtx();
      beak(rec.ctx, tone(MARKED.extra), MARKED, 50, 40, 12, 10, open);
      const b = rec.bounds()!;
      expect(b.x0).toBeGreaterThanOrEqual(44 - 1e-6);
      expect(b.x1).toBeLessThanOrEqual(56 + 2);
      expect(b.y0).toBeGreaterThanOrEqual(40 - 1e-6);
      expect(b.y1).toBeLessThanOrEqual(50 + 2);
      const used = coloursUsed(rec.ops);
      expect(used.has(tone(MARKED.extra).rim), `open ${open}`).toBe(true);
      for (const c of used) expect(isBlack(c), c).toBe(false);
      const grad = rec.ops.find((o) => o[0] === 'createRadialGradient') as number[] | undefined;
      expect(grad).toBeDefined();
      expect(grad![1]).toBeLessThan(50); // the lit spot left of centre
      expect(grad![2]).toBeLessThan(45); // and toward the top
      ops.push(JSON.stringify(rec.ops));
    }
    expect(ops[0]).not.toBe(ops[1]);
  });

  it('a wing, folded or spread, mirrors with its side, and spread reaches further out and higher', () => {
    const boundsOfPath = (side: -1 | 1, look: 'folded' | 'spread') => {
      const rec = recordingCtx();
      const shape = wing(recordingCtx().ctx, tone(MARKED.main), [50, 50], 30, 16, side, look);
      rec.ctx.beginPath();
      shape(rec.ctx);
      rec.ctx.fill();
      return rec.bounds()!;
    };
    for (const look of ['folded', 'spread'] as const) {
      const l = boundsOfPath(-1, look), r = boundsOfPath(1, look);
      expect(r.x0).toBeCloseTo(100 - l.x1, 6);
      expect(r.x1).toBeCloseTo(100 - l.x0, 6);
      expect(r.y0).toBeCloseTo(l.y0, 6);
      expect(r.y1).toBeCloseTo(l.y1, 6);
    }
    const folded = boundsOfPath(1, 'folded'), spread = boundsOfPath(1, 'spread');
    expect(spread.x1).toBeGreaterThan(folded.x1 + 8);
    expect(spread.y0).toBeLessThan(folded.y0);
    // shaded as a body part: an own-colour edge, lit from the top left
    const rec = recordingCtx();
    wing(rec.ctx, tone(MARKED.main), [50, 50], 30, 16, 1, 'spread');
    expect(coloursUsed(rec.ops).has(tone(MARKED.main).rim)).toBe(true);
    const grad = rec.ops.find((o) => o[0] === 'createRadialGradient') as number[];
    expect(grad[1]).toBeLessThan((spread.x0 + spread.x1) / 2);
    expect(grad[2]).toBeLessThan((spread.y0 + spread.y1) / 2);
  });
});

describe('the face table', () => {
  it('gives every frame its eyes and mouth, the same for every species', () => {
    expect(Object.keys(FACES).sort()).toEqual([...FRAME_ORDER].sort());
    expect(FACES).toEqual({
      idle0: { eyes: 'open', mouth: 'smile' },
      idle1: { eyes: 'closed', mouth: 'smile' },
      eat: { eyes: 'open', mouth: 'open' },
      sleep: { eyes: 'asleep', mouth: 'small' },
      happy: { eyes: 'happy', mouth: 'grin' },
      sad: { eyes: 'sad', mouth: 'frown' },
    });
  });

  it('a species overrides only what it says; an unknown frame has the idle0 face', () => {
    expect(faceOf('happy')).toEqual(FACES.happy);
    expect(faceOf('happy', { happy: { mouth: 'smile' } })).toEqual({ eyes: 'happy', mouth: 'smile' });
    expect(faceOf('sad', { happy: { mouth: 'smile' } })).toEqual(FACES.sad);
    expect(faceOf('yawn' as FrameKey)).toEqual(FACES.idle0);
  });
});

describe('the wide mouth', () => {
  it("'wide' is a long, shallow smile: w across, dipping a fifth of that at most", () => {
    const rec = recordingCtx();
    mouth(rec.ctx, MARKED, 'wide', 50, 60, 30);
    const b = rec.bounds()!;
    expect(b.x1 - b.x0).toBeGreaterThanOrEqual(30);
    expect(b.x1 - b.x0).toBeLessThanOrEqual(32.5);
    expect(b.y1 - b.y0).toBeLessThanOrEqual(30 * 0.2 + 2);
    expect(b.y0).toBeGreaterThanOrEqual(60 - 1.5);
  });
});

describe('crownAnchors', () => {
  it('puts the head and neck anchors at each build\'s crown and neck, from its head centre as the pose drops it; an unknown frame as idle0', () => {
    const builds = { baby: { hx: 44, hy: 40, crown: [-20, 30] as Pt, neck: [26, 32] as Pt }, adult: { hx: 40, hy: 31, crown: [-17, 26] as Pt, neck: [22, 28] as Pt } };
    const poses = { idle0: { drop: 0 }, idle1: { drop: 0 }, eat: { drop: 1 }, sleep: { drop: 5 }, happy: { drop: -2 }, sad: { drop: 3 } };
    const anchor = crownAnchors(builds, poses);
    expect(anchor('baby', 'sleep', 'head')).toEqual({ x: 44, y: 25, w: 30 });
    expect(anchor('adult', 'happy', 'neck')).toEqual({ x: 40, y: 51, w: 28 });
    expect(anchor('adult', 'yawn' as FrameKey, 'head')).toEqual({ x: 40, y: 14, w: 26 });
  });
});

describe('jellyAnchors', () => {
  it('puts the head and neck anchors at each build\'s crown and neck on x 50, squashed with the jelly about its base; an unknown frame as idle0', () => {
    const builds = { baby: { crown: [12, 28] as Pt, neck: [78, 44] as Pt }, adult: { crown: [8, 14] as Pt, neck: [84, 40] as Pt } };
    const still = { sx: 1, sy: 1 };
    const poses = { idle0: still, idle1: still, eat: still, sleep: { sx: 1.25, sy: 0.5 }, happy: { sx: 0.5, sy: 1.5 }, sad: still };
    const anchor = jellyAnchors(builds, poses, 92);
    expect(anchor('baby', 'idle0', 'head')).toEqual({ x: 50, y: 12, w: 28 });
    expect(anchor('baby', 'sleep', 'head')).toEqual({ x: 50, y: 52, w: 35 }); // 92 - 80 × 0.5; 28 × 1.25
    expect(anchor('adult', 'happy', 'neck')).toEqual({ x: 50, y: 80, w: 20 }); // 92 - 8 × 1.5; 40 × 0.5
    expect(anchor('adult', 'yawn' as FrameKey, 'head')).toEqual({ x: 50, y: 8, w: 14 });
  });
});

describe('the soft species', () => {
  it('are the fox and Task 3\'s owl, axolotl, red panda, hedgehog and penguin (and later batches)', () => {
    for (const key of ['fox', 'owl', 'axolotl', 'red-panda', 'hedgehog', 'penguin']) expect(SOFT_SPECIES[key], key).toBeDefined();
  });

  it('and Task 4\'s dragon, slime, mossling, phoenix, jackalope and griffin', () => {
    for (const key of ['dragon', 'slime', 'mossling', 'phoenix', 'jackalope', 'griffin']) expect(SOFT_SPECIES[key], key).toBeDefined();
  });

  it('and Task 5\'s hybrids: emberfox, wyrmlotl, thistlehog and hootalope', () => {
    for (const key of ['emberfox', 'wyrmlotl', 'thistlehog', 'hootalope']) expect(SOFT_SPECIES[key], key).toBeDefined();
  });

  it('and Task 6\'s hybrids: puddleguin, rustgriff, sunjelly and bogalotl, so every species is soft', () => {
    for (const key of ['puddleguin', 'rustgriff', 'sunjelly', 'bogalotl']) expect(SOFT_SPECIES[key], key).toBeDefined();
    expect(SPECIES.filter((s) => !SOFT_SPECIES[s.key]).map((s) => s.key)).toEqual([]);
  });
});

/** The fill on top at (x, y) in a flattened paint: its style (a colour, or a gradient stand-in), or null where nothing is painted. */
function topAt(f: ReturnType<typeof fillCtx>, x: number, y: number, inside: (polys: [number, number][][], x: number, y: number) => boolean): unknown {
  for (let i = f.fills.length - 1; i >= 0; i--) {
    const fl = f.fills[i]!;
    if (inside(fl.polys, x, y) && fl.clips.every((c) => inside(c, x, y))) return fl.style;
  }
  return null;
}

/** Nonzero winding, as fillCtx fills. */
function within(polys: [number, number][][], x: number, y: number): boolean {
  let w = 0;
  for (const p of polys) for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i]!, [x1, y1] = p[(i + 1) % p.length]!;
    const cross = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
    if (y0 <= y) { if (y1 > y && cross > 0) w++; } else if (y1 <= y && cross < 0) w--;
  }
  return w !== 0;
}

/** A path filled alone on a flattening context. */
function flat(path: (g: CanvasRenderingContext2D) => void) {
  const f = fillCtx();
  f.ctx.beginPath();
  path(f.ctx);
  f.ctx.fill();
  return f;
}

/** The lowest painted y in each column x0..x1 (step 0.25), or null where the column is empty. */
function bottomEdge(f: ReturnType<typeof fillCtx>, x0: number, x1: number, y0: number, y1: number): (number | null)[] {
  return steps(x0, x1, 0.25).map((x) => {
    for (let y = y1; y >= y0; y -= 0.1) if (f.paintedAt(x, y)) return y;
    return null;
  });
}

/** How many times a run of numbers turns from rising to falling (its peaks), ignoring wiggles under `eps`. */
function peaks(v: readonly number[], eps = 0.15): number {
  let n = 0, dir = 0, ref = v[0]!;
  for (const x of v.slice(1)) {
    if (x > ref + eps) { dir = 1; ref = x; } else if (x < ref - eps) { if (dir === 1) n++; dir = -1; ref = x; } else if ((dir === 1 && x > ref) || (dir === -1 && x < ref)) ref = x;
  }
  return n;
}

describe('the spread wing', () => {
  const at: Pt = [50, 50], len = 30, w = 16;
  /** How far the wing reaches from the shoulder in each direction, from straight up round to straight down (on its side). */
  const reach = (side: -1 | 1) => {
    const f = flat(wing(recordingCtx().ctx, tone(MARKED.main), at, len, w, side, 'spread'));
    return steps(-90, 90, 1).map((deg) => {
      const a = (deg * Math.PI) / 180;
      let r = 0;
      for (let d = 0; d < 60; d += 0.1) if (f.paintedAt(at[0] + side * Math.cos(a) * d, at[1] + Math.sin(a) * d)) r = d;
      return r;
    });
  };

  it('is a fan of three round feathers from the shoulder, the outermost longest, its notches shallow', () => {
    const r = reach(1);
    // three feather tips: the reach peaks three times, from the leading edge round to the trailing edge
    expect(peaks(r, 0.3)).toBe(3);
    // the outermost feather is the wing's tip
    const tips: number[] = [];
    for (let i = 1; i < r.length - 1; i++) if (r[i]! >= r[i - 1]! && r[i]! > r[i + 1]! && r[i]! > len * 0.5) tips.push(r[i]!);
    expect(Math.max(...tips)).toBeCloseTo(r.slice(0, 90).reduce((m, v) => Math.max(m, v), 0), 6);
    // shallow notches: between two tips, the reach dips by less than the wing's width (a scallop, not a tear)
    let lo = Infinity, deepest = 0, last = 0;
    for (let i = 1; i < r.length; i++) {
      if (r[i]! < r[i - 1]!) lo = Math.min(lo, r[i]!);
      else if (r[i]! > r[i - 1]! && lo < Infinity && last) { deepest = Math.max(deepest, Math.min(last, r[i]!) - lo); }
      if (r[i]! >= r[i - 1]! && (i === r.length - 1 || r[i]! > r[i + 1]!)) { last = r[i]!; lo = Infinity; }
    }
    expect(deepest).toBeGreaterThan(0.5);
    expect(deepest).toBeLessThan(w * 0.6);
    // and the same fan, mirrored, on the left
    expect(reach(-1)).toEqual(r);
  });
});

describe('the open beak', () => {
  it('stands its halves apart: down its middle the upper half, then the inside, then the lower half, the inside at least 0.15 of its length', () => {
    const f = fillCtx();
    const x = 50, y = 40, w = 16, h = 14;
    beak(f.ctx, tone(MARKED.extra), MARKED, x, y, w, h, true);
    const seq: string[] = [];
    let insideRun = 0;
    for (let yy = y + 0.05; yy < y + h + 1; yy += 0.05) {
      const s = topAt(f, x, yy, within);
      const kind = s === null ? 'none' : typeof s === 'string' && s !== tone(MARKED.extra).rim ? 'inside' : 'beak';
      if (kind === 'inside') insideRun += 0.05;
      if (seq.at(-1) !== kind) seq.push(kind);
    }
    expect(seq.filter((k) => k !== 'none')).toEqual(['beak', 'inside', 'beak']);
    expect(insideRun).toBeGreaterThanOrEqual(h * 0.15);
    // the inside shows wider than the lower half's top, so it reads as an open mouth, not a seam
    const insideRow = (yy: number) => steps(x - w, x + w, 0.1).filter((xx) => topAt(f, xx, yy, within) !== null && typeof topAt(f, xx, yy, within) === 'string' && topAt(f, xx, yy, within) !== tone(MARKED.extra).rim).length * 0.1;
    expect(Math.max(...steps(y, y + h, 0.25).map(insideRow))).toBeGreaterThan(w * 0.35);
  });
});

describe('the parts for spines, gills, bird bodies, toes, tail bands and face masks', () => {
  const ring: SpineRing = { cx: 50, cy: 50, rx: 30, ry: 24, n: 9, len: 10, a0: Math.PI, a1: Math.PI * 2 };

  it('spinePath: n spines standing len out of the oval along a0 to a1, and the rest of the oval smooth', () => {
    const f = flat(spinePath(ring));
    const out = (a: number, d: number): Pt => {
      const nx = ring.ry * Math.cos(a), ny = ring.rx * Math.sin(a), l = Math.hypot(nx, ny);
      return [ring.cx + ring.rx * Math.cos(a) + (nx / l) * d, ring.cy + ring.ry * Math.sin(a) + (ny / l) * d];
    };
    const step = (ring.a1 - ring.a0) / ring.n;
    for (let i = 0; i < ring.n; i++) {
      const a = ring.a0 + (i + 0.5) * step;
      expect(f.paintedAt(...out(a, ring.len * 0.75)), `spine ${i}`).toBe(true); // a spine stands out here
      expect(f.paintedAt(...out(a, ring.len * 1.05)), `spine ${i} tip`).toBe(false);
      if (i) expect(f.paintedAt(...out(ring.a0 + i * step, ring.len * 0.5)), `between ${i - 1} and ${i}`).toBe(false); // a gap between spines
    }
    // the bottom half is the plain oval
    expect(f.paintedAt(50, 50 + 24 - 0.5)).toBe(true);
    expect(f.paintedAt(50, 50 + 24 + 1)).toBe(false);
    // the tips alone (from 0.6 of each spine) lie inside the spines, past the oval
    const tips = flat(spinePath(ring, 0.6));
    for (let i = 0; i < ring.n; i++) {
      const p = out(ring.a0 + (i + 0.5) * step, ring.len * 0.75);
      expect(tips.paintedAt(...p), `tip ${i}`).toBe(true);
    }
    expect(tips.paintedAt(50, 50)).toBe(false);
  });

  it('spines: shaded as a body part (own-colour edge), streaks clipped to the spines, never black', () => {
    const rec = recordingCtx();
    spines(rec.ctx, tone(MARKED.main), ring, MARKED.accent);
    const used = coloursUsed(rec.ops);
    expect(used.has(tone(MARKED.main).rim)).toBe(true);
    expect(used.has(MARKED.accent)).toBe(true);
    for (const c of used) expect(isBlack(c), c).toBe(false);
    let clipped = 0, style: unknown;
    for (const o of rec.ops) {
      if (o[0] === 'clip') clipped++;
      if (o[0] === 'set' && o[1] === 'fillStyle') style = o[2];
      if (o[0] === 'fill' && style === MARKED.accent) expect(clipped).toBeGreaterThan(0);
    }
  });

  it('quillStreaks: a streak in each quill and, inside, rows of dashes (the first between each pair, the next half a quill along and further in), all kept to the shape; none in silhouette', () => {
    const f = fillCtx();
    quillStreaks(f.ctx, ring, MARKED.accent, oval(50, 50, 60, 60), 2);
    const step = (ring.a1 - ring.a0) / ring.n;
    const at = (a: number, d: number): Pt => {
      const nx = ring.ry * Math.cos(a), ny = ring.rx * Math.sin(a), l = Math.hypot(nx, ny);
      return [ring.cx + ring.rx * Math.cos(a) + (nx / l) * d, ring.cy + ring.ry * Math.sin(a) + (ny / l) * d];
    };
    for (let i = 0; i < ring.n; i++) {
      expect(f.paintedAt(...at(ring.a0 + (i + 0.5) * step, ring.len * 0.4)), `streak ${i}`).toBe(true);
      if (i) expect(f.paintedAt(...at(ring.a0 + i * step, -ring.len * 0.55)), `dash ${i}`).toBe(true);
      expect(f.paintedAt(...at(ring.a0 + (i + 0.5) * step, -ring.len * 1.4)), `second row ${i}`).toBe(true);
      expect(f.paintedAt(...at(ring.a0 + i * step, -ring.len * 1.4)), `second row, between ${i}`).toBe(false);
    }
    // no rows asked for: the streaks alone
    const bare = fillCtx();
    quillStreaks(bare.ctx, ring, MARKED.accent, oval(50, 50, 60, 60));
    expect(bare.paintedAt(...at(ring.a0 + 4 * step, -ring.len * 0.55))).toBe(false);
    expect(bare.paintedAt(...at(ring.a0 + 4.5 * step, ring.len * 0.4))).toBe(true);
    // only where the shape is: a smaller shape keeps them out of the rest
    const kept = fillCtx();
    quillStreaks(kept.ctx, ring, MARKED.accent, oval(50, 50, 10, 10), 1);
    expect(kept.paintedAt(...at(ring.a0 + 4.5 * step, ring.len * 0.4))).toBe(false);
    const sil = recordingCtx();
    paintFlat(() => quillStreaks(sil.ctx, ring, MARKED.accent, spinePath(ring), 2));
    expect(sil.ops.some((o) => o[0] === 'fill')).toBe(false);
  });

  it('gill: a frond from its base to its tip, frilled along its sides, shaded with its own edge', () => {
    const rec = recordingCtx();
    const shape = gill(rec.ctx, tone(MARKED.accent), [20, 50], [50, 30], 6);
    expect(coloursUsed(rec.ops).has(tone(MARKED.accent).rim)).toBe(true);
    const f = flat(shape);
    expect(f.paintedAt(20, 50)).toBe(true);
    expect(f.paintedAt(49, 31)).toBe(true);
    expect(f.paintedAt(56, 26)).toBe(false);
    // frilled: somewhere along it, it is wider than its stalk
    const across = (s: number) => {
      const cx = 20 + 30 * s, cy = 50 - 20 * s, nx = 20 / Math.hypot(30, 20), ny = 30 / Math.hypot(30, 20);
      let n = 0;
      for (let d = -8; d <= 8; d += 0.1) if (f.paintedAt(cx + nx * d, cy + ny * d)) n++;
      return n * 0.1;
    };
    expect(Math.max(...[0.4, 0.5, 0.6, 0.7, 0.8].map(across))).toBeGreaterThan(6 * 1.4);
  });

  it('eggPath: w across at its widest, from top to bottom, fuller below the middle, symmetric', () => {
    const f = flat(eggPath(50, 10, 90, 60, 0.2));
    const row = (y: number) => { const r = f.span(y, 50); return r ? r[1] - r[0] : 0; };
    const widths = steps(12, 88, 1).map(row);
    expect(Math.max(...widths)).toBeCloseTo(60, -0.2);
    expect(steps(12, 88, 1)[widths.indexOf(Math.max(...widths))]).toBeGreaterThan(50);
    expect(f.paintedAt(50, 10.6)).toBe(true);
    expect(f.paintedAt(50, 9.4)).toBe(false);
    expect(f.paintedAt(50, 89.4)).toBe(true);
    expect(f.paintedAt(50, 90.6)).toBe(false);
    const r = f.span(60, 50)!;
    expect(50 - r[0]).toBeCloseTo(r[1] - 50, 0);
  });

  it('toes: n round toes side by side, w across, resting on y', () => {
    const rec = recordingCtx();
    const shape = toes(rec.ctx, tone(MARKED.accent), 50, 90, 15, 5, 3);
    const f = flat(shape);
    const r = f.span(87.5, 50)!;
    expect(r[1] - r[0]).toBeGreaterThan(13);
    expect(r[1] - r[0]).toBeLessThanOrEqual(15.1);
    expect(f.paintedAt(50, 90.3)).toBe(false);
    const lows = bottomEdge(f, 43, 57, 80, 91).filter((y): y is number => y !== null);
    expect(peaks(lows, 0.1)).toBe(3);
  });

  it('tailBands: a band across the tail at each place along it, square to the curve (or with level, lying level), each kept to the tail', () => {
    const curve = { from: [30, 90] as Pt, via: [80, 90] as Pt, to: [70, 40] as Pt };
    const tailShape = tailPath(curve.from, curve.via, curve.to, 10, 20, 14);
    const along = (s: number): { p: Pt; t: Pt } => {
      const u = 1 - s, { from: a, via: b, to: c } = curve;
      const tx = 2 * u * (b[0] - a[0]) + 2 * s * (c[0] - b[0]), ty = 2 * u * (b[1] - a[1]) + 2 * s * (c[1] - b[1]), l = Math.hypot(tx, ty);
      return { p: [u * u * a[0] + 2 * u * s * b[0] + s * s * c[0], u * u * a[1] + 2 * u * s * b[1] + s * s * c[1]], t: [tx / l, ty / l] };
    };
    const lit = { x: 60, y: 50, r: 40 };
    const rec = recordingCtx();
    tailBands(rec.ctx, tone(MARKED.extra), tailShape, { ...curve, at: [0.3, 0.55, 0.8], w: 5 }, lit);
    expect(rec.ops.some((o) => o[0] === 'clip')).toBe(true);
    expect(coloursUsed(rec.ops).has(tone(MARKED.extra).base)).toBe(true);

    const f = fillCtx();
    tailBands(f.ctx, tone(MARKED.extra), tailShape, { ...curve, at: [0.3, 0.55, 0.8], w: 5 }, lit);
    for (const s of [0.3, 0.55, 0.8]) {
      const { p: [x, y], t: [tx, ty] } = along(s);
      expect(f.paintedAt(x, y), `band at ${s}`).toBe(true);
      // across the tail, square to the curve: 4 units to either side along the normal
      expect(f.paintedAt(x - ty * 4, y + tx * 4), `band at ${s}, one side`).toBe(true);
      expect(f.paintedAt(x + ty * 4, y - tx * 4), `band at ${s}, other side`).toBe(true);
      // 2.5 wide along it, no more
      expect(f.paintedAt(x + tx * 3.5, y + ty * 3.5), `band at ${s}, past its edge`).toBe(false);
    }
    const gap = along(0.43).p;
    expect(f.paintedAt(...gap), 'between bands').toBe(false);
    // kept to the tail: nothing far off the curve
    const { p: [x5, y5], t: [tx5, ty5] } = along(0.55);
    expect(f.paintedAt(x5 - ty5 * 16, y5 + tx5 * 16)).toBe(false);

    // level: each band a level strip through its place, whatever the curve's slant
    const lv = fillCtx();
    tailBands(lv.ctx, tone(MARKED.extra), tailShape, { ...curve, at: [0.8], w: 5, level: true }, lit);
    const { p: [x8, y8] } = along(0.8);
    expect(lv.paintedAt(x8, y8)).toBe(true);
    expect(lv.paintedAt(x8 - 4, y8)).toBe(true);
    expect(lv.paintedAt(x8 + 4, y8)).toBe(true);
    expect(lv.paintedAt(x8, y8 - 3.5)).toBe(false);
    expect(lv.paintedAt(x8, y8 + 3.5)).toBe(false);
  });

  it('faceMask: two ovals round the eyes run together, a notch between them on top, and a chin below', () => {
    const f = flat(faceMask(50, 40, 24, 13, 12, 18));
    expect(f.paintedAt(38, 40)).toBe(true);
    expect(f.paintedAt(62, 40)).toBe(true);
    expect(f.paintedAt(50, 40)).toBe(true);
    // the notch: the top edge over the middle is lower than over the eyes
    const topAt = (x: number) => { for (let y = 20; y < 60; y += 0.1) if (f.paintedAt(x, y)) return y; return 99; };
    expect(topAt(50)).toBeGreaterThan(topAt(38) + 2);
    expect(f.paintedAt(50, 40 + 17)).toBe(true);
    expect(f.paintedAt(50, 40 + 19)).toBe(false);
  });
});

/** A flattening context whose gradients remember their colours, so the fill on top at a point tells what painted it. */
function stopsCtx() {
  const f = fillCtx();
  const grad = (): Grad => { const g: Grad = { stops: [], addColorStop: (_o, c) => void g.stops.push(c) }; return g; };
  const ctx = new Proxy(f.ctx, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return grad;
      const v = (t as unknown as Record<string | symbol, unknown>)[k];
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
    set(t, k, v) { (t as unknown as Record<string | symbol, unknown>)[k] = v; return true; },
  });
  /** The colours of the fill on top at (x, y): a flat colour, or a gradient's stops; [] where nothing is. */
  const colourAt = (x: number, y: number): string[] => {
    const s = topAt(f, x, y, within) as string | Grad | null;
    return s === null ? [] : typeof s === 'string' ? [s] : s.stops;
  };
  return { ...f, ctx, colourAt };
}

/** The width of the painted run of row y that holds x (0 where it is not painted). */
const runWidth = (f: ReturnType<typeof fillCtx>, y: number, x: number): number => { const r = f.span(y, x, 0.05); return r ? r[1] - r[0] : 0; };

describe('the parts for horns, spikes, bat wings, flames, antlers, jelly, leaves, caps, feathered wings and ruffs', () => {
  it('horn: w thick at its base, tapering to a soft point at its tip, bowed to its right by bend; shaded with its own edge', () => {
    const rec = recordingCtx();
    const shape = horn(rec.ctx, tone(MARKED.accent), [50, 80], [50, 20], 12);
    expect(coloursUsed(rec.ops).has(tone(MARKED.accent).rim)).toBe(true);
    const f = flat(shape);
    const nearBase = Math.max(...steps(74, 79, 1).map((y) => runWidth(f, y, 50)));
    expect(nearBase).toBeGreaterThan(10.5);
    expect(nearBase).toBeLessThanOrEqual(12.5);
    expect(runWidth(f, 50, 50)).toBeLessThan(runWidth(f, 75, 50) - 2);
    expect(runWidth(f, 26, 50)).toBeLessThan(4);
    expect(f.paintedAt(50, 22)).toBe(true);
    expect(f.paintedAt(50, 18)).toBe(false);
    // bowed: its middle lies right of the straight line from base to tip
    const bent = flat(horn(recordingCtx().ctx, tone(MARKED.accent), [50, 80], [50, 20], 12, 0.15));
    const [x0, x1] = bent.span(50, 54.5)!;
    expect((x0 + x1) / 2).toBeGreaterThan(53.5);
  });

  it('spikes: n soft spikes standing up out of the curve, side by side, gaps between them half way up, the middle tallest', () => {
    const rec = recordingCtx();
    const shape = spikes(rec.ctx, tone(MARKED.accent), [20, 60], [50, 60], [80, 60], 5, 10);
    expect(coloursUsed(rec.ops).has(tone(MARKED.accent).rim)).toBe(true);
    const f = flat(shape);
    for (let i = 0; i < 5; i++) expect(f.paintedAt(20 + 12 * (i + 0.5), 56), `spike ${i}`).toBe(true);
    for (let i = 1; i < 5; i++) expect(f.paintedAt(20 + 12 * i, 56), `between ${i - 1} and ${i}`).toBe(false);
    const top = (x: number): number => { for (let y = 40; y < 61; y += 0.1) if (f.paintedAt(x, y)) return y; return 99; };
    expect(top(50)).toBeLessThan(top(26) - 1.5);
    expect(top(50)).toBeGreaterThan(60 - 10.5);
    expect(f.paintedAt(50, 48)).toBe(false);
  });

  it('batWing: a membrane between three fingers, mirrored with its side, higher with more raise, its trailing edge three scallops; the fingers in the bone colour, kept to it, none in silhouette', () => {
    const at: Pt = [50, 50];
    const boxOf = (side: -1 | 1, raise: number) => {
      const rec = recordingCtx();
      const shape = batWing(recordingCtx().ctx, tone(MARKED.extra), MARKED.accent, at, 30, side, raise);
      rec.ctx.beginPath();
      shape(rec.ctx);
      rec.ctx.fill();
      return rec.bounds()!;
    };
    const l = boxOf(-1, 0.7), r = boxOf(1, 0.7);
    expect(r.x0).toBeCloseTo(100 - l.x1, 6);
    expect(r.x1).toBeCloseTo(100 - l.x0, 6);
    expect(r.y0).toBeCloseTo(l.y0, 6);
    expect(r.x1 - 50).toBeGreaterThan(22);
    expect(r.x1 - 50).toBeLessThanOrEqual(32);
    expect(boxOf(1, 1.1).y0).toBeLessThan(r.y0 - 3);
    // the reach from the shoulder, from straight up round to straight down, peaks at the three finger tips
    const f = flat(batWing(recordingCtx().ctx, tone(MARKED.extra), MARKED.accent, at, 30, 1, 0.7));
    const reachOf = steps(-90, 90, 1).map((deg) => {
      const a = (deg * Math.PI) / 180;
      let d0 = 0;
      for (let d = 0; d < 50; d += 0.1) if (f.paintedAt(at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d)) d0 = d;
      return d0;
    });
    expect(peaks(reachOf, 0.3)).toBe(3);
    const rec = recordingCtx();
    batWing(rec.ctx, tone(MARKED.extra), MARKED.accent, at, 30, 1, 0.7);
    expect(coloursUsed(rec.ops).has(tone(MARKED.extra).rim)).toBe(true);
    let clipped = 0, style: unknown, bones = 0;
    for (const o of rec.ops) {
      if (o[0] === 'clip') clipped++;
      if (o[0] === 'set' && o[1] === 'fillStyle') style = o[2];
      if (o[0] === 'fill' && style === MARKED.accent) { bones++; expect(clipped).toBeGreaterThan(0); }
    }
    expect(bones).toBeGreaterThan(0);
    const sil = recordingCtx();
    paintFlat(() => batWing(sil.ctx, tone(MARKED.extra), MARKED.accent, at, 30, 1, 0.7));
    expect(coloursUsed(sil.ops).has(MARKED.accent)).toBe(false);
  });

  it('flame: a round base w across, licking up to a point at its tip, bowed by bend; with a core, its heart in that colour, kept to it', () => {
    const rec = recordingCtx();
    const shape = flame(rec.ctx, tone(MARKED.extra), [50, 80], [50, 30], 16, 0, MARKED.accent);
    expect(coloursUsed(rec.ops).has(tone(MARKED.extra).rim)).toBe(true);
    expect(coloursUsed(rec.ops).has(tone(MARKED.accent).base)).toBe(true);
    expect(rec.ops.some((o) => o[0] === 'clip')).toBe(true);
    const f = flat(shape);
    expect(runWidth(f, 80, 50)).toBeGreaterThan(14);
    expect(runWidth(f, 80, 50)).toBeLessThanOrEqual(17);
    expect(f.paintedAt(50, 85)).toBe(true); // the base is round below its centre
    expect(f.paintedAt(50, 90)).toBe(false);
    expect(runWidth(f, 36, 50)).toBeLessThan(5);
    expect(f.paintedAt(50, 33)).toBe(true);
    expect(f.paintedAt(50, 28.5)).toBe(false);
    // without a core, no core colour
    const plain = recordingCtx();
    flame(plain.ctx, tone(MARKED.extra), [50, 80], [50, 30], 16);
    expect(coloursUsed(plain.ops).has(tone(MARKED.accent).base)).toBe(false);
    // bowed to its right
    const bent = flat(flame(recordingCtx().ctx, tone(MARKED.extra), [50, 80], [50, 30], 16, 0.2));
    const [x0, x1] = bent.span(55, 55)!;
    expect((x0 + x1) / 2).toBeGreaterThan(53);
  });

  it('antler: a beam from its base to its tip, and a tine off it at each place asked, turned to the beam\'s right (or left) and as long as asked', () => {
    const rec = recordingCtx();
    const shape = antler(rec.ctx, tone(MARKED.accent), [50, 90], [50, 30], 8, 0, [[0.5, 0.8, 0.4], [0.7, -0.8, 0.3]]);
    expect(coloursUsed(rec.ops).has(tone(MARKED.accent).rim)).toBe(true);
    const f = flat(shape);
    expect(f.paintedAt(50, 88)).toBe(true);
    expect(f.paintedAt(50, 32)).toBe(true);
    expect(f.paintedAt(50, 26)).toBe(false);
    // the tines: 0.8 rad to the right from straight up, at y 60 and 24 long; 0.8 rad to the left at y 48 and 18 long
    const along = (x: number, y: number, turn: number, d: number): Pt => [x + Math.sin(turn) * d, y - Math.cos(turn) * d];
    expect(f.paintedAt(...along(50, 60, 0.8, 22))).toBe(true);
    expect(f.paintedAt(...along(50, 60, 0.8, 28))).toBe(false);
    expect(f.paintedAt(...along(50, 48, -0.8, 16))).toBe(true);
    expect(f.paintedAt(...along(50, 48, -0.8, 22))).toBe(false);
    // and nothing on the other sides
    expect(f.paintedAt(...along(50, 60, -0.8, 14))).toBe(false);
  });

  it('longEar: a rabbit\'s ear, long, widest past its middle and round at the tip, its inside in the inner colour (none without one)', () => {
    const rec = recordingCtx();
    const shape = longEar(rec.ctx, tone(MARKED.main), MARKED.light, [50, 90], [50, 30], 12);
    expect(coloursUsed(rec.ops).has(tone(MARKED.main).rim)).toBe(true);
    expect(coloursUsed(rec.ops).has(tone(MARKED.light).base)).toBe(true);
    const f = flat(shape);
    const width = (y: number) => { const r = f.span(y, 50, 0.1); return r ? r[1] - r[0] : 0; };
    expect(width(56)).toBeGreaterThan(11);
    expect(width(56)).toBeLessThanOrEqual(12.5);
    expect(width(56)).toBeGreaterThan(width(86) + 2); // widest past the middle
    expect(width(33)).toBeGreaterThan(4); // a round tip, not a point
    expect(f.paintedAt(50, 29)).toBe(false);
    const none = recordingCtx();
    longEar(none.ctx, tone(MARKED.main), null, [50, 90], [50, 30], 12);
    expect(coloursUsed(none.ops).has(tone(MARKED.light).base)).toBe(false);
  });

  it('antlerEnds: where the beam and each tine end, as antler draws them, and how round: a dot that size there stays on the antler', () => {
    const tines = [[0.5, 0.8, 0.4], [0.7, -0.8, 0.3]] as const;
    const ends = antlerEnds([50, 90], [50, 30], 8, 0.1, tines);
    expect(ends).toHaveLength(3);
    expect(ends[0]!.at).toEqual([50, 30]);
    const f = flat(antler(recordingCtx().ctx, tone(MARKED.accent), [50, 90], [50, 30], 8, 0.1, tines));
    for (const { at: [x, y], r } of ends) {
      expect(r).toBeGreaterThan(0.8);
      for (const [dx, dy] of [[0, 0], [r * 0.7, 0], [-r * 0.7, 0], [0, r * 0.7]]) expect(f.paintedAt(x + dx!, y + dy!), `${x} ${y}`).toBe(true);
    }
    // the tines end off the beam, to its right then its left
    expect(ends[1]!.at[0]).toBeGreaterThan(60);
    expect(ends[2]!.at[0]).toBeLessThan(44);
  });

  it('jellyLook and jelly: opaque, a glassy rim of light round the top left and the body colour inside it, none past its outline, an own-colour edge; one colour in silhouette', () => {
    const shape = oval(50, 50, 30, 30);
    const lit = { x: 36, y: 34, r: 50 };
    const foot: Pt = [65, 80];
    const look = jellyLook(MARKED.main, MARKED.shine, shape, lit, foot);
    expect(look.glass.base).not.toBe(MARKED.main);
    expect(look.marks.length).toBeGreaterThan(0);
    const f = stopsCtx();
    jelly(f.ctx, shape, MARKED.main, MARKED.shine, lit, foot);
    expect(f.colourAt(21.2, 50)).toContain(look.glass.base); // the rim, at the left inside the edge
    expect(f.colourAt(50, 21.2)).toContain(look.glass.base); // and at the top
    expect(f.colourAt(50, 55)).toContain(tone(MARKED.main).base); // the body inside
    expect(f.colourAt(78.5, 50)).not.toContain(look.glass.base); // no rim to the lower right
    const rec = recordingCtx();
    jelly(rec.ctx, shape, MARKED.main, MARKED.shine, lit, foot);
    // nothing past its own outline (and its own-colour edge)
    const b = rec.bounds()!;
    expect(b.x0).toBeGreaterThanOrEqual(20 - 1e-6);
    expect(b.y0).toBeGreaterThanOrEqual(20 - 1e-6);
    expect(b.y1).toBeLessThanOrEqual(80 + 2 + 1e-6);
    const used = coloursUsed(rec.ops);
    for (const c of used) expect(c.startsWith('rgba'), c).toBe(false);
    expect(used.has(tone(look.glass.base).rim) || used.has(look.glass.rim)).toBe(true);
    const sil = recordingCtx();
    paintFlat(() => jelly(sil.ctx, shape, MARKED.main, MARKED.main, lit, foot));
    expect(new Set(coloursUsed(sil.ops))).toEqual(new Set([MARKED.main]));
  });

  it('gloss: a streak and a glint of shine kept to the shape, near where it is put; nothing in silhouette', () => {
    const shape = oval(50, 50, 30, 30);
    const rec = recordingCtx();
    gloss(rec.ctx, MARKED.shine, shape, [36, 30], 16);
    expect(rec.ops.some((o) => o[0] === 'clip')).toBe(true);
    const shineRgb = rgba(MARKED.shine, 1).replace(/,1\)$/, ',');
    expect([...coloursUsed(rec.ops)].some((c) => c === MARKED.shine || c.startsWith(shineRgb))).toBe(true);
    const b = rec.bounds()!;
    expect(b.x0).toBeGreaterThan(36 - 16);
    expect(b.x1).toBeLessThan(36 + 16);
    expect(b.y0).toBeGreaterThan(30 - 16);
    expect(b.y1).toBeLessThan(30 + 16);
    const sil = recordingCtx();
    paintFlat(() => gloss(sil.ctx, MARKED.shine, shape, [36, 30], 16));
    expect(sil.ops.some((o) => o[0] === 'fill')).toBe(false);
  });

  it('leaf: pointed at both ends, w across at its widest (nearer its base), a vein down it in its shade', () => {
    const rec = recordingCtx();
    const shape = leaf(rec.ctx, tone(MARKED.extra), [50, 90], [50, 30], 20);
    expect(coloursUsed(rec.ops).has(tone(MARKED.extra).rim)).toBe(true);
    expect(coloursUsed(rec.ops).has(tone(MARKED.extra).shade)).toBe(true);
    const f = flat(shape);
    const rows = steps(32, 88, 1);
    const widths = rows.map((y) => runWidth(f, y, 50));
    expect(Math.max(...widths)).toBeGreaterThan(18);
    expect(Math.max(...widths)).toBeLessThanOrEqual(20.5);
    expect(rows[widths.indexOf(Math.max(...widths))]).toBeGreaterThan(55);
    expect(runWidth(f, 88, 50)).toBeLessThan(6);
    expect(runWidth(f, 33, 50)).toBeLessThan(5);
    expect(f.paintedAt(50, 26)).toBe(false);
    expect(f.paintedAt(50, 94)).toBe(false);
  });

  it('capPath: a dome w across at its rim, from its top down to its rim, symmetric, its underside lifted in the middle', () => {
    const f = flat(capPath(50, 20, 60, 80, 6));
    const widths = steps(22, 59, 0.5).map((y) => runWidth(f, y, 50));
    expect(Math.max(...widths)).toBeGreaterThan(76);
    expect(Math.max(...widths)).toBeLessThanOrEqual(80.5);
    expect(f.paintedAt(50, 21)).toBe(true);
    expect(f.paintedAt(50, 18.5)).toBe(false);
    expect(f.paintedAt(50, 58)).toBe(false); // lifted in the middle
    expect(f.paintedAt(15, 57)).toBe(true); // the rim, low at the sides
    expect(f.paintedAt(50, 52)).toBe(true);
    const [x0, x1] = f.span(45, 50)!;
    expect(50 - x0).toBeCloseTo(x1 - 50, 0);
  });

  it('featherWing: raised beside the body, mirrored with its side, leaning out with tilt, its outer edge a row of round flight-feather tips', () => {
    const at: Pt = [50, 80];
    const boxOf = (side: -1 | 1, tilt: number) => {
      const rec = recordingCtx();
      const shape = featherWing(recordingCtx().ctx, tone(MARKED.extra), at, 50, 20, side, tilt);
      rec.ctx.beginPath();
      shape(rec.ctx);
      rec.ctx.fill();
      return rec.bounds()!;
    };
    const l = boxOf(-1, 0.2), r = boxOf(1, 0.2);
    expect(r.x0).toBeCloseTo(100 - l.x1, 6);
    expect(r.x1).toBeCloseTo(100 - l.x0, 6);
    expect(r.y0).toBeCloseTo(l.y0, 6);
    expect(80 - r.y0).toBeGreaterThan(44); // about len tall
    expect(80 - r.y0).toBeLessThan(56);
    expect(boxOf(1, 0.6).x1).toBeGreaterThan(r.x1 + 5);
    // the outer edge, row by row, bulges out at each feather tip: four of them
    const f = flat(featherWing(recordingCtx().ctx, tone(MARKED.extra), at, 50, 20, 1, 0));
    const outer = steps(32, 84, 0.25).map((y) => { for (let x = 90; x > 50; x -= 0.1) if (f.paintedAt(x, y)) return x; return 50; });
    expect(peaks(outer, 0.25)).toBe(4);
    const rec = recordingCtx();
    featherWing(rec.ctx, tone(MARKED.extra), at, 50, 20, 1, 0.2);
    expect(coloursUsed(rec.ops).has(tone(MARKED.extra).rim)).toBe(true);
    const sil = recordingCtx();
    paintFlat(() => featherWing(sil.ctx, tone(MARKED.extra), at, 50, 20, 1, 0.2));
    expect(new Set(coloursUsed(sil.ops))).toEqual(new Set([MARKED.extra]));
  });

  it('ruffPath: a band from top down to y between x0 and x1, its lower edge n round scallops', () => {
    const f = flat(ruffPath(20, 80, 40, 60, 5));
    expect(f.paintedAt(50, 45)).toBe(true);
    expect(f.paintedAt(50, 38)).toBe(false);
    expect(f.paintedAt(18, 50)).toBe(false);
    const lows = bottomEdge(f, 21, 79, 40, 70).filter((y): y is number => y !== null);
    expect(peaks(lows, 0.2)).toBe(5);
    expect(Math.max(...lows)).toBeLessThanOrEqual(60.1);
    expect(Math.max(...lows)).toBeGreaterThan(58);
  });
});

describe('the shared helpers: lerp, turned, fillIn, speckles, scallop, eyeRing, owlWings, gillFrills and a long ear\'s tip', () => {
  it('lerp: the point s of the way from p to q, past them outside 0 to 1', () => {
    expect(lerp([10, 20], [30, 60], 0)).toEqual([10, 20]);
    expect(lerp([10, 20], [30, 60], 0.5)).toEqual([20, 40]);
    expect(lerp([10, 20], [30, 60], 1.5)).toEqual([40, 80]);
  });

  it('turned: a point turned about another, clockwise on screen; a left part turned by a mirrors a right one turned by -a', () => {
    const [x, y] = turned([60, 50], [50, 50], Math.PI / 2);
    expect(x).toBeCloseTo(50);
    expect(y).toBeCloseTo(60); // right of o turns to below it
    const l = turned([40, 30], [45, 50], 0.4), r = turned([60, 30], [55, 50], -0.4);
    expect(l[0] + r[0]).toBeCloseTo(100);
    expect(l[1]).toBeCloseTo(r[1]);
    expect(turned([40, 30], [45, 50], 0)).toEqual([40, 30]);
  });

  it('fillIn: the shape in one flat colour, kept to inside', () => {
    const f = fillCtx();
    fillIn(f.ctx, oval(50, 50, 10, 10), oval(60, 50, 10, 10), '#123456');
    expect(topAt(f, 55, 50, within)).toBe('#123456');
    expect(topAt(f, 65, 50, within)).toBeNull(); // in the shape, outside inside
    expect(topAt(f, 45, 50, within)).toBeNull(); // inside, outside the shape
  });

  it('speckles: a dot in the pattern colour at each place, kept to inside; those above headBelow move down with the head', () => {
    const f = fillCtx();
    speckles(f.ctx, MARKED, oval(50, 50, 40, 40), [[40, 30, 2], [60, 70, 2]], 5, 50);
    expect(topAt(f, 40, 35, within)).toBe(MARKED.pattern); // the head's dot, dropped 5
    expect(topAt(f, 40, 30, within)).toBeNull();
    expect(topAt(f, 60, 70, within)).toBe(MARKED.pattern); // the body's dot stays
    const none = fillCtx();
    speckles(none.ctx, MARKED, oval(0, 0, 5, 5), [[60, 70, 2]]);
    expect(topAt(none, 60, 70, within)).toBeNull();
  });

  it('scallop: a little "u" w wide hanging from (x, y), open above its inner curve, nothing past its ends', () => {
    const f = flat(scallop(50, 50, 10));
    expect(f.paintedAt(50, 51)).toBe(false); // above the inner curve (0.2 w down at the middle)
    expect(f.paintedAt(50, 53)).toBe(true);
    expect(f.paintedAt(50, 54.5)).toBe(false); // below the outer curve (0.39 w down)
    expect(f.paintedAt(44, 50.2)).toBe(false);
  });

  it('eyeRing: a ring from r0 out to r1 round (x, y), a little taller than wide, its middle open', () => {
    const f = flat(eyeRing(50, 50, 4, 6));
    expect(f.paintedAt(55, 50)).toBe(true);
    expect(f.paintedAt(50, 50)).toBe(false);
    expect(f.paintedAt(56.5, 50)).toBe(false);
    expect(f.paintedAt(50, 56.2)).toBe(true); // 6.36 tall
  });

  it('owlWings: two wings mirrored about cx, folded and dotted in the dot colour, or spread with no dots', () => {
    const rec = recordingCtx();
    const folded = owlWings(rec.ctx, tone(MARKED.main), 50, [28, 45, 50, 18], false, [[0.4, 0.3], [0.6, 0.2]], MARKED.accent);
    expect(folded).toHaveLength(2);
    expect(coloursUsed(rec.ops).has(MARKED.accent)).toBe(true);
    const [l, r] = folded.map(flat);
    for (let y = 40; y <= 98; y += 4) for (let x = 2; x <= 48; x += 3) expect(l!.paintedAt(x, y), `${x} ${y}`).toBe(r!.paintedAt(100 - x, y));
    expect(l!.paintedAt(22, 70)).toBe(true);
    const open = recordingCtx();
    const spread = owlWings(open.ctx, tone(MARKED.main), 50, [28, 45, 50, 18], true, [[0.4, 0.3]], MARKED.accent);
    expect(coloursUsed(open.ops).has(MARKED.accent)).toBe(false);
    expect(flat(spread[0]!).paintedAt(22, 85)).toBe(false); // half as long, lifted out: not down the side
  });

  it('gillFrills: round frills on alternate sides of a gill along its outer half, none by its base; the gill wears them', () => {
    const fr = flat(gillFrills([50, 50], [50, 10], 6));
    expect(fr.paintedAt(53, 30)).toBe(true); // halfway out, on one side
    expect(fr.paintedAt(47, 24.4)).toBe(true); // further out, on the other
    expect(fr.paintedAt(53, 14)).toBe(false); // the last frill is on the other side
    expect(fr.paintedAt(47, 14)).toBe(true);
    expect(fr.paintedAt(50, 45)).toBe(false); // nothing by the base
    const g = flat(gill(recordingCtx().ctx, tone(MARKED.main), [50, 50], [50, 10], 6));
    for (const [x, y] of [[53, 30], [47, 24.4], [47, 14]] as const) expect(g.paintedAt(x, y)).toBe(true);
  });

  it('ear with long and a tipColour: the tip in that colour, kept to the long outline and filling its round end', () => {
    const f = fillCtx();
    ear(f.ctx, tone(MARKED.main), null, [50, 90], [50, 30], 12, { long: true, tipColour: '#123456' });
    expect(topAt(f, 50, 33, within)).toBe('#123456');
    expect(topAt(f, 54, 36, within)).toBe('#123456'); // across the round end, wider than a pointed tip
    expect(topAt(f, 50, 70, within)).not.toBe('#123456');
    expect(topAt(f, 50, 28, within)).toBeNull();
    expect(topAt(f, 57.5, 36, within)).toBeNull(); // nothing past the outline
  });
});

describe('the shared helpers for jellies, mosses and feathered wings: squashed, jellyTop, baseBand, bubble, spiral, clover, tuft and featherAt', () => {
  it('squashed: a point squashed across about x 50 and up about the base, the base itself staying put', () => {
    expect(squashed([30, 47.5], 1, 1)).toEqual([30, 47.5]);
    expect(squashed([30, 47.5], 1.1, 0.8)).toEqual([28, 57.5]); // 50 - 20 × 1.1; 97.5 - 50 × 0.8
    expect(squashed([70, 97.5], 0.5, 0.5)).toEqual([60, 97.5]);
    expect(squashed([50, 50], 1, 0.5, 90)).toEqual([50, 70]);
  });

  it('jellyTop: the whole jelly, and its top: the outline\'s first points and their mirror images, closed by a straight edge; both posed', () => {
    const b = { outline: [[50, 10], [80, 20], [90, 50], [90, 90], [10, 90], [10, 50], [20, 20]] as Pt[], shared: 3, edge: [86, 60] as Pt };
    const still = jellyTop(b, (q) => q), top = flat(still.top), whole = flat(still.whole);
    for (const [x, y] of [[50, 30], [50, 57], [20, 50], [80, 50]] as const) expect(top.paintedAt(x, y), `top ${x} ${y}`).toBe(true);
    expect(top.paintedAt(50, 63)).toBe(false); // below its edge
    for (const [x, y] of [[50, 30], [50, 63], [50, 85], [15, 80], [85, 80]] as const) expect(whole.paintedAt(x, y), `whole ${x} ${y}`).toBe(true);
    // posed: squashed to half its height about y 90, the top's edge falls to 75 and the whole jelly's top to 50
    const posed = jellyTop(b, (q) => squashed(q, 1, 0.5, 90)), top2 = flat(posed.top), whole2 = flat(posed.whole);
    expect(top2.paintedAt(50, 72)).toBe(true);
    expect(top2.paintedAt(50, 78)).toBe(false);
    expect(whole2.paintedAt(50, 55)).toBe(true);
    expect(whole2.paintedAt(50, 47)).toBe(false);
  });

  it('baseBand: the band in its tone below a curve from top at the sides to mid in the middle, kept to inside', () => {
    const f = fillCtx();
    baseBand(f.ctx, tone(MARKED.light), oval(50, 50, 70, 50), 88, 92);
    expect(f.paintedAt(50, 93)).toBe(true);
    expect(f.paintedAt(50, 89)).toBe(false); // above the curve's middle (it dips to 92 there)
    expect(f.paintedAt(10, 90.5)).toBe(true); // near the sides the curve is higher
    expect(f.paintedAt(50, 99.5)).toBe(true);
    expect(f.paintedAt(50, 100.5)).toBe(false); // kept to inside
  });

  it('bubble: a ring with its middle open, or a dot', () => {
    const ring = flat(bubble(50, 50, 4, 1)), dot = flat(bubble(50, 50, 4, 0));
    expect(ring.paintedAt(53, 50)).toBe(true);
    expect(ring.paintedAt(50, 50)).toBe(false);
    expect(dot.paintedAt(50, 50)).toBe(true);
    expect(dot.paintedAt(54.5, 50)).toBe(false);
  });

  it('spiral: a band winding out from (x, y) to r, open between its turns', () => {
    const f = flat(spiral(50, 50, 10));
    let on = 0;
    for (let x = 50; x <= 62; x += 0.25) if (f.paintedAt(x, 50)) on++;
    expect(on).toBeGreaterThan(0);
    expect(on).toBeLessThan(48 * 0.7); // gaps between the turns
    expect(f.paintedAt(62, 50)).toBe(false);
    expect(f.paintedAt(50, 38)).toBe(false); // nothing past r
  });

  it('clover: four round leaves about (x, y), the middle filled', () => {
    const f = flat(clover(50, 50, 2));
    for (const [x, y] of [[48, 49.6], [52, 49.6], [50, 47.6], [50, 51.6], [50, 50]] as const) expect(f.paintedAt(x, y), `${x} ${y}`).toBe(true);
    expect(f.paintedAt(47.5, 52.5)).toBe(false); // between two leaves
  });

  it('tuft: three blades standing up from (x, y), the middle one tallest', () => {
    const f = flat(tuft(50, 90, 6));
    expect(f.paintedAt(50, 85)).toBe(true);
    expect(f.paintedAt(47.2, 87.5)).toBe(true);
    expect(f.paintedAt(52.8, 87.5)).toBe(true);
    expect(f.paintedAt(50, 82.5)).toBe(false);
    expect(f.paintedAt(46, 83)).toBe(false);
  });

  it('featherAt: the points of a featherWing, up it and out across it, mirrored by side', () => {
    const up = featherAt([50, 80], 40, 1, 0);
    expect(up(0, 0)).toEqual([50, 80]);
    expect(up(10, 0)).toEqual([60, 80]);
    expect(up(0, 1)).toEqual([50, 40]);
    const l = featherAt([40, 80], 40, -1, 0.3), r = featherAt([60, 80], 40, 1, 0.3);
    const [lx, ly] = l(8, 0.6), [rx, ry] = r(8, 0.6);
    expect(lx + rx).toBeCloseTo(100);
    expect(ly).toBeCloseTo(ry);
    // the wing's own feathers lie where it says: its top, up the wing
    expect(flat(featherWing(recordingCtx().ctx, tone(MARKED.extra), [60, 80], 40, 20, 1, 0.3)).paintedAt(...r(5, 0.9))).toBe(true);
  });
});
