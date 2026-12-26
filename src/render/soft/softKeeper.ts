import type { Facing } from '../../world/grid';
import { picture } from './softCache';
import { fillCircle, fillEllipse, fillRoundRect, linear, mix, radial, rgba, roundRectPath, shade } from './softKit';

// Art, not frozen, never in a save: the player's keeper in the soft style (soft art, phase 1). It starts from the
// approved mock-up's keeper (docs/superpowers/specs/assets/soft-art-yard-mockup.html): a big round head with cheek blush
// and bright eyes, hair built from soft clumps, a T-shirt, trousers and white shoes, and a soft shadow at its feet. The
// light comes from the top left, and stays there when the keeper turns: a left-facing keeper is the right-facing one
// mirrored, but its gradients and lit clumps are placed for the same light.

/** What the keeper is painted in: the chosen option colours (render/keeperArt resolves them) and the hairstyle's key. */
export interface SoftKeeperLook {
  skin: string;
  skinShade: string;
  hair: string;
  hairLight: string;
  shirt: string;
  /** A KEEPER_HAIRSTYLES key: short, long, curly or tied; anything else draws as short. */
  style: string;
}

/** The keeper's box side in art px. It is painted at size / KEEPER_ART canvas px per art px, feet on its bottom edge. */
export const KEEPER_ART = 48;
/** Art px the body and head drop on each walk frame (0 stands; 1 and 2 are the two steps). */
export const KEEPER_BOB: readonly number[] = [0, 1, 1];

type G = CanvasRenderingContext2D;
type Pt = readonly [number, number];
type Circle = readonly [number, number, number];
type View = 'down' | 'up' | 'side';

/**
 * The figure is drawn in the mock-up's own units, about the feet centre, scaled by S into the box: the shoes' soles
 * land on y = 47 and the soft shadow reaches the bottom edge.
 */
const S = 0.85;
const FEET_Y = 46.15;
const TAU = Math.PI * 2;

const TROUSERS = '#434e80';
const TROUSERS_LIT = '#56629a';
const TROUSERS_SHADE = '#363f6a';
const SHOE = '#fdfaf6';
const SHOE_SHADE = '#ddd5d0';
const SHOE_RIM = '#b8aeb0';
const SHADOW = 'rgba(36,44,70,0.3)';

interface Tones {
  skin: string; skinLit: string; skinShade: string; skinRim: string;
  hair: string; hairSoft: string; hairLit: string; hairSheen: string; hairShade: string; hairRim: string; hairBack: string;
  shirt: string; shirtLit: string; shirtShade: string; shirtRim: string;
  eye: string; blush: string; mouth: string;
}

/** Perceived lightness of a #rrggbb colour, 0 to 1. */
function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Every colour the keeper uses, from the chosen ones: soft shades of the option colours, so a keeper keeps its look. */
function tones(look: SoftKeeperLook): Tones {
  const dark = 1 - lightness(look.skin);
  return {
    skin: look.skin,
    skinLit: mix(look.skin, '#fff6ec', 0.24),
    skinShade: look.skinShade,
    skinRim: shade(look.skinShade, -0.16),
    hair: look.hair,
    hairSoft: mix(look.hair, look.hairLight, 0.16),
    hairLit: mix(look.hair, look.hairLight, 0.42),
    hairSheen: mix(look.hair, look.hairLight, 0.78),
    hairShade: shade(look.hair, -0.1),
    hairRim: shade(look.hair, -0.3),
    hairBack: shade(look.hair, -0.16),
    shirt: look.shirt,
    shirtLit: mix(look.shirt, '#ffffff', 0.26),
    shirtShade: shade(look.shirt, -0.13),
    shirtRim: shade(look.shirt, -0.3),
    eye: dark > 0.55 ? '#22162a' : '#3b2a3d',
    blush: rgba('#ff6f86', 0.36 + 0.3 * dark),
    mouth: mix(shade(look.skinShade, -0.5), '#a3423a', 0.45),
  };
}

// ---------- hair shapes ----------

/**
 * A piece of hair, in figure units: a circle (x, y, r), an ellipse (x, y, rx, ry, turn), a dome (the top half of an
 * ellipse, x, y, rx, ry), a box with round bottom corners (x, y, w, h, r), or a smooth blob round its points.
 */
