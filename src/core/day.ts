const DAY_MS = 86_400_000;

/** The UTC day number of `now`. */
export function dayIndex(now: number): number {
  return Math.floor(now / DAY_MS);
}
