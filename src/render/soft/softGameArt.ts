import { DANCE_RULES, PALETTE } from '../../data';
import type { GameSprite } from '../gameArt';
import { fillRoundRect, linear, mix, radial, rgba, rng, shade, softLook } from './softKit';
import {
  blob, capPath, capsule, clipToBody, eyes, fillPath, leafPath, moved, oval, rounded, star, tone, union, type Lit, type Path, type PetTones, type Pt,
} from './softPet';
import {
  BOLD, HEART, box, drawSoftIcon, drawSquarePicture, glint, glow, gold, grass, inlay, leaves, lit, paintSoftIcon, pale, part, wood, type Ink, type Weight,
} from './softIcons';
import { canvasDensityOf, drawRectPicture } from './softPetDraw';

// Art, not frozen, never in a save: the mini-games' art in the soft style (soft art, phase 3), redrawn by hand from the
// old cells (art/old/games.txt), each saying what its old cell said: the six Match snacks, Snack Catch's pebble and star,
// Hop's log, rock and hearts, the card back, Dance Off's note, the visitor, Burrow Bop's mole, bee and hole, Berry
// Patch's bush and its ripe and unripe berry, Pond's bobber, Forage's tuft and what peeks from it, and Stir's pot and
// arrow; then the empty heart, which the old game drew as a faded full one. They are drawn as the small icons are
// (softIcons.ts): every part has a thin ring in a darker shade of its own colour and a deeper edge to its lower right,
// lit from the top left with one highlight, so each reads on the sky, the grass, a cream button, the pond or the stove.
// The heart and the note are the overlays' own.
//
// A sprite paints into a box 100 units square, its top-left at the origin, and stays inside it. On a canvas it is one
// picture made at the size it lands (drawSquarePicture), blitted unscaled on a device pixel.
//
// Then the backdrops of the games that paint their own (Dance Off's stage, Visitors' and Copy Me's room, Rock Stack's
// sky), each one picture per field and size, with their small motion over it, and the shapes those games keep (Rock
// Stack's rocks and ground, Visitors' thought bubble and patience bar, Copy Me's light, Dance Off's flash). Hop and Snack
// Catch stand in the side-on scene (Scene's drawBackdrop), which is redrawn with the other scenes.

type G = CanvasRenderingContext2D;
type Paint = (g: G) => void;

const CREAM = PALETTE[2]!, SAND = PALETTE[3]!, ORANGE = PALETTE[4]!, ROSE = PALETTE[5]!, PINK = PALETTE[6]!, GOLD = PALETTE[7]!;
const BUTTER = PALETTE[8]!, TEAL = PALETTE[9]!, LEAF = PALETTE[11]!, SPROUT = PALETTE[12]!, LAVENDER = PALETTE[13]!, DUSK = PALETTE[14]!;
const PLUM = PALETTE[0]!;
const WORLD = softLook('summer');
/** The red of the world's berries and fruit (softThings' bush and fruit tree). */
const BERRY_RED = '#e8506a';
/** Stone, a soft grey-lavender (Rock Stack's rocks are its three shades). */
const STONE = '#9d97ad';
/** The deep sand pale parts are ringed in (softIcons' pale()), for the paper and the bubble. */
const SAND_DEEP = '#c9a979';

/** A 16 px sprite, seen at 40 to 110 CSS px on a phone: a ring and an edge between the trip icons' and the overlays'. */
const SPRITE: Weight = { ring: 1.7, edge: [1.5, 2.2] };

/** A part of a sprite: its ring, its edge to the lower right, then itself lit from `l`. */
const piece = (g: G, shape: Path, c: Ink, l: Lit): void => part(g, shape, c, l, SPRITE);

/** Tones for a face drawn with the pets' own eyes: deep plum eyes with a white shine, rose blush. */
const FACE: PetTones = { dark: PLUM, main: ORANGE, light: CREAM, accent: PINK, eye: PLUM, shine: '#ffffff', pattern: PLUM, extra: PLUM };

/** A smile hanging from (x, y), `w` wide: a filled crescent `t` thick (no stroke, so it scales as the art does). */
function smile(x: number, y: number, w: number, t: number): Path {
  return (g) => {
    g.moveTo(x - w / 2, y);
    g.quadraticCurveTo(x, y + w * 0.55 + t, x + w / 2, y);
    g.quadraticCurveTo(x, y + w * 0.55 - t, x - w / 2, y);
    g.closePath();
  };
}

/** `shape` mirrored about x = 50: a symmetric pair's other half, wound the other way. */
const mirrored = (shape: Path): Path => (g) => {
  g.save();
  g.translate(100, 0);
  g.scale(-1, 1);
  shape(g);
  g.restore();
};

/** `shape` scaled by `s` about (x, y). */
const scaled = (shape: Path, x: number, y: number, s: number): Path => (g) => {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.translate(-x, -y);
  shape(g);
  g.restore();
};

/** An elliptical ring about (x, y), `t` thick: the outer ellipse one way round and the inner the other, so it fills as a band. */
function ringPath(x: number, y: number, rx: number, ry: number, t: number): Path {
  return (g) => {
    g.moveTo(x + rx, y);
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.moveTo(x + rx - t, y);
    g.ellipse(x, y, rx - t, ry - t, 0, Math.PI * 2, 0, true);
  };
}

// ---------- the six Match snacks (Snack Catch's snacks too) ----------

/** A strawberry: wide shoulders under its leafy crown, narrowing to a soft point. */
const STRAWBERRY = blob([[50, 25], [84, 23], [97, 43], [78, 70], [50, 97], [22, 70], [3, 43], [16, 23]]);
const SEEDS: readonly Pt[] = [[28, 40], [50, 38], [72, 40], [39, 52], [61, 52], [20, 52], [80, 52], [30, 64], [50, 65], [70, 64], [42, 78], [58, 78]];
/** The crown: four leaves lying out from the top and the stalk between them. */
const CALYX: readonly Path[] = [
  leafPath([50, 25], [17, 31], 13, -0.12), leafPath([50, 25], [83, 31], 13, 0.12),
  leafPath([50, 24], [31, 9], 12, 0.1), leafPath([50, 24], [69, 9], 12, -0.1),
];
const STALK = capsule([50, 25], [54, 7], 6, 4.5);

function berry(g: G): void {
  piece(g, STRAWBERRY, tone(BERRY_RED), lit(30, 34, 70));
  for (const [x, y] of SEEDS) inlay(g, STRAWBERRY, oval(x, y, 2.3, 3.4, 0.15), tone(BUTTER), lit(x - 1, y - 1, 4));
  glint(g, STRAWBERRY, 27, 42, 8, 4.5, 0.6, -0.8);
  for (const l of CALYX) piece(g, l, leaves(), lit(40, 12, 40));
  piece(g, STALK, leaves(), lit(50, 6, 14));
}

const FISH_BODY = blob([[4, 52], [14, 33], [40, 24], [64, 30], [80, 46], [80, 58], [64, 72], [40, 79], [14, 71]]);
const FISH_TAIL = rounded([[70, 52], [91, 27], [96, 33], [87, 52], [96, 71], [91, 77]], 4);
const FISH_FIN = rounded([[32, 31], [44, 13], [58, 15], [60, 30]], 5);
const FISH_SIDE_FIN = rounded([[40, 58], [56, 52], [52, 68]], 3);

