import type { Stage } from '../../core/types';
import type { FormDef } from '../../data';
import { colorsFor } from '../recolor';
import { ART_SCALE, type FrameKey } from '../sprites';
import { picture } from './softCache';
import { linear, mix, radial, rgba, shade, softDensity } from './softKit';
import { SOFT_SPECIES } from './pets';

// Art, not frozen, never in a save: the kit every soft pet is drawn with (soft art, phase 2), and the path that draws
// one. A species is one drawing (src/render/soft/pets/<key>.ts) made of these parts, in a unit box 100 wide and 100 tall:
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
  /** Paints the pet into the unit box (100 × 100, feet on y = 100, centre on x = 50). */
  paint(g: G, p: PetPaint): void;
  /** Where a hat's bottom centre sits on the head (or a neck item on the neck), in the unit box, and how wide it is there. */
  anchor(stage: Stage, frame: FrameKey, spot: 'head' | 'neck'): { x: number; y: number; w: number };
}

/** A frame a species knows how to paint: any other (a frame from a newer version) paints as idle0. */
export function frameOf(frame: FrameKey): FrameKey {
  return frame === 'idle1' || frame === 'eat' || frame === 'sleep' || frame === 'happy' || frame === 'sad' ? frame : 'idle0';
}

/** A pattern a species knows: any other paints as none. */
export const patternOf = (n: number): 0 | 1 | 2 | 3 => (n === 1 || n === 2 || n === 3 ? n : 0);

// ---------- tones ----------

/** One colour as a part is painted in it: lit toward the top left, shaded toward the lower right, its own-colour edge. */
export interface Tone { base: string; lit: string; shade: string; rim: string }

/** While a silhouette is painted: every tone flat, and no ground shadow. */
let flat = false;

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

/** A rod with round ends from `a` to `b`, `w` thick: a leg, an arm, a flipper. */
export const capsule = (a: Pt, b: Pt, w: number): Path => (g) => {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const r = w / 2;
  g.moveTo(b[0] + r * Math.cos(t - Math.PI / 2), b[1] + r * Math.sin(t - Math.PI / 2));
  g.arc(b[0], b[1], r, t - Math.PI / 2, t + Math.PI / 2);
  g.arc(a[0], a[1], r, t + Math.PI / 2, t + Math.PI * 1.5);
  g.closePath();
};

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

function fillPath(g: G, path: Path, fill: string | CanvasGradient): void {
  g.beginPath();
  path(g);
  g.fillStyle = fill;
  g.fill();
}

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
 * it. Where a marking reaches the head's edge, the edge below it is the marking's own darker shade, not the fur's.
 */
