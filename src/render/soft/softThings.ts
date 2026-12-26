import type { SeasonKey } from '../../data/seasons';
import { canvasDensity, drawPicture, hasPicture, picture, pictureFailed } from './softCache';
import {
  fillCircle, fillEllipse, fillRoundRect, linear, radial, rgba, rng, roundRectPath, shade, softDensity, softLook, type SoftLook,
} from './softKit';

// Art, not frozen, never in a save: the soft things of the walkable world (soft art, phase 1). Each thing is one
// picture, painted once per season it changes with and blitted with its feet-centre on the spot the world gives it.
// Shapes start from the approved mock-up (docs/superpowers/specs/assets/soft-art-yard-mockup.html); the light comes from
// the top left, so every thing is lit on its upper left, shaded on its lower right, and casts a soft shadow to the right.

export type SoftThing =
  | 'house' | 'tree' | 'bush' | 'bush-bare' | 'nest' | 'board' | 'bed-empty' | 'bed-dry' | 'bed-growing' | 'bed-ripe' | 'pot'
  | 'toybox' | 'bobber' | 'ball' | 'fruit-tree' | 'fruit-tree-bare' | 'stall' | 'decor-spot' | 'alert' | 'note';

export const SOFT_THINGS: readonly SoftThing[] = [
  'house', 'tree', 'bush', 'bush-bare', 'nest', 'board', 'bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe', 'pot', 'toybox',
  'bobber', 'ball', 'fruit-tree', 'fruit-tree-bare', 'stall', 'decor-spot', 'alert', 'note',
];

/**
 * Each thing's picture in world px, and how far above its bottom edge the feet line sits (room for the ground shadow).
 * Widths are even, so a thing on a whole-pixel spot lands on whole pixels.
 */
export const THING_BOX: Readonly<Record<SoftThing, { w: number; h: number; foot: number }>> = {
  house: { w: 150, h: 148, foot: 14 },
  tree: { w: 72, h: 96, foot: 12 },
  bush: { w: 68, h: 42, foot: 9 },
  'bush-bare': { w: 68, h: 42, foot: 9 },
  nest: { w: 72, h: 40, foot: 10 },
  board: { w: 66, h: 72, foot: 8 },
  'bed-empty': { w: 44, h: 36, foot: 6 },
  'bed-dry': { w: 44, h: 36, foot: 6 },
  'bed-growing': { w: 44, h: 36, foot: 6 },
  'bed-ripe': { w: 44, h: 36, foot: 6 },
  pot: { w: 40, h: 36, foot: 6 },
  toybox: { w: 40, h: 42, foot: 6 },
  bobber: { w: 12, h: 12, foot: 3 },
  ball: { w: 12, h: 12, foot: 1 },
  'fruit-tree': { w: 72, h: 96, foot: 10 },
  'fruit-tree-bare': { w: 72, h: 96, foot: 10 },
  stall: { w: 84, h: 100, foot: 9 },
  'decor-spot': { w: 24, h: 16, foot: 3 },
  alert: { w: 16, h: 16, foot: 0 },
  note: { w: 30, h: 26, foot: 4 },
};

/** Where smoke rises from a thing, from its feet-centre: the house's chimney top and the cooking pot's brim. */
export const SMOKE_FROM: Readonly<Partial<Record<SoftThing, { x: number; y: number }>>> = { house: { x: 32, y: -131 }, pot: { x: 0, y: -25 } };

/** Things that look the same in every season: one picture serves them all year. */
const ALL_YEAR: ReadonlySet<SoftThing> = new Set(['pot', 'bobber', 'ball', 'decor-spot', 'alert', 'note']);

type G = CanvasRenderingContext2D;
type Puff = readonly [number, number, number];
const TAU = Math.PI * 2;

// ---------- shared touches ----------

/** The soft shadow a thing casts on the ground, an ellipse fading at its rim. */
function softShadow(g: G, look: SoftLook, x: number, y: number, rx: number, ry: number, a = 0.3): void {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  fillCircle(g, 0, 0, rx, radial(g, 0, 0, 0, rx, [[0, rgba(look.shadow, a)], [0.55, rgba(look.shadow, a * 0.85)], [1, rgba(look.shadow, 0)]]));
  g.restore();
}

/** Snow lying on a curved top: shaded underside, white body, a bright lit spot on its upper left. */
function snowCap(g: G, look: SoftLook, x: number, y: number, rx: number, ry: number): void {
  fillEllipse(g, x + 0.5, y + 1, rx, ry, look.leaf[2]);
  fillEllipse(g, x, y, rx, ry, look.leaf[3]);
  fillEllipse(g, x - rx * 0.3, y - ry * 0.3, rx * 0.45, ry * 0.4, '#ffffff');
}

/** Winter's snow colours: the season's two lightest leaf shades are snow. */
const SNOW = (look: SoftLook): { shade: string; body: string } => ({ shade: look.leaf[2], body: look.leaf[3] });

/** A tiny five-petal blossom. */
function blossom(g: G, x: number, y: number, s: number, petal: string, heart: string): void {
  for (let i = 0; i < 5; i++) {
    const a = i * (TAU / 5) - Math.PI / 2;
    fillCircle(g, x + Math.cos(a) * 1.25 * s, y + Math.sin(a) * 1.25 * s, 1.1 * s, petal);
  }
  fillCircle(g, x, y, 0.75 * s, heart);
}

/** Points scattered inside a crown's puffs, from a fixed seed. */
function inPuffs(puffs: readonly Puff[], n: number, seed: number, cx: number, cy: number, s: number, reach = 0.72): [number, number][] {
  const r = rng(seed);
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [x, y, pr] = puffs[Math.floor(r() * puffs.length)]!;
    const a = r() * TAU, d = Math.sqrt(r()) * pr * reach;
    out.push([cx + (x + Math.cos(a) * d) * s, cy + (y + Math.sin(a) * d) * s]);
  }
  return out;
}

/** The leaf colours a crown is drawn in: in winter the evergreen shades, as the season's light leaf shades are snow. */
function leafShades(look: SoftLook): readonly [string, string, string, string] {
  if (look.touch !== 'snow') return look.leaf;
  return [look.leaf[0], look.leaf[1], shade(look.leaf[1], 0.16), shade(look.leaf[1], 0.32)];
}

/**
 * A crown of round puffs, the mock-up's way: a dark rim below each, the body, a lit puff toward the top left, a bright
 * highlight on the upper puffs, and a few leaf marks. `hi` says how many of the puffs (from the first) get a highlight.
 */
