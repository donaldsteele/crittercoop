// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PALETTE, SNACK_FACES } from '../data';
import { EXPEDITION_ICONS } from './expeditionArt';
import { GAME_SPRITES, faceSprite } from './gameArt';
import { SPAR_ICONS } from './sparArt';
import { OVERLAY_ICONS, TRIP_ICONS } from './soft/softIcons';

const root = new URL('../../public/', import.meta.url);

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(new URL(path, root)));
}

// Since soft art phase 2 the pets, their eggs and their hats are drawn in code (src/render/soft/), and since phase 3 the
// overlays, the spar icons and the expedition icons: their sheets are gone, and their text grids are kept in art/old/ for
// the dev gallery's old-beside-new view only.
const SHEETS = ['arena', 'games'];

describe('sprite sheets', () => {
  it('public/sprites holds only the sheets still drawn from pixels: arena and games', () => {
    const files = readdirSync(new URL('sprites/', root)).sort();
    expect(files).toEqual(SHEETS.map((k) => `${k}.png`));
  });

  it('the pipeline builds only those sheets and the icon, and no pet, egg, hat, overlay, spar or expedition grid is left in art/sprites', async () => {
    const script = new URL('../../scripts/build-sprites.mjs', import.meta.url).href;
    const { SPECIAL } = (await import(/* @vite-ignore */ script)) as { SPECIAL: Record<string, { frames: string[]; size: number }> };
    expect(Object.keys(SPECIAL).sort()).toEqual([...SHEETS, 'icon'].sort());
    const grids = readdirSync(new URL('../../art/sprites/', import.meta.url)).sort();
    expect(grids).toEqual([...SHEETS, 'icon'].sort().map((k) => `${k}.txt`));
  });
});

/** Every opaque pixel is fully opaque and a palette colour (so never black). */
function expectPaletteOnly(png: PNG, name: string): void {
  const palette = new Set(PALETTE.map((hex) => hex.slice(1)));
  for (let i = 0; i < png.width * png.height; i++) {
    const a = png.data[i * 4 + 3];
    if (a === 0) continue;
    const hex = Array.from(png.data.subarray(i * 4, i * 4 + 3), (v) => v.toString(16).padStart(2, '0')).join('');
    const where = `${name}: #${hex} at ${i % png.width},${Math.floor(i / png.width)}`;
    expect(a, where).toBe(255);
    expect(palette.has(hex), where).toBe(true);
  }
}

/** Number of opaque pixels in square cell `c` (side `size`) of a horizontal sheet. */
function opaqueInCell(png: PNG, c: number, size: number): number {
  let n = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (png.data[(y * png.width + c * size + x) * 4 + 3] !== 0) n++;
  }
  return n;
}

describe('overlays and icons', () => {
  it.each([
    ['sprites/arena.png', 32, 6], // thunder, the-dark, water, loud-noises, bugs, ghosts
    ['sprites/games.png', 32, GAME_SPRITES.length], // berry, fish, honey, beetle, cake, puff, pebble, star, log, rock, card, heart, note, visitor, mole, bee, hole, bush, berryGreen, bobber, tuft, mushroom, thorn, stirPot, stirArrow
  ])('%s is a row of %i px cells (%i of them) in palette colours, none empty', (path, size, cells) => {
    const png = readPng(path);
    expect([png.width, png.height]).toEqual([size * cells, size]);
    expectPaletteOnly(png, path);
    for (let c = 0; c < cells; c++) expect(opaqueInCell(png, c, size), `${path} cell ${c}`).toBeGreaterThan(0);
  });

  it.each([
    ['icons/icon-192.png', 192],
    ['icons/icon-512.png', 512],
    ['icons/icon-maskable-512.png', 512],
    ['icons/apple-touch-icon.png', 180],
  ])('%s is %i square and opaque', (path, size) => {
    const png = readPng(path);
    expect([png.width, png.height]).toEqual([size, size]);
    for (let i = 3; i < png.data.length; i += 4) expect(png.data[i]).toBe(255);
  });
});

describe('game sprites', () => {
  const cellPixels = (png: PNG, c: number): string => {
    const rows: string[] = [];
    for (let y = 0; y < 32; y++) rows.push(png.data.subarray((y * png.width + c * 32) * 4, (y * png.width + c * 32 + 32) * 4).join(','));
    return rows.join(';');
  };

  it('--cells in theme.css (the .game-card-face sheet width) equals GAME_SPRITES.length, the one source of the count', () => {
    const css = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
    const found = [...css.matchAll(/--cells:\s*(\d+)\s*;/g)].map((m) => Number(m[1]));
    expect(found).toEqual([GAME_SPRITES.length]);
  });

  it('the first six GAME_SPRITES are the snack faces', () => {
    expect(SNACK_FACES.map((_, i) => faceSprite(i))).toEqual(GAME_SPRITES.slice(0, 6));
    expect(() => faceSprite(6)).toThrow(RangeError);
  });

  it('the six face cells are pairwise different', () => {
    const png = readPng('sprites/games.png');
    const cells = new Set(SNACK_FACES.map((_, c) => cellPixels(png, c)));
    expect(cells.size).toBe(6);
  });
});

describe('the old icon grids (the dev gallery only)', () => {
  /** The frame keys of a grid file in art/old/, in file order. */
  const frames = (name: string): string[] =>
    [...readFileSync(new URL(`../../art/old/${name}.txt`, import.meta.url), 'utf8').matchAll(/^# frame: (\S+)$/gm)].map((m) => m[1]!);

  it('keep the old sheets\' cells in the order the soft icons are listed: the overlays, the spar icons, the trip icons with old-orchard last', () => {
    expect(frames('overlays')).toEqual([...OVERLAY_ICONS]);
    expect(frames('spar')).toEqual([...SPAR_ICONS]);
    expect(frames('expedition')).toEqual([...EXPEDITION_ICONS]);
    expect(EXPEDITION_ICONS[EXPEDITION_ICONS.length - 1]).toBe('old-orchard');
    expect(TRIP_ICONS).toEqual(EXPEDITION_ICONS.map((k) => `trip:${k}`));
  });
});
