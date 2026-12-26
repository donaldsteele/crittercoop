import { describe, expect, it } from 'vitest';
import { roundRectPath } from '../render/soft/softKit';
import { fillCtx } from './fillCtx';

describe('fillCtx', () => {
  it('arcTo rounds a corner as the canvas does: a rounded rectangle leaves its corners empty and fills its sides', () => {
    const f = fillCtx();
    f.ctx.beginPath();
    roundRectPath(f.ctx, 10, 10, 40, 30, 8);
    f.ctx.fill();
    // the very corners are outside the rounding; just inside the arc is painted
    for (const [x, y] of [[10.5, 10.5], [49.5, 10.5], [49.5, 39.5], [10.5, 39.5]] as const) expect(f.paintedAt(x, y), `${x}, ${y}`).toBe(false);
    for (const [x, y] of [[13.5, 13.5], [46.5, 13.5], [46.5, 36.5], [13.5, 36.5]] as const) expect(f.paintedAt(x, y), `${x}, ${y}`).toBe(true);
    // a row through the middle is the full width; a row 1 unit from the top is narrowed by the rounding
    const mid = f.span(25, 30)!;
    expect(mid[0]).toBeCloseTo(10, 1);
    expect(mid[1]).toBeCloseTo(50, 1);
    const top = f.span(11, 30)!;
    const inset = 8 - Math.sqrt(8 * 8 - 7 * 7); // the arc's x at 1 unit below the top
    expect(top[0]).toBeCloseTo(10 + inset, 0);
    expect(top[1]).toBeCloseTo(50 - inset, 0);
  });

  it('arcTo with a zero radius, or along a straight line, is a line to its first point', () => {
    const f = fillCtx();
    f.ctx.beginPath();
    f.ctx.moveTo(0, 0);
    f.ctx.arcTo(20, 0, 20, 20, 0);
    f.ctx.arcTo(20, 20, 20, 40, 5); // straight on: no corner to round
    f.ctx.lineTo(0, 40);
    f.ctx.closePath();
    f.ctx.fill();
    expect(f.paintedAt(19.5, 0.5)).toBe(true);
    expect(f.span(10, 10)).toEqual([expect.closeTo(0, 1), expect.closeTo(20, 1)]);
    expect(f.span(30, 5)).toEqual([expect.closeTo(0, 1), expect.closeTo(10, 1)]);
  });
});
