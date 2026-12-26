import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  blob, body, capPath, capsule, cheeks, crownAnchors, eyes, faceOf, frameOf, groundShadow, head, leaf, mark, mouth, oval,
  tailPath, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the mossling (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/mossling.txt and
// art/sprites/adult/mossling.txt): a wide, round mushroom cap in the main colour, spotted with the light colour, worn
// low over a stout stalk of a body in the light colour on two stubby legs; small eyes under the cap's rim and a tiny
// mouth in the accent; from the top of the cap a sprout in the extra colour, a leaf on it and a round bud in the
// accent. The Adult is the same mossling grown: a bigger bud on a sprout with a leaf to each side.
// The bud opens into a flower when happy and the sprout droops when sad. Patterns: clover (little four-leaf clovers
// on the cap), lichen (small chevrons), sprouts (tufts of grass at the cap's rim).

interface Build {
  hx: number; hy: number;
  /** The cap: its top and rim (offsets from the head centre), its width, how much its rim lifts in the middle. */
  cap: readonly [number, number, number, number];
  /** The stalk's outline (down to the feet, which stay put). */
  stalk: readonly Pt[];
  eyeY: number; eyeGap: number; eyeR: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  /** The sprout: its base (offset, under the cap's top), its height, the bud's radius; its leaves: [side, along, length, width]. */
  sprout: readonly [number, number, number]; leaves: readonly (readonly [number, number, number, number])[];
  spots: readonly (readonly [number, number, number])[];
  clovers: readonly Pt[]; lichen: readonly Pt[]; tufts: readonly number[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 42,
    cap: [-18, 17, 96, 1.2],
    stalk: [[16, 56], [84, 56], [88, 76], [87, 97.5], [62, 97.5], [58, 90], [42, 90], [38, 97.5], [13, 97.5], [12, 76]],
    eyeY: 28.5, eyeGap: 42, eyeR: 4.4, mouthY: 34, mouthW: 5.5,
    blushY: 33, blushGap: 58,
    sprout: [-15, 21, 7.5], leaves: [[1, 0.55, 18, 9]],
    spots: [[-30, -2, 5], [-12, -11, 4.2], [6, -2, 5.4], [24, -10, 4], [36, 5, 3.6], [-40, 9, 3.4], [-18, 9, 3.4], [20, 9, 3.2]],
    clovers: [[-23, 4], [14, -6], [33, -3]], lichen: [[-31, -7], [-4, -10], [22, 3], [-15, 3], [38, -7]], tufts: [-36, -14, 9, 31],
    crown: [-15.75, 44], neck: [40, 30],
  },
  adult: {
    hx: 50, hy: 40,
    cap: [-17, 18, 96, 1.4],
    stalk: [[17, 54], [83, 54], [87, 74], [86, 97.5], [61, 97.5], [57, 89], [43, 89], [39, 97.5], [14, 97.5], [13, 74]],
    eyeY: 28, eyeGap: 44, eyeR: 3.7, mouthY: 33.5, mouthW: 6,
    blushY: 33.5, blushGap: 62,
    sprout: [-15, 18.5, 8.6], leaves: [[1, 0.5, 20, 9], [-1, 0.42, 18, 8.5]],
    spots: [[-30, -3, 4.6], [-12, -11, 4], [7, -3, 5], [25, -10, 3.8], [37, 4, 3.4], [-41, 8, 3.2], [-17, 8, 3.2], [21, 9, 3]],
    clovers: [[-23, 3], [14, -7], [33, -4]], lichen: [[-31, -8], [-4, -11], [22, 2], [-15, 2], [38, -8]], tufts: [-37, -14, 9, 32],
    crown: [-14.75, 44], neck: [41, 30],
  },
};

/** Each pose: how far the head (cap and face) drops, and the sprout's lean (radians, + to its right). */
interface Pose { drop: number; lean: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, lean: 0.08 },
  idle1: { drop: 0, lean: 0.08 },
  eat: { drop: 1, lean: 0.12 },
  sleep: { drop: 4, lean: 0.5 },
  happy: { drop: -2, lean: 0 },
  sad: { drop: 3, lean: -0.95 },
};

