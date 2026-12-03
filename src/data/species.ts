import type { Role } from './roles';

export interface FormDef { id: number; key: string; name: string; rare: boolean; colors: Record<Role, number> }
export interface PatternDef { id: number; key: string; name: string; pixels: readonly (readonly [number, number])[] }
export interface SpeciesDef {
  id: number; key: string; name: string; kind: 'real' | 'fantasy'; starter: boolean;
  forms: readonly FormDef[]; patterns: readonly PatternDef[];
}

// Palette indices: 0 plum, 1 deep plum, 2 cream, 3 sand, 4 orange, 5 rose, 6 pink, 7 gold,
// 8 butter, 9 teal, 10 mint, 11 leaf, 12 sprout, 13 lavender, 14 dusk, 15 frost.
// Tuple order follows ROLE_ORDER: outline, main, light, accent, eye, shine, pattern, extra.
type Cols = readonly [number, number, number, number, number, number, number, number];

function form(id: number, key: string, name: string, rare: boolean, c: Cols): FormDef {
  return {
    id, key, name, rare,
    colors: { outline: c[0], main: c[1], light: c[2], accent: c[3], eye: c[4], shine: c[5], pattern: c[6], extra: c[7] },
  };
}

// Pattern pixels are filled in by Task 11.
function patterns(names: readonly [string, string][]): PatternDef[] {
  return [
    { id: 0, key: 'none', name: 'None', pixels: [] },
    ...names.map(([key, name], i) => ({ id: i + 1, key, name, pixels: [] as const })),
  ];
}

export const SPECIES: readonly SpeciesDef[] = [
  {
    id: 1, key: 'fox', name: 'Fox', kind: 'real', starter: true,
    forms: [
      form(1, 'red', 'Red', false, [0, 4, 2, 5, 1, 2, 3, 7]),
      form(2, 'arctic', 'Arctic', false, [0, 15, 2, 10, 1, 2, 10, 9]),
      form(3, 'shadow', 'Shadow', false, [1, 14, 15, 5, 7, 2, 0, 13]),
      form(4, 'starlight', 'Starlight', true, [0, 13, 15, 6, 1, 2, 2, 8]),
    ],
    patterns: patterns([['socks', 'Socks'], ['blaze', 'Blaze'], ['tips-spots', 'Tips and Spots']]),
  },
  {
    id: 2, key: 'owl', name: 'Owl', kind: 'real', starter: true,
    forms: [
      form(1, 'barn', 'Barn', false, [0, 3, 2, 4, 1, 2, 4, 8]),
      form(2, 'snowy', 'Snowy', false, [0, 15, 2, 9, 1, 2, 14, 10]),
      form(3, 'night', 'Night', false, [1, 14, 13, 5, 7, 15, 0, 9]),
      form(4, 'aurora', 'Aurora', true, [0, 9, 10, 13, 1, 2, 12, 6]),
    ],
    patterns: patterns([['speckles', 'Speckles'], ['bars', 'Bars'], ['mask', 'Mask']]),
  },
  {
    id: 3, key: 'axolotl', name: 'Axolotl', kind: 'real', starter: true,
    forms: [
      form(1, 'pink', 'Pink', false, [0, 6, 2, 5, 1, 2, 5, 15]),
      form(2, 'golden', 'Golden', false, [0, 8, 2, 7, 1, 2, 4, 3]),
      form(3, 'wild', 'Wild', false, [1, 14, 3, 11, 7, 15, 0, 9]),
      form(4, 'galaxy', 'Galaxy', true, [0, 13, 15, 6, 1, 2, 9, 7]),
    ],
    patterns: patterns([['freckles', 'Freckles'], ['stripe', 'Stripe'], ['gill-tips', 'Gill Tips']]),
  },
  {
    id: 4, key: 'dragon', name: 'Baby Dragon', kind: 'fantasy', starter: true,
    forms: [
      form(1, 'ember', 'Ember', false, [0, 5, 8, 7, 1, 2, 4, 6]),
      form(2, 'moss', 'Moss', false, [0, 11, 12, 7, 1, 2, 9, 3]),
      form(3, 'storm', 'Storm', false, [1, 14, 15, 13, 7, 2, 0, 9]),
      form(4, 'crystal', 'Crystal', true, [0, 9, 10, 13, 1, 2, 15, 6]),
    ],
    patterns: patterns([['belly-bands', 'Belly Bands'], ['spines', 'Spines'], ['wing-dots', 'Wing Dots']]),
  },
  {
    id: 5, key: 'slime', name: 'Slime', kind: 'fantasy', starter: true,
    forms: [
      form(1, 'mint', 'Mint', false, [0, 10, 15, 9, 1, 2, 12, 2]),
      form(2, 'berry', 'Berry', false, [0, 5, 6, 13, 1, 2, 2, 8]),
      form(3, 'honey', 'Honey', false, [1, 7, 8, 4, 0, 2, 3, 2]),
      form(4, 'cosmic', 'Cosmic', true, [0, 13, 14, 6, 15, 2, 8, 9]),
    ],
    patterns: patterns([['bubbles', 'Bubbles'], ['swirl', 'Swirl'], ['core', 'Core']]),
  },
  {
    id: 6, key: 'mossling', name: 'Mossling', kind: 'fantasy', starter: true,
    forms: [
      form(1, 'meadow', 'Meadow', false, [0, 11, 12, 6, 1, 2, 8, 3]),
      form(2, 'fern', 'Fern', false, [1, 9, 10, 11, 1, 2, 12, 8]),
      form(3, 'toadstool', 'Toadstool', false, [1, 14, 3, 5, 7, 2, 2, 11]),
      form(4, 'blossom', 'Blossom', true, [0, 12, 8, 6, 1, 2, 5, 13]),
    ],
    patterns: patterns([['clover', 'Clover'], ['lichen', 'Lichen'], ['sprouts', 'Sprouts']]),
  },
];

export function getSpecies(id: number): SpeciesDef | undefined {
  return SPECIES.find((s) => s.id === id);
}