type Shape =
  | readonly ['c', number, number, number]
  | readonly ['e', number, number, number, number, number]
  | readonly ['d', number, number, number, number]
  | readonly ['r', number, number, number, number, number]
  | readonly ['b', readonly Pt[]];

/** A blob's points, wound clockwise on screen, so every piece of a hairstyle fills (and clips) as one shape. */
function clockwise(pts: readonly Pt[]): readonly Pt[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[(i + 1) % pts.length]!;
    area += x0 * y1 - x1 * y0;
  }
  return area >= 0 ? pts : [...pts].reverse();
}

/** A closed curve through the midpoints of its points' sides, each point pulling it round: soft corners everywhere. */
function blobPath(g: G, raw: readonly Pt[], dx: number, dy: number): void {
  const pts = clockwise(raw);
  const n = pts.length;
  const mid = (i: number): Pt => [(pts[i]![0] + pts[(i + 1) % n]![0]) / 2 + dx, (pts[i]![1] + pts[(i + 1) % n]![1]) / 2 + dy];
  const [sx, sy] = mid(n - 1);
  g.moveTo(sx, sy);
  for (let i = 0; i < n; i++) {
    const [mx, my] = mid(i);
    g.quadraticCurveTo(pts[i]![0] + dx, pts[i]![1] + dy, mx, my);
  }
  g.closePath();
}

function addShape(g: G, s: Shape, dx: number, dy: number): void {
  switch (s[0]) {
    case 'c': {
      const [, x, y, r] = s;
      g.moveTo(x + dx + r, y + dy);
      g.arc(x + dx, y + dy, r, 0, TAU);
      return;
    }
    case 'e': {
      const [, x, y, rx, ry, rot] = s;
      g.moveTo(x + dx + rx * Math.cos(rot), y + dy + rx * Math.sin(rot));
      g.ellipse(x + dx, y + dy, rx, ry, rot, 0, TAU);
      return;
    }
    case 'd': {
      const [, x, y, rx, ry] = s;
      g.moveTo(x + dx - rx, y + dy);
      g.ellipse(x + dx, y + dy, rx, ry, 0, Math.PI, TAU);
      g.closePath();
      return;
    }
    case 'r': {
      const [, x, y, w, h, r] = s;
      roundRectPath(g, x + dx, y + dy, w, h, [0, 0, r, r]);
      return;
    }
    case 'b':
      blobPath(g, s[1], dx, dy);
  }
}

function shapesPath(g: G, shapes: readonly Shape[], dx = 0, dy = 0): void {
  g.beginPath();
  for (const s of shapes) addShape(g, s, dx, dy);
}

/** The x mirror of a blob's points (for a hairstyle's two matching sides). */
const flipX = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]) => [-x, y] as Pt);

/** One hairstyle seen from one side: pieces behind the body (long hair's fall), pieces over the head, and lit clumps. */
interface Hair {
  behind?: readonly Shape[];
  over: readonly Shape[];
  /** Lit clumps toward the light, clipped to the hair. Their x is about the head's centre and turns with the light. */
  lights: readonly Circle[];
  /** Ears show beside this hairstyle. */
  ears: boolean;
  /** Little curl marks (curly hair), in figure units. */
  curls?: readonly Pt[];
  /** A thin line in the hair: a parting or strands, as quadratic curves (x0, y0, cx, cy, x1, y1). */
  lines?: readonly (readonly [number, number, number, number, number, number])[];
  /** Where the hair tie wraps the bun: ellipse x, y, rx, ry, turn. */
  tie?: readonly [number, number, number, number, number];
}

const LONG_CURTAIN: readonly Pt[] = [[-15.2, -39], [-10.6, -38.6], [-10.8, -30], [-10.6, -21.6], [-12.6, -17.6], [-15.4, -19.6], [-15.9, -30]];

