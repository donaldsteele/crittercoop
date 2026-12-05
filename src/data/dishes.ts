export interface DishDef {
  id: number;
  key: string;
  name: string;
  /** Food id → how many of it one cook uses. Basic food is never an ingredient. */
  ingredients: Readonly<Record<number, number>>;
  /** Needs an expedition-only ingredient and restores extra Energy. */
  hearty: boolean;
}

/** The Cookbook. Append-only: ids and keys are never changed or reused. */
export const DISHES: readonly DishDef[] = [
  { id: 1, key: 'berry-tart', name: 'Berry Tart', ingredients: { 1: 2, 3: 1 }, hearty: false },
  { id: 2, key: 'fish-crisp', name: 'Fish Crisp', ingredients: { 2: 2, 8: 1 }, hearty: false },
  { id: 3, key: 'mushroom-pie', name: 'Mushroom Pie', ingredients: { 9: 2, 4: 1 }, hearty: false },
  { id: 4, key: 'sea-salad', name: 'Sea Salad', ingredients: { 8: 1, 9: 1, 1: 1 }, hearty: false },
  { id: 5, key: 'starfruit-jelly', name: 'Starfruit Jelly', ingredients: { 10: 1, 3: 1, 1: 1 }, hearty: false },
  { id: 6, key: 'ember-stew', name: 'Ember Stew', ingredients: { 6: 1, 2: 1, 9: 1 }, hearty: true },
  { id: 7, key: 'cloud-cake', name: 'Cloud Cake', ingredients: { 7: 1, 5: 1, 3: 1 }, hearty: true },
];

export const getDish = (id: number): DishDef | undefined => DISHES.find((d) => d.id === id);
