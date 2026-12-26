import { PALETTE, YARD_SLOTS } from '../../data';
import type { DecorPlacement } from '../../data';
import type { SeasonKey } from '../../data/seasons';
import { drawBackDecor } from '../decorArt';
import type { SceneColors, Tufts, YardLook } from '../scenery';
import { fillCircle, fillEllipse, fillRoundRect, linear, mix, radial, rgba, rng, shade, softLook } from './softKit';
import { capsule, clipToBody, fillPath, moved, oval, rounded, star, tone, union, type Path, type Pt } from './softPet';
import { box, drawSquarePicture, glint, lit, type Ink } from './softIcons';
import { cloudPaint } from './softGameArt';
import { finishPaint, hasPicture, pictureFailed, pictureInSlices } from './softCache';
import { canvasDensityOf, deviceScaleOf, drawRectPicture, rectPicture, rectPictureKey } from './softPetDraw';

// Art, not frozen, never in a save: the side-on scenes in the soft style (soft art, phase 3). The Coop's Scene, the pet
// page, Hop and Snack Catch (Scene's drawBackdrop), a postcard and the spar arena all stand in one: a pale sky, the sun
// with its warmth, two rolling ridges of hills paler with distance, and the meadow in the walkable world's own grass
// (softKit's softLook for the season), mottled, with blades, tufts and flowers from a fixed seed. Everything still is one
// picture per size, look and device scale (softBackdrop), so a frame is one blit and the few moving bits: the clouds
// (Rock Stack's own, softGameArt's cloudPaint), the season's drifting petals, leaves or flakes, the festival's bunting
// or lanterns, and the arena's event prop.
//
// The scenes are laid out as they were in `p`-px blocks (scenery.ts, festivalArt.ts, sparArt.ts): the block only sets
// the scale here. Light comes from the top left, as on every soft thing; nothing has a dark outline.

type G = CanvasRenderingContext2D;
type Paint = (g: G) => void;

const TAU = Math.PI * 2;
const PLUM = PALETTE[0]!, CREAM = PALETTE[2]!, SAND = PALETTE[3]!;
const PINK = PALETTE[6]!, GOLD = PALETTE[7]!, BUTTER = PALETTE[8]!, LAVENDER = PALETTE[13]!, DUSK = PALETTE[14]!;
const SAND_DEEP = '#c9a979';

// ---------- the look ----------

export type SceneTouch = 'none' | 'blossom' | 'leaves' | 'snow';

/** A side-on scene's soft colours (sceneTones): sky top to horizon, the far ridge, the near ridge, and the meadow. */
export interface SceneTones {
  key: string;
  sky: readonly [string, string, string];
  far: readonly [string, string];
  hill: readonly [string, string, string];
  grass: readonly [string, string, string];
  blade: readonly [string, string];
  flowers: readonly string[];
  /** The season's two petal (or leaf) colours: its drifting bits and what lies on the ground. */
  petals: readonly [string, string];
  touch: SceneTouch;
  /** A dark scene (the Crystal Caves): no warm light. */
  dark: boolean;
}

const SEASON_OF: Readonly<Record<SceneTouch, SeasonKey>> = { none: 'summer', blossom: 'spring', leaves: 'autumn', snow: 'winter' };

/**
 * The yard's sky and hills in each season, in the old looks' hues (scenery.ts SEASON_LOOKS: sprout hills under a mint
 * sky, golden in autumn, lavender under snow), made soft; summer's sky is Rock Stack's (softGameArt's stackField).
 */
const YARD_SKY: Readonly<Record<SceneTouch, Pick<SceneTones, 'sky' | 'far' | 'hill'>>> = {
  none: { sky: ['#a9d8f0', '#d6eef4', '#eef7ef'], far: ['#bcdccc', '#d0e8d6'], hill: ['#c4ec9e', '#ace290', '#97d684'] },
  blossom: { sky: ['#b0dbf2', '#dcedf4', '#fbeff1'], far: ['#c9e2d4', '#dcecdd'], hill: ['#cff1a8', '#b7e797', '#a2dd8b'] },
  leaves: { sky: ['#b2d3e6', '#dde7e4', '#fbeed3'], far: ['#d3d6b8', '#e3e2c6'], hill: ['#f1d98e', '#e3c771', '#d2b462'] },
  snow: { sky: ['#bfd5e7', '#dbe6ef', '#f1f5f9'], far: ['#cfd0ea', '#e0e1f1'], hill: ['#d4cff0', '#bfb8e6', '#aca4db'] },
};

/** Lightness of a #rrggbb colour, 0 to 1. */
function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

const tonesKept = new Map<string, SceneTones>();

/**
 * A scene's soft colours. A yard look (it has a `touch`: scenery.ts SEASON_LOOKS) is the yard in that season, its
 * meadow the walkable world's grass for the season; any other colours (a trip spot's, on a postcard) are softened from
 * its own four.
 */
export function sceneTones(colors: SceneColors | YardLook): SceneTones {
  const look = colors as Partial<YardLook>;
  const key = `${look.touch ?? 'spot'}:${colors.sky}${colors.haze}${colors.hill}${colors.ground}${look.petals?.join('') ?? ''}`;
  const kept = tonesKept.get(key);
  if (kept) return kept;
  let out: SceneTones;
  if (look.touch !== undefined) {
    const world = softLook(SEASON_OF[look.touch]);
    out = {
      key, ...YARD_SKY[look.touch], grass: world.grass, blade: world.blade, flowers: world.flowers,
      petals: look.touch === 'snow' ? ['#ffffff', '#f4f9fc'] : look.petals ?? [PINK, CREAM], touch: look.touch, dark: false,
    };
  } else {
    const { sky, haze, hill, ground } = colors;
    const dark = lightness(sky) < 0.35;
    out = {
      key,
      sky: [shade(sky, -0.03), mix(sky, haze, 0.55), mix(haze, dark ? sky : '#ffffff', 0.25)],
      far: [mix(hill, haze, 0.55), mix(hill, haze, 0.7)],
      hill: [mix(hill, '#ffffff', 0.2), hill, shade(hill, -0.1)],
      grass: [mix(ground, '#ffffff', 0.14), ground, shade(ground, -0.1)],
      blade: [shade(ground, -0.32), mix(ground, '#ffffff', 0.45)],
      flowers: ['#ffffff', '#ff9fc0', '#ffe07a'],
      petals: [PINK, CREAM], touch: 'none', dark,
    };
  }
  tonesKept.set(key, out);
  return out;
}

