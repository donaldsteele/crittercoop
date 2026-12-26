import type { Stage } from '../../../core/types';
import type { FrameKey } from '../../sprites';
import {
  baseBand, blob, cheeks, clipToBody, eyes, faceOf, fillIn, flame, frameOf, gloss, groundShadow, head, jelly, lerp, mark,
  mouth, oval, patch, spiral, squashed, tone, union, type Path, type PetPaint, type Pt, type SoftSpecies,
} from '../softPet';

// Art, not frozen: the sunjelly (soft art, phase 2), a slime and phoenix hybrid redrawn by hand from the old sheets
// (art/sprites/sunjelly.txt and art/sprites/adult/sunjelly.txt): the slime's wide dome of glossy jelly in the main
// colour, its base a band of the light colour, small eyes set wide apart and blush in the accent; and the phoenix's
// fire in the extra colour: a crown of three flames on top (a tall one in the middle with a heart of the accent, and a
// thin one at each shoulder leaning out), the fire running down into the top of the jelly in a V, and embers of the
// accent glinting inside. The Adult is the same jelly grown, taller flames, and a little sun of a core inside it in the
// extra colour, its heart and rays in the accent. It squashes when sleepy or sad, its fire burning low, and stretches
// up when happy, its fire leaping. Patterns: core (a core, coloured), ember dots, swirl (a spiral on its side).
//
// As on the slime, its head is the top of its jelly (painted with `head`, where the anchor tests and the hats find it),
// and the whole jelly is painted over it in one piece.

interface Build {
  /** The outline (clockwise from the top), how many of its points the top shares, and the top's lower edge. */
  outline: readonly Pt[]; shared: number; chin: number;
  /** The band of the light colour at its base: its top at the sides, and in the middle. */
  band: Pt;
  /** The fire's V down into the jelly: its height at the sides, its point in the middle. */
  vee: Pt;
  /** The crown of flames: the middle one (base, tip, width), the left shoulder's (the right mirrors it). */
  crest: readonly [Pt, Pt, number]; horn: readonly [Pt, Pt, number];
  eyeY: number; eyeGap: number; eyeR: number; mouthY: number; mouthW: number; blushY: number; blushGap: number;
  /** The embers (x, y, r), the sun of a core (Adult: centre, radius), the core pattern of the Baby (centre, radii). */
  embers: readonly (readonly [number, number, number])[]; sun: readonly [number, number, number] | null; core: readonly [number, number, number, number];
  /** The ember-dots pattern (x, y, r), the swirl (where, how far out), the shine (where, how long). */
  dots: readonly (readonly [number, number, number])[]; swirl: readonly [number, number, number]; shine: readonly [number, number, number];
  apex: number; crown: number; neck: Pt;
}

const BASE = 97.5;

const BUILDS: Record<Stage, Build> = {
  baby: {
    outline: [[50, 27], [71, 28], [87, 37], [94.5, 53], [96, 74], [95.5, BASE], [4.5, BASE], [4, 74], [5.5, 53], [13, 37], [29, 28]],
    shared: 5, chin: 72,
    band: [88, 92], vee: [39, 52],
    crest: [[50, 36], [50.5, 1], 23], horn: [[25, 35], [14, 9], 12],
    eyeY: 58, eyeGap: 44, eyeR: 4.2, mouthY: 65, mouthW: 7, blushY: 65, blushGap: 62,
    embers: [[12, 50, 1.3], [80, 46, 1.2], [12, 77, 1.5], [83, 79, 1.5], [76, 85, 1.2], [36, 84, 1.2], [60, 76, 1.1]],
    sun: null, core: [50, 84, 13, 6],
    dots: [[40, 47, 2.4], [61, 42, 2.4], [10, 70, 2.4], [86, 70, 2.4], [23, 84, 2.4]],
    swirl: [20, 75, 7.5], shine: [20, 54, 16],
    apex: 29, crown: 46, neck: [77, 44],
  },
  adult: {
    outline: [[50, 26], [72, 27], [88, 35], [95, 51], [97, 72], [96, BASE], [4, BASE], [3, 72], [5, 51], [12, 35], [28, 27]],
    shared: 4, chin: 64,
    band: [91, 93.5], vee: [36, 48],
    crest: [[50, 35], [51, -1], 25], horn: [[24, 33], [13, 5], 13],
    eyeY: 52, eyeGap: 44, eyeR: 3.8, mouthY: 59, mouthW: 6.4, blushY: 59, blushGap: 62,
    embers: [[11, 46, 1.2], [84, 42, 1.1], [10, 70, 1.3], [88, 66, 1.3], [80, 84, 1.1], [24, 86, 1.1], [66, 88, 1], [34, 70, 1]],
    sun: [50, 78, 7.5], core: [50, 78, 10, 10],
    dots: [[40, 43, 2.1], [60, 39, 2.1], [10, 64, 2.1], [88, 60, 2.1], [22, 80, 2.1]],
    swirl: [18, 74, 7], shine: [19, 50, 15],
    apex: 28, crown: 44, neck: [68, 44],
  },
};

/** Each pose: how the jelly squashes or stretches (across, up), how high the fire burns. */
interface Pose { sx: number; sy: number; fire: number }
const POSES: Record<FrameKey, Pose> = {
  idle0: { sx: 1, sy: 1, fire: 1 },
  idle1: { sx: 1, sy: 1, fire: 1 },
  eat: { sx: 1.01, sy: 0.98, fire: 0.97 },
  sleep: { sx: 1.03, sy: 0.86, fire: 0.72 },
  happy: { sx: 0.96, sy: 1.06, fire: 1.08 },
  sad: { sx: 1.03, sy: 0.89, fire: 0.78 },
};

