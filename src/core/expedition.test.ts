import { describe, expect, it } from 'vitest';
import { PLACES, PLACE_TUNING, TUNING } from '../data';
import { hideoutOf, resolveExpedition, resolveSearch, revealedSteps, runawayNote, timeLeft } from './expedition';
import type { ExpeditionInput } from './expedition';
import { rollPet } from './generate';
import type { Pet, Stats } from './types';

const WOODS = 1;
const PEAKS = 3;
const FEAR_BUGS = 7;
const FEAR_WATER = 5; // a hazard of the Sunken Shore only, so it never triggers in Woods or Peaks
const BRAVE = 3;
const LAZY = 2;
const CURIOUS = 11;
const GREEDY = 1;

function pet(o: { stats?: Stats; traits?: [number, number]; fear?: number; speech?: number; name?: string } = {}): Pet {
  const base = rollPet({
    id: 'abcdef0123456789', speciesId: 1, seed: 7, now: 0, name: o.name ?? 'Pip',
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' },
  });
  return {
    ...base,
    stats: o.stats ?? { brawn: 25, speed: 25, wits: 25, charm: 25 },
    genes: { ...base.genes, traits: o.traits ?? [0, 0], fear: o.fear ?? FEAR_WATER, speech: o.speech ?? base.genes.speech },
  };
}
const flat = (n: number): Stats => ({ brawn: n, speed: n, wits: n, charm: n });
const input = (p: Pet, placeId: number, seed: number, canFindEgg = true): ExpeditionInput =>
  ({ id: 'abcdef012345', placeId, pet: p, startedAt: 1_000_000, seed, canFindEgg });
const seeds = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const foodTotal = (e: { loot: { foods: Record<number, number> } }): number => Object.values(e.loot.foods).reduce((a, b) => a + b, 0);

