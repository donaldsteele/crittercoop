import type { EggFrameKey } from '../sprites';
import { mix, radial, rgba } from './softKit';
import { canvasDensityOf, drawBox, tonesKey } from './softPetDraw';
import {
  antler, blob, body, capPath, clipToBody, ear, eggPath, fillIn, flame, gill, gloss, head, jellyLook, moved, oval, patch, paw, scallop,
  speckles, spikes, tone, union, wing, type Lit, type Marking, type Path, type PetTones, type Pt,
} from './softPet';

// Art, not frozen, never in a save: the soft eggs (soft art, phase 2). The plain egg every species but a hybrid hatches
// from, and each hybrid's own egg, which hints at the creature inside (flames licking from an emberfox's, gills on a
// wyrmlotl's, a thistle on a thistlehog's...). Each is one drawing in a unit box 100 wide and 100 tall, drawn resting
// at y = 95 and centred on x = 50, then set down onto the box's bottom edge (as a pet's feet are), kept inside the box;
// the phase 1 rules hold (soft rounded shapes, no outlines, lit from the top left, an own-colour edge to the lower right,
// a shine). It rests on a small, tight contact shadow, which grounds it on a card; in the world's nest it sits down in
// the bowl, the nest's front drawn over its base (worldScene), the shadow behind the straw. Its colours are the
// species' form 1, `pattern` being `extra`.
//
// Frames: egg0 upright; egg1 rocked a little to the right on its round bottom (the wobble the 600 ms alternation shows);
// crack, egg0 with a crack running round it (the last minute before it hatches).

type G = CanvasRenderingContext2D;

/** One soft egg: its shell (to keep a crack to; the plain one's is the silhouette), where it cracks, and its paint. */
interface SoftEggArt {
  shell: Path;
  /** The height in the unit box its crack runs round at. */
  crack: number;
  /** How far (of its 100) it sits higher in the world's nest, whose front hides the eggs' bottoms: when its mark is there. */
  nestLift?: number;
  /** Paints the egg upright (egg0) into the unit box. */
  paint(g: G, t: PetTones): void;
}

/** Where an egg is lit, as a head is: from the top left. */
const LIT: Lit = { x: 36, y: 26, r: 80 };

/** The part of the box below a curve from `edge` at the sides down to `mid` in the middle: a light base, a chest. */
const below = (edge: number, mid: number): Path => (h) => {
  h.moveTo(0, edge);
  h.quadraticCurveTo(50, 2 * mid - edge, 100, edge);
  h.lineTo(100, 100);
  h.lineTo(0, 100);
  h.closePath();
};

/** The part of the box above an arch from `edge` at the sides up to `mid` in the middle: a light top. */
const above = (edge: number, mid: number): Path => (h) => {
  h.moveTo(0, 0);
  h.lineTo(100, 0);
  h.lineTo(100, edge);
  h.quadraticCurveTo(50, 2 * mid - edge, 0, edge);
  h.closePath();
};

/** A band round an egg from `top` to `bottom` at its sides, sagging `sag` in the middle (a ring seen from a little above). */
const band = (top: number, bottom: number, sag = 4): Path => (h) => {
  h.moveTo(0, top);
  h.quadraticCurveTo(50, top + 2 * sag, 100, top);
  h.lineTo(100, bottom);
  h.quadraticCurveTo(50, bottom + 2 * sag, 0, bottom);
  h.closePath();
};

/** A diamond about (x, y), `r` from its middle to each point, its sides a little full. */
const diamond = (x: number, y: number, r: number): Path => (h) => {
  const k = r * 0.6;
  h.moveTo(x, y - r);
  h.quadraticCurveTo(x + k, y - k, x + r, y);
  h.quadraticCurveTo(x + k, y + k, x, y + r);
  h.quadraticCurveTo(x - k, y + k, x - r, y);
  h.quadraticCurveTo(x - k, y - k, x, y - r);
  h.closePath();
};

