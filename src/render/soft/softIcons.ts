import { PALETTE } from '../../data';
import type { ExpeditionIcon } from '../expeditionArt';
import type { OverlayKey } from '../habits';
import type { SparIcon } from '../sparArt';
import { mix, radial, rgba, shade, softLook } from './softKit';
import {
  blob, capPath, capsule, clipToBody, fillPath, moved, oval, rounded, spiral, star, tone, turned, union, type Lit, type Path, type Pt, type Tone,
} from './softPet';
import { canvasDensityOf, drawBox } from './softPetDraw';

// Art, not frozen, never in a save: the small icons in the soft style (soft art, phase 3), redrawn by hand from the old
// cells (art/old/overlays.txt, spar.txt and expedition.txt), each saying what its old cell said: the four overlays over a
// pet (heart, zzz, sparkle, note), the eight spar icons (the three moves Pounce, Guard and Trick, a flinch, a hit and a
// critical hit, the winner's ribbon and a guard's shield) and the seven trip icons (the five places, the runaway note and
// the signpost). Overlays and spar icons are read at 8 layout px and trip icons at 16, so each is a bold shape or two,
// lit from the top left, with one highlight and no fine detail. No outlines: every part has a thin ring in a darker shade
// of its own colour, so it reads on sky, grass and cream alike, and a deeper edge to its lower right.
//
// An icon paints into a box 100 units square, its top-left at the origin, and stays inside it. On a canvas it is one
// picture made at the size it lands (drawSquarePicture, through drawBox), blitted unscaled on a device pixel.

type G = CanvasRenderingContext2D;
type Paint = (g: G) => void;

/** A trip icon's key: the place (or the note or the signpost) behind `trip:`, so the trip's note is not the overlay's. */
export type TripIcon = `trip:${ExpeditionIcon}`;
export type SoftIcon = OverlayKey | SparIcon | TripIcon;

const CREAM = PALETTE[2]!, SAND = PALETTE[3]!, ROSE = PALETTE[5]!, GOLD = PALETTE[7]!, BUTTER = PALETTE[8]!;
const TEAL = PALETTE[9]!, LAVENDER = PALETTE[13]!, DUSK = PALETTE[14]!;
/** The deep shades gold and sand turn to on their shaded side and edge (as the hats' metal and straw do). */
const GOLD_DEEP = '#c98a1e', SAND_DEEP = '#c9a979';
/** The summer world's leaves, grass and wood: the trip icons' trees, mounds and posts match the world's. */
const WORLD = softLook('summer');

// ---------- the parts ----------

/** How an icon's parts stand out, in its units: the ring all round each part, and the edge to its lower right. */
export interface Weight { ring: number; edge: Pt }
/** An 8 px icon (an overlay or a spar icon), seen at 16 to 48 device px: thick edges in its units. */
export const BOLD: Weight = { ring: 2.4, edge: [2.2, 3.2] };
/** A 16 px trip icon: twice the size, so half the units. */
export const FINE: Weight = { ring: 1.3, edge: [1.2, 1.8] };

/** A part's colours, and its ring's (by default its edge's). */
export type Ink = Tone & { ring?: string };

export const lit = (x: number, y: number, r: number): Lit => ({ x, y, r });

/**
 * The tone of a pale part (cream, sand): deepened on its shaded side and its edge, so its shape still reads on the
 * cream panels the trip icons sit on (the trip picker, the report card, the note).
 */
