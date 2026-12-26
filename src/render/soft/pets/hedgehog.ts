import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  body, cheeks, crownAnchors, eggPath, eyes, faceMask, faceOf, frameOf, groundShadow, head, mark, mouth, nose, oval,
  patch, paw, quillPath, spinePath, spines, tone, union, type PetPaint, type Pt, type SoftSpecies, type SpineRing,
} from '../softPet';

// Art, not frozen: the hedgehog (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/hedgehog.txt and
// art/sprites/adult/hedgehog.txt): a round, spiky ball sitting facing us, its quills in the main colour streaked with
// the accent, all over its back and round its sides, a light face and belly in one keyhole down its front, small eyes,
// a big dark nose, little light feet. The head is a solid dome streaked with rows of quills down to the face, a fringe
// of quills standing up behind it, and the body behind that a second ring of quills, so they lie in layers; the belly
// is laid over the chin, so face and belly are one light shape. The Adult is the same hedgehog grown, rounder, with
// little light ears tucked under its fringe. Patterns: tipped (the quills' tips), belly (a patch low on the belly),
// freckles (cheeks).

interface Build {
  /** The quills behind: a ring round the body. */
  coat: SpineRing;
  /** The head (a solid oval): centre, radii; the fringe of quills behind it (count, length) and the rows streaked on its brow. */
  hx: number; hy: number; hrx: number; hry: number; quills: number; quillLen: number; rows: number;
  /** The light face: y offset, gap, radii of its two cheeks; its chin (y offset, rx, ry), curved as the head's bottom and meeting it. */
  face: readonly [number, number, number, number]; chin: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  noseY: number; noseW: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  /** The belly: top (its top laid over the chin, so it moves with the head), bottom, width. */
  belly: readonly [number, number, number];
  feetX: number; foot: Pt;
  /** Ears (Adult): x and y offsets from the head centre (left; the right mirrors), radius; they peek out under the fringe. */
  ear: readonly [number, number, number] | null;
  freckles: readonly (readonly [number, number, number])[];
  patchY: number;
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    coat: { cx: 50, cy: 63, rx: 38, ry: 29, n: 20, len: 8, a0: Math.PI * 0.68, a1: Math.PI * 2.32 },
    hx: 50, hy: 46, hrx: 31, hry: 23, quills: 9, quillLen: 9, rows: 2,
    face: [7, 17, 14, 14.5], chin: [11, 22, 12],
    eyeY: 4, eyeGap: 21, eyeR: 4.7,
    noseY: 13, noseW: 7.4, mouthY: 17.5, mouthW: 6.4,
    blushY: 13, blushGap: 33,
    belly: [58, 96.5, 44],
    feetX: 13, foot: [7.5, 3.4],
    ear: null,
    freckles: [[-11, 10, 1.4], [11, 10, 1.4], [-14, 13.5, 1.4], [14, 13.5, 1.4], [-9.5, 16, 1.3], [9.5, 16, 1.3]],
    patchY: 87,
    crown: [-20, 31], neck: [25.5, 28],
  },
  adult: {
    coat: { cx: 50, cy: 59, rx: 37, ry: 33, n: 22, len: 7.5, a0: Math.PI * 0.66, a1: Math.PI * 2.34 },
    hx: 50, hy: 39, hrx: 27, hry: 20, quills: 9, quillLen: 8, rows: 2,
    face: [6.5, 14.5, 12, 12.5], chin: [9.5, 19.5, 10.5],
    eyeY: 3.5, eyeGap: 18, eyeR: 4,
    noseY: 11, noseW: 6.4, mouthY: 15, mouthW: 5.6,
    blushY: 11, blushGap: 29,
    belly: [50, 96.5, 42],
    feetX: 12, foot: [7, 3.2],
    ear: [-21.5, -17, 5],
    freckles: [[-9.5, 8.5, 1.2], [9.5, 8.5, 1.2], [-12, 11.5, 1.2], [12, 11.5, 1.2], [-8, 13.5, 1.1], [8, 13.5, 1.1]],
    patchY: 85,
    crown: [-17, 28], neck: [22, 26],
  },
};

/** Each pose: how far the head drops, and how long the quills stand (flat when sleepy or sad, up when happy). */
interface Pose { drop: number; len: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, len: 1 },
  idle1: { drop: 0, len: 1 },
  eat: { drop: 1.5, len: 1 },
  sleep: { drop: 4, len: 0.82 },
  happy: { drop: -2, len: 1.12 },
  sad: { drop: 3, len: 0.86 },
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const quill = tone(t.main), pale = tone(t.light);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 82);

  // the quills behind, round the back and sides
  const coat: SpineRing = { ...b.coat, len: b.coat.len * pose.len };
  const coatShape = spines(g, quill, coat, t.accent);
  if (p.pattern === 1) mark(g, t, coatShape, spinePath(coat, 0.6));

  // the ears (Adult), then the fringe of quills standing behind the head, tucked over them
  if (b.ear) {
    const [ex, ey, er] = b.ear;
    for (const side of [-1, 1]) {
      const x = hx - side * ex, y = hy + ey;
      body(g, oval(x, y, er, er * 0.9, side * 0.4), pale, { x: x - er * 0.4, y: y - er * 0.5, r: er * 1.6 });
    }
  }
  const ring: SpineRing = { cx: hx, cy: hy, rx: b.hrx, ry: b.hry, n: b.quills, len: b.quillLen * pose.len, a0: Math.PI * 0.93, a1: Math.PI * 2.07 };
  const fringe = spines(g, quill, ring, t.accent);
  if (p.pattern === 1) mark(g, t, fringe, spinePath(ring, 0.6));

  // the head: a solid dome, its brow streaked with rows of quills down to the light face (no sheen: quills are not glossy)
  const headShape = oval(hx, hy, b.hrx, b.hry);
  const [fy, gap, frx, fry] = b.face, [cy, crx, cry] = b.chin;
  const light = union(faceMask(hx, hy + fy, gap, frx, fry), oval(hx, hy + cy, crx, cry));
  head(g, headShape, quill, { x: hx - 14, y: hy - 16, r: 50 }, null, [
    { shape: quillPath(ring, b.rows), c: tone(t.accent), lit: { x: hx - 12, y: hy - 18, r: 40 } },
    { shape: light, c: pale, lit: { x: hx - 8, y: hy, r: 30 } },
  ]);

  // the belly laid over the chin, so face and belly are one light shape; the feet
  const [lt, lb, lw] = b.belly;
  const belly = eggPath(50, lt + pose.drop, lb, lw, 0.1);
  patch(g, belly, pale, { x: 42, y: lt + 10, r: 42 });
  if (p.pattern === 2) mark(g, t, belly, oval(50, b.patchY, lw * 0.3, 6.5));
  for (const side of [-1, 1]) paw(g, pale, 50 + side * b.feetX, 99 - b.foot[1] - 1, b.foot[0], b.foot[1]);
  if (p.pattern === 3) for (const [x, y, r] of b.freckles) mark(g, t, union(light, belly), oval(hx + x, hy + y, r, r));

  // the face: small eyes, a big dark nose
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.05, b.eyeR * 0.6);
  nose(g, t, hx, hy + b.noseY, b.noseW);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const HEDGEHOG: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
