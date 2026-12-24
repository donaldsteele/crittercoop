export interface FoodDef { id: number; key: string; name: string; basic: boolean; hunger: number; fun: number }

export const BASIC_FOOD_ID = 0;

export const FOODS: readonly FoodDef[] = [
  { id: 0, key: 'chow', name: 'Chow', basic: true, hunger: 30, fun: 0 },
  { id: 1, key: 'glowberry', name: 'Glowberry', basic: false, hunger: 50, fun: 12 },
  { id: 2, key: 'sunfish', name: 'Sunfish', basic: false, hunger: 55, fun: 8 },
  { id: 3, key: 'honeycomb', name: 'Honeycomb', basic: false, hunger: 50, fun: 14 },
  { id: 4, key: 'crunch-beetle', name: 'Crunch Beetle', basic: false, hunger: 48, fun: 10 },
  { id: 5, key: 'moss-cake', name: 'Moss Cake', basic: false, hunger: 58, fun: 7 },
  { id: 6, key: 'ember-pepper', name: 'Ember Pepper', basic: false, hunger: 45, fun: 15 },
  { id: 7, key: 'cloud-puff', name: 'Cloud Puff', basic: false, hunger: 45, fun: 13 },
  { id: 8, key: 'sea-kelp', name: 'Sea Kelp', basic: false, hunger: 52, fun: 6 },
  { id: 9, key: 'mushroom', name: 'Mushroom', basic: false, hunger: 54, fun: 9 },
  { id: 10, key: 'starfruit', name: 'Starfruit', basic: false, hunger: 60, fun: 15 },
  { id: 11, key: 'strawberry', name: 'Strawberry', basic: false, hunger: 48, fun: 14 },
  { id: 12, key: 'watermelon', name: 'Watermelon', basic: false, hunger: 52, fun: 13 },
  { id: 13, key: 'apple', name: 'Apple', basic: false, hunger: 50, fun: 12 },
  { id: 14, key: 'chestnut', name: 'Chestnut', basic: false, hunger: 58, fun: 9 },
];

/**
 * The pools pets, starter stashes, daily snacks, goals, spars and Best-pet gifts draw from. Frozen, so appended foods
 * never shift a draw.
 */
export const CLASSIC_FOOD_IDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const CLASSIC_FOODS: readonly FoodDef[] = CLASSIC_FOOD_IDS.map((id) => FOODS.find((f) => f.id === id)!);
