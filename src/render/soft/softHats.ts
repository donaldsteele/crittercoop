import type { Stage } from '../../core/types';
import { PALETTE, getHat } from '../../data';
import type { HatSpot } from '../../data';
import { HOP_RISE } from '../habits';
import { ADULT_SIZE, BABY_SIZE, FRAME_ORDER } from '../sprites';
import type { FrameKey } from '../sprites';
import { mix, radial, rgba } from './softKit';
import { clipToBody, leafPath, moved, oval, patch, tone, union, type Lit, type Path, type Pt, type Tone } from './softPet';
import { canvasDensityOf, drawBox } from './softPetDraw';
import { SOFT_SPECIES } from './pets';
import type { SoftSpecies } from './softPet';

// Art, not frozen, never in a save: the 22 hats in the soft style (soft art, phase 2), redrawn by hand from the old
// cells (art/sprites/hats.txt and hats-adult.txt): each is the same thing in the same main colours (the old cells'
// HAT_COLORS: plum, rose, gold, teal, cream, lavender, dusk and sand), drawn as the pets are drawn: soft rounded parts,
// no outlines (an edge in a darker shade of the part's own colour, to its lower right), lit from the top left, a sheen.
//
// A hat is drawn in its own units, 100 being the width of the head (or neck) it fits. A head hat's origin is the middle
// of its bottom edge, where it sits on top of the head, and it rises above it (y < 0); a neck item's origin is the
// middle of its top edge, under the chin, and it hangs below it (y > 0). On a pet it goes where the species' anchor
// says (SOFT_SPECIES[key].anchor), moving with the pose. Its width follows the idle anchor's, damped toward the
// stage's usual head (or neck), so one hat looks like the same thing on a narrow head and a wide one; it is the same in
// every frame, and kept to the room over the pet's box in all of them (a head hat rises at most SOFT_HAT_RISE layout px
// above it where the pet may hop; a neck item stays above the feet). A head hat reaches at most DIP below its origin and
// a neck item at most TUCK above it, so neither covers the eyes or the mouth. Hats are drawn over the whole pet (ears,
// horns, crests and flames show round them), as the old ones were; a mirrored pet's hat is the same picture mirrored.

type G = CanvasRenderingContext2D;

const PLUM = PALETTE[0]!, CREAM = PALETTE[2]!, SAND = PALETTE[3]!, ROSE = PALETTE[5]!, GOLD = PALETTE[7]!;
const TEAL = PALETTE[9]!, LAVENDER = PALETTE[13]!, DUSK = PALETTE[14]!;
/** The deep shades the gold and sand parts turn to on their shaded side (deeper than tone's, so the metal and straw read). */
const GOLD_DEEP = '#c98a1e', SAND_DEEP = '#c9a979';

/** One soft hat: where it is worn, the box (x0, y0, x1, y1, in its units) its paint stays inside, and its paint. */
export interface SoftHatArt {
  spot: HatSpot;
  box: readonly [number, number, number, number];
  paint(g: G): void;
}

// ---------- drawing helpers ----------

/** How far a part's own-colour edge shows below and to the right of it, in hat units (a pet's edge, on a head 36 wide). */
const EDGE: Pt = [3, 4.4];

const lit = (x: number, y: number, r: number): Lit => ({ x, y, r });

function fillPath(g: G, path: Path, fill: string | CanvasGradient): void {
  g.beginPath();
  path(g);
  g.fillStyle = fill;
  g.fill();
}

/** A tone with a thin edge all the way round, `ring` (a darker shade of its own colour), as well as its lower-right rim. */
type Ringed = Tone & { ring: string };
/** How wide a ringed part's edge is, in hat units. */
const RING = 2.6;
/**
 * The tone of a pale part (cream or sand): deepened on its shaded side and its rim, and ringed all round in its own
 * deeper shade, so its shape still reads on the cream panels its icon is shown on (the hat picker, the Journal's
 * titles, the festival stall) and on a pale pet. A silhouette's tone stays flat.
 */
function pale(c: string): Tone | Ringed {
  const t = tone(c);
  if (t.rim === t.base) return t;
  return { ...t, shade: mix(c, SAND_DEEP, 0.45), rim: mix(SAND, SAND_DEEP, 0.9), ring: mix(c, SAND_DEEP, 0.62) };
}

/** A part standing out from what is behind it: its own-colour edge to the lower right, then itself lit from `l`; `deep` darkens its shaded side. */
function part(g: G, shape: Path, c: Tone | Ringed, l: Lit, deep?: string): void {
  if ('ring' in c) for (let i = 0; i < 8; i++) fillPath(g, moved(shape, RING * Math.cos((i * Math.PI) / 4), RING * Math.sin((i * Math.PI) / 4)), c.ring);
  fillPath(g, moved(shape, EDGE[0], EDGE[1]), c.rim);
  fillPath(g, shape, radial(g, l.x, l.y, 0, l.r, [[0, c.lit], [0.5, c.base], [1, deep ?? c.shade]]));
}

/** A marking lying on `inside` (a band, a panel): no edge of its own, lit as the part it lies on. */
function on(g: G, inside: Path, shape: Path, c: Tone, l: Lit): void {
  clipToBody(g, inside, () => patch(g, shape, c, l));
}

/** The soft sheen where the light catches a part, an oval tipped toward the top left; kept to the part. */
function sheen(g: G, inside: Path, colour: string, x: number, y: number, rx: number, ry: number, a = 0.38): void {
  clipToBody(g, inside, () => fillPath(g, oval(x, y, rx, ry, -0.5), rgba(mix(colour, '#ffffff', 0.75), a)));
}

/** A small bright glint. */
const glint = (g: G, x: number, y: number, r: number): void => fillPath(g, oval(x, y, r, r * 0.9), rgba(mix(CREAM, '#ffffff', 0.6), 0.9));

/** `n` + 1 points along the curve from `a` pulled toward `c` to `b`. */
function curve(a: Pt, c: Pt, b: Pt, n = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n, u = 1 - s;
    out.push([u * u * a[0] + 2 * u * s * c[0] + s * s * b[0], u * u * a[1] + 2 * u * s * c[1] + s * s * b[1]]);
  }
  return out;
}

