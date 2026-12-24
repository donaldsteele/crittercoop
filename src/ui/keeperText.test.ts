import { expect, test } from 'vitest';
import * as text from './keeperText';

test('creator copy is as listed and never says "recipe"', () => {
  expect(text.KEEPER_HEAD).toBe('Make your keeper');
  expect(text.KEEPER_HINT).toBe('This is you in the yard. You can change it any time in Settings.');
  expect([text.SKIN, text.HAIRSTYLE, text.HAIR_COLOR, text.SHIRT]).toEqual(['Skin', 'Hair', 'Hair colour', 'Shirt']);
  expect([text.DONE, text.LATER, text.CANCEL]).toEqual(['Done', 'Later', 'Cancel']);
  expect(text.SETTINGS_HEAD).toBe('Your keeper');
  expect(text.CHANGE).toBe('Change how you look');
  expect(text.SAVED).toBe('Your keeper is ready.');
  const all = Object.values(text as Record<string, unknown>).filter((v): v is string => typeof v === 'string');
  expect(all.length).toBe(12);
  for (const s of all) expect(s.toLowerCase()).not.toContain('recipe');
});
