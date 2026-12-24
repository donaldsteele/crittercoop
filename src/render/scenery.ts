import { PALETTE } from '../data';
import type { SeasonKey } from '../data/seasons';
import { DECO_FLOOR } from './festivalArt';

// Art data, not content: retunable, not frozen, never in a save.

// Outdoor scenery shared by the Coop backdrop and the spar arena: sky with a horizon haze, sun, drifting clouds, far
// hills, and the meadow ground with grass, tufts and flowers. Shapes are laid out in `p`-pixel blocks (the size of a
// sprite pixel at scale p, as before v0.5.0); detail is drawn in half blocks, matching the 2× sprite art (ART_SCALE).

const SKY = PALETTE[10]!; // mint
const HAZE = PALETTE[15]!; // frost
const CLOUD = PALETTE[2]!; // cream
const CLOUD_SHADE = PALETTE[15]!; // frost
const SUN = PALETTE[7]!; // gold
const SUN_LIGHT = PALETTE[8]!; // butter
const HILLS = PALETTE[12]!; // sprout
const GROUND = PALETTE[11]!; // leaf
const PETAL = PALETTE[6]!; // pink
const PETAL_ALT = PALETTE[2]!; // cream
const HEART = PALETTE[8]!; // butter

/** Colours for the sky, hills and ground; the Coop yard is the default. Postcards paint trip spots in their own. */
export interface SceneColors { sky: string; haze: string; hill: string; ground: string }

export const YARD_COLORS: SceneColors = { sky: SKY, haze: HAZE, hill: HILLS, ground: GROUND };

/**
 * The coop yard's look in a season (v0.17.0): the scene colours plus the grass tuft colour, two flower petal colours,
 * the flower heart, and a `touch` that says what drifts through the sky and sits on the hills.
 */
export interface YardLook extends SceneColors { tuft: string; petals: readonly [string, string]; heart: string; touch: 'none' | 'blossom' | 'leaves' | 'snow' }

/** Summer is today's yard. Every colour is a PALETTE colour. */
export const SEASON_LOOKS: Readonly<Record<SeasonKey, YardLook>> = {
  spring: { ...YARD_COLORS, tuft: HILLS, petals: [PETAL, PETAL_ALT], heart: HEART, touch: 'blossom' },
  summer: { ...YARD_COLORS, tuft: HILLS, petals: [PETAL, PETAL_ALT], heart: HEART, touch: 'none' },
  autumn: { sky: SKY, haze: PALETTE[8]!, hill: PALETTE[7]!, ground: GROUND, tuft: PALETTE[4]!, petals: [PALETTE[4]!, PALETTE[7]!], heart: PALETTE[2]!, touch: 'leaves' },
  // Snow has no flowers: its petal and heart colours are never painted.
  winter: { sky: PALETTE[15]!, haze: PALETTE[2]!, hill: PALETTE[13]!, ground: PALETTE[2]!, tuft: PALETTE[14]!, petals: [PALETTE[9]!, PALETTE[9]!], heart: PALETTE[7]!, touch: 'snow' },
};

/** The look for `season`; undefined (seasons off, or a screen that has none) is summer. */
export function yardLook(season?: SeasonKey): YardLook {
  return SEASON_LOOKS[season ?? 'summer'];
}

/** A painter in half-block units: fills `fw`×`fh` half blocks at half block (fx, fy). */
type Fine = (fx: number, fy: number, fw: number, fh: number) => void;

function finePainter(ctx: CanvasRenderingContext2D, p: number): Fine {
  const f = p / 2;
  return (fx, fy, fw, fh) => ctx.fillRect(fx * f, fy * f, fw * f, fh * f);
}

