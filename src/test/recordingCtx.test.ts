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
    expect(bounds()).toEqual({ x0: 5, y0: 5, x1: 54, y1: 52 });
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
});
