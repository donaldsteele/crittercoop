import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  beak, blob, body, cheeks, crownAnchors, ear, eggPath, eyes, faceOf, featherWing, frameOf, groundShadow, head, limb, mark,
  patch, ruffPath, toes, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the griffin (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/griffin.txt and
// art/sprites/adult/griffin.txt): an eagle's head in the light colour, square-ish, with two small ear tufts and big
// feathered wings raised tall at its sides in the extra colour; big eyes and a hooked beak in the accent; under the
// head a soft scalloped ruff of feathers, then a lion's body in the main colour with a light belly and big clawed
// feet in the accent. The Adult is the same griffin grown: a smaller eagle head on a scalloped collar in the extra
// colour, a broad lion's body on four legs, the wings huge, swept up to the top corners. The wings rise when happy and
// droop when sleepy or sad. Patterns: wing bars, mane (the ruff, or the collar's edge), talons.

interface Build {
  hx: number; hy: number; rx: number; ry: number;
  /** The ear tufts (left; the right mirrors): base, tip (offsets from the head centre), width. */
  tuft: readonly [Pt, Pt, number];
  eyeY: number; eyeGap: number; eyeR: number;
  /** The beak: y offset, width, length. */
  beak: readonly [number, number, number];
  blushY: number; blushGap: number;
  /** The ruff (or collar): its left and right, top and scalloped bottom, its scallops; in the extra colour (Adult) or the light one. */
  ruff: readonly [number, number, number, number, number]; collar: boolean;
  body: readonly [number, number, number, number]; belly: readonly [number, number, number];
  /** The wings: the shoulder (x offset, y), height, width across, lean out. */
  wing: readonly [number, number, number, number, number];
  /** The legs: [x, top, foot width] each (left of the middle; the right mirrors). */
  legs: readonly (readonly [number, number, number])[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 39, rx: 26, ry: 17.5,
    tuft: [[-16, -13], [-22, -26], 10],
    eyeY: -1.5, eyeGap: 30, eyeR: 5.6,
    beak: [2.5, 11, 10],
    blushY: 6, blushGap: 40,
    ruff: [29, 71, 50, 61, 5], collar: false,
    body: [52, 95, 52, 0.12], belly: [62, 94, 24],
    wing: [24, 82, 70, 21, 0.1],
    legs: [[30, 84, 17]],
    crown: [-15, 32], neck: [22, 32],
  },
  adult: {
    hx: 50, hy: 31, rx: 21.5, ry: 16,
    tuft: [[-12, -12], [-19, -26], 8.5],
    eyeY: -2.5, eyeGap: 24, eyeR: 4.6,
    beak: [1, 14, 12.5],
    blushY: 4.5, blushGap: 33,
    ruff: [27, 73, 40, 57, 5], collar: true,
    body: [50, 94, 62, 0.06], belly: [60, 92, 22],
    wing: [17, 62, 58, 24, 0.2],
    legs: [[26, 80, 12], [41, 82, 11]],
    crown: [-13.5, 28], neck: [19, 30],
  },
};

/** Each pose: how far the head drops; the wings' height (of the build's) and how much more they lean out. */
interface Pose { drop: number; rise: number; lean: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, rise: 1, lean: 0 },
  idle1: { drop: 0, rise: 1, lean: 0 },
  eat: { drop: 1.5, rise: 0.97, lean: 0 },
  sleep: { drop: 4, rise: 0.8, lean: -0.06 },
  happy: { drop: -2, rise: 1.04, lean: 0.1 },
  sad: { drop: 3, rise: 0.84, lean: -0.04 },
};