/** Fills every half-block cell of a w×h half-block box at (fx, fy) for which `inside(cx, cy)` holds (cell centres). */
function fillShape(fine: Fine, fx: number, fy: number, w: number, h: number, inside: (cx: number, cy: number) => boolean): void {
  for (let y = 0; y < h; y++) {
    let run = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && inside(x + 0.5, y + 0.5);
      if (on && run < 0) run = x;
      if (!on && run >= 0) { fine(fx + run, fy + y, x - run, 1); run = -1; }
    }
  }
}

/** Sky with a frost haze low over the hills, fading out upwards in a dither over three half-block rows. */
export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, colors: SceneColors = YARD_COLORS): void {
  const fine = finePainter(ctx, p);
  const cols = Math.ceil((2 * w) / p);
  ctx.fillStyle = colors.sky;
  ctx.fillRect(0, 0, w, h);
  const hazeTop = Math.round((2 * groundY) / p) - 8; // four blocks of haze, mostly behind the hills
  ctx.fillStyle = colors.haze;
  fine(0, hazeTop, cols, 8);
  for (let x = 0; x < cols; x++) {
    if (x % 2 === (Math.floor(x / 2) % 2)) fine(x, hazeTop - 1, 1, 1);
    if (x % 3 === 0) fine(x, hazeTop - 2, 1, 1);
    if (x % 6 === 2) fine(x, hazeTop - 3, 1, 1);
  }
}

/** A round sun, about six blocks across, with a butter glint at its upper left. Its box's top-left is block (bx, by). */
export function drawSun(ctx: CanvasRenderingContext2D, bx: number, by: number, p: number): void {
  const fine = finePainter(ctx, p);
  const r = 6; // half blocks
  ctx.fillStyle = SUN;
  fillShape(fine, 2 * bx, 2 * by, 2 * r, 2 * r, (x, y) => (x - r) ** 2 + (y - r) ** 2 <= r * r);
  ctx.fillStyle = SUN_LIGHT;
  fillShape(fine, 2 * bx, 2 * by, 2 * r, 2 * r, (x, y) => (x - r + 2.5) ** 2 + (y - r + 2.5) ** 2 <= 2.1);
}

/** Cloud bumps as [centre x, centre y, radius] in half blocks, inside an 18×6 half-block box. */
const BUMPS: readonly (readonly [number, number, number])[] = [[4, 4, 2.6], [8.5, 3, 3.2], [13, 3.8, 2.4]];

/** One puffy cloud, about nine blocks wide and three tall, with a shaded underside. Its box's top-left is block (bx, by). */
function drawCloud(fine: Fine, ctx: CanvasRenderingContext2D, bx: number, by: number): void {
  const inside = (x: number, y: number): boolean => (y >= 3.5 && y <= 6 && x >= 2 && x <= 16) || BUMPS.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  ctx.fillStyle = CLOUD;
  fillShape(fine, 2 * bx, 2 * by, 18, 6, inside);
  ctx.fillStyle = CLOUD_SHADE;
  fillShape(fine, 2 * bx, 2 * by, 18, 6, (x, y) => y > 5 && inside(x, y));
}

/**
 * Clouds at `clouds` ([x, y] blocks, the old block cloud's top-left, so placements carry over), drifting right one
 * block every 1.5 s and wrapping. With reducedMotion they stay put.
 */
export function drawClouds(ctx: CanvasRenderingContext2D, w: number, p: number, clouds: readonly (readonly [number, number])[], tMs: number, reducedMotion: boolean): void {
  const fine = finePainter(ctx, p);
  const cols = Math.ceil(w / p);
  const drift = reducedMotion ? 0 : Math.floor(tMs / 1500);
  for (const [cx, cy] of clouds) drawCloud(fine, ctx, ((cx + drift) % (cols + 12)) - 10, cy - 1);
}

/** The ridge's height in half blocks at half-block column `x` of `cols`. */
const ridge = (x: number, cols: number): number => {
  const t = x / cols;
  return Math.round(5.5 + 3 * Math.sin(t * Math.PI * 2.2 + 0.6) + 1.4 * Math.sin(t * Math.PI * 5.3 + 1.7));
};