function crown(g: G, look: SoftLook, puffs: readonly Puff[], cx: number, cy: number, s: number, hi: number, seed: number): void {
  const [dark, body, light, high] = leafShades(look);
  for (const [x, y, r] of puffs) fillCircle(g, cx + x * s, cy + y * s + 2, (r + 2.5) * s, dark);
  for (const [x, y, r] of puffs) fillCircle(g, cx + x * s, cy + y * s, r * s, body);
  for (const [x, y, r] of puffs) fillCircle(g, cx + (x - 4) * s, cy + (y - 5) * s, r * 0.72 * s, light);
  for (const [x, y, r] of puffs.slice(0, hi)) fillCircle(g, cx + (x - 7) * s, cy + (y - 9) * s, r * 0.36 * s, high);
  const r = rng(seed);
  for (const [x, y] of inPuffs(puffs, 9, seed ^ 0x51, cx, cy, s, 0.8)) fillEllipse(g, x, y, 3 * s, 1.6 * s, rgba(dark, 0.45), r() * Math.PI);
}

/** The season's touch on a crown: blossom in spring, snow caps in winter. */
function crownTouch(g: G, look: SoftLook, puffs: readonly Puff[], cx: number, cy: number, s: number, seed: number, blossoms: number): void {
  if (look.touch === 'blossom') {
    const petals = [look.flowers[1] ?? '#ffb8d2', '#ffffff', look.flowers[4] ?? '#ffd0e2'];
    inPuffs(puffs, blossoms, seed ^ 0xb1, cx, cy, s, 0.78).forEach(([x, y], i) => blossom(g, x, y, s * 1.05, petals[i % 3]!, look.flowers[2] ?? '#fff0a0'));
  }
  if (look.touch === 'snow') {
    // snow lying on the top of every puff that has sky above it
    for (const [x, y, r] of puffs) if (y < 10) snowCap(g, look, cx + (x - r * 0.1) * s, cy + (y - r * 0.7) * s, r * 0.78 * s, r * 0.36 * s);
  }
}

// ---------- plants ----------

const TREE_S = 0.9;
const TREE_PUFFS: readonly Puff[] = [[0, 0, 25], [-19, 8, 18], [19, 8, 18], [-10, -15, 17], [11, -15, 17], [0, 14, 20], [-24, -2, 12], [24, -2, 12]];

function trunk(g: G, look: SoftLook, w0: number, w1: number, h: number): void {
  const [dark, mid, light] = look.wood;
  g.fillStyle = linear(g, -w0, 0, w0, 0, [[0, shade(light, -0.06)], [0.5, mid], [1, dark]]);
  g.beginPath();
  g.moveTo(-w0, 0);
  g.quadraticCurveTo(-w1 * 0.8, -h * 0.5, -w1, -h);
  g.lineTo(w1, -h);
  g.quadraticCurveTo(w1 * 0.8, -h * 0.5, w0 * 1.15, 0);
  g.closePath();
  g.fill();
  // a lit streak down the left, and roots spreading into the grass
  g.strokeStyle = rgba(shade(light, 0.25), 0.6);
  g.lineWidth = 1.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-w0 * 0.55, -2);
  g.quadraticCurveTo(-w1 * 0.45, -h * 0.5, -w1 * 0.55, -h + 2);
  g.stroke();
  fillEllipse(g, w0 * 0.3, -0.5, w0 * 1.5, 1.8, rgba(dark, 0.5));
}

function paintTree(g: G, look: SoftLook): void {
  const s = TREE_S, top = -54 * s;
  softShadow(g, look, 6, 1, 28, 9.5);
  trunk(g, look, 6 * s, 5 * s, 32 * s);
  crown(g, look, TREE_PUFFS, 0, top, s, 5, 0x7ee);
  crownTouch(g, look, TREE_PUFFS, 0, top, s, 0x7ee, 14);
}

/** The fruit tree: a round dome of leaves (the plain tree is a lobed cloud), on a short trunk that forks under it. */
const FRUIT_R = 26;
const FRUIT_PUFFS: readonly Puff[] = (() => {
  const out: Puff[] = [[0, 0, FRUIT_R]];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * (TAU / 10);
    out.push([Math.cos(a) * FRUIT_R * 0.84, Math.sin(a) * FRUIT_R * 0.84, 9.5]);
  }
  return out;
})();
const FRUIT: readonly [number, number][] = [[-13, -8], [-3, -16], [10, -11], [17, 1], [-17, 5], [-6, 0], [5, 4], [13, -20], [-12, 15], [8, 16], [0, -27]];
/** Red and orange fruit; in autumn, among orange leaves, red and plum, so the fruit still stands out. */
const fruitColours = (look: SoftLook): readonly [string, string] => (look.touch === 'leaves' ? ['#e8435e', '#8e3f94'] : ['#e8435e', '#ff9a3c']);

function paintFruitTree(g: G, look: SoftLook, fruit: boolean): void {
  const cy = -50;
  // a ring of bare earth kept clear round its foot, as in an orchard (under the snow in winter)
  if (look.touch !== 'snow') {
    fillEllipse(g, 1, 0.6, 17, 5.4, rgba('#7a5134', 0.5));
    fillEllipse(g, 0.4, 0.1, 15.5, 4.5, rgba('#a77a52', 0.55));
    fillEllipse(g, -4, -0.9, 7, 1.6, rgba('#d2a679', 0.4));
  }
  softShadow(g, look, 6, 1, 28, 9);
  trunk(g, look, 7, 6, 24);
  // the fork, its arms reaching up into the crown
  g.strokeStyle = look.wood[1];
  g.lineWidth = 3.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-1, -20);
  g.quadraticCurveTo(-5, -26, -10, -30);
  g.moveTo(1, -20);
  g.quadraticCurveTo(6, -27, 11, -31);
  g.stroke();
  const [dark, body, light, high] = leafShades(look);
  for (const [x, y, r] of FRUIT_PUFFS) fillCircle(g, x, cy + y + 2, r + 2.5, dark);
  for (const [x, y, r] of FRUIT_PUFFS) fillCircle(g, x, cy + y, r, body);
  // the dome's lit side, a soft round highlight, and leaf marks
  fillCircle(g, -5, cy - 6, FRUIT_R * 0.78, light);
  for (const [x, y, r] of FRUIT_PUFFS.slice(1)) if (x < 4 && y < 6) fillCircle(g, x - 2, y + cy - 2.5, r * 0.7, light);
  fillEllipse(g, -11, cy - 14, 8, 5.5, high, -0.5);
  fillCircle(g, -18, cy - 4, 3, high);
  const r = rng(0xf2);
  for (const [x, y] of inPuffs(FRUIT_PUFFS, 10, 0xf3, 0, cy, 1, 0.85)) fillEllipse(g, x, y, 3, 1.6, rgba(dark, 0.45), r() * Math.PI);
  crownTouch(g, look, FRUIT_PUFFS, 0, cy, 1, 0xf4, 12);
  if (fruit) {
    FRUIT.forEach(([x, y], i) => {
      const col = fruitColours(look)[i % 2]!;
      fillCircle(g, x + 0.7, cy + y + 0.9, 4.1, shade(col, -0.4));
      fillCircle(g, x, cy + y, 3.7, col);
      fillCircle(g, x + 0.9, cy + y + 1, 2, shade(col, -0.12));
      fillCircle(g, x - 1.2, cy + y - 1.3, 1.2, rgba('#ffffff', 0.85));
      // a stalk
      g.strokeStyle = look.wood[0];
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x + 0.3, cy + y - 3.4);
      g.lineTo(x + 1.2, cy + y - 5);
      g.stroke();
    });
  } else {
    // shaken bare: a few leaves have come down with the fruit
    for (const [x, y, a, col] of [[-14, -1, 0.6, body], [9, 2.5, -0.4, light], [16, -2, 1.9, body], [-6, 3.5, 2.6, light]] as const) leaf(g, look, x, y, a, col);
  }
}

