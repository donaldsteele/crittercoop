import { describe, expect, it } from 'vitest';
import { colorsFor } from './recolor';
import { sizeScale } from './petRenderer';
import { PALETTE, SPECIES } from '../data';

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
