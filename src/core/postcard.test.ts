import { describe, expect, it } from 'vitest';
import { CAPTION_MAX, captionFromLine, captionSuggestions, clampCaption, postcardBackdrops } from './postcard';
import { PET_ID, entry } from './trinketFixtures';
import type { CoopState, ExpeditionReport, PetEntry } from './types';

const report = (petId: string, placeId: number): ExpeditionReport => ({
  id: `r${petId}${placeId}`, kind: 'explore', placeId, startedAt: 0, endsAt: 1, seed: 1, steps: [], loot: { foods: {} },
  fearHit: false, petId, petName: 'X', seen: true,
});

const coopWith = (pet: PetEntry, reports: ExpeditionReport[]): CoopState => ({
  coopId: 'c', coopName: 'Moon barn', createdAt: 0, pets: { [pet.pet.id]: pet }, eggs: [], adoptedEggIds: [], registry: {},
  inventory: {}, lastTreatDay: 0, settings: { muted: false }, reports,
});

describe('postcardBackdrops', () => {
  it('yard first, then unique visited places from diary and reports, unknown place ids skipped', () => {
    const e = entry();
    e.life.diary = [
      { at: 1, k: 1 },
      { at: 2, k: 3, a: 4, b: 1 },
      { at: 3, k: 3, a: 99 },
      { at: 4, k: 3, a: 2 },
      { at: 5, k: 7, a: 1 }, // a bond entry's `a` is not a place
    ];
    const c = coopWith(e, [report(PET_ID, 3), report(PET_ID, 4), report('someone-else', 1)]);
    expect(postcardBackdrops(e, c)).toEqual([
      { kind: 'yard' }, { kind: 'spot', placeId: 2 }, { kind: 'spot', placeId: 3 }, { kind: 'spot', placeId: 4 },
    ]);
  });

  it('is only the yard for a pet that has been nowhere', () => {
    const e = entry();
    expect(postcardBackdrops(e, { ...coopWith(e, []), reports: undefined })).toEqual([{ kind: 'yard' }]);
  });
});

describe('clampCaption', () => {
  it('keeps 40 code points and never splits an emoji; trims spaces', () => {
    expect(CAPTION_MAX).toBe(40);
    expect(clampCaption('  hello  ')).toBe('hello');
    expect(clampCaption('a'.repeat(50))).toBe('a'.repeat(40));
    const emoji = `${'b'.repeat(39)}🐾🐾`;
    expect(clampCaption(emoji)).toBe(`${'b'.repeat(39)}🐾`);
    expect(Array.from(clampCaption('🐾'.repeat(45)))).toHaveLength(40);
  });
});

describe('captionFromLine', () => {
  it('keeps a line that fits, else cuts at a word and adds an ellipsis, within 40', () => {
    expect(captionFromLine('I won a spar today!')).toBe('I won a spar today!');
    const long = 'I had an adventure at Crystal Caves and found something shiny!';
    expect(captionFromLine(long)).toBe('I had an adventure at Crystal Caves…');
    expect(Array.from(captionFromLine('x'.repeat(60)))).toHaveLength(40);
    expect(captionFromLine('x'.repeat(60)).endsWith('…')).toBe(true);
  });
});

describe('captionSuggestions', () => {
  it('names the place for a spot and the pet for the yard, all ≤ 40', () => {
    const e = entry();
    const spot = captionSuggestions(e, { kind: 'spot', placeId: 2 });
    expect(spot[0]).toBe('Greetings from the Crystal Caves!');
    const yard = captionSuggestions(e, { kind: 'yard' });
    expect(yard[0]).toBe('Pip says hi!');
    e.pet.name = 'A'.repeat(24);
    for (const b of [{ kind: 'yard' } as const, { kind: 'spot', placeId: 4 } as const]) {
      const s = captionSuggestions(e, b);
      expect(s.length).toBeGreaterThanOrEqual(2);
      expect(s.length).toBeLessThanOrEqual(3);
      for (const line of s) expect(Array.from(line).length).toBeLessThanOrEqual(CAPTION_MAX);
    }
  });
});
