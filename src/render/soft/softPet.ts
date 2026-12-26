import type { Stage } from '../../core/types';
import type { FormDef } from '../../data';
import { colorsFor } from '../recolor';
import type { FrameKey } from '../sprites';
import { linear, mix, radial, rgba, shade } from './softKit';

// Art, not frozen, never in a save: the kit every soft pet is drawn with (soft art, phase 2). It imports nothing from
// pets/ (each species imports only this kit; softPetDraw.ts holds the registry and the path that draws a pet), so a
// species may use the kit at its top level. A species is one drawing (src/render/soft/pets/<key>.ts) made of these
// parts, in a unit box 100 wide and 100 tall:
// feet on y = 100, centred on x = 50, reaching at most 2 layout px past the top and sides. The phase 1 rules hold: soft
// rounded shapes, no outlines (an edge is a darker shade of the part's own colour, to its lower right), lit from the top
// left, a highlight, big eyes that shine, cheek blush, and a soft shadow on the ground. Every colour comes from the form.

type G = CanvasRenderingContext2D;
export type Pt = readonly [number, number];
/** Adds one closed shape (or several) to the current path, without beginning or filling it. */
export type Path = (g: G) => void;

/** The eight colours of a form, by role: `dark` is the outline role, used only as the darkest tone (pupils, mouths). */
export type PetTones = { dark: string; main: string; light: string; accent: string; eye: string; shine: string; pattern: string; extra: string };

export function petTones(form: FormDef): PetTones {
  const [, dark, main, light, accent, eye, shine, pattern, extra] = colorsFor(form) as string[];
  return { dark: dark!, main: main!, light: light!, accent: accent!, eye: eye!, shine: shine!, pattern: pattern!, extra: extra! };
}

/** What one picture of a pet shows: its stage, its frame (pose and expression), its colours and its pattern (0 none). */
export interface PetPaint { stage: Stage; frame: FrameKey; tones: PetTones; pattern: 0 | 1 | 2 | 3 }

export interface SoftSpecies {
  /**
   * Paints the pet into the unit box (100 × 100, feet on y = 100, centre on x = 50). The head must be painted with
   * `head`, the eyes with `eyes` and the mouth with `mouth` (or `beak`): the shared tests (softPet.test.ts) watch
   * those three parts to find the head, the face and the mouth, and check the anchors against them. A species that
   * paints its head another way fails "the head anchor ... on top of the head" (no head under the anchor); one that
   * paints its eyes another way fails it too (no eyes found); one that paints its mouth another way fails "the neck
   * anchor ... under the chin and the mouth" (no mouth found). Hats are placed by those anchors (Task 8), so a species
   * that skipped the parts would also wear its hats wherever its untested anchors say.
   */
  paint(g: G, p: PetPaint): void;
  /**
   * Where a worn item sits, in the unit box, for the stage and frame (it moves with the pose):
   * - 'head': the point where a hat's BOTTOM centre sits, on top of the head (the head painted within 3 units under
   *   it, every eye below it); `w` is the SOLID head's width at that height: the head as `head` paints it, which is
   *   the solid head alone, so quills, tufts, gills and ears (other parts) never count. A hat is as wide as the head
   *   it sits on, not the spikes round it.
   * - 'neck': the point where a neck item's TOP centre sits, just under the chin (below the head's lowest painted point
   *   and below the mouth); `w` is the neck's width there, inside the body's painted width.
   */
  anchor(stage: Stage, frame: FrameKey, spot: 'head' | 'neck'): { x: number; y: number; w: number };
}

/** A frame a species knows how to paint: any other (a frame from a newer version) paints as idle0. */
export function frameOf(frame: FrameKey): FrameKey {
  return frame === 'idle1' || frame === 'eat' || frame === 'sleep' || frame === 'happy' || frame === 'sad' ? frame : 'idle0';
}

/**
 * The anchor most species use (see SoftSpecies.anchor): each stage's build holds its head centre (hx, hy) and its
 * crown and neck (a y offset from the head centre, and the width there); each pose drops the head by `drop`.
 */
export function crownAnchors(
  builds: Record<Stage, { hx: number; hy: number; crown: Pt; neck: Pt }>, poses: Record<FrameKey, { drop: number }>,
): SoftSpecies['anchor'] {
  return (stage, frame, spot) => {
    const b = builds[stage === 'adult' ? 'adult' : 'baby'];
    const [dy, w] = spot === 'head' ? b.crown : b.neck;
    return { x: b.hx, y: b.hy + poses[frameOf(frame)].drop + dy, w };
  };
}

/**
 * The anchor of a jelly (see SoftSpecies.anchor; a slime's, or a hybrid's made of jelly): each stage's build holds its
 * crown and neck (a y in the box, and the width there), centred on x = 50; each pose squashes the jelly across by `sx`
 * and up by `sy` about its base `y = base` (see squashed), and the anchors with it.
 */
export function jellyAnchors(
  builds: Record<Stage, { crown: Pt; neck: Pt }>, poses: Record<FrameKey, { sx: number; sy: number }>, base: number,
): SoftSpecies['anchor'] {
  return (stage, frame, spot) => {
    const b = builds[stage === 'adult' ? 'adult' : 'baby'];
    const pose = poses[frameOf(frame)];
    const [y, w] = spot === 'head' ? b.crown : b.neck;
    return { x: 50, y: squashed([50, y], pose.sx, pose.sy, base)[1], w: w * pose.sx };
  };
}

/** A pattern a species knows: any other paints as none. */
export const patternOf = (n: number): 0 | 1 | 2 | 3 => (n === 1 || n === 2 || n === 3 ? n : 0);

// ---------- tones ----------

/** One colour as a part is painted in it: lit toward the top left, shaded toward the lower right, its own-colour edge. */
export interface Tone { base: string; lit: string; shade: string; rim: string }

/** While a silhouette is painted: every tone flat, and no ground shadow. */
let flat = false;

/** Runs `paint` as a silhouette: every tone flat (its own colour), and no ground shadow, shine, glint or blush. */
export function paintFlat(paint: () => void): void {
  flat = true;
  try {
    paint();
  } finally {
    flat = false;
  }
}

/** `c` lifted toward white by `a` (a highlight, a tongue); unchanged in a silhouette. */
const lift = (c: string, a: number): string => (flat ? c : mix(c, '#ffffff', a));

/** Lightness of a #rrggbb colour, 0 to 1. */
function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** A colour's tones. Pale colours are shaded a little more, so a white fox still has a dark side and an edge. */
export function tone(c: string): Tone {
  if (flat) return { base: c, lit: c, shade: c, rim: c };
  const pale = lightness(c) > 0.82 ? 0.06 : 0;
  return { base: c, lit: mix(c, '#ffffff', 0.32), shade: shade(c, -0.11 - pale), rim: shade(c, -0.3 - pale) };
}

// ---------- shapes ----------

const TAU = Math.PI * 2;

/** An ellipse (turned by `rot`). */
export const oval = (x: number, y: number, rx: number, ry: number, rot = 0): Path => (g) => {
  g.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
};

/** Points wound clockwise on screen, so shapes added to one path fill (and clip) as one. */
function clockwise(pts: readonly Pt[]): readonly Pt[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[(i + 1) % pts.length]!;
    area += x0 * y1 - x1 * y0;
  }
  return area >= 0 ? pts : [...pts].reverse();
}

/** A soft closed curve round its points: it passes the midpoints of the sides, each point pulling it round. */
export const blob = (raw: readonly Pt[]): Path => (g) => {
  const pts = clockwise(raw);
  const n = pts.length;
  const mid = (i: number): Pt => [(pts[i]![0] + pts[(i + 1) % n]![0]) / 2, (pts[i]![1] + pts[(i + 1) % n]![1]) / 2];
  const [sx, sy] = mid(n - 1);
  g.moveTo(sx, sy);
  for (let i = 0; i < n; i++) {
    const [mx, my] = mid(i);
    g.quadraticCurveTo(pts[i]![0], pts[i]![1], mx, my);
  }
  g.closePath();
};

