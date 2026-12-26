import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  bandsPath, blob, body, cheeks, crownAnchors, eggPath, eyes, faceOf, featherAt, featherWing, frameOf, groundShadow, head,
  limb, mark, mouth, nose, oval, patch, ruffPath, tail, tailBands, tailPath, toes, tone, union, type Path, type PetPaint,
  type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the rustgriff (soft art, phase 2), a red panda and griffin hybrid redrawn by hand from the old sheets
// (art/sprites/rustgriff.txt and art/sprites/adult/rustgriff.txt): the red panda, sitting, facing us, in the main
// colour (a big round head, round ears lined in the light colour, a light face: cheeks, a muzzle and a spot over each
// eye), its short ringed tail up its right side with rings in the accent; and the griffin's big feathered wings raised
// tall at its sides in the extra colour, its light belly and its clawed feet in the accent. The Adult is the same
// rustgriff grown: a longer body on short legs, the wings huge, swept up to the top corners. The wings rise when happy
// and droop when sleepy or sad, the ears with them. Patterns: ringtail (more rings on the tail), mane (a scalloped
// collar under the chin), wing bars (two bars across each wing).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Ears: centre offset (left; the right mirrors) and radius. */
  ear: readonly [number, number, number];
  /** The light face: cheeks (x and y offset, rx, ry), muzzle (y offset, rx, ry), brow spots (x, y offset, r). */
  cheek: readonly [number, number, number, number]; muzzle: readonly [number, number, number]; brow: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  noseY: number; noseW: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  body: readonly [number, number, number, number]; belly: readonly [number, number, number];
  /** Legs (Adult): x offset, top; the clawed feet: x offset, width, height. */
  leg: Pt | null; feet: readonly [number, number, number];
  /** The wings: the shoulder (x offset, y), height, width across, lean out. */
  wing: readonly [number, number, number, number, number];
  tail: readonly [Pt, Pt, Pt]; tailW: readonly [number, number, number];
  rings: readonly number[]; more: readonly number[];
  /** The mane's collar: its top and depth (offsets below the head centre), its half width. */
  mane: readonly [number, number, number];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 33,
    head: [[0, -19], [22, -19], [31, -11], [33, 3], [29, 14], [16, 20], [0, 21.5], [-16, 20], [-29, 14], [-33, 3], [-31, -11], [-22, -19]],
    ear: [-21, -15, 9.5],
    cheek: [19, 8, 11, 9], muzzle: [10, 8.5, 7], brow: [10, -9, 3.2],
    eyeY: 0, eyeGap: 33, eyeR: 5.2,
    noseY: 6, noseW: 6.6, mouthY: 10.2, mouthW: 7.4,
    blushY: 8.5, blushGap: 50,
    body: [50, 97, 54, 0.12], belly: [60, 93, 30],
    leg: null, feet: [11, 17, 6.2],
    wing: [31, 56, 50, 22, 0.06],
    tail: [[68, 88.5], [97, 88], [87, 60]], tailW: [16, 22, 19],
    rings: [0.48, 0.68, 0.88], more: [0.58, 0.78],
    mane: [19, 8, 22],
    crown: [-17.5, 42], neck: [24, 30],
  },
  adult: {
    hx: 50, hy: 30,
    head: [[0, -20.6], [20, -20], [29, -11], [31, 3], [27, 13], [15, 19], [0, 20.5], [-15, 19], [-27, 13], [-31, 3], [-29, -11], [-20, -20]],
    ear: [-21, -16, 8.5],
    cheek: [18.5, 11, 10, 8], muzzle: [11.5, 8, 6], brow: [11, -7, 3],
    eyeY: 1, eyeGap: 31, eyeR: 4.6,
    noseY: 8, noseW: 5.8, mouthY: 11.6, mouthW: 6.6,
    blushY: 10, blushGap: 44,
    body: [48, 97.5, 56, 0.14], belly: [57, 90, 30],
    leg: [11, 82], feet: [12, 17, 6],
    wing: [22, 50, 50, 21, 0.24],
    tail: [[68, 89], [97, 86], [88, 56]], tailW: [16, 23, 19],
    rings: [0.44, 0.61, 0.78, 0.95], more: [0.53, 0.7, 0.87],
    mane: [19, 8, 22],
    crown: [-18.5, 38], neck: [24, 30],
  },
};