const HAIR: Readonly<Record<'short' | 'long' | 'curly' | 'tied', Readonly<Record<View, Hair>>>> = {
  short: {
    // a neat dome a little bigger than the head, a fringe of soft tips swept to one side, short sideburns
    down: {
      over: [['d', 0, -38.4, 14.2, 10.2], ['c', -12.3, -36.2, 3], ['c', 12.3, -36.2, 3], ['c', -8.4, -38.4, 3.4], ['c', -3, -38.8, 3.7], ['c', 2.6, -39, 3.5], ['c', 7.6, -39.6, 3]],
      lights: [[-6, -44, 4.2], [0.5, -46, 3.2]],
      ears: true,
    },
    up: {
      over: [['d', 0, -33.4, 14.1, 13.4], ['r', -14.1, -33.8, 28.2, 7, 5], ['c', -9, -27.4, 3.8], ['c', -3, -26, 4], ['c', 3, -26, 4], ['c', 9, -27.4, 3.8]],
      lights: [[-5.5, -40.5, 4.6], [1.5, -43.5, 3.4]],
      ears: true,
    },
    side: {
      over: [['b', [[-9.5, -23.5], [-14.6, -30], [-14.2, -41], [-6, -48.6], [5, -48.2], [12.6, -42], [13.4, -37.2], [9.5, -38.2], [6, -37.4], [2.8, -38.6], [0.8, -36], [-4.2, -35.4], [-5.2, -27.5]]]],
      lights: [[-5, -43, 4.4], [3, -45.5, 3.2]],
      ears: true,
    },
  },
  long: {
    // the dome with a centre parting, two curtains framing the face to the shoulders, and a fall down the back
    down: {
      behind: [['d', 0, -33.5, 15, 13.6], ['r', -15, -33.6, 30, 14.6, 6.5], ['c', -11, -19.6, 4.2], ['c', 11, -19.6, 4.2]],
      over: [['d', 0, -38, 14.6, 10.8], ['c', -5.6, -39.4, 4], ['c', 5.6, -39.4, 4], ['b', LONG_CURTAIN], ['b', flipX(LONG_CURTAIN)]],
      lights: [[-6.5, -44.5, 4.4], [2.5, -46, 3.4], [-13.2, -31, 1.6], [13, -33, 1.3]],
      ears: false,
      lines: [[0.2, -48.6, 0.2, -45.5, 0.8, -42.6]],
    },
    up: {
      over: [
        ['d', 0, -33.4, 14.8, 13.8],
        ['b', [[-14.8, -34], [14.8, -34], [13.4, -22], [11.4, -15], [4, -12.8], [-4, -12.8], [-11.4, -15], [-13.4, -22]]],
        ['c', -8, -14.8, 3.4], ['c', 0, -13.8, 3.6], ['c', 8, -14.8, 3.4],
      ],
      lights: [[-5.5, -40.5, 4.6], [1.5, -43.5, 3.4], [-8.5, -26, 2.4]],
      ears: false,
      lines: [[-4, -31, -4.8, -23, -4.4, -15.5], [4.4, -31, 5, -23, 4.6, -15.5]],
    },
    side: {
      behind: [['b', [[-14.5, -40], [-6, -40], [-3.6, -30], [-3.4, -20], [-5.2, -14.4], [-11.2, -14], [-15.6, -18], [-15.8, -30]]]],
      over: [['b', [[-10, -22], [-14.8, -30], [-14.4, -41], [-6, -48.8], [5, -48.4], [12.8, -42], [13.6, -37], [9.5, -38.2], [6, -37.4], [2.8, -38.8], [0.6, -36.4], [0.4, -29], [-2.6, -22.6]]]],
      lights: [[-5, -43, 4.4], [3, -45.5, 3.2], [-7, -28, 2]],
      ears: false,
    },
  },
  curly: {
    // the mock-up's cloud of round curls, bigger than the head, with ringlets down the sides
    down: {
      over: [['c', -10, -40, 7], ['c', -3, -45, 8], ['c', 6, -44, 8], ['c', 12, -38, 6.5], ['c', -13, -33, 5.5], ['c', 13, -32, 5], ['c', -14.6, -26.6, 3.4], ['c', 14.4, -26.4, 3.2], ['c', 0.8, -39.6, 3.6]],
      lights: [[-11, -42, 4], [-4, -47, 5], [5, -46, 4.5], [-14, -34.5, 2.4], [11.5, -40, 2.8]],
      ears: false,
      curls: [[-9, -37.6], [-2.2, -42], [7, -40.6], [-13.2, -30.4], [13.4, -29.4]],
    },
    up: {
      over: [['c', 0, -35, 11], ['c', 0, -45, 8], ['c', -8, -43, 7.5], ['c', 8, -43, 7.5], ['c', -13, -36, 6.5], ['c', 13, -36, 6.5], ['c', -12.5, -28.5, 5.4], ['c', 12.5, -28.5, 5.4], ['c', -5, -26.5, 5.6], ['c', 5, -26.5, 5.6]],
      lights: [[-9, -45, 4], [-1, -48, 4.5], [-14, -38, 3], [8, -46, 3]],
      ears: false,
      curls: [[-8, -40], [0, -44], [8, -40], [-12.6, -31], [12.6, -31], [0, -30]],
    },
    side: {
      over: [['c', -3, -45, 8], ['c', 5.5, -44.5, 6.8], ['c', -11, -39, 7], ['c', -13, -30.5, 6], ['c', -8.5, -24.5, 5], ['c', 11.6, -40, 4.4], ['c', -15, -23.2, 3.4], ['c', -4.5, -36, 6]],
      lights: [[-5, -47, 4.4], [3.5, -46.5, 3.5], [-10, -41, 3.2], [-9, -31, 2.4]],
      ears: false,
      curls: [[-2, -42], [6, -41.6], [-10, -36], [-12.4, -28], [-4.4, -33]],
    },
  },
  tied: {
    // sleek, swept back into a round bun on top, with a hair tie
    down: {
      over: [['c', 0.4, -48.4, 5], ['d', 0, -38.2, 14, 10.2], ['e', -4, -38.6, 8.4, 3.2, -0.16], ['c', -11.9, -36.4, 2], ['c', 11.9, -36.4, 2]],
      lights: [[-6, -44, 4], [-1.2, -50, 2.2]],
      ears: true,
      tie: [0.4, -43.8, 4.4, 1.5, 0],
    },
    up: {
      over: [['c', 0, -48.4, 5], ['d', 0, -33.4, 14, 13.4], ['b', [[-14, -34.2], [14, -34.2], [13.8, -27], [11, -22.8], [5.2, -22.6], [2.6, -26], [-2.6, -26], [-5.2, -22.6], [-11, -22.8], [-13.8, -27]]]],
      lights: [[-5.5, -40, 4.2], [-1.4, -50, 2.2]],
      ears: true,
      tie: [0, -43.6, 4.4, 1.5, 0],
    },
    side: {
      over: [['c', -8.6, -45.6, 5.2], ['b', [[-9.4, -25], [-14.4, -31], [-14, -41], [-6, -48.2], [5, -47.8], [12.2, -42], [12.8, -38.2], [8, -38.8], [3, -38.6], [0.8, -36], [-4, -35.2], [-5, -28]]]],
      lights: [[-4, -43.5, 4], [-10, -47.6, 2.2]],
      ears: true,
      tie: [-6.4, -42.4, 4, 1.4, -0.6],
    },
  },
};

