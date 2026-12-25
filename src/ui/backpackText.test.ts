import { expect, test } from 'vitest';
import * as text from './backpackText';
import { BACKPACK_LINKS, DIARIES, PANTRY, SPARRING, petsText } from './backpackText';

test('BACKPACK_LINKS are the listed nine in order, petsText reads "2/4 pets", and no backpack text says "recipe"', () => {
  expect(BACKPACK_LINKS).toEqual([
    { label: 'Journal', hash: '#/journal' },
    { label: 'Kitchen', hash: '#/kitchen' },
    { label: 'Meadow', hash: '#/meadow' },
    { label: 'Decorate', hash: '#/decorate' },
    { label: 'Game night', hash: '#/gamenight' },
    { label: 'Send a gift', hash: '#/gift' },
    { label: 'Adopt or paste a code', hash: '#/adopt' },
    { label: 'Move to a new phone', hash: '#/move/send' },
    { label: 'Settings', hash: '#/settings' },
  ]);
  expect(petsText(2, 4)).toBe('2/4 pets');
  expect(petsText(0, 4)).toBe('0/4 pets');
  expect([PANTRY, DIARIES, SPARRING]).toEqual(['Pantry', 'Diary and postcards', 'Sparring']);
  const all = [
    ...Object.values(text as Record<string, unknown>).filter((v): v is string => typeof v === 'string'),
    ...BACKPACK_LINKS.map((l) => l.label),
    petsText(1, 4),
  ];
  for (const s of all) expect(s.toLowerCase()).not.toContain('recipe');
});
