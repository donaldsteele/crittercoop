import { describe, expect, it } from 'vitest';
import { PALETTE } from '../data';
import type { SeasonKey } from '../data/seasons';
import { DECO_FLOOR } from './festivalArt';
import { SEASON_LOOKS, YARD_COLORS, drawGround, drawSeasonHills, drawSeasonSky, yardLook } from './scenery';

interface Fill { style: string; x: number; y: number; w: number; h: number }

/** A context stand-in that records every fillRect with the fillStyle it was drawn in. */
function recorder(): { ctx: CanvasRenderingContext2D; fills: Fill[] } {
  const fills: Fill[] = [];
  const raw = { fillStyle: '', fillRect: (x: number, y: number, w: number, h: number) => { fills.push({ style: raw.fillStyle, x, y, w, h }); } };
  return { ctx: raw as unknown as CanvasRenderingContext2D, fills };
}

const SEASONS: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];
const TUFTS = [[0.04, -1], [0.33, -1], [0.62, -1], [0.93, -1], [0.18, 2], [0.78, 3], [0.47, 4]] as const;

describe('season looks', () => {
  it('yardLook(undefined) and yardLook("summer") equal YARD_COLORS plus today\'s tuft, petal and heart colours, with touch none', () => {
    const today = { ...YARD_COLORS, tuft: PALETTE[12]!, petals: [PALETTE[6]!, PALETTE[2]!], heart: PALETTE[8]!, touch: 'none' };
    expect(yardLook(undefined)).toEqual(today);
    expect(yardLook('summer')).toEqual(today);
    expect(yardLook('summer')).toBe(SEASON_LOOKS.summer);
  });

  it('every SEASON_LOOKS colour is a PALETTE colour', () => {
    for (const season of SEASONS) {
      const l = SEASON_LOOKS[season];
      for (const c of [l.sky, l.haze, l.hill, l.ground, l.tuft, l.heart, ...l.petals]) expect(PALETTE, `${season} ${c}`).toContain(c);
    }
  });

  it('the four looks differ, and only summer has touch none', () => {
    expect(new Set(SEASONS.map((s) => JSON.stringify(SEASON_LOOKS[s]))).size).toBe(4);
    expect(SEASONS.filter((s) => SEASON_LOOKS[s].touch === 'none')).toEqual(['summer']);
  });
});

describe('drawSeasonSky', () => {
  const W = 200, GROUND_Y = 120, P = 4;

  it('draws nothing for summer or undefined', () => {
    for (const season of [undefined, 'summer'] as const) {
      const { ctx, fills } = recorder();
      drawSeasonSky(ctx, season, W, GROUND_Y, P, 1234, false);
      expect(fills).toEqual([]);
    }
  });

  it('draws something for the other three, only above groundY - DECO_FLOOR and inside the width, at p = 4', () => {
    for (const season of ['spring', 'autumn', 'winter'] as const) {
      for (const t of [0, 777, 5000, 123456]) {
        const { ctx, fills } = recorder();
        drawSeasonSky(ctx, season, W, GROUND_Y, P, t, false);
        expect(fills.length, season).toBeGreaterThan(0);
        for (const f of fills) {
          expect(f.y, `${season} ${t}`).toBeGreaterThanOrEqual(0);
          expect(f.y + f.h, `${season} ${t}`).toBeLessThanOrEqual(GROUND_Y - DECO_FLOOR);
          expect(f.x).toBeGreaterThanOrEqual(0);
          expect(f.x + f.w).toBeLessThanOrEqual(W);
          expect(PALETTE).toContain(f.style);
        }
      }
    }
  });

  it('moves with time, and with reducedMotion draws the same at tMs 0 and 5000', () => {
    for (const season of ['spring', 'autumn', 'winter'] as const) {
      const at = (t: number, reduced: boolean): Fill[] => { const r = recorder(); drawSeasonSky(r.ctx, season, W, GROUND_Y, P, t, reduced); return r.fills; };
      expect(at(0, true)).toEqual(at(5000, true));
      expect(at(0, true)).toEqual(at(0, false));
      expect(at(5000, false)).not.toEqual(at(0, false));
    }
  });
});

describe('drawSeasonHills', () => {
  it('draws blossom dots in spring and caps in winter, and nothing for summer, autumn or undefined', () => {
    const run = (s: SeasonKey | undefined): Fill[] => { const r = recorder(); drawSeasonHills(r.ctx, s, 200, 120, 4); return r.fills; };
    expect(run('spring').length).toBeGreaterThan(0);
    expect(run('winter').length).toBeGreaterThan(0);
    for (const s of [undefined, 'summer', 'autumn'] as const) expect(run(s)).toEqual([]);
    for (const f of [...run('spring'), ...run('winter')]) expect(PALETTE).toContain(f.style);
  });
});

describe('drawGround', () => {
  const ground = (look: Parameters<typeof drawGround>[6]): Fill[] => { const r = recorder(); drawGround(r.ctx, 200, 160, 120, 4, TUFTS, look); return r.fills; };

  it('with the winter look draws no petal colour and no heart', () => {
    const w = SEASON_LOOKS.winter;
    const styles = new Set(ground(w).map((f) => f.style));
    expect(styles).toEqual(new Set([w.ground, w.tuft]));
  });

  it('with no look draws what it drew before, and with the summer look the same', () => {
    expect(ground(SEASON_LOOKS.summer)).toEqual(ground(undefined));
    expect(ground(undefined).some((f) => f.style === PALETTE[6])).toBe(true);
  });

  it('reads the autumn tuft, petal and heart colours', () => {
    const a = SEASON_LOOKS.autumn;
    const styles = new Set(ground(a).map((f) => f.style));
    for (const c of [a.ground, a.tuft, a.petals[0], a.petals[1], a.heart]) expect(styles).toContain(c);
  });
});