const styleOf = (style: string): keyof typeof HAIR => (Object.hasOwn(HAIR, style) ? (style as keyof typeof HAIR) : 'short');

/**
 * Paints hair pieces: a darker own-colour edge to the lower right, the body lit from the top left, then lit clumps and
 * a sheen, kept inside the hair. `L` is 1, or -1 when the drawing is mirrored (the light then sits the other way round
 * in figure units).
 */
function paintHair(g: G, T: Tones, shapes: readonly Shape[], lights: readonly Circle[], L: number, behind = false): void {
  shapesPath(g, shapes, 0.5, 0.8);
  g.fillStyle = T.hairRim;
  g.fill();
  shapesPath(g, shapes);
  g.fillStyle = behind
    ? linear(g, -16 * L, -40, 16 * L, -14, [[0, T.hairShade], [1, T.hairBack]])
    : linear(g, -15 * L, -52, 15 * L, -20, [[0, T.hairSoft], [0.45, T.hair], [1, T.hairShade]]);
  g.fill();
  if (!lights.length) return;
  g.save();
  shapesPath(g, shapes);
  g.clip();
  for (const [x, y, r] of lights) fillCircle(g, x * L, y, r, rgba(T.hairLit, 0.85));
  const [x, y, r] = lights[0]!;
  fillEllipse(g, (x - r * 0.2) * L, y - r * 0.32, r * 0.58, r * 0.3, rgba(T.hairSheen, 0.9), -0.45 * L);
  g.restore();
}

