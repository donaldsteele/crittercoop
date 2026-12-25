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
  spring: {
    ...SUMMER,
    grass: ['#9be58a', '#88d97c', '#74cc72'],
    blade: ['#3c9f62', '#c8f4a4'],
    bankTop: ['#a6ea92', '#c2f4a2'],
    leaf: ['#3b9a66', '#62c47c', '#8fdc8c', '#c4f2aa'],
    flowers: ['#ffffff', '#ffc2d8', '#fff0a0', '#d9c2ff'],
    touch: 'blossom',
  },
  summer: SUMMER,
  autumn: {
    ...SUMMER,
    grass: ['#c4cf6a', '#b4c25e', '#a1b358'],
    blade: ['#7d8f3c', '#e3e594'],
    path: ['#bf9560', '#e3c690', '#efd8a6'],
    bankTop: ['#cfd87a', '#e0e68c'],
    leaf: ['#9a4a28', '#cf7a2e', '#ecaa3e', '#f8d474'],
    flowers: ['#ffd95a', '#ff9a4a', '#e0734a'],
    touch: 'leaves',
  },
  winter: {
    ...SUMMER,
    grass: ['#e4eef2', '#d6e4ea', '#c6d8e2'],
    blade: ['#9db6c4', '#ffffff'],
    path: ['#b4a89a', '#d6ccc0', '#e8e0d6'],
    cliff: ['#6f6a78', '#8f8a9a', '#b0abb8'],
    bankTop: ['#eef5f8', '#ffffff'],
    water: ['#5c8cb4', '#7eaed0', '#b0d4ea'],
    shore: '#eef2f4',
    leaf: ['#3a6b56', '#4f8a6e', '#d6e4ea', '#ffffff'],
    flowers: [],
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
