import { PALETTE } from '../../data';
import type { ArenaProp } from '../sparArt';
import { fillCircle, fillEllipse, fillRoundRect, linear, mix, radial, rgba, roundRectPath, shade, softLook } from './softKit';
import { capsule, fillPath, oval, rounded, star, tone, union, type Path, type Pt } from './softPet';
import { box, drawSquarePicture, glint, gold, inlay, lit, part, type Weight } from './softIcons';
import { canvasDensityOf } from './softPetDraw';

// Art, not frozen, never in a save: the spar arena in the soft style (soft art, phase 3). sparArt.ts lays it out as it
// was, in `p`-px blocks: the summer yard (softScene's backdrop) with a sand mat and a rope ring between two posts on it,
// all one picture per size, and over it each frame the current event's prop (one picture per prop and size) and, for
// The Dark, a veil. Light comes from the top left; nothing has a dark outline.

type G = CanvasRenderingContext2D;
type Paint = (g: G) => void;

const TAU = Math.PI * 2;
const PLUM = PALETTE[0]!, DEEP_PLUM = PALETTE[1]!, CREAM = PALETTE[2]!, SAND = PALETTE[3]!, ORANGE = PALETTE[4]!, ROSE = PALETTE[5]!;
const PINK = PALETTE[6]!, BUTTER = PALETTE[8]!, TEAL = PALETTE[9]!, LAVENDER = PALETTE[13]!, DUSK = PALETTE[14]!, FROST = PALETTE[15]!;
const SAND_DEEP = '#c9a979';

/**
 * The ring between two posts, in the old blocks (`p` px, the ground line at block `gy`): a soft sand mat with a
 * stitched border, two sagging rose ropes, and two rounded wooden posts with padded pink caps.
 */
export function paintArenaRing(g: G, w: number, h: number, p: number, gy: number): void {
  const cols = Math.floor(w / p), rows = Math.floor(h / p);
  const postW = 3, postH = 15, left = 3, right = cols - 3 - postW, top = gy + 2 - postH;
  // the mat: lit from the top left, its front edge deeper, a soft shadow on the grass round it
  const mx = (left + 1) * p, my = (gy + 1) * p, mw = (right - left + 1) * p, mh = (rows - gy - 3) * p;
  fillRoundRect(g, mx + p * 0.3, my + p * 0.5, mw, mh, p * 1.4, rgba('#2f6a4a', 0.2));
  fillRoundRect(g, mx, my, mw, mh, p * 1.4, mix(SAND, SAND_DEEP, 0.55));
  fillRoundRect(g, mx, my, mw, mh - p * 0.9, p * 1.4, linear(g, mx, my, mx + mw * 0.6, my + mh, [[0, mix(SAND, '#ffffff', 0.45)], [0.6, SAND], [1, mix(SAND, SAND_DEEP, 0.25)]]));
  // its canvas: a faint weave across it, a soft hollow of shade toward its edges, and a stitched ring at its middle
  g.save();
  g.beginPath();
  roundRectPath(g, mx, my, mw, mh - p * 0.9, p * 1.4);
  g.clip();
  g.lineWidth = p * 0.16;
  for (let i = 0, y = my + p * 0.5; y < my + mh; i++, y += p * 0.55) {
    g.strokeStyle = i % 2 ? rgba('#ffffff', 0.16) : rgba(SAND_DEEP, 0.12);
    g.beginPath();
    g.moveTo(mx, y);
    g.lineTo(mx + mw, y + p * 0.12);
    g.stroke();
  }
  const cx = mx + mw / 2, cy = my + (mh - p * 0.9) / 2;
  g.save();
  g.translate(cx, cy);
  g.scale(1, (mh - p * 0.9) / mw);
  fillCircle(g, 0, 0, mw * 0.62, radial(g, 0, 0, mw * 0.3, mw * 0.62, [[0, rgba(SAND_DEEP, 0)], [1, rgba(SAND_DEEP, 0.28)]]));
  g.restore();
  g.setLineDash([p * 0.5, p * 0.45]);
  g.strokeStyle = rgba(mix(BUTTER, '#ffffff', 0.2), 0.75);
  g.lineWidth = p * 0.26;
  g.beginPath();
  g.ellipse(cx, cy, p * 5, Math.min(p * 2, (mh - p * 0.9) * 0.3), 0, 0, TAU);
  g.stroke();
  g.restore();
  g.save();
  g.beginPath();
  roundRectPath(g, mx + p * 0.8, my + p * 0.7, mw - p * 1.6, mh - p * 2.2, p * 0.8);
  g.setLineDash([p * 0.7, p * 0.55]);
  g.strokeStyle = rgba(mix(BUTTER, '#ffffff', 0.3), 0.95);
  g.lineWidth = p * 0.32;
  g.stroke();
  g.restore();
  // the ropes, behind the posts: a deeper underside, the rope, a twisted light along its top
  for (const ry of [top + 3, top + 8]) {
    const x0 = (left + postW) * p - p * 0.3, x1 = right * p + p * 0.3, y = (ry + 0.5) * p;
    const trace = (dy: number): void => {
      g.beginPath();
      g.moveTo(x0, y + dy);
      g.quadraticCurveTo((x0 + x1) / 2, y + 2 * p + dy, x1, y + dy);
    };
    g.lineCap = 'round';
    trace(p * 0.22);
    g.strokeStyle = shade(ROSE, -0.22);
    g.lineWidth = p * 0.95;
    g.stroke();
    trace(0);
    g.strokeStyle = ROSE;
    g.lineWidth = p * 0.85;
    g.stroke();
    g.save();
    trace(-p * 0.18);
    g.setLineDash([p * 0.45, p * 0.55]);
    g.strokeStyle = rgba(mix(PINK, '#ffffff', 0.35), 0.9);
    g.lineWidth = p * 0.3;
    g.stroke();
    g.restore();
  }
  // the posts
  const wood = softLook('summer').wood;
  const post = tone(mix(wood[2], SAND, 0.35));
  for (const x of [left, right]) {
    const px = x * p + p * 0.35, pw = p * 2.3, py = (top + 1.4) * p, ph = (postH - 1.4) * p;
    fillEllipse(g, px + pw / 2 + p * 0.3, (top + postH) * p, pw * 0.9, p * 0.45, rgba('#2f6a4a', 0.22));
    fillRoundRect(g, px + p * 0.18, py + p * 0.25, pw, ph, p * 1.1, post.rim);
    fillRoundRect(g, px, py, pw, ph, p * 1.1, linear(g, px, 0, px + pw, 0, [[0, post.lit], [0.45, post.base], [1, post.shade]]));
    fillRoundRect(g, px + pw * 0.2, py + p, pw * 0.18, ph - 2 * p, pw * 0.09, rgba('#ffffff', 0.35));
    const cap = tone(PINK), cx = x * p - p * 0.55, cw = (postW + 1.1) * p, ch = p * 2.6, cy = (top - 0.9) * p;
    fillRoundRect(g, cx + p * 0.2, cy + p * 0.3, cw, ch, p * 1.2, cap.rim);
    fillRoundRect(g, cx, cy, cw, ch, p * 1.2, radial(g, cx + cw * 0.3, cy + ch * 0.25, 0, cw, [[0, cap.lit], [0.5, cap.base], [1, cap.shade]]));
    fillEllipse(g, cx + cw * 0.32, cy + ch * 0.3, cw * 0.18, ch * 0.13, rgba('#ffffff', 0.7), -0.3);
  }
}

