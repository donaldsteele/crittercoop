import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  beak, blob, body, capsule, cheeks, eggPath, eyes, faceMask, faceOf, frameOf, groundShadow, head, limb, mark, oval,
  patch, tailPath, toes, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the penguin (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/penguin.txt and
// art/sprites/adult/penguin.txt): a round bean of a bird in the main colour, a light face mask (two eye patches with a
// point of the main colour between them) running down into a light belly, a little accent beak, flippers out at its
// sides and flat accent feet. The Baby is nearly one bean; the Adult is taller, its head narrower than its body, with
// long flippers and a plume in the extra colour sweeping out from above each eye. Patterns: crest (marks over the
// eyes, on the crown), bib (a patch on the chest), flipper tips.

interface Build {
  /** The head: centre, radii. */
  hx: number; hy: number; hrx: number; hry: number;
  /** The face mask: y offset, eye-patch gap, radii; the cheeks' patch below them (y offset, rx, ry). */
  mask: readonly [number, number, number, number]; jaw: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  beak: readonly [number, number, number];
  blushY: number; blushGap: number;
  body: readonly [number, number, number, number]; belly: readonly [number, number, number];
  /** Flippers: shoulder (x offset, y), the tip (x offset, y), widths. */
  flipper: readonly [number, number, number, number, number, number];
  feetX: number; feet: Pt;
  /** The plume over each eye (Adult): from, via, to as x offsets and y offsets from the head centre (the left; the right mirrors), widths. */
  plume: readonly [Pt, Pt, Pt, number, number, number] | null;
  crest: readonly [number, number, number];
  bib: readonly [number, number, number, number];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 38, hrx: 35, hry: 30,
    mask: [3, 23, 13.5, 13], jaw: [15, 25, 13],
    eyeY: 3, eyeGap: 23, eyeR: 6,
    beak: [8.5, 9.5, 8.5], blushY: 13, blushGap: 42,
    body: [20, 97.5, 78, 0.14], belly: [49, 96, 54],
    flipper: [33, 53, 40, 71, 14, 10],
    feetX: 13, feet: [15, 5.2],
    plume: null,
    crest: [-9, 9, 3],
    bib: [40, 60, 58, 80],
    crown: [-27.5, 28], neck: [32, 34],
  },
  adult: {
    hx: 50, hy: 31, hrx: 27, hry: 23.5,
    mask: [2.5, 19, 11, 10.5], jaw: [12, 21, 11],
    eyeY: 2.5, eyeGap: 19, eyeR: 4.9,
    beak: [7, 8, 7.5], blushY: 10.5, blushGap: 34,
    body: [24, 97.5, 72, 0.2], belly: [40, 96, 48],
    flipper: [30, 48, 40, 79, 14, 10],
    feetX: 12, feet: [14, 4.8],
    plume: [[-11, -6], [-27, -4], [-35, -11], 3.2, 4.6, 2.4],
    crest: [-7.5, 7.5, 2.6],
    bib: [41, 56, 59, 74],
    crown: [-21, 24], neck: [25.5, 30],
  },
};

/** Each pose: how far the head drops, where the flipper tips move to (x, y shift), the plumes' lift. */
interface Pose { drop: number; flip: Pt; plume: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, flip: [0, 0], plume: 0 },
  idle1: { drop: 0, flip: [0, 0], plume: 0 },
  eat: { drop: 1.5, flip: [1, -2], plume: 0 },
  sleep: { drop: 4, flip: [-4, 5], plume: 4 },
  happy: { drop: -2, flip: [5, -20], plume: -3 },
  sad: { drop: 3, flip: [-6, 7], plume: 7 },
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const coat = tone(t.main), pale = tone(t.light), bill = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 80);

  // the flippers, behind the body's sides
  const [fx, fy, tx, ty, w0, w1] = b.flipper;
  const flippers: Path[] = [];
  for (const side of [-1, 1]) {
    const root: Pt = [hx + side * fx, fy], tip: Pt = [hx + side * (tx + pose.flip[0]), ty + pose.flip[1]];
    flippers.push(limb(g, coat, root, tip, w0, w1));
    // the tip: the flipper's last third
    if (p.pattern === 3) mark(g, t, flippers.at(-1)!, capsule([root[0] + (tip[0] - root[0]) * 0.66, root[1] + (tip[1] - root[1]) * 0.66], tip, (w0 + (w1 - w0) * 0.66) * 0.98, w1 * 0.98));
  }

  // the body, its light belly, the feet
  const [bt, bb, bw, fat] = b.body, [lt, lb, lw] = b.belly;
  body(g, eggPath(50, bt, bb, bw, fat), coat, { x: 34, y: bt + 14, r: 70 });
  for (const side of [-1, 1]) toes(g, bill, hx + side * b.feetX, 99.3, b.feet[0], b.feet[1]);

  // the head, its face mask (two eye patches with a point of the coat between them, down into the cheeks)
  const headShape = oval(hx, hy, b.hrx, b.hry);
  const [my, gap, rx, ry] = b.mask, [jy, jrx, jry] = b.jaw;
  const mask = union(faceMask(hx, hy + my, gap, rx, ry), oval(hx, hy + jy, jrx, jry));
  head(g, headShape, coat, { x: hx - 14, y: hy - 16, r: 50 }, [hx - 13, hy - 15, 7.5, 3.4], [{ shape: mask, c: pale, lit: { x: hx - 10, y: hy, r: 32 } }]);
  // the belly runs up into the face: laid over the head's chin, so the light is one piece
  const belly = eggPath(50, lt + pose.drop, lb, lw, 0.12);
  patch(g, belly, pale, { x: 42, y: lt + 10, r: 44 });
  if (p.pattern === 2) {
    const [x0, y0, x1, y1] = b.bib;
    mark(g, t, belly, blob([[x0, y0], [x1, y0], [x1 + 1, (y0 + y1) / 2], [x1 - 2, y1], [x0 + 2, y1], [x0 - 1, (y0 + y1) / 2]]));
  }
  if (p.pattern === 1) {
    const [x0, x1, h] = b.crest;
    for (const x of [x0, x1]) mark(g, t, headShape, oval(hx + x, hy + my - ry - h * 0.6, rx * 0.62, h, x < 0 ? 0.25 : -0.25));
  }
  if (b.plume) {
    const [from, via, to, a, m, e] = b.plume;
    for (const side of [-1, 1]) {
      const at = (q: Pt, lift: number): Pt => [hx - side * q[0], hy + q[1] + lift];
      const shape = tailPath(at(from, 0), at(via, pose.plume * 0.4), at(to, pose.plume), a, m, e);
      body(g, shape, tone(t.extra), { x: hx - side * from[0] - 6, y: hy + from[1] - 4, r: 30 });
    }
  }

  // the face
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.9, b.eyeR * 0.52);
  const [by, bw2, bh] = b.beak;
  beak(g, bill, t, hx, hy + by, bw2, bh, face.mouth === 'open' || face.mouth === 'grin');
}

export const PENGUIN: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const hy = b.hy + POSES[frameOf(frame)].drop;
    const [dy, w] = spot === 'head' ? b.crown : b.neck;
    return { x: b.hx, y: hy + dy, w };
  },
};
