import type { SeasonKey } from '../../data/seasons';

/** A seeded random stream (mulberry32): the same seed always gives the same sequence, each in [0, 1). */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `hex` moved toward black (amount below 0) or white (above), by that fraction; -1 is black and 1 is white. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const a = Math.max(-1, Math.min(1, amount));
  const to = a < 0 ? 0 : 255;
  const p = Math.abs(a);
  const channel = (shift: number): string => {
    const c = (n >> shift) & 255;
    return Math.round(c + (to - c) * p).toString(16).padStart(2, '0');
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

/** The colours the soft world is drawn in. Tuples run dark to light, except `grass`, which runs top-left to bottom-right. */
export interface SoftLook {
  grass: readonly [string, string, string];
  blade: readonly [string, string];
  path: readonly [string, string, string];
  cliff: readonly [string, string, string];
  bankTop: readonly [string, string];
  water: readonly [string, string, string];
  shore: string;
  fence: readonly [string, string];
  wood: readonly [string, string, string];
  leaf: readonly [string, string, string, string];
  flowers: readonly string[];
  shadow: string;
  glow: string;
  touch: 'none' | 'blossom' | 'leaves' | 'snow';
}

// Summer is the mock-up (docs/superpowers/specs/assets/soft-art-yard-mockup.html); the others are tuned from it.
const SUMMER: SoftLook = {
  grass: ['#8fdc7c', '#7ccf70', '#69c067'],
  blade: ['#36965a', '#bef096'],
  path: ['#c9a063', '#edd39a', '#f6e2b0'],
  cliff: ['#86593a', '#a9794c', '#c99a66'],
  bankTop: ['#9be383', '#b6ee93'],
  water: ['#3aa3c4', '#55c8d2', '#8fe6e0'],
  shore: '#e9d6a2',
  fence: ['#dccfbb', '#fffaf0'],
  wood: ['#6f4528', '#96623b', '#c98f57'],
  leaf: ['#2f8a5c', '#4fb56a', '#79d27a', '#b3ec97'],
  flowers: ['#ffffff', '#ff9fc0', '#ffe07a', '#c9a8ff'],
  shadow: 'rgba(24,60,48,0.22)',
  glow: 'rgba(255,255,220,0.16)',
  touch: 'none',
};

const LOOKS: Record<SeasonKey, SoftLook> = {
  // fresh and bright, a little more yellow than summer, with pastel flowers and blossom underfoot
  spring: {
    ...SUMMER,
    grass: ['#a4e487', '#90d87a', '#7ccb70'],
    blade: ['#3c9f62', '#cdf5a8'],
    bankTop: ['#ade891', '#c8f3a6'],
    leaf: ['#3b9a66', '#62c47c', '#8fdc8c', '#c4f2aa'],
    flowers: ['#ffffff', '#ffb8d2', '#fff0a0', '#d9c2ff', '#ffd0e2'],
    glow: 'rgba(255,250,230,0.18)',
    touch: 'blossom',
  },
  summer: SUMMER,
  // warm olive gold, falling leaves, and the last flowers in warm colours
  autumn: {
    ...SUMMER,
    grass: ['#cdd07a', '#bcc26c', '#a8b260'],
    blade: ['#7f8a3c', '#eee8a4'],
    path: ['#bf9560', '#e3c690', '#efd8a6'],
    bankTop: ['#d6d888', '#e6e69c'],
    leaf: ['#a04a26', '#d6782c', '#eba63c', '#f6d06a'],
    flowers: ['#ffd95a', '#ff9a4a', '#e0734a', '#f7c4a0'],
    glow: 'rgba(255,240,200,0.18)',
    touch: 'leaves',
  },
  // snow on everything: blue-white ground, a grey cliff, the path trodden through, the pond frozen
  winter: {
    ...SUMMER,
    grass: ['#e4eef2', '#d6e4ea', '#c6d8e2'],
    blade: ['#9db6c4', '#f4f9fc'],
    path: ['#b4a89a', '#d6ccc0', '#e8e0d6'],
    cliff: ['#6f6a78', '#8f8a9a', '#b0abb8'],
    bankTop: ['#dfeaf1', '#f3f8fb'],
    water: ['#5c8cb4', '#7eaed0', '#b0d4ea'],
    shore: '#e8eef2',
    leaf: ['#3a6b56', '#4f8a6e', '#d6e4ea', '#f4f9fc'],
    flowers: [],
    shadow: 'rgba(52,78,112,0.22)',
    glow: 'rgba(240,248,255,0.2)',
    touch: 'snow',
  },
};

/** The colours for a season (summer when none is given). */
export function softLook(season?: SeasonKey): SoftLook {
  return LOOKS[season ?? 'summer'];
}

/** The most backing pixels per world pixel a soft picture is ever drawn at. */
export const SOFT_DENSITY_MAX = 2;

/** Backing pixels per world pixel for soft art on this screen: the device pixel ratio, from 1 to SOFT_DENSITY_MAX. */
export function softDensity(): number {
  const dpr = (typeof window === 'undefined' ? 1 : window.devicePixelRatio) || 1;
  return Math.max(1, Math.min(SOFT_DENSITY_MAX, dpr));
}

// ---------- drawing helpers shared by the soft drawings ----------

/** `hex` as `rgba(r,g,b,a)`. An `rgba(...)` colour keeps its channels and takes the new alpha. */
export function rgba(colour: string, a: number): string {
  if (colour.startsWith('rgba(')) return colour.replace(/,[^,]*\)$/, `,${a})`);
  const n = parseInt(colour.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** The colour `t` of the way from `a` to `b` (both #rrggbb). */
export function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const channel = (shift: number): string => {
    const p = (x >> shift) & 255, q = (y >> shift) & 255;
    return Math.round(p + (q - p) * t).toString(16).padStart(2, '0');
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

export type Stops = readonly (readonly [number, string])[];

/** A linear gradient; the middle stop's colour where the context makes none (a test stub). */
export function linear(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: Stops): CanvasGradient | string {
  const l = g.createLinearGradient(x0, y0, x1, y1) as CanvasGradient | undefined;
  if (!l || typeof l.addColorStop !== 'function') return stops[stops.length >> 1]![1];
  for (const [o, c] of stops) l.addColorStop(o, c);
  return l;
}

/** A radial gradient around one centre, from radius r0 to r1; the middle stop's colour where the context makes none. */
export function radial(g: CanvasRenderingContext2D, x: number, y: number, r0: number, r1: number, stops: Stops): CanvasGradient | string {
  const l = g.createRadialGradient(x, y, r0, x, y, r1) as CanvasGradient | undefined;
  if (!l || typeof l.addColorStop !== 'function') return stops[stops.length >> 1]![1];
  for (const [o, c] of stops) l.addColorStop(o, c);
  return l;
}

type Fill = string | CanvasGradient;

export function fillEllipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: Fill, rot = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

export function fillCircle(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: Fill): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

/** A rounded rectangle's path (corner radii top-left, top-right, bottom-right, bottom-left), without `roundRect`, which older phones lack. */
export function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | readonly [number, number, number, number]): void {
  const most = Math.max(0, Math.min(w, h) / 2);
  const [tl, tr, br, bl] = (typeof r === 'number' ? [r, r, r, r] : r).map((v) => Math.max(0, Math.min(most, v))) as [number, number, number, number];
  g.moveTo(x + tl, y);
  g.lineTo(x + w - tr, y);
  g.arcTo(x + w, y, x + w, y + tr, tr);
  g.lineTo(x + w, y + h - br);
  g.arcTo(x + w, y + h, x + w - br, y + h, br);
  g.lineTo(x + bl, y + h);
  g.arcTo(x, y + h, x, y + h - bl, bl);
  g.lineTo(x, y + tl);
  g.arcTo(x, y, x + tl, y, tl);
  g.closePath();
}

export function fillRoundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | readonly [number, number, number, number], fill: Fill): void {
  g.beginPath();
  roundRectPath(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}
