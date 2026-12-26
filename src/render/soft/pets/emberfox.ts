import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  blob, body, cheeks, clipToBody, crownAnchors, ear, eyes, faceOf, flame, frameOf, groundShadow, head, limb, mark, mouth,
  nose, oval, patch, paw, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the emberfox (soft art, phase 2), a fox and phoenix hybrid redrawn by hand from the old sheets
// (art/sprites/emberfox.txt and art/sprites/adult/emberfox.txt): the fox, sitting, facing us (tall pointed ears with
// insides in the accent, a light mask over the cheeks and muzzle, a light chest and paws), with the phoenix's fire in
// the extra colour: a flame of a crest between its ears, and for a tail a tall fire up its right side, three tongues
// licking up out of it and a heart of the accent. The Adult is the same fox grown: a smaller head with cheek ruffs on a
// longer body, a taller fire. The fire burns low when sleepy or sad and leaps when happy. Patterns: flame tail (the
// fire's top, its tongues' tips), blaze (a stripe down the forehead), ember dots (on the body, the tail and the head).

/** Where everything sits, per stage. Head points are about the head's centre (hx, hy); body points about x = hx. */
interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Ear base offset from the head centre (left ear; the right mirrors it), tip offset, base width. */
  earBase: Pt; earTip: Pt; earW: number;
  /** The crest: its height above the head's top, its width. */
  crest: Pt;
  eyeY: number; eyeGap: number; eyeR: number;
  /** The light mask: cheek ovals (x offset, y offset, rx, ry, turn) and the muzzle (y offset, rx, ry). */
  cheek: readonly [number, number, number, number, number]; muzzle: readonly [number, number, number];
  noseY: number; noseW: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number; blush: Pt;
  body: readonly Pt[]; chest: readonly Pt[];
  haunch: readonly [number, number, number, number]; hindPaw: readonly [number, number, number, number];
  /** Front legs: x offset, top and bottom, width at the top and at the paw. */
  legX: number; legTop: number; legBottom: number; legW: readonly [number, number]; frontPaw: Pt;
  /** The fire of a tail: its flames (base, tip, width; the first the big one, then a tongue licking up each side of it), its heart. */
  tail: readonly (readonly [Pt, Pt, number])[]; heart: readonly [Pt, Pt, number];
  /** The blaze: its width at the top, how far it widens over the nose. Ember dots (x, y, r); those above y 60 are on the head. */
  blaze: Pt; embers: readonly (readonly [number, number, number])[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 43, hy: 40,
    head: [[0, -24], [20, -21.5], [30, -10], [33.5, 6], [35.5, 13], [24, 19.5], [0, 24.5], [-24, 19.5], [-35.5, 13], [-33.5, 6], [-30, -10], [-20, -21.5]],
    earBase: [-16, -15], earTip: [-27, -39], earW: 25, crest: [20, 15],
    eyeY: 1.5, eyeGap: 27, eyeR: 5.4,
    cheek: [17, 14.5, 17, 9.5, 0.34], muzzle: [16.5, 9.5, 8],
    noseY: 8, noseW: 7.5, mouthY: 12.2, mouthW: 8.4,
    blushY: 10.5, blushGap: 45, blush: [6.2, 3.8],
    body: [[0, 56], [15, 59], [23, 72], [28, 90], [22, 98], [-22, 98], [-28, 90], [-23, 72], [-15, 59]],
    chest: [[0, 60], [11, 64], [12, 78], [0, 88], [-12, 78], [-11, 64]],
    haunch: [19, 88, 11, 9.5], hindPaw: [24, 96.2, 6.6, 2.7],
    legX: 7.2, legTop: 74, legBottom: 92.5, legW: [11, 9], frontPaw: [6.2, 3.6],
    tail: [[[80, 76], [87, 0], 34], [[75, 40], [69, 6], 15], [[94, 42], [102, 9], 14]], heart: [[81, 82], [85, 30], 19],
    blaze: [5.5, 0],
    embers: [[22, 70, 3], [27, 84, 2.6], [63, 79, 2.8], [80, 62, 2.6], [88, 80, 2.4], [26, 25, 2.2], [60, 27, 2.2]],
    crown: [-21.5, 31], neck: [27.5, 34],
  },
  adult: {
    hx: 40, hy: 31,
    head: [[0, -18.5], [16, -16.5], [24, -7], [27, 3], [36.5, 11.5], [34, 15], [27, 14.6], [20, 18], [0, 20.5], [-20, 18], [-27, 14.6], [-34, 15], [-36.5, 11.5], [-27, 3], [-24, -7], [-16, -16.5]],
    earBase: [-13.5, -11], earTip: [-23, -31.5], earW: 21, crest: [16, 13],
    eyeY: 1, eyeGap: 21, eyeR: 4.3,
    cheek: [16.5, 11.5, 20.5, 7.4, 0.3], muzzle: [13, 7, 6.5],
    noseY: 7.2, noseW: 6.2, mouthY: 10.6, mouthW: 7,
    blushY: 8.6, blushGap: 37, blush: [5, 3],
    body: [[0, 45], [16, 49], [25, 66], [31, 90], [24, 98], [-24, 98], [-31, 90], [-25, 66], [-16, 49]],
    chest: [[0, 44], [14, 49], [17, 62], [11, 76], [0, 81], [-11, 76], [-17, 62], [-14, 49]],
    haunch: [20, 86, 11, 12], hindPaw: [26, 96.4, 6.4, 2.6],
    legX: 6.6, legTop: 70, legBottom: 92.8, legW: [10.5, 8], frontPaw: [5.9, 3.4],
    tail: [[[81, 76], [87, 1], 30], [[76, 34], [71, 7], 13], [[94, 38], [102, 13], 12]], heart: [[81, 82], [85, 28], 17],
    blaze: [4, 3],
    embers: [[17, 60, 2.6], [24, 77, 2.4], [62, 72, 2.6], [80, 52, 2.4], [89, 74, 2.2], [24, 18, 2], [56, 19, 2]],
    crown: [-16, 28], neck: [23, 28],
  },
};

