import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  beak, blob, body, cheeks, clipToBody, ear, eggPath, eyes, faceMask, faceOf, frameOf, groundShadow, head, mark, oval,
  patch, toes, tone, union, wing, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the owl (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/owl.txt and
// art/sprites/adult/owl.txt): a round owl facing us, a big head with ear tufts at its top corners, a light face disc of
// two rings round big eyes, a small beak in the accent between them, a light belly with feather scallops in the main
// colour, wings folded at its sides and little accent toes. The Baby is nearly one round ball; the Adult stands taller,
// its head smaller than its wingspan, its wings long and dotted with the accent. Patterns: speckles (dots over the
// head, wings and belly), bars (bands across the belly), mask (a ring round each eye).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Tuft base and tip offsets from the head centre (left; the right mirrors), base width. */
  tuftBase: Pt; tuftTip: Pt; tuftW: number;
  /** The face disc: y offset, gap between the rings, their radii, the chin's reach. */
  disc: readonly [number, number, number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  beak: readonly [number, number, number];
  blushY: number; blushGap: number;
  /** The body (an egg) top, bottom, width; the belly the same. */
  body: readonly [number, number, number]; belly: readonly [number, number, number];
  /** Wing shoulders (x offset from the centre, y), length and width. */
  wing: readonly [number, number, number, number];
  toeX: number; toe: Pt;
  /** Feather scallops on the belly: x, y, width. */
  scallops: readonly (readonly [number, number, number])[];
  /** Accent dots on the wings (Adult only), along the wing: down and out (of the wing's length and width). */
  wingDots: readonly Pt[];
  bars: readonly number[];
  speckles: readonly (readonly [number, number, number])[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 38,
    head: [[0, -25], [24, -24], [36, -15], [39, 2], [33, 17], [17, 24], [0, 25.5], [-17, 24], [-33, 17], [-39, 2], [-36, -15], [-24, -24]],
    tuftBase: [-26, -17], tuftTip: [-39, -34], tuftW: 13,
    disc: [2, 29, 15.5, 15, 14], eyeY: 2, eyeGap: 29, eyeR: 6.6,
    beak: [9, 8.4, 9], blushY: 12, blushGap: 50,
    body: [44, 97.5, 72], belly: [58, 96.5, 46],
    wing: [31, 48, 44, 19], toeX: 12, toe: [13, 5.5],
    scallops: [[42, 70, 8], [58, 70, 8], [50, 79, 8], [40, 87, 7], [60, 87, 7]],
    wingDots: [],
    bars: [72, 84],
    speckles: [[34, 22, 2.6], [66, 22, 2.6], [50, 19.5, 2.2], [17, 66, 2.4], [83, 72, 2.4], [42, 80, 2.2], [60, 89, 2.2], [24, 84, 2.2]],
    crown: [-22.5, 48], neck: [28, 30],
  },
  adult: {
    hx: 50, hy: 32,
    head: [[0, -20], [19, -19], [28.5, -11], [31, 3], [26, 14], [13, 19.5], [0, 20.5], [-13, 19.5], [-26, 14], [-31, 3], [-28.5, -11], [-19, -19]],
    tuftBase: [-21, -13], tuftTip: [-31.5, -28], tuftW: 10.5,
    disc: [1.5, 24, 12.8, 12.2, 11], eyeY: 1.5, eyeGap: 24, eyeR: 5.3,
    beak: [7.5, 7, 7.6], blushY: 9.5, blushGap: 40,
    body: [38, 97.5, 64], belly: [50, 96.5, 42],
    wing: [28, 45, 50, 18], toeX: 10, toe: [11, 4.6],
    scallops: [[42, 62, 7], [58, 62, 7], [50, 70, 7], [41, 79, 6.5], [59, 79, 6.5], [50, 87, 6.5]],
    wingDots: [[0.28, 0.2], [0.45, 0.42], [0.62, 0.22], [0.78, 0.4], [0.36, 0.05]],
    bars: [66, 76, 86],
    speckles: [[37, 17, 2.1], [63, 17, 2.1], [50, 16, 1.8], [16, 58, 2], [84, 64, 2], [42, 72, 1.9], [60, 82, 1.9], [20, 80, 1.9]],
    crown: [-18, 36], neck: [23, 28],
  },
};

/** Each pose: how far the head drops, how the tufts turn out (radians) and shorten, the wings' drop, and whether they spread. */
interface Pose { drop: number; tuftTurn: number; tuftLen: number; wingDrop: number; spread: boolean }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, tuftTurn: 0, tuftLen: 1, wingDrop: 0, spread: false },
  idle1: { drop: 0, tuftTurn: 0, tuftLen: 1, wingDrop: 0, spread: false },
  eat: { drop: 1.5, tuftTurn: 0, tuftLen: 1, wingDrop: 0, spread: false },
  sleep: { drop: 5, tuftTurn: 0.5, tuftLen: 0.82, wingDrop: 1, spread: false },
  happy: { drop: -2, tuftTurn: -0.06, tuftLen: 1.04, wingDrop: 0, spread: true },
  sad: { drop: 3, tuftTurn: 0.85, tuftLen: 0.86, wingDrop: 2.5, spread: false },
};

