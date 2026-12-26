import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  antler, antlerEnds, beak, blob, body, cheeks, clipToBody, crownAnchors, eggPath, eyes, faceMask, faceOf, frameOf,
  groundShadow, head, longEar, mark, oval, patch, toes, tone, union, wing, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the hootalope (soft art, phase 2), an owl and jackalope hybrid redrawn by hand from the old sheets
// (art/sprites/hootalope.txt and art/sprites/adult/hootalope.txt): the owl's round body facing us, a light face of two
// rings round big eyes run down into a light belly, a small beak and little toes in the accent, wings folded at its
// sides; and from the jackalope, long ears (lined in the light colour) splayed out from its top corners with a pair of
// small branching antlers in the extra colour between them. The Baby is nearly one wide ball; the Adult stands taller,
// an egg, its belly scalloped with feather tips and its wings dotted with the accent. The ears droop when sleepy or sad
// and stand up when happy. Patterns: antler tips, speckles (dots over the head, wings and belly), mask (a ring round
// each eye).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** The ears (left; the right mirrors): base and tip (offsets from the head centre), width. */
  ear: readonly [Pt, Pt, number];
  /** The antlers (left; the right mirrors): base, tip (offsets), width, bow, tines. */
  antler: readonly [Pt, Pt, number, number, readonly (readonly [number, number, number])[]];
  /** The face disc: y offset, gap between the rings, their radii, the chin's reach. */
  disc: readonly [number, number, number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  beak: readonly [number, number, number];
  blushY: number; blushGap: number;
  /** The body (an egg) top, bottom, width; the belly the same, and whether it is laid over the chin to join the face. */
  body: readonly [number, number, number]; belly: readonly [number, number, number]; joined: boolean;
  /** Wing shoulders (x offset from the centre, y), length and width. */
  wing: readonly [number, number, number, number];
  toeX: number; toe: Pt;
  /** Feather scallops on the belly (Adult): x, y, width; accent dots on the wings (down and out, of length and width). */
  scallops: readonly (readonly [number, number, number])[]; wingDots: readonly Pt[];
  speckles: readonly (readonly [number, number, number])[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 44,
    head: [[0, -22], [27, -21], [39, -12], [42, 3], [36, 16], [18, 22], [0, 23], [-18, 22], [-36, 16], [-42, 3], [-39, -12], [-27, -21]],
    ear: [[-26, -13], [-41, -47], 12],
    antler: [[-9, -17], [-11, -40], 4.4, -0.06, [[0.5, -0.9, 0.38], [0.76, 0.8, 0.3]]],
    disc: [3, 29, 15.5, 15, 14], eyeY: 3, eyeGap: 29, eyeR: 6.4,
    beak: [10, 8.4, 9], blushY: 13, blushGap: 50,
    body: [46, 97.5, 84], belly: [57, 96.5, 58], joined: true,
    wing: [37, 60, 30, 15], toeX: 14, toe: [12, 5.2],
    scallops: [], wingDots: [],
    speckles: [[34, 26, 2.4], [66, 26, 2.4], [50, 23, 2.1], [17, 68, 2.3], [83, 74, 2.3], [40, 82, 2.1], [60, 90, 2.1], [24, 86, 2.1]],
    crown: [-19, 50], neck: [28, 32],
  },
  adult: {
    hx: 50, hy: 36,
    head: [[0, -20], [19, -19], [28.5, -11], [31, 3], [26, 14], [13, 19.5], [0, 20.5], [-13, 19.5], [-26, 14], [-31, 3], [-28.5, -11], [-19, -19]],
    ear: [[-19, -12], [-44, -36], 11],
    antler: [[-8, -16], [-11, -38], 3.8, -0.08, [[0.34, -0.95, 0.34], [0.58, 0.8, 0.32], [0.8, -0.8, 0.22]]],
    disc: [1.5, 24, 12.8, 12.2, 11], eyeY: 1.5, eyeGap: 24, eyeR: 5.3,
    beak: [7.5, 7, 7.6], blushY: 9.5, blushGap: 40,
    body: [42, 97.5, 64], belly: [54, 96.5, 42], joined: false,
    wing: [28, 49, 46, 18], toeX: 10, toe: [11, 4.6],
    scallops: [[42, 66, 7], [58, 66, 7], [50, 74, 7], [41, 83, 6.5], [59, 83, 6.5]],
    wingDots: [[0.28, 0.2], [0.45, 0.42], [0.62, 0.22], [0.78, 0.4], [0.36, 0.05]],
    speckles: [[37, 21, 2.1], [63, 21, 2.1], [50, 20, 1.8], [16, 62, 2], [84, 68, 2], [42, 76, 1.9], [60, 86, 1.9], [20, 84, 1.9]],
    crown: [-18, 36], neck: [23, 28],
  },
};

/** Each pose: how far the head drops, how far the ears fall out (radians), the wings' drop, and whether they spread. */
interface Pose { drop: number; fall: number; wingDrop: number; spread: boolean }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, fall: 0, wingDrop: 0, spread: false },
  idle1: { drop: 0, fall: 0, wingDrop: 0, spread: false },
  eat: { drop: 1.5, fall: 0.04, wingDrop: 0, spread: false },
  sleep: { drop: 5, fall: 0.22, wingDrop: 1, spread: false },
  happy: { drop: -2, fall: -0.14, wingDrop: 0, spread: true },
  sad: { drop: 3, fall: 0.3, wingDrop: 2.5, spread: false },
};

