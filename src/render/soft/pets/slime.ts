import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  blob, cheeks, clipToBody, eyes, faceOf, frameOf, gloss, groundShadow, head, jelly, mark, mouth, oval, patch,
  tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the slime (soft art, phase 2), redrawn by hand from the old sheets (art/sprites/slime.txt and
// art/sprites/adult/slime.txt): a gumdrop of jelly in the main colour, glassy (a rim of light round its top left, a
// streak and a glint of shine), its base a band of the light colour where it meets the ground, small eyes low on its
// front, blush in the accent and a little "w" of a mouth. The Adult is the same jelly grown: three soft lobes on top,
// the middle one tallest, and a round core in the extra colour inside it. It squashes when sleepy or sad and stretches
// up when happy. Patterns: bubbles (rings and dots), swirl (a spiral up on its front), core (a round core, coloured).
//
// A slime's head is its whole jelly, so its top (down to under the mouth, sharing the jelly's outline) is painted with
// `head`, where the anchor tests and the hats find it, and then the whole jelly is painted over it in one piece: no
// line shows where a head would end.

interface Build {
  /** The outline (clockwise from the top), and how many of its points the top shares before its own lower edge. */
  outline: readonly Pt[]; shared: number; topEdge: number;
  /** The band of the light colour at its base: its top at the sides, and in the middle. */
  band: Pt;
  eyeY: number; eyeGap: number; eyeR: number; mouthY: number; mouthW: number; blushY: number; blushGap: number;
  /** The shine's streak (where, how long). The core (Adult): centre and radius. */
  shine: readonly [number, number, number]; core: readonly [number, number, number] | null;
  bubbles: readonly (readonly [number, number, number, number])[];
  swirl: readonly [number, number, number];
  apex: number; crown: number; neck: Pt;
}

const BASE = 97.5;

const BUILDS: Record<Stage, Build> = {
  baby: {
    outline: [[50, 10], [72, 13], [87, 27], [94, 50], [96, 68], [95.5, BASE], [4.5, BASE], [4, 68], [6, 50], [13, 27], [28, 13]],
    shared: 5, topEdge: 72, band: [88, 92],
    eyeY: 56, eyeGap: 32, eyeR: 4.4, mouthY: 62.5, mouthW: 7.5, blushY: 63, blushGap: 50,
    shine: [31, 27, 24], core: null,
    bubbles: [[60, 35, 3.4, 1], [75, 48, 2.6, 0], [17, 72, 3.2, 1], [82, 74, 2.6, 0], [35, 81, 2.6, 0], [65, 84, 3.4, 1]],
    swirl: [54, 33, 10],
    apex: 12, crown: 28, neck: [78, 44],
  },
  adult: {
    outline: [[50, 3], [60, 11], [63.5, 25], [70, 10], [81, 18], [91, 35], [96, 55], [97, 74], [95.5, BASE], [4.5, BASE], [3, 74], [4, 55], [9, 35], [19, 18], [30, 10], [36.5, 25], [40, 11]],
    shared: 8, topEdge: 76, band: [90, 93],
    eyeY: 54, eyeGap: 31, eyeR: 3.9, mouthY: 61.5, mouthW: 6.6, blushY: 62, blushGap: 52,
    shine: [24, 33, 22], core: [50, 76, 7.2],
    bubbles: [[60, 31, 2.8, 1], [42, 38, 2.1, 0], [80, 45, 2.1, 0], [15, 70, 2.8, 1], [84, 75, 2.1, 0], [33, 86, 2.1, 0], [68, 85, 2.8, 1]],
    swirl: [50, 25, 8],
    apex: 8, crown: 14, neck: [84, 40],
  },
};

/** Each pose: how the jelly squashes or stretches about its base (across, up). */
interface Pose { sx: number; sy: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { sx: 1, sy: 1 },
  idle1: { sx: 1, sy: 1 },
  eat: { sx: 1.01, sy: 0.98 },
  sleep: { sx: 1.03, sy: 0.85 },
  happy: { sx: 0.95, sy: 1.1 },
  sad: { sx: 1.03, sy: 0.88 },
};

/** A point of the jelly as the pose squashes it. */
const at = (pose: Pose, [x, y]: Pt): Pt => [50 + (x - 50) * pose.sx, BASE - (BASE - y) * pose.sy];

/** A spiral twice round (x, y), `r` out at its end, as a soft band. */
function spiral(x: number, y: number, r: number): Path {
  const inner: Pt[] = [], outer: Pt[] = [];
  for (let i = 0; i <= 28; i++) {
    const a = 0.9 + i * 0.42, d = (r * a) / 12.66, w = 0.7 + r * 0.07;
    inner.push([x + Math.cos(a) * (d - w), y + Math.sin(a) * (d - w)]);
    outer.push([x + Math.cos(a) * (d + w), y + Math.sin(a) * (d + w)]);
  }
  return blob([...outer, ...inner.reverse()]);
}

/** A bubble: a ring, or (with `ring` 0) a dot. */
const bubble = (x: number, y: number, r: number, ring: number): Path => (g) => {
  g.moveTo(x + r, y);
  g.ellipse(x, y, r, r, 0, 0, Math.PI * 2);
  if (ring) {
    g.moveTo(x + r * 0.5, y);
    g.ellipse(x, y, r * 0.5, r * 0.5, 0, Math.PI * 2, 0, true);
  }
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame);
  const t = p.tones;
  const P = (q: Pt): Pt => at(pose, q);
  const [, sy] = P([0, b.eyeY]);

  groundShadow(g, t, 50, 92 * pose.sx);

  // the top (the head), then the whole jelly over it
  const pts = b.outline.map(P), n = b.outline.length;
  const whole = blob(pts);
  const lit = { x: 32, y: P([0, 24])[1], r: 90 };
  head(g, blob([...pts.slice(0, b.shared), P([84, b.topEdge]), P([16, b.topEdge]), ...pts.slice(n - b.shared + 1)]), tone(t.main), lit, null);
  jelly(g, whole, t.main, t.shine, lit, P([72, BASE]));

  // the light base, its edge curving down toward us
  const [bs, bm] = b.band;
  clipToBody(g, whole, () => patch(g, (h) => {
    h.moveTo(0, bs);
    h.quadraticCurveTo(50, bm * 2 - bs, 100, bs);
    h.lineTo(100, 100);
    h.lineTo(0, 100);
    h.closePath();
  }, tone(t.light), { x: 30, y: bs, r: 70 }));

  // the core (Adult), seen through the jelly
  if (b.core) {
    const [cx, cy, r] = b.core, [x, y] = P([cx, cy]);
    const core = oval(x, y, r * pose.sx, r * pose.sy);
    patch(g, core, tone(t.extra), { x: x - r * 0.4, y: y - r * 0.5, r: r * 1.6 });
    if (p.pattern === 3) mark(g, t, core, oval(x, y, r * 1.2, r * 1.2));
  } else if (p.pattern === 3) {
    const [x, y] = P([50, 79]);
    mark(g, t, whole, oval(x, y, 8.5 * pose.sx, 8 * pose.sy));
  }
  if (p.pattern === 1) mark(g, t, whole, union(...b.bubbles.map(([x, y, r, ring]) => { const [bx, by] = P([x, y]); return bubble(bx, by, r, ring); })));
  if (p.pattern === 2) {
    const [x, y, r] = b.swirl, [sx2, sy2] = P([x, y]);
    mark(g, t, whole, spiral(sx2, sy2, r));
  }
  const [gx, gy, gl] = b.shine;
  gloss(g, t.shine, whole, P([gx, gy]), gl);

  // the face, low on its front
  eyes(g, t, face.eyes, 50, sy, b.eyeGap * pose.sx, b.eyeR);
  cheeks(g, t, 50, P([0, b.blushY])[1], b.blushGap * pose.sx, b.eyeR * 1.15, b.eyeR * 0.62);
  mouth(g, t, face.mouth, 50, P([0, b.mouthY])[1], b.mouthW);
}

export const SLIME: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const pose = POSES[frameOf(frame)];
    const [y, w] = spot === 'head' ? [b.apex, b.crown] : b.neck;
    return { x: 50, y: at(pose, [50, y])[1], w: w * pose.sx };
  },
};
