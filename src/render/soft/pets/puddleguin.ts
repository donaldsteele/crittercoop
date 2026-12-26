import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import { mix } from '../softKit';
import {
  beak, blob, bubble, capsule, cheeks, clipToBody, eggPath, eyes, faceMask, faceOf, fillIn, frameOf, gloss, groundShadow,
  head, jelly, lerp, mark, oval, patch, squashed, toes, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the puddleguin (soft art, phase 2), a slime and penguin hybrid redrawn by hand from the old sheets
// (art/sprites/puddleguin.txt and art/sprites/adult/puddleguin.txt): the penguin's round bean of a body made of the
// slime's glossy jelly in the main colour, its top drawn up into a drip of a point; the penguin's light face mask (two
// eye patches with a point of the jelly between them) running down into a light belly, a little beak and flat feet in
// the accent, jelly flippers hanging at its sides, a drip swelling at the end of each; and it stands in a puddle of
// itself in the extra colour, wider than it is, glinting. The Adult is the same puddleguin grown: taller, its dome of a
// head narrower than its body, which spreads out at the shoulders, its flippers longer. It squashes when sleepy or sad
// and stretches when happy, flippers up. Patterns: bib (a patch on the chest), bubbles (rings and dots in the jelly),
// flipper tips (each flipper's end and its drip).
//
// As on the slime, its head is the top of its jelly (painted with `head`, where the anchor tests and the hats find it),
// and the whole jelly is painted over it in one piece.

interface Build {
  /** The outline (clockwise from the drip on top), how many of its points the top shares, and the top's lower edge. */
  outline: readonly Pt[]; shared: number; chin: number;
  /** The face mask: centre y, eye-patch gap, radii; the belly: top, bottom, width. */
  mask: readonly [number, number, number, number]; belly: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  beak: readonly [number, number, number];
  blushY: number; blushGap: number;
  /** The left flipper: shoulder, tip, widths (the right mirrors it). */
  flipper: readonly [Pt, Pt, number, number];
  feetX: number; feet: Pt;
  /** The bib (centre, half width, half height), the bubbles (x, y, r, ring), the shine (where, how long). */
  bib: readonly [number, number, number, number];
  bubbles: readonly (readonly [number, number, number, number])[];
  shine: readonly [number, number, number];
  apex: number; crown: number; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    outline: [[50, 0.5], [54.5, 9.5], [66, 10.5], [80, 18], [88, 34], [90.5, 56], [90.5, 78], [86, 94], [14, 94], [9.5, 78], [9.5, 56], [12, 34], [20, 18], [34, 10.5], [45.5, 9.5]],
    shared: 5, chin: 52,
    mask: [38, 30, 13, 13.5], belly: [46, 93, 60],
    eyeY: 37, eyeGap: 31, eyeR: 5.4,
    beak: [40, 11, 10],
    blushY: 47, blushGap: 46,
    flipper: [[19, 55], [5, 76], 15, 11],
    feetX: 14, feet: [15, 5],
    bib: [50, 64, 11, 10],
    bubbles: [[60, 17, 3.2, 1], [74, 25, 2.4, 0], [84, 46, 3, 1], [16, 64, 2.6, 0], [84, 70, 2.4, 0], [19, 82, 3, 1]],
    shine: [27, 22, 16],
    apex: 12, crown: 40, neck: [56, 36],
  },
  adult: {
    outline: [[50, 0], [55, 7.5], [67, 8.5], [77, 15], [81, 28], [81.5, 40], [88, 47], [92, 62], [92, 80], [88, 92], [12, 92], [8, 80], [8, 62], [12, 47], [18.5, 40], [19, 28], [23, 15], [33, 8.5], [45, 7.5]],
    shared: 6, chin: 45,
    mask: [30, 29, 10.5, 11.5], belly: [37, 91, 47],
    eyeY: 30, eyeGap: 30, eyeR: 4.6,
    beak: [33, 9, 8.5],
    blushY: 39, blushGap: 42,
    flipper: [[17, 50], [4, 77], 14, 10],
    feetX: 13, feet: [14, 4.6],
    bib: [50, 54, 9, 8],
    bubbles: [[60, 14, 2.6, 1], [72, 22, 2, 0], [86, 56, 2.6, 1], [14, 62, 2.2, 0], [86, 74, 2, 0], [16, 80, 2.6, 1]],
    shine: [28, 17, 14],
    apex: 10, crown: 38, neck: [48, 40],
  },
};

/** Each pose: how the jelly squashes or stretches (across, up), where the flipper tips move (out, down). */
interface Pose { sx: number; sy: number; flip: Pt }
const POSES: Record<FrameKey, Pose> = {
  idle0: { sx: 1, sy: 1, flip: [0, 0] },
  idle1: { sx: 1, sy: 1, flip: [0, 0] },
  eat: { sx: 1.01, sy: 0.98, flip: [1, -2] },
  sleep: { sx: 1.03, sy: 0.88, flip: [-2, 2] },
  happy: { sx: 0.96, sy: 1.06, flip: [5, -18] },
  sad: { sx: 1.03, sy: 0.9, flip: [-3, 3] },
};

