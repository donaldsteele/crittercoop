import { DECOR } from '../../data/decor';
import { picture } from './softCache';
import { fillCircle, fillEllipse, fillRoundRect, linear, mix, radial, rgba, rng, roundRectPath, shade } from './softKit';

// Art, not frozen, never in a save: the 20 yard decorations in the soft style (soft art, phase 1). Each piece is drawn
// in a DECOR_ART unit square, standing on its bottom edge, and is the same thing the old pixel cell showed, with its
// main colours: one bold shape per piece, so it still reads at 24 CSS px (its size in the world and in lists). The
// light comes from the top left, as in the approved mock-up (docs/superpowers/specs/assets/soft-art-yard-mockup.html):
// every part is lit on its upper left, shaded on its lower right, edged in a darker shade of its own colour, and the
// piece casts a soft shadow to the right. Decor looks the same in every season.

/** A piece's square in art units; it is painted at size / DECOR_ART canvas px per unit. */
export const DECOR_ART = 48;

type G = CanvasRenderingContext2D;
type Path = (g: G) => void;
type Box = readonly [number, number, number, number];
type Pt = readonly [number, number];
const TAU = Math.PI * 2;

/** The colours one part is painted in: its edge, shaded side, body and lit side. */
interface Tone { rim: string; dark: string; mid: string; light: string }
const tone = (mid: string, light = mix(mid, '#ffffff', 0.34), dark = shade(mid, -0.14), rim = shade(mid, -0.42)): Tone => ({ rim, dark, mid, light });

// The decor's own palette: the mock-up's cheerful colours, and each old cell's main colours.
const PINK = '#ff6f9c';
const ROSE = '#ef5f7b';
const YELLOW = '#ffd04a';
const TEAL = '#4fc3c0';
const ORANGE = '#ff9a3c';
const LAVENDER = '#a88ef0';
const CREAM = '#fff4dc';
const PLUM = tone('#625e80', '#928eb2', '#4c4868', '#2c2942');
const WOOD = tone('#96623b', '#c98f57', '#7a4c2c', '#55331b');
const COPPER = tone('#dc7a32', '#f6a45e', '#bb6024', '#87401a');
const GOLD = tone('#ffcd3a', '#fff0a0', '#eba522', '#b06a10');
const LEAF = tone('#4fb56a', '#86d886', '#3c9c5c', '#25704a');
const STONE = tone('#efe6d6', '#fffbf2', '#d6c9b1', '#a3957c');
const SNOW = tone('#f6f9fc', '#ffffff', '#d3e0ea', '#97adbf');
const WATER: readonly [string, string, string] = ['#3aa3c4', '#55c8d2', '#8fe6e0'];
const INK = '#2f2a44';
const SHADOW = 'rgba(36,44,70,0.3)';

// ---------- drawing helpers ----------

const rr = (x: number, y: number, w: number, h: number, r: number | readonly [number, number, number, number]): Path => (g) => roundRectPath(g, x, y, w, h, r);
const el = (x: number, y: number, rx: number, ry: number, rot = 0): Path => (g) => {
  g.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
};
const circle = (x: number, y: number, r: number): Path => el(x, y, r, r);
const poly = (pts: readonly Pt[]): Path => (g) => {
  g.moveTo(pts[0]![0], pts[0]![1]);
  for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
  g.closePath();
};

/**
 * One soft part: a darker edge of its own colour (thicker on the shaded lower right), then its body lit from the top
 * left of `box` to the bottom right.
 */
function solid(g: G, path: Path, t: Tone, box: Box, rimW = 1.3): void {
  g.save();
  g.translate(0.45, 0.75);
  g.beginPath();
  path(g);
  g.fillStyle = t.rim;
  g.fill();
  g.restore();
  g.beginPath();
  path(g);
  g.lineJoin = 'round';
  g.lineWidth = rimW;
  g.strokeStyle = t.rim;
  g.stroke();
  g.fillStyle = linear(g, box[0], box[1], box[2], box[3], [[0, t.light], [0.5, t.mid], [1, t.dark]]);
  g.fill();
}

/** A soft white highlight. */
function shine(g: G, x: number, y: number, rx: number, ry: number, rot = -0.5, a = 0.7): void {
  fillEllipse(g, x, y, rx, ry, rgba('#ffffff', a), rot);
}

/** The soft shadow a piece casts on the ground, right of its foot, reaching the square's bottom edge. */
function shadow(g: G, cx: number, rx: number, ry = 2.4, a = 0.3): void {
  g.save();
  g.translate(cx, DECOR_ART - 0.1 - ry);
  g.scale(1, ry / rx);
  fillCircle(g, 0, 0, rx, radial(g, 0, 0, 0, rx, [[0, rgba(SHADOW, a)], [0.6, rgba(SHADOW, a * 0.8)], [1, rgba(SHADOW, 0)]]));
  g.restore();
}

/** A round-ended line. */
function line(g: G, pts: readonly Pt[], colour: string, w: number, curve = false): void {
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  if (curve) g.quadraticCurveTo(pts[1]![0], pts[1]![1], pts[2]![0], pts[2]![1]);
  else for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
  g.strokeStyle = colour;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
}

/** A leaf: a pointed ellipse along `rot`, edged and lit. */
function leaf(g: G, x: number, y: number, rx: number, ry: number, rot: number, t: Tone = LEAF): void {
  solid(g, el(x, y, rx, ry, rot), t, [x - rx, y - rx, x + rx, y + rx], 1);
}

/** A glossy ball with a white band round it (the world's ball, bigger). */
function ball(g: G, x: number, y: number, r: number, colour: string): void {
  fillCircle(g, x + 0.5, y + 0.8, r + 0.6, shade(colour, -0.42));
  fillCircle(g, x, y, r, radial(g, x - r * 0.35, y - r * 0.4, r * 0.1, r * 1.25, [[0, mix(colour, '#ffffff', 0.4)], [0.55, colour], [1, shade(colour, -0.2)]]));
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.clip();
  g.beginPath();
  g.ellipse(x, y + r * 0.1, r * 1.05, r * 0.38, -0.35, 0, TAU);
  g.strokeStyle = 'rgba(255,250,244,0.95)';
  g.lineWidth = r * 0.3;
  g.stroke();
  g.restore();
  fillCircle(g, x - r * 0.4, y - r * 0.45, r * 0.22, rgba('#ffffff', 0.85));
}