/** The extras a hairstyle carries over its hair: curl marks, a parting or strands, the hair tie. */
function hairExtras(g: G, T: Tones, h: Hair): void {
  if (h.curls) {
    g.strokeStyle = rgba(T.hairRim, 0.36);
    g.lineWidth = 0.8;
    g.lineCap = 'round';
    g.beginPath();
    for (const [x, y] of h.curls) {
      g.moveTo(x + 1.5 * Math.cos(0.5), y + 1.5 * Math.sin(0.5));
      g.arc(x, y, 1.5, 0.5, 2.4);
    }
    g.stroke();
  }
  if (h.lines) {
    g.strokeStyle = rgba(T.hairRim, 0.45);
    g.lineWidth = 0.8;
    g.lineCap = 'round';
    g.beginPath();
    for (const [x0, y0, cx, cy, x1, y1] of h.lines) {
      g.moveTo(x0, y0);
      g.quadraticCurveTo(cx, cy, x1, y1);
    }
    g.stroke();
  }
  if (h.tie) {
    const [x, y, rx, ry, rot] = h.tie;
    fillEllipse(g, x + 0.3, y + 0.5, rx, ry, T.shirtRim, rot);
    fillEllipse(g, x, y, rx, ry, T.shirt, rot);
    fillEllipse(g, x - rx * 0.3 * Math.cos(rot), y - ry * 0.35 - rx * 0.3 * Math.sin(rot), rx * 0.45, ry * 0.4, rgba(T.shirtLit, 0.95), rot);
  }
}

// ---------- body ----------

/** The soft shadow on the ground, its darkest part a little to the lower right. Centred, so a mirror keeps it in place. */
function groundShadow(g: G, L: number): void {
  const cx = KEEPER_ART / 2, cy = 45.6, rx = 10.5, ry = 2.3;
  g.save();
  g.translate(cx, cy);
  g.scale(1, ry / rx);
  fillCircle(g, 0, 0, rx, radial(g, 1.4 * L, 0, 0, rx + 1.4, [[0, SHADOW], [0.6, rgba(SHADOW, 0.22)], [1, rgba(SHADOW, 0)]]));
  g.restore();
}

/** A front or back shoe: white, its sole side shaded, an own-colour edge below. `heel` is the back view's smaller shoe. */
function shoe(g: G, x: number, y: number, heel: boolean): void {
  const w = heel ? 6.2 : 7, h = heel ? 3.8 : 4.2;
  fillRoundRect(g, x - w / 2 + 0.3, y + 0.5, w, h, h / 2, SHOE_RIM);
  fillRoundRect(g, x - w / 2, y, w, h, h / 2, linear(g, 0, y, 0, y + h, [[0, SHOE], [0.55, SHOE], [1, SHOE_SHADE]]));
  if (!heel) fillEllipse(g, x - 1.2, y + 1.1, 1.5, 0.7, rgba('#ffffff', 0.9));
}

/** Legs and shoes seen from the front or back; a step lifts one foot (`lift` per side, left first). */
function frontLegs(g: G, b: number, lift: readonly [number, number], heel: boolean): void {
  for (const i of [0, 1] as const) {
    const sx = i ? 1 : -1;
    const top = -10 + b;
    const bottom = -1.5 - lift[i];
    fillRoundRect(g, sx * 4 - 3, top, 6, bottom - top, 2.6, i ? TROUSERS : TROUSERS_LIT);
    if (lift[i]) fillRoundRect(g, sx * 4 - 3, bottom - 2.2, 6, 2.2, [0, 0, 2.6, 2.6], rgba(TROUSERS_SHADE, 0.55));
    shoe(g, sx * 4.5, -3.2 - lift[i], heel);
  }
}