/** A closed shape through `pts` (wound either way) with each corner rounded by up to `r`. */
const rounded = (pts: readonly Pt[], r: number): Path => (g) => {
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

/**
 * A band across from x0 to x1 between `top` and `bottom` (at its ends), both edges sagging `sag` in the middle as a
 * ring round a head or a neck does seen from a little above; its ends rounded by `r`.
 */
const band = (x0: number, x1: number, top: number, bottom: number, sag: number, r = 4): Path => {
  const m = (x0 + x1) / 2;
  return rounded([...curve([x0, top], [m, top + 2 * sag], [x1, top]), ...curve([x1, bottom], [m, bottom + 2 * sag], [x0, bottom])], r);
};

/** A soft tube along the curve from `a` pulled toward `c` to `b`, `w0` thick at `a` and `w1` at `b`, round at both ends: a stalk, a stem. */
function tube(a: Pt, c: Pt, b: Pt, w0: number, w1 = w0): Path {
  const pts = curve(a, c, b, 10);
  const left: Pt[] = [], right: Pt[] = [];
  pts.forEach((p, i) => {
    const q = pts[Math.min(i + 1, pts.length - 1)]!, o = pts[Math.max(i - 1, 0)]!;
    const tx = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tx, ty) || 1, w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
    left.push([p[0] - (ty / l) * w, p[1] + (tx / l) * w]);
    right.push([p[0] + (ty / l) * w, p[1] - (tx / l) * w]);
  });
  return union(rounded([...left, ...right.reverse()], 2), oval(a[0], a[1], w0 / 2, w0 / 2), oval(b[0], b[1], w1 / 2, w1 / 2));
}

/** A fluffy ball (a pompom, a bobble) about (x, y), `r` across, its rim in soft bumps. */
function fluff(x: number, y: number, r: number, n = 9): Path {
  const pts: Pt[] = [];
  for (let i = 0; i < 2 * n; i++) {
    const a = (i / (2 * n)) * Math.PI * 2, k = i % 2 ? 0.86 : 1.06;
    pts.push([x + Math.cos(a) * r * k, y + Math.sin(a) * r * k]);
  }
  return rounded(pts, r * 0.3);
}

/** A star of `n` points about (x, y), from `r1` (the points) to `r0` (between them), turned `a` from upright; its points rounded `round`. */
function star(x: number, y: number, n: number, r1: number, r0: number, a = 0, round = 2.5): Path {
  const pts: Pt[] = [];
  for (let i = 0; i < 2 * n; i++) {
    const t = a + (i / (2 * n)) * Math.PI * 2, r = i % 2 ? r0 : r1;
    pts.push([x + Math.sin(t) * r, y - Math.cos(t) * r]);
  }
  return rounded(pts, round);
}

/** A flower of `n` round petals about (x, y), `r` from its middle to the petals' tips, turned `a`. */
function petals(x: number, y: number, n: number, r: number, a = 0, fat = 0.7): Path {
  return union(...Array.from({ length: n }, (_, i) => {
    const t = a + (i / n) * Math.PI * 2, d = r * 0.52;
    return oval(x + Math.sin(t) * d, y - Math.cos(t) * d, r * 0.5 * fat, r * 0.5, t);
  }));
}

/** A crescent: the disc about `o` (radius R) less the disc about `i` (radius r), which must cut through it. */
const crescent = (o: Pt, R: number, i: Pt, r: number): Path => (g) => {
  const dx = i[0] - o[0], dy = i[1] - o[1], d = Math.hypot(dx, dy);
  const base = Math.atan2(dy, dx);
  const a = Math.acos((d * d + R * R - r * r) / (2 * d * R)); // half the outer arc the inner disc cuts away
  const b = Math.acos((d * d + r * r - R * R) / (2 * d * r)); // half the inner arc inside the outer disc
  g.moveTo(o[0] + R * Math.cos(base + a), o[1] + R * Math.sin(base + a));
  g.arc(o[0], o[1], R, base + a, base - a + Math.PI * 2);
  g.arc(i[0], i[1], r, base + Math.PI + b, base + Math.PI - b, true);
  g.closePath();
};

/**
 * A dome (a cap's crown): its foot `half` either side of the middle at y = `base`, its top at `top`, its sides
 * swelling out past the foot and round over the shoulders (`shoulder` from the middle) at control height `ctrl`; the
 * foot sags `sag` in the middle, as a cap's edge round a head does.
 */
const dome = (half: number, base: number, top: number, shoulder: number, ctrl: number, sag: number): Path => (g) => {
  g.moveTo(-half, base);
  g.bezierCurveTo(-(half + 2), ctrl, -shoulder, top, 0, top);
  g.bezierCurveTo(shoulder, top, half + 2, ctrl, half, base);
  g.quadraticCurveTo(0, base + sag, -half, base);
  g.closePath();
};

/** A heart, its point at the bottom: `w` across, its top at `top`, its point at `bottom`. */
const heart = (x: number, top: number, bottom: number, w: number): Path => (g) => {
  const h = bottom - top, r = w / 2;
  g.moveTo(x, bottom);
  g.bezierCurveTo(x - r * 0.9, top + h * 0.62, x - r * 1.05, top + h * 0.12, x - r * 0.5, top);
  g.bezierCurveTo(x - r * 0.18, top - h * 0.05, x, top + h * 0.12, x, top + h * 0.2);
  g.bezierCurveTo(x, top + h * 0.12, x + r * 0.18, top - h * 0.05, x + r * 0.5, top);
  g.bezierCurveTo(x + r * 1.05, top + h * 0.12, x + r * 0.9, top + h * 0.62, x, bottom);
  g.closePath();
};

/** The part of `shape` lower than the curve from `edge` at x = ±w to `mid` at x = 0: a brim's near half, over a crown's foot. */
const below = (w: number, edge: number, mid: number): Path => (g) => {
  g.moveTo(-w, edge);
  g.quadraticCurveTo(0, 2 * mid - edge, w, edge);
  g.lineTo(w, edge + 60);
  g.lineTo(-w, edge + 60);
  g.closePath();
};

/** A brim (an oval seen from a little above), then its crown standing in it, then the brim's near lip over the crown's foot. */
function brimmed(g: G, brim: readonly [number, number, number, number], crown: Path, paintCrown: () => void, c: Tone): void {
  const [cx, cy, rx, ry] = brim;
  const shape = oval(cx, cy, rx, ry);
  part(g, shape, c, lit(cx - rx * 0.4, cy - ry, rx * 1.3));
  // the crown's shadow on the brim, to its lower right
  clipToBody(g, shape, () => fillPath(g, moved(crown, 5, 3), rgba(c.rim, 0.45)));
  paintCrown();
  clipToBody(g, shape, () => clipToBody(g, below(rx + 4, cy - 1, cy + ry * 0.5), () => {
    patch(g, shape, c, lit(cx - rx * 0.4, cy, rx * 1.2));
  }));
}