/** A five-petal bloom with a golden heart. */
function bloom(g: G, x: number, y: number, s: number, petal: string): void {
  const at = (i: number): Pt => {
    const a = i * (TAU / 5) - Math.PI / 2;
    return [x + Math.cos(a) * 3.5 * s, y + Math.sin(a) * 3.5 * s];
  };
  for (let i = 0; i < 5; i++) fillCircle(g, at(i)[0] + 0.45, at(i)[1] + 0.7, 3.4 * s, shade(petal, -0.38));
  for (let i = 0; i < 5; i++) fillCircle(g, at(i)[0], at(i)[1], 3 * s, radial(g, x - 2 * s, y - 2 * s, 0, 7 * s, [[0, mix(petal, '#ffffff', 0.45)], [1, petal]]));
  fillCircle(g, x + 0.3, y + 0.4, 2.3 * s, '#d98a16');
  fillCircle(g, x, y, 2 * s, YELLOW);
  fillCircle(g, x - 0.7 * s, y - 0.7 * s, 0.8 * s, '#fff6c8');
}

/** A slim dark post down the square's middle, `h` tall from `top`, on a round foot, lit along its left edge. */
function post(g: G, top: number, h: number): void {
  const x = 21.8;
  const foot: Path = (c) => {
    c.moveTo(17.5, 45);
    c.quadraticCurveTo(18, 41, 21.4, 40.4);
    c.lineTo(27, 40.4);
    c.quadraticCurveTo(30.4, 41, 30.9, 45);
    c.closePath();
  };
  solid(g, rr(x, top, 4.4, h, 1.5), PLUM, [x, top, x + 4.4, top + h]);
  fillRoundRect(g, x + 0.7, top + 1, 1.1, h - 2, 0.55, rgba('#ffffff', 0.4));
  solid(g, foot, PLUM, [17.5, 40, 31, 45]);
  fillRoundRect(g, 20, 41.4, 5, 1, 0.5, rgba('#ffffff', 0.35));
}

// ---------- the pieces ----------

/** A terracotta pot of pink blooms on green stems. */
function flowerPot(g: G): void {
  shadow(g, 26, 13);
  line(g, [[24, 30], [24, 14]], '#3c9c5c', 2);
  line(g, [[21.5, 30], [16, 26], [14.5, 20]], '#3c9c5c', 2, true);
  line(g, [[26.5, 30], [32, 26], [33.5, 20]], '#3c9c5c', 2, true);
  leaf(g, 18.5, 26.5, 4.6, 2.2, -0.6);
  leaf(g, 29.5, 26, 4.6, 2.2, 0.6);
  const pot = tone('#e47e48', '#f7a46c', '#c8673a', '#8e4220');
  solid(g, poly([[13, 31], [35, 31], [32.2, 43.6], [30.6, 45], [17.4, 45], [15.8, 43.6]]), pot, [13, 31, 35, 45]);
  solid(g, rr(10.5, 27, 27, 6, 2.5), tone('#f08c52', '#ffb07a', '#d4703e', '#8e4220'), [10.5, 27, 37.5, 33]);
  fillRoundRect(g, 12.5, 28.2, 12, 1.3, 0.65, rgba('#ffffff', 0.55));
  shine(g, 18, 37, 1.4, 3.6, 0.12, 0.35);
  bloom(g, 14.5, 18.5, 0.9, '#ff9fc0');
  bloom(g, 33.5, 18.5, 0.9, '#ff9fc0');
  bloom(g, 24, 11.5, 1.05, PINK);
}

/** A run of white pickets with round points on two rails. */
function littleFence(g: G): void {
  shadow(g, 26, 21, 2.4, 0.26);
  const white = tone('#fbf6ec', '#ffffff', '#e2d6c2', '#a8977c');
  const rail = tone('#e2d4ba', '#f6eedf', '#cfbfa4', '#9c8a6e');
  solid(g, rr(4.5, 20.5, 39, 4.6, 2.2), rail, [4.5, 20.5, 43.5, 25]);
  solid(g, rr(4.5, 33.5, 39, 4.6, 2.2), rail, [4.5, 33.5, 43.5, 38]);
  ([[9.5, 12.5], [19, 11], [28.5, 12.5], [38, 11]] as const).forEach(([x, top]) => {
    const w = 3.9;
    const picket: Path = (c) => {
      c.moveTo(x - w, 43.4);
      c.lineTo(x - w, top + 5);
      c.quadraticCurveTo(x - w, top + 1.2, x, top);
      c.quadraticCurveTo(x + w, top + 1.2, x + w, top + 5);
      c.lineTo(x + w, 43.4);
      c.quadraticCurveTo(x + w, 44.6, x + w - 1.2, 44.6);
      c.lineTo(x - w + 1.2, 44.6);
      c.quadraticCurveTo(x - w, 44.6, x - w, 43.4);
      c.closePath();
    };
    solid(g, picket, white, [x - w, top, x + w + 2, top + 12]);
    fillRoundRect(g, x - w + 1, top + 4, 1.2, 36 - top, 0.6, rgba('#ffffff', 0.9));
  });
}

/** A golden block of hay bound with two bands of twine, shaggy with straw on its top and sides. */
function hayBale(g: G): void {
  shadow(g, 26, 20);
  const hay = tone('#f0bf45', '#ffe08a', '#d39a30', '#9a661c');
  const r = rng(0x4a7);
  /** A tuft of straw: a soft spike from its base (x0, y0) to (x1, y1), `w` wide at the base. */
  const tuft = (x0: number, y0: number, x1: number, y1: number, w: number): void => {
    const nx = -(y1 - y0), ny = x1 - x0, n = Math.hypot(nx, ny) || 1;
    const [ox, oy] = [(nx / n) * w, (ny / n) * w];
    solid(g, poly([[x0 - ox, y0 - oy], [x1, y1], [x0 + ox, y0 + oy]]), hay, [Math.min(x0, x1) - w, Math.min(y0, y1) - w, Math.max(x0, x1) + w, Math.max(y0, y1) + w], 0.8);
  };
  // straw poking up out of the top, and out of the sides
  for (const x of [9.5, 14, 19, 24, 29.5, 34.5, 38.5]) tuft(x, 18.6, x + (r() - 0.5) * 3, 11.6 + r() * 3, 2);
  for (const y of [24.5, 31.5, 38.5]) {
    for (const [x0, x1] of [[7, 3.4], [41, 44.6]] as const) {
      for (const dy of [-1.6, 0.4, 2]) line(g, [[x0, y], [x1, y + dy + (r() - 0.5)]], dy === 0.4 ? hay.light : hay.dark, 1);
    }
  }
  solid(g, rr(6, 16, 36, 29, 5.5), hay, [6, 16, 42, 45]);
  // the top face, lit, its straw ends ragged
  fillRoundRect(g, 7.6, 17.4, 32.8, 7, [4.5, 4.5, 2, 2], '#ffe48a');
  fillRoundRect(g, 7.6, 23.6, 32.8, 1.2, 0.6, rgba('#b07a22', 0.55));
  for (let x = 9.4; x < 39; x += 3.4) line(g, [[x, 18.6], [x + 1.2, 22.6]], rgba('#d39a30', 0.6), 0.9);
  // straw, in rows of short strands, a light one above each dark one
  [28.4, 33.2, 38, 42.2].forEach((y, row) => {
    for (let x = 9 + (row % 2) * 2.6; x < 39; x += 5.2) {
      const a = (r() - 0.5) * 0.5, len = 2.8 + r() * 1.2;
      line(g, [[x, y + 1], [x + Math.cos(a) * len, y + 1 + Math.sin(a) * len]], rgba('#9a661c', 0.7), 1);
      line(g, [[x, y], [x + Math.cos(a) * len, y + Math.sin(a) * len]], rgba('#fff3b8', 0.9), 0.9);
    }
  });
  // twine
  for (const x of [15, 33]) {
    fillRoundRect(g, x - 1.4, 17.2, 2.8, 27.4, 1.4, '#a8622a');
    fillRoundRect(g, x - 1.4, 17.2, 1.1, 27.4, 0.55, '#cf8a4a');
  }
  shine(g, 13, 20, 3.6, 1.2, -0.15, 0.6);
}