// ---------- the ridges ----------

/**
 * Canvas px per half block of the hills: half a block, as the old ridge was, but at least groundY / 78, so a scene in
 * 1 px blocks (Hop's, Snack Catch's) keeps hills as tall for its sky as the Coop's (156 / 78 = its 2 px half block).
 */
export function hillHalf(p: number, groundY: number): number {
  return p >= 2 ? p / 2 : Math.max(p / 2, groundY / 78);
}

/** The near ridge's height over the ground line in half blocks, `t` of the way across: the old ridge, smooth. */
export function ridgeHalfBlocks(t: number): number {
  return 5.5 + 3 * Math.sin(t * Math.PI * 2.2 + 0.6) + 1.4 * Math.sin(t * Math.PI * 5.3 + 1.7);
}

/** The far ridge behind it, taller and rolling slower. */
function farHalfBlocks(t: number): number {
  return 8 + 2.4 * Math.sin(t * Math.PI * 1.5 + 2.2) + 1.1 * Math.sin(t * Math.PI * 4.2 + 0.3);
}

/** A ridge `height` (half blocks of `f` px) over the ground line, closed a little below it. */
function ridgePath(w: number, groundY: number, f: number, height: (t: number) => number, dy = 0): Path {
  const n = Math.max(32, Math.ceil(w / f));
  return (g) => {
    g.moveTo(0, groundY + f);
    for (let i = 0; i <= n; i++) g.lineTo((i / n) * w, groundY - height(i / n) * f + dy);
    g.lineTo(w, groundY + f);
    g.closePath();
  };
}

/** The ridge's top line alone, from left to right, `dy` below it. */
function ridgeLine(g: G, w: number, groundY: number, f: number, height: (t: number) => number, dy: number): void {
  const n = Math.max(32, Math.ceil(w / f));
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w, y = groundY - height(i / n) * f + dy;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
}

/** A seed from a scene's size, so each size of scene keeps its own scatter and every frame the same. */
const seedOf = (...n: readonly number[]): number => n.reduce((s, v, i) => (Math.imul(s ^ Math.round(v * 8), 0x9e3779b1) + i) >>> 0, 0x51ced);

// ---------- the sky ----------

/** How far the sky's warm glow reaches from the sun at most, in the sun's radii (half the width, on a small scene). */
const GLOW_SUNS = 15;

/** The sky: pale at the top, hazier down to the horizon, warm round the sun (when there is one), down to `h`. */
function paintSky(g: G, w: number, h: number, groundY: number, t: SceneTones, sun?: { x: number; y: number; r: number }): void {
  g.fillStyle = linear(g, 0, 0, 0, groundY, [[0, t.sky[0]], [0.55, t.sky[1]], [0.88, t.sky[2]], [1, t.sky[2]]]);
  g.fillRect(0, 0, w, h);
  if (sun && !t.dark) {
    // (only over the glow's own box: outside it the glow is clear)
    const R = Math.min(w * 0.55, GLOW_SUNS * sun.r), x0 = Math.max(0, Math.floor(sun.x - R)), x1 = Math.min(w, Math.ceil(sun.x + R));
    g.fillStyle = radial(g, sun.x, sun.y, 0, R, [[0, rgba('#fff6d8', 0.5)], [1, rgba('#fff6d8', 0)]]);
    g.fillRect(x0, 0, x1 - x0, Math.min(groundY, Math.ceil(sun.y + R)));
  }
}

/** The sun about (x, y), `r` across its middle: a warm halo, its own deeper edge to the lower right, lit from the top left. */
function paintSun(g: G, x: number, y: number, r: number): void {
  fillCircle(g, x, y, r * 2.2, radial(g, x, y, r * 0.8, r * 2.2, [[0, rgba('#fff1b8', 0.55)], [1, rgba('#fff1b8', 0)]]));
  fillCircle(g, x + r * 0.07, y + r * 0.1, r, '#efb43e');
  fillCircle(g, x, y, r, radial(g, x - r * 0.35, y - r * 0.38, 0, r * 1.3, [[0, '#fff7cf'], [0.45, '#ffe07a'], [1, GOLD]]));
  fillEllipse(g, x - r * 0.36, y - r * 0.4, r * 0.3, r * 0.17, rgba('#ffffff', 0.75), -0.6);
}

/** Where drawSun's sun sits for the box whose top-left is block (bx, by): its middle, and its radius. */
export function sunAt(bx: number, by: number, p: number): { x: number; y: number; r: number } {
  return { x: (bx + 3) * p, y: (by + 3) * p, r: 2.75 * p };
}

/** drawSun: the sun of the box whose top-left is block (bx, by), with its halo: one picture per block size. */
export function drawSoftSun(ctx: G, bx: number, by: number, p: number): void {
  const { x, y, r } = sunAt(bx, by, p);
  const side = 4.4 * r;
  drawRectPicture(ctx, `scene:sun:${p}`, x - side / 2, y - side / 2, side, side, (g) => paintSun(g, side / 2, side / 2, r), canvasDensityOf(ctx));
}

// ---------- the clouds ----------

/**
 * A cloud whose old block cloud's top-left was block (bx, by) (nine blocks by three): Rock Stack's soft cloud
 * (softGameArt's cloudPaint) over the same spot, one picture per size.
 */
export function drawSoftCloud(ctx: G, bx: number, by: number, p: number): void {
  const side = 8.5 * p;
  const mid = (by + 1.6) * p;
  drawSquarePicture(ctx, 'field:cloud', bx * p + 0.2 * p, mid - 0.55 * side, side, cloudPaint, canvasDensityOf(ctx));
}

// ---------- the hills ----------