/** One fallen leaf lying on the ground. */
function leaf(g: G, look: SoftLook, x: number, y: number, a: number, col: string): void {
  const len = 3.6, wid = 1.8;
  const ux = Math.cos(a), uy = Math.sin(a);
  const shape = (px: number, py: number): void => {
    g.beginPath();
    g.moveTo(px - ux * len, py - uy * len);
    g.quadraticCurveTo(px - uy * wid * 1.4, py + ux * wid * 1.4, px + ux * len, py + uy * len);
    g.quadraticCurveTo(px + uy * wid * 1.4, py - ux * wid * 1.4, px - ux * len, py - uy * len);
    g.closePath();
  };
  shape(x + 0.6, y + 0.9);
  g.fillStyle = rgba(look.shadow, 0.25);
  g.fill();
  shape(x, y);
  g.fillStyle = col;
  g.fill();
}

const BUSH_PUFFS: readonly Puff[] = [[0, -13, 15], [-17, -9, 11], [17, -9, 11], [-8, -18, 10], [9, -18, 10]];
const BERRIES: readonly [number, number][] = [[-14, -9], [-3, -18], [8, -10], [17, -13], [-2, -6], [10, -21], [-17, -15]];

function paintBush(g: G, look: SoftLook, berries: boolean): void {
  softShadow(g, look, 4, 0, 29, 8.5);
  const [dark, body, light, high] = leafShades(look);
  for (const [x, y, r] of BUSH_PUFFS) fillCircle(g, x, y + 2, r + 2, dark);
  for (const [x, y, r] of BUSH_PUFFS) fillCircle(g, x, y, r, body);
  for (const [x, y, r] of BUSH_PUFFS) fillCircle(g, x - 3, y - 3, r * 0.66, light);
  for (const [x, y, r] of BUSH_PUFFS.slice(0, 3)) fillCircle(g, x - 5, y - 6, r * 0.3, high);
  const r = rng(0xb05);
  for (const [x, y] of inPuffs(BUSH_PUFFS, 6, 0xb06, 0, 0, 1, 0.75)) fillEllipse(g, x, y, 2.6, 1.4, rgba(dark, 0.45), r() * Math.PI);
  crownTouch(g, look, BUSH_PUFFS, 0, 0, 1, 0xb07, 6);
  if (berries) {
    for (const [x, y] of BERRIES) {
      fillCircle(g, x + 0.6, y + 0.8, 3.7, shade('#e2456f', -0.4));
      fillCircle(g, x, y, 3.3, '#e2456f');
      fillCircle(g, x - 1, y - 1, 1.2, '#ffc2d4');
    }
  } else {
    // searched: the berries are gone, and a few leaves lie at its foot
    for (const [x, y, a, col] of [[-21, 1.5, 0.4, body], [13, 3, -0.7, light], [24, 0, 2.1, body]] as const) leaf(g, look, x, y, a, col);
  }
}

// ---------- the house, nest and board ----------

const HOUSE_X = -64, HOUSE_W = 128;

function roofPath(g: G): void {
  const x = HOUSE_X, w = HOUSE_W;
  g.beginPath();
  g.moveTo(x - 6, -58);
  g.quadraticCurveTo(x + 10, -104, x + 40, -116);
  g.lineTo(x + w - 40, -116);
  g.quadraticCurveTo(x + w - 10, -104, x + w + 6, -58);
  g.quadraticCurveTo(x + w / 2, -50, x - 6, -58);
  g.closePath();
}

