// The first paint of a soft canvas makes its pictures (softCache): a few ms each on a slow phone. A screen that opens
// with many at once (the Journal's species, a list of pets, the hats) would make them all in one long task, so first
// paints share a budget each animation frame: past it, the rest are held to the next frames (PixelCanvas keeps them
// blank until then) and fill in, in page order, a few a frame. Once shown a canvas is never held again, and its later
// paints (its pictures already made) are not counted. With its pictures already made a first paint costs next to
// nothing, so a screen opened again paints whole at once.

/** The most ms of a frame that soft canvases' first paints take together; a first paint over it still goes, alone. */
export const FIRST_PAINT_MS = 10;

/** A spent budget that no animation frame has renewed in this many ms (frames stopped, a test's) is renewed anyway. */
export const FIRST_PAINT_STALE_MS = 250;

let spent = 0;
/** When this frame's budget began to be spent (performance.now() ms). */
let since = 0;
let renewing = false;

/** True when a soft canvas may make its first paint now: this frame's budget is not spent. */
export function mayPaintFirst(now: number = performance.now()): boolean {
  if (spent > 0 && now - since >= FIRST_PAINT_STALE_MS) {
    spent = 0;
    renewing = false;
  }
  return spent < FIRST_PAINT_MS;
}

/**
 * Counts a first paint of `ms` (ending `now`) against this frame's budget, which is renewed at the next animation frame
 * (asked for now, so it comes before the frame callbacks of the canvases held from here on).
 */
export function spendFirstPaint(ms: number, now: number = performance.now()): void {
  if (!(ms > 0)) return;
  if (spent === 0) since = now - ms;
  spent += ms;
  if (renewing) return;
  renewing = true;
  requestAnimationFrame(() => {
    renewing = false;
    spent = 0;
  });
}
