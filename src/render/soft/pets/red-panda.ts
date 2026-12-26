import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  bandsPath, blob, body, cheeks, eggPath, eyes, faceOf, frameOf, groundShadow, head, limb, mark, mouth, nose, oval,
  patch, paw, tail, tailBands, tailPath, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the red panda (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/red-panda.txt and
// art/sprites/adult/red-panda.txt): sitting, facing us, a big round head with round ears (light rims, dark insides in
// the accent), a light face (fluffy cheeks, a muzzle, a spot over each eye, the fur running down between them from the
// eyes like tear marks), its chest, belly and legs dark in the accent, and a big bushy tail up its right side with rings
// in the extra colour. The Adult is the same panda grown: a longer body, arms in the main colour down its sides ending in
// dark paws, a rounder tail. Patterns: mask (patches round the eyes), ringtail (more rings on the tail), socks (the paws).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Ears: centre offset (left; the right mirrors) and radius. */
  ear: readonly [number, number, number];
  /** The light face: cheek puffs (x and y offset, rx, ry), muzzle (y offset, rx, ry), brow spots (x, y offset, r). */
  cheek: readonly [number, number, number, number]; muzzle: readonly [number, number, number]; brow: readonly [number, number, number];
  eyeY: number; eyeGap: number; eyeR: number;
  noseY: number; noseW: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number;
  body: readonly [number, number, number]; chest: readonly Pt[];
  /** Legs (dark): x offset, top, bottom, widths; paws (rx, ry). Arms (Adult, main): x offset, top, bottom, widths. */
  leg: readonly [number, number, number, number, number]; paw: Pt;
  arm: readonly [number, number, number, number, number] | null;
  tail: readonly [Pt, Pt, Pt]; tailW: readonly [number, number, number];
  rings: readonly number[]; more: readonly number[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 43, hy: 33,
    head: [[0, -25], [21, -23], [32, -12], [36, 4], [31, 16], [17, 23.5], [0, 25.5], [-17, 23.5], [-31, 16], [-36, 4], [-32, -12], [-21, -23]],
    ear: [-25, -20, 10.5],
    cheek: [23, 10.5, 12.5, 10.5], muzzle: [11.5, 8.6, 7.6], brow: [11, -9, 3.4],
    eyeY: -1, eyeGap: 26, eyeR: 5.3,
    noseY: 6.5, noseW: 6.6, mouthY: 10.6, mouthW: 7.6,
    blushY: 8.5, blushGap: 46,
    body: [50, 97.5, 56], chest: [[43, 56], [54, 60], [57, 76], [53, 90], [33, 90], [29, 76], [32, 60]],
    leg: [7.5, 74, 92.6, 11, 9.5], paw: [6.6, 3.6],
    arm: null,
    tail: [[72, 86], [98, 76], [86, 36]], tailW: [19, 26, 22],
    rings: [0.26, 0.46, 0.66, 0.86], more: [0.36, 0.56, 0.76],
    crown: [-22.5, 38], neck: [27.5, 30],
  },
  adult: {
    hx: 41, hy: 27,
    head: [[0, -21], [18, -19.5], [27.5, -10], [30, 3], [26, 13], [14, 19.5], [0, 21], [-14, 19.5], [-26, 13], [-30, 3], [-27.5, -10], [-18, -19.5]],
    ear: [-21, -16.5, 8.6],
    cheek: [19.5, 9, 10.5, 8.8], muzzle: [9.5, 7.2, 6.4], brow: [9.5, -7.5, 2.8],
    eyeY: -1, eyeGap: 22, eyeR: 4.5,
    noseY: 5.5, noseW: 5.6, mouthY: 9, mouthW: 6.4,
    blushY: 7, blushGap: 39,
    body: [42, 97.5, 56], chest: [[41, 47], [52, 51], [55, 70], [53, 96], [29, 96], [27, 70], [30, 51]],
    leg: [6, 82, 93, 10, 9], paw: [6, 3.4],
    arm: [19.5, 56, 93, 11.5, 9.5],
    tail: [[70, 86], [98, 76], [87, 34]], tailW: [20, 29, 25],
    rings: [0.26, 0.46, 0.66, 0.86], more: [0.36, 0.56, 0.76],
    crown: [-18.5, 34], neck: [23, 26],
  },
};

