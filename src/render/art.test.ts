// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PALETTE, SPECIES } from '../data';
import { FRAME_ORDER, indexFromRgba } from './sprites';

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

describe('overlays and icons', () => {
  it('the overlay sheet is 32×8 and drawn in palette colours', () => {
    const png = readPng('sprites/overlays.png');
    expect([png.width, png.height]).toEqual([32, 8]);
    const palette = new Set(PALETTE.map((hex) => hex.slice(1)));
    for (let i = 0; i < png.width * png.height; i++) {
      if (png.data[i * 4 + 3] === 0) continue;
      const hex = Array.from(png.data.subarray(i * 4, i * 4 + 3), (v) => v.toString(16).padStart(2, '0')).join('');
      expect(palette.has(hex), `#${hex} at ${i % png.width},${Math.floor(i / png.width)}`).toBe(true);
    }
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
