import type { SeasonDef } from '../data/seasons';
import type { SeasonMode } from '../core/season';

// Words for the Seasons setting and the seasonal hints (v0.17.0). Season names are lower case inside a sentence.

export const SEASONS_HEAD = 'Seasons';
export const MODE_LABELS: Record<SeasonMode, string> = { north: 'Northern', south: 'Southern', off: 'Off' };
export const OFF_TEXT = 'Seasons are off: the coop keeps its summer look, but seasonal foods still come and go.';
export const SEASONS_HINT = "Seasons follow your phone's date. Pick Southern if you live south of the equator.";

export const nowText = (s: SeasonDef): string => `It's ${s.key} at the coop.`;
export const inSeasonText = (foodName: string): string => `In season: ${foodName}`;
export const foundInText = (s: SeasonDef): string => `Found in ${s.key}`;
/** "an" before a vowel-initial food name (an Apple), else "a". */
export const snackText = (foodName: string, extraName: string, s: SeasonDef): string =>
  `A snack arrived: ${foodName}, and ${/^[aeiou]/i.test(extraName) ? 'an' : 'a'} ${extraName} for ${s.key}!`;
