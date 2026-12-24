import type { AchievementDef, AchievementGroup } from '../data';
import { getDecor } from '../data/decor';
import { getHat } from '../data/hats';
import { diaryDate } from './diaryText';

export const GROUP_NAMES: Record<AchievementGroup, string> = {
  play: 'Play', care: 'Care', trip: 'Trips', kitchen: 'Kitchen', spar: 'Spars', friends: 'Friends',
};

export const titleCountText = (n: number, total: number): string => `${n} of ${total} titles earned`;
export const titleProgressText = (n: number, need: number): string => `${n} / ${need}`;
export const yourTitleText = (title?: string): string => `Your title: ${title ?? 'none'}`;
export const unlocksText = (hat: string): string => `Unlocks the ${hat}`;
export const earnedText = (at: number): string => `Earned ${diaryDate(at)}`;

/** One "New title" sentence per title, with the hat or decoration it paid when it has one. */
export function newTitleToastText(defs: readonly AchievementDef[]): string {
  return defs
    .map((d) => {
      const hat = d.hat === undefined ? undefined : getHat(d.hat);
      const decor = d.decor === undefined ? undefined : getDecor(d.decor);
      const prize = hat ?? decor;
      return `New title: ${d.title}!${prize ? ` You got the ${prize.name} too!` : ''}`;
    })
    .join(' ');
}

/** Titles at which one write gets the summary toast instead of a sentence per title. */
export const TITLE_SUMMARY_AT = 3;

/** The toast for what one write earned: the summary for a first settle or a big haul, else each new title. */
export const titleToastFor = (summary: boolean, earned: readonly AchievementDef[]): string =>
  summary || earned.length >= TITLE_SUMMARY_AT ? summaryToastText(earned.length) : newTitleToastText(earned);

/** The one toast for an existing player's first settle. */
export const summaryToastText = (n: number): string =>
  n === 1 ? "You've earned a title! See it in the Journal." : `You've earned ${n} titles! See them in the Journal.`;
