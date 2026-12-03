// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PALETTE, SNACK_FACES, SPECIES } from '../data';
import { FRAME_ORDER, indexFromRgba } from './sprites';
import { GAME_SPRITES, faceSprite } from './gameArt';

const root = new URL('../../public/', import.meta.url);

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(new URL(path, root)));
}

/** Role indices of frame `f` (16×16) cut out of a horizontal sheet. */
function frameIndices(png: PNG, f: number): Uint8Array {
  const rgba = new Uint8ClampedArray(16 * 16 * 4);
  for (let y = 0; y < 16; y++) {
    const start = (y * png.width + f * 16) * 4;
    rgba.set(png.data.subarray(start, start + 16 * 4), y * 16 * 4);
  }
  return indexFromRgba(rgba, 16, 16);
}

describe('pet sprite sheets', () => {
  it('every species has a 96×16 sheet', () => {
    for (const s of SPECIES) {
      const png = readPng(`sprites/${s.key}.png`);
      expect([s.key, png.width, png.height]).toEqual([s.key, 16 * FRAME_ORDER.length, 16]);
    }
  });

  it('the egg sheet is 48×16', () => {
    const png = readPng('sprites/egg.png');
    expect([png.width, png.height]).toEqual([48, 16]);
  });

  it('every pixel is a role key colour or transparent', () => {
    for (const key of [...SPECIES.map((s) => s.key), 'egg']) {
      const png = readPng(`sprites/${key}.png`);
      expect(() => indexFromRgba(new Uint8ClampedArray(png.data), png.width, png.height), key).not.toThrow();
    }
  });

  it('pattern pixels land on non-transparent idle0 pixels', () => {
    for (const s of SPECIES) {
      const idle0 = frameIndices(readPng(`sprites/${s.key}.png`), FRAME_ORDER.indexOf('idle0'));
      for (const p of s.patterns) {
        if (p.key !== 'none') expect(p.pixels.length, `${s.key}/${p.key}`).toBeGreaterThan(0);
        for (const [x, y] of p.pixels) {
          expect(idle0[y * 16 + x], `${s.key}/${p.key} at (${x}, ${y})`).not.toBe(0);
        }
      }
    }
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
  it('the overlay sheet is 32×8 and drawn in palette colours', () => {
    const png = readPng('sprites/overlays.png');
    expect([png.width, png.height]).toEqual([32, 8]);
    expectPaletteOnly(png, 'overlays');
  });

  it.each([
    ['sprites/spar.png', 8, 8], // pounce, guard, trick, flinch, hit, crit, ribbon, shield
    ['sprites/arena.png', 16, 6], // thunder, the-dark, water, loud-noises, bugs, ghosts
    ['sprites/expedition.png', 16, 6], // mossy-woods, crystal-caves, cloud-peaks, sunken-shore, note, signpost
    ['sprites/games.png', 16, 12], // berry, fish, honey, beetle, cake, puff, pebble, star, log, rock, card, heart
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
    for (let y = 0; y < 16; y++) rows.push(png.data.subarray((y * png.width + c * 16) * 4, (y * png.width + c * 16 + 16) * 4).join(','));
    return rows.join(';');
  };

  it('GAME_SPRITES has 12 cells, the first six being the snack faces', () => {
    expect(GAME_SPRITES).toHaveLength(12);
    expect(SNACK_FACES.map((_, i) => faceSprite(i))).toEqual(GAME_SPRITES.slice(0, 6));
    expect(() => faceSprite(6)).toThrow(RangeError);
  });

  it('the six face cells are pairwise different', () => {
    const png = readPng('sprites/games.png');
    const cells = new Set(SNACK_FACES.map((_, c) => cellPixels(png, c)));
    expect(cells.size).toBe(6);
  });
});
