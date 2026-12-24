/** Where a piece stands in the yard: on the ground, or on the hilltop at the back. */
export type DecorSpot = 'ground' | 'back';
/** Where a piece comes from: every coop (starter), a trip place, a season, or a title (ids of PLACES, SEASONS, ACHIEVEMENTS). */
export type DecorSource = { kind: 'starter' } | { kind: 'trip'; place: number } | { kind: 'season'; season: number } | { kind: 'title'; title: number };
export interface DecorDef { id: number; key: string; name: string; spot: DecorSpot; from: DecorSource }

/**
 * Coop decorations (v0.18.0). Frozen and append-only: ids, keys, names, spots and sources are never changed or reused,
 * and decor ids and spot indexes are stored in saves. Their pictures are art/sprites/decor.txt, one cell per row in
 * this order. Imports nothing at runtime (scripts/build-sprites.mjs reads this file).
 */
export const DECOR: readonly DecorDef[] = [
  { id: 1, key: 'flower-pot', name: 'Flower Pot', spot: 'ground', from: { kind: 'starter' } },
  { id: 2, key: 'little-fence', name: 'Little Fence', spot: 'ground', from: { kind: 'starter' } },
  { id: 3, key: 'hay-bale', name: 'Hay Bale', spot: 'ground', from: { kind: 'starter' } },
  { id: 4, key: 'mushroom-stool', name: 'Mushroom Stool', spot: 'ground', from: { kind: 'trip', place: 1 } },
  { id: 5, key: 'lantern-post', name: 'Lantern Post', spot: 'ground', from: { kind: 'trip', place: 2 } },
  { id: 6, key: 'kite', name: 'Kite', spot: 'back', from: { kind: 'trip', place: 3 } },
  { id: 7, key: 'pond-rock', name: 'Pond Rock', spot: 'ground', from: { kind: 'trip', place: 4 } },
  { id: 8, key: 'birdbath', name: 'Birdbath', spot: 'ground', from: { kind: 'trip', place: 5 } },
  { id: 9, key: 'tulip-patch', name: 'Tulip Patch', spot: 'ground', from: { kind: 'season', season: 1 } },
  { id: 10, key: 'paddling-pool', name: 'Paddling Pool', spot: 'ground', from: { kind: 'season', season: 2 } },
  { id: 11, key: 'pumpkin', name: 'Pumpkin', spot: 'ground', from: { kind: 'season', season: 3 } },
  { id: 12, key: 'snowman', name: 'Snowman', spot: 'ground', from: { kind: 'season', season: 4 } },
  { id: 13, key: 'picnic-rug', name: 'Picnic Rug', spot: 'ground', from: { kind: 'title', title: 26 } },
  { id: 14, key: 'trophy-stand', name: 'Trophy Stand', spot: 'ground', from: { kind: 'title', title: 27 } },
  { id: 15, key: 'pennant-string', name: 'Pennant String', spot: 'back', from: { kind: 'title', title: 28 } },
  { id: 16, key: 'star-lamp', name: 'Star Lamp', spot: 'back', from: { kind: 'title', title: 29 } },
  { id: 17, key: 'cosy-cushion', name: 'Cosy Cushion', spot: 'ground', from: { kind: 'title', title: 30 } },
  { id: 18, key: 'toy-balls', name: 'Toy Ball Pile', spot: 'ground', from: { kind: 'title', title: 31 } },
  { id: 19, key: 'garden-bench', name: 'Garden Bench', spot: 'ground', from: { kind: 'title', title: 32 } },
  { id: 20, key: 'bunny-bush', name: 'Bunny-ear Bush', spot: 'ground', from: { kind: 'title', title: 33 } },
];

/** The ten yard spots by index: two on the hilltop, then eight on the ground. Indexes and their kind are stored in saves and freeze. */
export const YARD_SLOTS: readonly DecorSpot[] = ['back', 'back', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground'];

/** One filled yard spot. */
export interface DecorPlacement { slot: number; decorId: number }

export const getDecor = (id: number): DecorDef | undefined => DECOR.find((d) => d.id === id);
export const decorOfPlace = (placeId: number): DecorDef | undefined => DECOR.find((d) => d.from.kind === 'trip' && d.from.place === placeId);
export const decorOfSeason = (seasonId: number): DecorDef | undefined => DECOR.find((d) => d.from.kind === 'season' && d.from.season === seasonId);
export const isStarterDecor = (d: DecorDef): boolean => d.from.kind === 'starter';