/** A big rosy toadstool with white spots, on a cream stem: a stool to sit on. */
function mushroomStool(g: G): void {
  shadow(g, 26, 15);
  const stem: Path = (c) => {
    c.moveTo(18.5, 29);
    c.quadraticCurveTo(17.8, 39, 16, 42.6);
    c.quadraticCurveTo(15.6, 45, 18.6, 45);
    c.lineTo(29.4, 45);
    c.quadraticCurveTo(32.4, 45, 32, 42.6);
    c.quadraticCurveTo(30.2, 39, 29.5, 29);
    c.closePath();
  };
  solid(g, stem, tone('#f7ecd8', '#fffaf0', '#e0cdb0', '#a8916e'), [16, 29, 32, 45]);
  shine(g, 20.4, 36, 1.1, 4, 0.1, 0.6);
  fillEllipse(g, 24, 29, 16.5, 3.8, '#e6cba4');
  fillEllipse(g, 24.5, 29.6, 8, 1.8, rgba('#a8803e', 0.45));
  const cap: Path = (c) => {
    c.moveTo(4.5, 27.5);
    c.bezierCurveTo(4.5, 12, 14, 7.5, 24, 7.5);
    c.bezierCurveTo(34, 7.5, 43.5, 12, 43.5, 27.5);
    c.quadraticCurveTo(24, 33, 4.5, 27.5);
    c.closePath();
  };
  solid(g, cap, tone(ROSE, '#ff95a8', '#d84866', '#a02e48'), [8, 7.5, 40, 32]);
  for (const [x, y, rx, ry] of [[15, 16.5, 3.4, 2.8], [26.5, 12.5, 3, 2.4], [35, 19.5, 3, 2.6], [22, 22.5, 2.6, 2.1], [9.5, 24, 1.8, 1.6], [38.8, 26, 1.7, 1.3]] as const) {
    fillEllipse(g, x + 0.4, y + 0.6, rx, ry, rgba('#a02e48', 0.4));
    fillEllipse(g, x, y, rx, ry, '#fff6f0');
  }
  shine(g, 11.5, 14, 3.6, 1.6, -0.7, 0.45);
}

/** A dark post with a copper lantern on top, its glass glowing warm. */
function lanternPost(g: G): void {
  shadow(g, 26, 9, 2.2);
  fillCircle(g, 24, 14, 13.5, radial(g, 24, 14, 2, 13.5, [[0, 'rgba(255,226,140,0.65)'], [0.5, 'rgba(255,214,110,0.26)'], [1, 'rgba(255,214,110,0)']]));
  post(g, 22, 20);
  // the lantern: copper sides round the glowing glass, a plate below and a roof with a ring on top
  solid(g, rr(14.6, 7.6, 18.8, 15, 2.4), COPPER, [14.6, 7.6, 33.4, 22.6]);
  fillRoundRect(g, 17.2, 9.2, 13.6, 12, 2, radial(g, 24, 15.6, 0.5, 9.5, [[0, '#fffbe6'], [0.45, '#ffe58a'], [1, '#f5b443']]));
  g.beginPath();
  g.moveTo(24, 11.4);
  g.quadraticCurveTo(27, 15.4, 24, 18.4);
  g.quadraticCurveTo(21, 15.4, 24, 11.4);
  g.fillStyle = '#ff9a3c';
  g.fill();
  fillEllipse(g, 24, 16.2, 1.3, 1.8, '#fffbe6');
  solid(g, rr(13.4, 21, 21.2, 3.4, 1.6), COPPER, [13.4, 21, 34.6, 24.4]);
  solid(g, poly([[12.8, 8.6], [35.2, 8.6], [28.4, 3.4], [19.6, 3.4]]), COPPER, [13, 3.4, 35, 8.6]);
  fillCircle(g, 24.3, 2.7, 1.5, COPPER.rim);
  fillCircle(g, 24, 2.4, 1.2, COPPER.light);
  shine(g, 18.6, 5.6, 2.6, 0.8, -0.2, 0.6);
}

/** A diamond kite in four colours, on its spars, with a bowed tail. */
function kite(g: G): void {
  shadow(g, 21, 7, 1.8, 0.2);
  // the tail, a wavy string, and two bows tied on it
  const tail: readonly Pt[] = [[25, 31.5], [18.5, 36], [31, 39.5], [22.5, 45]];
  const along = (t: number): Pt => {
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [k.reduce((v, w, i) => v + w * tail[i]![0], 0), k.reduce((v, w, i) => v + w * tail[i]![1], 0)];
  };
  g.beginPath();
  g.moveTo(tail[0]![0], tail[0]![1]);
  g.bezierCurveTo(tail[1]![0], tail[1]![1], tail[2]![0], tail[2]![1], tail[3]![0], tail[3]![1]);
  g.strokeStyle = '#8a6a5a';
  g.lineWidth = 1.1;
  g.lineCap = 'round';
  g.stroke();
  ([[0.38, PINK], [0.86, TEAL]] as const).forEach(([t, c]) => {
    const [x, y] = along(t);
    const bow = tone(c);
    solid(g, poly([[x, y], [x - 3.6, y - 2], [x - 3.6, y + 2]]), bow, [x - 3.6, y - 2, x, y + 2], 0.8);
    solid(g, poly([[x, y], [x + 3.6, y - 2], [x + 3.6, y + 2]]), bow, [x, y - 2, x + 3.6, y + 2], 0.8);
    fillCircle(g, x, y, 0.9, bow.rim);
  });
  const T: Pt = [25, 2.5], L: Pt = [9.5, 13.5], R: Pt = [40.5, 13.5], B: Pt = [25, 32], C: Pt = [25, 13.5];
  ([[[T, L, C], PINK], [[T, C, R], CREAM], [[L, B, C], YELLOW], [[C, B, R], TEAL]] as const).forEach(([pts, c]) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    solid(g, poly(pts), c === CREAM ? tone(CREAM, '#ffffff', '#efdcb8', '#b49a72') : tone(c), [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 1.1);
  });
  line(g, [T, B], '#9a6a4a', 1.1);
  line(g, [L, R], '#9a6a4a', 1.1);
  shine(g, 18.5, 9.5, 3, 1.1, -0.62, 0.6);
}

