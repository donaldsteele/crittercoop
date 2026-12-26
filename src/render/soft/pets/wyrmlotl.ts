import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  batWing, blob, body, capsule, cheeks, clipToBody, crownAnchors, eggPath, eyes, faceOf, frameOf, gill, groundShadow, head,
  limb, mark, mouth, oval, patch, paw, tail, tailPath, tone, union, type MouthLook, type Path, type PetPaint, type Pt,
  type SoftSpecies,
} from '../softPet';

// Art, not frozen: the wyrmlotl (soft art, phase 2), an axolotl and dragon hybrid redrawn by hand from the old sheets
// (art/sprites/wyrmlotl.txt and art/sprites/adult/wyrmlotl.txt): the axolotl's big, wide, flat-topped head with three
// frilly gills in the accent fanning out from each side, small wide-set eyes and a long smile; its body narrower, a
// light belly plate down its front banded across in the accent as a dragon's is, a small bat wing in the extra colour
// rising out from each side of it, and wide flat feet. The Adult is the same wyrmlotl grown: a taller head and body,
// bigger wings, and a short tail curling out on its right, its tip in the accent. The gills and wings lift when happy
// and droop when sleepy or sad. Patterns: gill frills (a stripe along each gill), belly bands (the bands coloured),
// freckles (dots over the head and sides).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Each gill (left; the right mirrors): base and tip, offsets from the head centre; their width. */
  gills: readonly (readonly [Pt, Pt])[]; gillW: number;
  eyeY: number; eyeGap: number; eyeR: number; mouthY: number; mouthW: number; blushY: number; blushGap: number;
  /** The body (top, bottom, width), its belly plate (the same) and the bands across it (y, half height). */
  body: readonly [number, number, number]; plate: readonly [number, number, number]; bands: readonly number[]; bandH: number;
  /** The wings: shoulder (x offset, y), length. */
  wing: readonly [number, number, number];
  /** Legs: x offset, top; the feet (x offset, rx, ry). */
  leg: Pt; foot: readonly [number, number, number];
  tail: readonly [Pt, Pt, Pt] | null;
  freckles: readonly Pt[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 34,
    head: [[0, -22], [21, -21.5], [30, -14], [31.5, 2], [28, 15], [16, 21], [0, 22.5], [-16, 21], [-28, 15], [-31.5, 2], [-30, -14], [-21, -21.5]],
    gills: [[[-25, -12], [-46, -30]], [[-28, -1], [-50, -2]], [[-26, 11], [-48, 18]]], gillW: 6.2,
    eyeY: -3, eyeGap: 35, eyeR: 4.6, mouthY: 8, mouthW: 15, blushY: 6, blushGap: 48,
    body: [46, 97.5, 46], plate: [57, 96, 25], bands: [71, 82], bandH: 2.6,
    wing: [19, 76, 28],
    leg: [14, 86], foot: [21, 9, 3.4],
    tail: null,
    freckles: [[-11, -16], [-4, -13], [4, -13], [11, -16], [-19, -11], [19, -11], [-24, 8], [24, 8]],
    crown: [-19, 42], neck: [25, 26],
  },
  adult: {
    hx: 50, hy: 31,
    head: [[0, -21], [22, -20.5], [31, -13], [32.5, 2], [29.5, 15], [17, 21.5], [0, 23], [-17, 21.5], [-29.5, 15], [-32.5, 2], [-31, -13], [-22, -20.5]],
    gills: [[[-27, -13], [-47, -30]], [[-30, -1], [-49, -1]], [[-28, 12], [-47, 20]]], gillW: 5.6,
    eyeY: -2, eyeGap: 38, eyeR: 4.2, mouthY: 10, mouthW: 15, blushY: 7, blushGap: 52,
    body: [48, 97.5, 46], plate: [58, 97, 28], bands: [70, 80], bandH: 2.4,
    wing: [20, 73, 30],
    leg: [14, 87], foot: [23, 9.5, 3.4],
    tail: [[64, 90], [96, 96], [93, 76]],
    freckles: [[-12, -15], [-4, -12], [4, -12], [12, -15], [-20, -10], [20, -10], [-25, 9], [25, 9]],
    crown: [-18.5, 44], neck: [26, 28],
  },
};

