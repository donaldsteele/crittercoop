import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  antler, antlerEnds, blob, body, cheeks, crownAnchors, eggPath, eyes, faceOf, frameOf, groundShadow, head, longEar, mark, mouth, nose,
  oval, patch, paw, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the jackalope (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/jackalope.txt
// and art/sprites/adult/jackalope.txt): a rabbit in the main colour, sitting, with two long ears (their insides in the
// light colour) wide apart and a pair of small antlers in the accent between them, branching; a broad round head with
// big eyes, a light muzzle, a little nose in the eye colour; a round body with a light belly, two small front paws and
// big hind feet in the light colour out to each side. The Adult is the same jackalope grown: longer ears, taller
// antlers with more tines, big haunches over long hind feet. The ears droop when sleepy or sad and stand tall when
// happy. Patterns: antler tips, socks (the hind feet), spots.

interface Build {
  hx: number; hy: number; rx: number; ry: number;
  /** The ears (left; the right mirrors): base and tip (offsets from the head centre), width. */
  ear: readonly [Pt, Pt, number];
  /** The antlers (left; the right mirrors): base, tip (offsets), width, bow, tines. */
  antler: readonly [Pt, Pt, number, number, readonly (readonly [number, number, number])[]];
  eyeY: number; eyeGap: number; eyeR: number;
  /** The muzzle (y offset, rx, ry), the nose (y offset, width), the mouth (y offset, width). */
  muzzle: readonly [number, number, number]; nose: Pt; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  body: readonly [number, number, number, number]; belly: readonly [number, number, number];
  /** Haunches (x offset, y, rx, ry), hind feet (x offset, y, rx, ry), front paws (x offset, y, rx, ry). */
  haunch: readonly [number, number, number, number]; foot: readonly [number, number, number, number]; paw: readonly [number, number, number, number];
  spots: readonly Pt[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 45, rx: 34, ry: 16.5,
    ear: [[-19, -11], [-31, -44], 13.5],
    antler: [[-8.5, -14], [-12.5, -40], 4.6, -0.08, [[0.42, -0.85, 0.42], [0.72, 0.75, 0.32]]],
    eyeY: -2, eyeGap: 40, eyeR: 5.6,
    muzzle: [5.5, 10.5, 7], nose: [2.5, 5.5], mouthY: 6.6, mouthW: 6.5,
    blushY: 4, blushGap: 54,
    body: [52, 97, 66, 0.22], belly: [60, 96, 34],
    haunch: [27, 85, 13, 11], foot: [32, 94.4, 14, 4.6], paw: [9, 93.6, 6.4, 4],
    spots: [[-25, 70], [22, 66], [-12, 80], [28, 82], [-26, -6], [20, -9]],
    crown: [-14, 40], neck: [19, 34],
  },
  adult: {
    hx: 50, hy: 47, rx: 32, ry: 16.5,
    ear: [[-17, -12], [-36, -47], 13],
    antler: [[-10, -14], [-16, -45], 4.4, -0.1, [[0.3, -0.95, 0.32], [0.55, 0.75, 0.3], [0.8, -0.8, 0.22]]],
    eyeY: 0, eyeGap: 34, eyeR: 4.8,
    muzzle: [8, 10, 7], nose: [5, 5], mouthY: 9.4, mouthW: 6,
    blushY: 6, blushGap: 48,
    body: [58, 97, 62, 0.2], belly: [66, 96, 32],
    haunch: [28, 86, 15, 11], foot: [33, 94.6, 16, 4.2], paw: [8.5, 94, 5.8, 3.6],
    spots: [[-24, 76], [21, 72], [-12, 85], [27, 86], [-22, -8], [19, -11]],
    crown: [-14, 38], neck: [19, 32],
  },
};

/** Each pose: how far the head drops, and how far the ears fall out to the sides (radians). */
interface Pose { drop: number; fall: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, fall: 0 },
  idle1: { drop: 0, fall: 0 },
  eat: { drop: 1, fall: 0.06 },
  sleep: { drop: 4, fall: 0.36 },
  happy: { drop: -2, fall: -0.14 },
  sad: { drop: 3, fall: 0.5 },
};

/** `p` turned `a` radians about `o` (clockwise on screen). */
const turned = ([x, y]: Pt, [ox, oy]: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a);
  return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c];
};

/** The head, broad and round, as a part of its half-width and half-height. */
const HEAD: readonly Pt[] = [[0, -1], [0.62, -0.92], [0.97, -0.3], [0.92, 0.5], [0.5, 0.96], [0, 1.02], [-0.5, 0.96], [-0.92, 0.5], [-0.97, -0.3], [-0.62, -0.92]];

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light), horn = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 90);

  // the body, its haunches and belly
  const [bt, bb, bw, fat] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt + pose.drop * 0.4, bb, bw, fat);
  body(g, bodyShape, fur, { x: 36, y: bt + 8, r: 58 });
  const [kx, ky, krx, kry] = b.haunch;
  const haunches = union(oval(50 - kx, ky, krx, kry), oval(50 + kx, ky, krx, kry));
  for (const side of [-1, 1]) body(g, oval(50 + side * kx, ky, krx, kry), fur, { x: 50 + side * kx - krx * 0.4, y: ky - kry * 0.6, r: krx * 1.8 });
  const belly = eggPath(50, lt + pose.drop * 0.4, lb, lw, 0.14);
  patch(g, belly, pale, { x: 44, y: lt + 6, r: 34 });
  if (p.pattern === 3) {
    const spots = union(...b.spots.filter(([, y]) => y > 0).map(([x, y]) => oval(50 + x, y, 2.6, 2.3)));
    mark(g, t, union(bodyShape, haunches), spots);
  }

  // the big hind feet out to the sides, the front paws between
  const [fx, fy, frx, fry] = b.foot, [px, py, prx, pry] = b.paw;
  const feet = [-1, 1].map((side) => paw(g, pale, 50 + side * fx, fy, frx, fry));
  if (p.pattern === 2) for (const [i, f] of feet.entries()) mark(g, t, f, oval(50 + (i ? 1 : -1) * fx, fy, frx, fry));
  for (const side of [-1, 1]) paw(g, pale, 50 + side * px, py, prx, pry);

  // the ears and the antlers, behind the head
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

  // the head: its light muzzle, the face
  const [my, mrx, mry] = b.muzzle;
  const headShape = blob(HEAD.map(([x, y]) => [hx + x * b.rx, hy + y * b.ry] as Pt));
  head(g, headShape, fur, { x: hx - b.rx * 0.45, y: hy - b.ry * 0.6, r: b.rx * 1.45 }, [hx - b.rx * 0.4, hy - b.ry * 0.62, 7, 3], [
    { shape: union(oval(hx - mrx * 0.48, hy + my, mrx * 0.62, mry), oval(hx + mrx * 0.48, hy + my, mrx * 0.62, mry)), c: pale, lit: { x: hx - 3, y: hy + my - 4, r: mrx * 1.5 } },
  ]);
  if (p.pattern === 3) mark(g, t, headShape, union(...b.spots.filter(([, y]) => y <= 0).map(([x, y]) => oval(hx + x, hy + y, 2.3, 2.1))));
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.9, b.eyeR * 0.5);
  const [ny, nw] = b.nose;
  nose(g, t, hx, hy + ny - nw * 0.62, nw);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const JACKALOPE: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