export function pale(c: string): Ink {
  return { ...tone(c), shade: mix(c, SAND_DEEP, 0.4), rim: mix(SAND, SAND_DEEP, 0.9), ring: mix(c, SAND_DEEP, 0.7) };
}
/** Gold's tone, its shaded side and edge deepened toward amber (gold's own tone goes olive). */
export const gold = (): Ink => ({ base: GOLD, lit: mix(GOLD, '#ffffff', 0.5), shade: mix(GOLD, GOLD_DEEP, 0.55), rim: GOLD_DEEP });
/** Leaves, grass and wood in the world's own shades. */
export const leaves = (): Ink => ({ base: WORLD.leaf[1], lit: WORLD.leaf[2], shade: mix(WORLD.leaf[1], WORLD.leaf[0], 0.55), rim: WORLD.leaf[0] });
export const grass = (): Ink => ({ base: WORLD.grass[1], lit: WORLD.grass[0], shade: WORLD.grass[2], rim: shade(WORLD.grass[2], -0.3) });
export const wood = (): Ink => ({ base: WORLD.wood[1], lit: WORLD.wood[2], shade: mix(WORLD.wood[1], WORLD.wood[0], 0.5), rim: WORLD.wood[0] });

/** The ring is the part moved this many ways round: enough that a sharp point (a star's, a twinkle's) stays one point. */
const RING_STEPS = 16;

/** A part standing out from what is behind it: its ring, its edge to the lower right, then itself lit from `l`. */
export function part(g: G, shape: Path, c: Ink, l: Lit, w: Weight): void {
  const ring = c.ring ?? c.rim;
  for (let i = 0; i < RING_STEPS; i++) {
    const a = (i * 2 * Math.PI) / RING_STEPS;
    fillPath(g, moved(shape, w.ring * Math.cos(a), w.ring * Math.sin(a)), ring);
  }
  fillPath(g, moved(shape, w.edge[0], w.edge[1]), c.rim);
  fillPath(g, shape, radial(g, l.x, l.y, 0, l.r, [[0, c.lit], [0.5, c.base], [1, c.shade]]));
}

/** A marking lying on `inside` (a field, a facet, a snow cap): no ring or edge of its own, lit as what it lies on. */
export function inlay(g: G, inside: Path, shape: Path, c: Tone, l: Lit): void {
  clipToBody(g, inside, () => fillPath(g, shape, radial(g, l.x, l.y, 0, l.r, [[0, c.lit], [0.55, c.base], [1, c.shade]])));
}

/** The one highlight: a soft white oval where the light catches the part, tipped toward the top left; kept to the part. */
export function glint(g: G, inside: Path, x: number, y: number, rx: number, ry: number, a = 0.78, rot = -0.6): void {
  clipToBody(g, inside, () => fillPath(g, oval(x, y, rx, ry, rot), rgba('#ffffff', a)));
}

/** A warm glow at the heart of a star or a burst: cream fading out through butter. */
export function glow(g: G, inside: Path, x: number, y: number, r: number): void {
  clipToBody(g, inside, () => fillPath(g, oval(x, y, r, r), radial(g, x, y, 0, r, [[0, rgba(CREAM, 0.95)], [0.45, rgba(BUTTER, 0.8)], [1, rgba(BUTTER, 0)]])));
}

/** A four-pointed twinkle about (x, y), `r` to its points, its sides curving in by `k` of the way to the middle. */
function twinkle(x: number, y: number, r: number, k = 0.22): Path {
  return (g) => {
    const c = r * k;
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x + c, y - c, x + r, y);
    g.quadraticCurveTo(x + c, y + c, x, y + r);
    g.quadraticCurveTo(x - c, y + c, x - r, y);
    g.quadraticCurveTo(x - c, y - c, x, y - r);
    g.closePath();
  };
}

/** A shield from x0 to x1 and `top` to its point at `bottom`: square shoulders rounded by `r`, sides curving in to the point. */
function shieldPath(x0: number, x1: number, top: number, bottom: number, r: number): Path {
  return (g) => {
    const m = (x0 + x1) / 2, side = top + (bottom - top) * 0.4, h = bottom - side, half = (x1 - x0) / 2;
    g.moveTo(x0 + r, top);
    g.lineTo(x1 - r, top);
    g.quadraticCurveTo(x1, top, x1, top + r);
    g.lineTo(x1, side);
    g.bezierCurveTo(x1, side + h * 0.55, m + half * 0.5, bottom - h * 0.12, m, bottom);
    g.bezierCurveTo(m - half * 0.5, bottom - h * 0.12, x0, side + h * 0.55, x0, side);
    g.lineTo(x0, top + r);
    g.quadraticCurveTo(x0, top, x0 + r, top);
    g.closePath();
  };
}