/** The lights going down for The Dark: a deep plum veil, thicker at the edges, `alpha` thick at its middle. */
export function drawDarkVeil(ctx: G, w: number, h: number, alpha: number): void {
  ctx.save();
  ctx.fillStyle = radial(ctx, w / 2, h * 0.6, 0, Math.hypot(w, h) * 0.6, [[0, rgba(DEEP_PLUM, alpha * 0.8)], [1, rgba(DEEP_PLUM, Math.min(0.9, alpha * 1.35))]]);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** How an arena prop's parts stand out: drawn 16 blocks (32 layout px) square, so a fine ring and edge. */
const PROP: Weight = { ring: 1.4, edge: [1.3, 1.9] };

/** A crescent: the circle (x, y, r) less the circle (ix, iy, ir) over its right side, its two tips rounded. */
function crescent(x: number, y: number, r: number, ix: number, iy: number, ir: number): Path {
  const dx = ix - x, dy = iy - y, d = Math.hypot(dx, dy);
  const a = (r * r - ir * ir + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, r * r - a * a));
  const mx = x + (a * dx) / d, my = y + (a * dy) / d;
  const tips: [Pt, Pt] = [[mx + (hh * dy) / d, my - (hh * dx) / d], [mx - (hh * dy) / d, my + (hh * dx) / d]];
  const angle = (p: Pt, ox: number, oy: number): number => Math.atan2(p[1] - oy, p[0] - ox);
  const pts: Pt[] = [];
  /** Points round the circle (ox, oy, or) from `from` to `to`, the way that passes (or, `through` false, misses) angle `at`. */
  const sweep = (ox: number, oy: number, or: number, from: Pt, to: Pt, at: number, through: boolean): void => {
    const a0 = angle(from, ox, oy);
    let span = (((angle(to, ox, oy) - a0) % TAU) + TAU) % TAU;
    const passes = (((at - a0) % TAU) + TAU) % TAU < span;
    if (passes !== through) span -= TAU;
    for (let i = 0; i < 24; i++) {
      const t = a0 + (span * i) / 24;
      pts.push([ox + Math.cos(t) * or, oy + Math.sin(t) * or]);
    }
  };
  // the outer circle round the side away from the inner one, then the inner circle back round the side facing the outer's middle
  sweep(x, y, r, tips[0], tips[1], Math.atan2(dy, dx), false);
  sweep(ix, iy, ir, tips[1], tips[0], Math.atan2(-dy, -dx), true);
  return rounded(pts, 2.5);
}

