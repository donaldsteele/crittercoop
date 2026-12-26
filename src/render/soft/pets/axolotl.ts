import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  blob, body, cheeks, eggPath, eyes, faceOf, frameOf, gill, groundShadow, head, limb, mark, mouth, oval, patch, paw,
  tail, tailPath, tone, union, type MouthLook, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the axolotl (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/axolotl.txt and
// art/sprites/adult/axolotl.txt): a wide, flat, soft head with three frilly gills in the accent fanning out from each
// side, small wide-set eyes and a wide smile; a narrow body with a light belly, little arms held out and feet splayed
// at the bottom. The Adult is the same axolotl grown, taller, with a tail rising up its right side, its tip in the
// accent. Patterns: freckles (dots on the head and sides), stripe (down the middle of the head), gill tips.

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Each gill (left; the right mirrors): base and tip, offsets from the head centre. */
  gills: readonly (readonly [Pt, Pt])[]; gillW: number;
  eyeY: number; eyeGap: number; eyeR: number;
  mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  body: readonly [number, number, number]; belly: readonly [number, number, number];
  /** Arms: shoulder (x offset, y) and hand (x offset, y), widths. Legs the same, then the feet. */
  arm: readonly [number, number, number, number, number, number];
  leg: readonly [number, number, number, number, number, number]; foot: Pt;
  tail: readonly [Pt, Pt, Pt] | null;
  freckles: readonly (readonly [number, number, number])[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 34,
    head: [[0, -21], [20, -20], [31, -12], [34, 2], [30, 14], [17, 20.5], [0, 22], [-17, 20.5], [-30, 14], [-34, 2], [-31, -12], [-20, -20]],
    gills: [[[-24, -11], [-45, -29]], [[-28, 0], [-50, -2]], [[-25, 10], [-46, 22]]], gillW: 6.4,
    eyeY: -1, eyeGap: 36, eyeR: 4.7,
    mouthY: 7, mouthW: 15,
    blushY: 7.5, blushGap: 50,
    body: [46, 97.5, 46], belly: [57, 95.5, 26],
    arm: [18, 64, 27, 74, 9, 7.5], leg: [14, 84, 20, 93.5, 10, 8], foot: [7, 3.2],
    tail: null,
    freckles: [[38, 19, 1.8], [62, 19, 1.8], [33, 25, 1.6], [67, 25, 1.6], [27, 37, 1.6], [73, 37, 1.6], [30, 74, 1.7], [70, 74, 1.7]],
    crown: [-18.5, 42], neck: [24, 26],
  },
  adult: {
    hx: 50, hy: 28,
    head: [[0, -18], [18, -17], [27.5, -10], [30.5, 2], [27, 12], [15, 17.5], [0, 18.5], [-15, 17.5], [-27, 12], [-30.5, 2], [-27.5, -10], [-18, -17]],
    gills: [[[-21, -9], [-41, -24]], [[-25, 0], [-46, -1]], [[-22, 8], [-41, 19]]], gillW: 5.4,
    eyeY: -0.5, eyeGap: 32, eyeR: 4,
    mouthY: 6, mouthW: 13,
    blushY: 6.5, blushGap: 44,
    body: [40, 97.5, 42], belly: [50, 95.5, 24],
    arm: [17, 56, 25.5, 66, 8.5, 7], leg: [13, 82, 19, 93.5, 9.5, 7.5], foot: [6.4, 3],
    tail: [[66, 90.5], [91, 92], [87, 58]],
    freckles: [[39, 15, 1.5], [61, 15, 1.5], [34, 20, 1.4], [66, 20, 1.4], [28, 31, 1.4], [72, 31, 1.4], [31, 66, 1.5], [69, 66, 1.5]],
    crown: [-15.5, 38], neck: [20.5, 24],
  },
};

/** Each pose: how far the head drops, how the gills droop (radians; below 0 they perk up), the tail tip's shift. */
interface Pose { drop: number; droop: number; tip: Pt }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, droop: 0, tip: [0, 0] },
  idle1: { drop: 0, droop: 0, tip: [0, 0] },
  eat: { drop: 1.5, droop: 0.05, tip: [0, 0] },
  sleep: { drop: 4, droop: 0.32, tip: [-3, 10] },
  happy: { drop: -2, droop: -0.16, tip: [3, -4] },
  sad: { drop: 3, droop: 0.42, tip: [-4, 12] },
};

