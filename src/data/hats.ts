/** Where a hat sits: on top of the head, or under the chin (a scarf, bandana or bow tie). Hats and neck items share one slot. */
export type HatSpot = 'head' | 'neck';
export interface HatDef { id: number; key: string; name: string; spot: HatSpot; starter?: true }

/**
 * Hats a pet can wear (v0.15.0). Starters are owned by every coop; the rest are paid out by titles. Their pictures are
 * art/sprites/hats.txt and hats-adult.txt, one cell per row in this order. Append-only: ids, keys, names and spots are
 * never changed or reused.
 */
export const HATS: readonly HatDef[] = [
  { id: 1, key: 'party-hat', name: 'Party Hat', spot: 'head', starter: true },
  { id: 2, key: 'daisy', name: 'Daisy Clip', spot: 'head', starter: true },
  { id: 3, key: 'bandana', name: 'Bandana', spot: 'neck', starter: true },
  { id: 4, key: 'top-hat', name: 'Top Hat', spot: 'head' },
  { id: 5, key: 'nightcap', name: 'Nightcap', spot: 'head' },
  { id: 6, key: 'crown', name: 'Little Crown', spot: 'head' },
  { id: 7, key: 'chef-hat', name: "Chef's Hat", spot: 'head' },
  { id: 8, key: 'explorer-hat', name: "Explorer's Hat", spot: 'head' },
  { id: 9, key: 'big-bow', name: 'Big Bow', spot: 'head' },
  { id: 10, key: 'scarf', name: 'Snug Scarf', spot: 'neck' },
  { id: 11, key: 'bow-tie', name: 'Bow Tie', spot: 'neck' },
  { id: 12, key: 'star-hat', name: 'Star Hat', spot: 'head' },
];

export const getHat = (id: number): HatDef | undefined => HATS.find((h) => h.id === id);