/** The canvas y of the ridge's top at canvas x on a `w`-wide canvas with ground line `groundY` and `p` px blocks (what drawHills paints). */
export function ridgeTop(x: number, w: number, groundY: number, p: number): number {
  const cols = Math.ceil((2 * w) / p);
  const gy = Math.round((2 * groundY) / p);
  const col = Math.min(cols - 1, Math.max(0, Math.floor((2 * x) / p)));
  return ((gy - ridge(col, cols)) * p) / 2;
}

/** Far hills: a rolling ridge of sprout (or colors.hill) behind the ground line, up to about five blocks tall. */
export function drawHills(ctx: CanvasRenderingContext2D, w: number, groundY: number, p: number, colors: SceneColors = YARD_COLORS): void {
  const fine = finePainter(ctx, p);
  const cols = Math.ceil((2 * w) / p);
  const gy = Math.round((2 * groundY) / p);
  ctx.fillStyle = colors.hill;
  for (let x = 0; x < cols; x++) {
    const hgt = ridge(x, cols);
    fine(x, gy - hgt, 1, hgt);
  }
}

/** Half blocks the drifting bits fall or float, and how many of them there are. */
const BITS = 9;
const BIT_SPAN = 14;

/**
 * Seasonal bits drifting through the sky (spring petals, autumn leaves, winter flakes), a few of them, drawn in half
 * blocks after the clouds. They never reach `groundY - DECO_FLOOR` (the festival decoration's floor) or past the
 * width. They drift right and fall like the clouds drift, and hold still with reducedMotion. Summer and undefined draw nothing.
 */
export function drawSeasonSky(ctx: CanvasRenderingContext2D, season: SeasonKey | undefined, w: number, groundY: number, p: number, tMs: number, reducedMotion: boolean): void {
  const look = yardLook(season);
  if (look.touch === 'none') return;
  const f = p / 2;
  const cols = Math.ceil(w / f);
  const floor = Math.floor((groundY - DECO_FLOOR) / f); // half-block rows allowed: 0 to floor - 1
  const span = Math.min(floor - 3, 2 * BIT_SPAN);
  if (span < 4) return;
  const fine: Fine = (fx, fy, fw, fh) => {
    if (fx < 0 || fy < 0 || fx + fw > cols || fy + fh > floor || (fx + fw) * f > w) return;
    ctx.fillRect(fx * f, fy * f, fw * f, fh * f);
  };
  const t = reducedMotion ? 0 : tMs;
  const rate = look.touch === 'snow' ? 1100 : look.touch === 'leaves' ? 700 : 900; // ms per half block of fall
  for (let i = 0; i < BITS; i++) {
    const x0 = Math.floor(((i * 37 + 11) % 97) / 97 * cols);
    const y0 = (i * 5 + 2) % span;
    const x = (x0 + Math.floor(t / 1600) + (look.touch === 'snow' ? 0 : Math.floor(t / 2400)) + (Math.floor(t / rate) % 2) * (i % 2 === 0 ? 1 : -1) + cols) % cols;
    const y = (y0 + Math.floor(t / rate)) % span + 1;
    if (look.touch === 'blossom') {
      ctx.fillStyle = look.petals[i % 2]!;
      fine(x, y, 1, 1);
      if (i % 3 === 0) fine(x + 1, y, 1, 1);
    } else if (look.touch === 'leaves') {
      ctx.fillStyle = look.petals[i % 2]!;
      fine(x, y, 2, 1);
      fine(x + 1, y + 1, 1, 1);
    } else {
      ctx.fillStyle = look.ground;
      fine(x, y, 1, 1);
      if (i % 3 === 1) { fine(x - 1, y, 1, 1); fine(x + 1, y, 1, 1); fine(x, y - 1, 1, 1); fine(x, y + 1, 1, 1); }
    }
  }
}

