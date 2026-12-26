import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  batWing, blob, body, cheeks, crownAnchors, eggPath, eyes, faceOf, frameOf, groundShadow, head, horn, mark, mouth, oval,
  patch, spikes, toes, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the Baby Dragon (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/dragon.txt and
// art/sprites/adult/dragon.txt): a big, wide head in the main colour with two horns in the accent leaning out from its
// top corners and a little crest of accent spikes between them, big eyes, a wide light muzzle across the lower face
// with two nostrils; a round body with a light belly, stubby legs with round toes, and a bat wing in the extra colour
// out from each shoulder. The Adult is the same dragon grown: a longer body, the muzzle a big light jaw across the
// whole lower face, the eyes wide apart, bigger wings. Wings rise when happy and droop when sleepy or sad. Patterns:
// belly bands, spines (the crest and a row of spots along the brow), wing dots.

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Horns (left; the right mirrors): base and tip, offsets from the head centre; width at the base, bow. */
  horn: readonly [Pt, Pt, number, number];
  /** The crest: half its span along the top of the head, its y offset there, the spikes' height. */
  crest: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  /** The muzzle: y offset, rx, ry; nostrils (y offset, gap); the mouth (y offset, width). */
  muzzle: readonly [number, number, number]; nostrils: Pt; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  body: readonly [number, number, number, number]; belly: readonly [number, number, number];
  /** Thighs (x offset, y, r) and feet (x offset, width, height). */
  thigh: readonly [number, number, number]; foot: readonly [number, number, number];
  /** Wing shoulders (x offset, y) and length. */
  wing: readonly [number, number, number];
  bands: readonly number[];
  brow: readonly Pt[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 40,
    head: [[0, -19], [22, -18.5], [34, -13], [39, -1], [37, 10], [26, 17.5], [0, 19.5], [-26, 17.5], [-37, 10], [-39, -1], [-34, -13], [-22, -18.5]],
    horn: [[-25, -13], [-37, -37], 12, 0.08],
    crest: [10, -18.5, 7],
    eyeY: -3, eyeGap: 40, eyeR: 6,
    muzzle: [12, 25, 7.5], nostrils: [7.5, 17], mouthY: 12.5, mouthW: 8.5,
    blushY: 5, blushGap: 58,
    body: [52, 96, 54, 0.2], belly: [64, 95, 26],
    thigh: [16, 86, 10.5], foot: [17, 15, 6.5],
    wing: [22, 65, 28],
    bands: [76, 85],
    brow: [[-17, -15], [-9, -17], [9, -17], [17, -15]],
    crown: [-18, 40], neck: [22.5, 30],
  },
  adult: {
    hx: 50, hy: 36,
    head: [[0, -17.5], [22, -17], [33, -12], [38, -1], [36.5, 9.5], [27, 16], [0, 18], [-27, 16], [-36.5, 9.5], [-38, -1], [-33, -12], [-22, -17]],
    horn: [[-25, -11], [-39, -34], 11, 0.08],
    crest: [11, -17, 7.5],
    eyeY: -5, eyeGap: 46, eyeR: 5,
    muzzle: [10, 31, 9], nostrils: [5.5, 20], mouthY: 12, mouthW: 9,
    blushY: 3.5, blushGap: 62,
    body: [48, 96, 50, 0.12], belly: [58, 95, 26],
    thigh: [14, 85, 10.5], foot: [15, 15, 6],
    wing: [23, 61, 31],
    bands: [72, 82],
    brow: [[-17, -13.5], [-9, -15.5], [9, -15.5], [17, -13.5]],
    crown: [-16, 42], neck: [21.5, 28],
  },
};