// ---------- the hats ----------

/** The Party Hat: a rose cone with a gold stripe and a teal band at its foot, a cream pompom on its tip. */
const PARTY_CONE: Path = (g) => {
  g.moveTo(-38, -3);
  g.quadraticCurveTo(0, 6, 38, -3);
  g.quadraticCurveTo(19, -28, 5, -50);
  g.quadraticCurveTo(0, -56, -5, -50);
  g.quadraticCurveTo(-19, -28, -38, -3);
  g.closePath();
};
const PARTY: SoftHatArt = {
  spot: 'head',
  box: [-38.5, -68, 41.5, 6],
  paint(g) {
    const l = lit(-16, -38, 58);
    part(g, PARTY_CONE, tone(ROSE), l);
    on(g, PARTY_CONE, band(-60, 60, -18, 12, 2.5, 0), tone(TEAL), lit(-22, -16, 50));
    on(g, PARTY_CONE, band(-60, 60, -36, -27, 2, 0), tone(GOLD), lit(-14, -36, 34));
    sheen(g, PARTY_CONE, ROSE, -11, -30, 5, 16, 0.32);
    const pom = fluff(0, -57, 11);
    part(g, pom, tone(CREAM), lit(-4, -63, 16));
    glint(g, -4, -61, 2.6);
  },
};

/**
 * The Daisy Clip: a cream daisy with a small gold heart, sitting on top of the head: eight slim petals with gaps between
 * them, one straight up, as the old cell's flower was a cross of four; the heart only lightly glossed.
 */
const DAISY_PETALS = petals(0, -25, 8, 26, 0, 0.46);
const DAISY: SoftHatArt = {
  spot: 'head',
  box: [-29.5, -54.5, 30, 6],
  paint(g) {
    part(g, DAISY_PETALS, pale(CREAM), lit(-10, -36, 36));
    // the petals' roots shaded where they meet round the heart
    clipToBody(g, DAISY_PETALS, () => fillPath(g, oval(0, -25, 10, 10), rgba(SAND, 0.6)));
    const heartOf = oval(0, -25, 6.6, 6.3);
    part(g, heartOf, tone(GOLD), lit(-2, -27.5, 8), mix(GOLD, GOLD_DEEP, 0.4));
    glint(g, -2.2, -27.4, 1.3);
  },
};

/** The Bandana (neck): a rose kerchief with cream spots, tied round the neck, its point hanging down the chest. */
const BANDANA_BAND = band(-52, 52, -3, 10, 3, 6);
const BANDANA_POINT = rounded([[-40, 2], [40, 2], [6, 46], [0, 50], [-6, 46]], 6);
const BANDANA: SoftHatArt = {
  spot: 'neck',
  box: [-52.5, -2.5, 55.5, 53.5],
  paint(g) {
    const c = tone(ROSE);
    part(g, BANDANA_POINT, c, lit(-14, 8, 50));
    // the fold where the point hangs from the band
    clipToBody(g, BANDANA_POINT, () => fillPath(g, band(-50, 50, 8, 15, 3, 0), rgba(c.rim, 0.35)));
    part(g, BANDANA_BAND, c, lit(-30, -2, 70));
    const spots = union(...([[-36, 3], [-12, 6], [14, 6], [38, 3], [-14, 22], [12, 22], [0, 36]] as const).map(([x, y]) => oval(x, y, 3.6, 3.4)));
    clipToBody(g, union(BANDANA_BAND, BANDANA_POINT), () => fillPath(g, spots, CREAM));
    sheen(g, BANDANA_BAND, ROSE, -28, 0, 14, 3, 0.3);
  },
};

/** The Top Hat: a tall dusk crown with a rose band, standing in its brim; a lavender shine down its side. */
const TOP_CROWN = rounded([...curve([-28, -4], [0, 1], [28, -4], 4), [31, -58], [-31, -58]], 5);
const TOP_LID = oval(0, -57, 30, 5);
const TOP: SoftHatArt = {
  spot: 'head',
  box: [-52.5, -58.5, 55.5, 7],
  paint(g) {
    const c = tone(DUSK);
    brimmed(g, [0, -5, 52, 7.5], TOP_CROWN, () => {
      part(g, TOP_CROWN, c, lit(-18, -46, 64));
      on(g, TOP_CROWN, band(-40, 40, -24, -13, 1.5, 0), tone(ROSE), lit(-16, -22, 40));
      clipToBody(g, TOP_CROWN, () => fillPath(g, TOP_LID, mix(DUSK, LAVENDER, 0.32)));
      // the old cell's lavender shine: a soft lavender stripe down the lit side of the crown, a sheen on it
      on(g, TOP_CROWN, rounded([[-23, -52], [-15, -52], [-17, -27], [-25, -27]], 3.5), tone(LAVENDER), lit(-22, -48, 26));
      sheen(g, TOP_CROWN, LAVENDER, -20, -42, 3, 10, 0.5);
    }, c);
  },
};

/** The Nightcap: a floppy lavender cap on a cream band, its tip flopping over to the left with a cream pompom. */
const NIGHT_BAND = band(-48, 48, -14, 0, 3, 6);
const NIGHT_CAP: Path = (g) => {
  g.moveTo(-44, -10);
  g.bezierCurveTo(-46, -30, -38, -44, -26, -50); // up the left side
  g.bezierCurveTo(-34, -48, -42, -46, -48, -43); // under the tip, flopping left
  g.quadraticCurveTo(-52, -48, -46, -53);
  g.bezierCurveTo(-36, -60, -16, -64, 4, -62); // over the top of the tip
  g.bezierCurveTo(30, -60, 46, -40, 44, -10); // down the full right side
  g.quadraticCurveTo(0, -4, -44, -10);
  g.closePath();
};
const NIGHTCAP: SoftHatArt = {
  spot: 'head',
  box: [-59.5, -63, 51.5, 7.5],
  paint(g) {
    part(g, NIGHT_CAP, tone(LAVENDER), lit(-14, -52, 66), mix(LAVENDER, DUSK, 0.55));
    // a soft fold where the tip flops over
    clipToBody(g, NIGHT_CAP, () => fillPath(g, oval(-26, -47, 16, 4, -0.25), rgba(DUSK, 0.32)));
    sheen(g, NIGHT_CAP, LAVENDER, -10, -54, 14, 4, 0.42);
    part(g, NIGHT_BAND, tone(CREAM), lit(-30, -14, 70), mix(CREAM, SAND, 0.95));
    const pom = fluff(-50, -48, 10);
    part(g, pom, tone(CREAM), lit(-54, -53, 14));
    glint(g, -53.5, -51.5, 2.2);
  },
};

