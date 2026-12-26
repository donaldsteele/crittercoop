import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  beak, blob, body, cheeks, clipToBody, crownAnchors, eggPath, eyes, faceOf, flame, frameOf, groundShadow, head, mark, oval, patch,
  toes, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the phoenix (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/phoenix.txt and
// art/sprites/adult/phoenix.txt): a round, square-ish head in the main colour under a tall flame of a crest, with a
// flame plume sweeping up and out from each side of it, all in the extra colour with hearts of the accent; big eyes, a
// small beak in the accent; a plump body with a big light belly, a broad wing hanging at each side, ablaze at its foot, a
// tail of flames licking out along the ground, feet in the accent. The Adult is the same bird grown: a narrower body,
// longer plumes, the wings a long cape of flames. The wings rise when happy and droop when sleepy or sad. Patterns:
// crest (the tips of the crest and plumes), wing bars, ember dots (on the belly).

interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** The crest: its height above the head's top, its width. The plumes (left; the right mirrors): base, tip (offsets), width. */
  crest: readonly [number, number]; plume: readonly [Pt, Pt, number];
  eyeY: number; eyeGap: number; eyeR: number;
  /** The beak: y offset, width, length. */
  beak: readonly [number, number, number];
  blushY: number; blushGap: number;
  body: readonly [number, number, number, number]; belly: readonly [number, number, number];
  /** The wings: the shoulder (x offset from the middle, y), their length and width. */
  wing: readonly [number, number, number, number];
  /** The tail flames (right; the left mirrors): base, tip, width. */
  tail: readonly (readonly [Pt, Pt, number])[];
  feet: readonly [number, number, number];
  embers: readonly Pt[];
  crown: Pt; neck: Pt;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 50, hy: 39,
    head: [[0, -14.5], [22, -14], [33, -9], [35.5, 2], [32, 11], [20, 15.5], [0, 16.5], [-20, 15.5], [-32, 11], [-35.5, 2], [-33, -9], [-22, -14]],
    crest: [36, 20], plume: [[-22, -9], [-42, -32], 13],
    eyeY: 2.5, eyeGap: 36, eyeR: 5.6,
    beak: [7.5, 10, 8],
    blushY: 9, blushGap: 52,
    body: [50, 96, 56, 0.2], belly: [58, 94, 36],
    wing: [23, 57, 31, 20],
    tail: [[[56, 90], [90, 90], 11], [[54, 91], [78, 93], 8]],
    feet: [13, 12, 5.5],
    embers: [[-7, 68], [8, 66], [0, 76], [-10, 82], [10, 81], [1, 88]],
    crown: [-12.25, 50], neck: [19, 30],
  },
  adult: {
    hx: 50, hy: 34,
    head: [[0, -13.5], [17, -13], [26, -8.5], [28.5, 1.5], [25.5, 10], [16, 14], [0, 15], [-16, 14], [-25.5, 10], [-28.5, 1.5], [-26, -8.5], [-17, -13]],
    crest: [30, 17], plume: [[-18, -8], [-44, -31], 11.5],
    eyeY: 2.5, eyeGap: 30, eyeR: 4.6,
    beak: [7, 9, 7.5],
    blushY: 8.5, blushGap: 42,
    body: [45, 95, 42, 0.12], belly: [52, 93, 28],
    wing: [15, 51, 38, 31],
    tail: [[[56, 90], [96, 88], 11], [[54, 91], [84, 93], 8]],
    feet: [11, 11, 5],
    embers: [[-6, 62], [7, 60], [0, 70], [-8, 77], [8, 76], [1, 84]],
    crown: [-11.25, 40], neck: [17.5, 24],
  },
};

/** Each pose: how far the head drops; the wings' swing (radians, + out and up from hanging) and the crest's height (of the build's). */
interface Pose { drop: number; swing: number; crest: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, swing: 0, crest: 1 },
  idle1: { drop: 0, swing: 0, crest: 1 },
  eat: { drop: 1, swing: 0.05, crest: 1 },
  sleep: { drop: 4, swing: -0.18, crest: 0.72 },
  happy: { drop: -2, swing: 0.3, crest: 1.08 },
  sad: { drop: 3, swing: -0.12, crest: 0.8 },
};

/** A wing, as (out, down) of its width and length from the shoulder: its outline, and the flames rising from its foot (where across, how high). */
const WING: readonly Pt[] = [[-0.15, -0.05], [0.45, 0.02], [0.85, 0.3], [1, 0.68], [0.88, 0.98], [0.5, 1.04], [0.12, 0.92], [-0.12, 0.5]];
const BLAZE: readonly Pt[] = [[0.22, 0.6], [0.52, 0.48], [0.82, 0.6]];