/** The shirt seen from the front or back: an own-colour edge to the lower right, lit on the left, a soft sheen. */
function frontShirt(g: G, T: Tones, b: number, front: boolean): void {
  fillRoundRect(g, -8.5, -22.1 + b, 18, 15.2, 6, T.shirtRim);
  fillRoundRect(g, -9, -23 + b, 18, 15.2, 6, linear(g, -9, 0, 9, 0, [[0, T.shirtLit], [0.45, T.shirt], [1, T.shirtShade]]));
  fillEllipse(g, -4.6, -19 + b, 3, 1.5, rgba('#ffffff', 0.28), -0.35);
  // the head's soft shadow on the chest
  if (front) fillEllipse(g, 0.6, -20.4 + b, 7.6, 2.5, rgba(T.shirtRim, 0.4));
}

/** Arms hanging at the sides with short sleeves; a step swings them, one up and one down (`swing` per side, left first). */
function frontArms(g: G, T: Tones, b: number, swing: readonly [number, number]): void {
  for (const i of [0, 1] as const) {
    const sx = i ? 1 : -1;
    const y = -15 + b + swing[i];
    const rot = -sx * (0.25 + 0.12 * Math.sign(swing[i]));
    fillEllipse(g, sx * 10 + 0.4, y + 0.6, 3, 6, T.skinRim, rot);
    fillEllipse(g, sx * 10, y, 3, 6, i ? T.skinShade : T.skin, rot);
    if (!i) fillEllipse(g, -10.8, y - 1.6, 1, 3, rgba(T.skinLit, 0.8), rot);
    fillEllipse(g, sx * 9.2 + 0.3, -19.5 + b, 3.4, 2.8, T.shirtRim);
    fillEllipse(g, sx * 9.2, -20 + b, 3.4, 2.8, i ? T.shirtShade : mix(T.shirtLit, T.shirt, 0.4));
  }
}

/** The head: a big round face, an own-colour edge to the lower right, lit from the top left; a nose bump in profile. */
function head(g: G, T: Tones, b: number, L: number, nose: boolean): void {
  const path = (dx: number, dy: number): void => {
    g.beginPath();
    g.moveTo(13 + dx, -33 + b + dy);
    g.arc(dx, -33 + b + dy, 13, 0, TAU);
    if (nose) {
      g.moveTo(14.2 + dx, -30 + b + dy);
      g.arc(12.4 + dx, -30 + b + dy, 1.8, 0, TAU);
    }
  };
  path(0.55, 0.75);
  g.fillStyle = T.skinRim;
  g.fill();
  path(0, 0);
  g.fillStyle = radial(g, -4.5 * L, -39 + b, 1.5, 18, [[0, T.skinLit], [0.5, T.skin], [1, T.skinShade]]);
  g.fill();
}

/** An ear: skin with a shaded hollow. */
function ear(g: G, T: Tones, x: number, y: number, lit: boolean): void {
  fillEllipse(g, x + 0.3, y + 0.5, 2.2, 2.9, T.skinRim);
  fillEllipse(g, x, y, 2.2, 2.9, lit ? T.skin : T.skinShade);
  fillEllipse(g, x + 0.2, y + 0.3, 1, 1.6, rgba(T.skinRim, 0.55));
}

/** The front face, from the mock-up: two eyes with highlights, cheek blush, a small smile. */
function frontFace(g: G, T: Tones, b: number): void {
  for (const sx of [-1, 1]) {
    fillEllipse(g, sx * 5, -32 + b, 1.9, 2.8, T.eye);
    fillCircle(g, sx * 5 - 0.6, -33.2 + b, 0.8, '#ffffff');
    fillCircle(g, sx * 5 + 0.6, -31 + b, 0.4, rgba('#ffffff', 0.7));
    fillEllipse(g, sx * 8.5, -28 + b, 2.6, 1.6, T.blush);
  }
  g.strokeStyle = T.mouth;
  g.lineWidth = 1.2;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, -28.5 + b, 2.6, 0.3, 2.84);
  g.stroke();
}