function paintHouse(g: G, look: SoftLook): void {
  const x = HOUSE_X, w = HOUSE_W;
  const snow = look.touch === 'snow';
  softShadow(g, look, 8, 2, 66, 12, 0.32);
  // chimney
  fillRoundRect(g, x + 88, -124, 16, 34, 2, linear(g, x + 88, 0, x + 104, 0, [[0, '#cf9f7d'], [1, '#a5775a']]));
  fillRoundRect(g, x + 86, -128, 20, 7, 2, '#d9b08c');
  fillRoundRect(g, x + 87, -128, 18, 2.5, 1.2, '#ecd0b2');
  if (snow) snowCap(g, look, x + 95.5, -129, 10.5, 3.2);
  // walls: lit on the left, a plinth along the foot
  g.fillStyle = linear(g, x, 0, x + w, 0, [[0, '#fff6df'], [0.7, '#f7e6c2'], [1, '#e6cfa3']]);
  g.beginPath();
  roundRectPath(g, x + 8, -62, w - 16, 62, [4, 4, 3, 3]);
  g.fill();
  fillRoundRect(g, x + 8, -9, w - 16, 9, [0, 0, 3, 3], '#b9a48a');
  fillRoundRect(g, x + 8, -9, w - 16, 2, 0, '#cdb99c');
  fillRoundRect(g, x + w - 14, -62, 6, 53, 0, rgba('#c9ab7c', 0.35));
  // door
  fillRoundRect(g, x + 52, -40, 24, 40, [12, 12, 0, 0], '#8c5a3a');
  fillRoundRect(g, x + 55, -37, 18, 37, [9, 9, 0, 0], linear(g, x + 55, 0, x + 73, 0, [[0, '#d08b58'], [1, '#a8693d']]));
  fillRoundRect(g, x + 63, -37, 2, 37, 0, '#a5683c');
  fillCircle(g, x + 69, -17, 2, '#ffd95a');
  fillCircle(g, x + 68.4, -17.6, 0.8, '#fff3b8');
  fillRoundRect(g, x + 46, -2, 36, 5, 2, '#d9c7a8');
  fillRoundRect(g, x + 46, -2, 36, 1.6, 1, '#ece0c8');
  // windows, lit from inside, with flower boxes (snowed over in winter)
  for (const wx of [x + 18, x + 88]) {
    fillRoundRect(g, wx - 2, -46, 26, 26, 5, '#a5683c');
    fillRoundRect(g, wx, -44, 22, 22, 4, radial(g, wx + 8, -36, 2, 20, [[0, '#fff5b8'], [1, '#ffc56a']]));
    fillRoundRect(g, wx + 10, -44, 2, 22, 0, '#a5683c');
    fillRoundRect(g, wx, -34, 22, 2, 0, '#a5683c');
    fillEllipse(g, wx + 5, -40, 3, 1.4, rgba('#ffffff', 0.6), -0.5);
    fillRoundRect(g, wx - 3, -21, 28, 7, 3, '#a5683c');
    fillRoundRect(g, wx - 3, -21, 28, 2, 1, '#c07d4c');
    for (let i = 0; i < 4; i++) {
      fillCircle(g, wx + 2 + i * 6, -20, 2.6, snow ? look.leaf[0] : '#57bd6c');
      if (snow) fillEllipse(g, wx + 2 + i * 6, -23, 3.4, 2.2, i % 2 ? look.leaf[2] : look.leaf[3]);
      else fillCircle(g, wx + 2 + i * 6, -23, 3.4, ['#ff8fb4', '#ffe07a', '#ffffff', '#ff8fb4'][i]!);
    }
  }
  // roof: tiles, lit on the left and shaded on the right, a darker eave
  g.fillStyle = linear(g, 0, -118, 0, -56, [[0, '#ff8e8e'], [0.6, '#ea5f77'], [1, '#c94565']]);
  roofPath(g);
  g.fill();
  g.save();
  roofPath(g);
  g.clip();
  g.strokeStyle = 'rgba(150,40,70,0.32)';
  g.lineWidth = 1.5;
  for (let row = 0; row < 5; row++) for (let i = -1; i < 13; i++) {
    const ax = x + i * 12 + (row % 2) * 6;
    if (ax < -66 || ax > 66) continue;
    g.beginPath();
    g.arc(ax, -112 + row * 12, 7, 0.2, 2.94);
    g.stroke();
  }
  fillEllipse(g, x + 44, -104, 40, 10, 'rgba(255,220,210,0.35)', -0.1);
  g.fillStyle = linear(g, -40, 0, 70, 0, [[0, 'rgba(120,20,60,0)'], [1, 'rgba(120,20,60,0.2)']]);
  g.fillRect(-40, -120, 111, 70);
  if (snow) {
    // a blanket of snow over the upper roof, its lower edge lumpy, and icicles along it
    g.fillStyle = look.leaf[2];
    g.fillRect(x - 6, -122, w + 12, 44);
    for (let i = 0; i <= 13; i++) fillCircle(g, -66 + i * (132 / 13), -76 + (i % 2) * 1.5, 6, look.leaf[2]);
    g.fillStyle = look.leaf[3];
    g.fillRect(x - 6, -122, w + 12, 42);
    for (let i = 0; i <= 13; i++) fillCircle(g, -66 + i * (132 / 13), -78.5 + (i % 2) * 1.5, 5.5, look.leaf[3]);
    fillEllipse(g, x + 40, -106, 34, 7, 'rgba(255,255,255,0.9)', -0.12);
  }
  g.restore();
  g.strokeStyle = shade('#c94565', -0.2);
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(x - 5, -57.5);
  g.quadraticCurveTo(x + w / 2, -49.5, x + w + 5, -57.5);
  g.stroke();
  if (snow) {
    for (const [ix, len] of [[x + 14, 5], [x + 30, 3.5], [x + 52, 6], [x + 77, 4], [x + 98, 5.5], [x + 114, 3.5]] as const) {
      g.beginPath();
      g.moveTo(ix - 1.6, -74);
      g.lineTo(ix + 1.6, -74);
      g.lineTo(ix, -74 + len);
      g.closePath();
      g.fillStyle = look.leaf[3];
      g.fill();
    }
  } else {
    fillRoundRect(g, x + 40, -119, w - 80, 5, 2.5, '#ffa3a0');
    fillRoundRect(g, x + 42, -119, w - 96, 1.6, 1, '#ffd0c8');
  }
  // the lantern by the door
  fillCircle(g, x + 46, -34, 9, 'rgba(255,233,160,0.25)');
  fillCircle(g, x + 46, -34, 3, '#ffe9a0');
}

function paintNest(g: G, look: SoftLook): void {
  softShadow(g, look, 3, 1, 32, 8.5);
  fillEllipse(g, 0, -8, 31, 13, '#a8743a');
  fillEllipse(g, 0, -11, 29, 10.5, linear(g, -29, 0, 29, 0, [[0, '#f0c877'], [0.6, '#e2b565'], [1, '#c99447']]));
  // the bowl: deep at the back, where the eggs sit
  fillEllipse(g, 0, -11, 21, 6.8, '#a86f38');
  fillEllipse(g, 0, -12.6, 18, 4.4, '#8a5a2e');
  fillEllipse(g, 2, -9.5, 14, 2.6, rgba('#c08448', 0.7));
  const r = rng(0x4e57);
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU;
    g.strokeStyle = i % 3 ? '#f5d68a' : '#b98244';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(Math.cos(a) * 23, -10.5 + Math.sin(a) * 8.2);
    g.lineTo(Math.cos(a + 0.35) * 28, -9.5 + Math.sin(a + 0.35) * 10);
    g.stroke();
  }
  // lit front rim
  g.strokeStyle = 'rgba(255,240,190,0.8)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.ellipse(0, -10, 25, 8.6, 0, 2.3, 3.0);
  g.stroke();
  if (look.touch === 'snow') {
    for (const [x, y, rx] of [[-22, -16, 6], [19, -17, 5], [-4, -20, 4.5], [24, -9, 3.5], [-26, -7, 3.5]] as const) snowCap(g, look, x, y, rx, rx * 0.45);
  }
}

function paintBoard(g: G, look: SoftLook): void {
  const [dark, mid, light] = look.wood;
  softShadow(g, look, 4, 1, 26, 6.5);
  for (const px of [-20, 15]) {
    fillRoundRect(g, px, -32, 5, 32, 2, linear(g, px, 0, px + 5, 0, [[0, light], [1, dark]]));
  }
  fillRoundRect(g, -26, -47, 52, 31, 4, linear(g, -26, 0, 26, 0, [[0, shade(mid, 0.12)], [1, shade(mid, -0.18)]]));
  fillRoundRect(g, -23, -44, 46, 25, 3, '#e8c891');
  fillRoundRect(g, -23, -44, 46, 3, 2, '#d4b078');
  // notes pinned up
  fillRoundRect(g, -19, -41, 14, 17, 1.5, '#fffdf5');
  fillRoundRect(g, -1, -41, 17, 9, 1.5, '#ffe9a0');
  fillRoundRect(g, 2, -30, 13, 8, 1.5, '#c8f0ff');
  fillRoundRect(g, -6, -38, 2, 12, 1, rgba('#9c7a52', 0.25));
  fillCircle(g, -12, -40, 1.6, '#e2456f');
  fillCircle(g, 7.5, -40, 1.6, '#4aa8d8');
  g.strokeStyle = 'rgba(120,100,90,0.5)';
  g.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(-16, -36 + i * 4);
    g.lineTo(-8, -36 + i * 4);
    g.stroke();
  }
  // a little gable roof: lit left slope, shaded right
  const roof = (from: number, to: number, fill: string): void => {
    g.beginPath();
    g.moveTo(from, -46);
    g.lineTo(0, -59);
    g.lineTo(to, -46);
    g.quadraticCurveTo(to / 2, -44, 0, -45);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  roof(-31, 0, '#f27088');
  roof(31, 0, '#d24c66');
  fillRoundRect(g, -31, -47, 62, 2.4, 1.2, '#b93f5a');
  if (look.touch === 'snow') {
    g.beginPath();
    g.moveTo(-29, -47);
    g.lineTo(0, -60.5);
    g.lineTo(29, -47);
    g.quadraticCurveTo(15, -50, 0, -55);
    g.quadraticCurveTo(-15, -50, -29, -47);
    g.closePath();
    g.fillStyle = look.leaf[3];
    g.fill();
    fillEllipse(g, -12, -53, 7, 1.6, '#ffffff', -0.42);
  }
}