/** Blossom on the hills (spring) and snow on them (winter), along each ridge's top. */
function paintHillTouches(g: G, w: number, groundY: number, f: number, t: SceneTones, near: Path, far: Path): void {
  if (t.touch === 'snow') {
    // a deep cap on the far ridge; on the near one a thinner cap, so the hill below it shows its body
    for (const [path, height, a, deep] of [[far, farHalfBlocks, 0.75, 1.6], [near, ridgeHalfBlocks, 1, 0.95]] as const) {
      clipToBody(g, path, () => {
        const n = Math.max(32, Math.ceil(w / f));
        g.beginPath();
        for (let i = 0; i <= n; i++) g.lineTo((i / n) * w, groundY - height(i / n) * f - f);
        for (let i = n; i >= 0; i--) {
          const x = (i / n) * w;
          g.lineTo(x, groundY - height(i / n) * f + f * (deep + 0.45 * deep * Math.sin(x / (3.1 * f)) + 0.25 * deep * Math.sin(x / (1.3 * f) + 1)));
        }
        g.closePath();
        g.fillStyle = linear(g, 0, groundY - 11 * f, 0, groundY - f, [[0, rgba('#ffffff', a)], [1, rgba('#eef4fa', a)]]);
        g.fill();
      });
    }
    return;
  }
  if (t.touch !== 'blossom') return;
  const r = rng(seedOf(w, groundY, f, 7));
  for (let x = f * (1 + r() * 2); x < w; x += f * (3 + r() * 4)) {
    const top = groundY - ridgeHalfBlocks(x / w) * f;
    blossom(g, x, top + f * (0.7 + r() * 1.8), f * 0.32, t.petals[r() < 0.5 ? 0 : 1], BUTTER);
  }
}

/**
 * The hills: the far ridge, paler with distance; then whatever stands on the hilltop (`back`, drawn between them, so the
 * near ridge hides its foot); then the near ridge, lit along its top, with a few soft patches, and the season on both.
 */
function paintHills(g: G, w: number, groundY: number, p: number, t: SceneTones, back?: () => void, touches = true): void {
  const f = hillHalf(p, groundY);
  const far = ridgePath(w, groundY, f, farHalfBlocks), near = ridgePath(w, groundY, f, ridgeHalfBlocks);
  fillPath(g, far, linear(g, 0, groundY - 12 * f, 0, groundY, [[0, t.far[0]], [1, t.far[1]]]));
  back?.();
  fillPath(g, near, linear(g, 0, groundY - 10 * f, 0, groundY, [[0, t.hill[0]], [0.5, t.hill[1]], [1, t.hill[2]]]));
  clipToBody(g, near, () => {
    // a lit lip just under the ridge's top, then soft patches of light and shade
    ridgeLine(g, w, groundY, f, ridgeHalfBlocks, f * 0.45);
    g.strokeStyle = rgba(mix(t.hill[0], '#ffffff', 0.5), t.dark ? 0.3 : 0.7);
    g.lineWidth = f * 0.8;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
    // in snow, the hill's foot in a cool shade, so it stands out from the snow lying in front of it
    if (t.touch === 'snow') {
      g.fillStyle = linear(g, 0, groundY - 4 * f, 0, groundY, [[0, rgba(t.hill[2], 0)], [1, rgba(shade(t.hill[2], -0.12), 0.55)]]);
      g.fillRect(0, groundY - 4 * f, w, 5 * f);
    }
    const r = rng(seedOf(w, groundY, p, 3));
    for (let i = 0, n = Math.max(4, Math.round(w / (5 * p))); i < n; i++) {
      const x = r() * w, top = groundY - ridgeHalfBlocks(x / w) * f;
      const rx = f * (2 + r() * 3);
      fillEllipse(g, x, top + f * (1.5 + r() * 3), rx, rx * 0.4, r() < 0.5 ? rgba('#ffffff', 0.14) : rgba(t.hill[2], 0.35));
    }
  });
  if (touches) paintHillTouches(g, w, groundY, f, t, near, far);
}

// ---------- the meadow ----------

/** A tiny five-petal flower about (x, y), its petals `r` across, an edge in its own deeper shade to the lower right. */
function blossom(g: G, x: number, y: number, r: number, petal: string, heart: string): void {
  const edge = shade(petal, lightness(petal) > 0.9 ? -0.14 : -0.2);
  for (const [dx, dy, c] of [[r * 0.16, r * 0.22, edge], [0, 0, petal]] as const) {
    for (let i = 0; i < 5; i++) {
      const a = i * (TAU / 5) - Math.PI / 2;
      fillCircle(g, x + dx + Math.cos(a) * r * 1.15, y + dy + Math.sin(a) * r * 1.05, r, c);
    }
  }
  fillCircle(g, x, y, r * 0.72, heart);
  fillCircle(g, x - r * 0.25, y - r * 0.28, r * 0.25, rgba('#ffffff', 0.7));
}

/** A grass tuft of five blades from (x, y), `s` tall: the back blades darker, the front ones lit at their tips. */
function tuft(g: G, x: number, y: number, s: number, t: SceneTones): void {
  const blades: readonly (readonly [number, number, number, boolean])[] = [
    [-0.42, 0.62, -0.55, false], [0.4, 0.66, 0.5, false], [-0.18, 0.92, -0.24, true], [0.16, 1, 0.18, true], [0, 0.74, 0.02, true],
  ];
  const back = mix(t.blade[0], t.grass[2], 0.3), front = mix(t.grass[0], t.blade[0], 0.25);
  for (const [dx, hs, lean, lit] of blades) {
    const bx = x + dx * s * 0.45, wide = s * 0.2, tip: Pt = [bx + lean * s * 0.5, y - hs * s];
    g.beginPath();
    g.moveTo(bx - wide / 2, y);
    g.quadraticCurveTo(bx - wide * 0.3 + lean * s * 0.1, y - hs * s * 0.55, tip[0], tip[1]);
    g.quadraticCurveTo(bx + wide * 0.3 + lean * s * 0.2, y - hs * s * 0.5, bx + wide / 2, y);
    g.closePath();
    g.fillStyle = lit ? linear(g, 0, y, 0, tip[1], [[0, front], [1, mix(front, t.blade[1], 0.55)]]) : back;
    g.fill();
  }
}