/** A marking in `colour`, lit as the shell is. */
const marking = (shape: Path, colour: string, lit: Lit = LIT): Marking => ({ shape, c: tone(colour), lit });

/** The shell: the egg's colour lit from the top left with a soft sheen, its markings on it, and a glint of shine. */
function shellOf(g: G, t: PetTones, shell: Path, sheen: readonly [number, number, number, number], marks: readonly Marking[], glint: Pt, glintLen = 13): void {
  head(g, shell, tone(t.main), LIT, sheen, marks);
  gloss(g, t.shine, shell, glint, glintLen);
}

/** Round dots in `colour` (x, y, r), kept to the shell. */
function dots(g: G, shell: Path, colour: string, at: readonly (readonly [number, number, number])[]): void {
  fillIn(g, shell, union(...at.map(([x, y, r]) => oval(x, y, r, r * 0.92))), colour);
}

// ---------- the plain egg ----------

const PLAIN_SHELL = eggPath(50, 5, 95, 74, 0.18);
const PLAIN: SoftEggArt = {
  shell: PLAIN_SHELL,
  crack: 52,
  paint(g, t) {
    // a light top over the egg's colour, and speckles where the old egg had them: two big, two small
    shellOf(g, t, PLAIN_SHELL, [33, 27, 8, 13], [marking(above(42, 19), t.light, { x: 38, y: 8, r: 46 })], [34, 24]);
    speckles(g, t, PLAIN_SHELL, [[41, 44, 5.4], [74, 57, 5.4], [23, 66, 3.4], [51, 77, 3.4]]);
  },
};

// ---------- the hybrids' own eggs ----------

/** Emberfox (fox and phoenix): flames lick up from behind its top, and a fox's light chest rises round its lower half. */
const EMBER_SHELL = eggPath(50, 19, 95, 76, 0.2);
const EMBERFOX: SoftEggArt = {
  shell: EMBER_SHELL,
  crack: 52,
  paint(g, t) {
    // five flames licking up from behind the top, the outer ones curling out, each bowed a little against its neighbour
    const fire = tone(t.extra);
    for (const [base, tip, w, bend] of [
      [[27, 35], [16, 17], 11, -0.22], [[73, 35], [84, 17], 11, 0.22], [[38, 28], [32, 7], 13, 0.16], [[62, 28], [69, 7], 13, -0.16], [[50, 25], [52, 1], 16, -0.12],
    ] as const) flame(g, fire, base, tip, w, bend, t.accent);
    shellOf(g, t, EMBER_SHELL, [33, 36, 8, 11], [marking(below(57, 75), t.light, { x: 40, y: 64, r: 50 })], [33, 36]);
    speckles(g, t, EMBER_SHELL, [[29, 43, 3.4], [72, 48, 3.4], [21, 74, 3.2], [59, 84, 3.2]]);
  },
};

/** Wyrmlotl (axolotl and dragon): frilled gills fan out at its sides, and a dragon's bands run round its light base. */
const WYRM_SHELL = eggPath(50, 5, 95, 70, 0.2);
const WYRMLOTL: SoftEggArt = {
  shell: WYRM_SHELL,
  crack: 46,
  paint(g, t) {
    const frill = tone(t.accent);
    for (const s of [-1, 1] as const) {
      gill(g, frill, [50 + s * 23, 30], [50 + s * 40, 15], 6);
      gill(g, frill, [50 + s * 26, 41], [50 + s * 42, 38], 6);
      gill(g, frill, [50 + s * 26, 52], [50 + s * 40, 61], 6);
    }
    const base: Lit = { x: 38, y: 60, r: 52 };
    shellOf(g, t, WYRM_SHELL, [34, 24, 8, 13], [
      marking(below(57, 60), t.light, base), marking(band(64, 70), t.accent, base), marking(band(77, 83), t.accent, base),
    ], [34, 22]);
    speckles(g, t, WYRM_SHELL, [[50, 20, 3.4], [37, 45, 3.4]]);
  },
};