function fish(g: G): void {
  const orange = tone(ORANGE), teal = tone(TEAL);
  piece(g, FISH_TAIL, orange, lit(80, 36, 30));
  piece(g, FISH_FIN, { ...teal, base: shade(TEAL, -0.08) }, lit(40, 16, 26));
  piece(g, FISH_BODY, teal, lit(26, 34, 66));
  // a cream belly, lying on the body
  inlay(g, FISH_BODY, oval(42, 72, 34, 13), tone(CREAM), lit(30, 64, 40));
  piece(g, FISH_SIDE_FIN, { ...teal, base: shade(TEAL, -0.12) }, lit(44, 54, 14));
  fillPath(g, oval(19, 46, 5, 5.6), PLUM);
  fillPath(g, oval(17.6, 44.2, 1.9, 1.9), '#ffffff');
  glint(g, FISH_BODY, 34, 35, 10, 3.6, 0.6, -0.15);
}

/** A tall jar, narrower than the other snacks are wide, so it reads by its shape as well as its gold. */
const JAR = rounded([[24, 38], [76, 38], [82, 64], [77, 95], [23, 95], [18, 64]], 12);
const LID = box(28, 6, 44, 20, 6);
const LID_BAND = box(23, 24, 54, 11, 4);
const LABEL = box(33, 54, 34, 28, 6);
/** A honeycomb cell on the label. */
const COMB = rounded(Array.from({ length: 6 }, (_, i): Pt => [50 + Math.cos((i * Math.PI) / 3) * 7.5, 68 + Math.sin((i * Math.PI) / 3) * 7.5]), 2);
/** Honey brimming over under the lid and running down the jar's shoulder in two drips. */
const DRIP = union(box(0, 35, 100, 6, 0), oval(34, 44, 5.5, 6.5), capsule([34, 38], [34, 44], 5.5), oval(60, 41.5, 4.2, 4.6));

function honey(g: G): void {
  const amber: Ink = { base: GOLD, lit: mix(GOLD, '#ffffff', 0.45), shade: mix(GOLD, ORANGE, 0.55), rim: '#c98a1e' };
  piece(g, JAR, amber, lit(28, 46, 70));
  inlay(g, JAR, LABEL, tone(CREAM), lit(36, 58, 30));
  clipToBody(g, LABEL, () => fillPath(g, COMB, shade(GOLD, -0.1)));
  const lid = tone(ORANGE);
  piece(g, LID, lid, lit(32, 16, 40));
  piece(g, LID_BAND, { ...lid, base: shade(ORANGE, -0.06) }, lit(28, 30, 50));
  inlay(g, JAR, DRIP, { base: mix(GOLD, BUTTER, 0.35), lit: mix(BUTTER, '#ffffff', 0.4), shade: GOLD, rim: GOLD }, lit(30, 38, 26));
  glint(g, DRIP, 32, 43, 1.8, 3, 0.7, 0);
  glint(g, JAR, 26, 66, 3, 12, 0.6, 0);
  glint(g, LID, 38, 11, 7, 2.4, 0.6, 0);
}

/** A beetle seen from above: six legs, two feelers, a dark head and a round green shell. */
const BEETLE_SHELL = oval(50, 60, 27, 32);
const BEETLE_HEAD = oval(50, 25, 15, 12);
const BEETLE_LEGS: readonly Path[] = ([[[26, 44], [7, 34]], [[22, 59], [5, 62]], [[27, 76], [10, 90]]] as const).flatMap(([a, b]) => {
  const leg = capsule(a, b, 6, 5);
  return [leg, mirrored(leg)];
});
const FEELERS: readonly Path[] = [union(capsule([44, 17], [33, 6], 3.6), oval(33, 6, 3.6, 3.6)), mirrored(union(capsule([44, 17], [33, 6], 3.6), oval(33, 6, 3.6, 3.6)))];

function beetle(g: G): void {
  const legs = tone(DUSK);
  for (const l of [...BEETLE_LEGS, ...FEELERS]) piece(g, l, legs, lit(30, 30, 80));
  piece(g, BEETLE_HEAD, tone(DUSK), lit(44, 18, 18));
  const shell: Ink = { ...tone(LEAF), lit: mix(LEAF, '#ffffff', 0.4) };
  piece(g, BEETLE_SHELL, shell, lit(34, 40, 52));
  // the split between the wing cases, and a spot on each
  clipToBody(g, BEETLE_SHELL, () => {
    fillPath(g, capsule([50, 24], [50, 94], 3.4), shade(LEAF, -0.36));
    for (const [x, y] of [[36, 60], [64, 60], [40, 78], [60, 78]] as const) fillPath(g, oval(x, y, 4.2, 4.6), rgba(shade(LEAF, -0.4), 0.55));
  });
  glint(g, BEETLE_SHELL, 36, 42, 8, 5, 0.7);
}

/** A slice of layer cake, its point to the left: the frosted top rising to the back, the cut face showing its layers. */
const CAKE_FACE = rounded([[4, 80], [92, 46], [92, 88], [4, 91]], 4);
/** Where a line `f` of the way down the cut face runs, from its point to its back. */
const cakeBand = (f0: number, f1: number): Path => {
  const at = (x: number, f: number): Pt => [x, (80 + (46 - 80) * (x - 4) / 88) * (1 - f) + (91 + (88 - 91) * (x - 4) / 88) * f];
  return rounded([at(0, f0), at(100, f0), at(100, f1), at(0, f1)], 0);
};
const CAKE_TOP = rounded([[4, 80], [60, 30], [93, 44]], 6);
/** Icing running over the top edge of the cut face. */
const FROSTING_DRIPS: readonly Path[] = [[22, 75, 4.5], [40, 68, 5.5], [58, 61, 5.5], [77, 54, 6]].map(([x, y, r]) => oval(x!, y!, r!, r! * 1.2));
const CHERRY = oval(66, 26, 10.5, 10);

function cake(g: G): void {
  piece(g, CAKE_FACE, tone(BUTTER), lit(30, 64, 80));
  clipToBody(g, CAKE_FACE, () => {
    fillPath(g, cakeBand(0.42, 0.6), mix(ROSE, PINK, 0.3)); // the jam
    fillPath(g, cakeBand(0.6, 0.7), CREAM); // and the cream
    fillPath(g, cakeBand(0.42, 0.47), rgba('#ffffff', 0.3));
  });
  piece(g, union(CAKE_TOP, ...FROSTING_DRIPS), pale(CREAM), lit(44, 40, 56));
  piece(g, capsule([66, 18], [73, 7], 3.4), leaves(), lit(68, 9, 10));
  piece(g, CHERRY, tone(BERRY_RED), lit(61, 21, 15));
  glint(g, CHERRY, 62, 22, 3.4, 2.4, 0.8);
  glint(g, CAKE_FACE, 60, 66, 12, 1.8, 0.4, -0.27);
}

/** A cream puff: a golden choux shell under a cloud of cream. */
/** Squat and wide, flat underneath: it reads by its shape beside the round berry and the tall jar. */
const PUFF_SHELL = blob([[5, 72], [18, 62], [50, 60], [82, 62], [95, 72], [86, 88], [50, 92], [14, 88]]);
const PUFF_CREAM: readonly (readonly [number, number, number])[] = [[20, 60, 13], [80, 60, 13], [35, 48, 15], [65, 48, 15], [50, 38, 15], [50, 60, 18], [50, 24, 9]];
const CREAM_CLOUD = union(...PUFF_CREAM.map(([x, y, r]) => oval(x, y, r, r)));