/** A fallen leaf (autumn) or petal (spring) lying on the ground about (x, y), `s` long. */
function fallen(g: G, x: number, y: number, s: number, colour: string, leaf: boolean, a: number): void {
  const c = tone(colour);
  if (leaf) {
    fillEllipse(g, x + s * 0.06, y + s * 0.08, s * 0.5, s * 0.22, c.rim, a);
    fillEllipse(g, x, y, s * 0.5, s * 0.22, c.base, a);
    fillEllipse(g, x - s * 0.12, y - s * 0.05, s * 0.22, s * 0.08, rgba('#ffffff', 0.35), a);
  } else {
    fillEllipse(g, x, y, s * 0.4, s * 0.22, c.lit, a);
  }
}

/** A meadow to paint: its size and look, and what its three slices share. */
interface Meadow {
  w: number; h: number; groundY: number; p: number; t: SceneTones; tufts: Tufts;
  /** Half a block; the meadow's depth below the ground line; its area in blocks. */
  f: number; depth: number; area: number;
  snow: boolean;
  /** How much nearer (bigger) things are at `y`: 0.8 at the ground line, 1.3 at the bottom. */
  near: (y: number) => number;
}

function meadowOf(w: number, h: number, groundY: number, p: number, t: SceneTones, tufts: Tufts): Meadow {
  const depth = Math.max(1, h - groundY);
  return {
    w, h, groundY, p, t, tufts, f: p / 2, depth, area: (w * depth) / (p * p), snow: t.touch === 'snow',
    near: (y) => 0.8 + 0.5 * ((y - groundY) / depth),
  };
}

/** The meadow's grass: the season's colours in a soft gradient, the horizon's haze at its far edge, soft mottles flattened by the distance. */
function paintMeadowGrass(g: G, m: Meadow): void {
  const { w, h, groundY, p, t, depth, area, snow, near } = m;
  g.fillStyle = linear(g, 0, groundY, 0, h, [[0, t.grass[0]], [0.45, t.grass[1]], [1, t.grass[2]]]);
  g.fillRect(0, groundY, w, h - groundY);
  g.fillStyle = linear(g, 0, groundY, 0, groundY + 3 * p, [[0, rgba(t.sky[2], t.dark ? 0.1 : 0.2)], [1, rgba(t.sky[2], 0)]]);
  g.fillRect(0, groundY, w, Math.min(3 * p, depth));
  const r = rng(seedOf(w, h, groundY, p, 1));
  const light = rgba(shade(t.grass[0], 0.22), snow ? 0.32 : 0.24), dark = rgba(t.blade[0], snow ? 0.08 : 0.14);
  for (let i = 0, n = Math.min(36, Math.round(area * 0.018) + 4); i < n; i++) {
    const y = groundY + (0.1 + r() * 0.9) * depth, x = r() * w;
    const rx = p * (1.4 + r() * 3.2) * near(y), col = r() < 0.5 ? light : dark;
    g.save();
    g.translate(x, y);
    g.scale(1, 0.32);
    fillCircle(g, 0, 0, rx, radial(g, 0, 0, 0, rx, [[0, col], [0.55, col], [1, rgba(col, 0)]]));
    g.restore();
  }
}

/**
 * The meadow's blades, and along its far edge, where it meets the hills, clumps of blades a little darker than the
 * grass; or, in snow, a few blades, a soft bank along the far edge and low drifts here and there. The blades are
 * gathered by colour and width (three widths, thinner far off) and each lot stroked at once.
 */
function paintMeadowBlades(g: G, m: Meadow): void {
  const { w, h, groundY, p, t, f, depth, area, snow, near } = m;
  const r = rng(seedOf(w, h, groundY, p, 2));
  const lots = new Map<string, { col: string; wide: number; blades: number[] }>();
  const blade = (x: number, y: number, hgt: number, lean: number, col: string, wide: number): void => {
    const key = `${col}|${wide}`;
    let lot = lots.get(key);
    if (!lot) lots.set(key, (lot = { col, wide, blades: [] }));
    lot.blades.push(x, y, hgt, lean);
  };
  const band = (s: number): number => 0.8 + Math.round(((s - 0.8) / 0.5) * 2) * 0.25;
  const cols = [rgba(t.blade[1], 0.55), rgba(t.blade[0], 0.45)] as const;
  for (let i = 0, n = Math.min(520, Math.round(area * 0.2 * (snow ? 0.3 : 1))); i < n; i++) {
    const y = groundY + f + r() * (depth - f), x = r() * w, s = near(y);
    blade(x, y, f * (1 + r() * 0.9) * s, (r() - 0.5) * f * s, cols[r() < 0.5 ? 0 : 1], f * 0.3 * band(s));
  }
  if (!snow) {
    const edge = [0.25, 0.35, 0.45].map((k) => mix(t.grass[1], t.blade[0], k));
    for (let x = r() * 4 * f; x < w; x += f * (2.5 + r() * 5)) {
      const n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const lean = (k - (n - 1) / 2) * f * 0.35;
        blade(x + (k - (n - 1) / 2) * f * 0.4, groundY + f * 0.6, f * (0.9 + r() * 1.2), lean, edge[Math.min(2, Math.floor(r() * 3))]!, f * 0.36);
      }
    }
  }
  g.lineCap = 'round';
  for (const { col, wide, blades } of lots.values()) {
    g.strokeStyle = col;
    g.lineWidth = wide;
    g.beginPath();
    for (let i = 0; i < blades.length; i += 4) {
      const x = blades[i]!, y = blades[i + 1]!, hgt = blades[i + 2]!, lean = blades[i + 3]!;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + lean * 0.3, y - hgt * 0.6, x + lean, y - hgt);
    }
    g.stroke();
  }
  if (!snow) return;
  // the bank along the far edge, rising a little against the hills' shaded foot
  const n = Math.max(32, Math.ceil(w / f));
  g.beginPath();
  g.moveTo(0, groundY + 1.6 * f);
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w;
    g.lineTo(x, groundY - f * (0.15 + 0.2 * Math.sin(x / (2.3 * f)) + 0.12 * Math.sin(x / (0.9 * f) + 2)));
  }
  g.lineTo(w, groundY + 1.6 * f);
  g.closePath();
  g.fillStyle = linear(g, 0, groundY - f, 0, groundY + 1.6 * f, [[0, '#ffffff'], [0.55, rgba('#ffffff', 0.8)], [1, rgba('#ffffff', 0)]]);
  g.fill();
  // drifts: low mounds, lit from the top left, their shade side to the lower right, a cool shadow on the snow at their foot
  const cool = mix(t.grass[2], t.blade[0], 0.35);
  for (let i = 0, n2 = Math.round(area * 0.006) + 2; i < n2; i++) {
    const y = groundY + (0.3 + r() * 0.7) * depth, x = r() * w, rx = p * (1.3 + r() * 1.7) * near(y), hgt = rx * 0.34;
    g.save();
    g.translate(x + rx * 0.3, y + hgt * 0.1);
    g.scale(1, 0.26);
    fillCircle(g, 0, 0, rx * 1.1, radial(g, 0, 0, 0, rx * 1.1, [[0, rgba(cool, 0.45)], [1, rgba(cool, 0)]]));
    g.restore();
    const mound: Path = (q) => {
      q.moveTo(x - rx, y);
      q.bezierCurveTo(x - rx * 0.62, y - hgt * 1.25, x + rx * 0.45, y - hgt * 1.3, x + rx, y);
      q.quadraticCurveTo(x, y + hgt * 0.32, x - rx, y);
      q.closePath();
    };
    fillPath(g, mound, linear(g, x - rx * 0.55, y - hgt, x + rx * 0.7, y + hgt * 0.3, [[0, '#ffffff'], [0.5, '#f4f8fb'], [1, cool]]));
    fillEllipse(g, x - rx * 0.28, y - hgt * 0.72, rx * 0.36, hgt * 0.2, rgba('#ffffff', 0.85), -0.12);
  }
}