/** A rod with round ends from `a` to `b`, `w0` thick at `a` and `w1` at `b` (the same by default): a leg, an arm, a flipper. */
export const capsule = (a: Pt, b: Pt, w0: number, w1 = w0): Path => (g) => {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const r0 = w0 / 2, r1 = w1 / 2;
  // the sides touch both ends: turned out by s when one end is wider
  const s = Math.asin(Math.max(-1, Math.min(1, (r0 - r1) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1))));
  const q = Math.PI / 2 + s;
  g.moveTo(b[0] + r1 * Math.cos(t - q), b[1] + r1 * Math.sin(t - q));
  g.arc(b[0], b[1], r1, t - q, t + q);
  g.arc(a[0], a[1], r0, t + q, t + Math.PI * 2 - q);
  g.closePath();
};

/** The point `s` of the way from `p` to `q` (0 at p, 1 at q; past them below 0 or above 1). */
export const lerp = (p: Pt, q: Pt, s: number): Pt => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];

/**
 * `p` turned `a` radians about `o`, clockwise on screen (y runs down). A part on the left turned by `a` mirrors one on
 * the right turned by `-a`: an ear, a gill or a leaf falling out or standing up on both sides.
 */
export const turned = ([x, y]: Pt, [ox, oy]: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a);
  return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c];
};

/** The point at s (0 to 1) on the curve from `a` pulled toward `c` to `b`, and the unit direction it runs there. */
function curveAt(a: Pt, c: Pt, b: Pt, s: number): [Pt, Pt] {
  const u = 1 - s, tx = u * (c[0] - a[0]) + s * (b[0] - c[0]), ty = u * (c[1] - a[1]) + s * (b[1] - c[1]), l = Math.hypot(tx, ty) || 1;
  return [[u * u * a[0] + 2 * u * s * c[0] + s * s * b[0], u * u * a[1] + 2 * u * s * c[1] + s * s * b[1]], [tx / l, ty / l]];
}

/** Several shapes as one path. */
export const union = (...paths: readonly Path[]): Path => (g) => {
  for (const p of paths) p(g);
};

/** `p` moved by (dx, dy). */
export const moved = (p: Path, dx: number, dy: number): Path => (g) => {
  g.save();
  g.translate(dx, dy);
  p(g);
  g.restore();
};

/** Fills `path` (begun afresh) with `fill`. */
export function fillPath(g: G, path: Path, fill: string | CanvasGradient): void {
  g.beginPath();
  path(g);
  g.fillStyle = fill;
  g.fill();
}

/** `n` + 1 points along the curve from `a` pulled toward `c` to `b`. */
export function curve(a: Pt, c: Pt, b: Pt, n = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n, u = 1 - s;
    out.push([u * u * a[0] + 2 * u * s * c[0] + s * s * b[0], u * u * a[1] + 2 * u * s * c[1] + s * s * b[1]]);
  }
  return out;
}

/** A closed shape through `pts` (wound either way) with each corner rounded by up to `r`. */
export const rounded = (pts: readonly Pt[], r: number): Path => (g) => {
  const n = pts.length;
  const at = (i: number): Pt => pts[((i % n) + n) % n]!;
  const toward = (p: Pt, q: Pt, d: number): Pt => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, k = Math.min(d, l / 2) / l;
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  };
  for (let i = 0; i < n; i++) {
    const p = at(i), a = toward(p, at(i - 1), r), b = toward(p, at(i + 1), r);
    if (i === 0) g.moveTo(...a);
    else g.lineTo(...a);
    g.quadraticCurveTo(p[0], p[1], b[0], b[1]);
  }
  g.closePath();
};

/** A star of `n` points about (x, y), from `r1` (the points) to `r0` (between them), turned `a` from upright; its points rounded `round`. */
export function star(x: number, y: number, n: number, r1: number, r0: number, a = 0, round = 2.5): Path {
  const pts: Pt[] = [];
  for (let i = 0; i < 2 * n; i++) {
    const t = a + (i / (2 * n)) * Math.PI * 2, r = i % 2 ? r0 : r1;
    pts.push([x + Math.sin(t) * r, y - Math.cos(t) * r]);
  }
  return rounded(pts, round);
}

/**
 * A small chevron, its point at (x, y - up) and its two arms reaching `half` to each side and `down` below y, `w` thick
 * (a fleck of lichen).
 */
export const chevron = (x: number, y: number, half: number, down: number, up: number, w: number): Path =>
  union(capsule([x - half, y + down], [x, y - up], w), capsule([x, y - up], [x + half, y + down], w));

// ---------- parts ----------

/** Where the light falls on a part: the lit spot (x, y) and how far the light reaches from it to the shaded side. */
export interface Lit { x: number; y: number; r: number }

/** How far a part's own-colour edge shows below and to the right of it, in units. */
const EDGE: Pt = [1.3, 1.9];

/**
 * A rounded part standing out from what is behind it: its own-colour edge to the lower right, then the part lit from
 * the top left. Body, head, haunch, wing and tail are all this.
 */
export function body(g: G, shape: Path, c: Tone, lit: Lit): void {
  fillPath(g, moved(shape, EDGE[0], EDGE[1]), c.rim);
  fillPath(g, shape, radial(g, lit.x, lit.y, 0, lit.r, [[0, c.lit], [0.5, c.base], [1, c.shade]]));
}

/** A marking on a head (a mask, a face disc, a muzzle): its shape, its tone and where its light falls. */
export interface Marking { shape: Path; c: Tone; lit: Lit }

/**
 * The head: a body part with a soft highlight on its top left, where the light catches the fur, and its markings on
 * it. Where a marking reaches the head's edge, the edge below it is the marking's own shade, softer than the fur's
 * (a pale mask over a pale chest must not read as a shelf).
 */
export function head(g: G, shape: Path, c: Tone, lit: Lit, sheen: readonly [number, number, number, number] | null, marks: readonly Marking[] = []): void {
  const edge = moved(shape, EDGE[0], EDGE[1]);
  fillPath(g, edge, c.rim);
  if (marks.length) clipToBody(g, edge, () => { for (const m of marks) fillPath(g, moved(m.shape, EDGE[0], EDGE[1]), mix(m.c.shade, m.c.rim, 0.45)); });
  fillPath(g, shape, radial(g, lit.x, lit.y, 0, lit.r, [[0, c.lit], [0.5, c.base], [1, c.shade]]));
  clipToBody(g, shape, () => {
    if (!flat && sheen) {
      const [x, y, rx, ry] = sheen;
      fillPath(g, oval(x, y, rx, ry, -0.5), rgba(lift(c.base, 0.7), 0.34));
    }
    for (const m of marks) patch(g, m.shape, m.c, m.lit);
  });
}

/** A marking lying on a part (a belly, a muzzle, a bib): no edge of its own, lit as the part it lies on. */
export function patch(g: G, shape: Path, c: Tone, lit: Lit): void {
  fillPath(g, shape, radial(g, lit.x, lit.y, 0, lit.r, [[0, c.lit], [0.55, c.base], [1, c.shade]]));
}

/** Draws `paint` clipped to `shape`: a pattern stays on the fur it marks. */
export function clipToBody(g: G, shape: Path, paint: () => void): void {
  g.save();
  g.beginPath();
  shape(g);
  g.clip();
  paint();
  g.restore();
}

/** `shape` filled flat in `colour`, kept to `inside`: a marking that is part of the art (feather scallops, wing dots). */
export function fillIn(g: G, inside: Path, shape: Path, colour: string): void {
  clipToBody(g, inside, () => fillPath(g, shape, colour));
}

/** A pattern mark in the pattern colour, kept to `inside`. */
export function mark(g: G, t: PetTones, inside: Path, shape: Path): void {
  fillIn(g, inside, shape, t.pattern);
}

/**
 * Pattern dots (x, y, r: a little taller than wide), each kept to `inside`; those above `headBelow` are on the head and
 * move down `drop` with it (speckles over a bird's head, wings and belly).
 */
export function speckles(g: G, t: PetTones, inside: Path, dots: readonly (readonly [number, number, number])[], drop = 0, headBelow = -Infinity): void {
  for (const [x, y, r] of dots) mark(g, t, inside, oval(x, y + (y < headBelow ? drop : 0), r, r * 0.9));
}

