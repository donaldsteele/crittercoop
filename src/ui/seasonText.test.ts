import { describe, expect, test } from 'vitest';
import { FOODS, SEASONS } from '../data';
import {
  MODE_LABELS, OFF_TEXT, SEASONS_HEAD, SEASONS_HINT, foundInText, inSeasonText, nowText, snackText,
} from './seasonText';

const winter = SEASONS[3]!;

describe('seasonText', () => {
  test('seasonText: now line, off line, in season, found in, and the snack line with an extra', () => {
    expect(SEASONS_HEAD).toBe('Seasons');
    expect(MODE_LABELS).toEqual({ north: 'Northern', south: 'Southern', off: 'Off' });
    expect(nowText(winter)).toBe("It's winter at the coop.");
    expect(OFF_TEXT).toBe('Seasons are off: the coop keeps its summer look, but seasonal foods still come and go.');
    expect(SEASONS_HINT).toBe("Seasons follow your phone's date. Pick Southern if you live south of the equator.");
    expect(inSeasonText('Chestnut')).toBe('In season: Chestnut');
    expect(foundInText(winter)).toBe('Found in winter');
    expect(snackText('Glowberry', 'Chestnut', winter)).toBe('A snack arrived: Glowberry, and a Chestnut for winter!');
    expect(snackText('Glowberry', 'Apple', SEASONS[2]!)).toBe('A snack arrived: Glowberry, and an Apple for autumn!');
  });

  test('no seasons text contains "recipe"', () => {
    const texts = [
      SEASONS_HEAD, OFF_TEXT, SEASONS_HINT, ...Object.values(MODE_LABELS),
      ...SEASONS.flatMap((s) => [nowText(s), foundInText(s), snackText('Glowberry', 'x', s)]),
      ...FOODS.map((f) => inSeasonText(f.name)),
    ];
    for (const t of texts) expect(t.toLowerCase()).not.toContain('recipe');
  });
});