/** Thistlehog (mossling and hedgehog): a round egg with a thistle on top, a netted green crown and little spines at its shoulders. */
const THISTLE_SHELL = eggPath(50, 23, 95, 82, 0.08);
const THISTLEHOG: SoftEggArt = {
  shell: THISTLE_SHELL,
  crack: 56,
  paint(g, t) {
    const fur = tone(t.main);
    // spines at the shoulders, standing out of the shell's sides (behind it)
    spikes(g, fur, [12, 58], [13, 42], [26, 31], 2, 10);
    spikes(g, fur, [74, 31], [87, 42], [88, 58], 2, 10);
    // the thistle's purple brush, its foot behind the shell's top
    spikes(g, tone(t.extra), [35, 15], [50, 6], [65, 15], 6, 9);
    body(g, blob([[33, 10], [67, 10], [62, 28], [38, 28]]), tone(t.extra), { x: 40, y: 9, r: 26 });
    const net: Path = union(...[-16, 4, 24, 44, 64].flatMap((x): Path[] => [
      (h) => { h.moveTo(x, 28); h.lineTo(x + 3, 28); h.lineTo(x + 35, 62); h.lineTo(x + 32, 62); h.closePath(); },
      (h) => { h.moveTo(x + 36, 28); h.lineTo(x + 39, 28); h.lineTo(x + 7, 62); h.lineTo(x + 4, 62); h.closePath(); },
    ]));
    shellOf(g, t, THISTLE_SHELL, [32, 42, 8, 10], [marking(below(60, 63), t.light, { x: 38, y: 66, r: 48 })], [31, 41], 11);
    // the green crown is netted, like a thistle's head
    clipToBody(g, THISTLE_SHELL, () => fillIn(g, above(60, 60), net, mix(t.accent, t.main, 0.25)));
    speckles(g, t, THISTLE_SHELL, [[25, 69, 3.3], [67, 69, 3.3], [23, 80, 3.1], [56, 80, 3.1], [43, 88, 3.1]]);
    // the crown's pointed bracts, standing round the foot of the brush
    spikes(g, tone(t.accent), [31, 32], [50, 17], [69, 32], 6, 6);
  },
};

/** Hootalope (owl and jackalope): long ears at its top corners, little antlers between them, owl feathers on its light base. */
const HOOT_SHELL = eggPath(50, 18, 95, 80, 0.12);
const HOOTALOPE: SoftEggArt = {
  shell: HOOT_SHELL,
  crack: 54,
  paint(g, t) {
    const ears = tone(t.light);
    ear(g, ears, t.main, [30, 31], [15, 5], 15);
    ear(g, ears, t.main, [70, 31], [85, 5], 15);
    const horn = tone(t.extra);
    antler(g, horn, [46, 22], [37, 5], 4.6, 0.12, [[0.55, -0.85, 0.42]]);
    antler(g, horn, [54, 22], [63, 5], 4.6, -0.12, [[0.55, 0.85, 0.42]]);
    shellOf(g, t, HOOT_SHELL, [32, 36, 8, 11], [marking(below(58, 61), t.light, { x: 40, y: 64, r: 50 })], [32, 34]);
    speckles(g, t, HOOT_SHELL, [[22, 40, 3.3], [78, 40, 3.3], [41, 47, 3.3], [68, 53, 3.3]]);
    // two rows of soft feather scallops, as an owl's chest
    fillIn(g, HOOT_SHELL, union(...[18, 34, 50, 66, 82].map((x) => scallop(x, 66, 10)), ...[26, 42, 58, 74].map((x) => scallop(x, 78, 10))), mix(t.main, t.light, 0.1));
  },
};