/** The Little Crown: gold, three points each tipped with a ball, a rose gem on its front, a pale sand band at its foot. */
const CROWN_BODY = rounded([...curve([38, -2], [0, 5], [-38, -2], 4), [-40, -42], [-21, -25], [0, -48], [21, -25], [40, -42]], 4);
const CROWN: SoftHatArt = {
  spot: 'head',
  box: [-45.5, -55.5, 48.5, 6],
  paint(g) {
    const c = tone(GOLD);
    for (const [x, y] of [[-40, -44], [0, -50], [40, -44]] as const) part(g, oval(x, y, 5, 5), c, lit(x - 2, y - 3, 7));
    part(g, CROWN_BODY, c, lit(-14, -34, 58), mix(GOLD, GOLD_DEEP, 0.5));
    on(g, CROWN_BODY, band(-60, 60, -11, 12, 2, 0), tone(SAND), lit(-20, -9, 50));
    sheen(g, CROWN_BODY, GOLD, -26, -24, 4, 11, 0.55);
    const gem = oval(0, -22, 6.6, 7.4);
    part(g, gem, tone(ROSE), lit(-2, -26, 9));
    glint(g, -2.2, -24.6, 1.9);
  },
};

/** The Chef's Hat: a tall cream puff of three soft lobes over a cream band. */
const CHEF_PUFF = union(oval(-26, -38, 21, 18), oval(0, -47, 24, 21), oval(26, -38, 21, 18), oval(0, -30, 38, 12));
const CHEF_BAND = rounded([...curve([34, -1], [0, 5], [-34, -1], 4), [-35, -24], ...curve([-35, -24], [0, -20], [35, -24], 4).slice(1)], 4);
const CHEF: SoftHatArt = {
  spot: 'head',
  box: [-50, -71, 50, 6.5],
  paint(g) {
    const c = pale(CREAM);
    part(g, CHEF_PUFF, c, lit(-20, -58, 60));
    // soft creases between the lobes
    clipToBody(g, CHEF_PUFF, () => fillPath(g, union(oval(-13, -34, 3, 12, 0.35), oval(13, -34, 3, 12, -0.35)), rgba(SAND, 0.8)));
    sheen(g, CHEF_PUFF, CREAM, -18, -50, 10, 6, 0.6);
    part(g, CHEF_BAND, c, lit(-20, -22, 50));
    clipToBody(g, CHEF_BAND, () => fillPath(g, union(...[-17, 0, 17].map((x) => oval(x, -11, 1.6, 9))), rgba(SAND, 0.9)));
  },
};

/** The Explorer's Hat: a sand pith helmet, its round crown banded in dusk, standing in a broad brim. */
const EXPLORER_CROWN = dome(32, -5, -50, 20, -36, 5);
const EXPLORER: SoftHatArt = {
  spot: 'head',
  box: [-63, -55.5, 63, 8.5],
  paint(g) {
    const c = pale(SAND);
    brimmed(g, [0, -5, 60, 9], EXPLORER_CROWN, () => {
      part(g, EXPLORER_CROWN, c, lit(-14, -42, 58), mix(SAND, SAND_DEEP, 0.6));
      on(g, EXPLORER_CROWN, band(-40, 40, -20, -9, 1.5, 0), tone(DUSK), lit(-18, -18, 44));
      sheen(g, EXPLORER_CROWN, CREAM, -14, -38, 11, 6, 0.7);
      // a little button on top
      part(g, oval(0, -50, 4, 2.6), c, lit(-1, -52, 5));
    }, c);
  },
};

/** The Big Bow: two big rose loops either side of a round knot, two short tails, cream shine on the loops. */
const BOW_LOOPS = union(
  rounded([[-6, -34], [-46, -54], [-58, -46], [-60, -18], [-50, -8], [-6, -22]], 9),
  rounded([[6, -34], [46, -54], [58, -46], [60, -18], [50, -8], [6, -22]], 9),
);
const BOW_TAILS = union(rounded([[-6, -26], [3, -24], [-12, 2], [-16, -3], [-22, 2]], 2.5), rounded([[6, -26], [-3, -24], [12, 2], [16, -3], [22, 2]], 2.5));
const BOW_KNOT = rounded([[-10, -38], [10, -38], [10, -18], [-10, -18]], 6);
const BIG_BOW: SoftHatArt = {
  spot: 'head',
  box: [-59.5, -52, 62.5, 5.5],
  paint(g) {
    const c = tone(ROSE);
    part(g, BOW_TAILS, c, lit(-10, -24, 30));
    part(g, BOW_LOOPS, c, lit(-34, -48, 80), mix(ROSE, PLUM, 0.22));
    // the folds running into the knot
    clipToBody(g, BOW_LOOPS, () => fillPath(g, union(oval(-14, -28, 14, 4, 0.12), oval(14, -28, 14, 4, -0.12)), rgba(c.rim, 0.42)));
    sheen(g, BOW_LOOPS, CREAM, -44, -42, 8, 5, 0.6);
    sheen(g, BOW_LOOPS, CREAM, 38, -44, 6, 4, 0.45);
    part(g, BOW_KNOT, c, lit(-4, -34, 16));
    glint(g, -4, -33, 2);
  },
};

/** The Snug Scarf (neck): a chunky teal and cream striped scarf wrapped round the neck, one end hanging down on the right, its tip cream. */
const SCARF_WRAP = band(-54, 54, -4, 16, 4, 8);
const SCARF_END = rounded([[22, 8], [36, 8], [39, 43], [24, 45]], 4);
const SCARF: SoftHatArt = {
  spot: 'neck',
  box: [-54.5, -3.5, 57.5, 49],
  paint(g) {
    const c = tone(TEAL), stripe = tone(CREAM);
    part(g, SCARF_END, c, lit(26, 14, 44));
    on(g, SCARF_END, union(...[20, 29.5, 39].map((y) => band(10, 50, y, y + 6, 0.5, 0))), stripe, lit(26, 24, 40));
    part(g, SCARF_WRAP, c, lit(-30, -2, 80));
    const stripes = union(...[-40, -20, 0, 20, 40].map((x) => rounded([[x - 4, -10], [x + 4, -10], [x + 5, 30], [x - 3, 30]], 1)));
    on(g, SCARF_WRAP, stripes, stripe, lit(-24, 0, 70));
    // the soft fold where the end comes out from under the wrap
    clipToBody(g, SCARF_END, () => fillPath(g, oval(30, 16, 12, 4), rgba(c.rim, 0.4)));
    sheen(g, SCARF_WRAP, TEAL, -30, 1, 16, 3.4, 0.34);
  },
};

