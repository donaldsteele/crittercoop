import { describe, expect, it } from 'vitest';
import { recordingCtx } from './recordingCtx';

describe('recordingCtx', () => {
  it('has no bounds until something is drawn', () => {
    expect(recordingCtx().bounds()).toBeNull();
  });

  it('follows translate, scale and save/restore into outermost coordinates', () => {
    const { ctx, bounds, ops } = recordingCtx();
    ctx.save();
    ctx.scale(2, 2);
    ctx.translate(10, 5);
    ctx.fillRect(0, 0, 4, 3);
    ctx.restore();
    expect(bounds()).toEqual({ x0: 20, y0: 10, x1: 28, y1: 16 });
    ctx.fillRect(100, 100, 1, 1);
    expect(bounds()).toEqual({ x0: 20, y0: 10, x1: 101, y1: 101 });
    expect(ops[0]).toEqual(['save']);
  });

  it('bounds a filled path, not an unfilled one, and an ellipse', () => {
    const { ctx, bounds } = recordingCtx();
    ctx.beginPath();
    ctx.arc(10, 10, 5, 0, 7);
    expect(bounds()).toBeNull();
    ctx.fill();
    expect(bounds()).toEqual({ x0: 5, y0: 5, x1: 15, y1: 15 });
    ctx.beginPath();
    ctx.ellipse(50, 50, 4, 2, 0, 0, 7);
    ctx.stroke();
    expect(bounds()).toEqual({ x0: 5, y0: 5, x1: 54.5, y1: 52.5 });
  });

  it('handles setTransform, drawImage forms and gradient stubs', () => {
    const { ctx, bounds } = recordingCtx();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.drawImage({ width: 6, height: 4 } as unknown as CanvasImageSource, 1, 1);
    expect(bounds()).toEqual({ x0: 2, y0: 2, x1: 14, y1: 10 });
    const gr = ctx.createLinearGradient(0, 0, 1, 1);
    expect(() => gr.addColorStop(0, '#000')).not.toThrow();
    ctx.fillStyle = gr;
    expect(ctx.fillStyle).toBe(gr);
  });

  it('records unknown methods as no-ops instead of throwing', () => {
    const { ctx, ops } = recordingCtx();
    ctx.setLineDash([2, 3]);
    ctx.clip();
    expect(ctx.createPattern({} as CanvasImageSource, 'repeat')).toBeTruthy();
    ctx.fillText('a', 0, 0);
    ctx.strokeText('a', 0, 0);
    expect(ctx.measureText('a').width).toBe(0);
    ctx.arcTo(0, 0, 1, 1, 2);
    expect((ctx as unknown as { somethingNew(): unknown }).somethingNew()).toBeUndefined();
    expect(ops.map((o) => o[0])).toEqual(expect.arrayContaining(['setLineDash', 'clip', 'createPattern', 'fillText', 'strokeText', 'arcTo', 'somethingNew']));
    expect(ctx.fillStyle).toBeUndefined();
  });

  it('is not a thenable, a matcher, JSON-able, a DOM node or an element: those keys and symbols read undefined', async () => {
    const { ctx } = recordingCtx();
    const c = ctx as unknown as Record<string | symbol, unknown>;
    for (const k of ['then', 'asymmetricMatch', 'toJSON', 'nodeType', '$$typeof']) expect(c[k], k).toBeUndefined();
    expect(c[Symbol.iterator]).toBeUndefined();
    expect(c[Symbol.toPrimitive]).toBeUndefined();
    // awaiting it gives the context back instead of hanging on a `then` that never calls back
    const back = await Promise.resolve(ctx);
    expect(back === ctx).toBe(true);
  });

  it('adds half the line width to a stroked path', () => {
    const { ctx, bounds } = recordingCtx();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(20, 10);
    ctx.stroke();
    expect(bounds()).toEqual({ x0: 8, y0: 8, x1: 22, y1: 12 });
  });
});