/** Puddleguin (slime and penguin): a drop with a soft point, a penguin's light belly, little feet, in a glossy puddle. */
const PUDDLE_SHELL = blob([[50, 1], [60, 10], [74, 34], [82, 62], [77, 86], [62, 95], [38, 95], [23, 86], [18, 62], [26, 34], [40, 10]]);
const PUDDLEGUIN: SoftEggArt = {
  shell: PUDDLE_SHELL,
  nestLift: 6, // its feet and puddle are its lowest tenth: in the nest they stand just above the straw
  crack: 50,
  paint(g, t) {
    const puddle = oval(50, 89.5, 45, 6);
    patch(g, puddle, tone(t.extra), { x: 30, y: 87, r: 50 });
    fillIn(g, puddle, union(oval(18, 88.5, 7, 1.5), oval(84, 90.5, 5, 1.2)), mix(t.extra, t.shine, 0.55));
    head(g, PUDDLE_SHELL, tone(t.main), LIT, [36, 30, 7, 12], [marking(oval(50, 59, 20, 22), t.light, { x: 42, y: 46, r: 34 })]);
    gloss(g, t.shine, PUDDLE_SHELL, [33, 26], 18);
    speckles(g, t, PUDDLE_SHELL, [[68, 26, 3.2], [26, 66, 3.2], [40, 87, 2.9]]);
    const feet = tone(t.accent);
    paw(g, feet, 38, 91, 8.5, 3.4);
    paw(g, feet, 62, 91, 8.5, 3.4);
  },
};

/** Rustgriff (red panda and griffin): pointed ears, little feathered wings at its sides, and a red panda's dark rings. */
const RUST_SHELL = eggPath(50, 10, 95, 68, 0.16);
const RUSTGRIFF: SoftEggArt = {
  shell: RUST_SHELL,
  crack: 50,
  paint(g, t) {
    const ears = tone(t.light);
    ear(g, ears, t.main, [37, 20], [31, 3], 13);
    ear(g, ears, t.main, [63, 20], [69, 3], 13);
    const feathers = tone(t.extra);
    wing(g, feathers, [28, 56], 20, 11, -1, 'spread');
    wing(g, feathers, [72, 56], 20, 11, 1, 'spread');
    const rings: Lit = { x: 36, y: 62, r: 50 };
    shellOf(g, t, RUST_SHELL, [34, 28, 8, 12], [marking(band(62, 68), t.accent, rings), marking(band(75, 81), t.accent, rings)], [34, 26]);
    speckles(g, t, RUST_SHELL, [[47, 20, 3.3], [34, 41, 3.3], [68, 47, 3.3]]);
  },
};

/** Sunjelly (slime and phoenix): a glassy jelly egg with a ring of little flames round its top and a sun on its front. */
const SUN_SHELL = eggPath(50, 19, 95, 78, 0.3);
const SUNJELLY: SoftEggArt = {
  shell: SUN_SHELL,
  crack: 58,
  paint(g, t) {
    const fire = tone(t.extra);
    // a corona of five short flames, fanned round the top
    for (const a of [-1.05, -0.52, 0, 0.52, 1.05]) {
      const at: Pt = [50 + Math.sin(a) * 22, 40 - Math.cos(a) * 18];
      const len = a === 0 ? 17 : Math.abs(a) < 1 ? 15 : 12;
      flame(g, fire, at, [at[0] + Math.sin(a) * len, at[1] - Math.cos(a) * len], a === 0 ? 12 : 10.5, a * 0.1, t.accent);
    }
    const look = jellyLook(t.main, t.shine, SUN_SHELL, LIT, [62, 92]);
    head(g, SUN_SHELL, look.glass, LIT, null, [...look.marks, marking(below(86, 89), t.light, { x: 40, y: 88, r: 40 })]);
    gloss(g, t.shine, SUN_SHELL, [31, 38], 16);
    // the sun: a bright diamond, its upper left facet lit
    patch(g, diamond(47, 61, 14), tone(t.extra), { x: 42, y: 54, r: 22 });
    fillIn(g, diamond(47, 61, 14), diamond(43.5, 57.5, 6), mix(t.extra, t.shine, 0.45));
    dots(g, SUN_SHELL, t.accent, [[59, 41, 3.2], [21, 47, 3.2], [81, 54, 3.2], [27, 74, 3.2], [72, 79, 3.2]]);
  },
};