/** A rounded box from (x, y), `w` × `h`, its corners rounded `r`, turned `a` about its middle. */
export function box(x: number, y: number, w: number, h: number, r: number, a = 0): Path {
  const o: Pt = [x + w / 2, y + h / 2];
  return rounded(([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Pt[]).map((p) => turned(p, o, a)), r);
}

/** A paw print: a soft pad with four toes over it, the pad's middle at (x, y), `s` its size (1 is a spar icon's). */
function pawPrint(x: number, y: number, s: number): { pad: Path; toes: Path[] } {
  const at = (dx: number, dy: number): Pt => [x + dx * s, y + dy * s];
  const pad = blob([at(0, -18), at(16, -14), at(28, 2), at(24, 18), at(10, 22), at(0, 16), at(-10, 22), at(-24, 18), at(-28, 2), at(-16, -14)]);
  const toe = (dx: number, dy: number, rx: number, ry: number, rot: number): Path => oval(...at(dx, dy), rx * s, ry * s, rot);
  return { pad, toes: [toe(-31, -20, 9, 11, -0.35), toe(-14, -42, 9.5, 12, -0.12), toe(14, -42, 9.5, 12, 0.12), toe(31, -20, 9, 11, 0.35)] };
}

// ---------- the overlays: 8 layout px over a pet ----------

export const HEART: Path = (g) => {
  g.moveTo(50, 86);
  g.bezierCurveTo(34, 75, 9, 60, 9, 37);
  g.bezierCurveTo(9, 22, 19, 13, 31, 13);
  g.bezierCurveTo(40, 13, 47, 19, 50, 27);
  g.bezierCurveTo(53, 19, 60, 13, 69, 13);
  g.bezierCurveTo(81, 13, 91, 22, 91, 37);
  g.bezierCurveTo(91, 60, 66, 75, 50, 86);
  g.closePath();
};

function heart(g: G): void {
  part(g, HEART, tone(ROSE), lit(30, 26, 72), BOLD);
  glint(g, HEART, 28, 30, 10, 5.5);
}

/** A Z from (x, y), `w` wide and `h` tall, its strokes `t` thick with round ends. */
const zed = (x: number, y: number, w: number, h: number, t: number): Path =>
  union(capsule([x, y], [x + w, y], t), capsule([x + w, y], [x, y + h], t), capsule([x, y + h], [x + w, y + h], t));
const BIG_Z = zed(13, 50, 40, 34, 14), SMALL_Z = zed(61, 11, 25, 23, 10.5);

function zzz(g: G): void {
  const c = tone(mix(DUSK, LAVENDER, 0.25));
  part(g, SMALL_Z, c, lit(64, 10, 40), BOLD);
  part(g, BIG_Z, c, lit(18, 46, 56), BOLD);
  glint(g, BIG_Z, 22, 49, 7, 3, 0.7, -0.1);
}

const SPARKLE = twinkle(50, 50, 41);

function sparkle(g: G): void {
  part(g, SPARKLE, gold(), lit(40, 38, 50), BOLD);
  glow(g, SPARKLE, 50, 50, 17);
  glint(g, SPARKLE, 45, 30, 3.5, 9, 0.75, 0);
}

const NOTE_HEAD = oval(31, 73, 19, 14, -0.42);
const NOTE_STEM = capsule([45.5, 72], [45.5, 14], 10);
const NOTE_FLAG: Path = (g) => {
  g.moveTo(41, 10);
  g.bezierCurveTo(60, 10, 85, 21, 85, 47);
  g.bezierCurveTo(85, 55, 77, 57, 76, 50);
  g.bezierCurveTo(74, 37, 62, 31, 50, 31);
  g.closePath();
};
const NOTE = union(NOTE_HEAD, NOTE_STEM, NOTE_FLAG);

function note(g: G): void {
  part(g, NOTE, tone(LAVENDER), lit(26, 62, 60), BOLD);
  glint(g, NOTE_HEAD, 25, 68, 8, 4.5);
}

const OVERLAY_PAINTS: Readonly<Record<OverlayKey, Paint>> = { heart, zzz, sparkle, note };

// ---------- the spar icons: 8 layout px over a fighter ----------

function pounce(g: G): void {
  const c = tone(ROSE);
  const { pad, toes } = pawPrint(50, 66, 1);
  for (const t of toes) part(g, t, c, lit(34, 16, 60), BOLD);
  part(g, pad, c, lit(36, 52, 46), BOLD);
  glint(g, pad, 38, 55, 8, 4.5);
}

const GUARD = shieldPath(9, 91, 7, 94, 8);
const GUARD_FIELD = shieldPath(20, 80, 17, 81, 5);
const GUARD_GEM = rounded([[50, 31], [65, 50], [50, 68], [35, 50]], 4);

function guard(g: G): void {
  part(g, GUARD, pale(CREAM), lit(26, 20, 90), BOLD);
  inlay(g, GUARD, GUARD_FIELD, tone(TEAL), lit(34, 26, 64));
  part(g, GUARD_GEM, gold(), lit(44, 40, 30), BOLD);
  glint(g, GUARD_GEM, 46, 42, 4, 2.5);
  glint(g, GUARD, 22, 18, 7, 3.5, 0.7, -0.2);
}

/** A dizzying swirl on a round disc: round where Guard's shield has square shoulders and a point. */
const TRICK = oval(50, 50, 40, 40);

function trick(g: G): void {
  part(g, TRICK, tone(LAVENDER), lit(33, 30, 72), BOLD);
  clipToBody(g, TRICK, () => fillPath(g, spiral(51, 51, 30), shade(LAVENDER, -0.38)));
  glint(g, TRICK, 27, 25, 9, 5);
}

/** An exclamation mark leaning `a`: a bar narrowing to its foot over a round dot. */
function bang(x: number, a: number): { bar: Path; dot: Path } {
  const o: Pt = [x, 50];
  return { bar: capsule(turned([x, 17], o, a), turned([x, 57], o, a), 17, 10), dot: oval(...turned([x, 79], o, a), 9, 9) };
}

function flinch(g: G): void {
  const c = tone(ROSE);
  for (const [x, a] of [[30, -0.12], [70, 0.12]] as const) {
    const { bar, dot } = bang(x, a);
    part(g, bar, c, lit(x - 6, 16, 44), BOLD);
    part(g, dot, c, lit(x - 4, 74, 14), BOLD);
    glint(g, bar, x - 3.5, 24, 2.8, 6, 0.7, a);
  }
}

/** The hit's burst: long points up, down and to the sides, short ones between. */
const BURST = rounded(Array.from({ length: 16 }, (_, i): Pt => {
  const t = (i * Math.PI) / 8, r = i % 2 ? 15 : i % 4 === 0 ? 42 : 27;
  return [50 + Math.sin(t) * r, 50 - Math.cos(t) * r];
}), 3);
/** And the rays flying off between its points. */
const RAYS: readonly Path[] = [1, 3, 5, 7].map((k) => {
  const t = (k * Math.PI) / 4, d = (r: number): Pt => [50 + Math.sin(t) * r, 50 - Math.cos(t) * r];
  return capsule(d(31), d(42), 8.5, 6.5);
});

/**
 * A soft cream glow behind a gold part, following its outline (not a line round it): the part grown in three steps,
 * fainter as it grows, so a gold star or burst over a gold pet stands clear of it.
 */
function halo(g: G, shape: Path): void {
  for (const [d, a] of [[8, 0.22], [5.5, 0.3], [3, 0.4]] as const) {
    const grown = union(...Array.from({ length: RING_STEPS }, (_, i) => moved(shape, d * Math.cos((i * 2 * Math.PI) / RING_STEPS), d * Math.sin((i * 2 * Math.PI) / RING_STEPS))));
    fillPath(g, grown, rgba(CREAM, a));
  }
}

function hit(g: G): void {
  for (const ray of RAYS) part(g, ray, tone(ROSE), lit(30, 30, 80), BOLD);
  halo(g, BURST);
  part(g, BURST, gold(), lit(40, 38, 46), BOLD);
  glow(g, BURST, 50, 50, 16);
}

const CRIT = star(50, 53, 5, 44, 20, 0, 5);

function crit(g: G): void {
  halo(g, CRIT);
  part(g, CRIT, gold(), lit(38, 36, 56), BOLD);
  glow(g, CRIT, 50, 55, 18);
  glint(g, CRIT, 44, 30, 3.5, 8, 0.75, 0.15);
}

const ROSETTE = star(50, 42, 12, 35, 30, 0, 3.5);
const ROSETTE_HEART = oval(50, 42, 16, 16);
/** The ribbon's two tails, each with a notch cut in its end. */
const TAILS: readonly Path[] = [
  rounded([[40, 56], [54, 61], [42, 93], [34, 85], [25, 91]], 2.5),
  rounded([[75, 91], [66, 85], [58, 93], [46, 61], [60, 56]], 2.5),
];

function ribbon(g: G): void {
  const tails: Ink = tone(shade(ROSE, -0.06));
  for (const t of TAILS) part(g, t, tails, lit(40, 60, 40), BOLD);
  part(g, ROSETTE, tone(ROSE), lit(34, 26, 56), BOLD);
  part(g, ROSETTE_HEART, gold(), lit(44, 36, 22), BOLD);
  glint(g, ROSETTE_HEART, 45, 37, 5, 3);
}

const SHIELD = shieldPath(26, 74, 18, 84, 7);
const SHIELD_TWINKLES: readonly Path[] = [twinkle(14, 14, 10), twinkle(86, 14, 10), twinkle(14, 84, 10), twinkle(86, 84, 10)];

function shieldIcon(g: G): void {
  for (const t of SHIELD_TWINKLES) part(g, t, gold(), lit(10, 10, 14), BOLD);
  part(g, SHIELD, pale(CREAM), lit(34, 26, 64), BOLD);
  inlay(g, SHIELD, box(57, 10, 30, 80, 0), tone(TEAL), lit(60, 24, 60));
  glint(g, SHIELD, 34, 26, 6, 3.5, 0.7, -0.2);
}

const SPAR_PAINTS: Readonly<Record<SparIcon, Paint>> = {
  pounce, guard, trick, flinch, hit, crit, ribbon, shield: shieldIcon,
};

// ---------- the trip icons: 16 layout px, on cards, the note, the Coop's grass and postcards ----------

/** A grassy mound about (x, y). */
function mound(g: G, x: number, y: number, rx: number, ry: number): void {
  const m = oval(x, y, rx, ry);
  part(g, m, grass(), lit(x - rx * 0.4, y - ry, rx * 1.2), FINE);
  glint(g, m, x - rx * 0.45, y - ry * 0.45, rx * 0.28, ry * 0.25, 0.35, 0);
}

/** A round crown of leaf puffs (x, y, r), lit on its upper left: the trees of the woods and the orchard. */
function crown(g: G, puffs: readonly (readonly [number, number, number])[], l: Lit): Path {
  const shape = union(...puffs.map(([x, y, r]) => oval(x, y, r, r)));
  part(g, shape, leaves(), l, FINE);
  // the light side of the leaves, a soft lighter cloud over the upper-left puffs
  clipToBody(g, shape, () => fillPath(g, union(...puffs.map(([x, y, r]) => oval(x - r * 0.28, y - r * 0.32, r * 0.62, r * 0.6))), rgba(WORLD.leaf[3], 0.35)));
  return shape;
}

const WOODS_PUFFS = [[37, 37, 21], [20, 45, 13], [55, 42, 14], [28, 23, 14], [47, 23, 13]] as const;
const TOADSTOOL_CAP = capPath(75, 57, 73, 28, 2);

function mossyWoods(g: G): void {
  mound(g, 50, 88, 46, 8.5);
  part(g, capsule([37, 86], [37, 52], 13, 11), wood(), lit(33, 56, 30), FINE);
  const top = crown(g, WOODS_PUFFS, lit(26, 22, 44));
  glint(g, top, 25, 20, 7, 4, 0.55);
  // a toadstool at the foot of the tree
  part(g, capsule([75, 85], [75, 70], 9, 10.5), pale(CREAM), lit(72, 72, 14), FINE);
  part(g, TOADSTOOL_CAP, tone(ROSE), lit(68, 58, 20), FINE);
  clipToBody(g, TOADSTOOL_CAP, () => fillPath(g, union(oval(68, 64, 3.2, 2.6), oval(80, 61, 2.8, 2.3), oval(77, 68, 2.2, 1.8)), CREAM));
}

/** A crystal from the middle of its foot `x` (`w` across, at `foot`) up to its point at `tip`, leaning `a`. */
function crystal(x: number, w: number, tip: number, foot: number, a: number): { shape: Path; facet: Path } {
  const o: Pt = [x, foot], at = (p: Pt): Pt => turned(p, o, a), shoulder = tip + w * 0.55;
  const outline: Pt[] = [[x - w / 2, foot], [x - w / 2, shoulder], [x, tip], [x + w / 2, shoulder], [x + w / 2, foot]];
  const left: Pt[] = [[x - w / 2 - 2, foot + 2], [x - w / 2 - 2, shoulder], [x, tip - 2], [x - w * 0.04, foot + 2]];
  return { shape: rounded(outline.map(at), 2.2), facet: rounded(left.map(at), 1) };
}

const CAVE_ROCK = rounded([[7, 92], [9, 80], [22, 73], [78, 73], [91, 80], [93, 92]], 6);

function crystalCaves(g: G): void {
  const teal = tone(TEAL), lav = tone(LAVENDER);
  for (const [x, w, tip, foot, a] of [[24, 18, 38, 84, -0.2], [76, 18, 30, 84, 0.16], [50, 24, 9, 84, 0]] as const) {
    const { shape, facet } = crystal(x, w, tip, foot, a);
    part(g, shape, teal, lit(x + 6, tip + 10, 50), FINE);
    inlay(g, shape, facet, lav, lit(x - w / 2, tip + 8, 50));
    glint(g, facet, x - w * 0.22, tip + w * 0.9, 1.8, 7, 0.75, a);
  }
  const rock = tone(mix(TEAL, DUSK, 0.6));
  part(g, CAVE_ROCK, rock, lit(30, 72, 60), FINE);
  glint(g, CAVE_ROCK, 26, 79, 9, 2.4, 0.3, 0);
}

const PEAK = rounded([[5, 90], [50, 20], [95, 90]], 9);
const SNOW = rounded([[12, 62], [50, 6], [88, 62], [74, 57], [63, 64], [52, 55], [41, 64], [29, 56]], 3);
/** The two clouds, each lit from its own top left. */
const CLOUDS: readonly (readonly [Path, Lit])[] = [
  [union(oval(16, 33, 11, 7.5), oval(27, 27, 11, 10), oval(37, 33, 9, 6.5)), lit(20, 20, 30)],
  [union(oval(66, 20, 9, 6.5), oval(76, 15, 10, 8.5), oval(86, 20, 8, 6)), lit(70, 9, 26)],
];

function cloudPeaks(g: G): void {
  part(g, PEAK, tone(DUSK), lit(34, 34, 70), FINE);
  inlay(g, PEAK, SNOW, pale(CREAM), lit(40, 24, 40));
  glint(g, PEAK, 42, 30, 6, 2.4, 0.6, -0.9);
  for (const [c, l] of CLOUDS) part(g, c, pale(CREAM), l, FINE);
}

const SUN = oval(70, 51, 17, 17);
const SANDBANK = blob([[6, 64], [9, 47], [22, 36], [38, 39], [51, 52], [56, 64]]);
const SEA = box(4, 58, 92, 34, 8);

function sunkenShore(g: G): void {
  part(g, SUN, gold(), lit(64, 42, 22), FINE);
  glint(g, SUN, 64, 43, 5, 3, 0.6);
  part(g, SANDBANK, pale(mix(SAND, SAND_DEEP, 0.45)), lit(22, 40, 34), FINE); // deeper than pale sand, so it reads on cream and butter
  part(g, SEA, tone(TEAL), lit(30, 60, 80), FINE);
  // the sea's foam, in two rows of short crests
  const foam = union(
    ...[[12, 68, 9], [33, 67, 10], [58, 69, 8], [80, 67, 9], [21, 80, 9], [46, 81, 10], [70, 80, 9]].map(([x, y, w]) => capsule([x!, y!], [x! + w!, y!], 3.4)),
  );
  clipToBody(g, SEA, () => fillPath(g, foam, rgba(CREAM, 0.85)));
}

const PAPER = box(16, 8, 62, 72, 5, -0.07);

function tripNote(g: G): void {
  part(g, PAPER, pale(CREAM), lit(30, 20, 80), FINE);
  const ink = rgba(DUSK, 0.5);
  clipToBody(g, PAPER, () => fillPath(g, union(capsule([27, 23], [61, 21], 3.6), capsule([27, 32], [48, 31], 3.6)), ink));
  const { pad, toes } = pawPrint(46, 58, 0.36);
  clipToBody(g, PAPER, () => fillPath(g, union(pad, ...toes), DUSK));
  // the pencil it was written with, its point on the paper
  const pencil = capsule([66, 70], [86, 90], 9.5);
  part(g, pencil, tone(LAVENDER), lit(68, 70, 26), FINE);
  const tip = rounded([[60.5, 63.5], [69, 66], [63, 72]], 1.5);
  part(g, tip, pale(SAND), lit(62, 66, 8), FINE);
  fillPath(g, oval(61.5, 65, 1.8, 1.8), DUSK);
  glint(g, pencil, 73, 75, 6, 1.6, 0.6, 0.78);
}

const BOARD_RIGHT = rounded([[10, 14], [74, 14], [90, 27], [74, 40], [10, 40]], 4);
const BOARD_LEFT = rounded([[26, 48], [90, 48], [90, 72], [26, 72], [10, 60]], 4);

function signpost(g: G): void {
  mound(g, 49, 90, 34, 6);
  part(g, capsule([49, 90], [49, 12], 11), wood(), lit(46, 40, 50), FINE);
  for (const [b, y0, x0, x1] of [[BOARD_RIGHT, 19, 16, 70], [BOARD_LEFT, 53, 30, 84]] as const) {
    part(g, b, gold(), lit(x0 + 4, y0, 60), FINE);
    clipToBody(g, b, () => fillPath(g, capsule([x0, y0 - 0.5], [x1, y0 - 0.5], 4), rgba(CREAM, 0.75)));
  }
}

const ORCHARD_PUFFS = [[50, 36, 25], [29, 42, 15], [71, 42, 15], [37, 21, 15], [63, 21, 15], [50, 52, 15]] as const;
const FRUIT: readonly Pt[] = [[33, 33], [55, 24], [67, 44], [44, 47], [25, 49], [72, 28]];
const PICKETS: readonly number[] = [9, 19, 29, 71, 81, 91];

function oldOrchard(g: G): void {
  mound(g, 50, 91, 48, 6.5);
  part(g, capsule([50, 90], [50, 58], 13, 11), wood(), lit(46, 62, 30), FINE);
  const top = crown(g, ORCHARD_PUFFS, lit(36, 20, 52));
  glint(g, top, 37, 17, 7, 4, 0.5);
  for (const [x, y] of FRUIT) {
    const f = oval(x, y, 5, 5);
    part(g, f, gold(), lit(x - 2, y - 2, 6), FINE);
    glint(g, f, x - 1.6, y - 1.8, 1.6, 1.1, 0.8);
  }
  // the old fence either side of the tree: its pickets, a rail across them
  const fence = pale(CREAM);
  for (const x of PICKETS) part(g, rounded([[x - 3.8, 92], [x - 3.8, 72], [x, 66], [x + 3.8, 72], [x + 3.8, 92]], 1.6), fence, lit(x - 2, 70, 16), FINE);
  for (const [a, b] of [[6, 32], [68, 94]] as const) part(g, capsule([a, 81], [b, 81], 4.2), fence, lit(a, 79, 30), FINE);
}

const TRIP_PAINTS: Readonly<Record<ExpeditionIcon, Paint>> = {
  'mossy-woods': mossyWoods, 'crystal-caves': crystalCaves, 'cloud-peaks': cloudPeaks, 'sunken-shore': sunkenShore,
  note: tripNote, signpost, 'old-orchard': oldOrchard,
};

// ---------- drawing ----------

const PAINTS: ReadonlyMap<string, Paint> = new Map<string, Paint>([
  ...Object.entries(OVERLAY_PAINTS),
  ...Object.entries(SPAR_PAINTS),
  ...Object.entries(TRIP_PAINTS).map(([k, p]): [string, Paint] => [`trip:${k}`, p]),
]);

/** The four overlays, the eight spar icons and the seven trip icons, each set in its old sheet's order. */
export const OVERLAY_ICONS = Object.keys(OVERLAY_PAINTS) as readonly OverlayKey[];
export const SPAR_SOFT_ICONS = Object.keys(SPAR_PAINTS) as readonly SparIcon[];
export const TRIP_ICONS = Object.keys(TRIP_PAINTS).map((k) => `trip:${k}`) as readonly TripIcon[];
export const SOFT_ICONS: readonly SoftIcon[] = [...OVERLAY_ICONS, ...SPAR_SOFT_ICONS, ...TRIP_ICONS];

/** Paints an icon into the square `size` with its top-left at the origin (for galleries; the game blits pictures). An unknown key paints nothing. */
export function paintSoftIcon(g: G, key: SoftIcon, size: number): void {
  const paint = PAINTS.get(key);
  if (!paint) return;
  g.save();
  g.scale(size / 100, size / 100);
  paint(g);
  g.restore();
}

/**
 * Blits (or, without a picture, paints) a square picture `size` in the context's units with its top-left at (x, y):
 * made once per `cacheKey` and landed size (size × the context's device scale, read from its transform, in whole device
 * px; `density` stands in only when the context cannot report its transform), then blitted unscaled on a device pixel.
 * `paint` paints the square as a box 100 units a side, its top-left at the origin, and must stay inside it. The icons
 * here are drawn through it, and the mini-games' sprites.
 */
export function drawSquarePicture(ctx: G, cacheKey: string, x: number, y: number, size: number, paint: Paint, density: number = canvasDensityOf(ctx)): void {
  drawBox(ctx, cacheKey, x, y, size, paint, { density });
}

/** Draws an icon in the square `size` with its top-left at (x, y), as one picture made at the size it lands. An unknown key draws nothing. */
export function drawSoftIcon(ctx: G, key: SoftIcon, x: number, y: number, size: number, density: number = canvasDensityOf(ctx)): void {
  const paint = PAINTS.get(key);
  if (paint) drawSquarePicture(ctx, `icon:${key}`, x, y, size, paint, density);
}