/** The face in profile, looking right: one eye, blush, a small smile under the nose. */
function sideFace(g: G, T: Tones, b: number, L: number): void {
  fillEllipse(g, 6.4, -32 + b, 1.7, 2.7, T.eye);
  fillCircle(g, 6.4 - 0.55 * L, -33.2 + b, 0.75, '#ffffff');
  fillCircle(g, 6.4 + 0.5 * L, -31 + b, 0.36, rgba('#ffffff', 0.7));
  fillEllipse(g, 7.4, -27.6 + b, 2.3, 1.5, T.blush);
  g.strokeStyle = T.mouth;
  g.lineWidth = 1.1;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(9.6, -27.6 + b, 1.7, 0.5, 2.1);
  g.stroke();
}

// ---------- views ----------

/** Facing down: the front, a face and the hairstyle over it. A step lifts one foot and swings the arms. */
function paintFront(g: G, T: Tones, h: Hair, frame: 0 | 1 | 2, b: number): void {
  const lift: [number, number] = frame === 1 ? [3, 0] : frame === 2 ? [0, 3] : [0, 0];
  const swing: [number, number] = frame === 1 ? [-1.2, 1.2] : frame === 2 ? [1.2, -1.2] : [0, 0];
  if (h.behind) paintHair(g, T, h.behind, [], 1, true);
  frontLegs(g, b, lift, false);
  frontShirt(g, T, b, true);
  frontArms(g, T, b, swing);
  if (h.ears) {
    ear(g, T, -12.6, -31.5 + b, true);
    ear(g, T, 12.6, -31.5 + b, false);
  }
  head(g, T, b, 1, false);
  frontFace(g, T, b);
  g.save();
  g.translate(0, b);
  paintHair(g, T, h.over, h.lights, 1);
  hairExtras(g, T, h);
  g.restore();
}

/** Facing up: the back, the hair covering the head (long hair falling over the shoulders), ears beside short or tied hair. */
function paintBack(g: G, T: Tones, h: Hair, frame: 0 | 1 | 2, b: number): void {
  const lift: [number, number] = frame === 1 ? [0, 3] : frame === 2 ? [3, 0] : [0, 0];
  const swing: [number, number] = frame === 1 ? [1.2, -1.2] : frame === 2 ? [-1.2, 1.2] : [0, 0];
  frontLegs(g, b, lift, true);
  // from behind, the collar is nearer than the neck: the shirt goes over the head's lower edge
  head(g, T, b, 1, false);
  frontShirt(g, T, b, false);
  frontArms(g, T, b, swing);
  g.save();
  g.translate(0, b);
  paintHair(g, T, h.over, h.lights, 1);
  hairExtras(g, T, h);
  g.restore();
  if (h.ears) {
    ear(g, T, -13.6, -31.5 + b, true);
    ear(g, T, 13.6, -31.5 + b, false);
  }
}

/** A side leg from the hip to its foot, as a soft round-ended stroke, with its shoe pointing the way the keeper faces. */
function sideLeg(g: G, b: number, footX: number, raise: number, colour: string): void {
  g.strokeStyle = colour;
  g.lineWidth = 5.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-0.3, -9.4 + b);
  g.lineTo(footX, -2.8 - raise);
  g.stroke();
  const y = -3.4 - raise;
  fillRoundRect(g, footX - 2.7, y + 0.5, 7.4, 4.4, [1.6, 2.6, 2.2, 2.2], SHOE_RIM);
  fillRoundRect(g, footX - 3, y, 7.4, 4.4, [1.6, 2.6, 2.2, 2.2], linear(g, 0, y, 0, y + 4.4, [[0, SHOE], [0.55, SHOE], [1, SHOE_SHADE]]));
}

/** A side arm swinging from the shoulder (`a` radians, forward positive), with its sleeve. */
function sideArm(g: G, T: Tones, b: number, a: number, skin: string, sleeve: string): void {
  const sx = 0.6, sy = -19.6 + b;
  g.strokeStyle = skin;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(sx, sy);
  g.lineTo(sx + 9.4 * Math.sin(a), sy + 9.4 * Math.cos(a));
  g.stroke();
  fillEllipse(g, sx + 0.3, sy + 0.4, 3.6, 3.3, T.shirtRim, -a);
  fillEllipse(g, sx, sy, 3.6, 3.3, sleeve, -a);
}

