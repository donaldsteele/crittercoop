import type { SeasonKey } from '../../data/seasons';
import type { Area } from '../../world/area';
import { TILE, type Pt } from '../../world/grid';
import type { WorldSprite } from '../worldScene';
import { GROUND_MARGIN, groundPicture, inPolygon, pondRings, seedOf, tuftSpots } from './softGround';
import { fillCircle, fillEllipse, mix, rgba, rng, shade, softDensity, softLook, type SoftLook } from './softKit';
import { picture } from './softCache';
import { SMOKE_FROM, THING_BOX, drawSoftThing, type SoftThing } from './softThings';

// Art, not frozen, never in a save: the walkable world's ambient motion (soft art, phase 1). A breeze sways the tufts
// and the tree and bush crowns, the ponds shimmer, smoke rises from the chimney and the cooking pot, and the season's
// drifters cross the area: butterflies in spring and summer, falling petals in spring, falling leaves in autumn, snow
// in winter. It is all drawn over the cached pictures each frame, a few small shapes and blits, and is a pure function
// of the time: nothing is kept between frames, and no picture is ever made for a moment. With motion off (reduced
// motion) none of it draws, so the scene is still.

export type AmbientKind = 'butterfly' | 'petal' | 'leaf' | 'snow' | 'smoke';

/** A drifting thing, sorted by feet among the world's sprites. */
export interface AmbientSprite extends WorldSprite { kind: AmbientKind }

const TAU = Math.PI * 2;

/** How far through a `period`-long cycle `t` is, from 0 to 1 (any t, negative too). */
const cycle = (t: number, period: number): number => (((t % period) + period) % period) / period;
const wave = (t: number, period: number, phase = 0): number => Math.sin(TAU * cycle(t, period) + phase);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
/** 0 below a, 1 above b, eased between. */
const ease = (a: number, b: number, v: number): number => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };
const snap = (v: number, d: number): number => Math.round(v * d) / d;

/** A number in [0, 1) from two integers, the same every time: each drifter's own randomness, cycle by cycle. */
function hash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b + 0x632be5ab) | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Things worked out once per area (the maps never change). */
function kept<T>(make: (area: Area) => T): (area: Area) => T {
  const m = new WeakMap<Area, T>();
  return (area) => {
    let v = m.get(area);
    if (v === undefined) m.set(area, (v = make(area)));
    return v;
  };
}

// ---------- the breeze ----------

/** The breeze at world x, from -1 to 1: a slow swell rolling across from the left, rising and falling in gusts. */
export function breeze(tMs: number, x: number): number {
  const gust = 0.75 + 0.25 * wave(tMs, 17_000, -x / 500);
  return gust * (0.7 * wave(tMs, 5200, -x / 160) + 0.3 * wave(tMs, 3100, 1.3 - x / 90));
}

/** The things whose picture sways, and how far (px) the top of each leans at most. */
const SWAY: Readonly<Partial<Record<SoftThing, number>>> = { tree: 1.5, 'fruit-tree': 1.3, 'fruit-tree-bare': 1.3, bush: 0.8, 'bush-bare': 0.8 };

export const sways = (art: SoftThing): boolean => SWAY[art] !== undefined;

/**
 * A thing's cached picture leaning in the breeze, its feet-centre at (cx, feetY) and its foot at world x: a small shear
 * about its feet line, so the foot stays put and the crown moves a pixel or so. A shear resamples the picture, so it is
 * drawn smoothed; with next to no lean it is the plain blit. The transform and smoothing are put back by hand: a save
 * and restore per thing costs more than the blit.
 */
export function drawSwaying(ctx: CanvasRenderingContext2D, art: SoftThing, cx: number, feetY: number, season: SeasonKey | undefined, tMs: number, worldX: number): void {
  const lean = (SWAY[art] ?? 0) * breeze(tMs, worldX);
  if (Math.abs(lean) < 0.05) {
    drawSoftThing(ctx, art, cx, feetY, season);
    return;
  }
  const box = THING_BOX[art];
  const k = lean / (box.h - box.foot);
  const m = ctx.getTransform?.(), smooth = ctx.imageSmoothingEnabled;
  if (!m) {
    drawSoftThing(ctx, art, cx, feetY, season); // a context that cannot say its transform: no sway
    return;
  }
  // x' = x + k (feetY - y)
  ctx.transform(1, 0, -k, 1, k * feetY, 0);
  ctx.imageSmoothingEnabled = true;
  drawSoftThing(ctx, art, cx, feetY, season);
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  ctx.imageSmoothingEnabled = smooth;
}

