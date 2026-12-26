/** Where a hat sits: on top of the head, or under the chin (a scarf, bandana or bow tie). Hats and neck items share one slot. */
export type HatSpot = 'head' | 'neck';
export interface HatDef { id: number; key: string; name: string; spot: HatSpot; starter?: true }

/**
 * Hats a pet can wear (v0.15.0). Starters are owned by every coop; titles pay 4 to 12 and festivals pay 13 to 20
 * (v0.16.0), and seasonal titles pay 21 and 22 (v0.17.0); none of those are starters. Their pictures are the soft hats (src/render/soft/softHats.ts); the old cells, one per row
 * in this order, are kept in art/old/hats.txt and hats-adult.txt for the dev gallery. Append-only: ids, keys, names and spots are never changed or reused.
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
  { id: 13, key: 'cherry-clip', name: 'Cherry Clip', spot: 'head' },
  { id: 14, key: 'acorn-cap', name: 'Acorn Cap', spot: 'head' },
  { id: 15, key: 'rosette', name: 'Rosette', spot: 'neck' },
  { id: 16, key: 'propeller-cap', name: 'Propeller Cap', spot: 'head' },
  { id: 17, key: 'flower-crown', name: 'Flower Crown', spot: 'head' },
  { id: 18, key: 'locket', name: 'Heart Locket', spot: 'neck' },
  { id: 19, key: 'sun-hat', name: 'Sun Hat', spot: 'head' },
  { id: 20, key: 'moon-clip', name: 'Moon Clip', spot: 'head' },
  { id: 21, key: 'bobble-hat', name: 'Bobble Hat', spot: 'head' },
  { id: 22, key: 'apple-cap', name: 'Apple Cap', spot: 'head' },
];

export const getHat = (id: number): HatDef | undefined => HATS.find((h) => h.id === id);