/** A round grey boulder sitting in a little pool, moss on its top. */
function pondRock(g: G): void {
  fillEllipse(g, 24.4, 40.2, 22.4, 6.8, WATER[0]);
  fillEllipse(g, 24, 39.6, 21.8, 6.2, linear(g, 6, 34, 40, 46, [[0, WATER[2]], [0.45, WATER[1]], [1, shade(WATER[1], -0.08)]]));
  fillEllipse(g, 25, 42.2, 15, 2.4, 'rgba(28,98,130,0.4)');
  for (const [x, y, rx] of [[9.5, 41, 3.2], [39.5, 37.5, 2.6]] as const) {
    g.beginPath();
    g.ellipse(x, y, rx, rx * 0.34, 0, Math.PI * 1.1, Math.PI * 1.9);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 0.9;
    g.stroke();
  }
  const rock: Path = (c) => {
    c.moveTo(9.5, 40);
    c.bezierCurveTo(8.5, 29, 13, 17, 23, 16.5);
    c.bezierCurveTo(33.5, 16, 40, 26, 39.5, 37);
    c.quadraticCurveTo(39.5, 42, 33, 42.2);
    c.lineTo(15, 42.2);
    c.quadraticCurveTo(9.6, 42.2, 9.5, 40);
    c.closePath();
  };
  solid(g, rock, tone('#8c88a6', '#bab6d2', '#6c6888', '#46425f'), [12, 16, 38, 42]);
  fillEllipse(g, 18, 24.5, 6, 3.6, rgba('#d6d3ea', 0.45), -0.55);
  shine(g, 16.5, 22.5, 2.8, 1.3, -0.6, 0.65);
  solid(g, el(30.5, 19.6, 6.4, 3, 0.25), LEAF, [24, 16, 37, 23], 1);
  fillEllipse(g, 29, 18.6, 3, 1.2, '#b3ec97', 0.25);
  solid(g, circle(41.6, 41.4, 3), tone('#a9a6c2', '#cfccdf', '#8a87a6', '#5a5674'), [38.6, 38.4, 44.6, 44.4], 1);
}

/** A stone bowl of water on a pedestal, a little blue bird on its rim. */
function birdbath(g: G): void {
  shadow(g, 26, 12);
  const foot: Path = (c) => {
    c.moveTo(15, 45);
    c.quadraticCurveTo(16, 40.5, 20, 40);
    c.lineTo(28, 40);
    c.quadraticCurveTo(32, 40.5, 33, 45);
    c.closePath();
  };
  const column: Path = (c) => {
    c.moveTo(20.4, 40.5);
    c.quadraticCurveTo(22.6, 33.5, 20.4, 27);
    c.lineTo(27.6, 27);
    c.quadraticCurveTo(25.4, 33.5, 27.6, 40.5);
    c.closePath();
  };
  solid(g, column, STONE, [20, 27, 28, 40]);
  solid(g, foot, STONE, [15, 40, 33, 45]);
  const bowl: Path = (c) => {
    c.moveTo(4.6, 20);
    c.quadraticCurveTo(8, 30, 24, 30);
    c.quadraticCurveTo(40, 30, 43.4, 20);
    c.closePath();
  };
  solid(g, bowl, STONE, [5, 16, 43, 30]);
  solid(g, el(24, 20, 19.4, 4.4), tone('#fbf6ec', '#ffffff', '#e8dcc6', STONE.rim), [5, 16, 43, 24], 1.1);
  fillEllipse(g, 24, 20.4, 16, 2.9, linear(g, 8, 18, 40, 23, [[0, WATER[2]], [0.5, WATER[1]], [1, WATER[0]]]));
  fillEllipse(g, 15.5, 19.8, 3.6, 0.8, rgba('#ffffff', 0.75));
  shine(g, 10.5, 24, 2.6, 1, 0.3, 0.6);
  // the bird
  const blue = tone('#5aa8e8', '#9ccff6', '#3f8ccf', '#285a96');
  line(g, [[34.5, 18.2], [34, 20.4]], '#e07a2a', 0.9);
  line(g, [[37, 18.2], [37.4, 20.4]], '#e07a2a', 0.9);
  solid(g, poly([[33, 15.5], [27.6, 10.4], [30.4, 15.8]]), blue, [27.6, 10.4, 33, 16], 1);
  solid(g, el(35.6, 14.6, 5, 4), blue, [30.6, 10.6, 40.6, 18.6], 1.1);
  fillEllipse(g, 36.8, 16.3, 3, 1.9, '#d6ecff');
  solid(g, circle(39.4, 10.6, 3.3), blue, [36, 7.3, 42.7, 13.9], 1.1);
  solid(g, poly([[42.3, 9.4], [45.6, 10.9], [42.3, 12.2]]), tone(ORANGE), [42.3, 9.4, 45.6, 12.2], 0.7);
  fillEllipse(g, 34.4, 13.9, 3, 1.7, blue.dark, -0.35);
  fillCircle(g, 40.3, 9.9, 0.95, INK);
  fillCircle(g, 40.6, 9.6, 0.35, '#ffffff');
  shine(g, 33.6, 12.4, 1.8, 0.8, -0.4, 0.55);
}

