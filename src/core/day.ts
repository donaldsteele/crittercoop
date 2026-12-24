const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

/** The UTC day number of `now`. */
export function dayIndex(now: number): number {
  return Math.floor(now / DAY_MS);
}

/** The phone's time-zone offset at `now`, in minutes, as `Date.getTimezoneOffset` gives it (UTC minus local), so summer time is handled. */
export const tzOffset = (now: number): number => new Date(now).getTimezoneOffset();

/** The local day number of `now` (v0.16.0): day 0 is 1970-01-01 in the phone's time zone. */
export function localDay(now: number, offsetMin = tzOffset(now)): number {
  return Math.floor((now - offsetMin * MIN_MS) / DAY_MS);
}

/** The local week number of `now`, Monday to Sunday (day 0 was a Thursday). Week 2973 is Mon 2026-12-21 to Sun 2026-12-27. */
export function festivalWeek(now: number, offsetMin = tzOffset(now)): number {
  return Math.floor((localDay(now, offsetMin) + 3) / 7);
}

/** The local day of the week of `now`: Monday is 0, Sunday 6. */
export function weekday(now: number, offsetMin = tzOffset(now)): number {
  return (((localDay(now, offsetMin) + 3) % 7) + 7) % 7;
}

/** The local month of `now` (v0.17.0): 0 is January, 11 December, in the phone's time zone. */
export function localMonth(now: number, offsetMin = tzOffset(now)): number {
  return new Date(now - offsetMin * MIN_MS).getUTCMonth();
}