/** What lies on the meadow: fallen petals or leaves, the tufts at the old spots (those on the horizon poke up into the hills), and flowers between them. */
function paintMeadowDetail(g: G, m: Meadow): void {
  const { w, h, groundY, p, t, tufts, f, depth, area, snow, near } = m;
  const r = rng(seedOf(w, h, groundY, p, 3));
  if (t.touch === 'blossom' || t.touch === 'leaves') {
    for (let i = 0, n = Math.round(area * 0.012) + 3; i < n; i++) {
      const y = groundY + (0.15 + r() * 0.85) * depth, x = r() * w;
      fallen(g, x, y, p * 0.9 * near(y), t.petals[i % 2]!, t.touch === 'leaves', (r() - 0.5) * 1.6);
    }
  }
  const cols = Math.ceil(w / p), gy = Math.round(groundY / p);
  for (const [fx, dy] of tufts) {
    const x = (Math.round(fx * (cols - 3)) + 1.25) * p, y = (gy + dy + 1) * p;
    tuft(g, x, Math.min(y, h), 2.2 * p * near(y), t);
  }
  if (snow || t.dark || !t.flowers.length) return; // no flowers in snow, or in the dark
  const rows = Math.max(1, Math.floor(depth / p) - 2);
  const flowerAt = (x: number, y: number, i: number): void => blossom(g, x, y, f * 0.42 * near(y), t.flowers[i % t.flowers.length]!, '#ffd95a');
  for (let i = 0; i < tufts.length - 1; i++) {
    const [a, da] = tufts[i]!;
    const [b] = tufts[i + 1]!;
    const x = (Math.round(((a + b) / 2) * (cols - 3)) + 0.75) * p;
    flowerAt(x, (gy + 1 + ((Math.abs(da) + i * 2) % rows) + 0.5) * p, i);
  }
  for (let i = 0, n = Math.round(area * 0.006) + 2; i < n; i++) flowerAt(r() * w, groundY + p + r() * (depth - 1.5 * p), i + 1);
}

/**
 * The meadow from the ground line down to `h`: the season's grass in a soft gradient, mottled with light and shade,
 * blades over it and along its top edge (so it meets the hills as grass), tufts at `tufts` (the old tuft spots: an x
 * share of the width and rows below the ground line), flowers between them, and the season's touch: fallen petals,
 * fallen leaves, or snow lying in drifts (no flowers). Sizes grow a little toward the bottom, which is nearer.
 */
function paintGround(g: G, w: number, h: number, groundY: number, p: number, t: SceneTones, tufts: Tufts): void {
  const m = meadowOf(w, h, groundY, p, t, tufts);
  paintMeadowGrass(g, m);
  paintMeadowBlades(g, m);
  paintMeadowDetail(g, m);
}

// ---------- the backdrop picture ----------

/** What a scene has besides its colours: its block, its sun's box (drawSun's top-left block; none: no sun), tufts and hilltop pieces. */
export interface BackdropParts {
  /** Canvas px per old art block: the Scene's 4, the pet page's 3, the arena's 2, Hop's and Snack Catch's 1, a postcard's 12. */
  p: number;
  sun?: readonly [number, number];
  tufts?: Tufts;
  /** Decor placements: those on the hilltop spots stand on the hills (decorArt's drawBackDecor). */
  back?: readonly DecorPlacement[];
}

const backOf = (back: readonly DecorPlacement[] | undefined): DecorPlacement[] => (back ?? []).filter((pl) => YARD_SLOTS[pl.slot] === 'back');

function backdropKey(w: number, h: number, groundY: number, t: SceneTones, parts: BackdropParts): string {
  const sun = parts.sun ? parts.sun.join(',') : '-';
  const tufts = (parts.tufts ?? []).map((x) => x.join(',')).join(';');
  const back = backOf(parts.back).map((pl) => `${pl.slot}.${pl.decorId}`).join(',');
  return `scene:${t.key}:${w}x${h}:${groundY}:${parts.p}:${sun}:${tufts}:${back}`;
}

/**
 * Everything still of a scene `w` × `h` with ground line `groundY`, in the order it is painted, as slices that can be
 * painted one at a time: the sky and sun, the hills (and hilltop pieces), and the meadow's grass, blades and detail.
 */
function backdropSlices(w: number, h: number, groundY: number, look: SceneColors | YardLook, parts: BackdropParts): Paint[] {
  const t = sceneTones(look);
  const { p } = parts;
  const sun = parts.sun ? sunAt(parts.sun[0], parts.sun[1], p) : undefined;
  const back = parts.back && backOf(parts.back).length ? parts.back : undefined;
  const m = meadowOf(w, h, groundY, p, t, parts.tufts ?? []);
  return [
    (g) => {
      paintSky(g, w, Math.min(h, groundY + 1), groundY, t, sun); // (the meadow covers the rest)
      if (sun) paintSun(g, sun.x, sun.y, sun.r);
    },
    (g) => paintHills(g, w, groundY, p, t, back ? () => drawBackDecor(g, back, w, groundY, p, canvasDensityOf(g)) : undefined),
    (g) => paintMeadowGrass(g, m),
    (g) => paintMeadowBlades(g, m),
    (g) => paintMeadowDetail(g, m),
  ];
}