/** Each pose: how far the head drops; the wings' height (of the build's) and lean; the ears' droop; the tail tip's shift. */
interface Pose { drop: number; rise: number; lean: number; earDrop: number; tip: Pt }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, rise: 1, lean: 0, earDrop: 0, tip: [0, 0] },
  idle1: { drop: 0, rise: 1, lean: 0, earDrop: 0, tip: [0, 0] },
  eat: { drop: 2, rise: 0.97, lean: 0, earDrop: 0, tip: [0, 0] },
  sleep: { drop: 5, rise: 0.82, lean: -0.06, earDrop: 3, tip: [-3, 4] },
  happy: { drop: -2, rise: 1.04, lean: 0.1, earDrop: -1, tip: [1, -3] },
  sad: { drop: 4, rise: 0.85, lean: -0.04, earDrop: 4, tip: [-4, 5] },
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light), claw = tone(t.accent), plume = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 52, 84);

  // the wings, raised from the shoulders behind everything, a bar or two across each (wing bars)
  const [wx, wy, wl, ww, lean] = b.wing;
  for (const side of [-1, 1] as const) {
    const at: Pt = [50 + side * wx, wy + pose.drop * 0.4], len = wl * pose.rise, tilt = lean + pose.lean;
    const wing = featherWing(g, plume, at, len, ww, side, tilt);
    if (p.pattern === 3) {
      const P = featherAt(at, len, side, tilt);
      mark(g, t, wing, union(...[0.42, 0.62].map((v): Path => blob([P(ww * 0.02, v), P(ww * 0.86, v), P(ww * 0.86, v + 0.075), P(ww * 0.02, v + 0.075)]))));
    }
  }

  // the short ringed tail up the right side, behind the body
  const [from, via, to] = b.tail, [w0, wm, we] = b.tailW;
  const end: Pt = [to[0] + pose.tip[0], to[1] + pose.tip[1]];
  const tailShape = tailPath(from, via, end, w0, wm, we);
  const tailLit = { x: end[0] - 12, y: end[1] + 6, r: 50 };
  tail(g, fur, tailShape, tailLit);
  tailBands(g, claw, tailShape, { from, via, to: end, at: b.rings, w: 4.6, across: wm + 4, level: true }, tailLit);
  if (p.pattern === 1) mark(g, t, tailShape, bandsPath({ from, via, to: end, at: b.more, w: 3.4, across: wm + 1, level: true }));

  // the body and its light belly, the legs (Adult) and the clawed feet
  const [bt, bb, bw, fat] = b.body, [lt, lb, lw] = b.belly;
  const bodyShape = eggPath(50, bt + pose.drop * 0.4, bb, bw, fat);
  body(g, bodyShape, fur, { x: 36, y: bt + 10, r: 56 });
  const [fx, fw, fh] = b.feet;
  for (const side of [-1, 1]) {
    if (b.leg) limb(g, fur, [50 + side * b.leg[0], b.leg[1]], [50 + side * b.leg[0], 91], 12, 11);
  }
  patch(g, eggPath(50, lt + pose.drop * 0.4, lb, lw, 0.1), pale, { x: 44, y: lt + 6, r: 34 });
  for (const side of [-1, 1]) toes(g, claw, 50 + side * fx, 99.3, fw, fh);
  if (p.pattern === 2) {
    const [mt, md, mw] = b.mane;
    mark(g, t, bodyShape, ruffPath(hx - mw, hx + mw, hy + mt, hy + mt + md, 4));
  }

  // round ears lined in the light colour, then the head and its light face
  const [ex, ey, er] = b.ear;
  for (const side of [-1, 1]) {
    const x = hx - side * ex + side * pose.earDrop * 0.6, y = hy + ey + pose.earDrop;
    body(g, oval(x, y, er, er * 0.94), fur, { x: x - er * 0.4, y: y - er * 0.5, r: er * 1.6 });
    patch(g, oval(x + side * 0.5, y + er * 0.12, er * 0.62, er * 0.58), pale, { x: x - 2, y: y - 2, r: er });
  }
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [cx, cy, crx, cry] = b.cheek, [my, mrx, mry] = b.muzzle, [bx, by, br] = b.brow;
  const light = union(oval(hx - cx, hy + cy, crx, cry, 0.3), oval(hx + cx, hy + cy, crx, cry, -0.3), oval(hx, hy + my, mrx, mry));
  const brows = union(oval(hx - bx, hy + by, br * 1.25, br * 0.8, 0.2), oval(hx + bx, hy + by, br * 1.25, br * 0.8, -0.2));
  head(g, headShape, fur, { x: hx - 16, y: hy - 16, r: 54 }, [hx - 14, hy - 15, 8, 3.6], [
    { shape: light, c: pale, lit: { x: hx - 12, y: hy + 4, r: 34 } }, { shape: brows, c: pale, lit: { x: hx - 8, y: hy - 12, r: 20 } },
  ]);

  // the face; blush in the fur's own colour, on the light cheeks
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, { ...t, accent: t.main }, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.05, b.eyeR * 0.6);
  nose(g, t, hx, hy + b.noseY, b.noseW);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const RUSTGRIFF: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