/** The Bow Tie (neck): two lavender wings either side of a dusk knot. */
const TIE_WINGS = union(
  rounded([[-6, 8], [-36, -1], [-41, 13], [-36, 28], [-6, 18]], 6),
  rounded([[6, 8], [36, -1], [41, 13], [36, 28], [6, 18]], 6),
);
const TIE_KNOT = rounded([[-7, 4], [7, 4], [7, 22], [-7, 22]], 4);
const BOW_TIE: SoftHatArt = {
  spot: 'neck',
  box: [-40.5, 0, 43.5, 31],
  paint(g) {
    const c = tone(LAVENDER);
    part(g, TIE_WINGS, c, lit(-26, 4, 60), mix(LAVENDER, DUSK, 0.6));
    clipToBody(g, TIE_WINGS, () => fillPath(g, union(oval(-12, 13, 8, 2.4, 0.2), oval(12, 13, 8, 2.4, -0.2)), rgba(DUSK, 0.4)));
    sheen(g, TIE_WINGS, LAVENDER, -30, 6, 6, 3.5, 0.5);
    part(g, TIE_KNOT, tone(DUSK), lit(-3, 7, 14));
  },
};

/** The Star Hat: a squat lavender cone, a big gold star sitting on its top. */
const STAR_HAT = rounded([...curve([42, -2], [0, 5], [-42, -2], 4), [-13, -33], [13, -33]], 7);
const STAR_STAR = star(0, -49, 5, 20, 9.5, 0.12, 3);
const STAR_HAT_ART: SoftHatArt = {
  spot: 'head',
  box: [-39.5, -68, 42.5, 6],
  paint(g) {
    part(g, STAR_HAT, tone(LAVENDER), lit(-16, -24, 52), mix(LAVENDER, DUSK, 0.55));
    sheen(g, STAR_HAT, LAVENDER, -16, -16, 5, 11, 0.45);
    part(g, STAR_STAR, tone(GOLD), lit(-6, -56, 26), mix(GOLD, GOLD_DEEP, 0.45));
    glint(g, -5, -55, 2.4);
  },
};

/** The Cherry Clip: two rose cherries on teal stems arching over to meet at a leaf. */
const CHERRY_STEMS = union(tube([-21, -28], [-14, -60], [1, -56], 4.4, 4), tube([21, -28], [12, -58], [1, -56], 4.4, 4));
const CHERRY_LEAF = leafPath([1, -56], [24, -63], 11, -0.12);
const CHERRY: SoftHatArt = {
  spot: 'head',
  box: [-37, -66.5, 40, 3.5],
  paint(g) {
    const stem = tone(TEAL);
    part(g, CHERRY_STEMS, stem, lit(-6, -58, 34));
    part(g, CHERRY_LEAF, stem, lit(6, -64, 22));
    for (const x of [-21, 21]) {
      const one = oval(x, -16, 15.5, 15);
      part(g, one, tone(ROSE), lit(x - 6, -22, 22), mix(ROSE, PLUM, 0.2));
      sheen(g, one, CREAM, x - 7, -21, 4.4, 3, 0.55);
      glint(g, x - 7, -22, 2.2);
    }
  },
};

/** The Acorn Cap: a round cap scaled in dusk and sand, with a little dusk stalk, on a pale rim. */
const ACORN_CAP = dome(48, -9, -44, 28, -32, 6);
const ACORN_RIM = band(-50, 50, -13, 0, 3, 6);
const ACORN_STALK = tube([0, -40], [2, -52], [7, -58], 7, 5);
const ACORN_SCALES: Path = union(...[-13, -25, -37].flatMap((y, row) => {
  const step = 15;
  return Array.from({ length: 7 - row }, (_, i) => (i - (6 - row) / 2) * step).map((x) => rounded([[x, y - 6.5], [x + 6.5, y], [x, y + 6.5], [x - 6.5, y]], 2.2));
}));
const ACORN: SoftHatArt = {
  spot: 'head',
  box: [-50.5, -61, 53.5, 7.5],
  paint(g) {
    part(g, ACORN_STALK, tone(DUSK), lit(0, -56, 12));
    part(g, ACORN_CAP, tone(SAND), lit(-16, -38, 60), mix(SAND, DUSK, 0.35));
    clipToBody(g, ACORN_CAP, () => fillPath(g, ACORN_SCALES, rgba(DUSK, 0.78)));
    sheen(g, ACORN_CAP, CREAM, -20, -32, 12, 5, 0.5);
    part(g, ACORN_RIM, tone(CREAM), lit(-30, -12, 70), mix(CREAM, SAND, 1));
  },
};

/** The Rosette (neck): a gold rosette with a sand ring and a cream heart, on a rose ribbon, two rose tails below. */
const ROSETTE_RIBBON = band(-52, 52, -2, 10, 3, 5);
const ROSETTE_TAILS = union(rounded([[-9, 22], [1, 24], [-8, 52], [-12, 47], [-18, 51]], 2.5), rounded([[9, 22], [-1, 24], [8, 52], [12, 47], [18, 51]], 2.5));
const ROSETTE_DISC = fluff(0, 14, 18, 10);
const ROSETTE: SoftHatArt = {
  spot: 'neck',
  box: [-52.5, -3.5, 55.5, 55.5],
  paint(g) {
    const rose = tone(ROSE);
    part(g, ROSETTE_TAILS, rose, lit(-8, 26, 30));
    part(g, ROSETTE_RIBBON, rose, lit(-30, -2, 70));
    sheen(g, ROSETTE_RIBBON, ROSE, -30, 1, 12, 2.6, 0.3);
    part(g, ROSETTE_DISC, tone(GOLD), lit(-6, 8, 24), mix(GOLD, GOLD_DEEP, 0.45));
    const ring = oval(0, 14, 11.5, 11);
    patch(g, ring, tone(SAND), lit(-4, 10, 14));
    patch(g, oval(0, 14, 6.4, 6.2), tone(CREAM), lit(-2, 12, 8));
    glint(g, -5, 7.6, 1.8);
  },
};