/** A four-leaf clover at (x, y). */
const clover = (x: number, y: number, r: number): Path => union(
  oval(x - r, y - r * 0.2, r, r), oval(x + r, y - r * 0.2, r, r), oval(x, y - r * 1.2, r, r), oval(x, y + r * 0.8, r, r),
);

/** A chevron (a fleck of lichen) at (x, y). */
const chevron = (x: number, y: number, s: number): Path => union(capsule([x - s, y + s * 0.6], [x, y - s * 0.4], 1.6), capsule([x, y - s * 0.4], [x + s, y + s * 0.6], 1.6));

/** A tuft of grass standing up from (x, y). */
const tuft = (x: number, y: number, h: number): Path => union(
  capsule([x, y], [x, y - h], 1.9, 0.9), capsule([x - 1.2, y], [x - 3.4, y - h * 0.7], 1.7, 0.8), capsule([x + 1.2, y], [x + 3.4, y - h * 0.7], 1.7, 0.8),
);

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const cap = tone(t.main), stalk = tone(t.light), sprout = tone(t.extra), bud = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;
  const [top, rim, cw, lift] = b.cap;

  groundShadow(g, t, 50, 82);

  // the sprout, out of the top of the cap: its stem bends with its lean, its leaves, the bud
  const [base, len, br] = b.sprout, s0: Pt = [hx, hy + base];
  const tip: Pt = [hx + Math.sin(pose.lean) * len, hy + base - Math.cos(pose.lean) * len];
  const via: Pt = [hx + Math.sin(pose.lean * 0.4) * len * 0.55, hy + base - len * 0.6];
  body(g, tailPath(s0, via, tip, 4.2, 3.6, 3.2), sprout, { x: hx - 3, y: tip[1], r: len });
  for (const [side, along, ll, lw] of b.leaves) {
    const at: Pt = [s0[0] + (tip[0] - s0[0]) * along, s0[1] + (tip[1] - s0[1]) * along];
    const a = pose.lean * 0.7 + side * (1.05 + Math.max(0, -pose.lean) * 0.5); // from straight up, + to its right
    leaf(g, sprout, at, [at[0] + Math.sin(a) * ll, at[1] - Math.cos(a) * ll], lw, -side * 0.12);
  }
  if (frameOf(p.frame) === 'happy') {
    // the bud opened into a flower, its heart in the sprout's colour
    const petals = union(...[0, 1, 2, 3, 4].map((i) => oval(tip[0] + Math.sin(i * 1.257) * br * 0.72, tip[1] - Math.cos(i * 1.257) * br * 0.72, br * 0.62, br * 0.62)));
    body(g, petals, bud, { x: tip[0] - br, y: tip[1] - br, r: br * 2.4 });
    body(g, oval(tip[0], tip[1], br * 0.42, br * 0.42), sprout, { x: tip[0] - 1, y: tip[1] - 1, r: br });
  } else {
    body(g, oval(tip[0], tip[1] - br * 0.2, br, br * 0.94), bud, { x: tip[0] - br * 0.4, y: tip[1] - br * 0.7, r: br * 1.8 });
  }

  // the stalk of a body, then the cap low over it, spotted
  const legs = blob(b.stalk.map(([x, y]) => [x, y < 80 ? y + pose.drop : y] as Pt));
  body(g, legs, stalk, { x: 34, y: 60, r: 50 });
  const capShape = capPath(hx, hy + top, hy + rim, cw, lift);
  const lit = { x: hx - 18, y: hy + top + 6, r: 62 };
  head(g, capShape, cap, lit, [hx - 18, hy + top + 9, 10, 4], b.spots.map(([x, y, r]) => (
    { shape: oval(hx + x, hy + y, r * 1.15, r), c: stalk, lit: { x: hx + x - r * 0.4, y: hy + y - r * 0.5, r: r * 1.6 } })));
  if (p.pattern === 1) mark(g, t, capShape, union(...b.clovers.map(([x, y]) => clover(hx + x, hy + y, 2.3))));
  if (p.pattern === 2) mark(g, t, capShape, union(...b.lichen.map(([x, y]) => chevron(hx + x, hy + y, 2.6))));
  if (p.pattern === 3) mark(g, t, capShape, union(...b.tufts.map((x) => tuft(hx + x, hy + rim - lift * 0.5, 6))));

  // the face, under the rim
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.2, b.eyeR * 0.7);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const MOSSLING: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
