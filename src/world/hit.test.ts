import { describe, expect, test } from 'vitest';
import { MIN_WORLD_TAP, hitAt, tapBox, type Hittable } from './hit';

describe('world hit-testing', () => {
  test('tapBox grows a 32 px pet box to 44 about its centre and keeps a bigger box', () => {
    expect(MIN_WORLD_TAP).toBe(44);
    expect(tapBox({ x: 100, y: 50, w: 32, h: 32 })).toEqual({ x: 94, y: 44, w: 44, h: 44 });
    expect(tapBox({ x: 0, y: 0, w: 128, h: 64 })).toEqual({ x: 0, y: 0, w: 128, h: 64 });
    expect(tapBox({ x: 10, y: 10, w: 64, h: 20 })).toEqual({ x: 10, y: -2, w: 64, h: 44 });
  });

  test('hitAt returns the front-most (greatest feet) item under the point, the later one on a tie, undefined on empty ground', () => {
    const items: Hittable[] = [
      { id: 'house', box: { x: 0, y: 0, w: 128, h: 64 }, feet: 64 },
      { id: 'pet', box: { x: 40, y: 30, w: 32, h: 32 }, feet: 62 },
      { id: 'pet2', box: { x: 50, y: 40, w: 32, h: 32 }, feet: 72 },
      { id: 'pet3', box: { x: 50, y: 40, w: 32, h: 32 }, feet: 72 },
    ];
    expect(hitAt({ x: 10, y: 10 }, items)).toBe('house');
    expect(hitAt({ x: 45, y: 35 }, items.slice(0, 2))).toBe('house');
    expect(hitAt({ x: 60, y: 50 }, items)).toBe('pet3');
    expect(hitAt({ x: 60, y: 50 }, items.slice(0, 3))).toBe('pet2');
    // the grown tap box: 6 px outside a 32 px box still hits
    expect(hitAt({ x: 35, y: 35 }, [items[1]!])).toBe('pet');
    expect(hitAt({ x: 300, y: 300 }, items)).toBeUndefined();
    expect(hitAt({ x: 0, y: 0 }, [])).toBeUndefined();
  });

  test('on a feet tie, the item whose own box holds the point beats a neighbour reached only by its grown tap box', () => {
    const beds: Hittable[] = [17, 18, 19].map((tx) => ({ id: `bed-${tx}`, box: { x: tx * 32, y: 480, w: 32, h: 32 }, feet: 512 }));
    for (const [i, tx] of [17, 18, 19].entries()) {
      expect(hitAt({ x: (tx + 1) * 32 - 2, y: 496 }, beds)).toBe(beds[i]!.id);
      expect(hitAt({ x: tx * 32 + 1, y: 496 }, beds)).toBe(beds[i]!.id);
    }
    // just outside the row, the grown box still reaches the end bed
    expect(hitAt({ x: 17 * 32 - 4, y: 496 }, beds)).toBe('bed-17');
  });
});
