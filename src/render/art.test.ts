// @vitest-environment node
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PALETTE, SNACK_FACES } from '../data';
import { EXPEDITION_ICONS } from './expeditionArt';
import { GAME_SPRITES, faceSprite } from './gameArt';
import { ARENA_PROPS, SPAR_ICONS } from './sparArt';
import { OVERLAY_ICONS, TRIP_ICONS } from './soft/softIcons';

const root = new URL('../../public/', import.meta.url);

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(new URL(path, root)));
}

// Since soft art phase 2 the pets, their eggs and their hats are drawn in code (src/render/soft/), and since phase 3
// everything else: the overlays, the spar icons, the expedition icons, the game sprites and the arena props. Their
// sheets are gone, and their text grids are kept in art/old/ for the dev gallery's old-beside-new view only.
describe('sprite sheets', () => {
  it('there is no public/sprites: the game loads no sprite sheet', () => {
    expect(existsSync(new URL('sprites/', root))).toBe(false);
  });

  it('the pipeline builds only the icon, and no other grid is left in art/sprites', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { SPECIAL } = (await import(/* @vite-ignore */ script)) as { SPECIAL: Record<string, { frames: string[]; size: number }> };
    expect(Object.keys(SPECIAL)).toEqual(['icon']);
    const grids = readdirSync(new URL('../../art/sprites/', import.meta.url)).sort();
    expect(grids).toEqual(['icon.txt']);
  });
});

/** Every pixel is fully opaque and a palette colour (so never black). */
function expectPaletteOnly(png: PNG, name: string): void {
  const palette = new Set(PALETTE.map((hex) => parseInt(hex.slice(1), 16)));
  const d = png.data;
  let bad: string | undefined; // the first pixel that is not opaque or not a palette colour (one check: 262,144 expects are slow)
  for (let i = 0; i < png.width * png.height && bad === undefined; i++) {
    const rgb = (d[i * 4]! << 16) | (d[i * 4 + 1]! << 8) | d[i * 4 + 2]!;
    if (d[i * 4 + 3] !== 255 || !palette.has(rgb)) bad = `#${rgb.toString(16).padStart(6, '0')} alpha ${d[i * 4 + 3]} at ${i % png.width},${Math.floor(i / png.width)}`;
  }
  expect(bad, name).toBeUndefined();
}

describe('app icons', () => {
  it.each([
    ['icons/icon-192.png', 192],
    ['icons/icon-512.png', 512],
    ['icons/icon-maskable-512.png', 512],
    ['icons/apple-touch-icon.png', 180],
  ])('%s is %i square, opaque and in palette colours', (path, size) => {
    const png = readPng(path);
    expect([png.width, png.height]).toEqual([size, size]);
    expectPaletteOnly(png, path);
  });
});

describe('game sprites', () => {
  // (since soft art phase 3 they are drawn in code: "--cells in theme.css equals GAME_SPRITES.length" and "the six face
  // cells are pairwise different" went with games.png; softGameArt.test.ts checks the six faces differ by outline)
  it('the first six GAME_SPRITES are the snack faces', () => {
    expect(SNACK_FACES.map((_, i) => faceSprite(i))).toEqual(GAME_SPRITES.slice(0, 6));
    expect(() => faceSprite(6)).toThrow(RangeError);
  });

  it('no page rule still reads the games sheet', () => {
    const css = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/games\.png|--cells/);
  });
});

describe('the old icon grids (the dev gallery only)', () => {
  /** The frame keys of a grid file in art/old/, in file order. */
  const frames = (name: string): string[] =>
    [...readFileSync(new URL(`../../art/old/${name}.txt`, import.meta.url), 'utf8').matchAll(/^# frame: (\S+)$/gm)].map((m) => m[1]!);

  it('keep the old sheets\' cells in the order the soft icons are listed: the overlays, the spar icons, the trip icons with old-orchard last, the game sprites, the arena props', () => {
    expect(frames('overlays')).toEqual([...OVERLAY_ICONS]);
    expect(frames('spar')).toEqual([...SPAR_ICONS]);
    expect(frames('expedition')).toEqual([...EXPEDITION_ICONS]);
    expect(EXPEDITION_ICONS[EXPEDITION_ICONS.length - 1]).toBe('old-orchard');
    expect(TRIP_ICONS).toEqual(EXPEDITION_ICONS.map((k) => `trip:${k}`));
    // the game sprites' old cells, then the empty heart, which never had one
    expect([...frames('games'), 'heartEmpty']).toEqual([...GAME_SPRITES]);
    expect(frames('arena')).toEqual([...ARENA_PROPS]);
  });
});