/** Bogalotl (mossling and axolotl): a mossy cap with a little toadstool on it, short gills at its sides. */
const BOG_SHELL = eggPath(50, 14, 95, 72, 0.18);
const BOG_MOSS: Path = union((h) => { h.moveTo(0, 0); h.lineTo(100, 0); h.lineTo(100, 25); h.lineTo(0, 25); h.closePath(); },
  ...[12, 25, 38, 51, 64, 77, 90].map((x, i) => oval(x, 25 + (i % 2) * 2.5, 7.5, 6)));
const BOGALOTL: SoftEggArt = {
  shell: BOG_SHELL,
  crack: 52,
  paint(g, t) {
    const frill = tone(t.accent);
    for (const s of [-1, 1] as const) {
      gill(g, frill, [50 + s * 25, 44], [50 + s * 42, 39], 6.5);
      gill(g, frill, [50 + s * 25, 58], [50 + s * 41, 64], 6.5);
    }
    shellOf(g, t, BOG_SHELL, [32, 36, 8, 11], [marking(BOG_MOSS, t.accent, { x: 36, y: 12, r: 40 })], [32, 38], 11);
    speckles(g, t, BOG_SHELL, [[45, 42, 3.3], [32, 55, 3.3], [68, 59, 3.3]]);
    dots(g, BOG_SHELL, t.accent, [[66, 76, 5]]);
    // the toadstool: a short pale stalk and a tilted cap with shine spots
    body(g, blob([[51, 23], [57, 23], [57, 11], [52, 11]]), tone(t.light), { x: 52, y: 12, r: 14 });
    g.save();
    g.translate(57, 8);
    g.rotate(0.2);
    g.translate(-57, -8);
    const cap = capPath(57, 1, 13, 34, 2);
    body(g, cap, tone(t.extra), { x: 48, y: 2, r: 30 });
    fillIn(g, cap, union(oval(49, 6, 2.6, 2.3), oval(60, 4, 2.8, 2.4), oval(68, 9, 2, 1.8)), t.shine);
    g.restore();
  },
};

/** Every soft egg by kind: the plain one, and each hybrid's own by its species key. */
export const SOFT_EGGS: Readonly<Record<string, SoftEggArt>> = {
  plain: PLAIN, emberfox: EMBERFOX, wyrmlotl: WYRMLOTL, thistlehog: THISTLEHOG, hootalope: HOOTALOPE,
  puddleguin: PUDDLEGUIN, rustgriff: RUSTGRIFF, sunjelly: SUNJELLY, bogalotl: BOGALOTL,
};

/** The egg of a kind: a hybrid's own by its key, else (an unknown kind too) the plain egg. */
const eggOf = (kind: string): SoftEggArt => (Object.hasOwn(SOFT_EGGS, kind) ? SOFT_EGGS[kind]! : PLAIN);
const kindOf = (kind: string): string => (Object.hasOwn(SOFT_EGGS, kind) ? kind : 'plain');
const frameOf = (frame: EggFrameKey): EggFrameKey => (frame === 'egg1' || frame === 'crack' ? frame : 'egg0');

/** Each egg is drawn resting at y = 95, then set down this far, so that it (its own-colour edge) rests on its box's bottom edge. */
const SET_DOWN = 2.5;

/** egg1 rocks the egg this far (radians) to the right about the middle of its round bottom. */
const ROCK = 0.1;
const ROCK_ABOUT: Pt = [50, 72];

