import type { BestReport, Medal } from '../core/medals';
import type { PlayOutcome, PlayRefusal } from '../core/playOps';
import { PLAY_GAMES, GAME_INFO } from '../data';
import type { GameKey, StatKey } from '../data';
import { tiredHint } from './kitchenText';

// Copy for the mini-games: refusals, the result card and finish errors.

export const gameName = (game: GameKey): string => PLAY_GAMES.find((g) => g.id === GAME_INFO[game].id)?.name ?? 'Game';

/** 'speed' → 'Speed'. */
export function statName(stat: StatKey): string {
  return stat.charAt(0).toUpperCase() + stat.slice(1);
}

/** Why a pet can't start a game. */
export function playRefusalText(name: string, reason: PlayRefusal): string {
  if (reason === 'tired') return tiredHint(name);
  if (reason === 'asleep') return `${name} is asleep`;
  if (reason === 'in-meadow') return `${name} is resting in the Meadow`;
  if (reason === 'away') return `${name} is away exploring`;
  if (reason === 'ran-away') return `${name} ran away`;
  return "That pet isn't here.";
}

const REFUSALS: readonly string[] = ['no-pet', 'in-meadow', 'away', 'ran-away', 'asleep', 'tired'];
const GONE: readonly string[] = ['away', 'ran-away', 'in-meadow'];

/** The update banner's wording (UpdatePrompt), also given for a game finished in a tab another tab has updated. */
export const OUTDATED_TEXT = 'Critter Coop was updated in another tab. Reload to keep playing.';

/** Why a finished game was not applied. Anything that is not a refusal (no-game, bad-result) gets a gentle line. */
export function finishErrorText(name: string, error: string): string {
  if (error === 'outdated') return OUTDATED_TEXT;
  if (GONE.includes(error)) return `${name} isn't here any more.`;
  if (REFUSALS.includes(error)) return playRefusalText(name, error as PlayRefusal);
  return 'Something went wrong. Nothing was changed.';
}

/** 'Best 23'. Bests are shown whole: Kitchen scores can have a fraction. */
export const bestText = (score: number): string => `Best ${Math.floor(score)}`;
/** The medal's accessible name; only for a silver or gold one. */
export const medalName = (medal: Exclude<Medal, 'none'>): string => (medal === 'gold' ? 'Gold medal' : 'Silver medal');
export const BEST_SCORES_HEADING = 'Best scores';
export const medalCountText = (n: number, total: number): string => `Medals ${n} of ${total}`;
export const newBestText = 'New best!';
export const medalWonText = (medal: Exclude<Medal, 'none'>): string => `${medalName(medal)}!`;

/** The result card's best-score lines: a new best, and a medal won or upgraded. */
export function bestLines(b: BestReport): string[] {
  return [...(b.isNew ? [newBestText] : []), ...(b.medalUp && b.medal !== 'none' ? [medalWonText(b.medal)] : [])];
}

export const gaveUpText = (name: string): string => `${name} got bored and flopped down.`;

function statLine(name: string, o: PlayOutcome): string {
  if (o.gained > 0) return `${statName(o.stat)} +${o.gained}`;
  if (o.limit === 'day') return `${name} has trained enough for today.`;
  if (o.limit === 'cap') return `${name}'s ${statName(o.stat)} can't go higher by playing.`;
  return 'No training this time.';
}

/** The result card's lines, in order: gave up, score, training, Fun (unless it rounds to 0), favourite. */
export function outcomeLines(name: string, game: GameKey, o: PlayOutcome & { score: number }): string[] {
  return [
    ...(o.gaveUp ? [gaveUpText(name)] : []),
    `Score: ${o.score}`,
    ...bestLines(o.best),
    statLine(name, o),
    // Needs are fractional: a nearly full pet gains a sliver, and +0 is left out.
    ...(Math.round(o.fun) > 0 ? [`Fun +${Math.round(o.fun)}`] : []),
    ...(o.favourite ? [`${name} loves ${gameName(game)}!`] : []),
  ];
}
