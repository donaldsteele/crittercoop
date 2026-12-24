import { describe, expect, it } from 'vitest';
import { DECOR, getDecor } from '../data';
import * as text from './decorText';
import {
  DECORATE, DECORATE_HEAD, DECORATE_HINT, DONE, EDIT_LABEL, NONE_FITS, REMOVE, STILL_TO_FIND,
  decorSnackText, leftText, partyPrizeText, pickHead, refusalText, slotLabel, slotName, sourceText,
} from './decorText';

describe('decorText', () => {
  it('slot names and labels, left counts, source lines for every DECOR row, the snack line with "a"/"an", and the party prize line', () => {
    expect(DECORATE).toBe('Decorate');
    expect(DECORATE_HEAD).toBe('Decorate the coop');
    expect(DECORATE_HINT).toBe('Tap a spot, then pick a piece. Decorations are just for looks.');
    expect(REMOVE).toBe('Take it away');
    expect(NONE_FITS).toBe('No pieces for this spot yet.');
    expect(STILL_TO_FIND).toBe('Still to find');
    expect(DONE).toBe('Done');
    expect(EDIT_LABEL).toBe('The coop yard. Pick a spot with the buttons below.');
    expect(Array.from({ length: 10 }, (_, i) => slotName(i))).toEqual([
      'Hilltop 1', 'Hilltop 2', 'Yard 1', 'Yard 2', 'Yard 3', 'Yard 4', 'Yard 5', 'Yard 6', 'Yard 7', 'Yard 8',
    ]);
    expect(slotLabel(4, 'Hay Bale')).toBe('Yard 3: Hay Bale');
    expect(slotLabel(4)).toBe('Yard 3: empty');
    expect(slotLabel(0, 'Kite')).toBe('Hilltop 1: Kite');
    expect(pickHead(4)).toBe('Pick a piece for Yard 3');
    expect(leftText('Hay Bale', 1)).toBe('Hay Bale (1 left)');
    expect(leftText('Hay Bale', 0)).toBe('Hay Bale (0 left)');
    expect(DECOR.map((d) => sourceText(d))).toEqual([
      'Every coop has one', 'Every coop has one', 'Every coop has one',
      'Found on trips to Mossy Woods', 'Found on trips to Crystal Caves', 'Found on trips to Cloud Peaks',
      'Found on trips to Sunken Shore', 'Found on trips to Old Orchard',
      'Comes with the daily snack in spring', 'Comes with the daily snack in summer',
      'Comes with the daily snack in autumn', 'Comes with the daily snack in winter',
      'Earn the Picnic Chef title', 'Earn the Trophy Keeper title', 'Earn the Party Planner title', 'Earn the Home Sweet Coop title',
      ...DECOR.slice(16, 20).map((d) => expect.stringMatching(/^Earn the .+ title$/)),
    ]);
    expect(sourceText(getDecor(16)!)).toBe('Earn the Home Sweet Coop title');
    expect(decorSnackText('Snowman')).toBe('A Snowman came too, for the yard!');
    expect(decorSnackText('Old Lamp')).toBe('An Old Lamp came too, for the yard!');
    expect(partyPrizeText(3, 5, 'Pennant String')).toBe('Finish 5 festivals to win the Pennant String: 3 / 5');
  });

  it('refusals say why in plain words', () => {
    expect(refusalText('no-decor')).toBe('You have none of those left to place. Take one away first.');
    expect(refusalText('wrong-spot', 'ground')).toBe('That piece goes on a ground spot.');
    expect(refusalText('wrong-spot', 'back')).toBe('That piece goes on a hilltop spot.');
    expect(refusalText('bad-slot')).toBe('Pick a spot first.');
    expect(refusalText('outdated')).toBe("That didn't work. Try again.");
  });

  it('no decor text contains "recipe"', () => {
    const all = [
      ...(Object.values(text) as unknown[]).filter((v): v is string => typeof v === 'string'),
      ...Array.from({ length: 10 }, (_, i) => [slotName(i), slotLabel(i), slotLabel(i, 'Kite'), pickHead(i)]).flat(),
      ...DECOR.map((d) => sourceText(d)), leftText('Kite', 2), decorSnackText('Kite'), partyPrizeText(1, 5, 'Pennant String'),
    ];
    for (const s of all) expect(s.toLowerCase()).not.toContain('recipe');
  });
});