/** Three tulips, pink, yellow and orange, on tall stems over a tuft of leaves. */
function tulipPatch(g: G): void {
  shadow(g, 26, 17);
  line(g, [[13.5, 42], [11.5, 31], [13, 20]], '#3c9c5c', 2.2, true);
  line(g, [[24, 42], [24, 13]], '#3c9c5c', 2.2);
  line(g, [[34.5, 42], [36.5, 31], [35, 19]], '#3c9c5c', 2.2, true);
  for (const [x, y, rx, rot] of [[11.5, 38.5, 8, -0.65], [18.5, 36.5, 8.4, -1.15], [29.5, 36.5, 8.4, 1.15], [36.5, 38.5, 8, 0.65], [24, 40.8, 6.4, 0]] as const) {
    leaf(g, x, y, rx, 2.7, rot);
  }
  fillEllipse(g, 24, 43.2, 16, 2.2, '#2f8a5c');
  const tulip = (x: number, y: number, colour: string): void => {
    const t = tone(colour);
    const cup: Path = (c) => {
      c.moveTo(x - 5.4, y - 3.8);
      c.lineTo(x - 2.6, y - 1.2);
      c.lineTo(x, y - 5.4);
      c.lineTo(x + 2.6, y - 1.2);
      c.lineTo(x + 5.4, y - 3.8);
      c.lineTo(x + 5.4, y + 1);
      c.quadraticCurveTo(x + 5.4, y + 6.8, x, y + 6.8);
      c.quadraticCurveTo(x - 5.4, y + 6.8, x - 5.4, y + 1);
      c.closePath();
    };
    solid(g, cup, t, [x - 5.4, y - 5.4, x + 5.4, y + 6.8], 1.2);
    fillEllipse(g, x + 0.3, y + 1.8, 2.4, 4.2, rgba(t.light, 0.55));
    shine(g, x - 3, y + 0.4, 0.9, 2.4, 0.1, 0.65);
  };
  tulip(13, 18, PINK);
  tulip(35, 17, '#ff7a3c');
  tulip(24, 10.5, YELLOW);
}

/** A round inflatable pool, pink and white, of blue water with a yellow duck. */
function paddlingPool(g: G): void {
  shadow(g, 25.5, 22, 2.4, 0.28);
  const pink = tone('#ff8fb4', '#ffc4d8', '#ef6f9a', '#b8446e');
  const [cx, cy, rx, ry] = [24, 33.4, 21.8, 11];
  const [wx, wy, wrx, wry] = [24, 32.2, 16, 6.8];
  fillEllipse(g, cx + 0.5, cy + 1.4, rx, ry, pink.rim);
  fillEllipse(g, cx, cy, rx, ry, linear(g, 3, 22, 45, 45, [[0, pink.light], [0.5, pink.mid], [1, pink.dark]]));
  // white stripes round the tube
  g.save();
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  g.ellipse(wx, wy, wrx, wry, 0, 0, TAU);
  g.clip('evenodd');
  for (const a of [0.35, 1.9, 3.45, 5.0]) {
    g.beginPath();
    g.moveTo(cx, cy);
    g.ellipse(cx, cy, rx, ry, 0, a, a + 0.5);
    g.closePath();
    g.fillStyle = 'rgba(255,250,246,0.95)';
    g.fill();
  }
  g.restore();
  g.beginPath();
  g.ellipse(cx, cy - 1.2, rx - 2.4, ry - 2.4, 0, Math.PI * 1.04, Math.PI * 1.42);
  g.strokeStyle = rgba('#ffffff', 0.75);
  g.lineWidth = 1.5;
  g.lineCap = 'round';
  g.stroke();
  // the water, its far wall in shade
  fillEllipse(g, wx, wy, wrx, wry, '#2f8fb0');
  fillEllipse(g, wx, wy + 0.7, wrx - 0.6, wry - 0.8, linear(g, 10, 26, 38, 39, [[0, WATER[2]], [0.5, WATER[1]], [1, WATER[0]]]));
  g.beginPath();
  g.ellipse(16, 34, 3.6, 1.2, 0, Math.PI * 1.1, Math.PI * 1.9);
  g.strokeStyle = rgba('#ffffff', 0.8);
  g.lineWidth = 0.9;
  g.stroke();
  // the duck
  const duck = tone('#ffd84a', '#fff3a6', '#f0bc2a', '#c48a14');
  fillEllipse(g, 29.4, 35.4, 6, 1.4, 'rgba(28,98,130,0.35)');
  solid(g, poly([[24.2, 32.2], [22.8, 27.8], [26.8, 30.6]]), duck, [22.8, 27.8, 26.8, 32.2], 0.9);
  solid(g, el(28.6, 32.2, 5.8, 3.6), duck, [22.8, 28.6, 34.4, 35.8], 1.1);
  solid(g, circle(32.2, 27.2, 3.4), duck, [28.8, 23.8, 35.6, 30.6], 1.1);
  fillEllipse(g, 36.1, 27.9, 2, 1.1, '#ff8a3c');
  fillCircle(g, 33, 26.4, 0.75, INK);
  shine(g, 26.4, 30.6, 2, 0.9, -0.2, 0.7);
  shine(g, 31, 25.6, 1, 0.6, -0.4, 0.7);
}

/** A round ribbed pumpkin with a green stalk, a leaf and a curl. */
function pumpkin(g: G): void {
  shadow(g, 26, 18);
  for (const [x, y, rx, ry, c] of [[10.6, 34, 7, 9.6, '#ee8430'], [37.4, 34, 7, 9.6, '#ee8430'], [16.6, 33.5, 8, 10.6, '#f8922f'], [31.4, 33.5, 8, 10.6, '#f8922f'], [24, 33, 8.4, 11.2, ORANGE]] as const) {
    solid(g, el(x, y, rx, ry), tone(c, mix(c, '#fff0c0', 0.42), shade(c, -0.14), shade(c, -0.42)), [x - rx, y - ry, x + rx, y + ry], 1.1);
  }
  shine(g, 20.6, 27.4, 1.8, 4.4, 0.2, 0.5);
  shine(g, 9, 31, 1.1, 2.8, 0.25, 0.35);
  const stalk: Path = (c) => {
    c.moveTo(22, 24);
    c.quadraticCurveTo(21.6, 18, 24.6, 14.4);
    c.lineTo(28.2, 15.6);
    c.quadraticCurveTo(25.8, 18.6, 26.4, 24);
    c.closePath();
  };
  solid(g, stalk, tone('#7a8a3a', '#a8bc5a', '#5f6e2c', '#3e4a1a'), [21.6, 14.4, 28.2, 24], 1);
  leaf(g, 16.6, 19.8, 4.8, 2.5, -0.45);
  g.beginPath();
  g.moveTo(27, 20);
  g.quadraticCurveTo(33.4, 16.6, 32.4, 20.6);
  g.quadraticCurveTo(31.6, 23.6, 34.4, 22.8);
  g.strokeStyle = '#3c9c5c';
  g.lineWidth = 1;
  g.lineCap = 'round';
  g.stroke();
}