function puff(g: G): void {
  const shell: Ink = { base: '#e9b26a', lit: '#f6d39a', shade: '#cf8f4c', rim: '#a8693a' };
  piece(g, PUFF_SHELL, shell, lit(26, 62, 60));
  clipToBody(g, PUFF_SHELL, () => {
    for (const [x, y] of [[24, 80], [42, 84], [60, 84], [78, 79]] as const) fillPath(g, oval(x, y, 4, 2, 0.3), rgba('#a8693a', 0.35));
  });
  piece(g, CREAM_CLOUD, pale(CREAM), lit(36, 36, 50));
  // a dusting of sugar on the cream
  clipToBody(g, CREAM_CLOUD, () => {
    for (const [x, y] of [[38, 40], [56, 32], [66, 46], [28, 56], [48, 52], [74, 58]] as const) fillPath(g, oval(x, y, 1.6, 1.6), rgba('#ffffff', 0.9));
  });
  glint(g, CREAM_CLOUD, 42, 34, 8, 4, 0.75);
}

// ---------- Snack Catch's pebble and star ----------

const PEBBLE = blob([[8, 60], [20, 38], [50, 28], [80, 36], [94, 58], [82, 80], [50, 88], [18, 80]]);

function pebble(g: G): void {
  piece(g, PEBBLE, tone(STONE), lit(32, 38, 66));
  clipToBody(g, PEBBLE, () => {
    for (const [x, y, r] of [[62, 66, 3], [72, 56, 2.2], [40, 70, 2.4]] as const) fillPath(g, oval(x, y, r, r * 0.8), rgba(shade(STONE, -0.35), 0.5));
  });
  glint(g, PEBBLE, 34, 42, 11, 5, 0.7, -0.35);
}

const STAR = star(50, 54, 5, 46, 22, 0, 6);

function starSprite(g: G): void {
  piece(g, STAR, gold(), lit(38, 36, 58));
  glow(g, STAR, 50, 56, 18);
  glint(g, STAR, 44, 30, 3.6, 9, 0.75, 0.15);
}

// ---------- Hop's log and rock: they stand on the ground, 13 px down their 16 px box (81.25 units) ----------

/** Where the shapes stand: their edge below them ends on the ground line, 81.25. */
const FOOT = 81.25 - SPRITE.edge[1];
const LOG = box(14, 42, 80, FOOT - 42, 18);
/** The log's cut end, standing a little proud of the bark, its foot on the ground line too. */
const LOG_MID = (42 + FOOT) / 2, LOG_R = (FOOT - 42) / 2 + 0.6;
const LOG_END = oval(21, LOG_MID - 0.6, 12, LOG_R);
const LOG_RINGS: readonly Path[] = [ringPath(21, LOG_MID - 0.6, 8.6, LOG_R * 0.7, 1.4), ringPath(21, LOG_MID - 0.6, 4.4, LOG_R * 0.36, 1.3)];

function log(g: G): void {
  const bark = wood();
  piece(g, LOG, bark, lit(40, 46, 70));
  // bark lines along it
  clipToBody(g, LOG, () => {
    for (const [x0, y, x1] of [[40, 52, 62], [56, 62, 82], [38, 70, 54], [70, 74, 88], [66, 48, 80]] as const) fillPath(g, capsule([x0, y], [x1, y], 2.6), rgba(WORLD.wood[0], 0.45));
  });
  piece(g, LOG_END, pale(SAND), lit(16, 50, 26));
  clipToBody(g, LOG_END, () => fillPath(g, union(...LOG_RINGS), rgba(SAND_DEEP, 0.75)));
  // a sprout on top
  piece(g, leafPath([70, 43], [82, 30], 9, -0.15), leaves(), lit(74, 32, 12));
  glint(g, LOG, 46, 47, 14, 2.4, 0.4, 0);
}

const BIG_ROCK = rounded([[6, FOOT], [9, 52], [24, 28], [46, 20], [66, 30], [76, 56], [79, FOOT]], 13);
const SMALL_ROCK = rounded([[66, FOOT], [70, 66], [82, 59], [94, 66], [96, FOOT]], 7);
const MOSS = blob([[22, 34], [34, 22], [52, 20], [62, 28], [50, 32], [36, 34]]);

function rock(g: G): void {
  const stone = tone(STONE);
  piece(g, SMALL_ROCK, { ...stone, base: shade(STONE, -0.06) }, lit(78, 62, 18));
  piece(g, BIG_ROCK, stone, lit(28, 32, 64));
  inlay(g, BIG_ROCK, MOSS, grass(), lit(34, 20, 30));
  glint(g, BIG_ROCK, 26, 46, 6, 10, 0.55, 0.3);
  glint(g, SMALL_ROCK, 76, 66, 4, 2.4, 0.5);
}

// ---------- the card back, the heart and the note ----------

const CARD = box(10, 6, 80, 88, 11);
const CARD_FIELD = box(19, 15, 62, 70, 7);
/** A paw print in the middle of the card (as the trip note's, a pad and four toes). */
const PAW = union(
  blob([[50, 50], [62, 54], [70, 66], [64, 78], [50, 76], [36, 78], [30, 66], [38, 54]]),
  oval(33, 47, 6.5, 8, -0.35), oval(44, 37, 6.5, 8.2, -0.12), oval(56, 37, 6.5, 8.2, 0.12), oval(67, 47, 6.5, 8, 0.35),
);

function card(g: G): void {
  piece(g, CARD, pale(CREAM), lit(28, 18, 90));
  inlay(g, CARD, CARD_FIELD, tone(PINK), lit(30, 22, 70));
  clipToBody(g, CARD_FIELD, () => {
    // a lattice of dots on the field, from a fixed seed
    const r = rng(0xca4d);
    for (let y = 20; y < 85; y += 9) for (let x = 24 + ((y / 9) % 2) * 4.5; x < 80; x += 9) fillPath(g, oval(x + (r() - 0.5), y, 1.3, 1.3), rgba(CREAM, 0.55));
  });
  piece(g, PAW, tone(ROSE), lit(40, 40, 40));
  glint(g, CARD, 22, 13, 9, 2.4, 0.6, 0);
}

const heart: Paint = (g) => paintSoftIcon(g, 'heart', 100);
const note: Paint = (g) => paintSoftIcon(g, 'note', 100);

/** The empty heart: the overlay heart's outline with its middle gone, in a faded rose. */
const HEART_HOLE = mirrored(scaled(HEART, 50, 46, 0.6));
const HEART_RING = union(HEART, HEART_HOLE);

function heartEmpty(g: G): void {
  const faded = mix(ROSE, DUSK, 0.45);
  part(g, HEART_RING, { ...tone(faded), lit: mix(faded, '#ffffff', 0.4) }, lit(30, 26, 72), BOLD);
  glint(g, HEART_RING, 24, 30, 7, 4, 0.55);
}

// ---------- the visitor ----------

const VISITOR = blob([[50, 26], [80, 32], [92, 58], [82, 84], [50, 92], [18, 84], [8, 58], [20, 32]]);
const VISITOR_EAR = rounded([[17, 42], [20, 7], [45, 30]], 6);
const VISITOR_EAR_IN = rounded([[23, 36], [24, 16], [38, 30]], 4);
const BELLY = oval(50, 72, 22, 16);

