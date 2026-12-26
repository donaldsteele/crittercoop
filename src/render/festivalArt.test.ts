import { describe, expect, it } from 'vitest';
import { PALETTE } from '../data';
import { recordingCtx } from '../test/recordingCtx';
import { DECO_FLOOR, FESTIVAL_LOOKS, drawFestivalDeco } from './festivalArt';
import { mix, shade } from './soft/softKit';

const KEYS = ['kitchen-fair', 'trail-parade', 'spar-cup', 'games-gala', 'snuggle-festival', 'friendship-feast', 'meadow-picnic', 'starry-night'];

/** The Coop scene canvas: 288 × 200, ground at 156, drawn at p = 4. */
const W = 288, GROUND = 156, P = 4;

/** Every op a drawing made (painted straight: the decoration is never a picture), and where it painted. */
function draw(key: string | undefined, tMs = 0, reduced = false) {
  const rec = recordingCtx();
  drawFestivalDeco(rec.ctx, key, W, GROUND, P, tMs, reduced);
  return { ops: rec.ops, box: rec.bounds() };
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
    expect(draw(undefined).ops).toEqual([]);
    expect(draw('no-such-festival').ops).toEqual([]);
    expect(draw('').ops).toEqual([]);
  });

  it('drawFestivalDeco paints only above groundY - DECO_FLOOR and inside the canvas width, at p = 4', () => {
    expect(DECO_FLOOR).toBe(24);
    for (const key of KEYS) {
      for (const t of [0, 250, 900, 1700, 3333, 5000]) {
        const { ops, box } = draw(key, t);
        expect(ops.filter((o) => o[0] === 'fill').length, key).toBeGreaterThan(0);
        const at = `${key} t=${t} ${JSON.stringify(box)}`;
        expect(box!.y0, at).toBeGreaterThanOrEqual(0);
        expect(box!.y1, at).toBeLessThanOrEqual(GROUND - DECO_FLOOR);
        expect(box!.x0, at).toBeGreaterThanOrEqual(0);
        expect(box!.x1, at).toBeLessThanOrEqual(W);
      }
    }
  });

  it('drawFestivalDeco hangs its look\'s three colours on the cord, never black; any two looks differ in colour', () => {
    const sets = KEYS.map((key) => {
      const used = coloursUsed(draw(key, 1234).ops);
      for (const i of FESTIVAL_LOOKS[key]!.colors) expect(used.has(PALETTE[i]!.toLowerCase()), `${key} ${PALETTE[i]}`).toBe(true);
      for (const c of used) expect(c, key).not.toMatch(/^#0{6}$|^rgba\(0, ?0, ?0,/);
      return [...used].sort().join();
    });
    expect(new Set(sets).size).toBe(KEYS.length);
  });

  it('dark cloth (trail-parade\'s dusk) is lightened, keeping its own colour for the edge and no deeper rim', () => {
    const dusk = PALETTE[14]!;
    const used = coloursUsed(draw('trail-parade', 1234).ops);
    expect(used.has(mix(dusk, '#ffffff', 0.42).toLowerCase())).toBe(true);
    expect(used.has(dusk.toLowerCase())).toBe(true);
    expect(used.has(shade(dusk, -0.3).toLowerCase())).toBe(false); // a plain soft tone's rim
  });

  it('nothing is painted over the sun (top right), whichever festival, at any sway', () => {
    // The sun: blocks 63..69 across and 1..7 down at p = 4 (scenery.ts drawSun at Math.ceil(W / P) - 9, 1): the
    // decoration ends left of it.
    const sunLeft = (Math.ceil(W / P) - 9) * P;
    for (const key of KEYS) {
      for (const t of [0, 700, 1500, 2600, 4100]) expect(draw(key, t).box!.x1, `${key} t=${t}`).toBeLessThanOrEqual(sunLeft);
    }
  });

  it('with reducedMotion the drawing is the same at tMs 0 and 5000', () => {
    for (const key of KEYS) expect(JSON.stringify(draw(key, 5000, true).ops), key).toBe(JSON.stringify(draw(key, 0, true).ops));
    // and it does sway without reducedMotion, by at most one half block, the same shapes in the same colours
    for (const key of KEYS) expect(JSON.stringify(draw(key, 0).ops) !== JSON.stringify(draw(key, 1000).ops), key).toBe(true);
    for (const key of KEYS) {
      const still = draw(key, 0, true);
      for (let t = 0; t <= 6000; t += 125) {
        const moved = draw(key, t);
        expect(moved.ops.map((o) => o[0]), `${key} t=${t}`).toEqual(still.ops.map((o) => o[0]));
        expect([...coloursUsed(moved.ops)], `${key} t=${t}`).toEqual([...coloursUsed(still.ops)]);
        for (const side of ['x0', 'x1', 'y0', 'y1'] as const) expect(Math.abs(moved.box![side] - still.box![side]), `${key} t=${t} ${side}`).toBeLessThanOrEqual(P / 2);
      }
    }
  });
});