/** The Propeller Cap: a round cap, rose with teal side panels, a gold propeller on a little dark stalk. */
const PROP_CAP = dome(46, -3, -43, 28, -30, 8);
const PROP_PANELS: Path = union(
  (g) => { g.moveTo(-60, 10); g.lineTo(-60, -60); g.lineTo(-6, -60); g.quadraticCurveTo(-22, -26, -16, 10); g.closePath(); },
  (g) => { g.moveTo(60, 10); g.lineTo(60, -60); g.lineTo(6, -60); g.quadraticCurveTo(22, -26, 16, 10); g.closePath(); },
);
const PROP_BLADES = union(oval(-23, -56, 21, 5.6, -0.08), oval(23, -56, 21, 5.6, -0.08));
const PROPELLER: SoftHatArt = {
  spot: 'head',
  box: [-46.5, -62, 49.5, 5.5],
  paint(g) {
    part(g, tube([0, -40], [0, -47], [0, -53], 5, 4.4), tone(DUSK), lit(-1, -52, 10));
    part(g, PROP_CAP, tone(ROSE), lit(-14, -36, 58));
    on(g, PROP_CAP, PROP_PANELS, tone(TEAL), lit(-20, -34, 62));
    sheen(g, PROP_CAP, CREAM, -18, -30, 10, 5, 0.42);
    part(g, PROP_BLADES, tone(GOLD), lit(-26, -59, 50), mix(GOLD, GOLD_DEEP, 0.45));
    part(g, oval(0, -56, 4.6, 4.2), tone(DUSK), lit(-1, -58, 6));
  },
};

/** The Flower Crown: a teal wreath of leaves round the head, cream daisies either side and a rose flower in the middle. */
const WREATH = band(-50, 50, -12, 0, 3, 6);
const WREATH_LEAVES = union(
  leafPath([-44, -8], [-56, -20], 9, 0.1), leafPath([-17, -6], [-14, -21], 8, -0.1),
  leafPath([17, -6], [14, -21], 8, 0.1), leafPath([44, -8], [56, -20], 9, -0.1),
);
const FLOWER_CROWN: SoftHatArt = {
  spot: 'head',
  box: [-56.5, -47.5, 59.5, 7.5],
  paint(g) {
    const leafy = tone(TEAL);
    part(g, WREATH_LEAVES, leafy, lit(-20, -18, 70));
    part(g, WREATH, leafy, lit(-30, -12, 70));
    // the flowers sit on the wreath, none hanging below it onto the brow
    for (const [x, y, r, colour, a] of [[-31, -19, 20, CREAM, 0.3], [31, -19, 20, CREAM, -0.1], [0, -23, 24, ROSE, 0]] as const) {
      const flower = petals(x, y, 5, r, a, 0.92);
      part(g, flower, tone(colour), lit(x - 6, y - 8, r * 0.8), colour === CREAM ? mix(CREAM, SAND, 1) : undefined);
      const middle = oval(x, y, r * 0.22, r * 0.21);
      part(g, middle, tone(GOLD), lit(x - 1.4, y - 1.6, r * 0.3));
    }
  },
};

/** The Heart Locket (neck): a fine gold chain round the neck, a rose heart hanging from it. */
const LOCKET_CHAIN = union(...curve([-46, -1], [0, 15], [46, -1], 12).map(([x, y]) => oval(x, y, 3.3, 3)));
const LOCKET_HEART = heart(0, 15, 44, 34);
const LOCKET: SoftHatArt = {
  spot: 'neck',
  box: [-49.5, -4.5, 52.5, 48.5],
  paint(g) {
    const gold = tone(GOLD);
    part(g, LOCKET_CHAIN, gold, lit(-30, -2, 80));
    part(g, oval(0, 12, 3.6, 3.6), gold, lit(-1, 10, 5));
    part(g, LOCKET_HEART, tone(ROSE), lit(-7, 20, 30), mix(ROSE, PLUM, 0.2));
    sheen(g, LOCKET_HEART, CREAM, -8, 21, 5, 3, 0.65);
    glint(g, -8, 21, 2.2);
  },
};

/** The Sun Hat: a broad floppy sand brim, a low flat crown with a rose band. */
const SUN_CROWN = rounded([...curve([-27, -6], [0, -1], [27, -6], 4), [29, -36], [-29, -36]], 9);
const SUN: SoftHatArt = {
  spot: 'head',
  box: [-71, -39, 71, 9],
  paint(g) {
    const c = pale(SAND);
    brimmed(g, [0, -6, 68, 10.5], SUN_CROWN, () => {
      part(g, SUN_CROWN, c, lit(-14, -34, 48), mix(SAND, SAND_DEEP, 0.5));
      on(g, SUN_CROWN, band(-40, 40, -18, -8, 1.5, 0), tone(ROSE), lit(-16, -16, 40));
      sheen(g, SUN_CROWN, CREAM, -14, -30, 11, 5, 0.7);
    }, c);
  },
};

/** The Moon Clip: a gold crescent moon and a lavender four-point sparkle beside it. */
const MOON = crescent([-11, -26], 24, [0, -32], 19.5);
const SPARKLE = star(29, -24, 4, 16, 4.6, 0, 1.6);
const MOON_CLIP: SoftHatArt = {
  spot: 'head',
  box: [-35.5, -50.5, 47.5, 2.5],
  paint(g) {
    part(g, MOON, tone(GOLD), lit(-24, -34, 34), mix(GOLD, GOLD_DEEP, 0.5));
    sheen(g, MOON, CREAM, -27, -22, 3.4, 9, 0.5);
    part(g, SPARKLE, tone(LAVENDER), lit(25, -30, 20), mix(LAVENDER, DUSK, 0.4));
    fillPath(g, oval(29, -24, 3.2, 3.2), mix(CREAM, LAVENDER, 0.15));
  },
};