function paint(g: CanvasRenderingContext2D, p: PetPaint): void {
  const b = BUILDS[p.stage === 'adult' ? 'adult' : 'baby'];
  const pose = POSES[frameOf(p.frame)];
  const face = faceOf(p.frame, { idle0: { mouth: 'small' }, idle1: { mouth: 'small' } });
  const t = p.tones;
  const fire = tone(t.extra), gold = tone(t.accent);
  const P = (q: Pt): Pt => squashed(q, pose.sx, pose.sy, BASE);
  /** A flame of the crown, from its base to its tip as high as the fire burns. */
  const lick = (base: Pt, tip: Pt): [Pt, Pt] => { const a = P(base); return [a, [a[0] + (P(tip)[0] - a[0]) * pose.fire, a[1] + (tip[1] - base[1]) * pose.fire]]; };

  groundShadow(g, t, 50, 92 * pose.sx);

  // the crown of flames, its edges behind the top: one at each shoulder leaning out, the tall one in the middle
  const [hb, ht, hw] = b.horn, [ca, ce] = lick(b.crest[0], b.crest[1]);
  const crown = [-1, 1].map((side) => flame(g, fire, ...lick([50 + side * (hb[0] - 50), hb[1]], [50 + side * (ht[0] - 50), ht[1]]), hw, side * 0.18));
  const middle = flame(g, fire, ca, ce, b.crest[2], 0.05);

  // the top (the head), then the whole jelly over it, the fire's V down into it
  const pts = b.outline.map(P), n = pts.length;
  const whole = blob(pts);
  const lit = { x: 30, y: P([0, 34])[1], r: 90 };
  head(g, blob([...pts.slice(0, b.shared), P([84, b.chin]), P([16, b.chin]), ...pts.slice(n - b.shared + 1)]), tone(t.main), lit, null);
  jelly(g, whole, t.main, t.shine, lit, P([72, BASE]));
  // the fire, one flame lit as one: down into the top of the jelly in a V and up into the crown, its heart low in it
  const [vs, vm] = b.vee, [, ys] = P([0, vs]), [, ym] = P([0, vm]);
  const vee: Path = (h) => {
    h.moveTo(0, 0);
    h.lineTo(100, 0);
    h.lineTo(100, ys);
    h.quadraticCurveTo(66, ys + (ym - ys) * 0.3, 50, ym);
    h.quadraticCurveTo(34, ys + (ym - ys) * 0.3, 0, ys);
    h.closePath();
  };
  const fireLit = { x: 38, y: ce[1] + 12, r: ym - ce[1] + 8 };
  clipToBody(g, whole, () => patch(g, vee, fire, fireLit));
  patch(g, union(...crown, middle), fire, fireLit);
  clipToBody(g, union(middle, vee), () => flame(g, gold, [50, ym - 3], lerp(ca, ce, 0.55), b.crest[2] * 0.8, 0.04));
  baseBand(g, tone(t.light), whole, ...b.band);

  // the embers glinting inside, the sun of a core (Adult)
  fillIn(g, whole, union(...b.embers.map(([x, y, r]) => { const [ex, ey] = P([x, y]); return oval(ex, ey, r, r); })), gold.lit);
  const [cx, cy, crx, cry] = b.core, [kx, ky] = P([cx, cy]);
  if (b.sun) {
    const [, , r] = b.sun;
    const rays = union(...Array.from({ length: 8 }, (_, i): Path => oval(kx + Math.cos(i * 0.785) * r * 1.42, ky + Math.sin(i * 0.785) * r * 1.42, r * 0.2, r * 0.2)));
    fillIn(g, whole, rays, gold.base);
    patch(g, oval(kx, ky, r, r * pose.sy), fire, { x: kx - r * 0.4, y: ky - r * 0.5, r: r * 1.6 });
    patch(g, oval(kx, ky, r * 0.5, r * 0.5 * pose.sy), gold, { x: kx - r * 0.2, y: ky - r * 0.3, r: r * 0.9 });
  }
  if (p.pattern === 1) mark(g, t, whole, oval(kx, ky, crx * pose.sx, cry * pose.sy));
  if (p.pattern === 2) mark(g, t, whole, union(...b.dots.map(([x, y, r]) => { const [dx, dy] = P([x, y]); return oval(dx, dy, r, r); })));
  if (p.pattern === 3) {
    const [x, y, r] = b.swirl, [sx, sy] = P([x, y]);
    mark(g, t, whole, spiral(sx, sy, r));
  }
  const [gx, gy, gl] = b.shine;
  gloss(g, t.shine, whole, P([gx, gy]), gl);

  // the face: small eyes set wide apart, low on its front
  eyes(g, t, face.eyes, 50, P([0, b.eyeY])[1], b.eyeGap * pose.sx, b.eyeR);
  cheeks(g, t, 50, P([0, b.blushY])[1], b.blushGap * pose.sx, b.eyeR * 1.15, b.eyeR * 0.62);
  mouth(g, t, face.mouth, 50, P([0, b.mouthY])[1], b.mouthW);
}

export const SUNJELLY: SoftSpecies = {
  paint,
  anchor(stage, frame, spot) {
    const b = BUILDS[stage === 'adult' ? 'adult' : 'baby'];
    const pose = POSES[frameOf(frame)];
    const [y, w] = spot === 'head' ? [b.apex, b.crown] : b.neck;
    return { x: 50, y: squashed([50, y], pose.sx, pose.sy, BASE)[1], w: w * pose.sx };
  },
};