/** A mark over the end of a flame from `base` to `tip`: the last `k` of it, `w` across there. */
const tipMark = (base: Pt, tip: Pt, k: number, w: number): Path => (g) => {
  const dx = base[0] - tip[0], dy = base[1] - tip[1], l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  g.moveTo(...tip);
  g.lineTo(tip[0] + dx * k + nx, tip[1] + dy * k + ny);
  g.lineTo(tip[0] + dx * k - nx, tip[1] + dy * k - ny);
  g.closePath();
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const plumage = tone(t.main), pale = tone(t.light), gold = tone(t.accent), fire = tone(t.extra);
  const hx = b.hx, hy = b.hy + pose.drop;

  groundShadow(g, t, 50, 84);

  // the tail, licking out along the ground behind the feet
  for (const side of [-1, 1]) for (const [[bx, by], [tx, ty], w] of b.tail) {
    flame(g, fire, [50 + side * (bx - 50), by], [50 + side * (tx - 50), ty], w, side * 0.12, t.accent);
  }

  // the wings, hanging from the shoulders and swung out about them, flames rising from their feet
  const [wx, wy, wl, ww] = b.wing, cs = Math.cos(pose.swing), sn = Math.sin(pose.swing);
  for (const side of [-1, 1]) {
    const P = ([u, v]: Pt): Pt => [50 + side * (wx + u * ww * cs + v * wl * sn), wy + pose.drop * 0.3 + v * wl * cs - u * ww * sn];
    const wing = blob(WING.map(P));
    body(g, wing, fire, { x: P([0.1, 0.1])[0] - side * 4, y: P([0.4, 0])[1], r: wl * 1.1 });
    clipToBody(g, wing, () => { for (const [u, h] of BLAZE) flame(g, gold, P([u, 0.94]), P([u, 0.94 - h]), ww * 0.3, 0); });
    if (p.pattern === 2) mark(g, t, wing, (h) => {
      const q = [P([0.1, 0.3]), P([0.9, 0.3]), P([0.9, 0.42]), P([0.1, 0.42])];
      h.moveTo(...q[0]!);
      for (const c of q.slice(1)) h.lineTo(...c);
      h.closePath();
    });
  }

  // the body and its belly, the feet
  const [bt, bb, bw, fat] = b.body, [lt, lb, lw] = b.belly;
  body(g, eggPath(50, bt + pose.drop * 0.5, bb, bw, fat), plumage, { x: 38, y: bt + 10, r: 54 });
  const belly = eggPath(50, lt + pose.drop * 0.5, lb, lw, 0.14);
  patch(g, belly, pale, { x: 44, y: lt + 8, r: 36 });
  if (p.pattern === 3) mark(g, t, belly, union(...b.embers.map(([x, y]) => oval(50 + x, y + pose.drop * 0.3, 2.1, 2.1))));
  const [fx, fw, fh] = b.feet;
  for (const side of [-1, 1]) toes(g, gold, 50 + side * fx, 99.3, fw, fh);

  // the crest and the plumes, behind the head
  const [ch, cw] = b.crest, [[px, py], [qx, qy], pw] = b.plume;
  const top = hy + b.head[0]![1];
  const crestTip: Pt = [hx + 1, top + 6 - ch * pose.crest];
  const crestBase: Pt = [hx, top + 6];
  const crest = flame(g, fire, crestBase, crestTip, cw, 0.08, t.accent);
  const droop = pose.crest < 1 ? (1 - pose.crest) * 26 : 0;
  const plumes = [-1, 1].map((side) => {
    const tip: Pt = [hx - side * (qx - droop * 0.3), hy + qy * pose.crest + droop];
    const base: Pt = [hx - side * px, hy + py];
    return { base, tip, shape: flame(g, fire, base, tip, pw, side * 0.16, t.accent) };
  });
  if (p.pattern === 1) {
    mark(g, t, crest, tipMark(crestBase, crestTip, 0.32, cw * 0.75));
    for (const { base, tip, shape } of plumes) mark(g, t, shape, tipMark(base, tip, 0.36, pw * 0.8));
  }

  // the head, its face: big eyes, the beak, blush
  head(g, blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt)), plumage, { x: hx - 14, y: hy - 10, r: 46 }, [hx - 13, hy - 7, 7, 3]);
  eyes(g, t, face.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.eyeR * 0.95, b.eyeR * 0.55);
  const [by, bkw, bkh] = b.beak;
  beak(g, gold, t, hx, hy + by, bkw, bkh, face.mouth === 'open' || face.mouth === 'grin');
}

export const PHOENIX: SoftSpecies = {
  paint,
  anchor: crownAnchors(BUILDS, POSES),
};