/** The soft shadow on the ground under the feet, `w` wide about `cx`, darkest a little to the lower right. */
export function groundShadow(g: G, t: PetTones, cx: number, w: number): void {
  if (flat) return;
  const rx = w / 2, ry = 3.4, cy = 96.4;
  const c = rgba(t.dark, 0.26);
  g.save();
  g.translate(cx, cy);
  g.scale(1, ry / rx);
  fillPath(g, oval(0, 0, rx, rx), radial(g, 2, 0, 0, rx, [[0, c], [0.6, rgba(t.dark, 0.14)], [1, rgba(t.dark, 0)]]));
  g.restore();
}

/** A pointed ear from its base centre to its tip, `w` wide at the base: its path, to clip a tip or a marking to. */
export function earPath(base: Pt, tip: Pt, w: number): Path {
  const dx = tip[0] - base[0], dy = tip[1] - base[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len; // across the ear
  const at = (along: number, across: number): Pt => [base[0] + dx * along + nx * across, base[1] + dy * along + ny * across];
  return blob([at(-0.18, 0), at(0, -w / 2), at(0.55, -w * 0.36), at(0.94, -w * 0.06), at(1.02, 0), at(0.94, w * 0.06), at(0.55, w * 0.36), at(0, w / 2)]);
}

/** A long ear's outline (a rabbit's), from its base centre to its tip, `w` across at its widest, past its middle; round at the tip. */
function longEarPath(base: Pt, tip: Pt, w: number): Path {
  const dx = tip[0] - base[0], dy = tip[1] - base[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  const at = (along: number, across: number): Pt => [base[0] + dx * along + nx * across * w, base[1] + dy * along + ny * across * w];
  return blob([at(-0.12, 0), at(0, -0.36), at(0.56, -0.5), at(0.9, -0.4), at(1, -0.15), at(1, 0.15), at(0.9, 0.4), at(0.56, 0.5), at(0, 0.36)]);
}

/** How an ear is drawn: `long`, a rabbit's (see ear); `tipColour`, its tip in that colour (dark tips, or a pattern's). */
export interface EarLook { long?: boolean; tipColour?: string }

/**
 * An ear from its base centre to its tip, `w` across at its base: pointed (a fox's, see earPath), or with `long` a
 * rabbit's (widest past its middle, round at the tip). The outer ear in the fur's tone with its edge, the inner ear in
 * `inner` (none for a closed ear, or one that shows none), and the tip in `tipColour` when given. A body part. Its path.
 */
export function ear(g: G, c: Tone, inner: string | null, base: Pt, tip: Pt, w: number, { long = false, tipColour }: EarLook = {}): Path {
  const outline = long ? longEarPath : earPath, len = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
  const shape = outline(base, tip, w), from = lerp(base, tip, long ? 0.16 : 0.14);
  body(g, shape, c, { x: tip[0] - (long ? 3 : 4), y: tip[1] + (long ? 5 : 6), r: len * 1.1 });
  if (inner) patch(g, outline(from, lerp(base, tip, long ? 0.9 : 0.8), w * (long ? 0.48 : 0.52)), tone(inner), long ? { x: tip[0] - 2, y: tip[1] + 6, r: w * 3 } : { x: from[0], y: from[1], r: w });
  if (tipColour) earTip(g, base, tip, w, tipColour, long);
  return shape;
}

/** A long ear (a rabbit's, a jackalope's): `ear` with `long`. Its path. */
export const longEar = (g: G, c: Tone, inner: string | null, base: Pt, tip: Pt, w: number): Path => ear(g, c, inner, base, tip, w, { long: true });

/** An ear's tip in one colour (its last third), its edge curving across the ear, kept to the ear's outline (a long one's with `long`). */
export function earTip(g: G, base: Pt, tip: Pt, w: number, colour: string, long = false): void {
  const from: Pt = [base[0] + (tip[0] - base[0]) * 0.64, base[1] + (tip[1] - base[1]) * 0.64];
  if (long) clipToBody(g, longEarPath(base, tip, w), () => fillPath(g, longEarPath(from, tip, w * 1.4), colour));
  else clipToBody(g, earPath(base, tip, w), () => fillPath(g, earPath(from, tip, w * 0.56), colour));
}

/**
 * A limb (leg, arm, flipper, gill) from `a` to `b`, `w0` thick at `a` tapering to `w1` at `b`, standing out from
 * the body: its own-colour edge to the lower right, and shaded across its width (never end to end), lit on the side
 * that faces the top left, whichever way it points. Its path.
 */
export function limb(g: G, c: Tone, a: Pt, b: Pt, w0: number, w1 = w0): Path {
  const shape = capsule(a, b, w0, w1);
  fillPath(g, moved(shape, EDGE[0] * 0.8, EDGE[1] * 0.6), c.rim);
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  // the normal on the lit side: of the two, the one pointing more toward the top left
  let nx = -dy / len, ny = dx / len;
  if (nx + ny > 0) { nx = -nx; ny = -ny; }
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, r = Math.max(w0, w1) / 2;
  fillPath(g, shape, linear(g, mx + nx * r, my + ny * r, mx - nx * r, my - ny * r, [[0, c.lit], [0.4, c.base], [1, c.shade]]));
  return shape;
}

/** A paw (or foot) at the end of a limb: a soft oval. */
export function paw(g: G, c: Tone, x: number, y: number, rx: number, ry: number): Path {
  const shape = oval(x, y, rx, ry);
  fillPath(g, moved(shape, 0.6, 1), c.rim);
  fillPath(g, shape, radial(g, x - rx * 0.4, y - ry * 0.6, 0, rx * 1.6, [[0, c.lit], [0.6, c.base], [1, c.shade]]));
  return shape;
}

/**
 * A tail along a curve (from `from`, pulled toward `via`, to `to`): `w0` thick where it leaves the body, `wMid` at its
 * fullest, ending in a round tip `wEnd` across. Its path, for its tip and markings.
 */
export function tailPath(from: Pt, via: Pt, to: Pt, w0: number, wMid: number, wEnd: number): Path {
  const N = 8;
  const left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N, [[x, y], [tx, ty]] = curveAt(from, via, to, s);
    // fullest a little past the middle, easing to the tip
    const w = s < 0.6 ? w0 + (wMid - w0) * Math.sin((s / 0.6) * (Math.PI / 2)) : wMid + (wEnd - wMid) * ((s - 0.6) / 0.4) ** 2;
    left.push([x - ty * w / 2, y + tx * w / 2]);
    right.push([x + ty * w / 2, y - tx * w / 2]);
    if (i === N) {
      // the round tip, past the end of the curve
      left.push([x + tx * w * 0.42 - ty * w * 0.3, y + ty * w * 0.42 + tx * w * 0.3]);
      right.push([x + tx * w * 0.42 + ty * w * 0.3, y + ty * w * 0.42 - tx * w * 0.3]);
    }
  }
  return blob([...left, ...right.reverse()]);
}

/** A tail (see tailPath), lit from the top left; with `tip`, its tip in `tip.colour`: a round patch `tip.r` about `tip.at`, kept to the tail. */
export function tail(g: G, c: Tone, shape: Path, lit: Lit, tip?: { colour: string; at: Pt; r: number }): void {
  body(g, shape, c, lit);
  if (tip) clipToBody(g, shape, () => patch(g, oval(tip.at[0], tip.at[1], tip.r, tip.r), tone(tip.colour), { x: tip.at[0] - tip.r * 0.4, y: tip.at[1] - tip.r * 0.5, r: tip.r * 1.5 }));
}

/**
 * A wing from its shoulder `at`, `len` long and `w` across, on `side` of the body (-1 its left, 1 its right):
 * folded against the body (a long leaf pointing down, its tip a little out and back), or spread (raised out and up: a
 * fan of three round-ended feathers from the shoulder, the longest outermost, under one smooth covert along its
 * leading edge, so its trailing edge is three soft scallops). A body part: its own-colour edge, lit from the top left.
 * Its path.
 */
export function wing(g: G, c: Tone, at: Pt, len: number, w: number, side: -1 | 1, look: 'folded' | 'spread'): Path {
  const [ax, ay] = at;
  const p = (out: number, down: number): Pt => [ax + side * out, ay + down];
  let shape: Path, pts: Pt[];
  if (look === 'folded') {
    pts = [p(0, -w * 0.12), p(w * 0.56, len * 0.18), p(w * 0.62, len * 0.6), p(w * 0.34, len), p(-w * 0.08, len * 0.74), p(-w * 0.22, len * 0.28)];
    shape = blob(pts);
  } else {
    const root = p(w * 0.08, w * 0.04);
    // each feather: its angle (radians, out and up), its length and its width at the tip (of len)
    const tips = ([[-0.66, 1, 0.42], [-0.28, 0.87, 0.42], [0.12, 0.75, 0.4]] as const).map(([a, l, fw]) => ({ at: p(Math.cos(a) * len * l, Math.sin(a) * len * l), r: (len * fw) / 2 }));
    const covert: Pt[] = [p(-w * 0.16, -w * 0.28), p(len * 0.26, -len * 0.4), p(len * 0.56, -len * 0.5), p(len * 0.66, -len * 0.12), p(len * 0.4, len * 0.12), p(len * 0.1, w * 0.34)];
    shape = union(...tips.map((f) => capsule(root, f.at, w * 0.62, f.r * 2)), blob(covert));
    pts = [...covert, ...tips.flatMap((f) => [[f.at[0] - f.r, f.at[1] - f.r], [f.at[0] + f.r, f.at[1] + f.r]] as Pt[])];
  }
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  body(g, shape, c, { x: x0 + (x1 - x0) * 0.3, y: y0 + (y1 - y0) * 0.25, r: Math.max(x1 - x0, y1 - y0) });
  return shape;
}

/**
 * An owl's two wings at its sides, from shoulders (cx ± x, y), `len` long and `w` across (see wing): folded, dotted with
 * `dots` in `dotColour` (each down and out along the wing, of its length and width); or spread (happy), half as long
 * and lifted out. Their paths, left then right.
 */
export function owlWings(g: G, c: Tone, cx: number, [x, y, len, w]: readonly [number, number, number, number], spread: boolean, dots: readonly Pt[] = [], dotColour = ''): Path[] {
  return ([-1, 1] as const).map((side) => {
    const at: Pt = [cx + side * x, y];
    const shape = spread ? wing(g, c, [cx + side * (x - 4), y + 4], len * 0.5, w, side, 'spread') : wing(g, c, at, len, w, side, 'folded');
    if (!spread && dots.length) fillIn(g, shape, union(...dots.map(([down, out]) => oval(at[0] + side * w * (out - 0.1), at[1] + len * down, 1.6, 1.9))), dotColour);
    return shape;
  });
}

/** A feather scallop: a little "u" of a feather's tip, `w` wide, hanging from (x, y). */
export const scallop = (x: number, y: number, w: number): Path => (g) => {
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(x, y + w * 0.78, x + w / 2, y);
  g.quadraticCurveTo(x, y + w * 0.4, x - w / 2, y);
  g.closePath();
};

/** A ring round an eye at (x, y), from radius r0 out to r1, a little taller than wide: the hole left open. */
export const eyeRing = (x: number, y: number, r0: number, r1: number): Path => (g) => {
  g.moveTo(x + r1, y);
  g.ellipse(x, y, r1, r1 * 1.06, 0, 0, Math.PI * 2);
  g.moveTo(x + r0, y);
  g.ellipse(x, y, r0, r0 * 1.06, 0, Math.PI * 2, 0, true);
};

/** The inside of an open mouth or beak: the dark tone warmed by the accent. */
const mouthInside = (t: PetTones): string => mix(t.dark, t.accent, 0.28);

/**
 * A beak hanging from (x, y), the middle of its top, `w` wide and `h` long, pointing down: closed (one rounded
 * point), or open (eating, singing: the upper and lower halves apart, the inside showing). Lit from the top left, its
 * own-colour edge small. Its path.
 */
export function beak(g: G, c: Tone, t: PetTones, x: number, y: number, w: number, h: number, open = false): Path {
  const lit: Lit = { x: x - w * 0.25, y: y + h * 0.15, r: Math.max(w, h) * 0.9 };
  const part = (shape: Path): void => {
    fillPath(g, moved(shape, 0.6, 0.9), c.rim);
    fillPath(g, shape, radial(g, lit.x, lit.y, 0, lit.r, [[0, c.lit], [0.5, c.base], [1, c.shade]]));
  };
  if (!open) {
    const shape = blob([[x - w / 2, y], [x + w / 2, y], [x + w * 0.2, y + h * 0.78], [x, y + h], [x - w * 0.2, y + h * 0.78]]);
    part(shape);
    return shape;
  }
  // open: the upper half a short hooked cap, the lower a small cup well below it, the inside showing between them
  const upper = blob([[x - w / 2, y], [x + w / 2, y], [x + w * 0.3, y + h * 0.36], [x, y + h * 0.5], [x - w * 0.3, y + h * 0.36]]);
  const lower = blob([[x - w * 0.32, y + h * 0.7], [x + w * 0.32, y + h * 0.7], [x + w * 0.13, y + h * 0.98], [x - w * 0.13, y + h * 0.98]]);
  fillPath(g, oval(x, y + h * 0.62, w * 0.34, h * 0.2), mouthInside(t));
  part(lower);
  part(upper);
  return union(upper, lower);
}

// ---------- spines, gills, bird bodies, toes, tail bands, face masks ----------

/** A ring of spines round an oval (cx, cy, rx, ry): `n` spines `len` long along it from angle `a0` to `a1` (radians, clockwise from the right), each leaning `sweep` of a spine's spacing along it. */
export interface SpineRing { cx: number; cy: number; rx: number; ry: number; n: number; len: number; a0: number; a1: number; sweep?: number }

/** The point at angle `a` on the ring's oval, pushed `out` along the oval's normal. */
function ringAt(r: SpineRing, a: number, out = 0): Pt {
  const nx = r.ry * Math.cos(a), ny = r.rx * Math.sin(a), l = Math.hypot(nx, ny) || 1;
  return [r.cx + r.rx * Math.cos(a) + (nx / l) * out, r.cy + r.ry * Math.sin(a) + (ny / l) * out];
}

/**
 * The oval with its spines (a hedgehog's back, a thistle's): straight-sided spines with soft round points, side by
 * side along a0 to a1, the rest of the oval smooth. With `from` > 0, only each spine's tip past that fraction of it
 * (a tipped pattern). Its path.
 */
export const spinePath = (r: SpineRing, from = 0): Path => (g) => {
  const step = (r.a1 - r.a0) / r.n;
  if (!from) g.moveTo(...ringAt(r, r.a0));
  for (let i = 0; i < r.n; i++) {
    const b0 = ringAt(r, r.a0 + i * step), b1 = ringAt(r, r.a0 + (i + 1) * step), tip = ringAt(r, r.a0 + (i + 0.5 + (r.sweep ?? 0)) * step, r.len);
    if (from) g.moveTo(...lerp(b0, tip, from));
    g.lineTo(...lerp(b0, tip, 0.74));
    g.quadraticCurveTo(tip[0], tip[1], ...lerp(b1, tip, 0.74));
    g.lineTo(...lerp(b1, tip, from));
    if (from) g.closePath();
  }
  if (!from) {
    g.ellipse(r.cx, r.cy, r.rx, r.ry, 0, r.a1, r.a0 + TAU);
    g.closePath();
  }
};

/**
 * The dark in a ring's quills (see spinePath), as a path: a streak down the middle of each quill and, for each of
 * `rows` rows inside the oval, a short dash per quill, each row further in and set half a quill along from the last
 * (the first lies between each pair), so the quills read as lying in rows down over the body.
 */
export function quillPath(r: SpineRing, rows = 0): Path {
  const step = (r.a1 - r.a0) / r.n, lean = (r.sweep ?? 0) * step;
  const lines: Path[] = [];
  let wide = 0;
  for (let i = 0; i < r.n; i++) {
    const m = lerp(ringAt(r, r.a0 + i * step), ringAt(r, r.a0 + (i + 1) * step), 0.5), tip = ringAt(r, r.a0 + (i + 0.5) * step + lean, r.len);
    wide = Math.hypot(tip[0] - m[0], tip[1] - m[1]) * 0.26;
    lines.push(capsule(lerp(m, tip, 0.05), lerp(m, tip, 0.8), wide, wide * 0.4));
  }
  for (let k = 1; k <= rows; k++) {
    const off = k % 2 ? 0 : 0.5;
    for (let i = off ? 0 : 1; i < r.n; i++) {
      const at = r.a0 + (i + off) * step;
      lines.push(capsule(ringAt(r, at, -r.len * (0.85 * k + 0.1)), ringAt(r, at + lean, -r.len * (0.85 * k - 0.65)), wide * 0.8, wide * 0.4));
    }
  }
  return union(...lines);
}

/** The dark in a ring's quills (see quillPath) in `colour`, kept to the quills' `shape` (the spines, or a body under them). Nothing in silhouette. */
export function quillStreaks(g: G, r: SpineRing, colour: string, shape: Path, rows = 0): void {
  if (flat) return;
  clipToBody(g, shape, () => fillPath(g, quillPath(r, rows), colour));
}

/** Spines (see spinePath) as a body part, lit from the top left, with a `streak` in each when given (see quillStreaks: the dark in a hedgehog's quills). Its path. */
export function spines(g: G, c: Tone, r: SpineRing, streak?: string): Path {
  const shape = spinePath(r);
  body(g, shape, c, { x: r.cx - r.rx * 0.45, y: r.cy - r.ry * 0.6, r: Math.max(r.rx, r.ry) * 1.6 });
  if (streak) quillStreaks(g, r, streak, shape, 1);
  return shape;
}

/** A gill's frills (see gill): the round frills along both its sides toward its end, as one path (a frilled pattern). */
export function gillFrills(base: Pt, tip: Pt, w: number): Path {
  const dx = tip[0] - base[0], dy = tip[1] - base[1], l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l, ny = dx / l;
  return union(...([[0.5, 1], [0.64, -1], [0.78, 1], [0.9, -1]] as const).map(([s, side]) =>
    oval(base[0] + dx * s + nx * side * w * 0.52, base[1] + dy * s + ny * side * w * 0.52, w * 0.5, w * 0.4, Math.atan2(dy, dx))));
}

/**
 * A gill (an axolotl's): a soft frond from `base` to `tip`, `w` thick, with round frills along both its sides
 * toward its end. A body part: its own-colour edge, lit from the top left. Its path, for a tipped pattern.
 */
export function gill(g: G, c: Tone, base: Pt, tip: Pt, w: number): Path {
  const dx = tip[0] - base[0], dy = tip[1] - base[1], l = Math.hypot(dx, dy) || 1;
  const shape = union(capsule(base, tip, w, w * 1.1), gillFrills(base, tip, w));
  body(g, shape, c, { x: Math.min(base[0], tip[0]) + Math.abs(dx) * 0.3, y: Math.min(base[1], tip[1]), r: l * 1.1 });
  return shape;
}

/** An egg-shaped body (a bird's): centred on `cx`, from `top` to `bottom`, `w` across at its widest, which is lower, and fuller, by `fat` (0 an oval). Its path. */
export function eggPath(cx: number, top: number, bottom: number, w: number, fat = 0.2): Path {
  const cy = (top + bottom) / 2, ry = (bottom - top) / 2;
  const raw = Array.from({ length: 20 }, (_, i): Pt => {
    const a = (i / 20) * TAU;
    return [Math.cos(a) * (1 + fat * Math.sin(a)), Math.sin(a)];
  });
  const most = Math.max(...raw.map((q) => q[0]));
  // the curve passes inside its points: a little out, so it reaches w and the top and bottom
  return blob(raw.map(([x, y]) => [cx + (x / most) * (w / 2) * 1.012, cy + y * ry * 1.012]));
}

/** A bird's foot: `n` round toes side by side, `w` across and `h` tall, their bottoms resting on `y` about `x`, the middle toe a little forward. Its path. */
export function toes(g: G, c: Tone, x: number, y: number, w: number, h: number, n = 3): Path {
  const rx = (w / (2 * n)) * 1.15;
  const parts: Path[] = [];
  for (let i = 0; i < n; i++) {
    const tx = x - w / 2 + rx + ((w - 2 * rx) * i) / Math.max(1, n - 1);
    const mid = i === (n - 1) / 2 ? 0 : h * 0.12;
    parts.push(oval(tx, y - h / 2 - mid, rx, h / 2 - mid / 2));
  }
  const shape = union(...parts);
  fillPath(g, moved(shape, 0.5, 0.7), c.rim);
  fillPath(g, shape, radial(g, x - w * 0.25, y - h, 0, w * 0.8, [[0, c.lit], [0.6, c.base], [1, c.shade]]));
  return shape;
}

/**
 * Bands across a tail: its curve (from, via, to, as tailPath), a band at each fraction `at` along it, `w` along the
 * curve and `across` wide (as wide as the tail, or more), square to the curve there or, with `level`, lying level
 * (rings that stay even, not fanned, round a thick, tightly curled tail that stands up).
 */
export interface Bands { from: Pt; via: Pt; to: Pt; at: readonly number[]; w: number; across?: number; level?: boolean }

/** The bands' path (see Bands), to fill kept to the tail. */
export function bandsPath({ from, via, to, at, w, across = 36, level = false }: Bands): Path {
  return union(...at.map((s): Path => {
    const [[x, y], dir] = curveAt(from, via, to, s), [tx, ty] = level ? [0, -1] : dir;
    const ax = tx * (w / 2), ay = ty * (w / 2), bx = -ty * (across / 2), by = tx * (across / 2);
    const pts = clockwise([[x - ax - bx, y - ay - by], [x + ax - bx, y + ay - by], [x + ax + bx, y + ay + by], [x - ax + bx, y - ay + by]]);
    return (h) => { h.moveTo(...pts[0]!); for (const q of pts.slice(1)) h.lineTo(...q); h.closePath(); };
  }));
}

/** Bands across a tail (rings, as a red panda's; see Bands) in `c`, lit as the tail is, kept to the tail's `shape`. */
export function tailBands(g: G, c: Tone, shape: Path, bands: Bands, lit: Lit): void {
  clipToBody(g, shape, () => patch(g, bandsPath(bands), c, lit));
}

/** A face disc or mask (an owl's, a penguin's): two ovals `rx` by `ry` round the eyes, `gap` apart about (cx, cy), run together, a notch between them on top, and with `chin`, a soft point that far below. Its path. */
export const faceMask = (cx: number, cy: number, gap: number, rx: number, ry: number, chin = 0): Path => union(
  oval(cx - gap / 2, cy, rx, ry), oval(cx + gap / 2, cy, rx, ry),
  ...(chin ? [blob([[cx - gap * 0.5, cy], [cx + gap * 0.5, cy], [cx + gap * 0.1, cy + chin * 0.92], [cx, cy + chin * 1.04], [cx - gap * 0.1, cy + chin * 0.92]])] : []),
);

// ---------- horns, spikes, bat wings, flames, antlers, jelly, leaves, caps, feathered wings, ruffs ----------

/** The pull for a curve from `a` to `b` bowed `k` of its length to its right as it runs (to its left when below 0). */
const bow = (a: Pt, b: Pt, k: number): Pt => [(a[0] + b[0]) / 2 - (b[1] - a[1]) * k, (a[1] + b[1]) / 2 + (b[0] - a[0]) * k];

/** A soft strand along the curve from `a` (pulled toward `c`) to `b`, `width(s)` across at s; its end at `b` rounded while it has width there. */
function strand(a: Pt, c: Pt, b: Pt, width: (s: number) => number, n = 10): Path {
  const left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const [[x, y], [tx, ty]] = curveAt(a, c, b, i / n), w = width(i / n) / 2;
    left.push([x - ty * w, y + tx * w]);
    right.push([x + ty * w, y - tx * w]);
    if (i === n && w > 0.2) left.push([x + tx * w * 1.1, y + ty * w * 1.1]);
  }
  return blob([...left, ...right.reverse()]);
}