/** Each pose: how far the head drops, how the gills droop (radians; below 0 they perk up), the wings' raise and length. */
interface Pose { drop: number; droop: number; raise: number; len: number; tip: Pt }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, droop: 0, raise: 0.8, len: 1, tip: [0, 0] },
  idle1: { drop: 0, droop: 0, raise: 0.8, len: 1, tip: [0, 0] },
  eat: { drop: 1.5, droop: 0.05, raise: 0.74, len: 1, tip: [0, 0] },
  sleep: { drop: 4, droop: 0.32, raise: 0.12, len: 0.84, tip: [-3, 8] },
  happy: { drop: -2, droop: -0.16, raise: 1.2, len: 1.06, tip: [2, -4] },
  sad: { drop: 3, droop: 0.42, raise: 0.28, len: 0.86, tip: [-3, 9] },
};

/** How wide each mouth is drawn, of the build's mouth width. */
const MOUTH_W: Record<MouthLook, number> = { wide: 1.6, small: 1.1, smile: 0.7, open: 0.45, grin: 0.7, frown: 0.6 };

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame, { idle0: { mouth: 'wide' }, idle1: { mouth: 'wide' } });
  const t = p.tones;
  const skin = tone(t.main), pale = tone(t.light), frill = tone(t.accent), sail = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 52, 78);

  // the tail (Adult), curling out on the right, its tip in the accent
  if (b.tail) {
    const [from, via, to] = b.tail, end: Pt = [to[0] + pose.tip[0], to[1] + pose.tip[1]];
    tail(g, skin, tailPath(from, via, end, 9, 10.5, 8), { x: end[0] - 8, y: end[1] + 6, r: 34 }, { colour: t.accent, at: [end[0] + 1, end[1] - 1], r: 6 });
  }

  // the wings, rising out from the sides behind the body
  const [wx, wy, wl] = b.wing;
  for (const side of [-1, 1] as const) batWing(g, sail, sail.rim, [hx + side * wx, wy], wl * pose.len, side, pose.raise);

  // the legs and their wide feet, the body, its banded plate
  const [lx, ly] = b.leg, [fx, frx, fry] = b.foot;
  for (const side of [-1, 1]) {
    limb(g, skin, [hx + side * lx, ly], [hx + side * (fx - 3), 93], 11, 9);
    paw(g, skin, hx + side * fx, 99 - fry - 0.6, frx, fry);
  }
  const [bt, bb, bw] = b.body, [lt, lb, lw] = b.plate;
  const bodyShape = eggPath(50, bt, bb, bw, 0.1);
  body(g, bodyShape, skin, { x: 38, y: bt + 10, r: 50 });
  const plate = eggPath(50, lt, lb, lw, 0.04);
  patch(g, plate, pale, { x: 45, y: lt + 6, r: 32 });
  const bands = union(...b.bands.map((y): Path => (h) => { h.moveTo(20, y - b.bandH); h.lineTo(80, y - b.bandH); h.lineTo(80, y + b.bandH); h.lineTo(20, y + b.bandH); h.closePath(); }));
  clipToBody(g, plate, () => patch(g, bands, frill, { x: 44, y: lt, r: 40 }));
  if (p.pattern === 2) mark(g, t, plate, bands);

  // the gills, fanning from behind the head
  const gills: Path[] = [], rays: Path[] = [];
  for (const side of [-1, 1]) for (const [[bx, by], [ex, ey]] of b.gills) {
    const a = -pose.droop, dx = ex - bx, dy = ey - by;
    const base: Pt = [hx - side * bx, hy + by];
    const tip: Pt = [hx - side * (bx + dx * Math.cos(a) - dy * Math.sin(a)), hy + by + dx * Math.sin(a) + dy * Math.cos(a)];
    gills.push(gill(g, frill, base, tip, b.gillW));
    rays.push(capsule([base[0] + (tip[0] - base[0]) * 0.3, base[1] + (tip[1] - base[1]) * 0.3], tip, b.gillW * 0.62, b.gillW * 0.4));
  }
  if (p.pattern === 1) mark(g, t, union(...gills), union(...rays));

  // the head, its face: small wide-set eyes, a long smile
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  head(g, headShape, skin, { x: hx - 16, y: hy - 14, r: 52 }, [hx - 15, hy - 13, 8, 3.4]);
  if (p.pattern === 3) mark(g, t, union(headShape, bodyShape), union(...b.freckles.map(([x, y]) => oval(hx + x, hy + y, 1.8, 1.8)), oval(50 - bw * 0.36, bt + 18, 1.8, 1.8), oval(50 + bw * 0.36, bt + 18, 1.8, 1.8)));
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.1, b.eyeR * 0.62);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW * MOUTH_W[face.mouth]);
}

export const WYRMLOTL: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
