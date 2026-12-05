import { describe, expect, it } from 'vitest';
import type { CombineResult } from '../core/combine';
import { combineRefusalText, combineResultText, cooldownText, hybridHatchText, recipeCountText } from './combineText';

const HOUR = 3_600_000;

describe('combineRefusalText', () => {
  it('says why a pet cannot combine', () => {
    expect(combineRefusalText('Pip', 'baby')).toBe('Pip is still a Baby');
    expect(combineRefusalText('Pip', 'cooldown', 5 * HOUR)).toBe('Pip needs a rest. Ready again in about 5 hours.');
    expect(combineRefusalText('Pip', 'tired')).toBe('Pip is too tired. Cook a treat in the Kitchen?');
    expect(combineRefusalText('Pip', 'asleep')).toBe('Pip is asleep');
    expect(combineRefusalText('Pip', 'in-meadow')).toBe('Pip is resting in the Meadow');
    expect(combineRefusalText('Pip', 'away')).toBe('Pip is away exploring');
    expect(combineRefusalText('Pip', 'ran-away')).toBe('Pip ran away');
    expect(combineRefusalText('Pip', 'no-pet')).toBe("That pet isn't here.");
    expect(combineRefusalText('Pip', 'basket-full')).toBe('The egg basket is full');
    expect(combineRefusalText('Pip', 'same-pet')).toBe('Pick a different pet');
    expect(combineRefusalText('Pip', 'stale')).toBe("Couldn't combine right now. Try again.");
  });
});

describe('cooldownText', () => {
  it('rounds up to whole hours, at least one', () => {
    expect(cooldownText(24 * HOUR)).toBe('Ready again in about 24 hours.');
    expect(cooldownText(90 * 60_000)).toBe('Ready again in about 2 hours.');
    expect(cooldownText(60_000)).toBe('Ready again in about 1 hour.');
    expect(cooldownText(0)).toBe('Ready again in about 1 hour.');
  });
});

describe('recipeCountText', () => {
  it('counts the secret recipes found', () => {
    expect(recipeCountText(0, 8)).toBe('Secret recipes found: 0 of 8');
    expect(recipeCountText(2, 8)).toBe('Secret recipes found: 2 of 8');
  });
});

describe('combineResultText', () => {
  const base: CombineResult = { eggId: '000000000001', speciesId: 1, firstFind: false, placed: 'incubator' };

  it('a plain egg in the incubator', () => {
    expect(combineResultText('Sorrel', 'Hoot', base)).toEqual({
      title: 'Sorrel and Hoot made an egg!',
      lines: ["It's warming in the incubator."],
    });
  });

  it('a first secret recipe', () => {
    expect(combineResultText('Sorrel', 'Cinder', { ...base, speciesId: 13, recipeId: 1, firstFind: true })).toEqual({
      title: 'Sorrel and Cinder made an egg!',
      lines: ['Secret recipe found! Something new is inside.', "It's warming in the incubator."],
    });
  });

  it('a recipe found before, waiting in the basket', () => {
    expect(combineResultText('Sorrel', 'Cinder', { ...base, speciesId: 13, recipeId: 1, placed: 'basket' })).toEqual({
      title: 'Sorrel and Cinder made an egg!',
      lines: ["A secret recipe! You've found this one before.", "It's waiting in the basket."],
    });
  });
});

describe('hybridHatchText', () => {
  it('calls the first of a species brand-new', () => {
    expect(hybridHatchText('Blaze', 'Emberfox', true)).toBe("Blaze hatched! It's a brand-new Emberfox.");
  });

  it('names the species plainly once the coop has known one', () => {
    expect(hybridHatchText('Blaze', 'Emberfox', false)).toBe("Blaze hatched! It's an Emberfox!");
    expect(hybridHatchText('Puddle', 'Puddleguin', false)).toBe("Puddle hatched! It's a Puddleguin!");
  });
});
