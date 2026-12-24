/** Season keys, in id order. */
export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonDef {
  id: number; key: SeasonKey; name: string;
  /** The seasonal food (FOODS id), found only in this season. */
  food: number;
  /** The seasonal dish (DISHES id), made from `food`. */
  dish: number;
  /** The Old Orchard trinket (TRINKETS id) found only in this season. */
  trinket: number;
  /** The season-change diary line. */
  diary: string;
  /** The Old Orchard's opening line (a story template). */
  orchard: string;
}

/**
 * The four seasons (v0.17.0), picked from the phone's local month. Append-only and frozen: season ids are stored in
 * saves, and ids, keys, names, foods, dishes, trinkets, diary and orchard lines are never changed or reused. A food,
 * dish or trinket appears in at most one row.
 */
export const SEASONS: readonly SeasonDef[] = [
  { id: 1, key: 'spring', name: 'Spring', food: 11, dish: 8, trinket: 17, diary: 'The blossoms are out!', orchard: '{name} danced under the apple blossom.' },
  { id: 2, key: 'summer', name: 'Summer', food: 12, dish: 9, trinket: 18, diary: 'Summer is here!', orchard: '{name} napped in the shade of the apple trees.' },
  { id: 3, key: 'autumn', name: 'Autumn', food: 13, dish: 10, trinket: 19, diary: 'The leaves are turning!', orchard: '{name} crunched through a pile of red leaves.' },
  { id: 4, key: 'winter', name: 'Winter', food: 14, dish: 11, trinket: 20, diary: 'The first snow!', orchard: '{name} left tiny tracks in the snow between the bare trees.' },
];

export const getSeason = (id: number): SeasonDef | undefined => SEASONS.find((s) => s.id === id);
export const seasonOfTrinket = (trinketId: number): SeasonDef | undefined => SEASONS.find((s) => s.trinket === trinketId);
export const seasonOfFood = (foodId: number): SeasonDef | undefined => SEASONS.find((s) => s.food === foodId);