/** The Bobble Hat: a knitted teal hat with a cream ribbed cuff and a fluffy cream bobble. */
const BOBBLE_DOME = dome(45, -11, -52, 26, -36, 7);
const BOBBLE_CUFF = band(-49, 49, -16, 0, 3, 6);
const BOBBLE_RIBS = union(...[-30, -15, 0, 15, 30].map((x) => tube([x * 1.05, -10], [x * 0.95, -32], [x * 0.55, -50], 2.4, 1.6)));
const BOBBLE_CUFF_RIBS = union(...[-40, -30, -20, -10, 0, 10, 20, 30, 40].map((x) => rounded([[x - 1.1, -22], [x + 1.1, -22], [x + 1.1, 8], [x - 1.1, 8]], 1)));
const BOBBLE: SoftHatArt = {
  spot: 'head',
  box: [-49.5, -70.5, 52.5, 7.5],
  paint(g) {
    const knit = tone(TEAL);
    part(g, BOBBLE_DOME, knit, lit(-14, -44, 60), mix(TEAL, DUSK, 0.45));
    clipToBody(g, BOBBLE_DOME, () => fillPath(g, BOBBLE_RIBS, rgba(knit.rim, 0.32)));
    sheen(g, BOBBLE_DOME, TEAL, -18, -36, 12, 6, 0.38);
    part(g, BOBBLE_CUFF, tone(CREAM), lit(-30, -15, 70), mix(CREAM, SAND, 1));
    clipToBody(g, BOBBLE_CUFF, () => fillPath(g, BOBBLE_CUFF_RIBS, rgba(SAND, 0.95)));
    const ball = fluff(0, -58, 12.5);
    part(g, ball, tone(CREAM), lit(-4, -63, 16), mix(CREAM, SAND, 1));
    glint(g, -4.4, -62, 2.4);
  },
};

/** The Apple Cap: a round rose apple sitting on the head, a dusk stalk and a teal leaf on top, a cream shine. */
const APPLE: Path = (g) => {
  g.moveTo(0, 2);
  g.bezierCurveTo(-30, 3, -50, -2, -50, -20);
  g.bezierCurveTo(-50, -40, -34, -48, -18, -47);
  g.bezierCurveTo(-8, -46, -3, -42, 0, -40);
  g.bezierCurveTo(3, -42, 8, -46, 18, -47);
  g.bezierCurveTo(34, -48, 50, -40, 50, -20);
  g.bezierCurveTo(50, -2, 30, 3, 0, 2);
  g.closePath();
};
const APPLE_CAP: SoftHatArt = {
  spot: 'head',
  box: [-50.5, -62, 53.5, 7],
  paint(g) {
    part(g, tube([0, -38], [1, -50], [6, -57], 5.4, 4.4), tone(DUSK), lit(0, -54, 10));
    part(g, leafPath([4, -51], [27, -58], 11, -0.14), tone(TEAL), lit(8, -58, 22));
    part(g, APPLE, tone(ROSE), lit(-18, -36, 60), mix(ROSE, DUSK, 0.35));
    clipToBody(g, APPLE, () => fillPath(g, oval(0, -40, 8, 3), rgba(mix(ROSE, PLUM, 0.4), 0.5)));
    sheen(g, APPLE, CREAM, -26, -32, 8, 5, 0.62);
    glint(g, -30, -30, 2.4);
  },
};

/** How far a head hat reaches down round the head below its origin, and how far a neck item rises above it, at most (hat units). */
const DIP = 4;
const TUCK = 1.5;

/**
 * A hat as it is worn: drawn where it was drawn, but moved up (a head hat) or down (a neck item) when it would reach
 * further past its origin than DIP (round the head, toward the eyes) or TUCK (above the neck, toward the mouth).
 */
function seated(art: SoftHatArt): SoftHatArt {
  const [x0, y0, x1, y1] = art.box;
  const d = art.spot === 'head' ? Math.min(0, DIP - y1) : Math.max(0, -TUCK - y0);
  if (d === 0) return art;
  return {
    spot: art.spot,
    box: [x0, y0 + d, x1, y1 + d],
    paint(g) {
      g.save();
      g.translate(0, d);
      art.paint(g);
      g.restore();
    },
  };
}

/** Every soft hat by its key in src/data/hats.ts. */
export const SOFT_HATS: Readonly<Record<string, SoftHatArt>> = {
  'party-hat': seated(PARTY), daisy: seated(DAISY), bandana: seated(BANDANA), 'top-hat': seated(TOP), nightcap: seated(NIGHTCAP), crown: seated(CROWN),
  'chef-hat': seated(CHEF), 'explorer-hat': seated(EXPLORER), 'big-bow': seated(BIG_BOW), scarf: seated(SCARF), 'bow-tie': seated(BOW_TIE), 'star-hat': seated(STAR_HAT_ART),
  'cherry-clip': seated(CHERRY), 'acorn-cap': seated(ACORN), rosette: seated(ROSETTE), 'propeller-cap': seated(PROPELLER), 'flower-crown': seated(FLOWER_CROWN),
  locket: seated(LOCKET), 'sun-hat': seated(SUN), 'moon-clip': seated(MOON_CLIP), 'bobble-hat': seated(BOBBLE), 'apple-cap': seated(APPLE_CAP),
};

/** The soft art of a hat id, or undefined for an unknown id. */
export function softHatOf(hatId: number): SoftHatArt | undefined {
  const hat = Number.isInteger(hatId) ? getHat(hatId) : undefined;
  return hat && Object.hasOwn(SOFT_HATS, hat.key) ? SOFT_HATS[hat.key] : undefined;
}

/**
 * Paints a hat into `g` at its origin (a head hat's bottom centre; a neck item's top centre), fitting a head (or neck)
 * `w` wide: a head hat rises above the origin, a neck item hangs below it. An unknown id paints nothing.
 */
export function paintSoftHat(g: G, hatId: number, w: number): void {
  const art = softHatOf(hatId);
  if (!art) return;
  g.save();
  g.scale(w / 100, w / 100);
  art.paint(g);
  g.restore();
}

// ---------- worn on a pet ----------

/** The width a hat fits, in a species' unit box, on the stage's usual head (or neck): the anchors' middling width. */
const USUAL: Record<HatSpot, Record<Stage, number>> = { head: { baby: 38, adult: 36 }, neck: { baby: 32, adult: 30 } };
/** How much of a head's difference from the usual width a hat follows, and the most it may differ, as a share of the usual. */
const FOLLOW = 0.6;
const SPREAD: readonly [number, number] = [0.82, 1.18];
/**
 * How far a head hat may rise above the pet's box, in layout px. A pet hops (HOP_RISE) only in its idle frames, and an
 * adult's canvases keep 6 layout px above its box (layout.ts `reach`: its overlays sit that high): a hop and
 * SOFT_HAT_RISE. In its other frames an adult does not hop, so its hat may rise SOFT_HAT_RISE + HOP_RISE. A baby's
 * hat keeps to SOFT_HAT_RISE in every frame (every pet canvas has more room than that over a baby, hopping or not).
 */
