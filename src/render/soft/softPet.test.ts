import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SPECIES } from '../../data';
import type { Stage } from '../../core/types';
import { recordingCtx } from '../../test/recordingCtx';
import { FRAME_ORDER, type FrameKey } from '../sprites';
import { rgba } from './softKit';
import { clearPictures, hasPicture, picture, pictureBytes, pictureCount, SOFT_CACHE_BYTES, setCanvasFactory } from './softCache';
import { SOFT_PET_MARGIN, drawSoftPet, petTones, softPetSilhouette, type PetPaint, type PetTones } from './softPet';
import { SOFT_SPECIES } from './pets';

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

  it('the head anchor sits on top of the head, above the eyes; the neck anchor below the eyes', () => {
    for (const stage of STAGES) for (const frame of FRAME_ORDER) {
      const where = `${stage} ${frame}`;
      const all = painted(key, paintOf(stage, frame)).bounds()!;
      // the eyes (open in the eye colour, closed lids in the dark tone) and the nose
      const open = boundsOf(key, paintOf(stage, frame), MARKED.eye)!;
      const lids = boundsOf(key, paintOf(stage, frame), MARKED.dark) ?? open;
      const eyes = { x0: Math.min(open.x0, lids.x0), y0: Math.min(open.y0, lids.y0), x1: Math.max(open.x1, lids.x1), y1: Math.max(open.y1, lids.y1) };
      const head = species.anchor(stage, frame, 'head');
      const neck = species.anchor(stage, frame, 'neck');
      for (const a of [head, neck]) {
        expect(a.x, where).toBeGreaterThan(all.x0);
        expect(a.x, where).toBeLessThan(all.x1);
        expect(a.y, where).toBeGreaterThan(all.y0);
        expect(a.y, where).toBeLessThan(all.y1);
        expect(a.w, where).toBeGreaterThan(10);
        expect(a.w, where).toBeLessThan(all.x1 - all.x0);
      }
      expect(head.y, where).toBeLessThan(eyes.y0);
      expect(neck.y, where).toBeGreaterThan(eyes.y1);
      // the head anchor is on the head: something is painted just under it
      expect(head.x, where).toBeGreaterThan(eyes.x0);
      expect(head.x, where).toBeLessThan(eyes.x1);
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
      const m = Math.ceil(box * SOFT_PET_MARGIN);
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
    expect(made[0]![0]).toBe(16 * 3 * 2 + 2 * Math.ceil(16 * 3 * 2 * SOFT_PET_MARGIN));
    // a stub with no getTransform (and one whose getTransform gives nothing usable)
    const plain = { drawImage: () => {}, save() {}, restore() {}, translate() {}, scale() {} } as unknown as CanvasRenderingContext2D;
    drawSoftPet(plain, 'fox', FOX, 1, 0, 0, 16, false, 2);
    expect(made[1]![0]).toBe(32 + 2 * Math.ceil(32 * SOFT_PET_MARGIN));
    const odd = { ...plain, getTransform: () => ({ addColorStop() {} }) } as unknown as CanvasRenderingContext2D;
    drawSoftPet(odd, 'fox', FOX, 1, 0, 0, 16, false, 2);
    expect(made).toHaveLength(2); // the same picture as the stub's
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
      await Promise.resolve(); // the next frame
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
      for (const c of colours) expect(c.startsWith('#6a5a7a') || c.startsWith('rgba(106,90,122,'), `${key} ${c}`).toBe(true);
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