const FLOOR = 94;

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const P = (q: Pt): Pt => squashed(q, pose.sx, pose.sy, FLOOR);
  const pale = tone(t.light), bill = tone(t.accent);
  const lit = { x: 32, y: P([0, 22])[1], r: 92 };

  groundShadow(g, t, 50, 96);

  // the flippers, jelly, hanging behind its sides, a drip swelling at each end
  const [root, tip, w0, w1] = b.flipper;
  const flippers: Path[] = [], ends: Path[] = [];
  for (const side of [-1, 1]) {
    const m = (q: Pt): Pt => P([50 + side * (q[0] - 50), q[1]]);
    const a = m(root), e = m([tip[0] - pose.flip[0], tip[1] + pose.flip[1]]);
    const bead = oval(e[0], e[1] + w1 * 0.5, w1 * 0.4, w1 * 0.5), shape = union(capsule(a, e, w0, w1), bead);
    jelly(g, shape, t.main, t.shine, { x: a[0] - 4, y: a[1], r: 40 }, e);
    flippers.push(shape);
    ends.push(union(capsule(lerp(a, e, 0.64), e, w0 + (w1 - w0) * 0.64, w1), bead));
  }

  // the top (the head), then the whole jelly over it
  const pts = b.outline.map(P), n = pts.length;
  const whole = blob(pts);
  head(g, blob([...pts.slice(0, b.shared), P([82, b.chin]), P([18, b.chin]), ...pts.slice(n - b.shared + 1)]), tone(t.main), lit, null);
  jelly(g, whole, t.main, t.shine, lit, P([70, FLOOR]));

  // the light face mask, the belly laid over its chin so the light is one piece
  const [my, gap, rx, ry] = b.mask, [lt, lb, lw] = b.belly, [, fy] = P([0, my]);
  const belly = eggPath(50, P([0, lt])[1], P([0, lb])[1], lw * pose.sx, 0.08);
  clipToBody(g, whole, () => {
    patch(g, faceMask(50, fy, gap * pose.sx, rx, ry * pose.sy), pale, { x: 38, y: fy - 4, r: 30 });
    patch(g, belly, pale, { x: 42, y: P([0, lt + 10])[1], r: 46 });
  });
  if (p.pattern === 1) {
    const [bx, by, bw, bh] = b.bib, [, y] = P([0, by]);
    mark(g, t, belly, blob([[bx - bw, y - bh], [bx + bw, y - bh], [bx + bw * 1.08, y + bh * 0.2], [bx + bw * 0.7, y + bh], [bx - bw * 0.7, y + bh], [bx - bw * 1.08, y + bh * 0.2]]));
  }
  if (p.pattern === 2) mark(g, t, union(whole, ...flippers), union(...b.bubbles.map(([x, y, r, ring]) => { const [bx, by] = P([x, y]); return bubble(bx, by, r, ring); })));
  if (p.pattern === 3) mark(g, t, union(...flippers), union(...ends));
  const [sx, sy, sl] = b.shine;
  gloss(g, t.shine, whole, P([sx, sy]), sl);

  // the puddle it stands in, wider than it is, over its foot, glinting; the feet on it
  const puddle = oval(50, 93.8, 47 * pose.sx, 4.2);
  jelly(g, puddle, t.extra, t.shine, { x: 34, y: 90, r: 62 }, [72, 98]);
  fillIn(g, puddle, union(oval(22, 92.6, 5.5, 1.1), oval(80, 94.6, 3.2, 0.8)), mix(t.shine, t.extra, 0.2));
  for (const side of [-1, 1]) toes(g, bill, 50 + side * b.feetX * pose.sx, 94.6, b.feet[0], b.feet[1]);

  // the face
  const [, ey] = P([0, b.eyeY]);
  eyes(g, t, face.eyes, 50, ey, b.eyeGap * pose.sx, b.eyeR);
  cheeks(g, t, 50, P([0, b.blushY])[1], b.blushGap * pose.sx, b.eyeR * 0.9, b.eyeR * 0.52);
  const [by, bw, bh] = b.beak;
  beak(g, bill, t, 50, P([0, by])[1], bw, bh, face.mouth === 'open' || face.mouth === 'grin');
}

export const PUDDLEGUIN: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const pose = POSES[frameOf(frame)];
    const [y, w] = spot === 'head' ? [b.apex, b.crown] : b.neck;
    return { x: 50, y: squashed([50, y], pose.sx, pose.sy, FLOOR)[1], w: w * pose.sx };
  },
};
