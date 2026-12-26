import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  blob, body, capPath, capsule, cheeks, clipToBody, clover, crownAnchors, eggPath, eyes, faceOf, frameOf, gill,
  groundShadow, head, limb, mark, mouth, oval, patch, paw, tail, tailPath, tone, tuft, turned, union, type Path,
  type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the bogalotl (soft art, phase 2), an axolotl and mossling hybrid redrawn by hand from the old sheets
// (art/sprites/bogalotl.txt and art/sprites/adult/bogalotl.txt): the axolotl, sitting, in the main colour (a wide, soft
// head, three gills a side fanning out in the accent, small wide-set eyes and a wide smile, a light belly, little arms
// held out and feet splayed); and the mossling's bog: a crown of moss in the accent across the top of its head, its
// bumpy edge running down into the gills, and a toadstool growing from it, a little to its right, its cap in the extra
// colour spotted with the light colour on a light stem. The Adult is the same bogalotl grown, taller, a bigger
// toadstool, a tail rising up its right side, its tip in the accent. The gills perk up when happy and droop when
// sleepy or sad, the toadstool nodding with them. Patterns: clover (four-leaf clovers on its head and arms), gill tips,
// sprouts (tufts of grass on its head and sides).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Each gill (left; the right mirrors): base and tip, offsets from the head centre. */
  gills: readonly (readonly [Pt, Pt])[]; gillW: number;
  /** The moss: the lumps of its lower edge (x and y offsets, rx, ry; mirrored too), the top of the head it covers. */
  moss: readonly (readonly [number, number, number, number])[];
  /** The toadstool: the cap's centre x offset, top and rim (offsets), width; the stem's width. */
  cap: readonly [number, number, number, number]; stem: number;
  spots: readonly (readonly [number, number, number])[];
  eyeY: number; eyeGap: number; eyeR: number;
  /** The mouth: where, how wide its long smile at rest is, how wide the others. */
  mouthY: number; smileW: number; mouthW: number;
  blushY: number; blushGap: number;
  body: readonly [number, number, number]; belly: readonly [number, number, number];
  /** Arms: shoulder (x offset, y) and hand (x offset, y), widths. Legs the same, then the feet. */
  arm: readonly [number, number, number, number, number, number];
  leg: readonly [number, number, number, number, number, number]; foot: Pt;
  tail: readonly [Pt, Pt, Pt] | null;
  /** The clovers (x offset, y, r) and the tufts (x offset, y, height); on the head those at y below 0 (offsets). */
  clovers: readonly (readonly [number, number, number])[]; tufts: readonly (readonly [number, number, number])[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 45,
    head: [[0, -21], [20, -20], [30, -12], [33, 2], [29, 14], [16, 20], [0, 21.5], [-16, 20], [-29, 14], [-33, 2], [-30, -12], [-20, -20]],
    gills: [[[-23, -12], [-42, -30]], [[-28, -1], [-50, -4]], [[-26, 9], [-47, 15]]], gillW: 6.2,
    moss: [[-27, -10, 7.5, 7.5], [-17, -16.5, 7, 5], [-5.5, -19, 7, 4], [6, -18.5, 7, 4]],
    cap: [5, -40, -26.5, 38], stem: 8.5,
    spots: [[-8, -36, 3], [5, -38, 2.6], [14, -32.5, 2.4], [-3, -31, 2.2]],
    eyeY: 0, eyeGap: 34, eyeR: 4.6,
    mouthY: 7, smileW: 32, mouthW: 13,
    blushY: 7.5, blushGap: 50,
    body: [56, 97.5, 50], belly: [64, 95.5, 28],
    arm: [19, 67, 29, 77, 9, 7.5], leg: [14, 85, 21, 93.5, 10, 8], foot: [7, 3.2],
    tail: null,
    clovers: [[-20, -9, 2.1], [20, -9, 2.1], [-29, 77, 2], [29, 77, 2]],
    tufts: [[-11, -13, 5], [16, -7, 5], [-16, 90, 5], [16, 90, 5]],
    crown: [-18.5, 42], neck: [24, 26],
  },
  adult: {
    hx: 50, hy: 38,
    head: [[0, -19], [19, -18], [28.5, -10.5], [31.5, 2], [28, 12.5], [15.5, 18], [0, 19], [-15.5, 18], [-28, 12.5], [-31.5, 2], [-28.5, -10.5], [-19, -18]],
    gills: [[[-21, -10], [-40, -28]], [[-26, -1], [-47, -4]], [[-24, 8], [-43, 15]]], gillW: 5.4,
    moss: [[-25, -9, 7, 7], [-15.5, -15, 6.5, 4.6], [-5, -17, 6.5, 3.8], [5.5, -16.6, 6.5, 3.8]],
    cap: [5, -38, -22.5, 44], stem: 9,
    spots: [[-10, -34, 3.2], [4, -36, 2.8], [15, -30, 2.6], [-2, -28.5, 2.4]],
    eyeY: -0.5, eyeGap: 32, eyeR: 4.1,
    mouthY: 6.5, smileW: 29, mouthW: 12,
    blushY: 7, blushGap: 45,
    body: [50, 97.5, 44], belly: [58, 95.5, 25],
    arm: [17, 62, 26, 73, 8.5, 7], leg: [13, 84, 19, 93.5, 9.5, 7.5], foot: [6.4, 3],
    tail: [[66, 90.5], [92, 92], [88, 60]],
    clovers: [[-19, -8, 1.9], [19, -8, 1.9], [-26, 73, 1.9], [26, 73, 1.9]],
    tufts: [[-10, -12, 4.6], [15, -6, 4.6], [-14, 89, 4.6], [14, 89, 4.6]],
    crown: [-16.5, 38], neck: [21.5, 24],
  },
};

