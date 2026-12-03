import { describe, expect, it } from 'vitest';
import { indexFromRgba, maskPixels } from './sprites';
import { colorsFor } from './recolor';
import { sizeScale } from './petRenderer';
import { PALETTE, ROLE_KEY_RGB, ROLE_ORDER, SPECIES } from '../data';

describe('indexFromRgba', () => {
  it('maps each key colour to its role index and alpha 0 to 0', () => {
    const w = ROLE_ORDER.length + 1;
    const rgba = new Uint8ClampedArray(w * 4);
    ROLE_ORDER.forEach((role, i) => {
      const [r, g, b] = ROLE_KEY_RGB[role];
      rgba.set([r, g, b, 255], i * 4);
    });
    rgba.set([12, 34, 56, 0], ROLE_ORDER.length * 4);
    const out = indexFromRgba(rgba, w, 1);
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);
  });

  it('throws on #123456 with the pixel coordinates', () => {
    const rgba = new Uint8ClampedArray(2 * 2 * 4);
    rgba.set([0x12, 0x34, 0x56, 255], (1 * 2 + 1) * 4);
    expect(() => indexFromRgba(rgba, 2, 2)).toThrow(/\(1, 1\)/);
  });
});

describe('colorsFor', () => {
  it('gives 9 entries with null first', () => {
    const form = SPECIES[0]!.forms[0]!;
    const c = colorsFor(form);
    expect(c).toHaveLength(9);
    expect(c[0]).toBeNull();
    expect(c[1]).toBe(PALETTE[form.colors.outline]);
    expect(c[8]).toBe(PALETTE[form.colors.extra]);
  });
});

describe('sizeScale', () => {
  it("sizeScale('small', 1) === 1", () => {
    expect(sizeScale('small', 1)).toBe(1);
    expect(sizeScale('small', 4)).toBe(3);
    expect(sizeScale('normal', 4)).toBe(4);
    expect(sizeScale('chonky', 4)).toBe(5);
  });
});

describe('maskPixels', () => {
  it('lists every non-transparent [x, y] of the frame, row by row', () => {
    const sprite = { w: 2, h: 2, frames: [new Uint8Array([7, 0, 0, 7]), new Uint8Array([0, 7, 7, 0])] };
    expect(maskPixels(sprite, 0)).toEqual([[0, 0], [1, 1]]);
    expect(maskPixels(sprite, 1)).toEqual([[1, 0], [0, 1]]);
    expect(maskPixels(sprite, 2)).toEqual([]);
  });
});