/** Each pose: how far the head drops, the wings' raise (radians above level) and length (of the build's). */
interface Pose { drop: number; raise: number; len: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, raise: 0.68, len: 1 },
  idle1: { drop: 0, raise: 0.68, len: 1 },
  eat: { drop: 1.5, raise: 0.6, len: 1 },
  sleep: { drop: 6, raise: 0, len: 0.76 },
  happy: { drop: -2, raise: 1.12, len: 1.08 },
  sad: { drop: 4, raise: 0.2, len: 0.86 },
};

/** The wing dots: how far out along the wing (of its length), and how far round from its leading edge (radians). */
const DOTS: readonly Pt[] = [[0.66, 0.36], [0.5, 0.9], [0.38, 1.42]];

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const scale = tone(t.main), pale = tone(t.light), gold = tone(t.accent), skin = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 78);

  // the wings, out from the shoulders behind the body
  const [wx, wy, wl] = b.wing;
  const wings: Path[] = [];
  for (const side of [-1, 1] as const) wings.push(batWing(g, skin, skin.rim, [hx + side * wx, wy], wl * pose.len, side, pose.raise));
  if (p.pattern === 3) {
    // dots between the fingers, out along the wing and turned with it
    const l = wl * pose.len;
    for (const side of [-1, 1]) mark(g, t, wings[side < 0 ? 0 : 1]!, union(...DOTS.map(([r, a]) => oval(
      hx + side * (wx + r * l * Math.cos(pose.raise - a)), wy - r * l * Math.sin(pose.raise - a), l * 0.075, l * 0.075))));
  }

  // the body, its belly, the thighs and the feet
  const [bt, bb, bw, fat] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt, bb, bw, fat);
  body(g, bodyShape, scale, { x: 36, y: bt + 10, r: 56 });
  const [tx, ty, tr] = b.thigh, [fx, fw, fh] = b.foot;
  for (const side of [-1, 1]) body(g, oval(50 + side * tx, ty, tr, tr * 0.92), scale, { x: 50 + side * tx - 5, y: ty - 6, r: tr * 2 });
  const belly = eggPath(50, lt, lb, lw, 0.1);
  patch(g, belly, pale, { x: 44, y: lt + 6, r: 34 });
  if (p.pattern === 1) mark(g, t, belly, union(...b.bands.map((y) => blob([[20, y - 2.2], [80, y - 2.2], [80, y + 2.2], [20, y + 2.2]]))));
  for (const side of [-1, 1]) toes(g, scale, 50 + side * fx, 99.3, fw, fh);

  // the horns and the crest, then the head over their bases, its light muzzle
  const [[bx, by], [ex, ey], hw, bend] = b.horn;
  for (const side of [-1, 1]) horn(g, gold, [hx - side * bx, hy + by], [hx - side * ex, hy + ey], hw, side * bend);
  const [cs, cy, ch] = b.crest;
  const crest = spikes(g, gold, [hx - cs, hy + cy + 3], [hx, hy + cy - 2.5], [hx + cs, hy + cy + 3], 3, ch);
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [my, mrx, mry] = b.muzzle;
  head(g, headShape, scale, { x: hx - 16, y: hy - 14, r: 54 }, [hx - 16, hy - 11, 8, 3.4], [
    { shape: oval(hx, hy + my, mrx, mry), c: pale, lit: { x: hx - 10, y: hy + my - 6, r: 34 } },
  ]);
  if (p.pattern === 2) {
    mark(g, t, crest, oval(hx, hy + cy - ch * 0.5, cs * 1.6, ch * 1.2));
    mark(g, t, headShape, union(...b.brow.map(([x, y]) => oval(hx + x, hy + y + 2.5, 2.1, 1.9))));
  }

  // the face: big eyes, nostrils on the muzzle, the mouth under them
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.95, b.eyeR * 0.55);
  const [ny, ng] = b.nostrils;
  g.fillStyle = t.dark;
  for (const side of [-1, 1]) {
    g.beginPath();
    oval(hx + side * ng / 2, hy + ny, 2.1, 1.4, side * 0.4)(g);
    g.fill();
  }
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const DRAGON: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
