import { PALETTE } from '../data';
import { paintCord, paintLantern, paintPennant } from './soft/softScene';

// Art data, not content: retunable, not frozen, never in a save.
//
// The coop yard's festival decoration: a sagging cord across the top of the sky, hung with cloth bunting (or paper
// lanterns, for Starry Night) in the festival's three colours, in the soft style since soft art phase 3 (soft/softScene.ts
// paints the cord, pennants and lanterns). Laid out in `p`-pixel blocks with half-block detail, like scenery.ts. Drawn
// over the sky, after the clouds and the season's drifting bits (Scene's drawBackdrop); it is not tappable.

export type FestivalDeco = 'bunting' | 'lanterns';

/** A festival's yard look: the decoration and its three colours (PALETTE indices), used in turn. */
export interface FestivalLook { deco: FestivalDeco; colors: readonly [number, number, number] }

/** Yard looks keyed by festival key (src/data/festivals.ts). An unknown key draws nothing. */
export const FESTIVAL_LOOKS: Readonly<Record<string, FestivalLook>> = {
  'kitchen-fair': { deco: 'bunting', colors: [5, 2, 7] }, // rose, cream, gold
  'trail-parade': { deco: 'bunting', colors: [3, 14, 11] }, // sand, dusk, leaf
  'spar-cup': { deco: 'bunting', colors: [5, 7, 13] }, // rose, gold, lavender
  'games-gala': { deco: 'bunting', colors: [9, 7, 5] }, // teal, gold, rose
  'snuggle-festival': { deco: 'bunting', colors: [6, 13, 2] }, // pink, lavender, cream
  'friendship-feast': { deco: 'bunting', colors: [5, 6, 2] }, // rose, pink, cream
  'meadow-picnic': { deco: 'bunting', colors: [11, 8, 5] }, // leaf, butter, rose
  'starry-night': { deco: 'lanterns', colors: [7, 8, 14] }, // gold body, butter glow, dusk caps
};

/** The decoration never paints at or below `groundY - DECO_FLOOR` canvas px, so it stays clear of the hills and pets. */
export const DECO_FLOOR = 24;

/** Half-block offsets of the line's two swags: it hangs from TOP at each end and the middle, sagging SAG lower. */
const TOP = 3;
const SAG = 8;
/** Half blocks between hanging things, and from the left edge to the first. */
const STEP = 14;
/** The sun (scenery.ts, drawn by Scene's drawBackdrop) is 6 blocks across, ending 3 blocks from the right edge; the line stops this many half blocks short of its left edge. */
const SUN_GAP = 2;
const FIRST = 7;
/** A flag's width and depth, and a lantern's width and depth, in half blocks (the old shapes' boxes). */
const FLAG_W = 9, FLAG_H = 7, LANTERN_W = 7, LANTERN_H = 10;

/**
 * Draws festival `key`'s decoration across a `w`-wide canvas: a soft cord in two swags from the left edge to just
 * short of the sun, hung with cloth pennants in the look's three colours in turn (or, for lanterns, paper lanterns: the
 * first colour the paper, the second its glow, the third the caps). Does nothing for undefined or an unknown key. Each
 * pennant's point (or lantern) swings by at most one half block with `tMs`, its top staying on the cord, and holds
 * still with reducedMotion. Painted straight on: nothing reaches `groundY - DECO_FLOOR` or past the width.
 */
export function drawFestivalDeco(
  ctx: CanvasRenderingContext2D, key: string | undefined, w: number, groundY: number, p: number, tMs: number, reducedMotion: boolean,
): void {
  const look = key !== undefined && Object.hasOwn(FESTIVAL_LOOKS, key) ? FESTIVAL_LOOKS[key] : undefined;
  if (!look) return;
  const f = p / 2;
  const floor = groundY - DECO_FLOOR;
  // The line runs from the left edge to just short of the sun (top right), as two swags of equal length.
  const cols = Math.min(Math.floor((2 * w) / p), 2 * (Math.ceil(w / p) - 9) - SUN_GAP);
  if (cols < 2) return;
  const span = cols / 2;
  /** The cord's middle, in px, at x px: where the old line's row of half blocks was. */
  const cordY = (x: number): number => (TOP + SAG * Math.sin((Math.PI * ((x / f) % span)) / span) + 0.5) * f;
  const lanterns = look.deco === 'lanterns';
  const deep = (lanterns ? LANTERN_H : FLAG_H + 0.5) * f;
  if ((TOP + SAG + 1) * f + deep > floor) return; // too small a canvas to hang it on
  const colors = look.colors.map((i) => PALETTE[i]!);
  paintCord(ctx, cols * f, cordY, f);
  const half = Math.floor((lanterns ? LANTERN_W : FLAG_W) / 2);
  for (let i = 0, cx = FIRST; cx + half + 2 < cols; i++, cx += STEP) {
    const sway = reducedMotion ? 0 : Math.sin(tMs / 900 + i * 1.3) * f;
    const x = (cx + 0.5) * f;
    if (lanterns) {
      paintLantern(ctx, x, cordY(x), sway, f, colors[0]!, colors[1]!, colors[2]!);
      continue;
    }
    const hw = (FLAG_W / 2) * f;
    paintPennant(ctx, [x - hw, cordY(x - hw)], [x + hw, cordY(x + hw)], [x + sway, cordY(x) + (FLAG_H - 0.5) * f], colors[i % 3]!, f);
  }
}