/** `p` turned `a` radians about `o` (clockwise on screen). */
const turned = ([x, y]: Pt, [ox, oy]: Pt, a: number): Pt => [ox + (x - ox) * Math.cos(a) - (y - oy) * Math.sin(a), oy + (x - ox) * Math.sin(a) + (y - oy) * Math.cos(a)];

/** A feather scallop: a little "u" of a feather's tip, `w` wide, hanging from (x, y). */
const scallop = (x: number, y: number, w: number): Path => (h) => { h.moveTo(x - w / 2, y); h.quadraticCurveTo(x, y + w * 0.78, x + w / 2, y); h.quadraticCurveTo(x, y + w * 0.4, x - w / 2, y); h.closePath(); };

/** Fills `shape` in one colour, kept to `inside`. */
const fillIn = (g: CanvasRenderingContext2D, inside: Path, shape: Path, colour: string): void => clipToBody(g, inside, () => { g.beginPath(); shape(g); g.fillStyle = colour; g.fill(); });

/** A ring round an eye, from radius r0 to r1. */
const ring = (x: number, y: number, r0: number, r1: number): Path => (h) => {
  h.moveTo(x + r1, y); h.ellipse(x, y, r1, r1 * 1.06, 0, 0, Math.PI * 2); h.moveTo(x + r0, y); h.ellipse(x, y, r0, r0 * 1.06, 0, Math.PI * 2, 0, true);
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light), bill = tone(t.accent), horn = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 80);

  // the long ears splayed out from the top corners, the antlers between them, all behind the head
  const [[ebx, eby], [etx, ety], ew] = b.ear;
  for (const side of [-1, 1]) {
    const base: Pt = [hx - side * ebx, hy + eby];
    longEar(g, fur, t.light, base, turned([hx - side * etx, hy + ety], base, side * pose.fall), ew);
  }
  const [[abx, aby], [atx, aty], aw, bend, tines] = b.antler;
  for (const side of [-1, 1]) {
    const base: Pt = [hx + side * abx, hy + aby], tip: Pt = [hx + side * atx, hy + aty];
    const mine = tines.map(([at, turn, len]) => [at, side * turn, len] as const);
    const shape = antler(g, horn, base, tip, aw, side * bend, mine);
    if (p.pattern === 1) mark(g, t, shape, union(...antlerEnds(base, tip, aw, side * bend, mine).map(({ at: [x, y], r }, i) => oval(x, y, r * (i ? 1.7 : 1), r * (i ? 1.7 : 1)))));
  }

  // the body, its light belly, the wings at its sides and the toes
  const [bt, bb, bw] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt, bb, bw, 0.16);
  body(g, bodyShape, fur, { x: 34, y: bt + 12, r: 62 });
  const belly = eggPath(50, lt + pose.drop * 0.5, lb, lw, 0.1);
  const front = (): void => {
    patch(g, belly, pale, { x: 42, y: lt + 8, r: 40 });
    if (b.scallops.length) fillIn(g, belly, union(...b.scallops.map(([x, y, w]) => scallop(x, y, w))), fur.shade);
  };
  if (!b.joined) front();

  const [wx, wy, wl, ww] = b.wing;
  const wings: Path[] = [];
  for (const side of [-1, 1] as const) {
    const at: Pt = [hx + side * wx, wy + pose.wingDrop];
    const shape = pose.spread ? wing(g, fur, [hx + side * (wx - 4), wy + 4], wl * 0.5, ww, side, 'spread') : wing(g, fur, at, wl, ww, side, 'folded');
    wings.push(shape);
    if (!pose.spread && b.wingDots.length) fillIn(g, shape, union(...b.wingDots.map(([down, out]) => oval(at[0] + side * ww * (out - 0.1), at[1] + wl * down, 1.6, 1.9))), t.accent);
  }
  for (const side of [-1, 1]) toes(g, bill, hx + side * b.toeX, 99.3, b.toe[0], b.toe[1]);

  // the head over the ears' and antlers' bases, its face disc (the Baby's run down into its belly)
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [dy, gap, rx, ry, chin] = b.disc;
  const disc = faceMask(hx, hy + dy, gap, rx, ry, chin);
  head(g, headShape, fur, { x: hx - 16, y: hy - 16, r: 52 }, [hx - 15, hy - 15, 8, 3.6], [{ shape: disc, c: pale, lit: { x: hx - 12, y: hy - 6, r: 34 } }]);
  if (b.joined) front();
  if (p.pattern === 3) for (const side of [-1, 1]) mark(g, t, disc, ring(hx + side * b.eyeGap / 2, hy + b.eyeY, b.eyeR * 1.55, b.eyeR * 2.05));
  if (p.pattern === 2) {
    const plumage = union(headShape, bodyShape, ...wings);
    for (const [x, y, r] of b.speckles) mark(g, t, plumage, oval(x, y + (y < hy + 20 ? pose.drop : 0), r, r * 0.9));
  }

  // the face
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.85, b.eyeR * 0.5);
  const [by, bw2, bh] = b.beak;
  beak(g, bill, t, hx, hy + by, bw2, bh, face.mouth === 'open' || face.mouth === 'grin');
}

export const HOOTALOPE: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