/** Paints everything still of a scene `w` × `h` with ground line `groundY`: sky, sun, hills (and hilltop pieces), meadow. */
export function paintSoftBackdrop(g: G, w: number, h: number, groundY: number, look: SceneColors | YardLook, parts: BackdropParts): void {
  for (const slice of backdropSlices(w, h, groundY, look, parts)) slice(g);
}

/**
 * Everything still of a scene as one cached picture, `w` × `h` at `density` device px per canvas px (whole device px):
 * one per size, look, parts and density. Undefined when no picture can be made. drawSoftBackdrop blits it.
 */
export function softBackdrop(w: number, h: number, groundY: number, look: SceneColors | YardLook, density: number, parts: BackdropParts): HTMLCanvasElement | undefined {
  const t = sceneTones(look);
  return rectPicture(backdropKey(w, h, groundY, t, parts), w, h, density, (g) => paintSoftBackdrop(g, w, h, groundY, look, parts));
}

/** Blits softBackdrop's picture over the canvas, unscaled and on a device pixel (or, without a picture, paints it). */
export function drawSoftBackdrop(ctx: G, w: number, h: number, groundY: number, look: SceneColors | YardLook, parts: BackdropParts): void {
  const t = sceneTones(look);
  drawRectPicture(ctx, backdropKey(w, h, groundY, t, parts), 0, 0, w, h, (g) => paintSoftBackdrop(g, w, h, groundY, look, parts), canvasDensityOf(ctx));
}

/** drawSoftBackdrop's picture for this canvas (at its transform's scale): its cache key at density 1, and its size. */
function backdropPicture(ctx: G, w: number, h: number, groundY: number, look: SceneColors | YardLook, parts: BackdropParts): { key: string; pw: number; ph: number } {
  return rectPictureKey(backdropKey(w, h, groundY, sceneTones(look), parts), w, h, deviceScaleOf(ctx, canvasDensityOf(ctx)));
}

/** softBackdropReady's answer without painting anything: the picture is kept, or none can be made. */
export function softBackdropKept(ctx: G, w: number, h: number, groundY: number, look: SceneColors | YardLook, parts: BackdropParts): boolean {
  const { key } = backdropPicture(ctx, w, h, groundY, look, parts);
  return hasPicture(key, 1) || pictureFailed(key, 1);
}

/** How long softBackdropReady paints slices for at a time, in ms (at least one slice). */
export const BACKDROP_SLICE_MS = 6;

/**
 * Whether drawSoftBackdrop's picture for this canvas (at its transform's scale, as drawSoftBackdrop makes it) is kept,
 * so drawing it is one blit. If not, paints its next slices now, each finished on the spot (softCache's finishPaint),
 * for up to `ms` (at least one slice), and answers false, even when that was the last: a canvas can hold its first
 * frame (PixelCanvas's ready) while the picture is painted over a few frames, and then draw it in a frame of its own, so
 * the picture's paint is never one long task with the rest of that frame. True, too, when no picture can be made: then
 * drawSoftBackdrop paints straight and there is nothing to wait for.
 */
export function softBackdropReady(ctx: G, w: number, h: number, groundY: number, look: SceneColors | YardLook, parts: BackdropParts, ms: number = BACKDROP_SLICE_MS): boolean {
  const { key, pw, ph } = backdropPicture(ctx, w, h, groundY, look, parts);
  if (hasPicture(key, 1) || pictureFailed(key, 1)) return true;
  const slices = backdropSlices(w, h, groundY, look, parts).map((slice): Paint => (g) => {
    g.save();
    g.scale(pw / w, ph / h);
    slice(g);
    g.restore();
    finishPaint(g.canvas);
  });
  const start = performance.now();
  while (!pictureInSlices(key, pw, ph, slices, 1)) if (performance.now() - start >= ms) break;
  return pictureFailed(key, 1);
}

/** The sky alone (drawSky), down to `h`: one picture per size and look. */
export function drawSoftSky(ctx: G, w: number, h: number, groundY: number, look: SceneColors | YardLook): void {
  const t = sceneTones(look);
  drawRectPicture(ctx, `scene:sky:${t.key}:${w}x${h}:${groundY}`, 0, 0, w, h, (g) => paintSky(g, w, h, groundY, t), canvasDensityOf(ctx));
}

/** The hills alone (drawHills), without the season's touches on them: one picture per size and look. */
export function drawSoftHills(ctx: G, w: number, groundY: number, p: number, look: SceneColors | YardLook): void {
  const t = sceneTones(look);
  const top = Math.max(0, groundY - 13 * hillHalf(p, groundY));
  drawRectPicture(ctx, `scene:hills:${t.key}:${w}:${groundY}:${p}`, 0, top, w, groundY + p - top, (g) => {
    g.translate(0, -top);
    paintHills(g, w, groundY, p, t, undefined, false);
  }, canvasDensityOf(ctx));
}

/** The season's touches on the hills alone (drawSeasonHills): blossom in spring, snow in winter, nothing otherwise. */
export function drawSoftHillTouches(ctx: G, w: number, groundY: number, p: number, look: SceneColors | YardLook): void {
  const t = sceneTones(look);
  if (t.touch !== 'blossom' && t.touch !== 'snow') return;
  const f = hillHalf(p, groundY), top = Math.max(0, groundY - 13 * f);
  drawRectPicture(ctx, `scene:hill-touches:${t.key}:${w}:${groundY}:${p}`, 0, top, w, groundY + p - top, (g) => {
    g.translate(0, -top);
    paintHillTouches(g, w, groundY, f, t, ridgePath(w, groundY, f, ridgeHalfBlocks), ridgePath(w, groundY, f, farHalfBlocks));
  }, canvasDensityOf(ctx));
}