/** The eagle's head, square-ish, as a part of its half-width and half-height. */
const HEAD: readonly Pt[] = [[0, -1], [0.66, -0.94], [0.98, -0.45], [0.98, 0.32], [0.62, 0.9], [0, 1.02], [-0.62, 0.9], [-0.98, 0.32], [-0.98, -0.45], [-0.66, -0.94]];

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const lion = tone(t.main), pale = tone(t.light), talon = tone(t.accent), plume = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 84);

  // the wings, raised from the shoulders behind everything
  const [wx, wy, wl, ww, lean] = b.wing;
  for (const side of [-1, 1] as const) {
    const at: Pt = [50 + side * wx, wy], len = wl * pose.rise, tilt = lean + pose.lean;
    const wing = featherWing(g, plume, at, len, ww, side, tilt);
    if (p.pattern === 1) {
      // a bar across the wing, low on it, as featherWing lays it out
      const P = (u: number, v: number): Pt => [at[0] + side * u * Math.cos(tilt) + side * Math.sin(tilt) * v * len, at[1] + Math.sin(tilt) * u - Math.cos(tilt) * v * len];
      mark(g, t, wing, blob([P(ww * 0.05, 0.5), P(ww * 0.85, 0.5), P(ww * 0.85, 0.6), P(ww * 0.05, 0.6)]));
    }
  }

  // the lion's body, its belly, the legs and the big clawed feet
  const [bt, bb, bw, fat] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt + pose.drop * 0.4, bb, bw, fat);
  body(g, bodyShape, lion, { x: 36, y: bt + 10, r: 56 });
  const feet: Path[] = [];
  for (const [x, top, fw] of b.legs) for (const side of [-1, 1]) {
    const lx = 50 + side * (50 - x);
    if (b.legs.length > 1) limb(g, lion, [lx, top], [lx, 93], fw * 0.95, fw * 0.85);
    feet.push(toes(g, talon, lx, 99.3, fw, fw * 0.4));
  }
  patch(g, eggPath(50, lt + pose.drop * 0.4, lb, lw, 0.14), pale, { x: 44, y: lt + 6, r: 32 });
  if (p.pattern === 3) mark(g, t, union(...feet), union(...b.legs.flatMap(([x, , fw]) => [-1, 1].map((side) => blob([
    [50 + side * (50 - x) - fw * 0.6, 95.5], [50 + side * (50 - x) + fw * 0.6, 95.5], [50 + side * (50 - x) + fw * 0.6, 99.2], [50 + side * (50 - x) - fw * 0.6, 99.2],
  ])))));

  // the ruff (or the collar) under the head
  const [r0, r1, rt, rb, rn] = b.ruff;
  const ruff = ruffPath(r0, r1, rt + pose.drop, rb + pose.drop * 0.6, rn);
  body(g, ruff, b.collar ? plume : pale, { x: r0 + 8, y: rt + pose.drop, r: (r1 - r0) * 0.9 });
  // the mane: the whole ruff, or a shallow band along the collar's scalloped edge
  const edge = rb + pose.drop * 0.6 - 5.5;
  if (p.pattern === 2) mark(g, t, ruff, b.collar ? (h) => { h.moveTo(r0, edge); h.lineTo(r1, edge); h.lineTo(r1, edge + 8); h.lineTo(r0, edge + 8); h.closePath(); } : ruff);

  // the ear tufts, then the eagle's head and its face
  const [[tbx, tby], [ttx, tty], tw] = b.tuft;
  for (const side of [-1, 1]) ear(g, plume, null, [hx - side * tbx, hy + tby], [hx - side * ttx, hy + tty], tw);
  const headShape = blob(HEAD.map(([x, y]) => [hx + x * b.rx, hy + y * b.ry] as Pt));
  head(g, headShape, pale, { x: hx - b.rx * 0.5, y: hy - b.ry * 0.6, r: b.rx * 1.5 }, [hx - b.rx * 0.45, hy - b.ry * 0.6, 6, 2.6]);
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.9, b.eyeR * 0.5);
  const [by, bkw, bkh] = b.beak;
  beak(g, talon, t, hx, hy + by, bkw, bkh, face.mouth === 'open' || face.mouth === 'grin');
}

export const GRIFFIN: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