function visitor(g: G): void {
  const fur = tone(ORANGE);
  for (const foot of [oval(35, 90.5, 10, 5.5), oval(65, 90.5, 10, 5.5)]) piece(g, foot, { ...fur, base: shade(ORANGE, -0.1) }, lit(32, 88, 16));
  for (const ear of [VISITOR_EAR, mirrored(VISITOR_EAR)]) piece(g, ear, fur, lit(24, 14, 30));
  for (const inner of [VISITOR_EAR_IN, mirrored(VISITOR_EAR_IN)]) fillPath(g, inner, mix(PINK, ORANGE, 0.25));
  piece(g, VISITOR, fur, lit(30, 36, 70));
  inlay(g, VISITOR, BELLY, tone(CREAM), lit(42, 64, 26));
  eyes(g, FACE, 'open', 50, 52, 28, 5.4);
  fillPath(g, oval(26, 63, 6.5, 4), rgba(PINK, 0.8));
  fillPath(g, oval(74, 63, 6.5, 4), rgba(PINK, 0.8));
  fillPath(g, smile(50, 63, 10, 1.7), PLUM);
  glint(g, VISITOR, 30, 36, 8, 4, 0.5);
}

// ---------- Burrow Bop's mole, bee and hole ----------

/**
 * The mole, up to its middle out of its hole (the hole is drawn under it, in the same box): round on top, its base level
 * in the dark of the hole, so the hole's front lip shows below it, and its paws on the lip.
 */
const MOLE = union(oval(50, 52, 35, 29), box(15, 52, 70, 27, 4));
const MUZZLE = oval(50, 63, 15, 10.5);
const MOLE_PAWS: readonly Path[] = [oval(30, 80, 10.5, 6), oval(70, 80, 10.5, 6)];
const WHISKERS: readonly Path[] = [capsule([37, 62], [13, 58], 2), capsule([37, 67], [14, 71], 2)].flatMap((w) => [w, mirrored(w)]);

function mole(g: G): void {
  const fur = tone('#a8775a');
  piece(g, MOLE, fur, lit(34, 34, 60));
  inlay(g, MOLE, MUZZLE, tone(mix(PINK, CREAM, 0.5)), lit(44, 58, 16));
  for (const w of WHISKERS) fillPath(g, w, rgba(CREAM, 0.85));
  piece(g, oval(50, 57, 6, 4.6), tone(ROSE), lit(48, 55, 6));
  eyes(g, FACE, 'happy', 50, 47, 24, 4.2);
  for (const p of MOLE_PAWS) piece(g, p, tone(mix(PINK, CREAM, 0.35)), lit(26, 77, 12));
  for (const x of [24, 30, 36, 64, 70, 76]) fillPath(g, capsule([x, 79.5], [x, 84], 2), rgba(shade('#a8775a', -0.3), 0.6));
  glint(g, MOLE, 34, 36, 8, 4, 0.5);
}

const BEE_BODY = oval(50, 62, 27, 31);
const BEE_WINGS: readonly Path[] = [oval(27, 27, 17, 13, -0.55), oval(73, 27, 17, 13, 0.55)];
const STINGER = rounded([[44, 88], [56, 88], [50, 96]], 2);
const BEE_FEELERS: readonly Path[] = [union(capsule([43, 34], [36, 18], 3), oval(36, 17, 3.4, 3.4)), mirrored(union(capsule([43, 34], [36, 18], 3), oval(36, 17, 3.4, 3.4)))];

function bee(g: G): void {
  const wing: Ink = { base: mix('#ffffff', TEAL, 0.18), lit: '#ffffff', shade: mix('#ffffff', TEAL, 0.36), rim: mix(TEAL, DUSK, 0.3) };
  for (const w of BEE_WINGS) piece(g, w, wing, lit(24, 20, 26));
  for (const f of BEE_FEELERS) piece(g, f, tone(DUSK), lit(36, 16, 20));
  piece(g, STINGER, tone(DUSK), lit(48, 90, 8));
  piece(g, BEE_BODY, gold(), lit(36, 44, 58));
  clipToBody(g, BEE_BODY, () => {
    for (const y of [68, 82]) fillPath(g, capsule([10, y], [90, y], 9), shade(DUSK, -0.15));
  });
  eyes(g, FACE, 'open', 50, 49, 22, 4.2);
  fillPath(g, smile(50, 56, 8, 1.4), PLUM);
  glint(g, BEE_BODY, 36, 42, 7, 4, 0.6);
}

const DIRT = '#b98a5e';
const HOLE_RIM = oval(50, 76, 45, 18);
const HOLE = oval(51, 77, 33, 10.5);

function hole(g: G): void {
  piece(g, HOLE_RIM, { ...tone(DIRT), lit: mix(DIRT, '#ffffff', 0.25) }, lit(30, 62, 60));
  // the dark inside, deepest at its back
  clipToBody(g, HOLE, () => fillPath(g, HOLE, linear(g, 0, 66, 0, 88, [[0, '#4a3036'], [0.6, '#5f3f3e'], [1, '#7a5446']])));
  for (const [x, y] of [[13, 70], [87, 72]] as const) {
    for (const [dx, tip] of [[-3, [-7, -16]], [0, [0, -20]], [3, [7, -15]]] as const) piece(g, leafPath([x + dx, y], [x + dx + tip[0], y + tip[1]], 4.5), grass(), lit(x - 4, y - 18, 20));
  }
  glint(g, HOLE_RIM, 26, 66, 10, 2.6, 0.4, -0.1);
}

// ---------- Berry Patch's bush and berries ----------

const BUSH_PUFFS: readonly (readonly [number, number, number])[] = [[50, 50, 27], [24, 62, 19], [76, 62, 19], [33, 36, 19], [67, 36, 19], [50, 72, 21], [50, 26, 16]];
const BUSH = union(...BUSH_PUFFS.map(([x, y, r]) => oval(x, y, r, r)));

function bush(g: G): void {
  piece(g, BUSH, leaves(), lit(30, 24, 70));
  // the light side of the leaves, a soft lighter cloud over the upper-left puffs, and a few leaf marks
  clipToBody(g, BUSH, () => {
    fillPath(g, union(...BUSH_PUFFS.map(([x, y, r]) => oval(x - r * 0.28, y - r * 0.32, r * 0.6, r * 0.58))), rgba(WORLD.leaf[3], 0.3));
    const r = rng(0xb05b);
    for (let i = 0; i < 9; i++) fillPath(g, oval(16 + r() * 68, 24 + r() * 62, 4, 2, r() * Math.PI), rgba(WORLD.leaf[0], 0.38));
  });
  glint(g, BUSH, 30, 24, 8, 4, 0.45);
}

/** The unripe berry: small, round and smooth, on a stalk with one leaf (the ripe one is a strawberry with a crown). */
const BUD = oval(50, 62, 27, 28);

function berryGreen(g: G): void {
  const unripe: Ink = { base: mix(SPROUT, BUTTER, 0.35), lit: mix(SPROUT, '#ffffff', 0.55), shade: shade(SPROUT, -0.12), rim: shade(LEAF, -0.3) };
  piece(g, capsule([50, 36], [47, 12], 5, 4), leaves(), lit(48, 14, 12));
  piece(g, leafPath([49, 20], [74, 12], 11, 0.2), leaves(), lit(60, 12, 16));
  piece(g, BUD, unripe, lit(36, 48, 40));
  glint(g, BUD, 38, 50, 7, 4.5, 0.75);
}

// ---------- Pond's bobber ----------

const BOBBER = oval(50, 62, 28, 28);
const BOBBER_STICK = capsule([50, 7], [50, 38], 6.5, 5.5);

