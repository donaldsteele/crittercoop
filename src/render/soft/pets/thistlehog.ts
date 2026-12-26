import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  body, capsule, cheeks, crownAnchors, eggPath, eyes, faceMask, faceOf, frameOf, groundShadow, head, leaf, mark, mouth, nose,
  oval, patch, paw, quillPath, spikes, spines, tailPath, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies, type SpineRing,
} from '../softPet';

// Art, not frozen: the thistlehog (soft art, phase 2), a hedgehog and mossling hybrid redrawn by hand from the old
// sheets (art/sprites/thistlehog.txt and art/sprites/adult/thistlehog.txt): the hedgehog's round, spiky ball facing
// us, its spines in the main colour streaked with the accent, a light face and belly in one shape down its front,
// small eyes and a big nose, little light feet; and, sprouted from the mossling, a curled fern sprout in the accent
// at each top corner and on top a thistle: a cup of spiny bracts in the accent holding a brush of the extra colour.
// The Adult is the same thistlehog grown: rounder, with a long leaf rising out from each side of its head over little
// light ears, and a bigger, wider thistle. The thistle bursts open when happy and the leaves droop when sleepy or
// sad. Patterns: flower tips (the brush's top and the leaves' tips), belly (a patch low on the belly), lichen (little
// marks over the spines).

interface Build {
  coat: SpineRing;
  /** The head (a solid oval): centre, radii; the fringe of spines behind it (count, length). */
  hx: number; hy: number; hrx: number; hry: number; quills: number; quillLen: number;
  /** The light face: y offset, gap, radii of its two cheeks; its chin (y offset, rx, ry). */
  face: readonly [number, number, number, number]; chin: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number; noseY: number; noseW: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  belly: readonly [number, number, number]; feetX: number; foot: Pt;
  /** The thistle: its foot (y offset from the head centre), its width and height. */
  thistle: readonly [number, number, number];
  /** Leaves (left; the right mirrors): base and tip (offsets from the head centre), width, bend; with a coil's radius,
   *  a fern sprout instead: a stem rising toward the tip and hooking out and down by the bend, curled up at its end. */
  leaves: readonly (readonly [Pt, Pt, number, number, number])[];
  /** Ears (Adult): x and y offsets from the head centre (left), radius. */
  ear: readonly [number, number, number] | null;
  lichen: readonly Pt[]; patchY: number;
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    coat: { cx: 50, cy: 61, rx: 44, ry: 32, n: 22, len: 7, a0: Math.PI * 0.72, a1: Math.PI * 2.28 },
    hx: 50, hy: 47, hrx: 33, hry: 22, quills: 9, quillLen: 7,
    face: [3, 17, 14.5, 14], chin: [9, 22, 11],
    eyeY: -1, eyeGap: 22, eyeR: 4.6, noseY: 7, noseW: 7.4, mouthY: 11.5, mouthW: 6.4,
    blushY: 7, blushGap: 34,
    belly: [56, 96.5, 46], feetX: 27, foot: [9, 3.6],
    thistle: [-17, 20, 17],
    leaves: [[[-27, -13], [-31, -47], 7, 11, 4.6]],
    ear: null,
    lichen: [[17, 58], [83, 60], [13, 74], [87, 76], [20, 86], [80, 88]], patchY: 86,
    crown: [-18.5, 35], neck: [24, 28],
  },
  adult: {
    coat: { cx: 50, cy: 62, rx: 38, ry: 32, n: 22, len: 7.5, a0: Math.PI * 0.66, a1: Math.PI * 2.34 },
    hx: 50, hy: 45, hrx: 27, hry: 19, quills: 9, quillLen: 7,
    face: [4, 12.5, 11, 12], chin: [9.5, 17.5, 10.5],
    eyeY: 1.5, eyeGap: 18, eyeR: 4, noseY: 9.5, noseW: 6.4, mouthY: 13.5, mouthW: 5.6,
    blushY: 9.5, blushGap: 29,
    belly: [56, 96.5, 35], feetX: 15, foot: [8, 3.3],
    thistle: [-15, 28, 15],
    leaves: [[[-21, -14], [-45, -40], 11, 0.14, 0]],
    ear: [-22, -14, 5],
    lichen: [[17, 50], [84, 54], [13, 66], [88, 70], [19, 82], [81, 84]], patchY: 85,
    crown: [-16, 29], neck: [22, 26],
  },
};

/** Each pose: how far the head drops, how long the spines stand, the thistle's size, the leaves' droop (radians). */
interface Pose { drop: number; len: number; bloom: number; droop: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, len: 1, bloom: 1, droop: 0 },
  idle1: { drop: 0, len: 1, bloom: 1, droop: 0 },
  eat: { drop: 1.5, len: 1, bloom: 1, droop: 0.04 },
  sleep: { drop: 4, len: 0.82, bloom: 0.86, droop: 0.2 },
  happy: { drop: -2, len: 1.1, bloom: 1.14, droop: -0.1 },
  sad: { drop: 3, len: 0.86, bloom: 0.88, droop: 0.3 },
};

/** `p` turned `a` radians about `o` (clockwise on screen). */
const turned = ([x, y]: Pt, [ox, oy]: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a);
  return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c];
};

