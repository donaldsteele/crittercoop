import { describe, expect, it } from 'vitest';
import { getAchievement } from '../data';
import { diaryDate } from './diaryText';
import {
  GROUP_NAMES, earnedText, newTitleToastText, summaryToastText, titleToastFor, titleCountText, titleProgressText, unlocksText, yourTitleText,
} from './titleText';

const def = (id: number) => getAchievement(id)!;

describe('titleText', () => {
  it('names the groups and writes count, progress, your title, unlocks and earned date', () => {
    expect(Object.values(GROUP_NAMES)).toEqual(['Play', 'Care', 'Trips', 'Kitchen', 'Spars', 'Friends']);
    expect(titleCountText(3, 22)).toBe('3 of 22 titles earned');
    expect(titleProgressText(7, 10)).toBe('7 / 10');
    expect(yourTitleText('Explorer')).toBe('Your title: Explorer');
    expect(yourTitleText()).toBe('Your title: none');
    expect(unlocksText('Big Bow')).toBe('Unlocks the Big Bow');
    const at = Date.UTC(2026, 11, 20, 12);
    expect(earnedText(at)).toBe(`Earned ${diaryDate(at)}`);
  });

  it('toasts a single title, one with a hat, a batch, and the summary for 1 and 6', () => {
    expect(newTitleToastText([def(1)])).toBe('New title: Medal Winner!');
    expect(newTitleToastText([def(4)])).toBe('New title: Gentle Paws! You got the Big Bow too!');
    expect(newTitleToastText([def(1), def(4)])).toBe('New title: Medal Winner! New title: Gentle Paws! You got the Big Bow too!');
    expect(summaryToastText(1)).toBe("You've earned a title! See it in the Journal.");
    expect(summaryToastText(6)).toBe("You've earned 6 titles! See them in the Journal.");
  });

  it('titleToastFor: a first settle or 3+ titles get the summary; 1-2 get a sentence per title', () => {
    expect(titleToastFor(false, [def(1)])).toBe(newTitleToastText([def(1)]));
    expect(titleToastFor(false, [def(1), def(4)])).toBe(newTitleToastText([def(1), def(4)]));
    expect(titleToastFor(false, [def(1), def(2), def(4)])).toBe("You've earned 3 titles! See them in the Journal.");
    expect(titleToastFor(true, [def(1)])).toBe(summaryToastText(1));
  });

  it('the title toast names a decor prize: "New title: Picnic Chef! You got the Picnic Rug too!"', () => {
    expect(newTitleToastText([def(26)])).toBe('New title: Picnic Chef! You got the Picnic Rug too!');
    expect(newTitleToastText([def(1), def(28)])).toBe('New title: Medal Winner! New title: Party Planner! You got the Pennant String too!');
  });
});
