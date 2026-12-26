import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PALETTE } from '../data';
import type { SeasonKey } from '../data/seasons';
import { DECO_FLOOR } from './festivalArt';
import { fillCtx } from '../test/fillCtx';
import { recordingCtx } from '../test/recordingCtx';
import { SEASON_LOOKS, YARD_COLORS, drawGround, drawHills, drawSeasonHills, drawSeasonSky, drawSky, ridgeTop, yardLook } from './scenery';
import { clearPictures, setCanvasFactory } from './soft/softCache';
import { softLook } from './soft/softKit';

/** Every op a drawing made, painted straight (no pictures can be made), and where it painted. */
function record(draw: (g: CanvasRenderingContext2D) => void) {
  setCanvasFactory(() => undefined);
  const rec = recordingCtx();
  draw(rec.ctx);
  return { ops: rec.ops, json: JSON.stringify(rec.ops), box: rec.bounds() };
}

/** Every colour a drawing used, lower case: flat fill and stroke styles and gradient stops. */
function coloursUsed(ops: unknown[][]): Set<string> {
  const out = new Set<string>();
  for (const o of ops) {
    if (o[0] === 'set' && (o[1] === 'fillStyle' || o[1] === 'strokeStyle') && typeof o[2] === 'string') out.add(o[2].toLowerCase());
    if (o[0] === 'addColorStop') out.add(String(o[2]).toLowerCase());
  }
  return out;
}

beforeEach(() => clearPictures());
afterEach(() => {
  setCanvasFactory(undefined);
  clearPictures();
});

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
    for (const season of [undefined, 'summer'] as const) expect(record((g) => drawSeasonSky(g, season, W, GROUND_Y, P, 1234, false)).ops).toEqual([]);
  });

  it('draws something for the other three, only above groundY - DECO_FLOOR and inside the width, at p = 4', () => {
    for (const season of ['spring', 'autumn', 'winter'] as const) {
      for (const t of [0, 777, 5000, 123456]) {
        const { ops, box } = record((g) => drawSeasonSky(g, season, W, GROUND_Y, P, t, false));
        expect(ops.filter((o) => o[0] === 'fill').length, season).toBeGreaterThan(0);
        expect(box!.y0, `${season} ${t}`).toBeGreaterThanOrEqual(0);
        expect(box!.y1, `${season} ${t}`).toBeLessThanOrEqual(GROUND_Y - DECO_FLOOR);
        expect(box!.x0).toBeGreaterThanOrEqual(0);
        expect(box!.x1).toBeLessThanOrEqual(W);
      }
    }
  });

  it('moves with time, and with reducedMotion draws the same at tMs 0 and 5000', () => {
    for (const season of ['spring', 'autumn', 'winter'] as const) {
      const at = (t: number, reduced: boolean): string => record((g) => drawSeasonSky(g, season, W, GROUND_Y, P, t, reduced)).json;
      expect(at(0, true)).toEqual(at(5000, true));
      expect(at(0, true)).toEqual(at(0, false));
      expect(at(5000, false)).not.toEqual(at(0, false));
    }
  });

  it('spring drifts its petals\' colours, autumn its leaves\', winter white flakes', () => {
    for (const season of ['spring', 'autumn'] as const) {
      const used = coloursUsed(record((g) => drawSeasonSky(g, season, W, GROUND_Y, P, 777, false)).ops);
      expect([...used].some((c) => c.startsWith('rgb') || c.startsWith('#')), season).toBe(true);
    }
    expect(coloursUsed(record((g) => drawSeasonSky(g, 'winter', W, GROUND_Y, P, 777, false)).ops)).toContain('#ffffff');
    const spring = record((g) => drawSeasonSky(g, 'spring', W, GROUND_Y, P, 777, false)).json;
    const autumn = record((g) => drawSeasonSky(g, 'autumn', W, GROUND_Y, P, 777, false)).json;
    expect(spring).not.toBe(autumn);
  });
});