// ---------- small things around the house ----------

function paintPot(g: G, look: SoftLook): void {
  softShadow(g, look, 3, 0, 17, 5);
  for (const [dx, col] of [[-6, '#ff9a3c'], [0, '#ffd04a'], [6, '#ff7a3c']] as const) {
    g.beginPath();
    g.moveTo(dx - 4, -1);
    g.quadraticCurveTo(dx, -14, dx + 4, -1);
    g.fillStyle = col;
    g.fill();
  }
  fillRoundRect(g, -13, -3, 26, 4, 2, '#8a5a3a');
  fillRoundRect(g, -13, -3, 26, 1.4, 1, '#a8744c');
  fillEllipse(g, 0, -13, 14, 12, linear(g, -14, 0, 14, 0, [[0, '#7e7a96'], [0.5, '#5a5674'], [1, '#3d3a55']]));
  // handles
  fillEllipse(g, -14, -16, 2.2, 2.8, '#4a4662');
  fillEllipse(g, 14, -16, 2.2, 2.8, '#36334c');
  fillEllipse(g, 0, -22, 13, 4.5, '#2f2c44');
  fillEllipse(g, 0, -22, 10.5, 3.2, '#f3a45a');
  fillEllipse(g, -3, -23, 4, 1.2, '#ffd9a0');
  fillEllipse(g, -7, -14, 2.5, 5, 'rgba(255,255,255,0.3)', 0.3);
}