/** The meadow alone (drawGround), from just above the ground line to `h`: one picture per size, look and tufts. */
export function drawSoftGround(ctx: G, w: number, h: number, groundY: number, p: number, tufts: Tufts, look: SceneColors | YardLook): void {
  const t = sceneTones(look);
  const top = Math.max(0, groundY - 2.4 * p);
  drawRectPicture(ctx, `scene:ground:${t.key}:${w}x${h}:${groundY}:${p}:${tufts.map((x) => x.join(',')).join(';')}`, 0, top, w, h - top, (g) => {
    g.translate(0, -top);
    paintGround(g, w, h, groundY, p, t, tufts);
  }, canvasDensityOf(ctx));
}

// ---------- the season's drifting bits ----------

/** A drifting petal (spring), leaf (autumn) or flake (winter), in its 100-unit box; `variant` turns it (0 to 2) or, for snow, makes it a star. */
function bitPaint(touch: SceneTouch, colour: string, variant: number): Paint {
  return (g) => {
    if (touch === 'snow') {
      if (variant === 1) {
        const flake = star(50, 50, 6, 46, 20, 0, 6);
        fillPath(g, moved(flake, 4, 6), rgba('#9db6c4', 0.45));
        fillPath(g, flake, radial(g, 40, 40, 0, 60, [[0, '#ffffff'], [1, '#e6eef6']]));
      } else {
        fillPath(g, oval(53, 55, 38, 38), rgba('#9db6c4', 0.4));
        fillPath(g, oval(50, 50, 38, 38), radial(g, 40, 38, 0, 50, [[0, '#ffffff'], [1, '#e9f1f8']]));
      }
      return;
    }
    const a = [-0.6, 0.35, 1.1][variant % 3]!;
    const c = tone(colour);
    const shape = touch === 'leaves' ? union(oval(50, 50, 46, 24, a)) : oval(50, 50, 40, 26, a);
    fillPath(g, moved(shape, 4, 6), c.rim);
    fillPath(g, shape, radial(g, 36, 36, 0, 70, [[0, c.lit], [0.55, c.base], [1, c.shade]]));
    if (touch === 'leaves') {
      g.strokeStyle = rgba(c.rim, 0.6);
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(50 - Math.cos(a) * 34, 50 - Math.sin(a) * 34);
      g.lineTo(50 + Math.cos(a) * 34, 50 + Math.sin(a) * 34);
      g.stroke();
    }
    glint(g, shape, 38, 40, 12, 6, 0.55, a);
  };
}

/** Draws one drifting bit centred on (x, y), `size` across: one picture per kind, colour, variant and size. */
export function drawSkyBit(ctx: G, touch: SceneTouch, colour: string, variant: number, x: number, y: number, size: number): void {
  if (touch === 'none') return;
  drawSquarePicture(ctx, `scene:bit:${touch}:${colour}:${variant}`, x - size / 2, y - size / 2, size, bitPaint(touch, colour, variant), canvasDensityOf(ctx));
}

// ---------- the festival's bunting and lanterns ----------

/** The cord the bunting hangs on: a soft dusk string with a lighter top, along `y(x)` from the left edge to `x1` (its round end just inside the edge). */
export function paintCord(g: G, x1: number, y: (x: number) => number, f: number): void {
  const n = Math.max(16, Math.ceil(x1 / f)), x0 = f * 0.3;
  const trace = (dy: number): void => {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i / n) * (x1 - x0);
      if (i === 0) g.moveTo(x, y(x) + dy);
      else g.lineTo(x, y(x) + dy);
    }
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  trace(0);
  g.strokeStyle = mix(DUSK, PLUM, 0.35);
  g.lineWidth = f * 0.55;
  g.stroke();
  trace(-f * 0.12);
  g.strokeStyle = rgba(mix(DUSK, '#ffffff', 0.35), 0.8);
  g.lineWidth = f * 0.2;
  g.stroke();
  // a knot where it is tied at the middle and at its far end
  for (const x of [x1 / 2, x1]) {
    fillCircle(g, x + f * 0.08, y(x) + f * 0.12, f * 0.55, mix(DUSK, PLUM, 0.5));
    fillCircle(g, x, y(x), f * 0.5, mix(DUSK, '#ffffff', 0.15));
  }
}

/** How far dark cloth's face is lifted toward white (clothInk). */
const DARK_CLOTH_LIFT = 0.42;

/**
 * A colour's ink for cloth and paper, so every cloth sits as lightly on the pastel sky: pale colours deepened at the
 * edge so they read on it, dark ones (trail-parade's dusk) lightened, keeping their own colour for the edge.
 */
function clothInk(c: string): Ink {
  const l = lightness(c);
  if (l > 0.85) return { ...tone(c), shade: mix(c, SAND_DEEP, 0.35), rim: mix(SAND, SAND_DEEP, 0.85) };
  if (l < 0.5) return { ...tone(mix(c, '#ffffff', DARK_CLOTH_LIFT)), shade: mix(c, '#ffffff', 0.15), rim: c };
  return tone(c);
}

/**
 * A cloth pennant hung by its top edge from `a` to `b` on the cord, its point at `tip`: its edge to the lower right in
 * its own deeper shade, lit from the top left, a folded hem along the cord and a soft fold of light down its left.
 */
export function paintPennant(g: G, a: Pt, b: Pt, tip: Pt, colour: string, f: number): void {
  const c = clothInk(colour);
  const shape = rounded([a, b, tip], f * 0.7);
  fillPath(g, moved(shape, f * 0.22, f * 0.32), c.rim);
  fillPath(g, shape, linear(g, a[0], a[1], b[0] * 0.3 + tip[0] * 0.7, tip[1], [[0, c.lit], [0.45, c.base], [1, c.shade]]));
  clipToBody(g, shape, () => {
    // the hem, folded over the cord
    g.beginPath();
    g.moveTo(a[0] - f, a[1] - f);
    g.lineTo(b[0] + f, b[1] - f);
    g.lineTo(b[0] + f, b[1] + f * 0.9);
    g.lineTo(a[0] - f, a[1] + f * 0.9);
    g.closePath();
    g.fillStyle = rgba(c.shade, 0.55);
    g.fill();
    fillPath(g, rounded([[a[0] + f * 0.9, a[1] + f * 1.3], [a[0] + f * 1.7, a[1] + f * 1.3], [tip[0] - f * 0.2, tip[1] - f * 1.4]], f * 0.3), rgba('#ffffff', 0.32));
  });
}