/** Two snowballs with a top hat, a pink scarf, a carrot nose and twig arms. */
function snowman(g: G): void {
  shadow(g, 26, 13);
  line(g, [[16, 30.5], [7.5, 23.5]], '#7a5236', 1.7);
  line(g, [[10.2, 25.7], [9.2, 21.8]], '#7a5236', 1.3);
  line(g, [[32, 30.5], [40.5, 23.5]], '#7a5236', 1.7);
  line(g, [[37.8, 25.7], [38.8, 21.8]], '#7a5236', 1.3);
  solid(g, circle(24, 35, 10.2), SNOW, [14, 25, 34, 45]);
  shine(g, 19.6, 30.4, 3, 1.8, -0.6, 0.9);
  solid(g, circle(24, 19, 7.4), SNOW, [16.6, 11.6, 31.4, 26.4]);
  fillEllipse(g, 20.6, 21.4, 1.6, 0.9, 'rgba(255,111,134,0.45)');
  fillEllipse(g, 27.4, 21.4, 1.6, 0.9, 'rgba(255,111,134,0.45)');
  const scarf = tone(ROSE, '#ff95a8', '#d84866', '#a02e48');
  solid(g, poly([[26, 26], [30, 26], [31, 33.6], [27.4, 34]]), scarf, [26, 26, 31, 34], 1);
  solid(g, rr(16.4, 24.2, 15.2, 3.8, 1.9), scarf, [16.4, 24.2, 31.6, 28], 1);
  const hat = tone('#4a4662', '#6c688a', '#3a3752', '#24213a');
  solid(g, rr(19, 3, 10, 9.2, [2.2, 2.2, 0.6, 0.6]), hat, [19, 3, 29, 12.2], 1);
  fillRoundRect(g, 19, 8.6, 10, 2, 0, ROSE);
  solid(g, rr(16.2, 11.2, 15.6, 2.6, 1.3), hat, [16.2, 11.2, 31.8, 13.8], 1);
  fillCircle(g, 21.6, 18, 1.15, INK);
  fillCircle(g, 26.4, 18, 1.15, INK);
  solid(g, poly([[24, 19.8], [30.4, 21.2], [24, 22.4]]), tone('#ff8a3c'), [24, 19.8, 30.4, 22.4], 0.8);
  fillCircle(g, 24, 31.8, 1.15, INK);
  fillCircle(g, 24, 36.4, 1.15, INK);
}

/** A pink and white checked rug lying on the grass, a picnic basket and an apple on it. */
function picnicRug(g: G): void {
  const quad: readonly Pt[] = [[9, 28.5], [39, 28.5], [44.6, 44.6], [3.4, 44.6]];
  shadow(g, 25, 22, 1.8, 0.22);
  solid(g, poly(quad.map(([x, y]) => [x, y + 1.2] as Pt)), tone('#d85c84', '#e87aa0', '#c44a72', '#9a3058'), [3, 29, 45, 46], 1);
  g.beginPath();
  poly(quad)(g);
  g.fillStyle = '#fff6ea';
  g.fill();
  // the checks: a 6 × 3 grid laid on the rug in perspective
  const at = (u: number, v: number): Pt => {
    const top: Pt = [quad[0]![0] + (quad[1]![0] - quad[0]![0]) * u, quad[0]![1]];
    const bottom: Pt = [quad[3]![0] + (quad[2]![0] - quad[3]![0]) * u, quad[3]![1]];
    return [top[0] + (bottom[0] - top[0]) * v, top[1] + (bottom[1] - top[1]) * v];
  };
  const cols = 6, rows = 3;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if ((i + j) % 2) continue;
    g.beginPath();
    poly([at(i / cols, j / rows), at((i + 1) / cols, j / rows), at((i + 1) / cols, (j + 1) / rows), at(i / cols, (j + 1) / rows)])(g);
    g.fillStyle = '#ff7aa0';
    g.fill();
  }
  g.beginPath();
  poly(quad)(g);
  g.fillStyle = linear(g, 6, 28, 42, 46, [[0, 'rgba(255,255,255,0.3)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(120,30,60,0.14)']]);
  g.fill();
  // the basket, its shadow on the rug
  fillEllipse(g, 28, 36, 10, 1.8, 'rgba(110,30,60,0.28)');
  const wicker = tone('#d9a35a', '#f4c884', '#b98340', '#7e4e1e');
  line(g, [[19.6, 24], [26, 9.5], [32.4, 24]], wicker.rim, 3.2, true);
  line(g, [[19.6, 24], [26, 9.5], [32.4, 24]], wicker.light, 1.6, true);
  const basket: Path = (c) => {
    c.moveTo(17, 25);
    c.lineTo(35, 25);
    c.lineTo(33.6, 33.6);
    c.quadraticCurveTo(33.2, 35.4, 31.2, 35.4);
    c.lineTo(20.8, 35.4);
    c.quadraticCurveTo(18.8, 35.4, 18.4, 33.6);
    c.closePath();
  };
  solid(g, basket, wicker, [17, 25, 35, 35.4]);
  for (const y of [28.6, 31.8]) fillRoundRect(g, 18.4, y, 15.4, 0.9, 0.45, rgba(wicker.rim, 0.5));
  for (let i = 0; i < 4; i++) fillRoundRect(g, 20.6 + i * 3.6, 26.4, 0.9, 7.8, 0.45, rgba(wicker.rim, 0.32));
  solid(g, rr(15.8, 22.6, 20.4, 3.6, 1.8), tone('#e8b56a', '#ffd89a', '#c89048', wicker.rim), [15.8, 22.6, 36.2, 26.2], 1);
  shine(g, 20.5, 23.6, 3, 0.7, 0, 0.7);
  // an apple
  solid(g, circle(10.4, 37.2, 3.2), tone('#e8435e', '#ff8a9a', '#cc3450', '#8e2238'), [7.2, 34, 13.6, 40.4], 1);
  line(g, [[10.6, 34.4], [11.2, 32.6]], '#6f4528', 0.9);
  fillEllipse(g, 12.6, 33.2, 1.5, 0.8, '#4fb56a', -0.4);
  fillCircle(g, 9.3, 36, 0.8, rgba('#ffffff', 0.8));
}

