/** Where there is no requestIdleCallback (Safari), a step is taken this long after the last, in ms. */
export const IDLE_FALLBACK_MS = 100;

export interface IdlePainter {
  /** Start taking steps (again, after next() ran out). */
  kick(): void;
  /** Stop for good, cancelling the slice it waits for. */
  stop(): void;
}

/**
 * Paints ahead in idle time: each idle slice (requestIdleCallback; a timer where there is none) takes one step from
 * `next()`, until it gives none. While the page is hidden it takes no step and asks for no slice, and goes on when the
 * page shows. What the steps paint is only kept for later frames: they never change what a frame draws.
 */
export function idlePainter(next: () => (() => void) | undefined): IdlePainter {
  const idle = typeof requestIdleCallback === 'function' && typeof cancelIdleCallback === 'function';
  let handle: number | undefined;
  let active = false;
  let stopped = false;
  const cancel = (): void => {
    if (handle === undefined) return;
    if (idle) cancelIdleCallback(handle);
    else window.clearTimeout(handle);
    handle = undefined;
  };
  const schedule = (): void => {
    if (stopped || !active || handle !== undefined || document.hidden) return;
    handle = idle ? requestIdleCallback(slice) : window.setTimeout(slice, IDLE_FALLBACK_MS);
  };
  function slice(): void {
    handle = undefined;
    if (stopped || document.hidden) return; // the page shows again: visibilitychange asks for the next slice
    const step = next();
    if (!step) {
      active = false;
      return;
    }
    step();
    schedule();
  }
  const visibility = (): void => (document.hidden ? cancel() : schedule());
  document.addEventListener('visibilitychange', visibility);
  return {
    kick: () => {
      active = true;
      schedule();
    },
    stop: () => {
      stopped = true;
      cancel();
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