/** Where the light falls on a part from `a` to `b`: toward the top left of the two, reaching past them. */
const litAlong = (a: Pt, b: Pt, k = 1.1): Lit => ({ x: Math.min(a[0], b[0]) + 1, y: Math.min(a[1], b[1]) + 1, r: Math.hypot(b[0] - a[0], b[1] - a[1]) * k });

/** A horn (a dragon's) from its base centre to its tip, `w` thick at the base, tapering to a soft point, bowed `bend`. A body part. Its path. */
export function horn(g: G, c: Tone, base: Pt, tip: Pt, w: number, bend = 0): Path {
  const shape = strand(base, bow(base, tip, bend), tip, (s) => w * (1 - 0.84 * s));
  body(g, shape, c, litAlong(base, tip));
  return shape;
}

/**
 * A row of `n` soft spikes standing out of a curve (from `a`, pulled toward `c`, to `b`) on its left as it runs (up,
 * for a curve run left to right), side by side, the middle ones tallest (`len`): a crest, a spiked back, a tail's tip.
 * A body part. Its path.
 */
export function spikes(g: G, tc: Tone, a: Pt, c: Pt, b: Pt, n: number, len: number): Path {
  const parts: Path[] = [];
  for (let i = 0; i < n; i++) {
    const [p, [tx, ty]] = curveAt(a, c, b, (i + 0.5) / n), [q] = curveAt(a, c, b, i / n), [r] = curveAt(a, c, b, (i + 1) / n);
    const h = len * (1 - 0.4 * Math.abs((2 * i + 1) / n - 1));
    parts.push(earPath(p, [p[0] + ty * h, p[1] - tx * h], Math.hypot(r[0] - q[0], r[1] - q[1]) * 1.1));
  }
  const shape = union(...parts);
  body(g, shape, tc, { x: a[0], y: Math.min(a[1], b[1]) - len, r: Math.hypot(b[0] - a[0], b[1] - a[1]) + len });
  return shape;
}

