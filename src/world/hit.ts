import type { Box, Pt } from './grid';

/** The smallest tap target in the world, in canvas px. */
export const MIN_WORLD_TAP = 44;

/** Something tappable: its art box and its feet y (greater is nearer the viewer). */
export interface Hittable { id: string; box: Box; feet: number }

/** `box` grown evenly about its centre to at least MIN_WORLD_TAP square. */
export function tapBox(box: Box): Box {
  const w = Math.max(box.w, MIN_WORLD_TAP);
  const h = Math.max(box.h, MIN_WORLD_TAP);
  return { x: box.x - (w - box.w) / 2, y: box.y - (h - box.h) / 2, w, h };
}

const holds = (b: Box, p: Pt): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h;

/**
 * The front-most item (greatest feet) whose tap box holds `p`. On a feet tie, one whose own box holds `p` beats one
 * reached only by the grown tap box (side-by-side garden beds), then the later one wins.
 */
export function hitAt(p: Pt, items: readonly Hittable[]): string | undefined {
  let best: { it: Hittable; own: boolean } | undefined;
  for (const it of items) {
    if (!holds(tapBox(it.box), p)) continue;
    const own = holds(it.box, p);
    if (!best || it.feet > best.it.feet || (it.feet === best.it.feet && (own || !best.own))) best = { it, own };
  }
  return best?.it.id;
}
