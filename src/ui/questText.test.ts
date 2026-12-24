import { describe, expect, it } from 'vitest';
import { CHOICE_LABELS, choiceErrorText, choiceOrder, comfortLabel, decidesInText, durationText, exploreRefusalText, lootText, placeName } from './questText';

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

  it('labels the choices', () => {
    expect(CHOICE_LABELS).toEqual({ speed: 'Dash for it', brawn: 'Put your back into it', wits: 'Think it through', charm: 'Cheer them on' });
    expect(comfortLabel('Pip')).toBe('Comfort Pip');
  });

  it('counts down to the decision', () => {
    expect(decidesInText('Pip', 4 * 60_000)).toBe('Pip decides in 4 min…');
    expect(decidesInText('Pip', 3 * 60_000 + 1)).toBe('Pip decides in 4 min…');
    expect(decidesInText('Pip', 59_000)).toBe('Pip decides in less than a minute…');
    expect(decidesInText('Pip', 0)).toBe('Pip decides in less than a minute…');
  });

  it('orders the three choices the same way for the same seed and differently across seeds', () => {
    const a = choiceOrder(7, 0);
    expect([...a].sort()).toEqual(['stat0', 'stat1', 'treat']);
    expect(choiceOrder(7, 0)).toEqual(a);
    const seen = new Set(Array.from({ length: 30 }, (_, i) => choiceOrder(i, 0).join()));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('says why a choice did not go through', () => {
    expect(choiceErrorText('Pip', 'no-treat')).toBe('No treats left.');
    for (const e of ['closed', 'bad-choice', 'not-away']) expect(choiceErrorText('Pip', e)).toBe('That moment has passed.');
    expect(choiceErrorText('Pip', 'no-pet')).toBe("That pet isn't here.");
  });

  it('lootText adds "a Kite" for a decor find', () => {
    expect(lootText({ foods: {}, decorId: 6 })).toBe('a Kite');
    expect(lootText({ foods: { 1: 2 }, trinketId: 1, decorId: 6 })).toBe('2 Glowberries, an Acorn Cap and a Kite');
    expect(lootText({ foods: {}, decorId: 4 })).toBe('a Mushroom Stool');
  });
});