/** A teardrop, its round bottom about (x, y) `r` across, its point `tall` above that middle. */
function drop(x: number, y: number, r: number, tall: number): Path {
  return (g) => {
    g.moveTo(x, y - tall);
    g.bezierCurveTo(x + r * 0.3, y - tall * 0.55, x + r, y - r * 0.7, x + r, y);
    g.arc(x, y, r, 0, Math.PI);
    g.bezierCurveTo(x - r, y - r * 0.7, x - r * 0.3, y - tall * 0.55, x, y - tall);
    g.closePath();
  };
}

const STORM = union(oval(30, 30, 20, 16), oval(53, 22, 23, 19), oval(75, 31, 19, 15), box(8, 28, 86, 21, 10));
const BOLT = rounded([[38, 50], [60, 50], [52, 64], [72, 64], [36, 98], [45, 75], [27, 75]], 2.6);

function thunderProp(g: G): void {
  part(g, STORM, { ...tone(mix(FROST, DUSK, 0.12)), lit: '#ffffff' }, lit(34, 14, 70), PROP);
  inlay(g, STORM, oval(50, 68, 54, 26), tone(mix(DUSK, FROST, 0.3)), lit(40, 44, 60));
  glint(g, STORM, 30, 20, 9, 5, 0.6);
  part(g, BOLT, gold(), lit(44, 56, 40), PROP);
  glint(g, BOLT, 46, 55, 4, 2.4, 0.7, -0.3);
}

const MOON = crescent(32, 46, 30, 47, 38, 25);
const TWINKLES: readonly [number, number, number][] = [[76, 18, 11], [80, 78, 10], [93, 46, 5]];

function darkProp(g: G): void {
  part(g, MOON, gold(), lit(14, 30, 60), PROP);
  glint(g, MOON, 12, 40, 3, 9, 0.6, 0.2);
  for (const [x, y, r] of TWINKLES) part(g, star(x, y, 4, r, r * 0.38, 0, 1.4), tone(LAVENDER), lit(x - r * 0.4, y - r * 0.4, r * 1.4), PROP);
  for (const [x, y, r] of [[62, 46, 2.6], [88, 60, 2.2], [56, 82, 2.4]] as const) fillCircle(g, x, y, r, CREAM);
}

const BIG_DROP = drop(50, 44, 15, 40);
const SMALL_DROPS: readonly Path[] = [drop(14, 24, 6, 15), drop(86, 24, 6, 15), drop(24, 56, 5, 13), drop(76, 56, 5, 13)];
const PUDDLE = oval(50, 79, 46, 15);

function waterProp(g: G): void {
  const water = tone(TEAL);
  part(g, PUDDLE, water, lit(30, 70, 60), PROP);
  inlay(g, PUDDLE, oval(50, 80, 28, 7), tone(mix(TEAL, '#ffffff', 0.25)), lit(40, 76, 30));
  glint(g, PUDDLE, 26, 74, 9, 2.6, 0.55, 0);
  for (const d of SMALL_DROPS) part(g, d, water, lit(40, 30, 60), PROP);
  part(g, BIG_DROP, water, lit(44, 30, 30), PROP);
  glint(g, BIG_DROP, 44, 36, 3.6, 7, 0.75, 0.3);
}

const SPEAKER = box(6, 37, 30, 27, 6);
const HORN = rounded([[33, 40], [66, 12], [72, 14], [72, 86], [66, 88], [33, 60]], 4);
const MOUTH = oval(70, 50, 7, 37);
const WAVES: readonly Path[] = [capsule([81, 27], [90, 18], 7), capsule([84, 50], [93, 50], 6.5), capsule([81, 73], [90, 82], 7)];

function noiseProp(g: G): void {
  const orange = tone(ORANGE);
  part(g, SPEAKER, orange, lit(14, 40, 30), PROP);
  part(g, HORN, orange, lit(42, 24, 60), PROP);
  inlay(g, HORN, box(36, 44, 30, 12, 4), tone(mix(ORANGE, CREAM, 0.55)), lit(40, 46, 30));
  part(g, MOUTH, tone(shade(ORANGE, -0.18)), lit(68, 30, 40), PROP);
  glint(g, HORN, 48, 32, 8, 3, 0.55, -0.6);
  for (const w of WAVES) part(g, w, gold(), lit(84, 30, 30), PROP);
}