/** A golden cup with two handles on a plinth with a gold plate. */
function trophyStand(g: G): void {
  shadow(g, 26, 13);
  const base = tone('#6a6388', '#8e88ac', '#524c6e', '#363150');
  solid(g, rr(13, 36, 22, 9, 2), base, [13, 36, 35, 45]);
  solid(g, rr(11.5, 33.6, 25, 3.6, 1.6), base, [11.5, 33.6, 36.5, 37.2], 1);
  fillRoundRect(g, 17, 38.6, 14, 3.8, 1, '#c88a1c');
  fillRoundRect(g, 17, 38.6, 14, 3.2, 1, '#ffd860');
  const stem: Path = (c) => {
    c.moveTo(21.4, 34);
    c.quadraticCurveTo(23, 30, 22.8, 26.6);
    c.lineTo(25.2, 26.6);
    c.quadraticCurveTo(25, 30, 26.6, 34);
    c.closePath();
  };
  solid(g, stem, GOLD, [21.4, 26.6, 26.6, 34], 1);
  solid(g, el(24, 28.4, 3.4, 1.7), GOLD, [20.6, 26.7, 27.4, 30.1], 1);
  for (const s of [1, -1]) {
    const handle: readonly Pt[] = [[24 - 11.6 * s, 11], [24 - 20 * s, 10.5], [24 - 9.4 * s, 22.4]];
    g.beginPath();
    g.moveTo(handle[0]![0], handle[0]![1]);
    g.bezierCurveTo(24 - 19.6 * s, 9.4, 24 - 19 * s, 21.4, handle[2]![0], handle[2]![1]);
    g.strokeStyle = GOLD.rim;
    g.lineWidth = 3.4;
    g.lineCap = 'round';
    g.stroke();
    g.strokeStyle = s > 0 ? GOLD.light : GOLD.mid;
    g.lineWidth = 1.8;
    g.stroke();
  }
  const cup: Path = (c) => {
    c.moveTo(11.4, 8);
    c.lineTo(36.6, 8);
    c.quadraticCurveTo(37, 26.4, 24, 27.2);
    c.quadraticCurveTo(11, 26.4, 11.4, 8);
    c.closePath();
  };
  solid(g, cup, GOLD, [11, 8, 37, 27.2]);
  fillEllipse(g, 24, 8.2, 12.6, 2.6, GOLD.rim);
  fillEllipse(g, 24, 8.6, 11.2, 1.9, '#d9901a');
  shine(g, 16.6, 15, 1.6, 5, 0.12, 0.75);
  // a sparkle
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, r = i % 2 ? 0.7 : 2.6;
    g.lineTo(39.5 + Math.cos(a) * r, 4.5 + Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = '#ffffff';
  g.fill();
}

/** A string of pennants hung between two posts. */
function pennantString(g: G): void {
  shadow(g, 7.8, 4.6, 1.8, 0.26);
  shadow(g, 41.8, 4.6, 1.8, 0.26);
  for (const x of [4.6, 39.4]) {
    solid(g, rr(x, 8, 4, 37, 2), WOOD, [x, 8, x + 4, 45], 1);
    solid(g, circle(x + 2, 7.4, 2.6), WOOD, [x - 0.6, 4.8, x + 4.6, 10], 1);
  }
  const P0: Pt = [6.6, 11], P1: Pt = [24, 28], P2: Pt = [41.4, 11];
  const at = (t: number): Pt => {
    const u = 1 - t;
    return [u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0], u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]];
  };
  g.beginPath();
  g.moveTo(P0[0], P0[1]);
  g.quadraticCurveTo(P1[0], P1[1], P2[0], P2[1]);
  g.strokeStyle = '#6f4528';
  g.lineWidth = 1.1;
  g.stroke();
  [PINK, YELLOW, TEAL, ORANGE, LAVENDER].forEach((c, k) => {
    const t = (k + 1) / 6, half = 0.078;
    const a = at(t - half), b = at(t + half), m = at(t);
    const tip: Pt = [m[0] + 0.4, m[1] + 10];
    solid(g, poly([a, b, tip]), tone(c), [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), tip[1]], 1);
    shine(g, (a[0] + m[0]) / 2 + 0.4, (a[1] + m[1]) / 2 + 2, 0.8, 1.6, 0.2, 0.55);
  });
}

/** A glowing yellow star on a dark post. */
function starLamp(g: G): void {
  shadow(g, 26, 8, 2.2);
  fillCircle(g, 24, 15, 14, radial(g, 24, 15, 2, 14, [[0, 'rgba(255,232,140,0.65)'], [0.55, 'rgba(255,220,110,0.26)'], [1, 'rgba(255,220,110,0)']]));
  post(g, 24, 18);
  solid(g, poly([[19.4, 24], [28.6, 24], [26.4, 27.6], [21.6, 27.6]]), PLUM, [19.4, 24, 28.6, 27.6], 1);
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 5.4 : 11.8;
    pts.push([24 + Math.cos(a) * r, 15 + Math.sin(a) * r]);
  }
  solid(g, poly(pts), tone('#ffd84a', '#fff6b0', '#f2b424', '#c87a0e'), [13, 3, 35, 26], 2.2);
  fillCircle(g, 24, 15.4, 3.2, rgba('#fffbe0', 0.75));
  shine(g, 20.4, 11.2, 2.2, 1.1, -0.6, 0.8);
}

/** A plump pink cushion with a gold button in its middle and gold tassels at its corners. */
function cosyCushion(g: G): void {
  shadow(g, 26, 20);
  const corners: readonly Pt[] = [[5, 20.6], [43, 20.6], [44.6, 43.2], [3.4, 43.2]];
  for (const [x, y] of corners) solid(g, circle(x, y + 0.6, 2), GOLD, [x - 2, y - 1.4, x + 2, y + 2.6], 0.9);
  const cushion: Path = (c) => {
    c.moveTo(6, 21.4);
    c.quadraticCurveTo(24, 17.4, 42, 21.4);
    c.quadraticCurveTo(45.6, 32, 43.6, 42.4);
    c.quadraticCurveTo(24, 46, 4.4, 42.4);
    c.quadraticCurveTo(2.4, 32, 6, 21.4);
    c.closePath();
  };
  const pink = tone('#ff86ae', '#ffc2d6', '#ea6a96', '#b23e6a');
  solid(g, cushion, pink, [4, 18, 44, 45]);
  // the piping, just inside the edge
  g.save();
  g.translate(24, 31.6);
  g.scale(0.86, 0.8);
  g.translate(-24, -31.6);
  g.beginPath();
  cushion(g);
  g.restore();
  g.strokeStyle = rgba('#ffe0ea', 0.85);
  g.lineWidth = 1;
  g.stroke();
  // the dimples drawn in to the button
  for (const [x, y] of [[13, 25.6], [35, 25.6], [36, 38.6], [12, 38.6]] as const) line(g, [[x, y], [24 + (x - 24) * 0.16, 32 + (y - 32) * 0.16]], rgba(pink.rim, 0.45), 1);
  solid(g, circle(24, 32, 2.6), GOLD, [21.4, 29.4, 26.6, 34.6], 1);
  shine(g, 12, 24.6, 4.2, 1.8, -0.25, 0.55);
}

