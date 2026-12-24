import { describe, expect, test } from 'vitest';
import { makeGrid } from './grid';
import { KEEPER_SPEED, startWalk, stepKey, stepWalker, walkFrame, walkerAt } from './walker';

const row = (n: number) => Array.from({ length: n }, (_, i) => ({ tx: i + 1, ty: 0 }));

describe('walker', () => {
  test('stepWalker moves 72 px per second along the path, carries leftover distance across tiles and empties the path on arrival', () => {
    let w = startWalk(walkerAt({ tx: 0, ty: 0 }), row(3));
    w = stepWalker(w, 100);
    expect(w.pos).toEqual({ x: 16 + 7.2, y: 16 });
    // 0.5 s total more: 36 px => crosses a tile boundary with leftover carried.
    for (let i = 0; i < 4; i++) w = stepWalker(w, 100);
    expect(w.pos.x).toBeCloseTo(16 + 36, 6);
    expect(w.path).toHaveLength(2);
    for (let i = 0; i < 30; i++) w = stepWalker(w, 100);
    expect(w.path).toEqual([]);
    expect(w.pos).toEqual({ x: 3 * 32 + 16, y: 16 });
    expect(w.walked).toBeCloseTo(96, 6);
    expect(KEEPER_SPEED).toBe(72);
  });

  test('stepWalker clamps a 5 s frame to 100 ms of movement', () => {
    const w = stepWalker(startWalk(walkerAt({ tx: 0, ty: 0 }), row(5)), 5000);
    expect(w.pos.x).toBeCloseTo(16 + 7.2, 6);
  });

  test('facing follows the segment: right, then up; an idle walker is returned as itself', () => {
    let w = startWalk(walkerAt({ tx: 0, ty: 1 }), [{ tx: 1, ty: 1 }, { tx: 1, ty: 0 }]);
    w = stepWalker(w, 100);
    expect(w.facing).toBe('right');
    for (let i = 0; i < 6; i++) w = stepWalker(w, 100);
    expect(w.facing).toBe('up');
    const idle = walkerAt({ tx: 0, ty: 0 }, 'left');
    expect(stepWalker(idle, 100)).toBe(idle);
  });

  test('walkFrame is 0 idle and alternates 1, 2 every 12 px walked', () => {
    const idle = walkerAt({ tx: 0, ty: 0 });
    expect(walkFrame(idle)).toBe(0);
    const at = (walked: number) => walkFrame({ ...idle, path: [{ tx: 1, ty: 0 }], walked });
    expect(at(0)).toBe(1);
    expect(at(11.9)).toBe(1);
    expect(at(12)).toBe(2);
    expect(at(24)).toBe(1);
  });

  test('stepKey steps one open tile in a direction and only turns when that tile is closed', () => {
    const g = makeGrid(3, 3, (tx, ty) => !(tx === 2 && ty === 1));
    const w = walkerAt({ tx: 1, ty: 1 });
    const up = stepKey(g, w, 'up');
    expect(up.path).toEqual([{ tx: 1, ty: 0 }]);
    expect(up.facing).toBe('up');
    const blocked = stepKey(g, w, 'right');
    expect(blocked.path).toEqual([]);
    expect(blocked.facing).toBe('right');
    expect(stepKey(g, walkerAt({ tx: 0, ty: 0 }), 'left').path).toEqual([]);
  });
});
