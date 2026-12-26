import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DANCE_RULES, SNACK_FACES } from '../../data';
import { fillCtx } from '../../test/fillCtx';
import { recordingCtx } from '../../test/recordingCtx';
import { GAME_SPRITES, drawGameSprite, faceSprite, type GameSprite } from '../gameArt';
import { drawOverlay } from '../overlays';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import {
  GAME_FIELDS, drawCopyLight, drawDanceFlash, drawDanceTargets, drawGameField, drawPatienceBar, drawStackGround, drawStackHills, drawStackRock,
  drawThoughtBubble, paintSoftGameSprite, type GameField,
} from './softGameArt';

type Box = { x0: number; y0: number; x1: number; y1: number };
type Poly = readonly (readonly [number, number])[];
const boxOf = (polys: readonly Poly[]): Box | null => {
  const pts = polys.flat();
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/** Where a paint put paint, clips counted (each fill's box cut to its clips' boxes), in the context's outermost units. */
function paintedBox(paint: (g: CanvasRenderingContext2D) => void): Box | null {
  const f = fillCtx();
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

/** Where a sprite paints, as a grid of cells (every 2 units of its 100-unit box): its silhouette, colour left out. */
function mask(key: GameSprite): boolean[] {
  const f = fillCtx();
  paintSoftGameSprite(f.ctx, key, 100);
  const out: boolean[] = [];
  for (let y = 1; y < 100; y += 2) for (let x = 1; x < 100; x += 2) out.push(f.paintedAt(x, y));
  return out;
}
/** How much two masks differ: the cells painted in one and not the other, over the cells painted in either. */
function apart(a: readonly boolean[], b: readonly boolean[]): number {
  let either = 0, one = 0;
  a.forEach((v, i) => {
    if (v || b[i]) either++;
    if (v !== b[i]) one++;
  });
  return either ? one / either : 0;
}

/** Every colour a paint used, lower case: flat fill styles and gradient stops. */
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
type Blit = [string, HTMLCanvasElement, number, number, number, number];
const blits = (ops: unknown[][]): Blit[] => ops.filter((o) => o[0] === 'drawImage') as Blit[];

const OLD_SHEET: readonly GameSprite[] = [
  'berry', 'fish', 'honey', 'beetle', 'cake', 'puff', 'pebble', 'star', 'log', 'rock', 'card', 'heart', 'note', 'visitor', 'mole', 'bee',
  'hole', 'bush', 'berryGreen', 'bobber', 'tuft', 'mushroom', 'thorn', 'stirPot', 'stirArrow',
];
/** The canvas sizes each field is drawn at (the games' fields). */
const FIELD_SIZES: Readonly<Record<GameField, readonly [number, number]>> = { dance: [120, 104], visitors: [120, 96], stack: [120, 96], copy: [120, 56] };

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('the soft game sprites', () => {
  it('are the old sheet\'s 25 in its order (the six Match faces first), then the empty heart', () => {
    expect(GAME_SPRITES.slice(0, 25)).toEqual(OLD_SHEET);
    expect(GAME_SPRITES).toEqual([...OLD_SHEET, 'heartEmpty']);
    expect(SNACK_FACES.map((_, i) => faceSprite(i))).toEqual(GAME_SPRITES.slice(0, 6));
  });

  it('every sprite paints something, in soft colours: never black', () => {
    for (const key of GAME_SPRITES) {
      const rec = recordingCtx();
      paintSoftGameSprite(rec.ctx, key, 100);
      expect(rec.ops.filter((o) => o[0] === 'fill').length, key).toBeGreaterThan(3);
      for (const c of coloursUsed(rec.ops)) expect(c, key).not.toMatch(/^#0{6}$|^rgba\(0,0,0,/);
    }
  });

  it('every sprite stays inside its box, at any size, and is big in it', () => {
    for (const key of GAME_SPRITES) {
      for (const size of [100, 32, 16]) {
        const b = paintedBox((g) => paintSoftGameSprite(g, key, size))!;
        expect(b, key).not.toBeNull();
        expect(b.x0, `${key} ${size}`).toBeGreaterThanOrEqual(0);
        expect(b.y0, `${key} ${size}`).toBeGreaterThanOrEqual(0);
        expect(b.x1, `${key} ${size}`).toBeLessThanOrEqual(size);
        expect(b.y1, `${key} ${size}`).toBeLessThanOrEqual(size);
        expect(Math.max(b.x1 - b.x0, b.y1 - b.y0) / size, `${key} ${size}`).toBeGreaterThan(0.7);
      }
    }
  });

  it('any two sprites differ in shape', () => {
    const shapes = GAME_SPRITES.map((key) => {
      const rec = recordingCtx();
      paintSoftGameSprite(rec.ctx, key, 100);
      return geometry(rec.ops);
    });
    expect(new Set(shapes).size).toBe(GAME_SPRITES.length);
  });

  it('the six Match faces differ by outline, not only colour', () => {
    const faces = SNACK_FACES.map((_, i) => faceSprite(i));
    const masks = faces.map((k) => [k, mask(k)] as const);
    for (const [a, ma] of masks) for (const [b, mb] of masks) {
      if (a >= b) continue;
      expect(apart(ma, mb), `${a} and ${b}`).toBeGreaterThan(0.3);
    }
  });

  it('a ripe and an unripe berry differ by outline, and so do a full and an empty heart', () => {
    expect(apart(mask('berry'), mask('berryGreen'))).toBeGreaterThan(0.3);
    // the empty heart keeps the full one's outline (a slot for it) with its middle gone: over a fifth of it
    expect(apart(mask('heart'), mask('heartEmpty'))).toBeGreaterThan(0.2);
    const full = fillCtx(), empty = fillCtx();
    paintSoftGameSprite(full.ctx, 'heart', 100);
    paintSoftGameSprite(empty.ctx, 'heartEmpty', 100);
    expect(full.paintedAt(50, 45)).toBe(true);
    expect(empty.paintedAt(50, 45)).toBe(false);
  });

  it('Hop\'s log and rock stand on the ground: their art ends 13 px down the 16 px box, as the old cells did', () => {
    for (const key of ['log', 'rock'] as const) {
      const b = paintedBox((g) => paintSoftGameSprite(g, key, 16))!;
      expect(b.y1, key).toBeGreaterThan(12.75);
      expect(b.y1, key).toBeLessThanOrEqual(13.25);
    }
  });

  it('an unknown key paints and draws nothing, and does not throw', () => {
    setCanvasFactory(recordingCanvas);
    for (const key of ['nope', 'toString', '__proto__', 'constructor', '']) {
      const paint = recordingCtx();
      expect(() => paintSoftGameSprite(paint.ctx, key as GameSprite, 100), key).not.toThrow();
      expect(paint.ops, key).toEqual([]);
      const rec = canvasCtx(2);
      expect(() => drawGameSprite(rec.ctx, key as GameSprite, 0, 0, 1), key).not.toThrow();
      expect(rec.ops, key).toEqual([]);
    }
    expect(pictureCount()).toBe(0);
  });
});

describe('drawGameSprite', () => {
  it('is 16 × scale: one picture per sprite and landed size, blitted unscaled with its top-left on (x, y)', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = canvasCtx(2);
    drawGameSprite(rec.ctx, 'log', 6, 4, 1);
    drawGameSprite(rec.ctx, 'log', 30, 4, 1);
    expect(pictureCount()).toBe(1);
    expect(made).toEqual([[32, 32]]);
    const [a, b] = blits(rec.ops);
    expect(a![1]).toBe(b![1]);
    expect([a![2], a![3], a![4], a![5]]).toEqual([6, 4, 16, 16]);
    expect([b![2], b![3], b![4], b![5]]).toEqual([30, 4, 16, 16]);
    // a visitor at scale 2 is 32 square, another picture
    drawGameSprite(rec.ctx, 'visitor', 12, 46, 2);
    const [, , v] = blits(rec.ops);
    expect([v![2], v![3], v![4], v![5], v![1].width]).toEqual([12, 46, 32, 32, 64]);
    expect(pictureCount()).toBe(2);
    // nothing switches smoothing off: the pictures blit unscaled
    expect(rec.ops.some((op) => op[0] === 'set' && op[1] === 'imageSmoothingEnabled')).toBe(false);
  });

  it('under a scale(2) and a translate (a shaken or zoomed canvas) blits at its backing size ÷ density ÷ 2, on a device pixel', () => {
    setCanvasFactory(recordingCanvas);
    for (const density of [1, 1.5, 2, 3, 5.47]) {
      for (const key of ['heart', 'rock', 'cake'] as const) {
        clearPictures();
        const rec = canvasCtx(density);
        rec.ctx.translate(0.3, 0.7);
        rec.ctx.scale(2, 2);
        drawGameSprite(rec.ctx, key, 10.2, 5.1, 0.5);
        const found = blits(rec.ops);
        expect(found, `${key} @${density}`).toHaveLength(1);
        const [blit] = found;
        const pic = blit![1];
        expect(pic.width, `${key} @${density}`).toBe(Math.round(8 * density * 2));
        expect(blit![4], `${key} @${density}`).toBeCloseTo(pic.width / density / 2, 9);
        expect(blit![5], `${key} @${density}`).toBeCloseTo(pic.height / density / 2, 9);
        const dx = density * (0.3 + 2 * blit![2]), dy = density * (0.7 + 2 * blit![3]);
        expect(Math.abs(dx - Math.round(dx)), `${key} @${density}`).toBeLessThan(1e-6);
        expect(Math.abs(dy - Math.round(dy)), `${key} @${density}`).toBeLessThan(1e-6);
        expect(Math.abs(blit![2] - 10.2) * 2 * density, `${key} @${density}`).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(Math.abs(blit![3] - 5.1) * 2 * density, `${key} @${density}`).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it('leaves the caller\'s alpha alone (Hop\'s blinking pet and lost hearts, Dance Off\'s missed notes)', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    rec.ctx.globalAlpha = 0.35;
    rec.ops.length = 0;
    drawGameSprite(rec.ctx, 'note', 12, 40, 1);
    expect(blits(rec.ops)).toHaveLength(1);
    expect(rec.ops.some((op) => op[0] === 'set' && op[1] === 'globalAlpha')).toBe(false);
  });

  it('draws the heart and the note as the overlays\' own pictures', () => {
    setCanvasFactory(recordingCanvas);
    const a = canvasCtx(2), b = canvasCtx(2);
    drawGameSprite(a.ctx, 'heart', 0, 0, 1);
    drawGameSprite(a.ctx, 'note', 0, 0, 1);
    drawOverlay(b.ctx, 'heart', 0, 0, 2);
    drawOverlay(b.ctx, 'note', 0, 0, 2);
    expect(blits(a.ops).map((o) => o[1])).toEqual(blits(b.ops).map((o) => o[1]));
    expect(pictureCount()).toBe(2);
  });

  it('without a picture (no 2D context) paints straight on, in the same box', () => {
    setCanvasFactory(() => undefined);
    for (const key of GAME_SPRITES) {
      const direct = paintedBox((g) => drawGameSprite(g, key, 12, 30, 2))!;
      const own = paintedBox((g) => { g.translate(12, 30); paintSoftGameSprite(g, key, 32); })!;
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(direct[k], `${key} ${k}`).toBeCloseTo(own[k], 9);
    }
  });
});

describe('drawGameField', () => {
  it('is Dance Off\'s, Visitors\', Rock Stack\'s and Copy Me\'s backdrop', () => {
    expect([...GAME_FIELDS].sort()).toEqual(['copy', 'dance', 'stack', 'visitors']);
  });

  it('each field paints the whole canvas', () => {
    setCanvasFactory(() => undefined);
    for (const kind of GAME_FIELDS) {
      const [w, h] = FIELD_SIZES[kind];
      const f = fillCtx();
      drawGameField(f.ctx, kind, w, h, 0, true);
      for (let y = 0.5; y < h; y += 3) for (let x = 0.5; x < w; x += 3) expect(f.paintedAt(x, y), `${kind} at ${x}, ${y}`).toBe(true);
    }
  });

  it('is one picture per field and size, painted once across frames, blitted unscaled at the canvas\'s top-left', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    for (const kind of GAME_FIELDS) {
      made.length = 0;
      const [w, h] = FIELD_SIZES[kind];
      const k = 328 / 120 * 2; // a 120-unit canvas laid out 328 CSS px wide at DPR 2
      const rec = canvasCtx(k);
      for (let t = 0; t < 10; t++) drawGameField(rec.ctx, kind, w, h, t * 100, true);
      expect(made.filter(([pw]) => pw === Math.round(w * k)), kind).toEqual([[Math.round(w * k), Math.round(h * k)]]);
      const [blit] = blits(rec.ops);
      expect([blit![2], blit![3]], kind).toEqual([0, 0]);
      expect(blit![4] * k, kind).toBeCloseTo(Math.round(w * k), 9);
      expect(blit![5] * k, kind).toBeCloseTo(Math.round(h * k), 9);
    }
  });

  it('is deterministic, and holds still with reduced motion', () => {
    setCanvasFactory(() => undefined);
    for (const kind of GAME_FIELDS) {
      const [w, h] = FIELD_SIZES[kind];
      const run = (t: number, still: boolean): string => {
        const rec = recordingCtx();
        drawGameField(rec.ctx, kind, w, h, t, still);
        return JSON.stringify(rec.ops);
      };
      expect(run(0, true), kind).toBe(run(0, true));
      expect(run(1234, true), kind).toBe(run(0, true));
      expect(run(5000, true), kind).toBe(run(31_000, true));
      expect(run(5000, false), kind).toBe(run(5000, false));
    }
  });

  it('moves a little with motion on: Dance Off\'s lights twinkle and Rock Stack\'s clouds drift', () => {
    setCanvasFactory(() => undefined);
    for (const kind of ['dance', 'stack'] as const) {
      const [w, h] = FIELD_SIZES[kind];
      const run = (t: number): string => {
        const rec = recordingCtx();
        rec.ctx.globalAlpha = 1;
        drawGameField(rec.ctx, kind, w, h, t, false);
        return JSON.stringify(rec.ops);
      };
      expect(run(0), kind).not.toBe(run(2500));
    }
  });

  it('any two fields differ', () => {
    setCanvasFactory(() => undefined);
    const ops = GAME_FIELDS.map((kind) => {
      const rec = recordingCtx();
      drawGameField(rec.ctx, kind, 120, 96, 0, true);
      return JSON.stringify(rec.ops);
    });
    expect(new Set(ops).size).toBe(GAME_FIELDS.length);
  });
});

describe('the shapes the games keep', () => {
  it('a Rock Stack rock is rounded and shaded, in its own box at every width, never a black outline', () => {
    for (const w of [1, 2, 3, 4, 7, 48, 120]) {
      for (const tone of [0, 1, 2]) {
        const b = paintedBox((g) => drawStackRock(g, 10, 20, w, 8, tone))!;
        expect(b.x0, `${w}`).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(b.y0, `${w}`).toBeGreaterThanOrEqual(20 - 1e-9);
        expect(b.x1, `${w}`).toBeLessThanOrEqual(10 + w + 1e-9);
        expect(b.y1, `${w}`).toBeLessThanOrEqual(28 + 1e-9);
        const rec = recordingCtx();
        drawStackRock(rec.ctx, 10, 20, w, 8, tone);
        for (const c of coloursUsed(rec.ops)) expect(c).not.toMatch(/^#0{6}$|^#463f52$/);
      }
    }
    // the corners are rounded: a full-width rock leaves its corner pixel bare
    const f = fillCtx();
    drawStackRock(f.ctx, 0, 0, 48, 8, 0);
    expect(f.paintedAt(0.2, 0.2)).toBe(false);
    expect(f.paintedAt(24, 4)).toBe(true);
  });

  it('the Rock Stack ground is a strip the width of the field, on the ground line', () => {
    setCanvasFactory(() => undefined);
    const b = paintedBox((g) => drawStackGround(g, 94, 120))!;
    expect(b.x0).toBeLessThanOrEqual(0);
    expect(b.x1).toBeGreaterThanOrEqual(120);
    expect(b.y1).toBeGreaterThanOrEqual(96);
    expect(b.y0).toBeGreaterThanOrEqual(90);
  });

  it('the patience bar fills its share of the track, rounded, in its old box', () => {
    for (const left of [1, 0.6, 0.3, 0.1, 0]) {
      const f = fillCtx();
      drawPatienceBar(f.ctx, 8, 88, 104, 4, left);
      const b = paintedBox((g) => drawPatienceBar(g, 8, 88, 104, 4, left))!;
      expect([b.x0, b.y0, b.x1, b.y1]).toEqual([7, 87, 113, 93]);
      // the fill ends where the old bar's did: Math.round(104 × left) along
      const end = 8 + Math.round(104 * left);
      const fills = f.fills.length;
      expect(fills).toBeGreaterThan(left > 0 ? 2 : 0);
      if (left > 0.05) expect(f.paintedAt(end - 1.5, 90)).toBe(true);
    }
  });

  it('the thought bubble and its dots stay in their boxes', () => {
    setCanvasFactory(() => undefined);
    const b = paintedBox((g) => drawThoughtBubble(g, 44, 8, 44, 36, [[42, 42, 4], [41, 48, 3]]))!;
    expect(b.x0).toBeGreaterThanOrEqual(41);
    expect(b.y0).toBeGreaterThanOrEqual(8);
    expect(b.x1).toBeLessThanOrEqual(88);
    expect(b.y1).toBeLessThanOrEqual(51);
  });

  it('Copy Me\'s light is a soft round light in its square, one picture per pad colour', () => {
    setCanvasFactory(recordingCanvas);
    const rec = canvasCtx(2);
    for (const c of ['#8fbf6a', '#9a8ae0', '#f7c84a', '#e46a8c']) drawCopyLight(rec.ctx, 54, 4, 12, c);
    drawCopyLight(rec.ctx, 54, 4, 12, '#8fbf6a');
    expect(pictureCount()).toBe(4);
    for (const b of blits(rec.ops)) expect([b[2], b[3], b[4], b[5]]).toEqual([54, 4, 12, 12]);
    setCanvasFactory(() => undefined);
    const box = paintedBox((g) => drawCopyLight(g, 54, 4, 12, '#e46a8c'))!;
    expect(box.x0).toBeGreaterThanOrEqual(54);
    expect(box.x1).toBeLessThanOrEqual(66);
  });

  it('Dance Off\'s flash lights its lane, inside it', () => {
    const b = paintedBox((g) => drawDanceFlash(g, 40, 0, 40, 104, '#f7c84a'))!;
    expect(b.x0).toBeGreaterThanOrEqual(40 - 1e-9);
    expect(b.x1).toBeLessThanOrEqual(80 + 1e-9);
    expect(b.y0).toBeGreaterThanOrEqual(-1e-9);
    expect(b.y1).toBeLessThanOrEqual(104 + 1e-9);
  });

  it('Dance Off\'s target rings sit on the hit line, one hollow ring in each lane, in a band along the line', () => {
    setCanvasFactory(() => undefined);
    const [w, h] = FIELD_SIZES.dance;
    const hit = DANCE_RULES.hitY;
    const f = fillCtx();
    drawDanceTargets(f.ctx, w, h);
    for (const cx of [20, 60, 100]) {
      expect(f.paintedAt(cx, hit), `centre ${cx}`).toBe(false); // hollow: a note shows through
      expect(f.paintedAt(cx - 7, hit), `left of ${cx}`).toBe(true);
      expect(f.paintedAt(cx + 7, hit), `right of ${cx}`).toBe(true);
      expect(f.paintedAt(cx, hit - 7), `top of ${cx}`).toBe(true);
      expect(f.paintedAt(cx, hit + 7), `bottom of ${cx}`).toBe(true);
    }
    expect(f.paintedAt(40, hit)).toBe(false); // between lanes: the field's own bar, not the rings
    const b = paintedBox((g) => drawDanceTargets(g, w, h))!;
    expect(b.y0).toBeGreaterThanOrEqual(hit - 10);
    expect(b.y1).toBeLessThanOrEqual(hit + 10);
    expect(b.x0).toBeGreaterThanOrEqual(0);
    expect(b.x1).toBeLessThanOrEqual(w);
    // the field no longer paints them, so the game can draw them over the pet: no fill in it is the left ring's
    const leftRing = (fills: typeof f.fills): number => fills.filter((x) => {
      const r = boxOf(x.polys);
      return !!r && [r.x0 - 12, r.y0 - (hit - 8), r.x1 - 28, r.y1 - (hit + 8)].every((d) => Math.abs(d) < 1e-6);
    }).length;
    expect(leftRing(f.fills)).toBe(1);
    const field = fillCtx();
    drawGameField(field.ctx, 'dance', w, h, 0, true);
    expect(leftRing(field.fills)).toBe(0);
  });

  it('Dance Off\'s target rings are one picture per field size, blitted unscaled', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const k = 328 / 120 * 2;
    const rec = canvasCtx(k);
    for (let t = 0; t < 5; t++) drawDanceTargets(rec.ctx, 120, 104);
    expect(made).toEqual([[Math.round(120 * k), Math.round(20 * k)]]);
    const all = blits(rec.ops);
    expect(all).toHaveLength(5);
    expect(all[0]![4] * k).toBeCloseTo(Math.round(120 * k), 9);
  });

  it('Rock Stack\'s far hills paint along the bottom of the field, the same every time, and sink out of it', () => {
    setCanvasFactory(() => undefined);
    const run = (sink: number): string => {
      const rec = recordingCtx();
      drawStackHills(rec.ctx, 120, 96, sink);
      return JSON.stringify(rec.ops);
    };
    expect(run(0)).toBe(run(0));
    expect(run(5)).not.toBe(run(0));
    const flat = paintedBox((g) => drawStackHills(g, 120, 96, 0))!;
    expect(flat.x0).toBeLessThanOrEqual(0);
    expect(flat.x1).toBeGreaterThanOrEqual(120);
    expect(flat.y0).toBeGreaterThanOrEqual(96 - 22);
    expect(flat.y1).toBeLessThanOrEqual(96 + 1e-9);
    const f = fillCtx();
    drawStackHills(f.ctx, 120, 96, 0);
    expect(f.paintedAt(60, 95)).toBe(true); // the hills reach the bottom edge
    expect(f.paintedAt(60, 70)).toBe(false); // and leave the sky above them
    // sunk 5 units, they move down 5 (and are cut off at the field's bottom by the canvas)
    const sunk = paintedBox((g) => drawStackHills(g, 120, 96, 5))!;
    expect(sunk.y0).toBeCloseTo(flat.y0 + 5, 9);
    // sunk their whole height, they are gone
    expect(run(22)).toBe('[]');
    expect(run(40)).toBe('[]');
  });
});
