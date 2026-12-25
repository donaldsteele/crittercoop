import { expect, test } from 'vitest';
import * as text from './worldText';
import { basketText, feedAllText, worldLabel } from './worldText';

test('feedAllText, worldLabel joins and basketText read as listed; no world text says "recipe"', () => {
  expect(feedAllText(1)).toBe('Fed 1 pet some Chow.');
  expect(feedAllText(3)).toBe('Fed 3 pets some Chow.');
  expect(worldLabel('the nest', ['Rowan', 'Hoot'])).toBe('The yard. You are by the nest. Near you: Rowan and Hoot.');
  expect(worldLabel(undefined, [])).toBe('The yard.');
  expect(worldLabel(undefined, ['Rowan'])).toBe('The yard. Near you: Rowan.');
  expect(worldLabel('the noticeboard', [])).toBe('The yard. You are by the noticeboard.');
  expect(worldLabel(undefined, ['A', 'B', 'C'])).toBe('The yard. Near you: A, B and C.');
  expect(basketText(1)).toBe('Basket: 1 egg');
  expect(basketText(2)).toBe('Basket: 2 eggs');
  expect(text.WHERE).toEqual({
    nest: 'the nest', board: 'the noticeboard', bed: 'the garden', pond: 'the pond', forage: 'a bush', pot: 'the cooking pot', toybox: 'the toy box',
    stall: 'the festival stall', tree: 'a fruit tree',
  });
  expect(text.FEED_ALL).toBe('Feed all');
  expect([text.PETS, text.PLACES, text.BACKPACK, text.CLOSE, text.NEST, text.NOTICEBOARD]).toEqual(
    ['Pets', 'Places', 'Backpack', 'Close', 'Nest', 'Noticeboard'],
  );
  expect(text.FEED_NONE).toBe('No one is hungry and awake right now.');
  expect(text.NO_PETS).toBe('No pets in the coop right now. Bring some back from the Meadow.');
  const all = [
    ...Object.values(text as Record<string, unknown>).filter((v): v is string => typeof v === 'string'),
    ...Object.values(text.WHERE),
    feedAllText(1), feedAllText(2), worldLabel('the nest', ['A', 'B']), basketText(1), basketText(3),
  ];
  for (const s of all) expect(s.toLowerCase()).not.toContain('recipe');
});

test('worldLabel names the area, with the empty-meadow line; the v0.21.0 words read as listed', () => {
  expect(worldLabel(undefined, [], 'yard')).toBe('The yard.');
  expect(worldLabel(undefined, [], 'meadow')).toBe('The meadow.');
  expect(worldLabel(undefined, [], 'meadow', true)).toBe('The meadow. Nobody is resting in the Meadow.');
  expect(worldLabel('a bush', ['Bean'], 'meadow')).toBe('The meadow. You are by a bush. Near you: Bean.');
  expect(worldLabel(undefined, [], 'orchard')).toBe('The orchard.');
  expect([text.GO_YARD, text.GO_MEADOW, text.GO_ORCHARD, text.RESTING, text.TREES, text.STALL, text.DECORATE]).toEqual(
    ['Go to the Yard', 'Go to the Meadow', 'Go to the Orchard', 'Resting in the Meadow', 'Fruit trees', 'Festival stall', 'Decorate'],
  );
});
