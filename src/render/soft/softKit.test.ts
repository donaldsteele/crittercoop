import { describe, expect, it } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { rng, shade, softLook, SOFT_DENSITY_MAX, softDensity } from './softKit';

describe('rng', () => {
  it('repeats for a seed, stays in [0, 1) and differs between seeds', () => {
    const five = (seed: number): number[] => {
      const r = rng(seed);
      return Array.from({ length: 5 }, () => r());
    };
    expect(five(7)).toEqual(five(7));
    expect(five(7).every((n) => n >= 0 && n < 1)).toBe(true);
    expect(five(8)).not.toEqual(five(7));
  });
});

describe('shade', () => {
  it('goes toward black below 0 and white above', () => {
    expect(shade('#808080', 0)).toBe('#808080');
    expect(shade('#808080', 1)).toBe('#ffffff');
    expect(shade('#808080', -1)).toBe('#000000');
    expect(shade('#808080', 0.5)).toBe('#c0c0c0');
  });
});

describe('softLook', () => {
  const seasons: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];
  it('is summer when no season is given', () => {
    expect(softLook(undefined)).toEqual(softLook('summer'));
    expect(softLook()).toEqual(softLook('summer'));
  });
  it('has its own grass for each season', () => {
    const grass = new Set(seasons.map((s) => softLook(s).grass.join()));
    expect(grass.size).toBe(4);
  });
  it('gives the seasons their touches, and winter no flowers', () => {
    expect(softLook('winter').flowers).toHaveLength(0);
    expect(softLook('winter').touch).toBe('snow');
    expect(softLook('spring').touch).toBe('blossom');
    expect(softLook('autumn').touch).toBe('leaves');
    expect(softLook('summer').touch).toBe('none');
    expect(softLook('summer').flowers.length).toBeGreaterThan(0);
  });
  it('only holds #rrggbb colours', () => {
    for (const s of seasons) {
      const look = softLook(s);
      const hexes = [...look.grass, ...look.blade, ...look.path, ...look.cliff, ...look.bankTop, ...look.water, look.shore, ...look.fence, ...look.wood, ...look.leaf, ...look.flowers];
      for (const h of hexes) expect(h).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('softDensity', () => {
  it('clamps devicePixelRatio to 1..2', () => {
    const at = (dpr: number | undefined): number => {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: dpr });
      return softDensity();
    };
    expect(SOFT_DENSITY_MAX).toBe(2);
    expect(at(1)).toBe(1);
    expect(at(1.5)).toBe(1.5);
    expect(at(3)).toBe(2);
    expect(at(0.5)).toBe(1);
    expect(at(undefined)).toBe(1);
    at(1);
  });
});

describe('colour helpers', () => {
  it('rgba takes a hex or an rgba colour to a new alpha', async () => {
    const { rgba, mix } = await import('./softKit');
    expect(rgba('#102030', 0.5)).toBe('rgba(16,32,48,0.5)');
    expect(rgba('rgba(1,2,3,0.22)', 0)).toBe('rgba(1,2,3,0)');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#102030', '#102030', 0.3)).toBe('#102030');
  });
});