/** Blossom dots (spring) or snow caps (winter) along the hill ridge; nothing for the other seasons or undefined. Drawn right after drawHills. */
export function drawSeasonHills(ctx: CanvasRenderingContext2D, season: SeasonKey | undefined, w: number, groundY: number, p: number): void {
  const look = yardLook(season);
  if (look.touch !== 'blossom' && look.touch !== 'snow') return;
  const fine = finePainter(ctx, p);
  const cols = Math.ceil((2 * w) / p);
  const gy = Math.round((2 * groundY) / p);
  for (let x = 0; x < cols; x++) {
    const top = gy - ridge(x, cols);
    if (look.touch === 'snow') {
      ctx.fillStyle = look.ground; // cream caps
      fine(x, top, 1, 1);
      if (x % 3 === 0) fine(x, top + 1, 1, 1);
    } else if ((x * 5 + 2) % 7 < 3) {
      ctx.fillStyle = look.petals[(x + (x >> 2)) % 2]!;
      fine(x, top + ((x * 3) % 4), 1, 1);
    }
  }
}

/** Grass tufts as [x fraction of the width, rows below the ground line] (the old tuft spots). */
export type Tufts = readonly (readonly [number, number])[];

/**
 * The meadow: leaf ground whose grass blades poke up into the hills in half blocks, sprout tufts of five blades at
 * `tufts`, and a few small flowers. Everything below `groundY` is ground.
 */
export function drawGround(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, tufts: Tufts, colors: SceneColors | YardLook = YARD_COLORS): void {
  const look: Partial<YardLook> = colors;
  const fine = finePainter(ctx, p);
  const cols = Math.ceil(w / p);
  const fcols = 2 * cols;
  const gy = Math.round(groundY / p);
  ctx.fillStyle = colors.ground;
  ctx.fillRect(0, groundY, w, h - groundY);
  // Blades along the edge, in the ground's colour against the hills: one half block up at irregular spacing, a
  // taller one now and then.
  for (let x = 0; x < fcols; x++) {
    const k = (x * 7 + 3) % 11;
    if (k < 4) fine(x, 2 * gy - 1, 1, 1);
    if (k === 0) fine(x, 2 * gy - 2, 1, 1);
  }
  // Tufts: five blades rising to the middle, in half blocks; sprout on the ground, leaf where they stand on the
  // horizon against the hills.
  for (const [fx, dy] of tufts) {
    ctx.fillStyle = dy < 0 ? colors.ground : look.tuft ?? colors.hill; // the yard's grass is the hills' sprout
    const x = 2 * Math.round(fx * (cols - 3));
    const y = 2 * (gy + dy);
    fine(x, y, 1, 2);
    fine(x + 1, y - 1, 1, 3);
    fine(x + 2, y - 2, 1, 4);
    fine(x + 3, y, 1, 2);
    fine(x + 4, y - 1, 1, 3);
  }
  if (look.touch === 'snow') return; // snow has no flowers
  // Flowers: a plus of four petals round a butter heart, between the tufts.
  const [petal, petalAlt] = look.petals ?? [PETAL, PETAL_ALT];
  const rows = Math.max(1, Math.floor((h - groundY) / p) - 2);
  for (let i = 0; i < tufts.length - 1; i++) {
    const [a, da] = tufts[i]!;
    const [b] = tufts[i + 1]!;
    const x = 2 * Math.round(((a + b) / 2) * (cols - 3)) + 1;
    const y = 2 * (gy + 1 + ((Math.abs(da) + i * 2) % rows));
    ctx.fillStyle = i % 2 === 0 ? petal : petalAlt;
    fine(x, y - 1, 1, 1);
    fine(x - 1, y, 1, 1);
    fine(x + 1, y, 1, 1);
    fine(x, y + 1, 1, 1);
    ctx.fillStyle = look.heart ?? HEART;
    fine(x, y, 1, 1);
  }
}