function paintToybox(g: G, look: SoftLook): void {
  softShadow(g, look, 2, 0, 17, 5);
  fillRoundRect(g, -14, -18, 28, 18, 3, linear(g, -14, 0, 14, 0, [[0, '#6fb7f0'], [1, '#3f86cf']]));
  fillRoundRect(g, 10, -17, 4, 16, [0, 3, 3, 0], rgba('#2c6aa8', 0.35));
  fillRoundRect(g, -14, -12, 28, 3, 0, '#ffd95a');
  fillCircle(g, 0, -10.5, 3, '#ffe9a0');
  fillCircle(g, -0.8, -11.3, 1, '#fffbe0');
  // a ball and a star poking out over the lid
  fillCircle(g, -6, -27, 6.5, '#ff6f8f');
  fillCircle(g, -3.6, -25, 4.5, '#ef5579');
  fillCircle(g, -8, -29, 2, '#ffc2d4');
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(-6, -27, 6.5, 0.6, 2.4);
  g.stroke();
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * 0.628 - 1.57, r = i % 2 ? 2.6 : 6;
    g.lineTo(7 + Math.cos(a) * r, -28 + Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = '#ffd95a';
  g.fill();
  fillCircle(g, 6, -29.5, 1.3, '#fff3b8');
  fillRoundRect(g, -15, -23, 30, 7, 3, linear(g, -15, 0, 15, 0, [[0, '#a8dcff'], [1, '#6fb7f0']]));
  fillRoundRect(g, -13, -22.5, 20, 1.6, 1, rgba('#ffffff', 0.6));
  if (look.touch === 'snow') {
    snowCap(g, look, 1, -23, 6, 1.8);
    snowCap(g, look, 11, -23.5, 4, 1.4);
    snowCap(g, look, -12, -23, 3, 1.2);
  }
}

/** A garden bed: a wooden frame round its soil, and what grows in it. */
function paintBed(g: G, look: SoftLook, state: 'empty' | 'dry' | 'growing' | 'ripe'): void {
  const [dark, mid, light] = look.wood;
  softShadow(g, look, 3, 0, 19, 5);
  fillRoundRect(g, -15, -22, 30, 22, 4, linear(g, -15, -22, 15, 0, [[0, shade(light, -0.05)], [1, shade(mid, -0.12)]]));
  fillRoundRect(g, -15, -22, 30, 2.4, [4, 4, 0, 0], shade(light, 0.18));
  fillRoundRect(g, -15, -3, 30, 3, [0, 0, 4, 4], dark);
  // the soil: dug dark when empty, dry and pale when sown, dark and wet once watered
  const soil = state === 'dry' ? ['#b48c64', '#987150'] : state === 'empty' ? ['#8a5a3a', '#6b4229'] : ['#6e4630', '#4f301f'];
  fillRoundRect(g, -12, -19, 24, 16, 3, linear(g, 0, -19, 0, -3, [[0, soil[0]!], [1, soil[1]!]]));
  fillRoundRect(g, -12, -19, 24, 2, [3, 3, 0, 0], rgba('#3a2214', 0.35));
  if (state === 'empty') {
    for (let i = 0; i < 3; i++) {
      fillEllipse(g, 0, -15.5 + i * 5, 10, 1.6, 'rgba(60,34,20,0.5)');
      fillEllipse(g, 0, -14 + i * 5, 9, 0.8, 'rgba(190,140,100,0.35)');
    }
  }
  if (state === 'dry') {
    // sown rows raised in cracked dry soil, and a seed packet on a stake to say what was planted
    g.strokeStyle = 'rgba(110,76,48,0.55)';
    g.lineWidth = 0.8;
    for (const [x0, y0, x1, y1, x2, y2] of [[-10, -16, -7, -14, -8, -11], [3, -17, 5, -15, 8, -16], [-2, -7, 1, -6, 2, -4.5], [7, -8, 9, -6, 10, -7]] as const) {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
    for (const y of [-14, -7.5]) {
      fillEllipse(g, 0.5, y + 1.2, 10, 2.2, '#7c5a3c');
      fillEllipse(g, 0, y, 10, 2.2, '#c9a27a');
      fillEllipse(g, -2, y - 0.8, 6, 0.8, '#e2c49e');
    }
    fillRoundRect(g, 7.4, -25, 1.6, 12, 0.8, mid);
    fillRoundRect(g, 3.5, -29.5, 9, 7, 1.5, '#d9c9ab');
    fillRoundRect(g, 4, -29, 8, 6, 1.2, '#fffaf0');
    fillCircle(g, 7, -26, 1.6, '#ff8fb4');
    fillEllipse(g, 9.4, -27.2, 1.5, 0.8, '#57bd6c', -0.5);
  }
  if (state === 'growing') {
    fillEllipse(g, -4, -15, 6, 1.2, 'rgba(255,255,255,0.22)', -0.1);
    for (const dx of [-7, 0, 7]) {
      const y = -11;
      g.strokeStyle = '#3f9c5a';
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(dx, y + 4);
      g.lineTo(dx, y - 4);
      g.stroke();
      fillEllipse(g, dx - 3, y - 4.5, 3.4, 1.9, '#6fcf7a', -0.5);
      fillEllipse(g, dx + 3, y - 4.5, 3.4, 1.9, '#4fb36a', 0.5);
      fillEllipse(g, dx - 3.6, y - 5, 1.5, 0.7, '#b8f0a8', -0.5);
    }
  }
  if (state === 'ripe') {
    // leafy plants, each with a big round fruit
    for (const dx of [-7, 0, 7]) {
      const y = -12;
      g.strokeStyle = '#3f9c5a';
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(dx, y + 5);
      g.lineTo(dx, y - 7);
      g.stroke();
      fillEllipse(g, dx - 3.8, y - 7, 4.2, 2.3, '#62c474', -0.6);
      fillEllipse(g, dx + 3.8, y - 7, 4.2, 2.3, '#48a862', 0.6);
      fillEllipse(g, dx, y - 9.5, 2.4, 3.6, '#57bd6c');
      fillEllipse(g, dx - 4.4, y - 7.6, 1.8, 0.8, '#b8f0a8', -0.6);
      fillCircle(g, dx + 0.6, y + 0.9, 4, shade('#e2456f', -0.4));
      fillCircle(g, dx, y, 3.6, '#e2456f');
      fillCircle(g, dx - 1.2, y - 1.2, 1.2, '#ffc2d4');
    }
  }
  if (look.touch === 'snow') {
    snowCap(g, look, -11, -22, 4, 1.4);
    snowCap(g, look, 11, -22, 4, 1.4);
  }
}

// ---------- the Meadow's festival stall ----------

const STALL_STRIPES = ['#ef5f7b', '#fff4dc'] as const;
const BUNTING = ['#ffd95a', '#7cc8f0', '#9be383', '#ff9fc0', '#c9a8ff'] as const;

function paintStall(g: G, look: SoftLook): void {
  const [dark, mid, light] = look.wood;
  softShadow(g, look, 4, 1, 37, 8, 0.32);
  // posts up to the awning
  for (const px of [-34, 30]) fillRoundRect(g, px, -64, 4, 40, 1.5, linear(g, px, 0, px + 4, 0, [[0, light], [1, dark]]));
  // the counter: planks lit on the left, a sign with a heart
  fillRoundRect(g, -33, -29, 66, 29, [2, 2, 3, 3], linear(g, -33, 0, 33, 0, [[0, shade(light, 0.1)], [0.6, mid], [1, shade(mid, -0.2)]]));
  g.strokeStyle = rgba(dark, 0.35);
  g.lineWidth = 1;
  for (let px = -22; px <= 22; px += 11) {
    g.beginPath();
    g.moveTo(px, -27);
    g.lineTo(px, -2);
    g.stroke();
  }
  fillRoundRect(g, -33, -4, 66, 4, [0, 0, 3, 3], dark);
  fillRoundRect(g, -11, -23, 22, 14, 3, '#c98f57');
  fillRoundRect(g, -10, -22, 20, 12, 2.5, '#fff6df');
  g.beginPath();
  g.moveTo(0, -12.5);
  g.bezierCurveTo(-7, -16.5, -4.5, -21.5, 0, -18.5);
  g.bezierCurveTo(4.5, -21.5, 7, -16.5, 0, -12.5);
  g.closePath();
  g.fillStyle = '#e2456f';
  g.fill();
  fillCircle(g, -2.4, -18.3, 0.9, '#ffc2d4');
  // the counter top, and the goods on it: a basket of apples, a jar of honey, a cake
  fillRoundRect(g, -37, -34, 74, 6, 3, linear(g, -37, 0, 37, 0, [[0, '#f0c48a'], [1, '#c99258']]));
  fillRoundRect(g, -35, -34, 60, 1.6, 1, rgba('#fff4dc', 0.8));
  for (const [ax, ay, col] of [[-26, -38, '#e8435e'], [-21, -39.5, '#ff9a3c'], [-16, -38, '#e8435e']] as const) {
    fillCircle(g, ax, ay, 3.2, col);
    fillCircle(g, ax - 1, ay - 1, 1, rgba('#ffffff', 0.8));
  }
  fillRoundRect(g, -30, -38, 18, 5, [1, 1, 3, 3], '#b8854f');
  fillRoundRect(g, -30, -38, 18, 1.4, 1, '#d9a874');
  fillRoundRect(g, -6, -45, 11, 11, 3, linear(g, -6, 0, 5, 0, [[0, '#ffd75e'], [1, '#e8a72c']]));
  fillRoundRect(g, -6.5, -47.5, 12, 3.2, 1.5, '#b98a6a');
  fillRoundRect(g, -4, -42, 6, 4, 1, '#fff6df');
  fillEllipse(g, -3.6, -43.5, 1, 2.2, rgba('#ffffff', 0.7));
  fillRoundRect(g, 11, -41, 17, 7, 2.5, '#f7c6d4');
  fillRoundRect(g, 11, -41, 17, 2.6, 1.5, '#fff6f9');
  fillCircle(g, 19.5, -42.6, 1.8, '#e2456f');
  fillCircle(g, 19, -43.1, 0.6, '#ffd2de');
  // the striped awning, scalloped along its edge, lit on top and shaded underneath
  const awning = (): void => {
    g.beginPath();
    g.moveTo(-40, -60);
    g.quadraticCurveTo(-38, -73, -26, -76);
    g.quadraticCurveTo(0, -80, 26, -76);
    g.quadraticCurveTo(38, -73, 40, -60);
    g.closePath();
  };
  awning();
  g.fillStyle = STALL_STRIPES[1];
  g.fill();
  g.save();
  awning();
  g.clip();
  for (let i = 0; i < 8; i += 2) {
    const sx = -40 + i * 10;
    g.beginPath();
    g.moveTo(sx, -60);
    g.lineTo(sx + 10, -60);
    g.lineTo(sx + 10 - (sx + 5) * 0.12, -80);
    g.lineTo(sx - (sx + 5) * 0.12, -80);
    g.closePath();
    g.fillStyle = STALL_STRIPES[0];
    g.fill();
  }
  g.fillStyle = linear(g, 0, -80, 0, -60, [[0, 'rgba(255,255,255,0.28)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(120,30,60,0.18)']]);
  g.fillRect(-40, -80, 80, 20);
  g.fillStyle = 'rgba(120,30,60,0.1)';
  g.fillRect(12, -80, 28, 20);
  g.restore();
  for (let i = 0; i < 8; i++) {
    const sx = -35 + i * 10;
    const col = STALL_STRIPES[i % 2]!;
    for (const [r, dy, fill] of [[5.2, 0.8, shade(col, -0.22)], [4.8, 0, col]] as const) {
      g.beginPath();
      g.moveTo(sx - r, -60.5);
      g.arc(sx, -60.5 + dy, r, Math.PI, 0, true);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    }
  }
  if (look.touch === 'snow') {
    g.beginPath();
    g.moveTo(-38, -66);
    g.quadraticCurveTo(-37, -74, -26, -77.5);
    g.quadraticCurveTo(0, -82, 26, -77.5);
    g.quadraticCurveTo(37, -74, 38, -66);
    g.quadraticCurveTo(30, -71, 18, -70);
    g.quadraticCurveTo(0, -73, -18, -70);
    g.quadraticCurveTo(-30, -71, -38, -66);
    g.closePath();
    g.fillStyle = look.leaf[3];
    g.fill();
    fillEllipse(g, -14, -76, 10, 1.6, '#ffffff', -0.08);
  }
  // bunting strung post to post under the awning
  g.strokeStyle = rgba(dark, 0.7);
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-32, -55);
  g.quadraticCurveTo(0, -47, 32, -55);
  g.stroke();
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const fx = -32 + 64 * t;
    const fy = -55 + 16 * t * (1 - t); // on the string: a quadratic curve sagging 8 px at the middle
    g.beginPath();
    g.moveTo(fx - 3, fy);
    g.lineTo(fx + 3, fy);
    g.lineTo(fx, fy + 5);
    g.closePath();
    g.fillStyle = BUNTING[i % BUNTING.length]!;
    g.fill();
  }
  // a pennant on top
  g.strokeStyle = dark;
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(0, -78);
  g.lineTo(0, -88);
  g.stroke();
  g.beginPath();
  g.moveTo(0.5, -88);
  g.lineTo(9, -85.2);
  g.lineTo(0.5, -82.4);
  g.closePath();
  g.fillStyle = '#ffd95a';
  g.fill();
  fillCircle(g, 0, -88.4, 1.2, '#ffe9a0');
}

