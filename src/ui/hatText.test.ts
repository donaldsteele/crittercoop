import { describe, expect, it } from 'vitest';
import { HATS } from '../data/hats';
import { CHANGE_HAT, CHOOSE_HAT, HATS_STAY_HOME, MORE_HATS, hatFailText, hatLineText } from './hatText';

describe('hatText', () => {
  it('hatLineText: "Hat: Party Hat", "Hat: a hat" for an unknown id, "Hat: none"', () => {
    expect(hatLineText('Party Hat', true)).toBe('Hat: Party Hat');
    expect(hatLineText(undefined, true)).toBe('Hat: a hat');
    expect(hatLineText(undefined, false)).toBe('Hat: none');
  });
  it('hatFailText says why', () => {
    expect(hatFailText('away')).toBe('Hats wait until the trip is over.');
    expect(hatFailText('no-hat')).toBe("You don't have that hat yet.");
    expect(hatFailText('x')).toBe("That didn't work. Try again.");
    expect(hatFailText(undefined)).toBe("That didn't work. Try again.");
  });
  it('no hat text contains "recipe"', () => {
    const all = [CHOOSE_HAT, CHANGE_HAT, MORE_HATS, HATS_STAY_HOME, hatFailText('away'), hatFailText('no-hat'), hatFailText('?'), ...HATS.map((h) => hatLineText(h.name, true))];
    for (const t of all) expect(t.toLowerCase()).not.toContain('recipe');
  });
});