describe('resolveExpedition', () => {
  it('same input gives the same expedition', () => {
    expect(resolveExpedition(input(pet(), WOODS, 5))).toEqual(resolveExpedition(input(pet(), WOODS, 5)));
  });
  it('a different seed differs', () => {
    const a = resolveExpedition(input(pet(), WOODS, 0));
    const differing = seeds(20).slice(1).filter((s) => JSON.stringify(resolveExpedition(input(pet(), WOODS, s))) !== JSON.stringify(a));
    expect(differing.length).toBeGreaterThanOrEqual(1);
  });
  it('throws on an unknown place', () => {
    expect(() => resolveExpedition(input(pet(), 99, 1))).toThrow();
  });
  it('ends after the place duration', () => {
    const e = resolveExpedition(input(pet(), WOODS, 1));
    expect(e.fearHit).toBe(false);
    expect(e.kind).toBe('explore');
    expect(e.endsAt - e.startedAt).toBe(900_000);
  });
  it('steps are ordered, inside the trip, and end with home at endsAt', () => {
    for (const place of PLACES) {
      for (const s of seeds(50)) {
        const e = resolveExpedition(input(pet({ fear: FEAR_BUGS }), place.id, s));
        const dur = e.endsAt - e.startedAt;
        expect(e.steps.at(-1)!.kind).toBe('home');
        expect(e.steps.at(-1)!.at).toBe(dur);
        for (let i = 0; i < e.steps.length; i++) {
          expect(e.steps[i]!.at).toBeGreaterThan(0);
          expect(e.steps[i]!.at).toBeLessThanOrEqual(dur);
          if (i > 0) expect(e.steps[i]!.at).toBeGreaterThan(e.steps[i - 1]!.at);
        }
      }
    }
  });
  it('a pet meeting its fear comes home at half time with no egg or trinket', () => {
    const p = pet({ fear: FEAR_BUGS });
    const seed = seeds(2001).find((s) => resolveExpedition(input(p, WOODS, s)).fearHit);
    expect(seed).toBeDefined();
    const e = resolveExpedition(input(p, WOODS, seed!));
    expect(e.endsAt - e.startedAt).toBe(450_000);
    expect(e.loot.eggSpeciesId).toBeUndefined();
    expect(e.loot.trinketId).toBeUndefined();
    expect(e.steps.some((s) => s.kind === 'fear')).toBe(true);
    expect(e.steps.at(-1)!.kind).toBe('home');
  });
  it('brave pets never flee', () => {
    const p = pet({ fear: FEAR_BUGS, traits: [BRAVE, 0] });
    const hits = seeds(2000).filter((s) => resolveExpedition(input(p, WOODS, s)).fearHit);
    expect(hits).toEqual([]);
  });
  it('stats matter', () => {
    const avg = (n: number): number => {
      const p = pet({ stats: flat(n) });
      return seeds(2000).reduce((sum, s) => sum + foodTotal(resolveExpedition(input(p, PEAKS, s))), 0) / 2000;
    };
    expect(avg(40)).toBeGreaterThan(avg(10));
  });
  it('success bands', () => {
    const rate = (placeId: number): number => {
      const p = pet({ stats: flat(25) });
      let win = 0;
      let lose = 0;
      for (const s of seeds(2000)) {
        for (const st of resolveExpedition(input(p, placeId, s)).steps) {
          if (st.kind === 'win') win++;
          if (st.kind === 'lose') lose++;
        }
      }
      expect(win + lose).toBeGreaterThan(0);
      return win / (win + lose);
    };
    const woods = rate(WOODS);
    const peaks = rate(PEAKS);
    expect(woods).toBeGreaterThanOrEqual(0.7);
    expect(woods).toBeLessThanOrEqual(0.9);
    expect(peaks).toBeGreaterThanOrEqual(0.3);
    expect(peaks).toBeLessThanOrEqual(0.55);
  });
  it('egg rates', () => {
    const p = pet();
    const trips = seeds(4000).map((s) => resolveExpedition(input(p, PEAKS, s)));
    const rate = trips.filter((e) => e.loot.eggSpeciesId !== undefined).length / trips.length;
    expect(rate).toBeGreaterThanOrEqual(0.25);
    expect(rate).toBeLessThanOrEqual(0.35);
    for (const s of seeds(500)) expect(resolveExpedition(input(p, PEAKS, s, false)).loot.eggSpeciesId).toBeUndefined();
  });
  it("eggs come from the place's pool, and trinkets from the place's list", () => {
    let eggs = 0;
    let trinkets = 0;
    for (const place of PLACES) {
      const pool = PLACE_TUNING[place.key].eggs.map(([id]) => id);
      for (const s of seeds(300)) {
        const e = resolveExpedition(input(pet(), place.id, s));
        if (e.loot.eggSpeciesId !== undefined) { eggs++; expect(pool).toContain(e.loot.eggSpeciesId); }
        if (e.loot.trinketId !== undefined) { trinkets++; expect(place.trinkets).toContain(e.loot.trinketId); }
      }
    }
    expect(eggs).toBeGreaterThan(0);
    expect(trinkets).toBeGreaterThan(0);
  });
  it('every trip without a fear hit brings food', () => {
    const p = pet({ stats: flat(0), fear: FEAR_BUGS });
    let clean = 0;
    for (const s of seeds(500)) {
      const e = resolveExpedition(input(p, WOODS, s));
      if (e.fearHit) continue;
      clean++;
      expect(foodTotal(e)).toBeGreaterThanOrEqual(1);
    }
    expect(clean).toBeGreaterThan(0);
  });
  it('greedy wins bring double food', () => {
    const p = pet({ stats: flat(100), traits: [GREEDY, 0] });
    const e = resolveExpedition(input(p, WOODS, 3));
    const wins = e.steps.filter((s) => s.kind === 'win').length;
    expect(wins).toBe(2);
    expect(foodTotal(e)).toBe(4);
  });
  it('logs use the pet', () => {
    for (const place of PLACES) {
      for (const s of seeds(100)) {
        const p = pet({ name: 'Zorbo', traits: [CURIOUS, GREEDY] });
        const e = resolveExpedition(input(p, place.id, s));
        for (const st of e.steps) expect(st.text).not.toMatch(/[{}]/);
        expect(e.steps.some((st) => st.text.includes('Zorbo'))).toBe(true);
      }
    }
  });
  it('curious adds an encounter, and lazy removes one but never below 1', () => {
    const count = (p: Pet, s: number): number =>
      resolveExpedition(input(p, WOODS, s)).steps.filter((st) => st.kind === 'win' || st.kind === 'lose').length;
    for (const s of seeds(50)) {
      expect(count(pet(), s)).toBe(PLACE_TUNING['mossy-woods'].encounters);
      expect(count(pet({ traits: [CURIOUS, 0] }), s)).toBe(PLACE_TUNING['mossy-woods'].encounters + 1);
      expect(count(pet({ traits: [LAZY, 0] }), s)).toBe(Math.max(1, PLACE_TUNING['mossy-woods'].encounters - 1));
      expect(count(pet({ traits: [LAZY, 0] }), s)).toBeGreaterThanOrEqual(1);
      expect(count(pet({ traits: [LAZY, CURIOUS] }), s)).toBe(PLACE_TUNING['mossy-woods'].encounters);
    }
  });
});

