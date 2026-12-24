import { YARD_SLOTS, getAchievement, getPlace, getSeason, withArticle } from '../data';
import type { DecorDef, DecorSpot } from '../data';

// Copy for decorating the coop (v0.18.0): the Decorate screen, the snack toast and the festival's second prize.

export const DECORATE = 'Decorate';
export const DECORATE_HEAD = 'Decorate the coop';
export const DECORATE_HINT = 'Tap a spot, then pick a piece. Decorations are just for looks.';
export const REMOVE = 'Take it away';
export const NONE_FITS = 'No pieces for this spot yet.';
export const STILL_TO_FIND = 'Still to find';
export const DONE = 'Done';
/** The Scene's accessible name in edit mode. */
export const EDIT_LABEL = 'The coop yard. Pick a spot with the buttons below.';

/** "Hilltop 1", "Hilltop 2", then "Yard 1" to "Yard 8". */
export function slotName(slot: number): string {
  const hills = YARD_SLOTS.filter((s) => s === 'back').length;
  return slot < hills ? `Hilltop ${slot + 1}` : `Yard ${slot - hills + 1}`;
}

/** "Yard 3: Hay Bale", or "Yard 3: empty". */
export const slotLabel = (slot: number, piece?: string): string => `${slotName(slot)}: ${piece ?? 'empty'}`;

export const pickHead = (slot: number): string => `Pick a piece for ${slotName(slot)}`;

export const leftText = (name: string, n: number): string => `${name} (${n} left)`;

/** Where a piece comes from. */
export function sourceText(def: DecorDef): string {
  const from = def.from;
  if (from.kind === 'starter') return 'Every coop has one';
  if (from.kind === 'trip') return `Found on trips to ${getPlace(from.place)?.name ?? 'a faraway place'}`;
  if (from.kind === 'season') return `Comes with the daily snack in ${getSeason(from.season)?.name.toLowerCase() ?? 'its season'}`;
  return `Earn the ${getAchievement(from.title)?.title ?? 'right'} title`;
}

/** "A Snowman came too, for the yard!" */
export function decorSnackText(name: string): string {
  const a = withArticle(name);
  return `${a.charAt(0).toUpperCase()}${a.slice(1)} came too, for the yard!`;
}

/** "Finish 5 festivals to win the Pennant String: 3 / 5" */
export const partyPrizeText = (n: number, need: number, piece: string): string =>
  `Finish ${need} festivals to win the ${piece}: ${Math.min(n, need)} / ${need}`;

/** Why a placement was refused, in plain words. `spot` is the piece's own spot kind, for 'wrong-spot'. */
export function refusalText(error: string, spot?: DecorSpot): string {
  if (error === 'no-decor') return 'You have none of those left to place. Take one away first.';
  if (error === 'wrong-spot') return `That piece goes on a ${spot === 'back' ? 'hilltop' : 'ground'} spot.`;
  if (error === 'bad-slot') return 'Pick a spot first.';
  return "That didn't work. Try again.";
}