// ---------- the ground's motion: tufts and ponds ----------

/** How far (px) the top of a tuft leans at most. */
const TUFT_SWAY = 1.5;

/** The local box of the canvas the context draws on, where it can tell (else everything counts as in view). */
function inView(ctx: CanvasRenderingContext2D): Box {
  const c = ctx.canvas as HTMLCanvasElement | undefined;
  const m = c ? ctx.getTransform?.() : undefined;
  if (!c || !m || !m.a || !m.d) return { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity };
  return { x0: -m.e / m.a, y0: -m.f / m.d, x1: (c.width - m.e) / m.a, y1: (c.height - m.f) / m.d };
}

/**
 * Each tuft in view leaning in the breeze: the patch of the cached ground picture around it, blitted over itself with
 * a small shear about the tuft's foot. The patch is the very pixels beneath, so the grass round the tuft carries on and
 * nothing is drawn twice. Each shear is set straight onto the frame's transform, which is put back at the end (a save
 * and restore per tuft would cost more than the blits).
 */
function drawTufts(ctx: CanvasRenderingContext2D, area: Area, cam: Pt, tMs: number, season: SeasonKey | undefined, look: SoftLook): void {
  const pic = groundPicture(area, season);
  if (!pic) return;
  const d = softDensity(), M = GROUND_MARGIN;
  const v = inView(ctx);
  const m = ctx.getTransform?.();
  if (!m) return; // a context that cannot say its transform: no sway
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  for (const t of tuftSpots(area)) {
    if (t.flowers && look.flowers.length) continue; // a flower tile has its tuft only when the season has no flowers
    const lean = TUFT_SWAY * t.s * breeze(tMs, t.x);
    if (Math.abs(lean) < 0.06) continue;
    // the patch, in the picture's device pixels: the tuft's blades and a little grass round them
    const sx = Math.floor((t.x - 12 * t.s - 1.5 + M) * d), sy = Math.floor((t.y - 13 * t.s - 2 + M) * d);
    const sw = Math.ceil((t.x + 12 * t.s + 1.5 + M) * d) - sx, sh = Math.ceil((t.y + 1.5 + M) * d) - sy;
    const x = sx / d - M - cam.x, y = sy / d - M - cam.y, w = sw / d, h = sh / d;
    if (x + w + 2 < v.x0 || x - 2 > v.x1 || y + h < v.y0 || y > v.y1) continue;
    // the frame's transform times the shear x' = x + k (foot - y), set straight (no save and restore per tuft)
    const k = lean / h;
    ctx.setTransform(m.a, m.b, m.c - k * m.a, m.d - k * m.b, m.e + k * (y + h) * m.a, m.f + k * (y + h) * m.b);
    ctx.drawImage(pic, sx, sy, sw, sh, x, y, w, h);
  }
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  ctx.imageSmoothingEnabled = smooth;
}

/**
 * Where on each pond the light glints and the ripples rise: open water, clear of the lily pads, and far enough in from
 * the shore that a glint drifting or a ripple at its widest stays on the water (so nothing needs clipping).
 */
