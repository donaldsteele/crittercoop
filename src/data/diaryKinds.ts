/**
 * Diary entry kinds (v0.13.0). FROZEN and append-only: a kind id is stored in saves and never renumbered, reused or
 * removed. A save may hold a kind this version does not know; it is kept and shown generically.
 */
export const DK = {
  arrived: 1, grew: 2, trip: 3, ranAway: 4, cameBack: 5, trait: 6, bond: 7, medal: 8, spar: 9, league: 10,
  gameNight: 11, parent: 12, moved: 13, started: 14, teamTrip: 15, hat: 16, festival: 17, season: 18,
  decor: 19,
} as const;

/** Kinds that fold into the newest same-kind entry of the same UTC day (and same `a`, except the kinds in DIARY_MERGE_ANY_A). */
export const DIARY_MERGES: readonly number[] = [DK.trip, DK.spar, DK.moved, DK.teamTrip, DK.hat, DK.decor];
/** Merging kinds that fold on kind and UTC day alone, whatever `a` is; the merged entry keeps its first `a`. */
export const DIARY_MERGE_ANY_A: readonly number[] = [DK.hat, DK.decor];
/** Kinds the cap never drops. */
export const DIARY_KEEP: readonly number[] = [DK.arrived, DK.grew, DK.started];

/** Trip `b` flags. */
export const TRIP_TRINKET = 1, TRIP_EGG = 2, TRIP_SCARED = 4;
/** Arrived `a` values. */
export const ARRIVED_HATCHED = 1, ARRIVED_COPY = 2, ARRIVED_EGG = 3;
