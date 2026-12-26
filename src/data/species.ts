import type { Role } from './roles';

export interface FormDef { id: number; key: string; name: string; rare: boolean; colors: Record<Role, number> }
export interface PatternDef { id: number; key: string; name: string; pixels: readonly (readonly [number, number])[] }
export interface SpeciesDef {
  id: number; key: string; name: string; kind: 'real' | 'fantasy' | 'hybrid'; starter: boolean;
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

type Px = readonly (readonly [number, number])[];

/**
 * Pattern pixels are [x, y] on the retired 16×16 baby art (before v0.5.0). They are kept as data, but the app draws
 * every pattern in the soft style (soft art, phase 2: src/render/soft/pets/); the old sheets' mask frames are kept in
 * art/old/ for the dev gallery.
 */
function patterns(defs: readonly (readonly [string, string, Px])[]): PatternDef[] {
  return [
    { id: 0, key: 'none', name: 'None', pixels: [] },
    ...defs.map(([key, name, pixels], i) => ({ id: i + 1, key, name, pixels })),
  ];
}

/** Every [x, y] in the inclusive box. */
function box(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]);
  return out;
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
    patterns: patterns([
      ['socks', 'Socks', [[3, 13], [12, 13], [3, 14], [5, 14], [10, 14], [12, 14]]],
      ['blaze', 'Blaze', box(7, 4, 8, 7)],
      ['tips-spots', 'Tips and Spots', [[2, 2], [2, 3], [3, 3], [13, 2], [13, 3], [12, 3], [4, 5], [10, 4], [11, 7], [4, 12], [11, 13]]],
    ]),
  },
  {
    id: 2, key: 'owl', name: 'Owl', kind: 'real', starter: true,
    forms: [
      form(1, 'barn', 'Barn', false, [0, 7, 2, 4, 1, 2, 4, 8]),
      form(2, 'snowy', 'Snowy', false, [0, 15, 2, 7, 1, 2, 14, 10]),
      form(3, 'night', 'Night', false, [1, 14, 13, 5, 7, 15, 0, 9]),
      form(4, 'aurora', 'Aurora', true, [0, 9, 10, 13, 1, 2, 12, 6]),
    ],
    patterns: patterns([
      ['speckles', 'Speckles', [[4, 4], [11, 4], [7, 5], [10, 10], [1, 11], [6, 11], [14, 12], [9, 12], [5, 13]]],
      ['bars', 'Bars', [...box(4, 11, 11, 11), ...box(5, 13, 10, 13)]],
      ['mask', 'Mask', [...box(3, 6, 6, 6), ...box(9, 6, 12, 6), [3, 7], [6, 7], [9, 7], [12, 7], [3, 8], [6, 8], [9, 8], [12, 8]]],
    ]),
  },
  {
    id: 3, key: 'axolotl', name: 'Axolotl', kind: 'real', starter: true,
    forms: [
      form(1, 'pink', 'Pink', false, [0, 6, 2, 5, 1, 2, 5, 15]),
      form(2, 'golden', 'Golden', false, [0, 8, 2, 7, 1, 2, 4, 3]),
      form(3, 'wild', 'Wild', false, [0, 11, 3, 14, 1, 2, 0, 9]),
      form(4, 'galaxy', 'Galaxy', true, [0, 13, 15, 6, 1, 2, 9, 7]),
    ],
    patterns: patterns([
      ['freckles', 'Freckles', [[5, 4], [10, 4], [6, 5], [9, 5], [4, 7], [11, 7], [4, 12], [11, 12]]],
      ['stripe', 'Stripe', box(7, 4, 8, 7)],
      ['gill-tips', 'Gill Tips', [[0, 2], [1, 2], [0, 3], [0, 6], [0, 8], [15, 2], [14, 2], [15, 3], [15, 6], [15, 8]]],
    ]),
  },
  {
    id: 4, key: 'dragon', name: 'Baby Dragon', kind: 'fantasy', starter: true,
    forms: [
      form(1, 'ember', 'Ember', false, [0, 5, 8, 7, 1, 2, 4, 6]),
      form(2, 'moss', 'Moss', false, [0, 11, 12, 7, 1, 2, 9, 3]),
      form(3, 'storm', 'Storm', false, [1, 14, 15, 13, 7, 2, 0, 9]),
      form(4, 'crystal', 'Crystal', true, [0, 9, 10, 13, 1, 2, 15, 6]),
    ],
    patterns: patterns([
      ['belly-bands', 'Belly Bands', [...box(6, 12, 9, 12), ...box(6, 14, 9, 14)]],
      ['spines', 'Spines', [[4, 3], [6, 3], [9, 3], [11, 3], [7, 4], [8, 4]]],
      ['wing-dots', 'Wing Dots', [[1, 10], [14, 10], [2, 12], [13, 12]]],
    ]),
  },
  {
    id: 5, key: 'slime', name: 'Slime', kind: 'fantasy', starter: true,
    forms: [
      form(1, 'mint', 'Mint', false, [0, 10, 15, 9, 1, 2, 12, 2]),
      form(2, 'berry', 'Berry', false, [0, 5, 6, 13, 1, 2, 2, 8]),
      form(3, 'honey', 'Honey', false, [1, 7, 8, 4, 0, 2, 3, 2]),
      form(4, 'cosmic', 'Cosmic', true, [0, 13, 14, 6, 15, 2, 8, 9]),
    ],
    patterns: patterns([
      ['bubbles', 'Bubbles', [[9, 6], [11, 8], [3, 12], [12, 12], [6, 13], [10, 13]]],
      ['swirl', 'Swirl', [[7, 6], [8, 6], [9, 6], [10, 7], [10, 8], [9, 8], [8, 8], [8, 7]]],
      ['core', 'Core', [...box(5, 13, 10, 13), [7, 14], [8, 14]]],
    ]),
  },
  {
    id: 6, key: 'mossling', name: 'Mossling', kind: 'fantasy', starter: true,
    forms: [
      form(1, 'meadow', 'Meadow', false, [0, 11, 12, 6, 1, 2, 8, 3]),
      form(2, 'fern', 'Fern', false, [1, 9, 10, 11, 1, 2, 12, 8]),
      form(3, 'toadstool', 'Toadstool', false, [0, 5, 3, 6, 1, 2, 2, 11]),
      form(4, 'blossom', 'Blossom', true, [0, 12, 8, 6, 1, 2, 5, 13]),
    ],
    patterns: patterns([
      ['clover', 'Clover', [[11, 6], [10, 7], [12, 7], [11, 8], [5, 6], [4, 7], [6, 7], [5, 8]]],
      ['lichen', 'Lichen', [[3, 7], [2, 8], [4, 8], [8, 5], [7, 6], [12, 5], [13, 7], [12, 8]]],
      ['sprouts', 'Sprouts', [[5, 4], [10, 4], [3, 5], [12, 5], [2, 7], [13, 7]]],
    ]),
  },
  {
    id: 7, key: 'red-panda', name: 'Red Panda', kind: 'real', starter: false,
    forms: [
      form(1, 'rust', 'Rust', false, [0, 4, 2, 1, 1, 2, 3, 7]),
      form(2, 'cocoa', 'Cocoa', false, [0, 3, 2, 1, 1, 2, 4, 14]),
      form(3, 'snow', 'Snow', false, [0, 15, 2, 14, 1, 2, 13, 13]),
      form(4, 'sunset', 'Sunset', true, [0, 5, 8, 13, 1, 2, 7, 4]),
    ],
    patterns: patterns([
      ['mask', 'Mask', [[3, 5], [5, 5], [8, 5], [10, 5], [4, 6], [9, 6]]],
      ['ringtail', 'Ringtail', [[12, 9], [13, 9], [12, 11], [13, 11], [12, 13], [13, 13]]],
      ['socks', 'Socks', [[3, 14], [4, 14], [5, 14], [8, 14], [9, 14], [10, 14]]],
    ]),
  },
  {
    id: 8, key: 'hedgehog', name: 'Hedgehog', kind: 'real', starter: false,
    forms: [
      form(1, 'brown', 'Brown', false, [0, 3, 2, 1, 1, 2, 4, 8]),
      form(2, 'cream', 'Cream', false, [0, 8, 2, 3, 1, 2, 7, 3]),
      form(3, 'cinnamon', 'Cinnamon', false, [0, 4, 3, 1, 1, 2, 7, 8]),
      form(4, 'frosted', 'Frosted', true, [0, 15, 2, 13, 1, 2, 9, 10]),
    ],
    patterns: patterns([
      ['tipped', 'Tipped', [[3, 2], [7, 2], [8, 2], [12, 2], [2, 4], [13, 4]]],
      ['belly', 'Belly', box(5, 10, 10, 12)],
      ['freckles', 'Freckles', [[4, 6], [11, 6], [3, 7], [12, 7], [5, 8], [10, 8]]],
    ]),
  },
  {
    id: 9, key: 'penguin', name: 'Penguin', kind: 'real', starter: false,
    forms: [
      form(1, 'classic', 'Classic', false, [0, 14, 2, 4, 1, 2, 7, 8]),
      form(2, 'rockhopper', 'Rockhopper', false, [0, 14, 2, 5, 1, 2, 8, 7]),
      form(3, 'fairy', 'Fairy', false, [0, 9, 2, 6, 1, 2, 15, 10]),
      form(4, 'iceglow', 'Iceglow', true, [0, 13, 15, 10, 1, 2, 9, 15]),
    ],
    patterns: patterns([
      ['crest', 'Crest', [[4, 3], [5, 3], [10, 3], [11, 3]]],
      ['bib', 'Bib', box(6, 8, 9, 11)],
      ['flipper-tips', 'Flipper Tips', [[1, 9], [1, 10], [14, 9], [14, 10]]],
    ]),
  },
  {
    id: 10, key: 'phoenix', name: 'Phoenix', kind: 'fantasy', starter: false,
    forms: [
      form(1, 'flame', 'Flame', false, [0, 4, 8, 7, 1, 2, 6, 5]),
      form(2, 'dawn', 'Dawn', false, [0, 6, 8, 7, 1, 2, 2, 4]),
      form(3, 'ash', 'Ash', false, [1, 14, 15, 3, 7, 15, 4, 13]),
      form(4, 'solar', 'Solar', true, [0, 7, 2, 4, 1, 2, 8, 5]),
    ],
    patterns: patterns([
      ['crest', 'Crest', [[7, 1], [8, 1], [7, 2], [8, 2], [3, 2], [12, 2]]],
      ['wing-bars', 'Wing Bars', [[1, 9], [2, 9], [1, 10], [2, 10], [13, 9], [14, 9], [13, 10], [14, 10]]],
      ['ember-dots', 'Ember Dots', [[5, 8], [10, 8], [6, 10], [9, 12], [7, 12]]],
    ]),
  },
  {
    id: 11, key: 'jackalope', name: 'Jackalope', kind: 'fantasy', starter: false,
    forms: [
      form(1, 'hare', 'Hare', false, [0, 3, 2, 7, 1, 2, 4, 8]),
      form(2, 'snowshoe', 'Snowshoe', false, [0, 2, 15, 7, 1, 2, 14, 8]),
      form(3, 'dusk', 'Dusk', false, [1, 14, 13, 7, 7, 15, 15, 6]),
      form(4, 'moonlit', 'Moonlit', true, [0, 13, 15, 8, 1, 2, 2, 9]),
    ],
    patterns: patterns([
      ['antler-tips', 'Antler Tips', [[6, 1], [9, 1], [7, 2], [8, 2]]],
      ['socks', 'Socks', [[2, 14], [3, 14], [4, 14], [11, 14], [12, 14], [13, 14]]],
      ['spots', 'Spots', [[4, 5], [11, 5], [6, 6], [3, 11], [9, 10], [12, 12]]],
    ]),
  },
  {
    id: 12, key: 'griffin', name: 'Griffin', kind: 'fantasy', starter: false,
    forms: [
      form(1, 'golden', 'Golden', false, [0, 7, 2, 4, 1, 2, 3, 3]),
      form(2, 'storm', 'Storm', false, [0, 14, 15, 7, 1, 2, 13, 9]),
      form(3, 'sandstone', 'Sandstone', false, [0, 3, 8, 4, 1, 2, 7, 7]),
      form(4, 'celestial', 'Celestial', true, [0, 13, 15, 7, 1, 2, 8, 9]),
    ],
    patterns: patterns([
      ['wing-bars', 'Wing Bars', [[1, 9], [2, 9], [1, 10], [2, 10], [13, 9], [14, 9], [13, 10], [14, 10]]],
      ['mane', 'Mane', [[1, 4], [2, 4], [13, 4], [14, 4], [1, 5], [2, 5], [13, 5], [14, 5]]],
      ['talons', 'Talons', [[3, 14], [4, 14], [5, 14], [10, 14], [11, 14], [12, 14]]],
    ]),
  },
  {
    // Fox body, phoenix flame tail and crest (extra = flame, accent = its gold heart and the inner ears).
    // Cinder is red fox + flame, Ashen shadow fox + ash, Dawnfire a pink dawn fox with orange flames.
    id: 13, key: 'emberfox', name: 'Emberfox', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'cinder', 'Cinder', false, [0, 4, 2, 7, 1, 2, 3, 5]),
      form(2, 'ashen', 'Ashen', false, [1, 14, 15, 8, 7, 15, 3, 4]),
      form(3, 'dawnfire', 'Dawnfire', false, [0, 6, 2, 7, 1, 2, 8, 4]),
      form(4, 'supernova', 'Supernova', true, [0, 13, 15, 2, 1, 2, 8, 7]),
    ],
    patterns: patterns([
      ['flame-tail', 'Flame Tail', [[13, 2], [12, 3], [14, 3], [12, 4], [14, 4], [11, 5], [12, 5], [14, 5], [11, 6], [12, 6], [14, 6]]],
      ['blaze', 'Blaze', [[5, 5], [5, 6], [5, 7], [4, 8], [5, 8], [6, 8]]],
      ['ember-dots', 'Ember Dots', [[2, 5], [8, 4], [1, 7], [9, 7], [6, 11], [3, 12], [8, 13]]],
    ]),
  },
  {
    // Axolotl body and gills, small dragon wings and belly plate (accent = gills and plate bands, extra = wings).
    // Coral is pink axolotl + ember wings, Lagoon teal water, Stormgill dusk like a storm dragon.
    id: 14, key: 'wyrmlotl', name: 'Wyrmlotl', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'coral', 'Coral', false, [0, 6, 2, 5, 1, 2, 7, 4]),
      form(2, 'lagoon', 'Lagoon', false, [0, 9, 8, 7, 1, 2, 11, 3]),
      form(3, 'stormgill', 'Stormgill', false, [1, 14, 15, 13, 7, 2, 10, 9]),
      form(4, 'abyssal', 'Abyssal', true, [0, 13, 15, 9, 1, 2, 14, 6]),
    ],
    patterns: patterns([
      ['gill-frills', 'Gill Frills', [[1, 3], [14, 3], [2, 4], [13, 4], [1, 6], [2, 6], [13, 6], [14, 6], [1, 8], [2, 8], [13, 8], [14, 8]]],
      ['belly-bands', 'Belly Bands', [...box(6, 12, 9, 12), ...box(6, 14, 9, 14)]],
      ['freckles', 'Freckles', [[5, 4], [10, 4], [6, 5], [9, 5], [4, 7], [11, 7], [4, 13], [11, 13]]],
    ]),
  },
  {
    // Hedgehog body whose spines end in mossling sprouts and a thistle flower (accent = the sprouts and
    // green spine streaks, extra = the thistle brush). Thistle is a brown hedgehog gone green with a purple
    // thistle, Briar a teal fern coat with a briar rose, Burr a cinnamon coat with a butter bloom.
    id: 15, key: 'thistlehog', name: 'Thistlehog', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'thistle', 'Thistle', false, [0, 11, 3, 12, 1, 2, 8, 13]),
      form(2, 'briar', 'Briar', false, [1, 9, 8, 12, 1, 2, 6, 5]),
      form(3, 'burr', 'Burr', false, [0, 4, 3, 11, 1, 2, 5, 8]),
      form(4, 'bloomspine', 'Bloomspine', true, [0, 15, 2, 12, 1, 2, 5, 6]),
    ],
    patterns: patterns([
      ['flower-tips', 'Flower Tips', [[6, 1], [7, 1], [8, 1], [9, 1], [7, 2], [8, 2], [1, 2], [2, 2], [13, 2], [14, 2]]],
      ['belly', 'Belly', box(5, 11, 10, 13)],
      ['lichen', 'Lichen', [[4, 4], [11, 4], [3, 5], [12, 5], [2, 7], [14, 7], [2, 10], [13, 11]]],
    ]),
  },
  {
    // Owl body with long jackalope ears and small antlers (accent = beak and feet, extra = the antlers).
    // Hazel is a hare-brown owl, Snowdrift a snowy owl with snowshoe ears, Twilight a night owl with dusk ears.
    id: 16, key: 'hootalope', name: 'Hootalope', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'hazel', 'Hazel', false, [0, 3, 2, 4, 1, 2, 4, 7]),
      form(2, 'snowdrift', 'Snowdrift', false, [0, 15, 2, 7, 1, 2, 14, 8]),
      form(3, 'twilight', 'Twilight', false, [1, 14, 13, 7, 7, 15, 15, 8]),
      form(4, 'starhorn', 'Starhorn', true, [0, 13, 15, 6, 1, 2, 2, 8]),
    ],
    patterns: patterns([
      ['antler-tips', 'Antler Tips', [[5, 1], [10, 1], [5, 2], [10, 2]]],
      ['speckles', 'Speckles', [[4, 5], [11, 5], [7, 6], [1, 11], [14, 12], [10, 11], [6, 12], [9, 13], [5, 13]]],
      ['mask', 'Mask', [...box(3, 7, 6, 7), ...box(9, 7, 12, 7), [3, 8], [6, 8], [9, 8], [12, 8], [3, 9], [6, 9], [9, 9], [12, 9]]],
    ]),
  },
  {
    // Penguin body made of glossy slime, with a drip off each flipper and a puddle at its base (light = the bib
    // front, accent = beak and feet, shine = the gloss, extra = the puddle). Slushy is a grey slush penguin, Minty
    // a teal goo with a mint bib, Berry a rose goo with a pink bib, Glacier lavender ice.
    id: 17, key: 'puddleguin', name: 'Puddleguin', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'slushy', 'Slushy', false, [0, 14, 15, 4, 1, 2, 9, 13]),
      form(2, 'minty', 'Minty', false, [0, 9, 10, 5, 1, 2, 13, 12]),
      form(3, 'berry', 'Berry', false, [0, 5, 6, 7, 1, 2, 2, 13]),
      form(4, 'glacier', 'Glacier', true, [0, 13, 15, 7, 1, 2, 9, 10]),
    ],
    patterns: patterns([
      ['bib', 'Bib', box(6, 8, 9, 11)],
      ['bubbles', 'Bubbles', [[9, 2], [11, 3], [12, 7], [3, 11], [12, 12], [14, 13]]],
      ['flipper-tips', 'Flipper Tips', [[1, 9], [1, 10], [14, 9], [14, 10]]],
    ]),
  },
  {
    // Red panda head and body with griffin wings, a ringed tail and talon front paws (light = face marks,
    // accent = tail rings and talons, extra = the wings). Rust is a red panda with gold wings, Cocoa a sand
    // coat with cocoa-orange face marks and dusk wings, Storm a dusk griffin with teal wings.
    id: 18, key: 'rustgriff', name: 'Rustgriff', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'rust', 'Rust', false, [0, 4, 2, 1, 1, 2, 14, 7]),
      form(2, 'cocoa', 'Cocoa', false, [0, 3, 4, 1, 1, 2, 13, 14]),
      form(3, 'storm', 'Storm', false, [1, 14, 15, 7, 7, 15, 13, 9]),
      form(4, 'sunwing', 'Sunwing', true, [0, 13, 8, 1, 1, 2, 5, 7]),
    ],
    patterns: patterns([
      ['ringtail', 'Ringtail', [[12, 10], [13, 10], [14, 10], [12, 12], [13, 12], [14, 12]]],
      ['mane', 'Mane', [[4, 7], [11, 7], [5, 8], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8]]],
      ['wing-bars', 'Wing Bars', [[1, 4], [2, 4], [13, 4], [14, 4], [1, 6], [2, 6], [13, 6], [14, 6]]],
    ]),
  },
  {
    // Slime jelly dome with a phoenix flame crest and a sun core, ember specks floating inside (light = the
    // jelly's base, accent = the crest's heart and the embers, extra = the flames and the core). Flare is an orange
    // jelly with rose flames, Dawn a rose jelly with orange flames, Honey a gold jelly, Corona lavender with a gold
    // and orange corona.
    id: 19, key: 'sunjelly', name: 'Sunjelly', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'flare', 'Flare', false, [0, 4, 8, 7, 1, 2, 9, 5]),
      form(2, 'dawn', 'Dawn', false, [0, 5, 6, 7, 1, 2, 2, 4]),
      form(3, 'honey', 'Honey', false, [1, 7, 8, 5, 0, 2, 13, 4]),
      form(4, 'corona', 'Corona', true, [0, 13, 15, 7, 1, 2, 8, 4]),
    ],
    patterns: patterns([
      ['core', 'Core', [...box(5, 13, 10, 13), [7, 14], [8, 14]]],
      ['ember-dots', 'Ember Dots', [[6, 7], [9, 6], [1, 11], [13, 11], [3, 13]]],
      ['swirl', 'Swirl', [[7, 6], [8, 6], [9, 6], [10, 7], [10, 8], [9, 8], [8, 8], [8, 7]]],
    ]),
  },
  {
    // Axolotl body with mossy gills, moss patches on the crown and a tiny toadstool on its head (light = the
    // belly, accent = the gills and the moss, extra = the toadstool cap). Bog is a leaf-green axolotl with teal
    // moss, Fern a teal one with sprout moss, Peach a pink one with leaf moss and an orange cap, Glowcap lavender
    // with a gold glowing cap.
    id: 20, key: 'bogalotl', name: 'Bogalotl', kind: 'hybrid', starter: false,
    forms: [
      form(1, 'bog', 'Bog', false, [0, 11, 3, 9, 1, 2, 8, 5]),
      form(2, 'fern', 'Fern', false, [1, 9, 10, 12, 1, 2, 8, 5]),
      form(3, 'peach', 'Peach', false, [0, 6, 2, 11, 1, 2, 12, 4]),
      form(4, 'glowcap', 'Glowcap', true, [0, 13, 8, 12, 1, 2, 6, 7]),
    ],
    patterns: patterns([
      ['clover', 'Clover', [[5, 4], [4, 5], [6, 5], [10, 4], [9, 5], [11, 5], [4, 10]]],
      ['gill-tips', 'Gill Tips', [[1, 3], [14, 3], [1, 6], [2, 6], [13, 6], [14, 6], [1, 8], [14, 8]]],
      ['sprouts', 'Sprouts', [[7, 4], [9, 4], [4, 11], [11, 11], [2, 12], [13, 12]]],
    ]),
  },
];

export function getSpecies(id: number): SpeciesDef | undefined {
  return SPECIES.find((s) => s.id === id);
}