function bobber(g: G): void {
  piece(g, BOBBER_STICK, tone(DUSK), lit(48, 10, 20));
  piece(g, BOBBER, pale(CREAM), lit(36, 50, 50));
  inlay(g, BOBBER, box(0, 0, 100, 61, 0), tone(BERRY_RED), lit(36, 40, 40));
  clipToBody(g, BOBBER, () => fillPath(g, capsule([20, 61], [80, 61], 4), rgba(shade(BERRY_RED, -0.3), 0.5)));
  glint(g, BOBBER, 38, 44, 7, 4, 0.75);
}

// ---------- Forage's tuft, and what peeks out of it ----------

/** Grass blades fanning up from a mound: back blades first. */
const BLADES: readonly (readonly [Pt, Pt, number, number])[] = [
  [[28, 92], [12, 34], 14, 0.12], [[72, 92], [90, 32], 14, -0.12], [[40, 92], [30, 14], 15, 0.06], [[62, 92], [72, 12], 15, -0.06],
  [[50, 92], [50, 4], 16, 0], [[20, 92], [6, 58], 12, 0.1], [[80, 92], [95, 58], 12, -0.1],
];

function tuftSprite(g: G): void {
  const back: Ink = { ...grass(), base: WORLD.grass[2], lit: WORLD.grass[1] };
  BLADES.forEach(([a, b, w, bend], i) => piece(g, leafPath(a, b, w, bend), i < 4 ? back : grass(), lit(b[0] - 4, b[1] + 6, 40)));
  piece(g, oval(50, 89, 44, 7), grass(), lit(30, 86, 40));
}

const CAP = capPath(50, 8, 56, 92, 5);
const STEM = rounded([[36, 52], [64, 52], [69, 93], [31, 93]], 11);
const CAP_SPOTS = union(oval(30, 34, 6, 5), oval(52, 22, 7, 5.5), oval(70, 38, 5.5, 4.6), oval(44, 44, 4, 3.4), oval(80, 50, 3.4, 3));

function mushroom(g: G): void {
  piece(g, STEM, pale(CREAM), lit(42, 58, 30));
  piece(g, CAP, tone(ROSE), lit(32, 18, 60));
  clipToBody(g, CAP, () => fillPath(g, CAP_SPOTS, CREAM));
  glint(g, CAP, 30, 20, 8, 4, 0.55);
}

/** A bramble burr: a dark round seed head bristling with ten sharp spines. */
const SPINES = star(50, 50, 10, 45, 27, 0.1, 2);
const BURR = oval(50, 50, 27, 27);

function thorn(g: G): void {
  piece(g, SPINES, { base: '#d08a52', lit: '#eeb37a', shade: '#b0703e', rim: '#8a5530' }, lit(36, 30, 70));
  piece(g, BURR, tone(DUSK), lit(38, 38, 36));
  clipToBody(g, BURR, () => {
    for (const [x, y] of [[40, 44], [58, 40], [52, 58], [38, 60], [64, 56]] as const) fillPath(g, oval(x, y, 2.6, 2.2, 0.4), rgba('#d08a52', 0.8));
  });
  glint(g, BURR, 40, 38, 7, 4, 0.55);
}

// ---------- Stir's pot and arrow ----------

/** The world's cooking pot (softThings' pot): a round grey pot of orange stew with two handles, steam rising. */
const POT = blob([[8, 54], [20, 42], [50, 40], [80, 42], [92, 54], [88, 80], [70, 94], [30, 94], [12, 80]]);
const POT_MOUTH = oval(50, 44, 39, 9.5);
const STEW = oval(50, 44, 33, 6.4);
const HANDLES: readonly Path[] = [oval(10, 54, 5.5, 7), oval(90, 54, 5.5, 7)];
const STEAM: readonly Path[] = [
  union(oval(36, 26, 6, 6), oval(32, 15, 5, 5), oval(36, 6, 4, 4)),
  union(oval(56, 24, 7, 7), oval(61, 12, 5.5, 5.5)),
];

function stirPot(g: G): void {
  const iron: Ink = { base: '#6c6886', lit: '#8e8aa6', shade: '#4a4662', rim: '#36334c' };
  for (const h of HANDLES) piece(g, h, iron, lit(6, 50, 10));
  piece(g, POT, iron, lit(30, 52, 64));
  piece(g, POT_MOUTH, { ...iron, base: '#4a4662', lit: '#5a5674' }, lit(30, 38, 60));
  clipToBody(g, STEW, () => {
    fillPath(g, STEW, radial(g, 42, 42, 0, 36, [[0, '#ffd9a0'], [0.4, '#f3a45a'], [1, '#e07a3c']]));
    for (const [x, y, r] of [[38, 44, 3], [58, 43, 2.4], [66, 46, 1.8]] as const) fillPath(g, oval(x, y, r, r * 0.7), rgba('#fff0d0', 0.8));
  });
  // the steam: soft puffs, thinning as they rise
  for (const s of STEAM) fillPath(g, s, linear(g, 0, 40, 0, 0, [[0, rgba(CREAM, 0.85)], [1, rgba(CREAM, 0.35)]]));
  glint(g, POT, 24, 60, 5, 10, 0.32, 0.35);
}

const ARROW = rounded([[50, 5], [93, 50], [67, 50], [67, 95], [33, 95], [33, 50], [7, 50]], 6);

function stirArrow(g: G): void {
  // lit about its middle, so it reads the same turned to any of the four arrows
  piece(g, ARROW, gold(), lit(46, 44, 56));
  glow(g, ARROW, 50, 52, 16);
  glint(g, ARROW, 50, 30, 3.4, 8, 0.6, 0);
}

const PAINTS: ReadonlyMap<string, Paint> = new Map<GameSprite, Paint>([
  ['berry', berry], ['fish', fish], ['honey', honey], ['beetle', beetle], ['cake', cake], ['puff', puff],
  ['pebble', pebble], ['star', starSprite], ['log', log], ['rock', rock], ['card', card], ['heart', heart], ['note', note],
  ['visitor', visitor], ['mole', mole], ['bee', bee], ['hole', hole], ['bush', bush], ['berryGreen', berryGreen],
  ['bobber', bobber], ['tuft', tuftSprite], ['mushroom', mushroom], ['thorn', thorn], ['stirPot', stirPot], ['stirArrow', stirArrow],
  ['heartEmpty', heartEmpty],
]);
/** The sprites drawn as the overlays: one picture serves the overlay and the game. */
const AS_OVERLAY: ReadonlySet<string> = new Set(['heart', 'note']);

/** Paints a sprite into the square `size` with its top-left at the origin (for galleries; the games blit pictures). An unknown key paints nothing. */
export function paintSoftGameSprite(g: G, key: GameSprite, size: number): void {
  const paint = PAINTS.get(key);
  if (!paint) return;
  g.save();
  g.scale(size / 100, size / 100);
  paint(g);
  g.restore();
}

/**
 * Draws a sprite in the square `size` with its top-left at (x, y), as one picture made at the size it lands, blitted
 * unscaled on a device pixel; the heart and the note as the overlays' own pictures. An unknown key draws nothing.
 */
export function drawSoftGameSprite(ctx: G, key: GameSprite, x: number, y: number, size: number, density: number = canvasDensityOf(ctx)): void {
  const paint = PAINTS.get(key);
  if (!paint) return;
  if (AS_OVERLAY.has(key)) drawSoftIcon(ctx, key as 'heart' | 'note', x, y, size, density);
  else drawSquarePicture(ctx, `game:${key}`, x, y, size, paint, density);
}