export function head(g: G, shape: Path, c: Tone, lit: Lit, sheen: readonly [number, number, number, number], marks: readonly Marking[] = []): void {
  const edge = moved(shape, EDGE[0], EDGE[1]);
  fillPath(g, edge, c.rim);
  if (marks.length) clipToBody(g, edge, () => { for (const m of marks) fillPath(g, moved(m.shape, EDGE[0], EDGE[1]), m.c.rim); });
  fillPath(g, shape, radial(g, lit.x, lit.y, 0, lit.r, [[0, c.lit], [0.5, c.base], [1, c.shade]]));
  clipToBody(g, shape, () => {
    if (!flat) {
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

/** A pattern mark in the pattern colour, kept to `inside`. */
export function mark(g: G, t: PetTones, inside: Path, shape: Path): void {
  clipToBody(g, inside, () => fillPath(g, shape, t.pattern));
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

/**
 * An ear: the outer ear in the fur's tone with its edge, the inner ear in `inner` (none for a closed ear), and the tip
 * in `tipColour` when given (dark tips, or a pattern's).
 */
export function ear(g: G, c: Tone, inner: string | null, base: Pt, tip: Pt, w: number, tipColour?: string): void {
  const outer = earPath(base, tip, w);
  body(g, outer, c, { x: tip[0] - 4, y: tip[1] + 6, r: Math.hypot(tip[0] - base[0], tip[1] - base[1]) * 1.1 });
  const ix = base[0] + (tip[0] - base[0]) * 0.14, iy = base[1] + (tip[1] - base[1]) * 0.14;
  if (inner) patch(g, earPath([ix, iy], [base[0] + (tip[0] - base[0]) * 0.8, base[1] + (tip[1] - base[1]) * 0.8], w * 0.52), tone(inner), { x: ix, y: iy, r: w });
  if (tipColour) earTip(g, base, tip, w, tipColour);
}

/** An ear's tip in one colour (its last third), its edge curving across the ear. */
export function earTip(g: G, base: Pt, tip: Pt, w: number, colour: string): void {
  const from: Pt = [base[0] + (tip[0] - base[0]) * 0.64, base[1] + (tip[1] - base[1]) * 0.64];
  clipToBody(g, earPath(base, tip, w), () => fillPath(g, earPath(from, tip, w * 0.56), colour));
}

/** A limb (leg, arm, flipper) from `a` to `b`, `w` thick, standing out from the body, lit from the top left. */
export function limb(g: G, c: Tone, a: Pt, b: Pt, w: number): Path {
  const shape = capsule(a, b, w);
  fillPath(g, moved(shape, EDGE[0] * 0.8, EDGE[1] * 0.6), c.rim);
  fillPath(g, shape, linear(g, Math.min(a[0], b[0]) - w / 2, 0, Math.max(a[0], b[0]) + w / 2, 0, [[0, c.lit], [0.45, c.base], [1, c.shade]]));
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
    const s = i / N, u = 1 - s;
    const x = u * u * from[0] + 2 * u * s * via[0] + s * s * to[0];
    const y = u * u * from[1] + 2 * u * s * via[1] + s * s * to[1];
    const tx = 2 * u * (via[0] - from[0]) + 2 * s * (to[0] - via[0]);
    const ty = 2 * u * (via[1] - from[1]) + 2 * s * (to[1] - via[1]);
    const tl = Math.hypot(tx, ty) || 1;
    // fullest a little past the middle, easing to the tip
    const w = s < 0.6 ? w0 + (wMid - w0) * Math.sin((s / 0.6) * (Math.PI / 2)) : wMid + (wEnd - wMid) * ((s - 0.6) / 0.4) ** 2;
    left.push([x - (ty / tl) * w / 2, y + (tx / tl) * w / 2]);
    right.push([x + (ty / tl) * w / 2, y - (tx / tl) * w / 2]);
    if (i === N) {
      // the round tip, past the end of the curve
      left.push([x + (tx / tl) * w * 0.42 - (ty / tl) * w * 0.3, y + (ty / tl) * w * 0.42 + (tx / tl) * w * 0.3]);
      right.push([x + (tx / tl) * w * 0.42 + (ty / tl) * w * 0.3, y + (ty / tl) * w * 0.42 - (tx / tl) * w * 0.3]);
    }
  }
  return blob([...left, ...right.reverse()]);
}

/** A tail (see tailPath), lit from the top left; with `tip`, its tip in `tip.colour`: a round patch `tip.r` about `tip.at`, kept to the tail. */
export function tail(g: G, c: Tone, shape: Path, lit: Lit, tip?: { colour: string; at: Pt; r: number }): void {
  body(g, shape, c, lit);
  if (tip) clipToBody(g, shape, () => patch(g, oval(tip.at[0], tip.at[1], tip.r, tip.r), tone(tip.colour), { x: tip.at[0] - tip.r * 0.4, y: tip.at[1] - tip.r * 0.5, r: tip.r * 1.5 }));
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

export type MouthLook = 'smile' | 'open' | 'grin' | 'frown' | 'small';

/**
 * A mouth hanging from (x, y), `w` wide: a small smile (two soft curves), open (eating, a tongue showing), a grin (open
 * and smiling), a frown, or a small relaxed line.
 */
export function mouth(g: G, t: PetTones, look: MouthLook, x: number, y: number, w: number): void {
  const inside = mix(t.dark, t.accent, 0.28);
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

// ---------- drawing a pet ----------

/** The picture reaches this fraction of its box past the box's top and sides (2 layout px of a baby's 16), never below. */
export const SOFT_PET_MARGIN = 1 / 8;
/** The most device px a pet's box is painted at; past it the picture is scaled (never in the game's own sizes). */
const MOST_PX = 1024;

/** Backing px per canvas px of the canvas `ctx` draws on, when the context cannot say: the world's soft density, else 2. */
function canvasDensityOf(ctx: G): number {
  const c = (ctx as { canvas?: { classList?: DOMTokenList } }).canvas;
  return c?.classList?.contains?.('world-canvas') ? softDensity() : ART_SCALE;
}

/** The context's current transform, if it can tell it (a test stub may not). */
function transformOf(ctx: G): DOMMatrix | undefined {
  if (typeof ctx.getTransform !== 'function') return undefined;
  const m = ctx.getTransform() as DOMMatrix | undefined;
  return m && [m.a, m.b, m.c, m.d, m.e, m.f].every(Number.isFinite) ? m : undefined;
}

/**
 * Device px per unit the context draws in: its transform's scale, which on a canvas already holds the canvas density
 * (and any zoom a caller added: the coop's ×2, a postcard's). A context that cannot tell it draws at `density`.
 */
function deviceScale(ctx: G, density: number): number {
  const m = transformOf(ctx);
  const k = m ? Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)) : 0;
  return k > 0 ? k : density > 0 ? density : 1;
}

/** (x, y) moved onto the nearest device pixel. */
function snap(ctx: G, x: number, y: number, k: number): Pt {
  const m = transformOf(ctx);
  if (!m || m.b !== 0 || m.c !== 0 || m.a === 0 || m.d === 0) return [Math.round(x * k) / k, Math.round(y * k) / k];
  return [(Math.round(m.a * x + m.e) - m.e) / m.a, (Math.round(m.d * y + m.f) - m.f) / m.d];
}

const speciesFor = (key: string): SoftSpecies | undefined => (Object.hasOwn(SOFT_SPECIES, key) ? SOFT_SPECIES[key] : undefined);
const tonesKey = (t: PetTones): string => `${t.dark}${t.main}${t.light}${t.accent}${t.eye}${t.shine}${t.pattern}${t.extra}`;

/**
 * Blits (or, without a picture, paints) `paint` for the square `size` at (x, y): one picture made at the size it lands
 * on the screen (the box × the context's scale and density, in whole device px, with the margin round its top and
 * sides), blitted unscaled on a device pixel; mirrored, the same picture is blitted mirrored into the same square.
 */
function drawBox(ctx: G, key: string, x: number, y: number, size: number, flip: boolean, density: number, paint: (g: G) => void): void {
  const k = deviceScale(ctx, density);
  const want = Math.max(1, Math.round(size * k));
  const box = Math.min(MOST_PX, want);
  const m = Math.ceil(box * SOFT_PET_MARGIN);
  const unit = (g: G): void => {
    g.translate(m, m);
    g.scale(box / 100, box / 100);
    paint(g);
  };
  const pic = picture(`${key}:${box}`, box + 2 * m, box + m, unit, 1);
  if (!pic) {
    ctx.save();
    ctx.translate(flip ? x + size : x, y);
    ctx.scale(flip ? -size / 100 : size / 100, size / 100);
    paint(ctx);
    ctx.restore();
    return;
  }
  // device px per destination unit: k, unless the box had to be capped
  const per = box === want ? k : box / size;
  const [sx, sy] = snap(ctx, x, y, k);
  const bw = box / per, mw = m / per;
  if (flip) {
    ctx.save();
    ctx.translate(sx + bw, sy);
    ctx.scale(-1, 1);
    ctx.drawImage(pic, -mw, -mw, pic.width / per, pic.height / per);
    ctx.restore();
  } else {
    ctx.drawImage(pic, sx - mw, sy - mw, pic.width / per, pic.height / per);
  }
}

/**
 * Draws a pet with soft art in the square `size` at (x, y), in the context's units, feet on the square's bottom edge;
 * mirrored when `flip`. False (and nothing drawn) when the species has no soft art. The picture is made for the size it
 * lands at: `size` × the context's scale × the canvas density, in whole device px. On a canvas the context's transform
 * already holds its density, so `density` (by default the density of the canvas drawn on) is used only when the context
 * cannot report its transform. `formId` names the form whose `p.tones` these are.
 */
export function drawSoftPet(
  ctx: G, speciesKey: string, p: PetPaint, formId: number, x: number, y: number, size: number, flip = false, density: number = canvasDensityOf(ctx),
): boolean {
  const species = speciesFor(speciesKey);
  if (!species) return false;
  const frame = frameOf(p.frame), pattern = patternOf(p.pattern);
  const key = `pet:${speciesKey}:${p.stage}:${frame}:${pattern}:${formId}:${tonesKey(p.tones)}`;
  drawBox(ctx, key, x, y, size, flip, density, (g) => species.paint(g, { ...p, frame, pattern }));
  return true;
}

/** The pet's shape (its `idle0`, no ground shadow) filled with one colour, in the square `size` at (x, y). False for no soft art. */
export function softPetSilhouette(
  ctx: G, speciesKey: string, stage: Stage, x: number, y: number, size: number, colour: string, density: number = canvasDensityOf(ctx),
): boolean {
  const species = speciesFor(speciesKey);
  if (!species) return false;
  const tones: PetTones = { dark: colour, main: colour, light: colour, accent: colour, eye: colour, shine: colour, pattern: colour, extra: colour };
  drawBox(ctx, `petsil:${speciesKey}:${stage}:${colour}`, x, y, size, false, density, (g) => {
    flat = true;
    try {
      species.paint(g, { stage, frame: 'idle0', tones, pattern: 0 });
    } finally {
      flat = false;
    }
  });
  return true;
}