describe('resolveSearch', () => {
  it('lasts searchMs, has 4 steps ending in home, and has no loot', () => {
    const e = resolveSearch({ id: 'abcdef012345', placeId: 2, pet: pet({ name: 'Zorbo' }), startedAt: 5000, seed: 9 });
    expect(e.kind).toBe('search');
    expect(e.endsAt - e.startedAt).toBe(TUNING.searchMs);
    expect(e.steps).toHaveLength(4);
    expect(e.steps.map((s) => s.kind)).toEqual(['search', 'search', 'search', 'home']);
    expect(e.steps.at(-1)!.at).toBe(TUNING.searchMs);
    expect(new Set(e.steps.slice(0, 3).map((s) => s.text)).size).toBe(3);
    expect(e.loot).toEqual({ foods: {} });
    expect(e.fearHit).toBe(false);
    for (const st of e.steps) expect(st.text).not.toMatch(/[{}]/);
  });
});

describe('runaway note', () => {
  it('is deterministic, names a real place, contains the name, and uses the speech style', () => {
    const p = pet({ name: 'Zorbo', speech: 3 }); // shouty
    const a = runawayNote(p, 123_456);
    expect(a).toEqual(runawayNote(p, 123_456));
    expect(PLACES.map((pl) => pl.id)).toContain(a.placeId);
    expect(a.placeId).toBe(hideoutOf(p, 123_456));
    expect(a.text.toLowerCase()).toContain('zorbo');
    expect(a.text).toBe(a.text.toUpperCase());
    expect(a.text).not.toMatch(/[{}]/);
  });
  it('fills every placeholder across many timestamps', () => {
    const p = pet({ name: 'Zorbo' });
    for (const t of seeds(200)) expect(runawayNote(p, t * 1000).text).not.toMatch(/[{}]/);
  });
});

describe('revealedSteps and timeLeft', () => {
  const e = resolveExpedition(input(pet(), WOODS, 1));
  it('clamp before the start', () => {
    expect(revealedSteps(e, e.startedAt - 1)).toEqual([]);
    expect(timeLeft(e, e.startedAt - 5000)).toBe(e.endsAt - e.startedAt);
  });
  it('clamp after the end', () => {
    expect(revealedSteps(e, e.endsAt + 99_999)).toEqual(e.steps);
    expect(timeLeft(e, e.endsAt + 99_999)).toBe(0);
  });
  it('reveals steps as they come due', () => {
    const first = e.steps[0]!;
    expect(revealedSteps(e, e.startedAt + first.at - 1)).toEqual([]);
    expect(revealedSteps(e, e.startedAt + first.at)[0]).toEqual(first);
  });
});