/** Each pose: how far the head drops, the ears' droop (out and down), the tail tip's shift. */
interface Pose { drop: number; earDrop: number; tip: Pt }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, earDrop: 0, tip: [0, 0] },
  idle1: { drop: 0, earDrop: 0, tip: [0, 0] },
  eat: { drop: 2, earDrop: 0, tip: [0, 0] },
  sleep: { drop: 6, earDrop: 3, tip: [-6, 12] },
  happy: { drop: -2, earDrop: -1, tip: [1, -4] },
  sad: { drop: 4, earDrop: 5, tip: [-8, 14] },
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light), deep = tone(t.accent);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 52, 84);

  // the bushy tail, up the right side behind the body, ringed in the extra colour
  const [from, via, to] = b.tail, [w0, wm, we] = b.tailW;
  const end: Pt = [to[0] + pose.tip[0], to[1] + pose.tip[1]];
  const tailShape = tailPath(from, via, end, w0, wm, we);
  const tailLit = { x: end[0] - 12, y: end[1] + 6, r: 60 };
  tail(g, fur, tailShape, tailLit);
  tailBands(g, tone(t.extra), tailShape, from, via, end, b.rings, 6.5, tailLit, wm + 4, true);
  if (p.pattern === 2) mark(g, t, tailShape, bandsPath(from, via, end, b.more, 4.5, wm + 1, true));

  // the body, its dark chest and legs; the Adult's arms down its sides
  const [bt, bb, bw] = b.body;
  body(g, eggPath(hx + 2, bt, bb, bw, 0.18), fur, { x: hx - 14, y: bt + 10, r: 54 });
  patch(g, blob(b.chest), deep, { x: hx - 6, y: bt + 8, r: 36 });
  const [lx, lt, lb, lw0, lw1] = b.leg;
  const paws: Path[] = [];
  for (const side of [-1, 1]) {
    const x = hx + side * lx;
    limb(g, deep, [x, lt], [x, lb], lw0, lw1);
    paws.push(paw(g, deep, x, lb + 2.6, b.paw[0], b.paw[1]));
  }
  if (b.arm) {
    const [ax, at, ab, aw0, aw1] = b.arm;
    for (const side of [-1, 1]) {
      const x = hx + side * ax;
      limb(g, fur, [x, at], [x + side * 1.5, ab - 3], aw0, aw1);
      paws.push(paw(g, deep, x + side * 1.5, ab + 0.6, b.paw[0] * 1.05, b.paw[1]));
    }
  }
  if (p.pattern === 3) mark(g, t, union(...paws), blob([[hx - 30, 88], [hx + 30, 88], [hx + 30, 99], [hx - 30, 99]]));

  // round ears, light rims, dark insides; then the head and its light face
  const [ex, ey, er] = b.ear;
  for (const side of [-1, 1]) {
    const x = hx - side * ex + side * pose.earDrop * 0.6, y = hy + ey + pose.earDrop;
    body(g, oval(x, y, er, er * 0.94), pale, { x: x - er * 0.4, y: y - er * 0.5, r: er * 1.6 });
    patch(g, oval(x + side * 0.6, y + er * 0.18, er * 0.6, er * 0.56), deep, { x: x - 2, y: y - 2, r: er });
  }
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [cx, cy, crx, cry] = b.cheek, [my, mrx, mry] = b.muzzle, [bx, by, br] = b.brow;
  const face_ = union(oval(hx - cx, hy + cy, crx, cry, 0.35), oval(hx + cx, hy + cy, crx, cry, -0.35), oval(hx, hy + my, mrx, mry));
  const brows = union(oval(hx - bx, hy + by, br * 1.25, br * 0.8, 0.2), oval(hx + bx, hy + by, br * 1.25, br * 0.8, -0.2));
  head(g, headShape, fur, { x: hx - 16, y: hy - 16, r: 54 }, [hx - 14, hy - 16, 8, 3.6], [
    { shape: face_, c: pale, lit: { x: hx - 12, y: hy + 4, r: 34 } }, { shape: brows, c: pale, lit: { x: hx - 8, y: hy - 12, r: 20 } },
  ]);
  if (p.pattern === 1) {
    for (const side of [-1, 1]) mark(g, t, headShape, oval(hx + side * (b.eyeGap / 2 + 2.5), hy + b.eyeY + 3, b.eyeR * 2, b.eyeR * 1.5, side * 0.5));
  }

  // the face
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  // blush in the fur's own colour: the accent here is the dark of the chest
  cheeks(g, { ...t, accent: t.main }, hx, hy + b.blushY, b.blushGap, b.eyeR * 1.05, b.eyeR * 0.6);
  nose(g, t, hx, hy + b.noseY, b.noseW);
  mouth(g, t, face.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const RED_PANDA: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const hy = b.hy + POSES[frameOf(frame)].drop;
    const [dy, w] = spot === 'head' ? b.crown : b.neck;
    return { x: b.hx, y: hy + dy, w };
  },
};
