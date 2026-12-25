/** Gathering in the yard (v0.20.0). Slot counts freeze at release (append-only); every timing and yield is tunable art data. */

/** Garden beds: slots 0 to GARDEN_BEDS - 1 are save keys. */
export const GARDEN_BEDS = 3;
/** Foraging bushes: slots 0 to FORAGE_SPOTS - 1 are save keys. */
export const FORAGE_SPOTS = 8;

/** Old Orchard fruit trees (v0.21.0): tree slots 0 to ORCHARD_TREES - 1 are save keys. */
export const ORCHARD_TREES = 5;
/** Items a shaken tree gives. */
export const TREE_YIELD = 2;
/** A shaken tree is bare for this long. */
export const TREE_REGROW_MS = 7_200_000;
/** What a tree drops: [FOODS id, weight] — Starfruit, Glowberry, Honeycomb. The season's food joins at weight 3 while seasons are on. */
export const ORCHARD_DROPS: readonly (readonly [foodId: number, weight: number])[] = [[10, 3], [1, 2], [3, 1]];

/** A watered bed ripens this long after watering. */
export const GARDEN_RIPEN_MS = 3_600_000;
/** Items a ripe bed gives. */
export const GARDEN_YIELD = 3;

/** A searched bush is bare for this long. */
export const FORAGE_REGROW_MS = 5_400_000;
/** Items a bush gives. */
export const FORAGE_YIELD = 2;

/** The bobber dips this long after a cast: [min, max] ms. */
export const POND_DIP_MS = [2000, 5000] as const;
/** How long after the dip Reel in still catches. */
export const POND_WINDOW_MS = 1500;
/** The same window with Slower games on. */
export const POND_WINDOW_SLOW_MS = 3000;