/** A short mark of lichen at (x, y): a little chevron. */
const fleck = (x: number, y: number): Path => union(capsule([x - 2.4, y + 1.4], [x, y - 1], 1.7), capsule([x, y - 1], [x + 2.4, y + 1.4], 1.7));

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const coatTone = tone(t.main), pale = tone(t.light), green = tone(t.accent), bloom = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 84);

  // the spines behind, round the back and sides
  const coat: SpineRing = { ...b.coat, len: b.coat.len * pose.len };
  const coatShape = spines(g, coatTone, coat, t.accent);
  if (p.pattern === 3) mark(g, t, coatShape, union(...b.lichen.map(([x, y]) => fleck(x, y))));

  // the leaves out of the top corners, the ears (Adult), the fringe of spines behind the head
  const leaves: Path[] = [], tips: Path[] = [];
  for (const side of [1, -1]) for (const [[bx, by], [ex, ey], w, bend, coil] of b.leaves) {
    const base: Pt = [hx + side * bx, hy + by], tip = turned([hx + side * ex, hy + ey], base, -side * pose.droop);
    if (coil) {
      const out = -side, lit = { x: tip[0] - 3, y: tip[1] + 6, r: 40 };
      const end = turned([hx + side * ex - out * -bend * 0.7, hy + ey + bend], base, -side * pose.droop);
      const stem = tailPath(base, tip, end, w, w * 0.8, w * 0.7), ball = oval(end[0], end[1], coil, coil);
      body(g, stem, green, lit);
      body(g, ball, green, lit);
      body(g, oval(end[0] - out * coil * 0.2, end[1] - coil * 0.25, coil * 0.5, coil * 0.5), green, lit);
      leaves.push(union(stem, ball));
      tips.push(ball);
      continue;
    }
    leaves.push(leaf(g, green, base, tip, w, side * bend));
    // the leaf's tip, cut off across it by a soft curve
    const dx = tip[0] - base[0], dy = tip[1] - base[1], k = w * 0.55 / Math.hypot(dx, dy);
    tips.push((h) => { h.moveTo(...tip); h.lineTo(base[0] + dx * 0.66 - dy * k, base[1] + dy * 0.66 + dx * k); h.quadraticCurveTo(base[0] + dx * 0.5, base[1] + dy * 0.5, base[0] + dx * 0.66 + dy * k, base[1] + dy * 0.66 - dx * k); h.closePath(); });
  }
  if (b.ear) {
    const [ex, ey, er] = b.ear;
    for (const side of [-1, 1]) body(g, oval(hx + side * ex, hy + ey, er, er * 0.9, -side * 0.4), pale, { x: hx + side * ex - er * 0.4, y: hy + ey - er * 0.5, r: er * 1.6 });
  }
  const ring: SpineRing = { cx: hx, cy: hy, rx: b.hrx, ry: b.hry, n: b.quills, len: b.quillLen * pose.len, a0: Math.PI * 0.95, a1: Math.PI * 2.05 };
  spines(g, coatTone, ring, t.accent);

  // the thistle on top: its brush of the extra colour, then the cup of bracts holding it
  const [ty, tw0, th0] = b.thistle, tw = tw0 * pose.bloom, th = th0 * pose.bloom;
  const cx = hx + pose.droop * 3, foot = hy + ty, rim = foot - th * 0.48;
  const tufts = spikes(g, bloom, [cx - tw * 0.42, rim - th * 0.12], [cx, rim - th * 0.74], [cx + tw * 0.42, rim - th * 0.12], 7, th * 0.3);
  const core = oval(cx, rim - th * 0.14, tw * 0.44, th * 0.24);
  body(g, core, bloom, { x: cx - tw * 0.2, y: rim - th * 0.4, r: tw * 0.6 });
  body(g, eggPath(cx, rim - 2, foot + 2, tw * 0.62, -0.3), green, { x: cx - tw * 0.2, y: rim, r: tw * 0.7 });
  spikes(g, green, [cx - tw * 0.36, rim + 1], [cx, rim + th * 0.1], [cx + tw * 0.36, rim + 1], 5, th * 0.2);
  if (p.pattern === 1) {
    mark(g, t, union(tufts, core), tufts);
    mark(g, t, union(...leaves), union(...tips));
  }

  // the head: a solid dome streaked with rows of spines down to the light face
  const [fy, gap, frx, fry] = b.face, [cy, crx, cry] = b.chin;
  const light = union(faceMask(hx, hy + fy, gap, frx, fry), oval(hx, hy + cy, crx, cry));
  head(g, oval(hx, hy, b.hrx, b.hry), coatTone, { x: hx - 14, y: hy - 16, r: 50 }, null, [
    { shape: quillPath(ring, 2), c: green, lit: { x: hx - 12, y: hy - 18, r: 40 } },
    { shape: light, c: pale, lit: { x: hx - 8, y: hy, r: 30 } },
  ]);

  // the belly laid over the chin, so face and belly are one light shape; the feet
  const [lt, lb, lw] = b.belly;
  const belly = eggPath(50, lt + pose.drop, lb, lw, 0.1);
  patch(g, belly, pale, { x: 42, y: lt + 10, r: 42 });
  if (p.pattern === 2) mark(g, t, belly, oval(50, b.patchY, lw * 0.32, 6.5));
  for (const side of [-1, 1]) paw(g, pale, 50 + side * b.feetX, 99 - b.foot[1] - 1, b.foot[0], b.foot[1]);

  // the face: small eyes, a big nose
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.05, b.eyeR * 0.6);
  nose(g, t, hx, hy + b.noseY, b.noseW);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const THISTLEHOG: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
