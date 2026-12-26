import { PALETTE } from '../data';
import type { SeasonKey } from '../data/seasons';
import { DECO_FLOOR } from './festivalArt';
import {
  drawSkyBit, drawSoftCloud, drawSoftGround, drawSoftHillTouches, drawSoftHills, drawSoftSky, drawSoftSun, hillHalf, ridgeHalfBlocks, sceneTones,
} from './soft/softScene';

// Art data, not content: retunable, not frozen, never in a save.

// Outdoor scenery shared by the Coop backdrop, the pet page, Hop and Snack Catch, postcards and the spar arena: sky with
// a horizon haze, sun, drifting clouds, far hills, and the meadow ground with grass, tufts and flowers. Since soft art
// phase 3 it is drawn in the soft style (soft/softScene.ts, where the still parts are one picture per scene); the
// layout is the old one, in `p`-pixel blocks (the size of a sprite pixel at scale p), which now only sets the scale.
// The looks below are the old palette looks: the soft colours are worked out from them (softScene's sceneTones).

const SKY = PALETTE[10]!; // mint
const HAZE = PALETTE[15]!; // frost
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

/** The look to draw `colors` in: the yard's own colours (YARD_COLORS, with no season) are the summer yard. */
export function sceneLook(colors: SceneColors | YardLook): SceneColors | YardLook {
  if ('touch' in colors) return colors;
  const y = YARD_COLORS;
  return colors.sky === y.sky && colors.haze === y.haze && colors.hill === y.hill && colors.ground === y.ground ? SEASON_LOOKS.summer : colors;
}

/** Sky with a haze low over the hills, paler toward the horizon, down to `h`. */
export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, _p: number, colors: SceneColors = YARD_COLORS): void {
  drawSoftSky(ctx, w, h, groundY, sceneLook(colors));
}

/** A round sun, about six blocks across, with a warm halo. Its box's top-left is block (bx, by). */
export function drawSun(ctx: CanvasRenderingContext2D, bx: number, by: number, p: number): void {
  drawSoftSun(ctx, bx, by, p);
}

/**
 * Clouds at `clouds` ([x, y] blocks, the old block cloud's top-left, so placements carry over), drifting right a block
 * every 1.5 s (gliding, now) and wrapping. With reducedMotion they stay put.
 */
export function drawClouds(ctx: CanvasRenderingContext2D, w: number, p: number, clouds: readonly (readonly [number, number])[], tMs: number, reducedMotion: boolean): void {
  const cols = Math.ceil(w / p);
  const drift = reducedMotion ? 0 : tMs / 1500;
  for (const [cx, cy] of clouds) drawSoftCloud(ctx, ((cx + drift) % (cols + 12)) - 10, cy - 1, p);
}

/** The canvas y of the near ridge's top at canvas x on a `w`-wide canvas with ground line `groundY` and `p` px blocks (what drawHills paints). */
export function ridgeTop(x: number, w: number, groundY: number, p: number): number {
  const t = Math.min(1, Math.max(0, x / w));
  return groundY - ridgeHalfBlocks(t) * hillHalf(p, groundY);
}

/** Far hills: a pale far ridge and a rolling near ridge of sprout (or colors.hill) behind the ground line, up to about five blocks tall. */
export function drawHills(ctx: CanvasRenderingContext2D, w: number, groundY: number, p: number, colors: SceneColors = YARD_COLORS): void {
  drawSoftHills(ctx, w, groundY, p, sceneLook(colors));
}

/** Half blocks the drifting bits fall or float, and how many of them there are. */
const BITS = 9;
const BIT_SPAN = 14;

/**
 * Seasonal bits drifting through the sky (spring petals, autumn leaves, winter flakes), a few of them, drawn after the
 * clouds. They never reach `groundY - DECO_FLOOR` (the festival decoration's floor) or past the width. They drift right
 * and fall at the old pace (a half block every 0.9 s, 0.7 s or 1.1 s), gliding now, and hold still with reducedMotion.
 * Summer and undefined draw nothing.
 */
export function drawSeasonSky(ctx: CanvasRenderingContext2D, season: SeasonKey | undefined, w: number, groundY: number, p: number, tMs: number, reducedMotion: boolean): void {
  const look = yardLook(season);
  if (look.touch === 'none') return;
  const f = p / 2;
  const cols = Math.ceil(w / f);
  const floor = Math.floor((groundY - DECO_FLOOR) / f); // half-block rows allowed: 0 to floor - 1
  const span = Math.min(floor - 3, 2 * BIT_SPAN);
  if (span < 4) return;
  const tones = sceneTones(look);
  const t = reducedMotion ? 0 : tMs;
  const rate = look.touch === 'snow' ? 1100 : look.touch === 'leaves' ? 700 : 900; // ms per half block of fall
  for (let i = 0; i < BITS; i++) {
    const x0 = Math.floor(((i * 37 + 11) % 97) / 97 * cols);
    const y0 = (i * 5 + 2) % span;
    const fall = t / rate;
    // the old bits stepped a half block aside every other half block of fall: now they swing there and back
    const swing = ((1 - Math.cos(Math.PI * fall)) / 2) * (i % 2 === 0 ? 1 : -1);
    const x = (((x0 + t / 1600 + (look.touch === 'snow' ? 0 : t / 2400) + swing) % cols) + cols) % cols;
    const y = ((y0 + fall) % span) + 1;
    const big = look.touch === 'snow' ? i % 3 === 1 : look.touch === 'blossom' && i % 3 === 0;
    const size = (look.touch === 'snow' ? (big ? 3 : 1.3) : look.touch === 'leaves' ? 2.4 : big ? 2.1 : 1.5) * f;
    const cx = (x + (look.touch === 'leaves' ? 1 : 0.5)) * f, cy = (y + (look.touch === 'leaves' ? 1 : 0.5)) * f;
    if (cx - size / 2 < 0 || cx + size / 2 > w || cy - size / 2 < 0 || cy + size / 2 > floor * f) continue;
    drawSkyBit(ctx, look.touch, look.touch === 'snow' ? '#ffffff' : tones.petals[i % 2]!, look.touch === 'snow' ? (big ? 1 : 0) : i % 3, cx, cy, size);
  }
}

/** Blossom (spring) or snow (winter) along the hills' ridges; nothing for the other seasons or undefined. Drawn right after drawHills. */
export function drawSeasonHills(ctx: CanvasRenderingContext2D, season: SeasonKey | undefined, w: number, groundY: number, p: number): void {
  const look = yardLook(season);
  if (look.touch !== 'blossom' && look.touch !== 'snow') return;
  drawSoftHillTouches(ctx, w, groundY, p, look);
}

/** Grass tufts as [x fraction of the width, rows below the ground line] (the old tuft spots). */
export type Tufts = readonly (readonly [number, number])[];

/**
 * The meadow: the season's grass, mottled, with blades poking up into the hills along its top edge, tufts at `tufts`,
 * and a few small flowers (none in snow). Everything below `groundY` is ground.
 */
export function drawGround(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, p: number, tufts: Tufts, colors: SceneColors | YardLook = YARD_COLORS): void {
  drawSoftGround(ctx, w, h, groundY, p, tufts, sceneLook(colors));
}
