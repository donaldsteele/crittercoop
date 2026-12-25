import { signal } from '@preact/signals';

/**
 * Where a scored Kitchen game leaves to: the yard as it was left (a spot's panel or the pot's still open), or `#/kitchen`,
 * which opens the world at the cooking pot with its panel (v0.21.0).
 */
export type KitchenExit = '#/' | '#/kitchen';

/** Set to '#/' by a yard spot or the pot before it opens its game; the backpack's Pantry sets '#/kitchen'. */
export const kitchenExit = signal<KitchenExit>('#/kitchen');