const shimmerSpots = kept((area: Area): Pt[][] => pondRings(area).map((ring) => {
  const xs = ring.water.map((p) => p.x), ys = ring.water.map((p) => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const clear = (p: Pt): boolean =>
    [[0, 0], [10.5, 0], [-10.5, 0], [0, 4.7], [0, -4.7], [7.5, 3.3], [-7.5, 3.3], [7.5, -3.3], [-7.5, -3.3]].every(([dx, dy]) => inPolygon({ x: p.x + dx!, y: p.y + dy! }, ring.water))
    && ring.pads.every(([px, py, r]) => Math.hypot(px - p.x, (py - p.y) * 1.6) > r + 6);
  const tries: [number, number][] = [[0.3, 0.36], [0.64, 0.62], [0.8, 0.34], [0.47, 0.72], [0.2, 0.62], [0.56, 0.3], [0.38, 0.55], [0.72, 0.5]];
  return tries.map(([fx, fy]) => ({ x: x0 + w * fx, y: y0 + h * fy })).filter(clear).slice(0, 4);
}));

/**
 * Light on each pond: three glints that brighten and fade in turn, drifting a little, and now and then a ripple
 * spreading; on a frozen pond, three sparkles on the ice instead. Each stays on the open water its spot was picked for.
 */
function drawPonds(ctx: CanvasRenderingContext2D, area: Area, cam: Pt, tMs: number, look: SoftLook): void {
  const frozen = look.touch === 'snow';
  const d = softDensity();
  pondRings(area).forEach((ring, i) => {
    const spots = shimmerSpots(area)[i] ?? [];
    if (!spots.length) return;
    spots.slice(0, 3).forEach((p, j) => {
      const u = cycle(tMs + j * 1300, 3600 + j * 700);
      const x = snap(p.x - cam.x + 2.5 * wave(tMs, 7000, j * 2), d), y = snap(p.y - cam.y, d);
      if (frozen) {
        const a = 0.9 * Math.sin(Math.PI * u) ** 3;
        if (a < 0.02) return;
        fillEllipse(ctx, x, y, 3.2, 0.6, `rgba(255,255,255,${a.toFixed(3)})`);
        fillEllipse(ctx, x, y, 0.6, 3.2, `rgba(255,255,255,${a.toFixed(3)})`);
        fillCircle(ctx, x, y, 1, `rgba(255,255,255,${a.toFixed(3)})`);
        return;
      }
      const a = 0.6 * Math.sin(Math.PI * u) ** 2;
      if (a < 0.02) return;
      fillEllipse(ctx, x, y, 4.6 - j * 0.6, 0.9, `rgba(255,255,255,${a.toFixed(3)})`);
      fillEllipse(ctx, x + 3.5, y + 2.2, 2.2, 0.6, `rgba(255,255,255,${(a * 0.7).toFixed(3)})`);
    });
    if (!frozen) {
      // a ripple every few seconds, from one open spot and then the next
      const P = 6200, n = Math.floor(tMs / P), v = cycle(tMs, P) / 0.55;
      const p = spots[(n % spots.length + spots.length) % spots.length]!;
      if (v < 1) {
        const r = 2.5 + 7.5 * v, a = 0.5 * (1 - v) * ease(0, 0.1, v);
        const { strokeStyle, lineWidth } = ctx;
        ctx.strokeStyle = `rgba(255,255,255,${a.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(snap(p.x - cam.x, d), snap(p.y - cam.y, d), r, r * 0.42, 0, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
      }
    }
  });
}

/**
 * The ground's own motion, drawn after the ground and before the sprites: the tufts swaying and the ponds shimmering.
 * Nothing when not moving.
 */
export function drawGroundMotion(ctx: CanvasRenderingContext2D, area: Area, cam: Pt, tMs: number, season: SeasonKey | undefined, moving: boolean): void {
  if (!moving) return;
  const look = softLook(season);
  drawTufts(ctx, area, cam, tMs, season, look);
  drawPonds(ctx, area, cam, tMs, look);
}

// ---------- drifting sprites ----------

/** Where smoke rises in an area (the chimney and the cooking pot), and the feet it sorts at: just in front of its thing. */
interface Smoke { x: number; y: number; feet: number; big: boolean }
const smokes = kept((area: Area): Smoke[] => area.things.flatMap((t) => {
  const from = SMOKE_FROM[t.kind as SoftThing];
  if (!from) return [];
  const feet = (t.ty + t.h) * TILE;
  return [{ x: (t.tx + t.w / 2) * TILE + from.x, y: feet + from.y, feet: feet + 1, big: t.kind === 'house' }];
}));

/** Puffs of smoke rising, growing and fading: a slow stream from the chimney, a lighter wisp of steam from the pot. */
function drawSmoke(ctx: CanvasRenderingContext2D, s: Smoke, cam: Pt, tMs: number): void {
  const d = softDensity();
  // close enough that each puff touches the next, so it reads as one stream rather than bubbles
  const [n, period, rise, r0, r1, drift, alpha] = s.big ? [5, 6500, 40, 3.4, 9.5, 13, 0.8] : [4, 4800, 22, 2.3, 5.5, 5, 0.6];
  for (let j = 0; j < n; j++) {
    const u = cycle(tMs + (j * period) / n, period);
    const a = alpha * ease(0, 0.08, u) * (1 - u) ** 1.1;
    if (a < 0.01) continue;
    const r = r0 + (r1 - r0) * u;
    const x = snap(s.x - cam.x + drift * u * u + 1.6 * Math.sin(TAU * u * 1.3 + j * 2.1), d);
    const y = snap(s.y - cam.y + 1.5 - rise * u, d);
    // shaded on its lower right, lit on its upper left, softly
    fillCircle(ctx, x + r * 0.1, y + r * 0.12, r, `rgba(210,220,230,${(a * 0.7).toFixed(3)})`);
    fillCircle(ctx, x - r * 0.12, y - r * 0.14, r * 0.84, `rgba(255,255,255,${(a * 0.9).toFixed(3)})`);
  }
}

/** A butterfly's loop: a slow figure over open grass, never crossing the view in less than about fifteen seconds. */
interface Flight { cx: number; cy: number; ax: number; ay: number; px: number; py: number; p1: number; p2: number; col: string }
const BUTTERFLIES = ['#ffe07a', '#c9a8ff', '#ffffff'] as const;
const flights = kept((area: Area): Flight[] => {
  const r = rng(seedOf(area.key) ^ 0xb077);
  const W = area.px.w, H = area.px.h;
  return ([[0.3, 0.52], [0.7, 0.45], [0.5, 0.78]] as const).map(([fx, fy], i) => ({
    cx: W * fx, cy: H * fy, ax: W * (0.12 + r() * 0.05), ay: H * (0.07 + r() * 0.04),
    px: 34_000 + r() * 12_000, py: 23_000 + r() * 9_000, p1: r() * TAU, p2: r() * TAU, col: BUTTERFLIES[i % BUTTERFLIES.length]!,
  }));
});

function butterfly(f: Flight, cam: Pt, tMs: number, look: SoftLook, d: number): AmbientSprite {
  const ax = TAU * cycle(tMs, f.px) + f.p1, wx = TAU * cycle(tMs, 4300) + f.p2;
  const gx = f.cx + f.ax * Math.sin(ax) + 6 * Math.sin(wx);
  const gy = f.cy + f.ay * Math.sin(TAU * cycle(tMs, f.py) + f.p2);
  const lift = 18 + 4 * wave(tMs, 3700, f.p1) + 2.2 * wave(tMs, 900, f.p2);
  // leaning into its flight, left or right, never flipping at once
  const vx = (f.ax * TAU * Math.cos(ax)) / f.px + (6 * TAU * Math.cos(wx)) / 4300;
  const tilt = 0.4 * Math.max(-1, Math.min(1, vx / 0.012));
  const flap = 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(TAU * cycle(tMs, 360) + f.p1));
  const x = snap(gx - cam.x, d), y = snap(gy - lift - cam.y, d), ground = snap(gy - cam.y, d);
  const dark = shade(f.col, -0.18), light = shade(f.col, 0.5);
  return {
    kind: 'butterfly', feet: gy, draw: (ctx) => {
      fillEllipse(ctx, x + 1, ground, 3.4, 1.1, rgba(look.shadow, 0.13));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      for (const s of [-1, 1]) fillEllipse(ctx, s * 2 * flap, 1.9, 2.1 * flap, 2.3, dark, s * 0.5);
      for (const s of [-1, 1]) fillEllipse(ctx, s * 2.6 * flap, -1.1, 3 * flap, 3.4, f.col, s * 0.45);
      fillEllipse(ctx, -2.7 * flap, -2.2, 1.1 * flap, 1, light);
      fillEllipse(ctx, 0, 0.2, 0.75, 2.6, '#6b4a3a');
      ctx.restore();
    },
  };
}

/** The trees petals and leaves fall from: each crown's middle and its feet. */
const crowns = kept((area: Area): { x: number; feet: number }[] =>
  area.things.filter((t) => t.kind === 'tree' || t.kind === 'fruit-tree').map((t) => ({ x: (t.tx + t.w / 2) * TILE, feet: (t.ty + t.h) * TILE })));

/** How much of its cycle a petal or leaf spends falling; it then lies a moment, fading, and is gone till the next. */
const FALL = 0.7;
const REST = 0.12;

/** One petal or leaf from each tree, falling from its crown in a slow sway, then lying a moment as it fades. */
function faller(i: number, tree: { x: number; feet: number }, cam: Pt, tMs: number, look: SoftLook, d: number): AmbientSprite | undefined {
  const leaves = look.touch === 'leaves';
  const period = 9000 + hash(i, 0) * 4000;
  const local = tMs + hash(i, 1) * period;
  const n = Math.floor(local / period), u = cycle(local, period);
  if (u > FALL + REST) return undefined;
  const h = (k: number): number => hash(i, n * 8 + k + 2);
  // from the crown's lower edge, left or right, so it is soon falling past the leaves rather than over them
  const sx = tree.x + (h(0) < 0.5 ? -1 : 1) * (12 + h(8) * 16), sy = tree.feet - 40 - h(1) * 20;
  const land = tree.feet + 3 + h(2) * 14, drift = 14 + h(3) * 22;
  const v = Math.min(1, u / FALL);
  const gx = sx + drift * v + 5 * Math.sin(TAU * 2 * v + h(4) * TAU);
  const x = snap(gx - cam.x, d), y = snap(sy + (land - sy) * v - cam.y, d), ground = snap(land - cam.y, d);
  const a = ease(0, 0.06, u) * (1 - ease(FALL, FALL + REST, u));
  const spin = h(5) * TAU + v * TAU * (leaves ? 2 : 1.5) * (h(6) < 0.5 ? -1 : 1);
  const flip = Math.max(0.45, Math.abs(Math.cos(v * TAU * 2 + h(7) * TAU)));
  const shadow = rgba(look.shadow, 0.12 * a * (0.4 + 0.6 * v));
  if (!leaves) {
    const pink = look.flowers[1] ?? '#ffb8d2';
    const col = [pink, '#ffeef6', shade(pink, -0.1)][Math.floor(h(9) * 3)]!;
    return {
      kind: 'petal', feet: land, draw: (ctx) => {
        fillEllipse(ctx, x + 0.8, ground + 0.6, 2.2, 0.8, shadow);
        fillEllipse(ctx, x, y, 2.8, 1.7 * flip, rgba(col, 0.95 * a), spin);
      },
    };
  }
  // rust, russet and pale gold: each shows against the orange crowns as well as on the grass
  const col = [look.leaf[0], mix(look.leaf[0], look.leaf[1], 0.5), look.leaf[3]][Math.floor(h(9) * 3)]!;
  const len = 4.2 + h(1) * 1.2, wid = len * 0.48 * flip;
  const ux = Math.cos(spin), uy = Math.sin(spin);
  return {
    kind: 'leaf', feet: land, draw: (ctx) => {
      fillEllipse(ctx, x + 1, ground + 0.8, 3.4, 1.1, shadow);
      ctx.beginPath();
      ctx.moveTo(x - ux * len, y - uy * len);
      ctx.quadraticCurveTo(x - uy * wid * 1.4, y + ux * wid * 1.4, x + ux * len, y + uy * len);
      ctx.quadraticCurveTo(x + uy * wid * 1.4, y - ux * wid * 1.4, x - ux * len, y - uy * len);
      ctx.closePath();
      ctx.fillStyle = rgba(col, a);
      ctx.fill();
      ctx.strokeStyle = rgba(shade(col, -0.32), 0.7 * a);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x - ux * len * 0.8, y - uy * len * 0.8);
      ctx.lineTo(x + ux * len * 0.8, y + uy * len * 0.8);
      ctx.stroke();
    },
  };
}

/** Snowflakes over an area: about one for every 8,000 square px. */
const flakeCount = (area: Area): number => Math.round((area.px.w * area.px.h) / 8000);

/** A flake's three sizes, each one small cached picture: a soft blue-grey edge, so it shows on the snow as well as on the trees. */
const FLAKE_R = [1.4, 1.75, 2.1] as const;
const paintFlake = (r: number) => (g: CanvasRenderingContext2D): void => {
  fillCircle(g, 4, 4, r + 0.55, 'rgba(150,176,198,0.4)');
  fillCircle(g, 3.85, 3.85, r, 'rgba(255,255,255,0.95)');
};

type Box = { x0: number; y0: number; x1: number; y1: number };

/** What a frame's flakes share: the view, and each size's picture (undefined where pictures cannot be made), found once. */
interface FlakeFrame { view: Box; pics: readonly (HTMLCanvasElement | undefined)[] }

/** One snowflake: it drifts down from somewhere above its landing spot, swaying, settles, and melts into the snow. */
function flake(i: number, area: Area, cam: Pt, tMs: number, d: number, frame: (ctx: CanvasRenderingContext2D) => FlakeFrame): AmbientSprite | undefined {
  const W = area.px.w, H = area.px.h;
  const period = 9000 + hash(i, 100) * 6000;
  const local = tMs + hash(i, 101) * period;
  const n = Math.floor(local / period), u = cycle(local, period);
  const h = (k: number): number => hash(i, n * 8 + k + 200);
  const land = 24 + h(0) * (H - 34);
  const drop = Math.min(land + 22, 90 + h(1) * 90);
  const v = Math.min(1, u / 0.86);
  const gx = 10 + h(2) * (W - 20) + 10 * v + 7 * wave(tMs, 2600 + 900 * hash(i, 102), i);
  const a = ease(0, 0.08, u) * (1 - ease(0.86, 1, u));
  if (a < 0.01) return undefined;
  const k = i % FLAKE_R.length;
  const x = snap(gx - cam.x, d), y = snap(land - drop * (1 - v) - cam.y, d);
  return {
    kind: 'snow', feet: land, draw: (ctx) => {
      const { view: b, pics } = frame(ctx);
      if (x < b.x0 - 4 || x > b.x1 + 4 || y < b.y0 - 4 || y > b.y1 + 4) return;
      const was = ctx.globalAlpha;
      ctx.globalAlpha = was * a;
      const pic = pics[k];
      if (pic) ctx.drawImage(pic, x - 4, y - 4, pic.width / d, pic.height / d); // its backing 1:1, as drawPicture blits
      else {
        ctx.translate(x - 4, y - 4);
        paintFlake(FLAKE_R[k]!)(ctx);
        ctx.translate(4 - x, 4 - y);
      }
      ctx.globalAlpha = was;
    },
  };
}

/**
 * The drifting things in an area at tMs, for the world's sprites: smoke where the area has a chimney or a cooking pot,
 * butterflies in spring and summer (and with seasons off), falling petals in spring, falling leaves in autumn and
 * snowflakes in winter. Each sorts by the spot on the ground it is over. None when not moving.
 */
export function ambientSprites(area: Area, cam: Pt, tMs: number, season: SeasonKey | undefined, moving: boolean): AmbientSprite[] {
  if (!moving) return [];
  const look = softLook(season);
  const d = softDensity();
  const out: AmbientSprite[] = smokes(area).map((s) => ({ kind: 'smoke' as const, feet: s.feet, draw: (ctx: CanvasRenderingContext2D) => drawSmoke(ctx, s, cam, tMs) }));
  if (look.touch === 'none' || look.touch === 'blossom') for (const f of flights(area)) out.push(butterfly(f, cam, tMs, look, d));
  if (look.touch === 'blossom' || look.touch === 'leaves') {
    crowns(area).forEach((tree, i) => {
      const s = faller(i, tree, cam, tMs, look, d);
      if (s) out.push(s);
    });
  }
  if (look.touch === 'snow') {
    // found once for the frame's flakes: the view (those outside it are skipped) and the three pictures
    let seen: FlakeFrame | undefined;
    const frame = (ctx: CanvasRenderingContext2D): FlakeFrame =>
      (seen ??= { view: inView(ctx), pics: FLAKE_R.map((r, k) => picture(`snowflake:${k}`, 8, 8, paintFlake(r), d)) });
    for (let i = 0; i < flakeCount(area); i++) {
      const s = flake(i, area, cam, tMs, d, frame);
      if (s) out.push(s);
    }
  }
  return out;
}
