import { describe, expect, it } from 'vitest';
import { PALETTE } from '../data';
import { DECO_FLOOR, FESTIVAL_LOOKS, drawFestivalDeco } from './festivalArt';

const KEYS = ['kitchen-fair', 'trail-parade', 'spar-cup', 'games-gala', 'snuggle-festival', 'friendship-feast', 'meadow-picnic', 'starry-night'];

/** The Coop scene canvas: 288 × 200, ground at 156, drawn at p = 4. */
const W = 288, GROUND = 156, P = 4;

interface Fill { style: string; x: number; y: number; w: number; h: number }

/** A context stand-in that records every fillRect with the fillStyle it was drawn in. */
function fakeCtx() {
  const fills: Fill[] = [];
  const ctx = {
    fillStyle: '' as string,
    fillRect(x: number, y: number, w: number, h: number) { fills.push({ style: this.fillStyle, x, y, w, h }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills };
}

const draw = (key: string | undefined, tMs = 0, reduced = false): Fill[] => {
  const { ctx, fills } = fakeCtx();
  drawFestivalDeco(ctx, key, W, GROUND, P, tMs, reduced);
  return fills;
};

describe('festival yard decoration', () => {
  it('FESTIVAL_LOOKS has a look for each of the 8 festival keys; colours are PALETTE indices; only starry-night uses lanterns', () => {
    expect(Object.keys(FESTIVAL_LOOKS).sort()).toEqual([...KEYS].sort());
    for (const [key, look] of Object.entries(FESTIVAL_LOOKS)) {
      expect(look.colors, key).toHaveLength(3);
      for (const c of look.colors) expect(Number.isInteger(c) && c >= 0 && c < PALETTE.length, `${key} ${c}`).toBe(true);
      expect(look.deco, key).toBe(key === 'starry-night' ? 'lanterns' : 'bunting');
    }
  });

  it('drawFestivalDeco draws nothing for undefined or an unknown key', () => {
    expect(draw(undefined)).toEqual([]);
    expect(draw('no-such-festival')).toEqual([]);
    expect(draw('')).toEqual([]);
  });

  it('drawFestivalDeco paints only above groundY - DECO_FLOOR and inside the canvas width, at p = 4', () => {
    expect(DECO_FLOOR).toBe(24);
    for (const key of KEYS) {
      for (const t of [0, 250, 900, 1700, 3333, 5000]) {
        const fills = draw(key, t);
        expect(fills.length, key).toBeGreaterThan(0);
        for (const f of fills) {
          const at = `${key} t=${t} ${JSON.stringify(f)}`;
          expect(f.w > 0 && f.h > 0, at).toBe(true);
          expect(f.y, at).toBeGreaterThanOrEqual(0);
          expect(f.y + f.h, at).toBeLessThanOrEqual(GROUND - DECO_FLOOR);
          expect(f.x, at).toBeGreaterThanOrEqual(0);
          expect(f.x + f.w, at).toBeLessThanOrEqual(W);
        }
      }
    }
  });

  it('drawFestivalDeco uses only its look\'s three colours plus plum for the line', () => {
    for (const key of KEYS) {
      const allowed = new Set([...FESTIVAL_LOOKS[key]!.colors.map((i) => PALETTE[i]), PALETTE[0]]);
      const used = new Set(draw(key, 1234).map((f) => f.style));
      for (const s of used) expect(allowed.has(s), `${key} ${s}`).toBe(true);
      expect(used.has(PALETTE[0]!), `${key} line`).toBe(true);
    }
  });

  it('nothing is painted over the sun (top right), whichever festival, at any sway', () => {
    // The sun: blocks 63..69 across and 1..7 down at p = 4 (scenery.ts drawSun at Math.ceil(W / P) - 9, 1).
    const sun = { x0: (Math.ceil(W / P) - 9) * P, x1: (Math.ceil(W / P) - 3) * P, y0: P, y1: 7 * P };
    for (const key of KEYS) {
      for (const t of [0, 700, 1500, 2600, 4100]) {
        for (const f of draw(key, t)) {
          const hits = f.x < sun.x1 && f.x + f.w > sun.x0 && f.y < sun.y1 && f.y + f.h > sun.y0;
          expect(hits, `${key} t=${t} ${JSON.stringify(f)}`).toBe(false);
        }
      }
    }
  });

  it('with reducedMotion the drawing is the same at tMs 0 and 5000', () => {
    for (const key of KEYS) expect(draw(key, 5000, true), key).toEqual(draw(key, 0, true));
    // and it does sway without reducedMotion, by at most one half block
    expect(KEYS.some((key) => JSON.stringify(draw(key, 0)) !== JSON.stringify(draw(key, 1000)))).toBe(true);
    for (const key of KEYS) {
      const still = draw(key, 0, true);
      for (let t = 0; t <= 6000; t += 125) {
        const moved = draw(key, t);
        expect(moved.length, key).toBe(still.length);
        moved.forEach((f, i) => {
          const s = still[i]!;
          expect([f.style, f.w, f.h], `${key} t=${t}`).toEqual([s.style, s.w, s.h]);
          expect(Math.abs(f.x - s.x) + Math.abs(f.y - s.y), `${key} t=${t}`).toBeLessThanOrEqual(P / 2);
        });
      }
    }
  });
});