// ---------- the games' backdrops ----------

/** The games that paint their own backdrop: Dance Off's stage, Visitors' and Copy Me's room and Rock Stack's sky. */
export type GameField = 'dance' | 'visitors' | 'stack' | 'copy';
export const GAME_FIELDS: readonly GameField[] = ['dance', 'visitors', 'stack', 'copy'];

/** Where the room's floor begins in Visitors (the visitor and the pet stand on it) and in Copy Me (the pet hops on it). */
const FLOOR_Y: Readonly<Record<'visitors' | 'copy', number>> = { visitors: 78, copy: 46 };

/** A wooden floor from `top` down to `h`: honey boards, a soft shadow along the wall, a seam or two. */
function floor(g: G, w: number, h: number, top: number, seed: number): void {
  const [dark, base, light] = WORLD.wood;
  g.fillStyle = linear(g, 0, top, 0, h, [[0, mix(base, light, 0.55)], [0.5, mix(base, light, 0.35)], [1, mix(base, dark, 0.05)]]);
  g.fillRect(0, top, w, h - top);
  g.fillStyle = linear(g, 0, top, 0, top + 4, [[0, rgba(dark, 0.35)], [1, rgba(dark, 0)]]);
  g.fillRect(0, top, w, 4);
  const r = rng(seed);
  for (let y = top + 6; y < h - 1; y += 7) {
    g.fillStyle = rgba(dark, 0.22);
    g.fillRect(0, y, w, 0.7);
    for (let x = r() * 30; x < w; x += 26 + r() * 18) fillRoundRect(g, x, y - 6.3, 0.7, 6.3, 0.3, rgba(dark, 0.16));
  }
}

/** A cosy room: a cream wall with soft stripes, lit from the top left, a skirting board, and the floor below `top`. */
function room(g: G, w: number, h: number, top: number, seed: number): void {
  g.fillStyle = linear(g, 0, 0, w * 0.4, top, [[0, '#fffaf0'], [0.6, CREAM], [1, mix(CREAM, SAND, 0.8)]]);
  g.fillRect(0, 0, w, top);
  for (let x = 6; x < w; x += 12) fillRoundRect(g, x, 0, 5, top, 2.5, rgba(SAND, 0.55));
  g.fillStyle = radial(g, w * 0.15, 0, 0, w * 0.9, [[0, rgba('#ffffff', 0.35)], [1, rgba('#ffffff', 0)]]);
  g.fillRect(0, 0, w, top);
  // the skirting board
  fillRoundRect(g, 0, top - 4, w, 4, 0, linear(g, 0, top - 4, 0, top, [[0, mix(SAND, '#ffffff', 0.4)], [1, SAND_DEEP]]));
  floor(g, w, h, top, seed);
}

/** A window in the wall at (x, y), `w` × `h`: a wooden frame round the summer sky, a cloud, and a curtain each side. */
function windowIn(g: G, x: number, y: number, w: number, h: number): void {
  const [dark, base, light] = WORLD.wood;
  fillRoundRect(g, x + 0.6, y + 0.9, w, h, 3, rgba(dark, 0.35));
  fillRoundRect(g, x, y, w, h, 3, linear(g, x, y, x + w, y + h, [[0, light], [1, base]]));
  fillRoundRect(g, x + 2, y + 2, w - 4, h - 4, 2, linear(g, 0, y, 0, y + h, [[0, '#9fd8f0'], [1, '#d8f0f6']]));
  fillPath(g, union(oval(x + w * 0.38, y + h * 0.42, w * 0.16, h * 0.09), oval(x + w * 0.52, y + h * 0.36, w * 0.16, h * 0.12), oval(x + w * 0.64, y + h * 0.43, w * 0.13, h * 0.08)), rgba('#ffffff', 0.9));
  fillRoundRect(g, x + w / 2 - 0.8, y + 2, 1.6, h - 4, 0.8, mix(base, light, 0.5));
  fillRoundRect(g, x + 2, y + h / 2 - 0.8, w - 4, 1.6, 0.8, mix(base, light, 0.5));
  for (const side of [0, 1]) {
    const cx = side ? x + w - 3 : x - 1;
    fillPath(g, rounded([[cx, y - 1], [cx + 4, y - 1], [cx + 4 + (side ? 1 : -1) * 0.5, y + h + 2], [cx + (side ? 1.5 : -1.5), y + h + 2]], 1.5), linear(g, cx, 0, cx + 4, 0, [[0, ROSE], [1, mix(ROSE, PINK, 0.6)]]));
  }
  fillRoundRect(g, x - 2, y + h - 0.5, w + 4, 2.4, 1.2, linear(g, 0, y + h, 0, y + h + 2.4, [[0, light], [1, dark]]));
}

/** Visitors: the room the visitors call at, with a window over where the pet watches from. */
function visitorsField(g: G, w: number, h: number): void {
  room(g, w, h, FLOOR_Y.visitors, 0x7151);
  windowIn(g, w - 26, 9, 18, 24);
  // a round rug at the visitor's feet
  fillPath(g, oval(28, FLOOR_Y.visitors + 4, 22, 3.6), rgba(shade(ROSE, -0.2), 0.35));
  fillPath(g, oval(28, FLOOR_Y.visitors + 3.4, 21, 3.2), linear(g, 0, FLOOR_Y.visitors, 0, FLOOR_Y.visitors + 7, [[0, mix(PINK, CREAM, 0.3)], [1, ROSE]]));
}

/** Copy Me: a little music room, a warm pool of light where the pet plays. */
function copyField(g: G, w: number, h: number): void {
  room(g, w, h, FLOOR_Y.copy, 0xc0b1);
  g.fillStyle = radial(g, w / 2, FLOOR_Y.copy, 0, w * 0.32, [[0, rgba(BUTTER, 0.55)], [1, rgba(BUTTER, 0)]]);
  g.fillRect(0, 0, w, h);
}

/** Rock Stack: a pale summer sky, the sun's warmth in its top-left corner; the clouds drift over it, and the far hills
 * (drawStackHills) and the ground (drawStackGround) sink as the camera climbs. */
function stackField(g: G, w: number, h: number): void {
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#a9d8f0'], [0.65, '#d6eef4'], [1, '#eef7ef']]);
  g.fillRect(0, 0, w, h);
  g.fillStyle = radial(g, 0, 0, 0, w * 0.8, [[0, rgba('#fffbe6', 0.7)], [1, rgba('#fffbe6', 0)]]);
  g.fillRect(0, 0, w, h);
}

/** How tall Rock Stack's far hills are, in field units. */
const HILLS_H = 22;

/**
 * Rock Stack's far hills along the bottom of the field (`w` × `h`), two soft ridges paler with distance, sunk `sink`
 * units (a share of the camera's climb, so they fall away slower than the ground): one picture per field size.
 */
export function drawStackHills(ctx: G, w: number, h: number, sink: number): void {
  if (sink >= HILLS_H) return;
  drawRectPicture(ctx, `field:stack-hills:${w}`, 0, h - HILLS_H + sink, w, HILLS_H, (g) => {
    const ridge = (y: number, amp: number, phase: number, colour: string | CanvasGradient): void => {
      g.beginPath();
      g.moveTo(0, HILLS_H);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, y - Math.sin(x / 19 + phase) * amp - Math.sin(x / 7.3 + phase * 2) * amp * 0.25);
      g.lineTo(w, HILLS_H);
      g.closePath();
      g.fillStyle = colour;
      g.fill();
    };
    ridge(8, 4, 0.6, linear(g, 0, 2, 0, HILLS_H, [[0, '#c4ddea'], [1, '#d6e9ec']]));
    ridge(15, 3, 2.4, linear(g, 0, 10, 0, HILLS_H, [[0, '#b6d6c8'], [1, '#c8e2cf']]));
  }, canvasDensityOf(ctx));
}