/** A crack round the egg at `y`: a zigzag right across, a branch climbing from it; a dark groove with a lit lip below. */
function paintCrack(g: G, art: SoftEggArt, t: PetTones): void {
  const y = art.crack;
  const zig: Pt[] = [[0, y + 1], [11, y - 4], [21, y + 3], [32, y - 4], [43, y + 3], [55, y - 5], [66, y + 3], [77, y - 4], [88, y + 2], [100, y - 3]];
  const branch: Pt[] = [[55, y - 5], [51, y - 12], [57, y - 18], [53, y - 25]];
  const line = (pts: readonly Pt[]): void => {
    g.moveTo(...pts[0]!);
    for (const q of pts.slice(1)) g.lineTo(...q);
  };
  clipToBody(g, art.shell, () => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // the groove is as heavy as the pixel egg's one-pixel crack (2.8 of 100), so it holds a device pixel on a small egg
    for (const [dx, dy, colour, w] of [[0.8, 1.6, mix(t.main, t.shine, 0.55), 1.8], [0, 0, mix(t.dark, t.main, 0.25), 2.8]] as const) {
      g.save();
      g.translate(dx, dy);
      g.beginPath();
      line(zig);
      line(branch);
      g.strokeStyle = colour;
      g.lineWidth = w;
      g.stroke();
      g.restore();
    }
  });
}

/**
 * The soft shadow where an egg rests: tight and close under its base, darkest a little to the lower right, so an egg on
 * a card rests there (in the world's nest it is behind the nest's front). It stays put as the egg rocks.
 */
function contactShadow(g: G, t: PetTones): void {
  const rx = 27, ry = 2.6;
  g.save();
  g.translate(52, 97.2);
  g.scale(1, ry / rx);
  g.beginPath();
  g.ellipse(0, 0, rx, rx, 0, 0, Math.PI * 2);
  g.fillStyle = radial(g, 2, 0, 0, rx, [[0, rgba(t.dark, 0.34)], [0.55, rgba(t.dark, 0.2)], [1, rgba(t.dark, 0)]]);
  g.fill();
  g.restore();
}

/** Paints an egg's frame into the unit box: its contact shadow, then the egg, set down onto the box's bottom. */
function paintEgg(g: G, art: SoftEggArt, frame: EggFrameKey, t: PetTones): void {
  contactShadow(g, t);
  g.save();
  g.translate(0, SET_DOWN);
  if (frame === 'egg1') {
    g.translate(...ROCK_ABOUT);
    g.rotate(ROCK);
    g.translate(-ROCK_ABOUT[0], -ROCK_ABOUT[1]);
  }
  art.paint(g, t);
  if (frame === 'crack') paintCrack(g, art, t);
  g.restore();
}

/**
 * Draws a soft egg in the square `size` at (x, y), in the context's units: the plain egg, or a hybrid's own (`kind` its
 * species key; an unknown kind is the plain egg), in `tones` (the species' form 1, `pattern` being `extra`). As a soft
 * pet is drawn: one picture made at the size it lands on the screen (from the context's transform; `density` only when
 * the context cannot report one), blitted unscaled on a device pixel; painted straight on when no picture can be made.
 */
export function drawSoftEgg(
  ctx: G, kind: 'plain' | string, frame: EggFrameKey, tones: PetTones, x: number, y: number, size: number, density: number = canvasDensityOf(ctx),
): void {
  const k = kindOf(kind), f = frameOf(frame), art = eggOf(k);
  drawBox(ctx, `egg:${k}:${f}:${tonesKey(tones)}`, x, y, size, false, density, 0, (g) => paintEgg(g, art, f, tones));
}

/** The plain egg's shape (egg0) filled with one colour, in the square `size` at (x, y): an undiscovered egg. */
export function softEggSilhouette(ctx: G, x: number, y: number, size: number, colour: string, density: number = canvasDensityOf(ctx)): void {
  drawBox(ctx, `eggsil:${colour}`, x, y, size, false, density, 0, (g) => {
    g.beginPath();
    moved(PLAIN.shell, 0, SET_DOWN)(g);
    g.fillStyle = colour;
    g.fill();
  });
}

/** How far (of its 100) the egg of a kind sits higher in the world's nest than the others (SoftEggArt.nestLift); 0 for most. */
export function softEggNestLift(kind: string): number {
  return eggOf(kind).nestLift ?? 0;
}

/** Paints one egg frame into the unit box (the dev gallery's sheets). */
export function paintSoftEgg(g: G, kind: string, frame: EggFrameKey, tones: PetTones): void {
  paintEgg(g, eggOf(kind), frameOf(frame), tones);
}