/**
 * Facing right (left is this mirrored): one eye, a nose bump, the hair's profile. A step scissors the legs, the near
 * foot forward on frame 1 and back on frame 2, with the arms swinging the other way.
 */
function paintSide(g: G, T: Tones, h: Hair, frame: 0 | 1 | 2, b: number, L: number): void {
  const [near, far] = frame === 1 ? [5.4, -5] : frame === 2 ? [-5, 5.4] : [1.2, -1.2];
  const arm = frame === 1 ? -0.55 : frame === 2 ? 0.55 : 0.06;
  sideArm(g, T, b, -arm, T.skinShade, T.shirtShade);
  if (h.behind) paintHair(g, T, h.behind, [], L, true);
  sideLeg(g, b, far, far < 0 ? 1.2 : 0, TROUSERS_SHADE);
  sideLeg(g, b, near, near < 0 ? 1.2 : 0, TROUSERS);
  fillRoundRect(g, -6.8, -22.1 + b, 14.6, 15.2, 5.8, T.shirtRim);
  fillRoundRect(g, -7.3, -23 + b, 14.6, 15.2, 5.8, linear(g, -7.3 * L, 0, 7.3 * L, 0, [[0, T.shirtLit], [0.5, T.shirt], [1, T.shirtShade]]));
  fillEllipse(g, -2.6 * L, -19 + b, 2.2, 1.4, rgba('#ffffff', 0.26), -0.35 * L);
  sideArm(g, T, b, arm, T.skin, mix(T.shirtLit, T.shirt, 0.4));
  head(g, T, b, L, true);
  if (h.ears) ear(g, T, -1.8, -31.2 + b, true);
  sideFace(g, T, b, L);
  g.save();
  g.translate(0, b);
  paintHair(g, T, h.over, h.lights, L);
  hairExtras(g, T, h);
  g.restore();
}

/**
 * Paints the keeper into its KEEPER_ART box, the box's top-left at the origin, feet on the box's bottom edge. `left`
 * is `right` mirrored; frame 0 stands, 1 and 2 are the two steps (the body and head drop KEEPER_BOB art px).
 */
export function paintSoftKeeper(g: G, look: SoftKeeperLook, facing: Facing, frame: 0 | 1 | 2): void {
  const T = tones(look);
  const hair = HAIR[styleOf(look.style)];
  const L = facing === 'left' ? -1 : 1;
  const f = frame === 1 || frame === 2 ? frame : 0;
  g.save();
  if (L < 0) {
    g.translate(KEEPER_ART, 0);
    g.scale(-1, 1);
  }
  groundShadow(g, L);
  g.translate(KEEPER_ART / 2, FEET_Y);
  g.scale(S, S);
  const b = KEEPER_BOB[f]! / S;
  if (facing === 'down') paintFront(g, T, hair.down, f, b);
  else if (facing === 'up') paintBack(g, T, hair.up, f, b);
  else paintSide(g, T, hair.side, f, b, L);
  g.restore();
}

/**
 * Draws the keeper with its box's top-left at (x, y), `size` canvas px square: one cached picture per look, facing,
 * frame, size and density, painted at that size and density and blitted unscaled on a device pixel. `density` is the
 * canvas's backing px per canvas px. Without a picture (no 2D context to make one), paints straight onto `ctx`.
 */
export function drawSoftKeeper(
  ctx: G, look: SoftKeeperLook, x: number, y: number, size: number, facing: Facing, frame: 0 | 1 | 2, density: number,
): void {
  const key = `keeper:${styleOf(look.style)}:${look.skin}${look.skinShade}:${look.hair}${look.hairLight}:${look.shirt}:${facing}:${frame}:${size}`;
  const paint = (g: G): void => {
    g.scale(size / KEEPER_ART, size / KEEPER_ART);
    paintSoftKeeper(g, look, facing, frame);
  };
  const pic = picture(key, size, size, paint, density);
  if (pic) {
    ctx.drawImage(pic, Math.round(x * density) / density, Math.round(y * density) / density, pic.width / density, pic.height / density);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  paint(ctx);
  ctx.restore();
}