// ---------- markers ----------

function paintDecorSpot(g: G, look: SoftLook): void {
  const r = rng(0xdec0);
  fillEllipse(g, 0.5, -5.5, 8, 3.8, rgba(look.shadow, 0.12));
  const stones = ['#cbc4b6', '#b9c2c9', '#d9d0c0', '#aeb6bd'] as const;
  const n = 9;
  // the back of the ring first, so the front pebbles overlap it
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.sin((a / n) * TAU) - Math.sin((b / n) * TAU));
  const sizes = Array.from({ length: n }, () => [2.2 + r() * 0.7, 1.55 + r() * 0.45, r() * 0.6 - 0.3, Math.floor(r() * 4)] as const);
  for (const i of order) {
    const a = (i / n) * TAU;
    const x = Math.cos(a) * 8.5, y = -6 + Math.sin(a) * 4.1;
    const [rx, ry, rot, c] = sizes[i]!;
    const col = stones[c]!;
    fillEllipse(g, x + 0.6, y + 0.9, rx, ry, rgba(look.shadow, 0.4), rot);
    fillEllipse(g, x, y, rx, ry, shade(col, -0.18), rot);
    fillEllipse(g, x - 0.2, y - 0.3, rx * 0.85, ry * 0.8, col, rot);
    fillEllipse(g, x - rx * 0.35, y - ry * 0.4, rx * 0.4, ry * 0.3, rgba('#ffffff', 0.6), rot);
  }
}

/** The "!" over a pet whose choice is waiting: a speech bubble with the mark inside, so it reads without colour. */
function paintAlert(g: G): void {
  const bubble = (inset: number): void => {
    g.beginPath();
    roundRectPath(g, -7 + inset, -16 + inset, 14 - 2 * inset, 12 - 2 * inset, 5 - inset);
  };
  const tail = (inset: number): void => {
    g.beginPath();
    g.moveTo(-3 + inset, -5);
    g.lineTo(3 - inset, -5);
    g.lineTo(0.5, -1 - inset);
    g.closePath();
  };
  // a faint drop shadow, the amber rim, then the bubble lit from the top left
  g.save();
  g.translate(0.8, 0.8);
  bubble(0);
  g.fillStyle = 'rgba(80,40,30,0.18)';
  g.fill();
  g.restore();
  const rim = '#e0951c';
  bubble(0);
  g.fillStyle = rim;
  g.fill();
  tail(0);
  g.fillStyle = rim;
  g.fill();
  const fill = linear(g, -6, -15, 6, -5, [[0, '#fff2b0'], [1, '#ffc23a']]);
  bubble(1);
  g.fillStyle = fill;
  g.fill();
  tail(1);
  g.fillStyle = fill;
  g.fill();
  fillEllipse(g, -3.6, -13.2, 2.2, 1, rgba('#ffffff', 0.85), -0.3);
  // the mark
  fillRoundRect(g, -1.35, -14, 2.7, 6, 1.35, '#b8284e');
  fillCircle(g, 0, -6.4, 1.35, '#b8284e');
}

/** A note left by the house: a folded letter lying on the grass, sealed with a heart. */
function paintNote(g: G, look: SoftLook): void {
  softShadow(g, look, 1.5, -3.6, 13, 3.6, 0.34);
  g.save();
  g.translate(0, -12);
  g.rotate(-0.12);
  const paper = (inset: number): void => {
    g.beginPath();
    roundRectPath(g, -11 + inset, -7.5 + inset, 22 - 2 * inset, 15 - 2 * inset, 2.2);
  };
  paper(0);
  g.fillStyle = '#d6c4a2';
  g.fill();
  paper(0.8);
  g.fillStyle = linear(g, -10, -7, 10, 7, [[0, '#fffdf6'], [1, '#efe2c8']]);
  g.fill();
  // the flap folded down to a point, sealed
  g.beginPath();
  g.moveTo(-10.2, -6.7);
  g.lineTo(0, 1);
  g.lineTo(10.2, -6.7);
  g.closePath();
  g.fillStyle = '#f4e9d2';
  g.fill();
  g.strokeStyle = 'rgba(160,130,90,0.55)';
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(-10.2, -6.7);
  g.lineTo(0, 1);
  g.lineTo(10.2, -6.7);
  g.stroke();
  g.beginPath();
  g.moveTo(-10.2, 6.7);
  g.lineTo(-3, 0.5);
  g.moveTo(10.2, 6.7);
  g.lineTo(3, 0.5);
  g.stroke();
  g.beginPath();
  g.moveTo(0, 4.4);
  g.bezierCurveTo(-5, 1.6, -3.2, -2.6, 0, -0.4);
  g.bezierCurveTo(3.2, -2.6, 5, 1.6, 0, 4.4);
  g.closePath();
  g.fillStyle = '#e2456f';
  g.fill();
  fillCircle(g, -1.5, 0.3, 0.8, '#ffc2d4');
  fillRoundRect(g, -9.5, -6.6, 8, 1.1, 0.5, rgba('#ffffff', 0.9));
  g.restore();
}

function paintBall(g: G): void {
  fillCircle(g, 0, -5.2, 4.8, radial(g, -1.6, -6.8, 0.5, 6, [[0, '#ff9ab2'], [0.6, '#ff6f8f'], [1, '#d94a6e']]));
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(0, -5.2, 4.8, 0.6, 2.5);
  g.stroke();
  fillCircle(g, -1.7, -7, 1.3, rgba('#ffffff', 0.85));
}