/**
 * A bat's wing (a dragon's) from its shoulder `at`, `len` long, on `side` (-1 its left, 1 its right), its leading edge
 * rising `raise` radians above level: a membrane spread between three fingers, its trailing edge three soft scallops
 * back down to the body, the fingers in `bone`. A body part. Its path.
 */
export function batWing(g: G, c: Tone, bone: string, at: Pt, len: number, side: -1 | 1, raise: number): Path {
  const P = (r: number, a: number): Pt => [at[0] + side * r * Math.cos(a), at[1] - r * Math.sin(a)];
  const tips = [P(len, raise), P(len * 0.8, raise - 0.62), P(len * 0.64, raise - 1.2), P(len * 0.18, raise - 2.1)];
  const shape: Path = (h) => {
    h.moveTo(...P(len * 0.1, raise + 1.5));
    h.quadraticCurveTo(...P(len * 0.6, raise + 0.2), ...tips[0]!);
    for (let i = 1; i < 4; i++) h.quadraticCurveTo(...lerp(lerp(tips[i - 1]!, tips[i]!, 0.5), at, 0.3), ...tips[i]!);
    h.lineTo(...at);
    h.closePath();
  };
  body(g, shape, c, litAlong(at, tips[0]!, 1.2));
  if (!flat) clipToBody(g, shape, () => tips.slice(0, 3).forEach((q, i) => fillPath(g, capsule(at, q, len * (i ? 0.07 : 0.1), len * 0.04), bone)));
  return shape;
}