export const SOFT_HAT_RISE = 3;
/**
 * How far under that room a head hat's top is kept, in layout px: a picture lands on the nearest device pixel and is made
 * in whole device pixels, so its top edge may sit a fraction of a device pixel higher than drawn; this keeps that fringe
 * inside the canvas (the hat-room still counts it).
 */
const ROOM_SPARE = 0.25;
/** The lowest a neck item reaches in the unit box: above the feet. */
export const NECK_FLOOR = 99;

const sideOf = (stage: Stage): number => (stage === 'adult' ? ADULT_SIZE : BABY_SIZE);
const riseOf = (stage: Stage, frame: FrameKey): number =>
  stage === 'adult' && frame !== 'idle0' && frame !== 'idle1' ? SOFT_HAT_RISE + HOP_RISE : SOFT_HAT_RISE;

/** Where a hat is worn on a frame of a soft species: its origin and the width it fits, in the species' unit box. */
export interface HatPlace { x: number; y: number; w: number; spot: HatSpot }

/**
 * The width a hat fits on a soft species at a stage, the same in every frame (a hat does not grow or shrink as its
 * pet moves): the idle head's (or neck's) width, damped toward the stage's usual width and kept within SPREAD of it,
 * then made smaller if in some frame it would rise above the room over the box (riseOf) or (a neck item) reach below
 * NECK_FLOOR.
 */
const widths = new Map<string, number>();
function widthOf(art: SoftHatArt, key: string, species: SoftSpecies, stage: Stage): number {
  const id = `${art.spot} ${art.box.join()} ${key} ${stage}`;
  const known = widths.get(id);
  if (known !== undefined) return known;
  const usual = USUAL[art.spot][stage];
  const a = species.anchor(stage, 'idle0', art.spot);
  let w = Math.max(usual * SPREAD[0], Math.min(usual * SPREAD[1], usual + (a.w - usual) * FOLLOW));
  for (const frame of FRAME_ORDER) {
    const y = species.anchor(stage, frame, art.spot).y;
    if (art.spot === 'head') {
      const ceiling = -((riseOf(stage, frame) - ROOM_SPARE) * 100) / sideOf(stage);
      if (y + (art.box[1] * w) / 100 < ceiling) w = ((y - ceiling) * 100) / -art.box[1];
    } else if (y + (art.box[3] * w) / 100 > NECK_FLOOR) {
      w = ((NECK_FLOOR - y) * 100) / art.box[3];
    }
  }
  widths.set(id, w);
  return w;
}

/**
 * Where hat `hatId` sits on a soft species' frame (undefined for an unknown hat or a species without soft art): its
 * origin on the species' anchor for the hat's spot (it moves with the pose), and the width it fits (widthOf).
 */
export function softHatPlace(hatId: number, speciesKey: string, stage: Stage, frame: FrameKey): HatPlace | undefined {
  const art = softHatOf(hatId);
  const species = Object.hasOwn(SOFT_SPECIES, speciesKey) ? SOFT_SPECIES[speciesKey] : undefined;
  if (!art || !species) return undefined;
  const st: Stage = stage === 'adult' ? 'adult' : 'baby';
  const a = species.anchor(st, frame, art.spot);
  return { x: a.x, y: a.y, w: widthOf(art, speciesKey, species, st), spot: art.spot };
}

/** A hat's picture is a square SQUARE times the width it fits, its origin this far down it (of its side), in the middle across. */
const SQUARE = 1.6;
const ORIGIN: Record<HatSpot, number> = { head: 0.8, neck: 0.15 };

/** The square a worn hat's picture is drawn in, in the context's units, and its origin there. */
export interface HatSquare { x: number; y: number; side: number; ox: number; oy: number }

/**
 * Where a worn hat's picture goes for a pet frame drawn in the square `size` at (x, y), mirrored when `flip`: its
 * origin on the place (softHatPlace) scaled to the drawn pet (mirrored across the box when flipped). Pure.
 */
export function softHatSquare(place: HatPlace, x: number, y: number, size: number, flip: boolean): HatSquare {
  const k = size / 100;
  const ox = x + (flip ? 100 - place.x : place.x) * k, oy = y + place.y * k;
  const side = place.w * k * SQUARE;
  return { x: ox - side / 2, y: oy - side * ORIGIN[place.spot], side, ox, oy };
}

/**
 * Draws hat `hatId` on a soft pet's frame drawn in the square `size` at (x, y), in the context's units, mirrored when
 * `flip`: one picture made at the size it lands on the screen (from the context's transform, as a pet's is), blitted
 * unscaled on a device pixel; mirrored, the same picture blitted mirrored. False when the species has no soft art
 * (nothing drawn); an unknown hat draws nothing.
 */
export function drawSoftHat(
  ctx: G, hatId: number, speciesKey: string, stage: Stage, frame: FrameKey, x: number, y: number, size: number, flip: boolean,
  density: number = canvasDensityOf(ctx),
): boolean {
  if (!Object.hasOwn(SOFT_SPECIES, speciesKey)) return false;
  const place = softHatPlace(hatId, speciesKey, stage, frame);
  if (!place) return true;
  const sq = softHatSquare(place, x, y, size, flip);
  const o = ORIGIN[place.spot] * 100;
  drawBox(ctx, `hat:${hatId}`, sq.x, sq.y, sq.side, flip, density, 0, (g) => {
    g.translate(50, o);
    paintSoftHat(g, hatId, 100 / SQUARE);
  });
  return true;
}

/** How much of an icon's tile a hat fills, across or down, whichever is longer. */
const ICON_FILL = 0.8;

/**
 * Draws a hat on its own, centred in the square `side` at (x, y) and filling ICON_FILL of it: the hat picker's and the
 * Journal's pictures. Made at the size it lands on the screen, blitted unscaled. An unknown id draws nothing.
 */
export function drawSoftHatIcon(ctx: G, hatId: number, x: number, y: number, side: number, density: number = canvasDensityOf(ctx)): void {
  const art = softHatOf(hatId);
  if (!art) return;
  const [x0, y0, x1, y1] = art.box;
  const k = (ICON_FILL * 100) / Math.max(x1 - x0, y1 - y0);
  drawBox(ctx, `hati:${hatId}`, x, y, side, false, density, 0, (g) => {
    g.translate(50 - ((x0 + x1) / 2) * k, 50 - ((y0 + y1) / 2) * k);
    paintSoftHat(g, hatId, 100 * k);
  });
}
