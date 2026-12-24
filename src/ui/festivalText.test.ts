import { describe, expect, it } from 'vitest';
import { FESTIVALS, getHat } from '../data';
import { countText, cardText, endsText, festivalToastText, finishedText, nextText, prizeText, stepText } from './festivalText';

const snuggle = FESTIVALS.find((f) => f.key === 'snuggle-festival')!;

describe('festivalText', () => {
  it('card 0/3 and Done!, ends tonight/tomorrow/in 3 days, step 2 / 4 and Done, prize owned and not, toast with hat and with a dish', () => {
    expect(cardText('Snuggle Festival', 0, false)).toBe('This week: Snuggle Festival · 0/3');
    expect(cardText('Snuggle Festival', 2, false)).toBe('This week: Snuggle Festival · 2/3');
    expect(cardText('Snuggle Festival', 3, true)).toBe('This week: Snuggle Festival · Done!');
    expect(endsText(0)).toBe('Ends tonight');
    expect(endsText(1)).toBe('Ends tomorrow');
    expect(endsText(3)).toBe('Ends in 3 days');
    expect(stepText(2, 4)).toBe('2 / 4');
    expect(stepText(4, 4)).toBe('Done');
    expect(prizeText('Flower Crown', false)).toBe('Prize: the Flower Crown');
    expect(prizeText('Flower Crown', true)).toBe('You have the Flower Crown. This time the prize is a cooked treat.');
    expect(finishedText('Spar Cup')).toBe('You finished the Spar Cup!');
    expect(nextText('Kitchen Fair')).toBe('Next week: Kitchen Fair');
    expect(countText(2)).toBe('Festivals finished: 2');
    expect(festivalToastText({ def: snuggle, hat: getHat(snuggle.hat)! })).toBe('You finished the Snuggle Festival! You got the Flower Crown!');
    expect(festivalToastText({ def: snuggle, dishId: 1 })).toMatch(/^You finished the Snuggle Festival! You got a .+\.$/);
    expect(festivalToastText({ def: snuggle, dishId: 9999 })).toBe('You finished the Snuggle Festival! You got a treat.');
  });

  it('no festival text contains "recipe"', () => {
    const all = [
      cardText('X', 0, false), cardText('X', 3, true), endsText(0), endsText(1), endsText(4), stepText(1, 2), prizeText('Hat', true),
      prizeText('Hat', false), finishedText('X'), nextText('X'), countText(1), festivalToastText({ def: snuggle, dishId: 1 }),
    ];
    for (const t of all) expect(t.toLowerCase()).not.toContain('recipe');
  });
});
