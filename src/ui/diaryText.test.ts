import { describe, expect, it } from 'vitest';
import type { CoopState, DiaryEntry, Pet, PetLife } from '../core/types';
import { DK, TRIP_EGG, TRIP_SCARED, TRIP_TRINKET } from '../data/diaryKinds';
import { diaryDate, diaryLine, visibleDiary } from './diaryText';

const pet = { name: 'Mochi', origin: { coopId: 'x', coopName: 'Moonbarn', how: 'copy' } } as unknown as Pet;
const coop = {} as CoopState;
const line = (e: DiaryEntry, p: Pet = pet): string | null => diaryLine(e, p, coop);

describe('diaryLine', () => {
  it('every DK kind gives a non-empty line; unknown k 40 gives null', () => {
    for (const k of Object.values(DK)) {
      for (const at of [1, 2, 3, 4, 5]) {
        const l = line({ at, k, a: 1, b: 1 });
        expect(l && l.length > 0).toBe(true);
      }
      expect(line({ at: 1, k })).toBeTruthy();
    }
    expect(line({ at: 1, k: 40 })).toBeNull();
  });

  it('variant is stable for the same entry', () => {
    const e = { at: 123456, k: DK.grew };
    expect(line(e)).toBe(line({ ...e }));
  });

  it('trip line names the place and mentions the trinket; merged spar says the count', () => {
    for (let at = 0; at < 6; at++) {
      expect(line({ at, k: DK.trip, a: 2, b: TRIP_TRINKET })).toMatch(/Crystal Caves.*found something shiny!/);
      expect(line({ at, k: DK.trip, a: 1, b: TRIP_EGG })).toMatch(/Mossy Woods.*found an egg!/);
      expect(line({ at, k: DK.trip, a: 3, b: TRIP_SCARED })).toMatch(/Cloud Peaks.*scared/);
    }
    expect(line({ at: 1, k: DK.spar, a: 1, n: 3 })).toContain('3 spars');
  });

  it('writes the details of the other kinds', () => {
    expect(line({ at: 1, k: DK.trait, a: 4, b: 3 })).toMatch(/shy.*brave/);
    expect(line({ at: 1, k: DK.medal, a: 7, b: 2 })).toContain('gold medal at Burrow Bop');
    expect(line({ at: 1, k: DK.medal, a: 1, b: 1 })).toContain('silver');
    expect(line({ at: 1, k: DK.arrived, a: 2 })).toMatch(/^I (came from|left) Moonbarn's coop (to live at|and moved into) .+!$/);
    expect(line({ at: 1, k: DK.arrived, a: 3 })).toBe('I hatched from an egg Moonbarn sent!');
    expect(line({ at: 1, k: DK.arrived, a: 1 })).toMatch(/hatched/);
    expect(line({ at: 1, k: DK.gameNight, a: 1, b: 8 })).toContain('Champion of Game night');
    expect(line({ at: 1, k: DK.gameNight, a: 3 })).toContain('semi-final');
    expect(line({ at: 1, k: DK.parent, a: 1 })).toMatch(/parent/);
    expect(line({ at: 1, k: DK.league, a: 1 })).toContain('Sprout');
    expect(line({ at: 1, k: DK.league, a: 8, b: 1 })).toMatch(/champion/);
  });

  it('uses a/an for the egg species, and both trip finds', () => {
    for (let at = 0; at < 8; at++) {
      expect(line({ at, k: DK.parent, a: 13 })).toMatch(/\ban Emberfox egg/i);
      expect(line({ at, k: DK.parent, a: 1 })).toMatch(/\ba Fox egg/i);
      expect(line({ at, k: DK.parent, a: 3 })).toMatch(/\ban Axolotl egg/i);
      expect(line({ at, k: DK.trip, a: 1, b: TRIP_EGG | TRIP_TRINKET })).toMatch(/shiny.*egg/);
      expect(line({ at, k: DK.gameNight, a: 0 })).not.toMatch(/quarter/);
      expect(line({ at, k: DK.gameNight, a: 9 })).toContain('I played at Game night');
      expect(line({ at, k: DK.league, a: 99 })).not.toMatch(/next/);
    }
  });

  it('kind 14 is exactly "I started a diary today!"; no line contains "recipe"', () => {
    expect(line({ at: 1, k: DK.started })).toBe('I started a diary today!');
    for (const k of Object.values(DK)) for (let at = 0; at < 6; at++) for (const a of [0, 1, 2, 3, 4]) expect(line({ at, k, a, b: 1, n: 2 })).not.toMatch(/recipe/i);
  });
});

describe('visibleDiary', () => {
  it('is newest first, keeps the original index, and drops unknown kinds', () => {
    const life = { diary: [{ at: 50, k: 14 }, { at: 10, k: 3, a: 1 }, { at: 99, k: 40 }, { at: 50, k: 2 }] } as unknown as PetLife;
    expect(visibleDiary(life).map((r) => r.index)).toEqual([3, 0, 1]);
    expect(visibleDiary({} as PetLife)).toEqual([]);
  });
});

describe('diaryDate', () => {
  it('is a short local date', () => {
    const at = new Date(2026, 11, 8, 12).getTime();
    expect(diaryDate(at)).toBe(new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  });
});

describe('team trip diary line (kind 15)', () => {
  const reports = [{ petId: 'p1', endsAt: 500, friend: { name: 'Nibs' } }];
  const cp = { reports } as unknown as CoopState;
  const p = { id: 'p1', name: 'Mochi', origin: { coopId: 'x', coopName: 'Moonbarn', how: 'copy' } } as unknown as Pet;

  it('names the friend from the matching report, else "a friend"; merged says the count', () => {
    for (let at = 0; at < 4; at++) {
      expect(diaryLine({ at: 500, k: DK.teamTrip, a: 2 }, p, cp)).toMatch(/^I went on a team trip to the Crystal Caves with Nibs!/);
      expect(diaryLine({ at: 501, k: DK.teamTrip, a: 2 }, p, cp)).toMatch(/with a friend!/);
    }
    expect(diaryLine({ at: 500, k: DK.teamTrip, a: 2, n: 3 }, p, cp)).toBe('I went on 3 team trips to the Crystal Caves today!');
    expect(diaryLine({ at: 500, k: DK.teamTrip, a: 2, b: TRIP_TRINKET | TRIP_EGG }, p, cp)).toMatch(/something shiny and an egg/);
    expect(diaryLine({ at: 500, k: DK.teamTrip, a: 2, n: 3, b: TRIP_TRINKET | TRIP_EGG | TRIP_SCARED }, p, cp)).toBe("I went on 3 team trips to the Crystal Caves today! We found something shiny and an egg! Something there scared me a little, but I'm okay.");
    expect(diaryLine({ at: 500, k: DK.teamTrip, a: 2, b: TRIP_SCARED }, p, cp)).toMatch(/scared/);
  });

  it('visibleDiary shows kind 15; no diary line contains "recipe"', () => {
    const life = { diary: [{ at: 1, k: DK.teamTrip, a: 1 }] } as unknown as PetLife;
    expect(visibleDiary(life)).toHaveLength(1);
    for (const k of Object.values(DK)) for (let at = 0; at < 6; at++) expect(diaryLine({ at, k, a: 1, b: 1 }, p, cp)).not.toMatch(/recipe/i);
  });

  it('diary kind 16 names the hat; an unknown hat id says "my new hat"; merged says "I tried on 2 new hats today!"', () => {
    expect(line({ at: 1, k: DK.hat, a: 2 })).toBe('I tried on my new Daisy Clip!');
    expect(line({ at: 1, k: DK.hat, a: 99 })).toBe('I tried on my new hat!');
    expect(line({ at: 1, k: DK.hat, a: 2, n: 2 })).toBe('I tried on 2 new hats today!');
    expect(line({ at: 1, k: DK.hat, a: 2 })!.toLowerCase()).not.toContain('recipe');
  });

  it('diary kind 17 names the festival; an unknown id says "We had a festival at the coop!"', () => {
    expect(line({ at: 1, k: DK.festival, a: 5 })).toBe('We had the Snuggle Festival at the coop!');
    expect(line({ at: 1, k: DK.festival, a: 999 })).toBe('We had a festival at the coop!');
    expect(line({ at: 1, k: DK.festival })).toBe('We had a festival at the coop!');
  });

  it('diary kind 18 is the season\'s diary line; an unknown id says "The season changed!"', () => {
    expect(line({ at: 1, k: DK.season, a: 1 })).toBe('The blossoms are out!');
    expect(line({ at: 1, k: DK.season, a: 4 })).toBe('The first snow!');
    expect(line({ at: 1, k: DK.season, a: 99 })).toBe('The season changed!');
    expect(line({ at: 1, k: DK.season })).toBe('The season changed!');
  });
});

describe('diaryLine seasons', () => {
  it('diary kind 18 says each season line; an unknown id says "The season changed!"', () => {
    expect(line({ at: 1, k: DK.season, a: 1 })).toBe('The blossoms are out!');
    expect(line({ at: 1, k: DK.season, a: 2 })).toBe('Summer is here!');
    expect(line({ at: 1, k: DK.season, a: 3 })).toBe('The leaves are turning!');
    expect(line({ at: 1, k: DK.season, a: 4 })).toBe('The first snow!');
    expect(line({ at: 1, k: DK.season, a: 9 })).toBe('The season changed!');
    expect(line({ at: 1, k: DK.season })).toBe('The season changed!');
  });
});
