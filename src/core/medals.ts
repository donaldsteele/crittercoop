import { PLAY_GAMES, gameKeyOf } from '../data';
import type { KitchenGameKey } from '../data';
import { gameTier } from './games/common';
import type { Tier } from './games/common';
import { kitchenTier } from './kitchen';
import type { CoopState, PetLife } from './types';

export type Medal = 'none' | 'silver' | 'gold';
/** What a finished run says about the best score: `score` is the best after the run. */
export interface BestReport { score: number; isNew: boolean; medal: Medal; medalUp: boolean }

const MEDALS: readonly Medal[] = ['none', 'silver', 'gold'];
export const medalOfTier = (tier: Tier): Medal => MEDALS[tier]!;

export const petBest = (life: PetLife, gameId: number): number => life.best?.[gameId] ?? 0;

/** The medal for a pet's best score in a game; 'none' for an id this version doesn't know (never throws). */
export function petMedal(life: PetLife, gameId: number): Medal {
  if (!gameKeyOf(gameId)) return 'none';
  return medalOfTier(gameTier(gameId, petBest(life, gameId)));
}

/** How many play games this pet has a silver or gold medal in. */
export const petMedalCount = (life: PetLife): number =>
  PLAY_GAMES.filter((g) => petMedal(life, g.id) !== 'none').length;

export const kitchenBestOf = (coop: CoopState, game: KitchenGameKey): number => coop.kitchenBest?.[game] ?? 0;
export const kitchenMedal = (coop: CoopState, game: KitchenGameKey): Medal =>
  medalOfTier(kitchenTier(game, kitchenBestOf(coop, game)));

/** Fold one score into a stored best. A score of 0 never counts as a best. */
export function noteBest(
  prev: number, score: number, tierOf: (s: number) => Tier,
): { best: number; report: BestReport } {
  const isNew = score > prev;
  const best = isNew ? score : prev;
  const medal = medalOfTier(tierOf(best));
  return { best, report: { score: best, isNew, medal, medalUp: medal !== medalOfTier(tierOf(prev)) } };
}