/**
 * Dance Off: a warm evening stage, three lanes of light down to the hit line, a string of lamps, and the boards below.
 * The target rings on the hit line are not in it: they are drawn over the pet (drawDanceTargets).
 */
function danceField(g: G, w: number, h: number): void {
  const hit = DANCE_RULES.hitY, lane = w / 3;
  g.fillStyle = linear(g, 0, 0, 0, h, [[0, '#ffc9d6'], [0.5, '#ffdcc8'], [1, '#ffeacc']]);
  g.fillRect(0, 0, w, h);
  // the lanes: soft cream runways, each lit from its top left and fading out at the top
  for (let i = 0; i < 3; i++) {
    const x = i * lane + 2.5, lw = lane - 5, top = -8, bottom = hit + 6;
    fillRoundRect(g, x + 0.5, top + 0.8, lw, bottom - top, 7, rgba(shade(ROSE, -0.1), 0.22));
    fillRoundRect(g, x, top, lw, bottom - top, 7, linear(g, 0, 0, 0, bottom, [[0, rgba('#fff8ee', 0.35)], [0.7, rgba('#fff8ee', 0.85)], [1, rgba('#fff8ee', 0.95)]]));
    fillRoundRect(g, x + 1.5, top, lw * 0.28, bottom - top - 4, 4, rgba('#ffffff', 0.3));
  }
  // the boards below the hit line
  floor(g, w, h, hit + 4, 0xda7c);
  // the hit line: a soft rose bar
  fillRoundRect(g, 1, hit - 1.2, w - 2, 2.4, 1.2, linear(g, 0, hit - 1.2, 0, hit + 1.2, [[0, mix(ROSE, '#ffffff', 0.35)], [1, shade(ROSE, -0.12)]]));
}

/** How far the band of Dance Off's target rings reaches above and below the hit line (a ring, its edge and its shadow). */
const TARGET_REACH = 10;

/**
 * Dance Off's target rings: one in each lane where a note lands, on the hit line of a `w` × `h` field. The game draws
 * them over the pet, which stands in the right lane's corner, so the right ring is whole whatever the pet's build, and
 * under the notes. One picture (the band along the hit line) per field size.
 */
export function drawDanceTargets(ctx: G, w: number, h: number): void {
  const hit = DANCE_RULES.hitY * (h / DANCE_RULES.fieldH), lane = w / 3, top = hit - TARGET_REACH;
  drawRectPicture(ctx, `field:dance-targets:${w}x${h}`, 0, top, w, 2 * TARGET_REACH, (g) => {
    g.translate(0, -top);
    for (let i = 0; i < 3; i++) {
      const cx = i * lane + lane / 2;
      const target = ringPath(cx, hit, 8, 8, 2);
      fillPath(g, moved(target, 0.4, 0.6), rgba(shade(ROSE, -0.3), 0.5));
      fillPath(g, target, linear(g, cx - 8, hit - 8, cx + 8, hit + 8, [[0, mix(ROSE, '#ffffff', 0.5)], [1, ROSE]]));
    }
  }, canvasDensityOf(ctx));
}

const FIELD_PAINTS: Readonly<Record<GameField, (g: G, w: number, h: number) => void>> = {
  dance: danceField, visitors: visitorsField, stack: stackField, copy: copyField,
};

/** Dance Off's lamps along the top: where each hangs and its colour. */
const LAMPS: readonly (readonly [number, string])[] = [[8, GOLD], [24, PINK], [40, TEAL], [56, GOLD], [72, LAVENDER], [88, PINK], [104, TEAL], [118, GOLD]];
/** Rock Stack's clouds: where each starts (x, y in field units), its width, and how fast it drifts (units a second). */
const CLOUDS: readonly (readonly [number, number, number, number])[] = [[14, 14, 26, 1.2], [70, 30, 20, 0.8], [104, 8, 16, 1.5]];

/** One lamp of the string, `r` across: a glowing round bulb. */
const lampPaint = (colour: string): Paint => (g) => {
  fillPath(g, oval(50, 50, 48, 48), radial(g, 50, 50, 0, 48, [[0, rgba(colour, 0.6)], [1, rgba(colour, 0)]]));
  piece(g, oval(50, 52, 20, 22), tone(colour), lit(42, 42, 20));
  glint(g, oval(50, 52, 20, 22), 44, 44, 6, 4, 0.8);
};

/** One of Rock Stack's clouds, its box 100 units square: three soft puffs, white, shaded a little below. The side-on scenes' clouds too (softScene.ts). */
export const cloudPaint: Paint = (g) => {
  const puffs = union(oval(30, 62, 22, 16), oval(52, 50, 26, 22), oval(74, 62, 20, 15), box(14, 60, 74, 16, 8));
  fillPath(g, moved(puffs, 0, 3), rgba('#b8d4e6', 0.6));
  fillPath(g, puffs, linear(g, 0, 28, 0, 78, [[0, '#ffffff'], [1, '#eef6fb']]));
};

/**
 * Paints a game's backdrop over the whole canvas, `w` × `h` in its units: one picture per field and size, blitted
 * unscaled at the canvas's top-left, with its small motion over it (Dance Off's lamps twinkle, Rock Stack's clouds
 * drift). With reduced motion it holds still: the same at any `tMs`.
 */
export function drawGameField(ctx: G, kind: GameField, w: number, h: number, tMs: number, reducedMotion: boolean): void {
  const paint = FIELD_PAINTS[kind];
  if (!paint) return;
  const density = canvasDensityOf(ctx);
  drawRectPicture(ctx, `field:${kind}:${w}x${h}`, 0, 0, w, h, (g) => paint(g, w, h), density);
  const t = reducedMotion ? 0 : tMs;
  if (kind === 'dance') {
    for (const [i, [x, colour]] of LAMPS.entries()) {
      const twinkle = reducedMotion ? 1 : 0.7 + 0.3 * Math.sin(t / 420 + i * 1.7);
      const alpha = ctx.globalAlpha;
      ctx.globalAlpha = alpha * twinkle;
      drawSquarePicture(ctx, `field:lamp:${colour}`, (x / 120) * w - 3, 1.5 + (i % 2) * 1.5, 6, lampPaint(colour), density);
      ctx.globalAlpha = alpha;
    }
  } else if (kind === 'stack') {
    for (const [x0, y, cw, speed] of CLOUDS) {
      const span = w + cw;
      const x = ((((x0 + cw + (t / 1000) * speed) % span) + span) % span) - cw; // at x0 at the start, entering from the left
      drawSquarePicture(ctx, 'field:cloud', x, y - cw * 0.55, cw, cloudPaint, density);
    }
  }
}

// ---------- the shapes the games keep ----------

/** Rock Stack's three stones, light to dark, as the old rocks' three greys. */
const STONES: readonly string[] = ['#9a94aa', '#aca7ba', '#8a8499'];

/**
 * A Rock Stack rock in the box (x, y, w, h): a rounded slab of stone, lit from the top left, its own darker shade on
 * its lower right, a soft highlight along its top. Painted straight on (its width changes as it is trimmed).
 */