/**
 * A paper lantern hung from (x, y) on the cord, its body swung `sway` px aside: a string, a cap, a round paper body
 * with ribs and its glow inside, a cap below and a tassel, and a soft halo round it. 10 half blocks (`f`) tall.
 */
export function paintLantern(g: G, x: number, y: number, sway: number, f: number, body: string, light: string, caps: string): void {
  const cx = x + sway, cy = y + f * 5.6;
  fillCircle(g, cx, cy, f * 4.4, radial(g, cx, cy, f, f * 4.4, [[0, rgba(light, 0.45)], [1, rgba(light, 0)]]));
  g.strokeStyle = mix(DUSK, PLUM, 0.35);
  g.lineWidth = f * 0.35;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(cx, cy - f * 3.2);
  g.stroke();
  const cap = tone(caps), paper = tone(body);
  const shell = oval(cx, cy, f * 3.1, f * 2.5);
  fillRoundRect(g, cx - f * 1.5, cy - f * 3.3, f * 3, f * 1.3, f * 0.5, cap.rim);
  fillPath(g, moved(shell, f * 0.2, f * 0.3), paper.rim);
  fillPath(g, shell, radial(g, cx - f, cy - f, 0, f * 3.6, [[0, paper.lit], [0.5, paper.base], [1, paper.shade]]));
  clipToBody(g, shell, () => {
    fillPath(g, oval(cx, cy + f * 0.2, f * 1.8, f * 1.7), radial(g, cx, cy + f * 0.2, 0, f * 1.9, [[0, light], [1, rgba(light, 0)]]));
    g.strokeStyle = rgba(paper.rim, 0.45);
    g.lineWidth = f * 0.22;
    for (const k of [-0.55, 0, 0.55]) {
      g.beginPath();
      g.ellipse(cx, cy, Math.abs(k) * f * 3.1 || f * 0.01, f * 2.5, 0, 0, TAU);
      g.stroke();
    }
  });
  fillRoundRect(g, cx - f * 1.5, cy - f * 3.1, f * 3, f * 1.1, f * 0.5, linear(g, cx - f * 1.5, 0, cx + f * 1.5, 0, [[0, cap.lit], [1, cap.base]]));
  fillRoundRect(g, cx - f * 1.3, cy + f * 2.1, f * 2.6, f * 1, f * 0.45, linear(g, cx - f * 1.3, 0, cx + f * 1.3, 0, [[0, cap.lit], [1, cap.base]]));
  fillPath(g, capsule([cx, cy + f * 3], [cx, cy + f * 4.4], f * 0.7, f * 0.45), cap.base);
}

// ---------- the Scene's nest, and a postcard's glow ----------

/**
 * A straw nest seen from the side, `w` wide, its bottom edge at `y` and its top `3p` above, the box of the old
 * nest (with its straw ends a block past each side): a woven bowl's front, lit from the top left, a darker inside rim
 * along its top where the egg sits down in it. One picture per size.
 */
export function drawSoftNest(ctx: G, x: number, y: number, w: number, p: number): void {
  const bw = w + 2 * p, bh = 3.4 * p;
  drawRectPicture(ctx, `scene:nest:${w}:${p}`, x - p, y - bh, bw, bh, (g) => {
    const top = 0.5 * p, lip = 1.1 * p;
    const bowl: Path = (q) => {
      q.moveTo(0.3 * p, top + 0.35 * p);
      q.quadraticCurveTo(bw / 2, top - 0.35 * p, bw - 0.3 * p, top + 0.35 * p);
      q.quadraticCurveTo(bw - 0.4 * p, bh - 0.2 * p, bw / 2, bh - 0.1 * p);
      q.quadraticCurveTo(0.4 * p, bh - 0.2 * p, 0.3 * p, top + 0.35 * p);
      q.closePath();
    };
    fillPath(g, moved(bowl, 0.15 * p, 0.25 * p), '#b8843f');
    fillPath(g, bowl, linear(g, 0, top, bw * 0.4, bh, [[0, '#fbe7a8'], [0.45, '#efcc78'], [1, '#d7a656']]));
    clipToBody(g, bowl, () => {
      // the woven straw: soft strands crossing the bowl, light and dark
      const r = rng(seedOf(w, p, 5));
      g.lineCap = 'round';
      for (let i = 0; i < 18; i++) {
        const sx = r() * bw, sy = top + r() * (bh - top), len = p * (1.5 + r() * 2), a = (r() - 0.5) * 0.7;
        g.strokeStyle = i % 3 ? rgba('#fff3c8', 0.6) : rgba('#b9853f', 0.55);
        g.lineWidth = p * 0.22;
        g.beginPath();
        g.moveTo(sx - Math.cos(a) * len / 2, sy - Math.sin(a) * len / 2);
        g.quadraticCurveTo(sx, sy + p * 0.25, sx + Math.cos(a) * len / 2, sy + Math.sin(a) * len / 2);
        g.stroke();
      }
      fillEllipse(g, bw / 2, top + 0.1 * p, bw * 0.42, lip * 0.45, rgba('#a0702f', 0.45));
    });
    // two straw ends sticking out at the sides, as the old nest's
    for (const [sx, dir] of [[0.6 * p, -1], [bw - 0.6 * p, 1]] as const) fillPath(g, capsule([sx, bh - 1.2 * p], [sx + dir * 0.5 * p, bh - 0.55 * p], p * 0.45), '#e2b865');
  }, canvasDensityOf(ctx));
}

/** A soft glow behind a pet on a dark backdrop (a postcard of the Crystal Caves): lavender at its heart, dusk at its rim, fading out. */
export function drawSoftGlow(ctx: G, cx: number, cy: number, rx: number, ry: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  fillCircle(ctx, 0, 0, rx * 1.15, radial(ctx, 0, 0, 0, rx * 1.15, [[0, rgba(LAVENDER, 0.85)], [0.45, rgba(LAVENDER, 0.6)], [0.75, rgba(DUSK, 0.55)], [1, rgba(DUSK, 0)]]));
  ctx.restore();
}