/** Each pose: how far the head drops, how the gills droop (radians; below 0 they perk up), the toadstool's nod, the tail tip's shift. */
interface Pose { drop: number; droop: number; nod: Pt; tip: Pt }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, droop: 0, nod: [0, 0], tip: [0, 0] },
  idle1: { drop: 0, droop: 0, nod: [0, 0], tip: [0, 0] },
  eat: { drop: 1.5, droop: 0.05, nod: [0, 0.5], tip: [0, 0] },
  sleep: { drop: 4, droop: 0.3, nod: [-2.5, 2], tip: [-3, 10] },
  happy: { drop: -2, droop: -0.16, nod: [0, -2.5], tip: [3, -4] },
  sad: { drop: 3, droop: 0.4, nod: [-3, 2.5], tip: [-4, 12] },
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame, { idle0: { mouth: 'wide' }, idle1: { mouth: 'wide' } });
  const t = p.tones;
  const skin = tone(t.main), pale = tone(t.light), moss = tone(t.accent), toad = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 76);

  // the tail (Adult), rising behind the body on its right, its tip in the accent
  if (b.tail) {
    const [from, via, to] = b.tail;
    const end: Pt = [to[0] + pose.tip[0], to[1] + pose.tip[1]];
    tail(g, skin, tailPath(from, via, end, 10, 14, 9), { x: end[0] - 8, y: end[1] + 8, r: 40 }, { colour: t.accent, at: [end[0] + 1, end[1] - 1], r: 7 });
  }

  // the gills, fanning from behind the head
  const gills: Path[] = [], tips: Path[] = [];
  for (const side of [-1, 1]) for (const [[bx, by], [ex, ey]] of b.gills) {
    const base: Pt = [hx - side * bx, hy + by], tip = turned([hx - side * ex, hy + ey], base, side * pose.droop);
    gills.push(gill(g, moss, base, tip, b.gillW));
    tips.push(oval(base[0] + (tip[0] - base[0]) * 0.9, base[1] + (tip[1] - base[1]) * 0.9, b.gillW * 0.8, b.gillW * 0.8));
  }
  if (p.pattern === 2) mark(g, t, union(...gills), union(...tips));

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
  const [ax0, ay0, ax1, ay1, aw0, aw1] = b.arm, arms: Path[] = [];
  for (const side of [-1, 1]) {
    arms.push(limb(g, skin, [hx + side * ax0, ay0], [hx + side * ax1, ay1], aw0, aw1));
    paw(g, skin, hx + side * (ax1 + 1), ay1 + 2, aw1 * 0.62, aw1 * 0.5);
  }

  // the toadstool's stem behind the head, growing out of the moss
  const [cx, ct, cr, cw] = b.cap, tx = hx + cx + pose.nod[0], ty = pose.nod[1];
  body(g, capsule([tx, hy + cr + ty], [hx + cx * 0.6, hy + b.head[0]![1] + 6], b.stem, b.stem * 1.15), pale, { x: tx - 3, y: hy + cr, r: 14 });

  // the head under its crown of moss
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const lumps = b.moss.flatMap(([x, y, rx, ry]) => [oval(hx + x, hy + y, rx, ry), oval(hx - x, hy + y, rx, ry)]);
  const crownMoss = union((h) => h.rect(hx - 40, hy - 30, 80, 10), ...lumps);
  head(g, headShape, skin, { x: hx - 16, y: hy - 14, r: 50 }, null, [{ shape: crownMoss, c: moss, lit: { x: hx - 18, y: hy - 20, r: 40 } }]);

  // the toadstool's cap, spotted
  const capShape = capPath(tx, hy + ct + ty, hy + cr + ty, cw, 1.6);
  body(g, capShape, toad, { x: tx - cw * 0.3, y: hy + ct + ty + 2, r: cw * 0.8 });
  clipToBody(g, capShape, () => {
    for (const [x, y, r] of b.spots) patch(g, oval(tx + x, hy + y + ty, r * 1.15, r), pale, { x: tx + x - r * 0.4, y: hy + y + ty - r * 0.5, r: r * 1.6 });
  });

  // the patterns on its skin: those on the head drop with it
  const skinAll = union(headShape, bodyShape, ...arms);
  const at = (x: number, y: number): Pt => (y < 0 ? [hx + x, hy + y] : [hx + x, y]);
  if (p.pattern === 1) mark(g, t, skinAll, union(...b.clovers.map(([x, y, r]) => clover(...at(x, y), r))));
  if (p.pattern === 3) mark(g, t, skinAll, union(...b.tufts.map(([x, y, h]) => tuft(...at(x, y), h))));

  // the face: small wide-set eyes, a long smile at rest
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.1, b.eyeR * 0.62);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, face.mouth === 'wide' ? b.smileW : face.mouth === 'open' ? b.mouthW * 0.6 : b.mouthW);
}

export const BOGALOTL: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
