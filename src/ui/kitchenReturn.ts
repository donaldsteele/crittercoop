import { signal } from '@preact/signals';

/** Where a scored Kitchen game leaves to: the Kitchen, or the yard when it was started from a spot there. */
export type KitchenExit = '#/' | '#/kitchen';

/** Set to '#/' by a yard spot before it opens its game; the Kitchen screen sets it back when it opens. */
export const kitchenExit = signal<KitchenExit>('#/kitchen');