/** A feather scallop: a little "u" of a feather's tip, `w` wide, hanging from (x, y). */
const scallop = (x: number, y: number, w: number): Path => (g) => {
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(x, y + w * 0.78, x + w / 2, y);
  g.quadraticCurveTo(x, y + w * 0.4, x - w / 2, y);
  g.closePath();
};

/** Fills `shape` in one colour, kept to `inside`. */
function fillIn(g: CanvasRenderingContext2D, inside: Path, shape: Path, colour: string): void {
  clipToBody(g, inside, () => {
    g.beginPath();
    shape(g);
    g.fillStyle = colour;
    g.fill();
  });
}

/** A ring round an eye, from radius r0 to r1. */
const ring = (x: number, y: number, r0: number, r1: number): Path => (g) => {
  g.moveTo(x + r1, y);
  g.ellipse(x, y, r1, r1 * 1.06, 0, 0, Math.PI * 2);
  g.moveTo(x + r0, y);
  g.ellipse(x, y, r0, r0 * 1.06, 0, Math.PI * 2, 0, true);
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light), bill = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 78);

  // the body, its light belly with feather scallops, the wings at its sides and the toes
  const [bt, bb, bw] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt, bb, bw, 0.16);
  body(g, bodyShape, fur, { x: 34, y: bt + 12, r: 62 });
  const belly = eggPath(50, lt, lb, lw, 0.1);
  patch(g, belly, pale, { x: 42, y: lt + 8, r: 40 });
  fillIn(g, belly, union(...b.scallops.map(([x, y, w]) => scallop(x, y, w))), fur.shade);
  if (p.pattern === 2) for (const y of b.bars) mark(g, t, belly, blob([[20, y - 2], [80, y - 2], [80, y + 2], [20, y + 2]]));

  const [wx, wy, wl, ww] = b.wing;
  const wings: Path[] = [];
  for (const side of [-1, 1] as const) {
    const at: Pt = [hx + side * wx, wy + pose.wingDrop];
    const shape = pose.spread ? wing(g, fur, [hx + side * (wx - 4), wy + 4], wl * 0.5, ww, side, 'spread') : wing(g, fur, at, wl, ww, side, 'folded');
    wings.push(shape);
    if (!pose.spread && b.wingDots.length) fillIn(g, shape, union(...b.wingDots.map(([down, out]) => oval(at[0] + side * ww * (out - 0.1), at[1] + wl * down, 1.6, 1.9))), t.accent);
  }
  for (const side of [-1, 1]) toes(g, bill, hx + side * b.toeX, 99.3, b.toe[0], b.toe[1]);

  // the tufts, then the head over their bases, its face disc
  for (const side of [-1, 1]) {
    const [bx, by] = b.tuftBase, [ex, ey] = b.tuftTip;
    const a = -pose.tuftTurn, dx = (ex - bx) * pose.tuftLen, dy = (ey - by) * pose.tuftLen;
    const tip: Pt = [hx - side * (bx + dx * Math.cos(a) - dy * Math.sin(a)), hy + by + dx * Math.sin(a) + dy * Math.cos(a)];
    ear(g, fur, t.light, [hx - side * bx, hy + by], tip, b.tuftW);
  }
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [dy, gap, rx, ry, chin] = b.disc;
  const disc = faceMask(hx, hy + dy, gap, rx, ry, chin);
  head(g, headShape, fur, { x: hx - 16, y: hy - 16, r: 52 }, [hx - 15, hy - 15, 8, 3.6], [{ shape: disc, c: pale, lit: { x: hx - 12, y: hy - 6, r: 34 } }]);
  if (p.pattern === 3) for (const side of [-1, 1]) mark(g, t, disc, ring(hx + side * b.eyeGap / 2, hy + b.eyeY, b.eyeR * 1.55, b.eyeR * 2.05));
  if (p.pattern === 1) {
    const plumage = union(headShape, bodyShape, ...wings);
    for (const [x, y, r] of b.speckles) mark(g, t, plumage, oval(x, y + (y < hy + 20 ? pose.drop : 0), r, r * 0.9));
  }

  // the face
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.85, b.eyeR * 0.5);
  const [by, bw2, bh] = b.beak;
  beak(g, bill, t, hx, hy + by, bw2, bh, face.mouth === 'open' || face.mouth === 'grin');
}

export const OWL: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const hy = b.hy + POSES[frameOf(frame)].drop;
    const [dy, w] = spot === 'head' ? b.crown : b.neck;
    return { x: b.hx, y: hy + dy, w };
  },
};