/**
 * A flame (or a plume of fire feathers) from its round base at `base`, `w` across, licking up to a point at `tip`,
 * bowed `bend`; with `core`, its heart in that colour, low inside it. A body part. Its path.
 */
export function flame(g: G, c: Tone, base: Pt, tip: Pt, w: number, bend = 0, core?: string): Path {
  const via = bow(base, tip, bend);
  const shape = strand(tip, via, base, (s) => w * (1 - (1 - s) ** 1.4) ** 0.8 * (1.2 - 0.2 * s), 12);
  body(g, shape, c, litAlong(base, tip, 1));
  if (core) clipToBody(g, shape, () => patch(g, strand(lerp(base, tip, 0.62), lerp(via, base, 0.4), lerp(base, tip, 0.1), (s) => w * 0.62 * (1 - (1 - s) ** 1.4) ** 0.8, 8), tone(core), litAlong(base, tip, 0.6)));
  return shape;
}

/**
 * An antler (a jackalope's) from its base to its tip, `w` thick at the base and tapering, bowed `bend`, and its tines:
 * each [where it leaves the beam (0 to 1), its turn from the beam (radians, + to the beam's right), its length (of the
 * beam's)]. A body part. Its path.
 */
export function antler(g: G, c: Tone, base: Pt, tip: Pt, w: number, bend: number, tines: readonly (readonly [number, number, number])[]): Path {
  const shape = union(strand(base, bow(base, tip, bend), tip, (s) => w * (1 - 0.45 * s)), ...tineRun(base, tip, w, bend, tines).map((t) => capsule(t.from, t.at, t.w, t.w * TINE_TIP * 2)));
  body(g, shape, c, litAlong(base, tip));
  return shape;
}

/** How round a tine's tip is, of the tine's width where it leaves the beam. */
const TINE_TIP = 0.31;

/** Each tine of an antler (see antler): where it leaves the beam, where it ends, and its width where it leaves. */
function tineRun(base: Pt, tip: Pt, w: number, bend: number, tines: readonly (readonly [number, number, number])[]): { from: Pt; at: Pt; w: number }[] {
  const via = bow(base, tip, bend), l = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
  return tines.map(([at, turn, len]) => {
    const [p, [tx, ty]] = curveAt(base, via, tip, at), a = Math.atan2(ty, tx) + turn;
    return { from: p, at: [p[0] + Math.cos(a) * len * l, p[1] + Math.sin(a) * len * l], w: w * (1 - 0.45 * at) * 0.85 };
  });
}

/**
 * Where an antler's points end (as `antler` draws it, from the same arguments): the beam's tip, then each tine's, and
 * how round each end is: to mark the tips (a jackalope's antler-tips pattern) with a dot of that size on each.
 */
export function antlerEnds(base: Pt, tip: Pt, w: number, bend: number, tines: readonly (readonly [number, number, number])[]): { at: Pt; r: number }[] {
  return [{ at: tip, r: w * 0.275 }, ...tineRun(base, tip, w, bend, tines).map((t) => ({ at: t.at, r: t.w * TINE_TIP }))];
}

/**
 * A jelly's look (a slime's), for `head` (or `jelly`): its glassy tone, lighter toward `shine`, and the marking that
 * lies inside it: the body colour in its own shape drawn `k` as big toward `foot` (a point low on its right), so a
 * glassy rim of light shows round its top left, thinning to nothing at its foot. Opaque colours only: nothing behind a
 * jelly shows through it, and nothing of it reaches past its own outline.
 */
export function jellyLook(colour: string, shine: string, shape: Path, lit: Lit, foot: Pt, k = 0.94): { glass: Tone; marks: Marking[] } {
  const inner: Path = (g) => {
    g.save();
    g.translate(...foot);
    g.scale(k, k);
    g.translate(-foot[0], -foot[1]);
    shape(g);
    g.restore();
  };
  return { glass: tone(flat ? colour : mix(colour, shine, 0.42)), marks: [{ shape: inner, c: tone(colour), lit }] };
}

/** A jelly part that is not the head (a slime's body, a jelly penguin's): painted as `head` paints, with `jellyLook`. */
export function jelly(g: G, shape: Path, colour: string, shine: string, lit: Lit, foot: Pt, k = 0.94): void {
  const look = jellyLook(colour, shine, shape, lit, foot, k);
  head(g, shape, look.glass, lit, null, look.marks);
}

/** The shine on something glossy (a jelly): a soft streak `len` long curving round (x, y) toward the top left, and a small glint below it; kept to `shape`. Nothing in silhouette. */
export function gloss(g: G, shine: string, shape: Path, [x, y]: Pt, len: number): void {
  if (flat) return;
  clipToBody(g, shape, () => {
    fillPath(g, strand([x - len * 0.42, y + len * 0.42], [x - len * 0.12, y - len * 0.1], [x + len * 0.45, y - len * 0.2], (s) => len * 0.2 * Math.sin(Math.PI * (0.15 + s * 0.7)), 8), rgba(shine, 0.7));
    fillPath(g, oval(x - len * 0.45, y + len * 0.72, len * 0.1, len * 0.1), rgba(shine, 0.85));
  });
}