function paintBobber(g: G): void {
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.ellipse(0, 0.3, 5.3, 1.8, 0, 0, TAU);
  g.stroke();
  fillEllipse(g, 0.6, 0.4, 3.2, 1.1, 'rgba(20,70,110,0.35)');
  // a red cap over a white belly, a little stick on top
  fillRoundRect(g, -0.5, -8.8, 1, 3.4, 0.5, '#3d3a55');
  g.beginPath();
  g.arc(0, -3.5, 3.2, 0, Math.PI);
  g.closePath();
  g.fillStyle = '#f4f1ea';
  g.fill();
  g.beginPath();
  g.arc(0, -3.5, 3.2, Math.PI, TAU);
  g.closePath();
  g.fillStyle = '#e8435e';
  g.fill();
  fillEllipse(g, 1.2, -2.3, 1.6, 0.8, 'rgba(120,120,140,0.35)');
  fillCircle(g, -1.2, -4.8, 0.9, rgba('#ffffff', 0.85));
}

// ---------- drawing ----------

/** Paints one thing with its feet-centre at the origin, in the season's look. */
function paintAt(g: G, art: SoftThing, look: SoftLook): void {
  switch (art) {
    case 'house': return paintHouse(g, look);
    case 'tree': return paintTree(g, look);
    case 'bush': return paintBush(g, look, true);
    case 'bush-bare': return paintBush(g, look, false);
    case 'nest': return paintNest(g, look);
    case 'board': return paintBoard(g, look);
    case 'bed-empty': return paintBed(g, look, 'empty');
    case 'bed-dry': return paintBed(g, look, 'dry');
    case 'bed-growing': return paintBed(g, look, 'growing');
    case 'bed-ripe': return paintBed(g, look, 'ripe');
    case 'pot': return paintPot(g, look);
    case 'toybox': return paintToybox(g, look);
    case 'bobber': return paintBobber(g);
    case 'ball': return paintBall(g);
    case 'fruit-tree': return paintFruitTree(g, look, true);
    case 'fruit-tree-bare': return paintFruitTree(g, look, false);
    case 'stall': return paintStall(g, look);
    case 'decor-spot': return paintDecorSpot(g, look);
    case 'alert': return paintAlert(g);
    case 'note': return paintNote(g, look);
  }
}

/** Paints one thing into its THING_BOX, the box's top-left at the origin (for galleries; the world blits pictures). */
export function paintSoftThing(g: G, art: SoftThing, season?: SeasonKey): void {
  const box = THING_BOX[art];
  g.save();
  g.translate(box.w / 2, box.h - box.foot);
  paintAt(g, art, softLook(season));
  g.restore();
}

const thingKey = (art: SoftThing, season?: SeasonKey): string => `thing:${art}:${ALL_YEAR.has(art) ? 'all' : season ?? 'summer'}`;

/**
 * Blits the thing's cached picture with its feet-centre at (cx, feetY), in the season's look (summer when none).
 * `density` is the canvas's backing px per canvas px: the screen's soft density by default.
 */
export function drawSoftThing(ctx: G, art: SoftThing, cx: number, feetY: number, season?: SeasonKey, density: number = canvasDensity(ctx, softDensity())): void {
  const box = THING_BOX[art];
  drawPicture(ctx, thingKey(art, season), box.w, box.h, cx - box.w / 2, feetY - (box.h - box.foot), (g) => paintSoftThing(g, art, season), density);
}

/**
 * The nest's front, which goes over the eggs in it (from its feet-centre): the part of the nest below an arc across its
 * bowl, a little in front of where the eggs' bottoms rest, and inside its straw, 1.5 in from its edge (where the nest is
 * solid: its soft rim and ground shadow are not painted twice). Wide and shallow, so the four egg spots sink about alike.
 */
const NEST_FRONT = { arcY: -15, arcRx: 34, arcRy: 6, inset: 1.5 };

/** Keeps what follows to the nest's front (paintNest's straw, less NEST_FRONT's inset, below its arc). */
function clipToNestFront(g: G): void {
  const { arcY, arcRx, arcRy, inset } = NEST_FRONT;
  g.beginPath();
  g.ellipse(0, -8, 31 - inset, 13 - inset, 0, 0, TAU);
  g.ellipse(0, -11, 29 - inset, 10.5 - inset, 0, 0, TAU);
  g.clip();
  g.beginPath();
  g.moveTo(-40, arcY);
  g.lineTo(-arcRx, arcY);
  g.ellipse(0, arcY, arcRx, arcRy, 0, Math.PI, 0, true);
  g.lineTo(40, arcY);
  g.lineTo(40, 20);
  g.lineTo(-40, 20);
  g.closePath();
  g.clip();
}

/**
 * Blits the nest's front over the eggs just drawn in it, so that their bottoms sit down in its bowl: the nest's own
 * picture kept to its front (NEST_FRONT), cached per season like the nest's and blitted on the very spot (and device
 * pixels) drawSoftThing puts the nest on, so where no egg is it lands on the nest's own pixels and changes nothing. The
 * nest's picture goes in as one image, so the clip's soft edge is that image's alone (painting the nest's layers into the
 * clip would let its earlier layers show through at the edge). Without pictures, the nest is painted into the clip.
 */
export function drawNestFront(ctx: G, cx: number, feetY: number, season?: SeasonKey, density: number = canvasDensity(ctx, softDensity())): void {
  const box = THING_BOX.nest;
  const top = box.h - box.foot;
  drawPicture(ctx, `thing:nest-front:${season ?? 'summer'}`, box.w, box.h, cx - box.w / 2, feetY - top, (g) => {
    const nest = softThingPicture('nest', season, density);
    g.save();
    g.translate(box.w / 2, top);
    clipToNestFront(g);
    if (nest) g.drawImage(nest, -box.w / 2, -top, box.w, box.h);
    else paintAt(g, 'nest', softLook(season));
    g.restore();
  }, density);
}

/** The thing's cached picture in the season's look, as drawSoftThing blits it (painted now if it is not kept). */
export function softThingPicture(art: SoftThing, season?: SeasonKey, density: number = softDensity()): HTMLCanvasElement | undefined {
  const box = THING_BOX[art];
  return picture(thingKey(art, season), box.w, box.h, (g) => paintSoftThing(g, art, season), density);
}

/** Whether the thing's picture in the season's look is kept at that density, or cannot be made just now (nothing to wait for). */
export function softThingReady(art: SoftThing, season?: SeasonKey, density: number = softDensity()): boolean {
  const key = thingKey(art, season);
  return hasPicture(key, density) || pictureFailed(key, density);
}

/** The bytes the thing's picture holds at a density (its backing width × height × 4). */
export function softThingBytes(art: SoftThing, density: number = softDensity()): number {
  const box = THING_BOX[art];
  return Math.ceil(box.w * density) * Math.ceil(box.h * density) * 4;
}
