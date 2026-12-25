import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import { mix } from '../softKit';
import {
  blob, body, capsule, cheeks, ear, earTip, eyes, frameOf, groundShadow, head, limb, mark, mouth, nose, oval, patch, paw,
  tail, tailPath, tone, union, type EyeLook, type MouthLook, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the fox (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/fox.txt and
// art/sprites/adult/fox.txt): sitting, facing us, a big head with tall pointed ears (dark tips, inner ears in the accent),
// a light mask over the cheeks and muzzle, a light chest, light paws, and a big bushy tail curling up on its right with
// a light tip. The adult is the same fox grown: a smaller head on a longer body, cheek ruffs, a bib, longer legs.
// Patterns: socks (lower legs and paws), blaze (a stripe down the forehead), tips and spots (ear tips, spots on the body and tail).

/** Where everything sits, per stage, in the unit box. Head points are about the head's centre (hx, hy). */
interface Build {
  hx: number; hy: number;
  head: readonly Pt[];
  /** Ear base offset from the head centre (left ear; the right mirrors it), tip offset, base width. */
  earBase: Pt; earTip: Pt; earW: number;
  /** Eye line below the head centre, eye gap, eye size. */
  eyeY: number; eyeGap: number; eyeR: number;
  /** The light mask: cheek ovals (x offset, y offset, rx, ry, turn: their outer ends rise) and the muzzle (y offset, rx, ry). */
  cheek: readonly [number, number, number, number, number]; muzzle: readonly [number, number, number];
  /** The highlight on the head: x and y offsets, rx, ry. */
  sheen: readonly [number, number, number, number];
  noseY: number; noseW: number; mouthY: number; mouthW: number;
  blushY: number; blushGap: number; blush: Pt;
  body: readonly Pt[];
  chest: readonly Pt[];
  haunch: readonly [number, number, number, number];
  hindPaw: readonly [number, number, number, number];
  legX: number; legTop: number; legBottom: number; legW: number; frontPaw: Pt;
  /** The tail: from, via, to (where idle0 puts its tip), widths, tip radius. */
  tail: readonly [Pt, Pt, Pt]; tailW: readonly [number, number, number]; tipR: number;
  sockTop: number;
  spots: readonly (readonly [number, number, number])[];
  /** Head width at the top of the head and under the chin, for hats and neck items. */
  topW: number; chin: number; neckW: number;
}

const BUILDS: Record<Stage, Build> = {
  baby: {
    hx: 44, hy: 40,
    head: [[0, -24], [20, -21.5], [30, -10], [33.5, 6], [35.5, 13], [24, 19.5], [0, 24.5], [-24, 19.5], [-35.5, 13], [-33.5, 6], [-30, -10], [-20, -21.5]],
    earBase: [-16, -15], earTip: [-27, -39], earW: 25,
    eyeY: 1.5, eyeGap: 27, eyeR: 5.4,
    cheek: [17, 14.5, 17, 9.5, 0.34], muzzle: [16.5, 9.5, 8], sheen: [-13, -15, 8, 4],
    noseY: 8, noseW: 7.5, mouthY: 12.2, mouthW: 8.4,
    blushY: 10.5, blushGap: 45, blush: [6.2, 3.8],
    body: [[44, 56], [59, 59], [67, 72], [72, 90], [66, 98], [22, 98], [16, 90], [21, 72], [29, 59]],
    chest: [[44, 60], [55, 64], [56, 78], [44, 88], [32, 78], [33, 64]],
    haunch: [19, 88, 11, 9.5], hindPaw: [24, 96.2, 6.6, 2.7],
    legX: 7.2, legTop: 74, legBottom: 92.5, legW: 10.5, frontPaw: [6.2, 3.6],
    tail: [[60, 88], [101, 90], [85, 47]], tailW: [14, 26, 16], tipR: 14,
    sockTop: 87,
    spots: [[24, 70, 3], [29, 84, 2.6], [61, 79, 2.8], [92, 72, 3], [88, 84, 2.6]],
    topW: 44, chin: 26, neckW: 34,
  },
  adult: {
    hx: 40, hy: 31,
    head: [[0, -18.5], [16, -16.5], [24, -7], [26.5, 3], [37, 13.5], [31, 15.5], [20, 17], [0, 20.5], [-20, 17], [-31, 15.5], [-37, 13.5], [-26.5, 3], [-24, -7], [-16, -16.5]],
    earBase: [-13.5, -11], earTip: [-23, -31.5], earW: 21,
    eyeY: 1, eyeGap: 21, eyeR: 4.3,
    cheek: [15.5, 11.5, 18.5, 7.2, 0.3], muzzle: [13, 7, 6.5], sheen: [-11, -11, 6.5, 3.2],
    noseY: 7.2, noseW: 6.2, mouthY: 10.6, mouthW: 7,
    blushY: 8.6, blushGap: 37, blush: [5, 3],
    body: [[40, 45], [56, 49], [65, 66], [71, 90], [64, 98], [16, 98], [9, 90], [15, 66], [24, 49]],
    chest: [[40, 44], [54, 49], [57, 62], [51, 76], [40, 81], [29, 76], [23, 62], [26, 49]],
    haunch: [20, 86, 11, 12], hindPaw: [26, 96.4, 6.4, 2.6],
    legX: 6.4, legTop: 72, legBottom: 92.8, legW: 10, frontPaw: [5.9, 3.4],
    tail: [[57, 88], [103, 88], [86, 33]], tailW: [12, 24, 16], tipR: 15,
    sockTop: 84,
    spots: [[19, 60, 2.6], [25, 76, 2.4], [60, 72, 2.6], [93, 62, 2.8], [91, 76, 2.4]],
    topW: 36, chin: 20, neckW: 28,
  },
};

/** Each pose: how far the head drops, how the ears turn out (radians) and shorten, the tail tip's shift, the face. */
interface Pose { drop: number; earTurn: number; earLen: number; tip: Pt; eyes: EyeLook; mouth: MouthLook }
const POSES: Record<FrameKey, Pose> = {
  idle0: { drop: 0, earTurn: 0, earLen: 1, tip: [0, 0], eyes: 'open', mouth: 'smile' },
  idle1: { drop: 0, earTurn: 0, earLen: 1, tip: [0, 0], eyes: 'closed', mouth: 'smile' },
  eat: { drop: 2, earTurn: 0.06, earLen: 1, tip: [0, 0], eyes: 'open', mouth: 'open' },
  sleep: { drop: 7, earTurn: 0.38, earLen: 0.9, tip: [-6, 14], eyes: 'asleep', mouth: 'small' },
  happy: { drop: -2, earTurn: -0.08, earLen: 1.04, tip: [3, -6], eyes: 'happy', mouth: 'grin' },
  sad: { drop: 4, earTurn: 0.72, earLen: 0.88, tip: [-8, 16], eyes: 'sad', mouth: 'frown' },
};

/** An ear tip for `side` (-1 left, 1 right): the left ear's offset turned outward and shortened, mirrored for the right. */
function earTipAt(b: Build, pose: Pose, side: number, hy: number): Pt {
  const [ex, ey] = b.earTip, [bx, by] = b.earBase;
  const dx = (ex - bx) * pose.earLen, dy = (ey - by) * pose.earLen;
  const a = -pose.earTurn; // the left ear turns counter-clockwise, outward
  const rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
  return [b.hx - side * (bx + rx), hy + by + ry];
}

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const t = p.tones;
  const fur = tone(t.main), pale = tone(t.light);
  const hx = b.hx, hy = b.hy + pose.drop;
  const litBody = { x: hx - 16, y: 58, r: 52 };

  groundShadow(g, t, 49, 82);

  // the tail, behind the body, its light tip curling up on the right
  const [from, via, to] = b.tail;
  const end: Pt = [to[0] + pose.tip[0], to[1] + pose.tip[1]];
  const tailShape = tailPath(from, via, end, b.tailW[0], b.tailW[1], b.tailW[2]);
  tail(g, fur, tailShape, { x: end[0] - 12, y: end[1] + 4, r: 56 }, { colour: t.light, at: [end[0] + 2, end[1] - 3], r: b.tipR });

  const bodyShape = blob(b.body);
  body(g, bodyShape, fur, litBody);
  const [hxo, hyy, hrx, hry] = b.haunch;
  const haunches = union(oval(hx - hxo, hyy, hrx, hry), oval(hx + hxo, hyy, hrx, hry));
  body(g, oval(hx - hxo, hyy, hrx, hry), fur, { x: hx - hxo - 6, y: hyy - 7, r: 20 });
  body(g, oval(hx + hxo, hyy, hrx, hry), fur, { x: hx + hxo - 6, y: hyy - 7, r: 20 });
  if (p.pattern === 3) {
    // spots on the body and haunches, and on the tail (which they follow as it moves)
    const fur3 = union(bodyShape, haunches, tailShape);
    for (const [x, y, r] of b.spots) {
      const onTail = x > 80 ? 0.5 : 0;
      mark(g, t, fur3, oval(x + pose.tip[0] * onTail, y + pose.tip[1] * onTail, r, r * 0.85));
    }
  }
  patch(g, blob(b.chest), pale, { x: hx - 6, y: b.chest[0]![1] + 4, r: 30 });

  // paws: the hind ones peeping out at the sides, the front legs straight down
  const [px, py, prx, pry] = b.hindPaw;
  const paws = [paw(g, pale, hx - px, py, prx, pry), paw(g, pale, hx + px, py, prx, pry)];
  const legs: ReturnType<typeof capsule>[] = [];
  for (const side of [-1, 1]) {
    const x = hx + side * b.legX;
    legs.push(limb(g, fur, [x, b.legTop], [x, b.legBottom], b.legW));
    paws.push(paw(g, pale, x, b.legBottom + 2.7, b.frontPaw[0], b.frontPaw[1]));
  }
  if (p.pattern === 1) mark(g, t, union(...legs, ...paws), blob([[hx - 34, b.sockTop], [hx + 34, b.sockTop], [hx + 34, 99], [hx - 34, 99]]));

  // ears, then the head over their bases
  const tipColour = p.pattern === 3 ? undefined : mix(t.main, t.dark, 0.55);
  for (const side of [-1, 1]) {
    const at: Pt = [hx - side * b.earBase[0], hy + b.earBase[1]];
    const tipAt = earTipAt(b, pose, side, hy);
    ear(g, fur, t.accent, at, tipAt, b.earW, tipColour);
    if (p.pattern === 3) earTip(g, at, tipAt, b.earW, t.pattern);
  }
  const headShape = blob(b.head.map(([x, y]) => [hx + x, hy + y] as Pt));
  const [cx, cy, crx, cry, turn] = b.cheek, [my, mrx, mry] = b.muzzle;
  const mask = union(oval(hx - cx, hy + cy, crx, cry, turn), oval(hx + cx, hy + cy, crx, cry, -turn), oval(hx, hy + my, mrx, mry));
  head(g, headShape, fur, { x: hx - 14, y: hy - 14, r: 50 }, [hx + b.sheen[0], hy + b.sheen[1], b.sheen[2], b.sheen[3]], [{ shape: mask, c: pale, lit: { x: hx - 12, y: hy + 6, r: 34 } }]);
  if (p.pattern === 2) mark(g, t, headShape, blob([[hx - 5.5, hy + b.head[0]![1] - 1], [hx + 5.5, hy + b.head[0]![1] - 1], [hx + 2.4, hy + b.noseY - 1], [hx - 2.4, hy + b.noseY - 1]]));

  // the face
  eyes(g, t, pose.eyes, hx, hy + b.eyeY, b.eyeGap, b.eyeR);
  cheeks(g, t, hx, hy + b.blushY, b.blushGap, b.blush[0], b.blush[1]);
  nose(g, t, hx, hy + b.noseY, b.noseW);
  mouth(g, t, pose.mouth, hx, hy + b.mouthY, b.mouthW);
}

export const FOX: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const hy = b.hy + POSES[frameOf(frame)].drop;
    return spot === 'head'
      ? { x: b.hx, y: hy + b.head[0]![1] + 1.5, w: b.topW }
      : { x: b.hx, y: hy + b.chin, w: b.neckW };
  },
};