/** Where a jelly's base sits in the unit box (a slime's, a sunjelly's): the default base of squashed. */
export const JELLY_BASE = 97.5;

/** A point (x, y) of a jelly squashed across by `sx` about x = 50 and up by `sy` about its base `y = base`: a pose's squash or stretch. */
export const squashed = ([x, y]: Pt, sx: number, sy: number, base = JELLY_BASE): Pt => [50 + (x - 50) * sx, base - (base - y) * sy];

/**
 * A jelly's two shapes, posed by `at` (a pose's squash, see squashed): the whole jelly, from its `outline` (clockwise
 * from the top, symmetric about x = 50), and its top, which is its head: the outline's first `shared` points and their
 * mirror images, closed by a straight lower edge from `edge` (its right end) to its mirror image. A species paints
 * the top with `head` (where the anchor tests and the hats find it) and then the whole with `jelly` over it in one
 * piece, so no line shows where a head would end.
 */
export function jellyTop(b: { outline: readonly Pt[]; shared: number; edge: Pt }, at: (q: Pt) => Pt): { top: Path; whole: Path } {
  const pts = b.outline.map(at), n = pts.length, [x, y] = b.edge;
  return { top: blob([...pts.slice(0, b.shared), at([x, y]), at([100 - x, y]), ...pts.slice(n - b.shared + 1)]), whole: blob(pts) };
}

/** The light base of a jelly (a slime's) where it meets the ground: below a curve from `top` at the sides down to `mid` in the middle, toward us; in `c`, kept to `inside`. */
export function baseBand(g: G, c: Tone, inside: Path, top: number, mid: number): void {
  clipToBody(g, inside, () => patch(g, (h) => {
    h.moveTo(0, top);
    h.quadraticCurveTo(50, mid * 2 - top, 100, top);
    h.lineTo(100, 100);
    h.lineTo(0, 100);
    h.closePath();
  }, c, { x: 30, y: top, r: 70 }));
}

/** A bubble at (x, y), `r` across: a ring, or (with `ring` 0) a dot. */
export const bubble = (x: number, y: number, r: number, ring: number): Path => (g) => {
  g.moveTo(x + r, y);
  g.ellipse(x, y, r, r, 0, 0, TAU);
  if (ring) {
    g.moveTo(x + r * 0.5, y);
    g.ellipse(x, y, r * 0.5, r * 0.5, 0, TAU, 0, true);
  }
};

/** A spiral twice round (x, y), `r` out at its end, as a soft band (a swirl). */
export function spiral(x: number, y: number, r: number): Path {
  const inner: Pt[] = [], outer: Pt[] = [];
  for (let i = 0; i <= 28; i++) {
    const a = 0.9 + i * 0.42, d = (r * a) / 12.66, w = 0.7 + r * 0.07;
    inner.push([x + Math.cos(a) * (d - w), y + Math.sin(a) * (d - w)]);
    outer.push([x + Math.cos(a) * (d + w), y + Math.sin(a) * (d + w)]);
  }
  return blob([...outer, ...inner.reverse()]);
}

/** A leaf's path from its base to its tip, `w` across at its widest, nearer the base, pointed at both ends, bowed `bend`. */
export const leafPath = (base: Pt, tip: Pt, w: number, bend = 0): Path => strand(base, bow(base, tip, bend), tip, (s) => w * Math.sin(Math.PI * s ** 0.86) ** 0.8, 12);

/** A leaf (see leafPath), a vein down its middle in its own shade. A body part. Its path. */
export function leaf(g: G, c: Tone, base: Pt, tip: Pt, w: number, bend = 0): Path {
  const shape = leafPath(base, tip, w, bend);
  body(g, shape, c, litAlong(base, tip, 0.9));
  clipToBody(g, shape, () => fillPath(g, strand(base, bow(base, tip, bend), lerp(base, tip, 0.86), () => Math.max(0.8, w * 0.07), 6), c.shade));
  return shape;
}

/** A mushroom cap (a toadstool's): a dome `w` across at its rim, from `top` down to the rim at `rim`, its underside lifted `lift` in the middle. Its path. */
export const capPath = (cx: number, top: number, rim: number, w: number, lift = 0): Path => (g) => {
  const r = w / 2, h = rim - top, k = h * 0.14;
  g.moveTo(cx - r, rim - k);
  g.bezierCurveTo(cx - r, top + h * 0.22, cx - r * 0.56, top, cx, top);
  g.bezierCurveTo(cx + r * 0.56, top, cx + r, top + h * 0.22, cx + r, rim - k);
  g.quadraticCurveTo(cx + r, rim, cx + r - k, rim);
  g.quadraticCurveTo(cx, rim - lift * 2, cx - r + k, rim);
  g.quadraticCurveTo(cx - r, rim, cx - r, rim - k);
  g.closePath();
};

/** A four-leaf clover at (x, y), each leaf `r` across (a clover pattern). */
export const clover = (x: number, y: number, r: number): Path => union(
  oval(x - r, y - r * 0.2, r, r), oval(x + r, y - r * 0.2, r, r), oval(x, y - r * 1.2, r, r), oval(x, y + r * 0.8, r, r),
);

/** A tuft of grass, three blades `h` tall standing up from (x, y) (a sprouts pattern). */
export const tuft = (x: number, y: number, h: number): Path => union(
  capsule([x, y], [x, y - h], 1.9, 0.9), capsule([x - 1.2, y], [x - 3.4, y - h * 0.7], 1.7, 0.8), capsule([x + 1.2, y], [x + 3.4, y - h * 0.7], 1.7, 0.8),
);

/**
 * Each flight feather of a featherWing, top to bottom: where it leaves the wing (up it, of its length), and where its
 * tip ends (out, of the wing's width; up, of its length). They fan from straight out to down and out, the lowest shortest.
 */
const FLIGHT: readonly (readonly [number, number, number])[] = [[0.82, 1.06, 0.72], [0.62, 1.01, 0.45], [0.42, 0.91, 0.21], [0.22, 0.74, 0.01]];

/**
 * A big feathered wing (a griffin's) raised from its shoulder `at` on `side`, `len` tall and `w` across, its long axis
 * leaning `tilt` radians out from straight up: a rounded top, and down its outer edge four broad flight feathers
 * fanning from out to down and out, widest near the wing and tapering to soft points, the lowest shortest, each laid
 * over the one below so its own-colour edge parts them. A body part. Its path.
 */
export function featherWing(g: G, c: Tone, at: Pt, len: number, w: number, side: -1 | 1, tilt: number): Path {
  const sx = side * Math.sin(tilt), P = featherAt(at, len, side, tilt);
  const covert = blob([P(-w * 0.1, -0.02), P(-w * 0.2, 0.6), P(0, 0.98), P(w * 0.55, 1.04), P(w * 0.8, 0.88), P(w * 0.52, 0.45), P(w * 0.3, -0.04)]);
  const quills = FLIGHT.map(([v, tu, tv]): Path => {
    const root = P(w * 0.2, v), tip = P(w * tu, tv);
    return strand(root, bow(root, tip, -side * 0.06), tip, (s) => w * 0.44 * (s < 0.3 ? 0.75 + s / 1.2 : 1 - 0.78 * ((s - 0.3) / 0.7) ** 1.7));
  });
  const lit = { x: Math.min(at[0], at[0] + sx * len) + side * w * 0.2, y: at[1] - len * 0.8, r: len * 1.1 };
  for (const q of [...quills].reverse()) body(g, q, c, lit);
  body(g, covert, c, lit);
  return union(covert, ...quills);
}

/**
 * Where a point of a featherWing (from the same `at`, `len`, `side` and `tilt`) lies: `u` units out across the wing
 * and `v` of its length up it. To lay a marking (a bar) across the wing where featherWing lays its feathers.
 */
export function featherAt(at: Pt, len: number, side: -1 | 1, tilt: number): (u: number, v: number) => Pt {
  const sx = side * Math.sin(tilt), cy = Math.cos(tilt);
  return (u, v) => [at[0] + side * u * cy + sx * v * len, at[1] + Math.sin(tilt) * u - cy * v * len];
}

