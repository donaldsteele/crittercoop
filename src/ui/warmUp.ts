// A browser's first date formatting in a page loads its locale data: about 20 ms at a 4x CPU throttle, which would
// otherwise fall into the first open of a pet page (its diary's dates) or a postcard (its footer's date), on top of
// their first paint. The app formats one date in idle time after it starts instead.

/** When no requestIdleCallback is to be had (Safari), the date is formatted this long after the app starts, in ms. */
export const WARM_DATES_FALLBACK_MS = 1000;

/** Formats one date when the browser is next idle, so later dates format at once; the returned function cancels it. */
export function warmDatesWhenIdle(): () => void {
  const warm = (): void => {
    new Date(0).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  if (typeof requestIdleCallback === 'function' && typeof cancelIdleCallback === 'function') {
    const handle = requestIdleCallback(warm);
    return () => cancelIdleCallback(handle);
  }
  const timer = setTimeout(warm, WARM_DATES_FALLBACK_MS);
  return () => clearTimeout(timer);
}
