import { PALETTE } from '../data';

// Art data, not content: retunable, not frozen, never in a save.
//
// The coop yard's festival decoration: a sagging plum line across the top of the sky, hung with bunting flags (or
// lanterns, for Starry Night) in the festival's three colours. Laid out in `p`-pixel blocks with half-block detail,
// like scenery.ts. Drawn after the clouds and before the hills (Scene's drawBackdrop); it is not tappable.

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

const LINE = PALETTE[0]!; // plum

/** Half-block offsets of the line's two swags: it hangs from TOP at each end and the middle, sagging SAG lower. */
const TOP = 3;
const SAG = 8;
/** Half blocks between hanging things, and from the left edge to the first. */
const STEP = 14;
/** The sun (scenery.ts, drawn by Scene's drawBackdrop) is 6 blocks across, ending 3 blocks from the right edge; the line stops this many half blocks short of its left edge. */
const SUN_GAP = 2;
const FIRST = 7;

// Shapes in half blocks, hung by their top row from the line, centred on their column. `o` is plum, `x` the
// thing's own colour, and (lanterns) `g` the glow and `c` the caps.
const FLAG = ['ooooooooo', 'oxxxxxxxo', 'oxxxxxxxo', '.oxxxxxo.', '..oxxxo..', '...oxo...', '....o....'];
const LANTERN = ['...o...', '...o...', '.occco.', 'oxxgxxo', 'oxgggxo', 'oxxgxxo', 'oxxxxxo', '.occco.', '...o...', '..ooo..'];

/**
 * Draws festival `key`'s decoration across a `w`-wide canvas. Does nothing for undefined or an unknown key. Each flag
 * or lantern sways by at most one half block with `tMs`, and holds still with reducedMotion.
 */
export function drawFestivalDeco(
  ctx: CanvasRenderingContext2D, key: string | undefined, w: number, groundY: number, p: number, tMs: number, reducedMotion: boolean,
): void {
  const look = key === undefined ? undefined : FESTIVAL_LOOKS[key];
  if (!look) return;
  const f = p / 2;
  const floor = groundY - DECO_FLOOR;
  /** Fills half blocks, clipped to the canvas width; anything reaching the floor is left out. */
  const fine = (fx: number, fy: number, fw: number, fh: number): void => {
    const x0 = Math.max(0, fx * f);
    const x1 = Math.min(w, (fx + fw) * f);
    if (x1 <= x0 || fy < 0 || (fy + fh) * f > floor) return;
    ctx.fillRect(x0, fy * f, x1 - x0, fh * f);
  };
  // The line runs from the left edge to just short of the sun (top right), as two swags of equal length.
  const cols = Math.min(Math.floor((2 * w) / p), 2 * (Math.ceil(w / p) - 9) - SUN_GAP);
  const span = cols / 2;
  const lineY = (fx: number): number => TOP + Math.round(SAG * Math.sin((Math.PI * (fx % span)) / span));

  // The line, in runs of equal height.
  ctx.fillStyle = LINE;
  for (let x = 0; x < cols;) {
    const y = lineY(x);
    let end = x + 1;
    while (end < cols && lineY(end) === y) end++;
    fine(x, y, end - x, 1);
    x = end;
  }

  const shape = look.deco === 'lanterns' ? LANTERN : FLAG;
  const half = Math.floor(shape[0]!.length / 2);
  const colors = look.colors.map((i) => PALETTE[i]!);
  for (let i = 0, cx = FIRST; cx + half + 2 < cols; i++, cx += STEP) {
    const sway = reducedMotion ? 0 : Math.round(Math.sin(tMs / 900 + i * 1.3)) | 0;
    const own = look.deco === 'lanterns' ? colors[0]! : colors[i % 3]!;
    const fill: Record<string, string> = { o: LINE, x: own, g: colors[1]!, c: colors[2]! };
    const left = cx - half + sway;
    const top = lineY(cx);
    shape.forEach((row, ry) => {
      for (let rx = 0; rx < row.length;) {
        const ch = row[rx]!;
        let end = rx + 1;
        while (end < row.length && row[end] === ch) end++;
        if (ch !== '.') {
          ctx.fillStyle = fill[ch]!;
          fine(left + rx, top + ry, end - rx, 1);
        }
        rx = end;
      }
    });
  }
}