/** Each pose: how far the head drops, how the ears turn out (radians) and shorten, how high the fire burns. */
interface Pose { drop: number; earTurn: number; earLen: number; fire: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, earTurn: 0, earLen: 1, fire: 1 },
  idle1: { drop: 0, earTurn: 0, earLen: 1, fire: 1 },
  eat: { drop: 2, earTurn: 0.06, earLen: 1, fire: 0.96 },
  sleep: { drop: 7, earTurn: 0.38, earLen: 0.9, fire: 0.66 },
  happy: { drop: -2, earTurn: -0.08, earLen: 1.04, fire: 1.12 },
  sad: { drop: 4, earTurn: 0.72, earLen: 0.88, fire: 0.72 },
};

/** `p` a way `k` from `a` toward itself: a tongue's tip as the fire burns higher or lower. */
const toward = (a: Pt, p: Pt, k: number): Pt => [a[0] + (p[0] - a[0]) * k, a[1] + (p[1] - a[1]) * k];

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light), fire = tone(t.extra), gold = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;
  const at = (q: readonly Pt[], dy = 0): Pt[] => q.map(([x, y]) => [hx + x, y + dy]);

  groundShadow(g, t, 53, 86);

  // the fire of a tail up the right side: a tongue licking up each side behind the big flame, its heart
  const flames = b.tail.map(([base, tip, w]) => ({ base, end: toward(base, tip, pose.fire), w })).reverse().map((q, i) => (
    { ...q, shape: flame(g, fire, q.base, q.end, q.w, i === 2 ? 0.04 : 0.1 - i * 0.2) }));
  const tailShape = union(...flames.map((q) => q.shape));
  const [hb, ht, hw] = b.heart;
  clipToBody(g, flames[2]!.shape, () => flame(g, gold, hb, toward(hb, ht, 0.4 + pose.fire * 0.6), hw, 0.04));
  if (p.pattern === 1) {
    // the fire's upper part, its tongues' tips, above a soft line across it
    const ends = flames.map((q) => q.end), top = Math.min(...ends.map((e) => e[1])), x0 = Math.min(...ends.map((e) => e[0])) - 9, x1 = Math.max(...ends.map((e) => e[0]));
    const m = flames[2]!, cut = m.end[1] + (m.base[1] - m.end[1]) * 0.4;
    mark(g, t, tailShape, (h) => { h.moveTo(x0, top); h.lineTo(x1, top); h.lineTo(x1, cut + 5); h.quadraticCurveTo((x0 + x1) / 2, cut - 7, x0, cut + 5); h.closePath(); });
  }

  // the body, its haunches, the front legs, the chest and paws
  const bodyShape = blob(at(b.body));
  body(g, bodyShape, fur, { x: hx - 16, y: 58, r: 52 });
  const [kx, ky, krx, kry] = b.haunch;
  for (const side of [-1, 1]) body(g, oval(hx + side * kx, ky, krx, kry), fur, { x: hx + side * kx - 6, y: ky - 7, r: 20 });
  const legs: Path[] = [];
  for (const side of [-1, 1]) legs.push(limb(g, fur, [hx + side * b.legX, b.legTop], [hx + side * b.legX, b.legBottom], b.legW[0], b.legW[1]));
  patch(g, blob(at(b.chest)), pale, { x: hx - 6, y: b.chest[0]![1] + 4, r: 30 });
  const [px, py, prx, pry] = b.hindPaw;
  for (const side of [-1, 1]) {
    paw(g, pale, hx + side * px, py, prx, pry);
    paw(g, pale, hx + side * b.legX, b.legBottom + 2.7, b.frontPaw[0], b.frontPaw[1]);
  }

  // the ears and the crest, then the head over their bases, its light mask
  for (const side of [-1, 1]) {
    const [bx, by] = b.earBase, [ex, ey] = b.earTip;
    const dx = (ex - bx) * pose.earLen, dy = (ey - by) * pose.earLen, a = -pose.earTurn;
    const tip: Pt = [hx - side * (bx + dx * Math.cos(a) - dy * Math.sin(a)), hy + by + dx * Math.sin(a) + dy * Math.cos(a)];
    ear(g, fur, t.accent, [hx - side * bx, hy + by], tip, b.earW);
  }
  const top = hy + b.head[0]![1], [ch, cw] = b.crest;
  flame(g, fire, [hx, top + 3], [hx + 1, top + 3 - (ch + 3) * pose.fire], cw, 0.06, t.accent);
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [cx, cy, crx, cry, turn] = b.cheek, [my, mrx, mry] = b.muzzle;
  const mask = union(oval(hx - cx, hy + cy, crx, cry, turn), oval(hx + cx, hy + cy, crx, cry, -turn), oval(hx, hy + my, mrx, mry));
  head(g, headShape, fur, { x: hx - 14, y: hy - 14, r: 50 }, [hx - 13, top + 9, 7.5, 3.6], [{ shape: mask, c: pale, lit: { x: hx - 12, y: hy + 6, r: 34 } }]);
  if (p.pattern === 2) {
    const [bw, wide] = b.blaze, low = hy + b.noseY - 1.5;
    mark(g, t, headShape, blob([[hx - bw, top - 1], [hx + bw, top - 1], [hx + 1.6 + wide, low - 2], [hx + 1.2 + wide * 0.6, low], [hx - 1.2 - wide * 0.6, low], [hx - 1.6 - wide, low - 2]]));
  }
  if (p.pattern === 3) mark(g, t, union(bodyShape, headShape, tailShape), union(...b.embers.map(([x, y, r]) => oval(x, y < 60 ? y + pose.drop : y, r, r * 0.9))));

  // the face
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.blush[0], b.blush[1]);
  nose(g, t, hx, hy + b.noseY, b.noseW);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const EMBERFOX: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
