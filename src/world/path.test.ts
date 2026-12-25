import { describe, expect, test } from 'vitest';
import { findPath, findPathNear } from './path';
import { gridOf } from './testGrid';

const open5 = ['.....', '.....', '.....', '.....', '.....'];

describe('findPath', () => {
  test('findPath on an open 5×5 grid from (0,0) to (4,4) is the 4-step diagonal', () => {
    expect(findPath(gridOf(open5), { tx: 0, ty: 0 }, { tx: 4, ty: 4 })).toEqual([
      { tx: 1, ty: 1 },
      { tx: 2, ty: 2 },
      { tx: 3, ty: 3 },
      { tx: 4, ty: 4 },
    ]);
  });

  test('findPath goes around a wall and never cuts a corner between two closed tiles', () => {
    // Diagonal (1,1)->(2,2) would squeeze between closed (2,1) and (1,2).
    const g = gridOf(['....', '..#.', '.#..', '....']);
    const p = findPath(g, { tx: 0, ty: 0 }, { tx: 3, ty: 3 })!;
    expect(p).not.toBeNull();
    expect(p[p.length - 1]).toEqual({ tx: 3, ty: 3 });
    let prev = { tx: 0, ty: 0 };
    for (const t of p) {
      expect(g.open[t.ty * g.w + t.tx]).toBe(1);
      if (t.tx !== prev.tx && t.ty !== prev.ty) {
        expect(g.open[prev.ty * g.w + t.tx]).toBe(1);
        expect(g.open[t.ty * g.w + prev.tx]).toBe(1);
      }
      prev = t;
    }
    // A single closed orthogonal also blocks the diagonal.
    const h = gridOf(['..', '#.']);
    expect(findPath(h, { tx: 0, ty: 0 }, { tx: 1, ty: 1 })).toEqual([
      { tx: 1, ty: 0 },
      { tx: 1, ty: 1 },
    ]);
  });

  test('findPath returns [] for from = to, and null for a closed or walled-off target', () => {
    const g = gridOf(['..#.', '..#.', '..#.']);
    expect(findPath(g, { tx: 1, ty: 1 }, { tx: 1, ty: 1 })).toEqual([]);
    expect(findPath(g, { tx: 0, ty: 0 }, { tx: 2, ty: 0 })).toBeNull();
    expect(findPath(g, { tx: 0, ty: 0 }, { tx: 3, ty: 0 })).toBeNull();
    expect(findPath(g, { tx: 0, ty: 0 }, { tx: 9, ty: 9 })).toBeNull();
  });

  test('findPath gives the same path every call (deterministic ties)', () => {
    const g = gridOf(open5);
    const a = findPath(g, { tx: 0, ty: 0 }, { tx: 4, ty: 2 });
    for (let i = 0; i < 5; i++) expect(findPath(g, { tx: 0, ty: 0 }, { tx: 4, ty: 2 })).toEqual(a);
    expect(a).toHaveLength(4);
    // Two equal-cost routes (E then SE, or SE then E): the tie order pins the diagonal first.
    expect(findPath(gridOf(['...', '...', '...']), { tx: 0, ty: 0 }, { tx: 2, ty: 1 })).toEqual([
      { tx: 1, ty: 1 },
      { tx: 2, ty: 1 },
    ]);
  });
});

describe('findPathNear', () => {
  test('findPathNear stops beside a closed goal, never on it; [] when already beside it; null when every side is closed', () => {
    const g = gridOf(['.....', '..#..', '.....']);
    const goal = { tx: 2, ty: 1 };
    const p = findPathNear(g, { tx: 0, ty: 1 }, goal)!;
    expect(p).toEqual([{ tx: 1, ty: 1 }]);
    expect(findPathNear(g, { tx: 1, ty: 1 }, goal)).toEqual([]);
    const boxed = gridOf(['###', '#.#', '###']);
    expect(findPathNear(boxed, { tx: 1, ty: 1 }, { tx: 1, ty: 1 })).toBeNull();
    const walled = gridOf(['.#...', '.#...', '.#.#.', '.#...']);
    expect(findPathNear(walled, { tx: 0, ty: 0 }, { tx: 3, ty: 2 })).toBeNull();
  });

  test('findPathNear with range 2 picks the cheapest candidate', () => {
    const g = gridOf(['.......', '.......', '.......']);
    const goal = { tx: 5, ty: 1 };
    expect(findPathNear(g, { tx: 0, ty: 1 }, goal, 2)).toEqual([
      { tx: 1, ty: 1 },
      { tx: 2, ty: 1 },
      { tx: 3, ty: 1 },
    ]);
    expect(findPathNear(g, { tx: 0, ty: 1 }, goal, 1)).toHaveLength(3 + 1);
  });
});