const BEETLE = oval(50, 60, 31, 29);
const HEAD = oval(50, 31, 15, 10);
const LEGS: readonly Path[] = [
  capsule([24, 50], [8, 44], 4), capsule([22, 64], [6, 70], 4), capsule([28, 78], [14, 92], 4),
  capsule([76, 50], [92, 44], 4), capsule([78, 64], [94, 70], 4), capsule([72, 78], [86, 92], 4),
  capsule([44, 23], [36, 8], 3.4), capsule([56, 23], [64, 8], 3.4),
];

function bugsProp(g: G): void {
  const legs = tone(DUSK);
  for (const l of LEGS) part(g, l, legs, lit(40, 40, 60), PROP);
  for (const [x, y] of [[36, 7], [64, 7]] as const) part(g, oval(x, y, 4.5, 4.5), legs, lit(x - 2, y - 2, 6), PROP);
  part(g, HEAD, tone(DUSK), lit(44, 26, 18), PROP);
  part(g, BEETLE, tone(LAVENDER), lit(36, 42, 50), PROP);
  inlay(g, BEETLE, capsule([50, 34], [50, 90], 2.6), tone(shade(LAVENDER, -0.25)), lit(50, 40, 40));
  for (const [x, y, r] of [[36, 58, 5], [64, 58, 5], [40, 74, 3.6], [61, 75, 3.6]] as const) inlay(g, BEETLE, oval(x, y, r, r), tone(mix(LAVENDER, CREAM, 0.6)), lit(x - 1, y - 1, r * 2));
  glint(g, BEETLE, 34, 44, 7, 4, 0.6);
}

const GHOST: Path = (g) => {
  g.moveTo(17, 82);
  g.lineTo(17, 42);
  g.arc(50, 42, 33, Math.PI, TAU);
  g.lineTo(83, 82);
  for (let i = 0; i < 4; i++) {
    const x = 83 - i * 16.5;
    g.quadraticCurveTo(x - 4, 92, x - 8.25, 86);
    g.quadraticCurveTo(x - 12.5, 80, x - 16.5, 84);
  }
  g.closePath();
};

/** The mist the ghost drifts on: soft wisps, each a long soft-edged swirl of lavender fading out at its ends. */
const WISPS: readonly [number, number, number, number, number][] = [[20, 92, 15, 4.6, -0.12], [50, 95, 17, 4, 0.06], [80, 92, 14, 4.6, 0.14], [34, 88, 9, 2.6, 0.2], [66, 89, 9, 2.6, -0.18]];

function ghostProp(g: G): void {
  for (const [x, y, rx, ry, a] of WISPS) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(1, ry / rx);
    fillCircle(g, 0, 0, rx, radial(g, -rx * 0.2, -rx * 0.25, 0, rx, [[0, rgba(mix(LAVENDER, '#ffffff', 0.3), 0.85)], [0.5, rgba(LAVENDER, 0.55)], [1, rgba(LAVENDER, 0)]]));
    g.restore();
  }
  part(g, GHOST, { ...tone(FROST), lit: '#ffffff', shade: mix(FROST, LAVENDER, 0.25), rim: mix(FROST, LAVENDER, 0.55) }, lit(34, 20, 70), PROP);
  for (const x of [38, 62]) {
    fillPath(g, oval(x, 40, 4.6, 6.4), PLUM);
    fillCircle(g, x - 1.5, 37.6, 1.6, rgba('#ffffff', 0.85));
  }
  fillPath(g, oval(50, 53, 3.4, 4.2), mix(PLUM, DUSK, 0.4));
  for (const x of [28, 72]) fillPath(g, oval(x, 50, 6, 3.4), rgba(LAVENDER, 0.45));
  glint(g, GHOST, 32, 24, 7, 4, 0.6);
}

const PROP_PAINTS: Readonly<Record<ArenaProp, Paint>> = {
  thunder: thunderProp, 'the-dark': darkProp, water: waterProp, 'loud-noises': noiseProp, bugs: bugsProp, ghosts: ghostProp,
};

/** Paints a prop into its 100-unit box (for the gallery). An unknown prop paints nothing. */
export function paintArenaProp(g: G, prop: ArenaProp, size: number): void {
  const paint = Object.hasOwn(PROP_PAINTS, prop) ? PROP_PAINTS[prop] : undefined;
  if (!paint) return;
  g.save();
  g.scale(size / 100, size / 100);
  paint(g);
  g.restore();
}

/** Draws an arena prop in the square `size` at (x, y): one picture per prop and size, blitted unscaled. */
export function drawArenaProp(ctx: G, prop: ArenaProp, x: number, y: number, size: number): void {
  const paint = Object.hasOwn(PROP_PAINTS, prop) ? PROP_PAINTS[prop] : undefined;
  if (paint) drawSquarePicture(ctx, `arena:${prop}`, x, y, size, paint, canvasDensityOf(ctx));
}