/** A pile of three toy balls: pink and teal at the bottom, yellow on top. */
function toyBalls(g: G): void {
  shadow(g, 26, 19);
  ball(g, 14.6, 35.4, 9.2, '#ff6f8f');
  ball(g, 33.4, 35.4, 9.2, TEAL);
  ball(g, 24, 20.4, 8.8, YELLOW);
}

/** A garden bench: two honey slats for its back, a seat and dark legs. */
function gardenBench(g: G): void {
  shadow(g, 26, 21);
  const honey = tone('#e3a35c', '#f8cc90', '#c98440', '#8a5022');
  for (const x of [8, 36.4]) {
    solid(g, rr(x, 9.4, 3.6, 25, 1.6), PLUM, [x, 9.4, x + 3.6, 34.4], 1);
    fillRoundRect(g, x + 0.6, 10.4, 1, 22, 0.5, rgba('#ffffff', 0.35));
  }
  solid(g, rr(5.6, 11.4, 36.8, 5.4, 2.2), honey, [5.6, 11.4, 42.4, 16.8]);
  solid(g, rr(5.6, 19, 36.8, 5.4, 2.2), honey, [5.6, 19, 42.4, 24.4]);
  for (const x of [8, 36.4]) {
    solid(g, rr(x, 31, 3.6, 14, 1.4), PLUM, [x, 31, x + 3.6, 45], 1);
    fillRoundRect(g, x + 0.6, 34, 1, 9.6, 0.5, rgba('#ffffff', 0.35));
  }
  solid(g, rr(4.2, 27.4, 39.6, 6, 2.4), honey, [4.2, 27.4, 43.8, 33.4]);
  fillRoundRect(g, 4.6, 31.6, 38.8, 1.6, [0, 0, 2, 2], rgba(honey.rim, 0.55));
  for (const y of [12.6, 20.2, 28.6]) fillRoundRect(g, 8, y, 15, 1.1, 0.55, rgba('#ffffff', 0.6));
}

/** A round green bush with two long bunny ears and a sleepy little face. */
function bunnyBush(g: G): void {
  shadow(g, 26, 19);
  const [dark, body, light, high] = ['#2f8a5c', '#4fb56a', '#79d27a', '#b3ec97'];
  for (const [x, rot] of [[17.4, -0.24], [30.6, 0.24]] as const) {
    solid(g, el(x, 15.4, 4.4, 10.4, rot), tone(body, light, shade(body, -0.1), dark), [x - 4, 5, x + 4, 25], 1.2);
    fillEllipse(g, x + 0.2, 16.4, 2.1, 6.6, '#ffb3c8', rot);
    fillEllipse(g, x - 0.3, 14.6, 1, 3.6, '#ffd6e2', rot);
  }
  const puffs: readonly (readonly [number, number, number])[] = [[24, 33, 11.6], [13, 36, 8.2], [35, 36, 8.2], [17.6, 27.6, 8.2], [30.4, 27.6, 8.2]];
  for (const [x, y, r] of puffs) fillCircle(g, x + 0.5, y + 1.1, r + 1.1, dark);
  for (const [x, y, r] of puffs) fillCircle(g, x, y, r, body);
  for (const [x, y, r] of puffs) fillCircle(g, x - 2.2, y - 2.4, r * 0.66, light);
  for (const [x, y, r] of puffs.slice(0, 3)) fillCircle(g, x - 4, y - 4.6, r * 0.28, high);
  // the face
  for (const x of [19.8, 28.2]) {
    fillEllipse(g, x, 32.4, 1.5, 1.9, INK);
    fillCircle(g, x - 0.5, 31.7, 0.5, '#ffffff');
  }
  fillEllipse(g, 16.6, 35.6, 2.3, 1.2, 'rgba(255,111,134,0.5)');
  fillEllipse(g, 31.4, 35.6, 2.3, 1.2, 'rgba(255,111,134,0.5)');
  fillEllipse(g, 24, 35, 1.5, 1.1, '#ff7a9c');
}

const PAINTERS: Readonly<Record<string, (g: G) => void>> = {
  'flower-pot': flowerPot,
  'little-fence': littleFence,
  'hay-bale': hayBale,
  'mushroom-stool': mushroomStool,
  'lantern-post': lanternPost,
  kite,
  'pond-rock': pondRock,
  birdbath,
  'tulip-patch': tulipPatch,
  'paddling-pool': paddlingPool,
  pumpkin,
  snowman,
  'picnic-rug': picnicRug,
  'trophy-stand': trophyStand,
  'pennant-string': pennantString,
  'star-lamp': starLamp,
  'cosy-cushion': cosyCushion,
  'toy-balls': toyBalls,
  'garden-bench': gardenBench,
  'bunny-bush': bunnyBush,
};

/** The painter for a DECOR id, or undefined for an id not in DECOR. */
function painterOf(id: number): ((g: G) => void) | undefined {
  const def = DECOR.find((d) => d.id === id);
  return def ? PAINTERS[def.key] : undefined;
}

/** Paints piece `id` into its DECOR_ART square, top-left at the origin, standing on the bottom edge. An id not in DECOR paints nothing. */
export function paintSoftDecor(g: G, id: number): void {
  const paint = painterOf(id);
  if (!paint) return;
  g.save();
  paint(g);
  g.restore();
}

/**
 * Draws piece `id` filling a `size` square with its top-left at (x, y): one cached picture per piece, size and density,
 * painted at that size and density and blitted unscaled on a device pixel. `density` is the canvas's backing px per
 * canvas px. Without a picture (no 2D context to make one), paints straight onto `ctx`. An id not in DECOR draws nothing.
 */
export function drawSoftDecor(ctx: G, id: number, x: number, y: number, size: number, density: number): void {
  if (!painterOf(id)) return;
  const paint = (g: G): void => {
    g.scale(size / DECOR_ART, size / DECOR_ART);
    paintSoftDecor(g, id);
  };
  const pic = picture(`decor:${id}:${size}`, size, size, paint, density);
  if (pic) {
    ctx.drawImage(pic, Math.round(x * density) / density, Math.round(y * density) / density, pic.width / density, pic.height / density);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  paint(ctx);
  ctx.restore();
}