export function drawStackRock(ctx: G, x: number, y: number, w: number, h: number, toneIndex: number): void {
  const c = tone(STONES[((toneIndex % 3) + 3) % 3]!);
  const r = Math.min(3, w / 2, h / 2);
  const e = Math.min(0.9, w * 0.25);
  fillRoundRect(ctx, x, y, w, h, r, c.rim);
  fillRoundRect(ctx, x, y, w - e, h - e, r, linear(ctx, x, y, x + Math.min(w, 24), y + h, [[0, c.lit], [0.45, c.base], [1, c.shade]]));
  if (w > 5) fillRoundRect(ctx, x + 1.4, y + 1.1, Math.min(w - 4, Math.max(2, w * 0.4)), 1.3, 0.65, rgba('#ffffff', 0.4));
}

/** Rock Stack's ground: a strip of grass along the ground line `y`, the field's width, in the world's summer greens. */
export function drawStackGround(ctx: G, y: number, w: number): void {
  drawRectPicture(ctx, `field:stack-ground:${w}`, 0, y - 2, w, 4, (g) => {
    g.fillStyle = linear(g, 0, 1, 0, 4, [[0, WORLD.grass[0]], [1, WORLD.grass[2]]]);
    g.fillRect(0, 1.6, w, 2.4);
    const r = rng(0x9a55);
    for (let x = 1; x < w; x += 3 + r() * 4) fillPath(g, oval(x, 2, 1.6 + r(), 1.2 + r() * 0.8), r() < 0.5 ? WORLD.grass[1] : WORLD.grass[0]);
    g.fillStyle = rgba(WORLD.blade[1], 0.6);
    g.fillRect(0, 1.6, w, 0.4);
  }, canvasDensityOf(ctx));
}

/** The patience bar's colours: green while there is time, gold at half, rose near the end (its length says it too). */
const PATIENCE = ['#9ccf6e', GOLD, '#e86a5a'] as const;

/**
 * Visitors' patience bar: a rounded groove (x - 1, y - 1, w + 2, h + 2), and in it a rounded bar `left` of the way
 * along (Math.round(w × left) units, as before), lit along its top. Painted straight on (it shrinks every frame).
 */
export function drawPatienceBar(ctx: G, x: number, y: number, w: number, h: number, left: number): void {
  const R = (h + 2) / 2;
  fillRoundRect(ctx, x - 1, y - 1, w + 2, h + 2, R, linear(ctx, 0, y - 1, 0, y + h + 1, [[0, '#8a6a4e'], [1, '#b08c68']]));
  fillRoundRect(ctx, x - 0.4, y - 0.4, w + 0.8, h + 0.8, R, linear(ctx, 0, y, 0, y + h, [[0, '#5e4636'], [0.5, '#76594a'], [1, '#8f6f57']]));
  const fw = Math.round(w * left);
  if (fw <= 0) return;
  const c = tone(PATIENCE[left > 0.5 ? 0 : left > 0.25 ? 1 : 2]);
  fillRoundRect(ctx, x, y, fw, h, h / 2, linear(ctx, 0, y, 0, y + h, [[0, c.lit], [0.55, c.base], [1, c.shade]]));
  if (fw > 3) fillRoundRect(ctx, x + 1, y + 0.5, fw - 2, h * 0.32, h * 0.16, rgba('#ffffff', 0.5));
}

/** Visitors' thought bubble: the bubble (x, y, w, h), soft and puffy, and the dots leading down to the visitor ([x, y, size] each). */
export function drawThoughtBubble(ctx: G, x: number, y: number, w: number, h: number, dots: readonly (readonly [number, number, number])[]): void {
  const x0 = Math.min(x, ...dots.map((d) => d[0])), y0 = y;
  const x1 = Math.max(x + w, ...dots.map((d) => d[0] + d[2])), y1 = Math.max(y + h, ...dots.map((d) => d[1] + d[2]));
  const key = `field:bubble:${[x, y, w, h, ...dots.flat()].join(',')}`;
  drawRectPicture(ctx, key, x0, y0, x1 - x0, y1 - y0, (g) => {
    g.translate(-x0, -y0);
    const ink = pale(CREAM);
    const ring = 0.5, edge: Pt = [0.4, 0.6];
    const weight: Weight = { ring, edge };
    // the bubble: a rounded box with soft bumps along its top and bottom, all inside its old box
    const bumps = 4, bw = (w - 8) / bumps;
    const shape = union(
      box(x + ring, y + 2.4, w - 2 * ring - edge[0], h - 4.8 - edge[1], 7),
      ...Array.from({ length: bumps }, (_, i) => oval(x + 4 + bw * (i + 0.5), y + 3.4, bw * 0.62, 2.8)),
      ...Array.from({ length: bumps }, (_, i) => oval(x + 4 + bw * (i + 0.5), y + h - 3.4 - edge[1], bw * 0.62, 2.8)),
    );
    part(g, shape, ink, lit(x + w * 0.25, y + h * 0.2, w), weight);
    glint(g, shape, x + w * 0.24, y + 6, w * 0.16, 1.6, 0.7, 0);
    // the dots: as big as their boxes allow under a finer ring and edge, and a touch of sand, so they read on the
    // cream wall; their ring and edge are the bubble's own
    const dotWeight: Weight = { ring: 0.3, edge: [0.3, 0.4] };
    const sandy = mix(CREAM, SAND, 0.45);
    const dotInk: Ink = { ...ink, base: sandy, shade: mix(sandy, SAND_DEEP, 0.4) };
    for (const [dx, dy, d] of dots) {
      const r = d / 2 - 0.5;
      const dot = oval(dx + d / 2 - dotWeight.edge[0] / 2, dy + d / 2 - dotWeight.edge[1] / 2, r, r);
      part(g, dot, dotInk, lit(dx + d * 0.3, dy + d * 0.3, d), dotWeight);
    }
  }, canvasDensityOf(ctx));
}

/** Copy Me's light over the pet: a round glowing lamp in the pad's colour, `size` square at (x, y). */
export function drawCopyLight(ctx: G, x: number, y: number, size: number, colour: string): void {
  drawSquarePicture(ctx, `game:light:${colour}`, x, y, size, (g) => {
    fillPath(g, oval(50, 50, 50, 50), radial(g, 50, 50, 0, 50, [[0, rgba(colour, 0.7)], [0.55, rgba(colour, 0.35)], [1, rgba(colour, 0)]]));
    const bulb = oval(50, 50, 31, 31);
    piece(g, bulb, tone(colour), lit(40, 38, 32));
    glint(g, bulb, 40, 38, 9, 6, 0.8);
  });
}

/**
 * Dance Off's flash when a lane is pressed: the lane (x, y, w, h) lit in `colour` down to just past the hit line, where
 * the lane ends, strongest at the line and fading out up the lane, rounded like the lane. Painted straight on (it lasts
 * a moment).
 */
export function drawDanceFlash(ctx: G, x: number, y: number, w: number, h: number, colour: string): void {
  const hit = y + DANCE_RULES.hitY * (h / DANCE_RULES.fieldH);
  const bottom = Math.min(y + h, hit + 6 * (h / DANCE_RULES.fieldH));
  const at = (hit - y) / (bottom - y);
  fillRoundRect(ctx, x + 2.5, y, w - 5, bottom - y, 7, linear(ctx, 0, y, 0, bottom, [[0, rgba(colour, 0)], [Math.max(0, at - 0.1), rgba(colour, 0.55)], [at, rgba(colour, 0.65)], [1, rgba(colour, 0.35)]]));
}