/** A ruff (a mane, a collar): a band from `top` down to `y` between x0 and x1, its lower edge `n` round scallops. Its path. */
export function ruffPath(x0: number, x1: number, top: number, y: number, n: number): Path {
  const r = (x1 - x0) / (2 * n);
  const parts: Path[] = [(h) => { h.moveTo(x0, top); h.lineTo(x1, top); h.lineTo(x1, y - r); h.lineTo(x0, y - r); h.closePath(); }];
  for (let i = 0; i < n; i++) parts.push(oval(x0 + r * (2 * i + 1), y - r, r * 1.08, r));
  return union(...parts);
}

// ---------- the face ----------

export type EyeLook = 'open' | 'closed' | 'happy' | 'sad' | 'asleep';

/** A curved stroke of a lid or a smile, as a filled crescent `thick` at its middle: `bend` > 0 sags, < 0 arches. */
function crescent(g: G, x: number, y: number, w: number, bend: number, thick: number, fill: string): void {
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(x, y + bend * 2 + thick, x + w / 2, y);
  g.quadraticCurveTo(x, y + bend * 2 - thick, x - w / 2, y);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/**
 * Two eyes `gap` apart about (cx, cy), `r` across each: open (round, in the eye colour, shining, the highlight toward
 * the light), closed (a blink: lids down), happy (arched), sad (open, looking down under worried brows), asleep (lids
 * down, lashes low). Lids, arcs and brows are in the dark tone, so they read on any fur.
 */
export function eyes(g: G, t: PetTones, look: EyeLook, cx: number, cy: number, gap: number, r: number): void {
  for (const side of [-1, 1]) {
    const x = cx + (side * gap) / 2;
    if (look === 'open' || look === 'sad') {
      const ry = r * (look === 'sad' ? 1.1 : 1.24);
      const y = cy + (look === 'sad' ? r * 0.2 : 0);
      fillPath(g, oval(x, y, r, ry), t.eye);
      if (!flat) {
        fillPath(g, oval(x, y + ry * 0.5, r * 0.62, ry * 0.36), rgba(mix(t.eye, t.shine, 0.45), 0.55));
        const hy = look === 'sad' ? y + ry * 0.05 : y - ry * 0.36;
        fillPath(g, oval(x - r * 0.3, hy, r * 0.42, r * 0.42), t.shine);
        fillPath(g, oval(x + r * 0.38, y + ry * 0.36, r * 0.18, r * 0.18), rgba(t.shine, 0.85));
      }
      if (look === 'sad') {
        // a worried brow over each eye, its inner end raised
        const by = y - ry - r * 0.35;
        fillPath(g, blob([[x - side * r * 0.9, by - r * 0.75], [x + side * r * 0.9, by], [x + side * r * 0.8, by + r * 0.32], [x - side * r * 0.95, by - r * 0.4]]), t.dark);
      }
    } else if (look === 'happy') {
      crescent(g, x, cy + r * 0.25, r * 2.3, -r * 0.55, r * 0.42, t.dark);
    } else {
      // closed: a blink; asleep: lower, a little wider, with a lash at the outer corner
      const y = cy + (look === 'asleep' ? r * 0.55 : r * 0.2);
      crescent(g, x, y, r * (look === 'asleep' ? 2.4 : 2.2), r * (look === 'asleep' ? 0.45 : 0.32), r * 0.36, t.dark);
      if (look === 'asleep') fillPath(g, oval(x + side * r * 1.25, y + r * 0.1, r * 0.34, r * 0.2, side * 0.5), t.dark);
    }
  }
}

/** Cheek blush, `gap` apart about (cx, cy): soft ovals in the accent colour. */
export function cheeks(g: G, t: PetTones, cx: number, cy: number, gap: number, rx: number, ry: number): void {
  if (flat) return;
  for (const side of [-1, 1]) {
    const x = cx + (side * gap) / 2;
    g.save();
    g.translate(x, cy);
    g.scale(1, ry / rx);
    fillPath(g, oval(0, 0, rx, rx), radial(g, 0, 0, 0, rx, [[0, rgba(t.accent, 0.62)], [0.6, rgba(t.accent, 0.42)], [1, rgba(t.accent, 0)]]));
    g.restore();
  }
}

/** A small nose (x, y the middle of its top), `w` wide, in the eye colour with a glint. */
export function nose(g: G, t: PetTones, x: number, y: number, w: number): void {
  const h = w * 0.62;
  fillPath(g, blob([[x - w / 2, y], [x + w / 2, y], [x + w * 0.14, y + h], [x - w * 0.14, y + h]]), t.eye);
  if (!flat) fillPath(g, oval(x - w * 0.14, y + h * 0.26, w * 0.2, h * 0.16), rgba(t.shine, 0.75));
}

export type MouthLook = 'smile' | 'open' | 'grin' | 'frown' | 'small' | 'wide';

/**
 * A mouth hanging from (x, y), `w` wide: a small smile (two soft curves), open (eating, a tongue showing), a grin (open
 * and smiling), a frown, a small relaxed line, or a wide one (a long shallow smile across the face).
 */
export function mouth(g: G, t: PetTones, look: MouthLook, x: number, y: number, w: number): void {
  const inside = mouthInside(t);
  const line = (draw: () => void): void => {
    g.strokeStyle = t.dark;
    g.lineWidth = Math.min(2, w * 0.24);
    g.lineCap = 'round';
    g.beginPath();
    draw();
    g.stroke();
  };
  if (look === 'smile') {
    line(() => {
      g.moveTo(x - w / 2, y + w * 0.06);
      g.quadraticCurveTo(x - w / 4, y + w * 0.42, x, y + w * 0.05);
      g.quadraticCurveTo(x + w / 4, y + w * 0.42, x + w / 2, y + w * 0.06);
    });
  } else if (look === 'small') {
    line(() => {
      g.moveTo(x - w * 0.3, y + w * 0.18);
      g.quadraticCurveTo(x, y + w * 0.36, x + w * 0.3, y + w * 0.18);
    });
  } else if (look === 'wide') {
    // a long, shallow smile across the face, its ends turned up (an axolotl's)
    line(() => {
      g.moveTo(x - w / 2, y);
      g.quadraticCurveTo(x, y + w * 0.2, x + w / 2, y);
    });
  } else if (look === 'frown') {
    line(() => {
      g.moveTo(x - w * 0.42, y + w * 0.42);
      g.quadraticCurveTo(x, y + w * 0.02, x + w * 0.42, y + w * 0.42);
    });
  } else {
    // open (an "o", eating) or a grin (wide, flat on top, round below), a tongue in the accent colour
    const shape = look === 'open' ? oval(x, y + w * 0.42, w * 0.34, w * 0.4) : blob([[x - w * 0.55, y], [x + w * 0.55, y], [x + w * 0.36, y + w * 0.62], [x - w * 0.36, y + w * 0.62]]);
    fillPath(g, shape, inside);
    clipToBody(g, shape, () => fillPath(g, oval(x, y + w * (look === 'open' ? 0.78 : 0.72), w * 0.36, w * 0.26), lift(t.accent, 0.12)));
  }
}

/** A face: the eyes and the mouth a frame shows. */
export interface Face { eyes: EyeLook; mouth: MouthLook }

/** The face each frame shows, the same in every species (so a mood reads alike in all of them) unless one overrides it. */
export const FACES: Readonly<Record<FrameKey, Face>> = {
  idle0: { eyes: 'open', mouth: 'smile' },
  idle1: { eyes: 'closed', mouth: 'smile' },
  eat: { eyes: 'open', mouth: 'open' },
  sleep: { eyes: 'asleep', mouth: 'small' },
  happy: { eyes: 'happy', mouth: 'grin' },
  sad: { eyes: 'sad', mouth: 'frown' },
};

/** The face for `frame` (an unknown frame has idle0's), with a species' own changes laid over it. */
export function faceOf(frame: FrameKey, own?: Partial<Record<FrameKey, Partial<Face>>>): Face {
  const f = frameOf(frame);
  return { ...FACES[f], ...own?.[f] };
}