/** How wide each mouth is drawn, of the build's mouth width. */
const MOUTH_W: Record<MouthLook, number> = { small: 1.55, smile: 1, open: 0.62, grin: 0.95, frown: 0.8 };

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  // a wide, single-curve smile at rest (not the shared two-curve one)
  const face = faceOf(p.frame, { idle0: { mouth: 'small' }, idle1: { mouth: 'small' } });
  const t = p.tones;
  const skin = tone(t.main), pale = tone(t.light), frill = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 74);

  // the tail (Adult), rising behind the body on its right, its tip in the accent
  if (b.tail) {
    const [from, via, to] = b.tail;
    const end: Pt = [to[0] + pose.tip[0], to[1] + pose.tip[1]];
    tail(g, skin, tailPath(from, via, end, 10, 14, 9), { x: end[0] - 8, y: end[1] + 8, r: 40 }, { colour: t.accent, at: [end[0] + 1, end[1] - 1], r: 7 });
  }

  // the gills, fanning from behind the head
  const gills: Path[] = [], tips: Pt[] = [];
  for (const side of [-1, 1]) for (const [[bx, by], [ex, ey]] of b.gills) {
    const a = -pose.droop, dx = ex - bx, dy = ey - by;
    const base: Pt = [hx - side * bx, hy + by];
    const tip: Pt = [hx - side * (bx + dx * Math.cos(a) - dy * Math.sin(a)), hy + by + dx * Math.sin(a) + dy * Math.cos(a)];
    gills.push(gill(g, frill, base, tip, b.gillW));
    tips.push([base[0] + (tip[0] - base[0]) * 0.9, base[1] + (tip[1] - base[1]) * 0.9]);
  }
  if (p.pattern === 3) mark(g, t, union(...gills), union(...tips.map(([x, y]) => oval(x, y, b.gillW * 0.8, b.gillW * 0.8))));

  // the body, its belly, the legs and arms
  const [bt, bb, bw] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt, bb, bw, 0.14);
  const [lx0, ly0, lx1, ly1, lw0, lw1] = b.leg;
  for (const side of [-1, 1]) {
    limb(g, skin, [hx + side * lx0, ly0], [hx + side * lx1, ly1], lw0, lw1);
    paw(g, skin, hx + side * (lx1 + 2), 98.9 - b.foot[1], b.foot[0], b.foot[1]);
  }
  body(g, bodyShape, skin, { x: 38, y: bt + 10, r: 50 });
  patch(g, eggPath(50, lt, lb, lw, 0.05), pale, { x: 45, y: lt + 6, r: 30 });
  const [ax0, ay0, ax1, ay1, aw0, aw1] = b.arm;
  for (const side of [-1, 1]) {
    limb(g, skin, [hx + side * ax0, ay0], [hx + side * ax1, ay1], aw0, aw1);
    paw(g, skin, hx + side * (ax1 + 1), ay1 + 2, aw1 * 0.62, aw1 * 0.5);
  }

  // the head
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  head(g, headShape, skin, { x: hx - 16, y: hy - 14, r: 50 }, [hx - 14, hy - 11, 8, 3.4]);
  if (p.pattern === 1) {
    const skinAll = union(headShape, bodyShape);
    for (const [x, y, r] of b.freckles) mark(g, t, skinAll, oval(x, y + (y < hy + 20 ? pose.drop : 0), r, r));
  }
  if (p.pattern === 2) mark(g, t, headShape, blob([[hx - 3.2, hy + b.head[0]![1] + 1], [hx + 3.2, hy + b.head[0]![1] + 1], [hx + 1.8, hy - 6], [hx, hy - 4.5], [hx - 1.8, hy - 6]]));

  // the face: small wide-set eyes, a wide smile
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.1, b.eyeR * 0.62);
  mouth(g, t, face.mouth, hx, hy + b.mouthY - (face.mouth === 'small' ? b.mouthW * 0.12 : 0), b.mouthW * MOUTH_W[face.mouth]);
}

export const AXOLOTL: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const hy = b.hy + POSES[frameOf(frame)].drop;
    const [dy, w] = spot === 'head' ? b.crown : b.neck;
    return { x: b.hx, y: hy + dy, w };
  },
};
