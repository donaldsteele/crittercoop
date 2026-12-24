import type { AchievementDef, AchievementGroup } from '../data';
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

/** One "New title" sentence per title, with the hat it paid when it has one. */
export function newTitleToastText(defs: readonly AchievementDef[]): string {
  return defs
    .map((d) => {
      const hat = d.hat === undefined ? undefined : getHat(d.hat);
      return `New title: ${d.title}!${hat ? ` You got the ${hat.name} too!` : ''}`;
    })
    .join(' ');
}

/** The one toast for an existing player's first settle. */
export const summaryToastText = (n: number): string =>
  n === 1 ? "You've earned a title! See it in the Journal." : `You've earned ${n} titles! See them in the Journal.`;
