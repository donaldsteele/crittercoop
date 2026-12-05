import { describe, expect, it } from 'vitest';
import { durationText, exploreRefusalText, lootText, placeName } from './questText';

describe('questText', () => {
  it('words trip lengths', () => {
    expect(durationText(900_000)).toBe('15 min');
    expect(durationText(2_700_000)).toBe('45 min');
    expect(durationText(5_400_000)).toBe('1 h 30 min');
    expect(durationText(10_800_000)).toBe('3 h');
  });

  it('lists loot: foods in id order, then the egg and the trinket', () => {
    expect(lootText({ foods: { 1: 2, 9: 1 }, eggSpeciesId: 8, trinketId: 3 })).toBe('2 Glowberries, 1 Mushroom, an egg and a Snail Shell');
    expect(lootText({ foods: { 9: 2 } })).toBe('2 Mushrooms');
    expect(lootText({ foods: {}, trinketId: 1 })).toBe('an Acorn Cap');
    expect(lootText({ foods: {} })).toBe('nothing this time');
  });

  it('words the refusals', () => {
    expect(exploreRefusalText('Pip', 'asleep')).toBe('Pip is asleep');
    expect(exploreRefusalText('Pip', 'tired')).toBe('Pip is too tired. Cook a treat in the Kitchen?');
    expect(exploreRefusalText('Pip', 'in-meadow')).toBe('Pip is resting in the Meadow');
    expect(exploreRefusalText('Pip', 'away')).toBe('Pip is away exploring');
    expect(exploreRefusalText('Pip', 'ran-away')).toBe('Pip ran away');
  });

  it('has a gentle line for anything else, such as unknown content', () => {
    expect(exploreRefusalText('Pip', 'unknown-content')).toBe("Pip can't set off right now. Try again later.");
  });

  it('names places, and an unknown one is somewhere', () => {
    expect(placeName(1)).toBe('Mossy Woods');
    expect(placeName(99)).toBe('somewhere');
  });
});
