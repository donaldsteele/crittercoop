import type { SeasonKey } from '../../data/seasons';
import type { Area } from '../../world/area';
import type { View } from '../../world/grid';
import type { WorldThing } from '../../world/yard';
import { pictureBytes, pictureDrops, SOFT_CACHE_BYTES } from './softCache';
import { lightReady, warmLight } from './softLight';
import { softDensity } from './softKit';
import { GRASS_PATCH, groundBytes, groundReady, groundStep } from './softGround';
import { softThingBytes, softThingPicture, softThingReady, type SoftThing } from './softThings';

// Art, not frozen: painting an area's pictures ahead (soft art, phase 1). The pictures a frame of an area needs, as
// short steps to be taken one at a time (in idle time), so walking into an area never stalls on painting them all.

/** One short step of painting ahead: what it paints, the bytes it adds once done, whether it is done, and the step. */
export interface WarmStep { what: string; bytes: number; done(): boolean; run(): void }

/** Every picture a thing can show, whatever its state (worldScene picks one from the thing's state). */
export function thingArts(kind: WorldThing['kind']): readonly SoftThing[] {
  switch (kind) {
    case 'bed': return ['bed-empty', 'bed-dry', 'bed-growing', 'bed-ripe'];
    case 'bush': return ['bush', 'bush-bare'];
    case 'fruit-tree': return ['fruit-tree', 'fruit-tree-bare'];
    case 'pond': return [];
    default: return [kind];
  }
}

/**
 * The steps that paint an area's pictures for a season at a density: first its ground (the grass patch, then a slice
 * a step), then each picture its things can show (and the Yard's decor spots), one a step. A picture that cannot be
 * made counts as done.
 */
export function warmSteps(area: Area, season: SeasonKey | undefined, density: number = softDensity()): WarmStep[] {
  const arts = new Set(area.things.flatMap((t) => thingArts(t.kind)));
  if (area.decorTiles.length) arts.add('decor-spot');
  const patch = Math.ceil(GRASS_PATCH * density) ** 2 * 4;
  return [
    {
      what: 'ground', bytes: groundBytes(area, density) + patch,
      done: () => groundReady(area, season, density), run: () => void groundStep(area, season, density),
    },
    ...[...arts].map((art) => ({
      what: art, bytes: softThingBytes(art, density),
      done: () => softThingReady(art, season, density), run: () => void softThingPicture(art, season, density),
    })),
  ];
}

/**
 * The next step of painting `areas` ahead (in that order) for a season at a density, or none when nothing is left. A
 * picture that would take the cache past its byte budget is skipped: painting ahead never pushes out what is in use.
 */
export function nextWarmStep(areas: readonly Area[], season: SeasonKey | undefined, density: number = softDensity()): WarmStep | undefined {
  for (const area of areas) {
    for (const s of warmSteps(area, season, density)) {
      if (!s.done() && pictureBytes() + s.bytes <= SOFT_CACHE_BYTES) return s;
    }
  }
  return undefined;
}

/** The frame warmFrame last found ready, and the cache's drop count then: unchanged, it is ready still. */
let readyFor = '';
let readyAt = -1;

/**
 * Gets a frame of the area ready to draw without a stall: takes the steps not done yet (the ground's slices, each thing
 * the area can show, the light for the view), at least one, for about `ms`. True when every picture is kept (or cannot
 * be made) and none had to be painted in this call, so the frame that draws only blits; a frame that finds it false
 * keeps the last frame on screen and asks again the next.
 */
export function warmFrame(area: Area, season: SeasonKey | undefined, view: View, ms: number, density: number = softDensity()): boolean {
  const key = `${area.key}:${season}:${view.w}x${view.h}@${density}`;
  if (key === readyFor && readyAt === pictureDrops()) return true;
  const steps: WarmStep[] = [
    ...warmSteps(area, season, density),
    { what: 'light', bytes: 0, done: () => lightReady(view, season, density), run: () => warmLight(view, season, density) },
  ];
  const start = performance.now();
  let ran = false;
  for (const s of steps) {
    while (!s.done()) {
      if (ran && performance.now() - start >= ms) return false;
      s.run();
      ran = true;
    }
  }
  readyFor = key;
  readyAt = pictureDrops();
  return !ran;
}