describe('drawSeasonHills', () => {
  it('draws blossom in spring and snow in winter, and nothing for summer, autumn or undefined; on the hills only', () => {
    const run = (s: SeasonKey | undefined) => record((g) => drawSeasonHills(g, s, 200, 120, 4));
    expect(run('spring').ops.filter((o) => o[0] === 'fill').length).toBeGreaterThan(0);
    expect(run('winter').ops.filter((o) => o[0] === 'fill').length).toBeGreaterThan(0);
    expect(run('spring').json).not.toBe(run('winter').json);
    for (const s of [undefined, 'summer', 'autumn'] as const) expect(run(s).ops).toEqual([]);
    for (const s of ['spring', 'winter'] as const) {
      const box = run(s).box!;
      expect(box.y0, s).toBeGreaterThanOrEqual(120 - 13 * 2);
      expect(box.y1, s).toBeLessThanOrEqual(120 + 4);
    }
  });
});

describe('drawSky and drawHills', () => {
  it('the yard\'s own colours are the summer yard; a trip spot\'s colours paint a sky and hills of their own', () => {
    const sky = (c?: Parameters<typeof drawSky>[5]) => record((g) => drawSky(g, 200, 160, 120, 4, c)).json;
    const hills = (c?: Parameters<typeof drawHills>[4]) => record((g) => drawHills(g, 200, 120, 4, c)).json;
    expect(sky(YARD_COLORS)).toBe(sky(SEASON_LOOKS.summer));
    expect(sky()).toBe(sky(SEASON_LOOKS.summer));
    expect(hills(YARD_COLORS)).toBe(hills(SEASON_LOOKS.summer));
    const spot = { sky: PALETTE[8]!, haze: PALETTE[2]!, hill: PALETTE[9]!, ground: PALETTE[11]! };
    expect(sky(spot)).not.toBe(sky());
    expect(hills(spot)).not.toBe(hills());
  });

  it('the hills fill up to the near ridge\'s top (ridgeTop), the far ridge rising behind it, and stop just under the ground line', () => {
    setCanvasFactory(() => undefined);
    const f = fillCtx();
    drawHills(f.ctx, 200, 120, 4);
    for (let x = 1; x < 200; x += 6) {
      const top = ridgeTop(x, 200, 120, 4);
      expect(top, `x ${x}`).toBeGreaterThanOrEqual(120 - 10 * 2);
      expect(top, `x ${x}`).toBeLessThan(120);
      expect(f.paintedAt(x, top + 0.5), `x ${x}`).toBe(true);
      expect(f.paintedAt(x, 119), `x ${x}`).toBe(true);
      // the far ridge: no more than 13 half blocks over the ground line; nothing below a half block under it
      expect(f.paintedAt(x, 120 - 13 * 2 - 0.5), `x ${x}`).toBe(false);
      expect(f.paintedAt(x, 120 + 2.5), `x ${x}`).toBe(false);
    }
  });
});

describe('drawGround', () => {
  const ground = (look: Parameters<typeof drawGround>[6]) => record((g) => drawGround(g, 200, 160, 120, 4, TUFTS, look));

  it('is the walkable world\'s grass for the season: its colours, and in winter no flowers', () => {
    for (const season of SEASONS) {
      const used = coloursUsed(ground(SEASON_LOOKS[season]).ops);
      for (const c of softLook(season).grass) expect(used, `${season} ${c}`).toContain(c.toLowerCase());
    }
    const winter = coloursUsed(ground(SEASON_LOOKS.winter).ops);
    // (white is snow, too)
    for (const c of [...softLook('summer').flowers.filter((c) => c !== '#ffffff'), '#ffd95a']) expect(winter.has(c.toLowerCase()), c).toBe(false);
    const summer = coloursUsed(ground(SEASON_LOOKS.summer).ops);
    expect(softLook('summer').flowers.some((c) => summer.has(c.toLowerCase()))).toBe(true);
  });

  it('with no look draws the summer yard\'s ground; the four seasons differ', () => {
    expect(ground(undefined).json).toBe(ground(SEASON_LOOKS.summer).json);
    expect(new Set(SEASONS.map((s) => ground(SEASON_LOOKS[s]).json)).size).toBe(4);
  });

  it('paints from just above the ground line (its blades meet the hills) down to the bottom, across the width', () => {
    const box = ground(undefined).box!;
    expect(box.y0).toBeGreaterThanOrEqual(120 - 2.4 * 4);
    expect(box.y1).toBeGreaterThanOrEqual(160);
    expect(box.x0).toBeLessThanOrEqual(0);
    expect(box.x1).toBeGreaterThanOrEqual(200);
  });
});
