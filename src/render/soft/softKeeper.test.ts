import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Facing } from '../../world/grid';
import { recordingCtx } from '../../test/recordingCtx';
import { clearPictures, pictureCount, setCanvasFactory } from './softCache';
import { KEEPER_ART, KEEPER_BOB, drawSoftKeeper, paintSoftKeeper, type SoftKeeperLook } from './softKeeper';

const STYLES = ['short', 'long', 'curly', 'tied'] as const;
const FACINGS: readonly Facing[] = ['down', 'up', 'right', 'left'];
const FRAMES = [0, 1, 2] as const;

const LOOK: SoftKeeperLook = { skin: '#dfa77e', skinShade: '#c98a5f', hair: '#ef8f4f', hairLight: '#f7c84a', shirt: '#e46a8c', style: 'curly' };
const styled = (style: string): SoftKeeperLook => ({ ...LOOK, style });

/** No canvas at all, so drawSoftKeeper paints straight onto the context it is given. */
const noCanvas = (): undefined => undefined;

/** A canvas stand-in whose 2D context records (and draws nothing), so pictures can be made in jsdom. */
function recordingCanvas(w: number, h: number): HTMLCanvasElement {
  const { ctx } = recordingCtx();
  return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

/** The calls with every colour taken out (fill and stroke styles, gradients): only the shapes drawn, and where. */
function geometry(ops: unknown[][]): string {
  const colour = (o: unknown[]): boolean =>
    (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle')) || o[0] === 'addColorStop' || o[0] === 'createLinearGradient' || o[0] === 'createRadialGradient';
  return JSON.stringify(ops.filter((o) => !colour(o)));
}

/** Paints the keeper into its art box, top-left at the origin, on a recording context. */
function painted(look: SoftKeeperLook, facing: Facing, frame: 0 | 1 | 2) {
  const rec = recordingCtx();
  paintSoftKeeper(rec.ctx, look, facing, frame);
  return rec;
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

describe('paintSoftKeeper', () => {
  it('paints every hairstyle, facing and frame inside the 48 px box, standing on its bottom edge', () => {
    expect(KEEPER_ART).toBe(48);
    for (const style of STYLES) for (const facing of FACINGS) for (const frame of FRAMES) {
      const { ops, bounds } = painted(styled(style), facing, frame);
      const where = `${style} ${facing} ${frame}`;
      expect(ops.filter((o) => o[0] === 'fill').length, where).toBeGreaterThan(10);
      const b = bounds()!;
      expect(b.x0, where).toBeGreaterThanOrEqual(0);
      expect(b.y0, where).toBeGreaterThanOrEqual(0);
      expect(b.x1, where).toBeLessThanOrEqual(KEEPER_ART);
      expect(b.y1, where).toBeLessThanOrEqual(KEEPER_ART);
      // the feet (and the shadow round them) reach the box's bottom edge, as the old keeper's did
      expect(b.y1, where).toBeGreaterThan(KEEPER_ART - 1);
      // never a stray shape far outside the figure: the keeper is about as wide as its head and hair
      expect(b.x1 - b.x0, where).toBeLessThan(36);
    }
  });

  it('draws the four hairstyles as four different shapes from every side', () => {
    for (const facing of FACINGS) for (const frame of FRAMES) {
      const shapes = STYLES.map((style) => geometry(painted(styled(style), facing, frame).ops));
      expect(new Set(shapes).size, `${facing} ${frame}`).toBe(STYLES.length);
    }
  });

  it('frames 1 and 2 are two different steps, each unlike standing', () => {
    expect(KEEPER_BOB).toEqual([0, 1, 1]);
    for (const style of STYLES) for (const facing of FACINGS) {
      const [stand, one, two] = FRAMES.map((f) => geometry(painted(styled(style), facing, f).ops));
      expect(one, `${style} ${facing}`).not.toBe(stand);
      expect(two, `${style} ${facing}`).not.toBe(stand);
      expect(two, `${style} ${facing}`).not.toBe(one);
    }
  });

  it('left is right mirrored: its bounds reflect about the box centre line', () => {
    for (const style of STYLES) for (const frame of FRAMES) {
      const r = painted(styled(style), 'right', frame).bounds()!;
      const l = painted(styled(style), 'left', frame).bounds()!;
      const where = `${style} ${frame}`;
      expect(l.x0, where).toBeCloseTo(KEEPER_ART - r.x1, 6);
      expect(l.x1, where).toBeCloseTo(KEEPER_ART - r.x0, 6);
      expect(l.y0, where).toBeCloseTo(r.y0, 6);
      expect(l.y1, where).toBeCloseTo(r.y1, 6);
      // and a side view is lopsided (a face one way, hair the other), so the mirror is a real change
      expect(geometry(painted(styled(style), 'left', frame).ops), where).not.toBe(geometry(painted(styled(style), 'right', frame).ops));
    }
  });

  it('the front and the back differ: a face on the front, hair over the back of the head', () => {
    for (const style of STYLES) {
      expect(geometry(painted(styled(style), 'down', 0).ops), style).not.toBe(geometry(painted(styled(style), 'up', 0).ops));
    }
  });

  it('paints in the look\'s own colours: skin, hair and shirt', () => {
    const { ops } = painted(LOOK, 'down', 0);
    const used = JSON.stringify(ops.filter((o) => (o[0] === 'set' && o[1] === 'fillStyle') || o[0] === 'addColorStop'));
    for (const hex of [LOOK.skin, LOOK.skinShade, LOOK.hair, LOOK.shirt]) expect(used, hex).toContain(hex);
  });

  it('is deterministic, and an unknown hairstyle draws as short', () => {
    expect(geometry(painted(LOOK, 'down', 1).ops)).toBe(geometry(painted(LOOK, 'down', 1).ops));
    expect(JSON.stringify(painted(styled('mohawk'), 'right', 2).ops)).toBe(JSON.stringify(painted(styled('short'), 'right', 2).ops));
    // an inherited key is no hairstyle either
    expect(JSON.stringify(painted(styled('toString'), 'up', 0).ops)).toBe(JSON.stringify(painted(styled('short'), 'up', 0).ops));
  });
});

describe('drawSoftKeeper', () => {
  it('without a canvas, paints straight onto the context inside the box at (x, y)', () => {
    setCanvasFactory(noCanvas);
    const rec = recordingCtx();
    drawSoftKeeper(rec.ctx, LOOK, 100, 60, 72, 'down', 0, 2);
    const b = rec.bounds()!;
    expect(b.x0).toBeGreaterThanOrEqual(100);
    expect(b.y0).toBeGreaterThanOrEqual(60);
    expect(b.x1).toBeLessThanOrEqual(172);
    expect(b.y1).toBeLessThanOrEqual(132);
    expect(b.y1).toBeGreaterThan(132 - 1.5);
    expect(rec.ops.some((o) => o[0] === 'drawImage')).toBe(false);
  });

  it('blits one cached picture, painted at the size and density it is drawn at, on a device pixel', () => {
    const made: [number, number][] = [];
    setCanvasFactory((w, h) => (made.push([w, h]), recordingCanvas(w, h)));
    const rec = recordingCtx();
    drawSoftKeeper(rec.ctx, LOOK, 10.3, 20.6, 48, 'right', 1, 2);
    expect(made).toEqual([[96, 96]]);
    const blits = rec.ops.filter((o) => o[0] === 'drawImage');
    expect(blits).toHaveLength(1);
    expect(blits[0]!.slice(2)).toEqual([10.5, 20.5, 48, 48]);
    // the same look, facing, frame, size and density again: the same picture, nothing new painted
    drawSoftKeeper(rec.ctx, LOOK, 40, 40, 48, 'right', 1, 2);
    expect(made).toHaveLength(1);
    expect(pictureCount()).toBe(1);
    // a preview-sized keeper (144 CSS px) at density 2: its own picture, 288 backing px, drawn at 144
    drawSoftKeeper(rec.ctx, LOOK, 0, 0, 144, 'down', 0, 2);
    expect(made[1]).toEqual([288, 288]);
    expect(rec.ops.filter((o) => o[0] === 'drawImage').at(-1)!.slice(2)).toEqual([0, 0, 144, 144]);
    // another density, facing, frame or look: another picture each
    drawSoftKeeper(rec.ctx, LOOK, 0, 0, 48, 'right', 1, 1);
    expect(made[2]).toEqual([48, 48]);
    drawSoftKeeper(rec.ctx, LOOK, 0, 0, 48, 'left', 1, 2);
    drawSoftKeeper(rec.ctx, LOOK, 0, 0, 48, 'right', 2, 2);
    drawSoftKeeper(rec.ctx, { ...LOOK, shirt: '#6cc3b3' }, 0, 0, 48, 'right', 1, 2);
    expect(pictureCount()).toBe(6);
    // a picture is never flipped or scaled when drawn: left has its own, drawn as is
    expect(rec.ops.some((o) => o[0] === 'scale')).toBe(false);
  });
});
