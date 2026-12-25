import { describe, expect, test } from 'vitest';
import { cameraGoal, cameraGoalBand, easeCamera, toWorld } from './camera';

describe('camera', () => {
  const world = { w: 768, h: 576 };
  const view = { w: 360, h: 640 };

  test('cameraGoal centres the focus and clamps at every edge of a 768×576 world in a 360×640 view (y centred: world shorter than view)', () => {
    expect(cameraGoal({ x: 384, y: 100 }, view, world)).toEqual({ x: 204, y: -32 });
    expect(cameraGoal({ x: 0, y: 0 }, view, world).x).toBe(0);
    expect(cameraGoal({ x: 768, y: 576 }, view, world).x).toBe(408);
    const wide = { w: 1000, h: 1000 };
    expect(cameraGoal({ x: 0, y: 0 }, view, wide)).toEqual({ x: 0, y: 0 });
    expect(cameraGoal({ x: 1000, y: 1000 }, view, wide)).toEqual({ x: 640, y: 360 });
    expect(cameraGoal({ x: 500, y: 500 }, view, wide)).toEqual({ x: 320, y: 180 });
  });

  test('easeCamera with reduced returns the goal; without, it moves part way, rounds, and snaps within 1 px', () => {
    const goal = { x: 100, y: 0 };
    expect(easeCamera({ x: 0, y: 50 }, goal, 16, true)).toEqual(goal);
    const mid = easeCamera({ x: 0, y: 50 }, goal, 150, false);
    expect(mid.x).toBe(63); // 100 * (1 - e^-1) = 63.2
    expect(mid.y).toBe(18); // 50 - 50 * 0.632 = 18.4
    expect(easeCamera({ x: 99, y: 1 }, goal, 1, false)).toEqual(goal);
    expect(Number.isInteger(easeCamera({ x: 0, y: 7 }, goal, 33, false).x)).toBe(true);
  });

  test('cameraGoal centres a smaller world on a whole pixel', () => {
    expect(cameraGoal({ x: 0, y: 0 }, { w: 361, h: 640 }, { w: 768, h: 575 }).y).toBe(-32);
    expect(Number.isInteger(cameraGoal({ x: 0, y: 0 }, { w: 361, h: 640 }, { w: 768, h: 575 }).y)).toBe(true);
  });

  test('easing repeatedly at 16.7 ms reaches the goal exactly within 2 s', () => {
    for (const dist of [37, -37, 3, 2]) {
      let cam = { x: 0, y: 0 };
      const goal = { x: dist, y: dist };
      for (let t = 0; t < 2000 && (cam.x !== goal.x || cam.y !== goal.y); t += 16.7) cam = easeCamera(cam, goal, 16.7, false);
      expect(cam).toEqual(goal);
    }
  });

  test('toWorld adds the camera offset', () => {
    expect(toWorld({ x: 10, y: 20 }, { x: 100, y: -32 })).toEqual({ x: 110, y: -12 });
  });

  test('cameraGoalBand sits the focus mid-band above an open panel, looking past the map edge, clamped to the band', () => {
    const phone = { w: 360, h: 740 };
    // News strip ends at 64, panel top at 349: a 285 px band whose middle is at 206.5.
    const band = { top: 64, bottom: 349 };
    const mid = (band.top + band.bottom) / 2;
    const at = (f: { x: number; y: number }) => {
      const cam = cameraGoalBand(f, phone, world, band);
      return { cam, screenY: f.y - cam.y };
    };
    // The keeper mid-yard: in the middle of the band, though plain cameraGoal could not move down at all.
    const mid400 = at({ x: 384, y: 400 });
    expect(Math.abs(mid400.screenY - mid)).toBeLessThanOrEqual(1);
    expect(cameraGoal({ x: 384, y: 400 }, phone, world).y).toBe(-82);
    expect(mid400.cam.y).toBeGreaterThan(0); // the view now reaches past the bottom fence
    expect(mid400.cam.x).toBe(cameraGoal({ x: 384, y: 400 }, phone, world).x);
    // Near the top fence: the map top stays at the band top, the keeper still above the panel.
    const top = at({ x: 384, y: 48 });
    expect(top.cam.y).toBe(-band.top);
    expect(top.screenY).toBeLessThan(band.bottom);
    // Near the bottom fence: the map bottom stays at the panel top, the keeper above it.
    const bottom = at({ x: 384, y: 560 });
    expect(world.h - bottom.cam.y).toBe(band.bottom);
    expect(bottom.screenY).toBeLessThan(band.bottom);
    // A band taller than the map centres the map in it.
    const tall = cameraGoalBand({ x: 384, y: 100 }, { w: 1200, h: 1400 }, world, { top: 50, bottom: 1050 });
    expect(tall.y).toBe(Math.round((576 - 1000) / 2) - 50);
  });
});
