import type { Pt, View } from './grid';

export const CAMERA_EASE_MS = 150;

/** Camera top-left that centres `focus`, clamped to the world; a world smaller than the view is centred. */
export function cameraGoal(focus: Pt, view: View, world: View): Pt {
  const axis = (f: number, v: number, wd: number): number =>
    wd <= v ? Math.round((wd - v) / 2) : Math.min(wd - v, Math.max(0, f - v / 2));
  return { x: axis(focus.x, view.w, world.w), y: axis(focus.y, view.h, world.h) };
}

/** A band of the view, top and bottom in view px: the room left between the news strip and an open panel. */
export interface Band { top: number; bottom: number }

/**
 * Camera top-left that sits `focus` in the middle of `band`, treating the band as the view: across, as cameraGoal;
 * down, clamped so the map fills the band (a map shorter than the band is centred in it). The rest of the view may
 * then look past the map's edge, where the ground goes on.
 */
export function cameraGoalBand(focus: Pt, view: View, world: View, band: Band): Pt {
  const x = cameraGoal(focus, view, world).x;
  const h = Math.max(0, band.bottom - band.top);
  const y = world.h <= h ? Math.round((world.h - h) / 2) : Math.min(world.h - h, Math.max(0, Math.round(focus.y - h / 2)));
  return { x, y: y - Math.round(band.top) };
}

export function easeCamera(cur: Pt, goal: Pt, dtMs: number, reduced: boolean): Pt {
  if (reduced) return goal;
  const k = 1 - Math.exp(-dtMs / CAMERA_EASE_MS);
  const axis = (c: number, g: number): number => {
    if (Math.abs(g - c) <= 1) return g;
    const r = Math.round(c + (g - c) * k);
    return r === c ? c + Math.sign(g - c) : r;
  };
  return { x: axis(cur.x, goal.x), y: axis(cur.y, goal.y) };
}

export const toWorld = (screen: Pt, cam: Pt): Pt => ({ x: screen.x + cam.x, y: screen.y + cam.y });
