/** The four Kitchen mini-games. Append-only. */
export const KITCHEN_GAMES = [
  { id: 1, key: 'berry-patch', name: 'Berry Patch' },
  { id: 2, key: 'pond', name: 'Pond' },
  { id: 3, key: 'forage', name: 'Forage' },
  { id: 4, key: 'stir', name: 'Stir' },
] as const;

export type KitchenGameKey = (typeof KITCHEN_GAMES)[number]['key'];
export type GatherKey = Exclude<KitchenGameKey, 'stir'>;

/** Round length and the two score thresholds for tier 1 and 2 drops. Set from each game's scripted players (all four games are tuned). */
export const KITCHEN_TUNING: Record<KitchenGameKey, { durationMs: number; tiers: readonly [number, number] }> = {
  'berry-patch': { durationMs: 40_000, tiers: [4, 10] },
  pond: { durationMs: 40_000, tiers: [5, 25] },
  forage: { durationMs: 40_000, tiers: [16, 39] },
  stir: { durationMs: 24_000, tiers: [17, 30] },
};

/** What each gathering game can drop: [food id, weight]. Never the expedition-only foods 5, 6 or 7. */
export const GATHER_DROPS: Record<GatherKey, readonly (readonly [foodId: number, weight: number])[]> = {
  'berry-patch': [[1, 5], [3, 4], [10, 1]],
  pond: [[2, 1], [8, 1]],
  forage: [[9, 1], [4, 1]],
};
