import { describe, expect, it } from 'vitest';
import { ASIDES, DRIFT_TRAITS, FEARS, FOODS, FOUND_LINES, HOME_LINES, NOTE_LINES, PLACES, PLACE_TUNING, SEARCH_LINES, TRINKETS, TUNING, fillStory } from '../data';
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
const SHY = 4; // no expedition effect
const DRAMATIC = 5; // no expedition effect
const CLUMSY = 14;
const SNEAKY = 18;
const ENERGETIC = 12;
const ALOOF = DRIFT_TRAITS.aloof.id;
const CLINGY = DRIFT_TRAITS.clingy.id;
const NEUTRAL: [number, number] = [SHY, DRAMATIC];

function pet(o: { stats?: Stats; traits?: [number, number]; fear?: number; speech?: number; name?: string } = {}): Pet {
  const base = rollPet({
    id: 'abcdef0123456789', speciesId: 1, seed: 7, now: 0, name: o.name ?? 'Pip',
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' },
  });
  return {
    ...base,
    stats: o.stats ?? { brawn: 25, speed: 25, wits: 25, charm: 25 },
    genes: { ...base.genes, traits: o.traits ?? NEUTRAL, fear: o.fear ?? FEAR_WATER, speech: o.speech ?? base.genes.speech },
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
  it('throws on an unknown place, fear or trait instead of papering over it', () => {
    expect(() => resolveExpedition(input(pet(), 99, 1))).toThrow(/place/);
    expect(() => resolveSearch({ id: 'abcdef012345', placeId: 99, pet: pet(), startedAt: 0, seed: 1 })).toThrow(/place/);
    expect(() => resolveExpedition(input(pet({ fear: 0 }), WOODS, 1))).toThrow(/fear/);
    expect(() => resolveExpedition(input(pet({ traits: [0, SHY] }), WOODS, 1))).toThrow(/trait/);
    expect(() => runawayNote(pet({ fear: 0 }), 1)).toThrow(/fear/);
  });
  it('rounds durations to whole seconds, halving on a fear hit', () => {
    for (const place of PLACES) {
      const tuning = PLACE_TUNING[place.key];
      const normal = resolveExpedition(input(pet(), place.id, 1));
      if (!normal.fearHit) expect(normal.endsAt - normal.startedAt).toBe(tuning.durationMs);
      const fear = FEARS.find((f) => f.key === place.hazards[0])!;
      const p = pet({ fear: fear.id });
      const seed = seeds(2001).find((s) => resolveExpedition(input(p, place.id, s)).fearHit);
      expect(seed).toBeDefined();
      const e = resolveExpedition(input(p, place.id, seed!));
      expect(e.endsAt - e.startedAt).toBe(Math.round((tuning.durationMs * TUNING.expFearReturnFrac) / 1000) * 1000);
      expect((e.endsAt - e.startedAt) % 1000).toBe(0);
    }
  });
  it('trait stat bonuses change outcomes: clumsy -10 all, sneaky +10 wits, energetic +10 speed', () => {
    const wins = (traits: [number, number], placeId: number): number => {
      const p = pet({ traits, stats: flat(25) });
      let n = 0;
      for (const s of seeds(1500)) n += resolveExpedition(input(p, placeId, s)).steps.filter((st) => st.kind === 'win').length;
      return n;
    };
    const CAVES = 2; // wits, brawn and charm encounters; no speed
    expect(wins([CLUMSY, SHY], WOODS)).toBeLessThan(wins(NEUTRAL, WOODS) - 100);
    expect(wins([ENERGETIC, SHY], WOODS)).toBeGreaterThan(wins(NEUTRAL, WOODS) + 100);
    expect(wins([SNEAKY, SHY], CAVES)).toBeGreaterThan(wins(NEUTRAL, CAVES) + 100);
    // Bonuses are stat-specific: speed does nothing in the Caves, and wits does nothing on a speed-only roll
    expect(wins([ENERGETIC, SHY], CAVES)).toBe(wins(NEUTRAL, CAVES));
  });
  it('bonuses apply exactly at the boundary', () => {
    // brawn 0, speed 25 so any difference comes from the bonus; difficulty 35 in Woods, roll is 0..50
    const base = { brawn: 0, speed: 25, wits: 0, charm: 0 };
    const trips = (traits: [number, number]) => seeds(300).map((s) => resolveExpedition(input(pet({ stats: base, traits }), WOODS, s)));
    const speedWins = (traits: [number, number]): number => trips(traits).reduce((n, e) => n + e.steps.filter((st) => st.kind === 'win').length, 0);
    expect(speedWins([ENERGETIC, SHY])).toBeGreaterThan(speedWins(NEUTRAL));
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
    const p = pet({ fear: FEAR_BUGS, traits: [BRAVE, SHY] });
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
    const p = pet({ stats: flat(100), traits: [GREEDY, SHY] });
    const e = resolveExpedition(input(p, WOODS, 3));
    const wins = e.steps.filter((s) => s.kind === 'win').length;
    expect(wins).toBe(2);
    expect(foodTotal(e)).toBe(4);
  });
  it('names the right trinket, food and place in the story', () => {
    const p = pet({ name: 'Zorbo', stats: flat(0) });
    let trinkets = 0;
    let consolations = 0;
    for (const place of PLACES) {
      for (const s of seeds(300)) {
        const e = resolveExpedition(input(p, place.id, s));
        const finds = e.steps.filter((st) => st.kind === 'find');
        if (e.loot.trinketId !== undefined) {
          trinkets++;
          const name = TRINKETS.find((t) => t.id === e.loot.trinketId)!.name;
          expect(finds.filter((f) => f.text.includes(name))).toHaveLength(1);
        }
        const wins = e.steps.filter((st) => st.kind === 'win').length;
        if (wins === 0 && !e.fearHit) {
          consolations++;
          const ids = Object.keys(e.loot.foods).map(Number);
          expect(ids).toHaveLength(1);
          expect(finds[0]!.text).toContain(FOODS.find((f) => f.id === ids[0])!.name);
        }
        const homes = (e.fearHit ? HOME_LINES.early : HOME_LINES.normal).map((l) => fillStory(l, { name: 'Zorbo', place: place.name }));
        expect(homes).toContain(e.steps.at(-1)!.text);
      }
      const homeTexts = seeds(100).map((s) => resolveExpedition(input(p, place.id, s)).steps.at(-1)!.text);
      expect(homeTexts.some((t) => t.includes(place.name))).toBe(true);
    }
    expect(trinkets).toBeGreaterThan(0);
    expect(consolations).toBeGreaterThan(0);
  });
  it('names the place in search steps', () => {
    for (const place of PLACES) {
      const vars = { name: 'Zorbo', place: place.name, fear: 'Water' };
      const allowed = new Set([...SEARCH_LINES, ...FOUND_LINES].map((l) => fillStory(l, vars)));
      const texts = seeds(60).flatMap((s) => resolveSearch({ id: 'abcdef012345', placeId: place.id, pet: pet({ name: 'Zorbo' }), startedAt: 0, seed: s }).steps.map((st) => st.text));
      for (const t of texts) expect(allowed.has(t)).toBe(true);
      expect(texts.some((t) => t.includes(place.name))).toBe(true);
    }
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
      expect(count(pet({ traits: [CURIOUS, SHY] }), s)).toBe(PLACE_TUNING['mossy-woods'].encounters + 1);
      expect(count(pet({ traits: [LAZY, SHY] }), s)).toBe(Math.max(1, PLACE_TUNING['mossy-woods'].encounters - 1));
      expect(count(pet({ traits: [LAZY, SHY] }), s)).toBeGreaterThanOrEqual(1);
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
  it('names the real place and favourite food, with no gaps, across many timestamps', () => {
    const p = pet({ name: 'Zorbo', speech: 5 }); // formal only adds a prefix
    const food = FOODS.find((f) => f.id === p.genes.favFood)!.name;
    let withPlace = 0;
    let withFood = 0;
    for (const t of seeds(300)) {
      const { text, placeId } = runawayNote(p, t * 1000);
      const place = PLACES.find((pl) => pl.id === placeId)!;
      const allowed = NOTE_LINES.flatMap((l) => place.trinkets.map((id) =>
        fillStory(l, { name: 'Zorbo', place: place.name, fear: FEARS.find((f) => f.id === p.genes.fear)!.name, food, trinket: TRINKETS.find((tr) => tr.id === id)!.name })));
      expect(allowed.some((a) => text.endsWith(a))).toBe(true);
      expect(text).not.toContain('  ');
      expect(text).not.toMatch(/[{}]/);
      if (text.includes(place.name)) withPlace++;
      if (text.includes(food)) withFood++;
    }
    expect(withPlace).toBeGreaterThan(0);
    expect(withFood).toBeGreaterThan(0);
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

describe('hideoutOf is stable', () => {
  it('pins hideouts so a new place never moves an existing runaway', () => {
    const p = { id: 'abcdef012345' } as Pet;
    const got = Array.from({ length: 16 }, (_, i) => hideoutOf(p, 1_000 * (i + 1) * 7919));
    expect(got).toEqual([3, 2, 1, 4, 3, 2, 1, 3, 1, 1, 1, 2, 2, 3, 2, 3]);
  });
});

describe('aloof and clingy on expeditions', () => {
  const encounterCount = (e: { steps: { kind: string }[] }): number => e.steps.filter((s) => s.kind === 'win' || s.kind === 'lose').length;
  const outcomes = (e: { steps: { kind: string }[]; loot: unknown }): string =>
    JSON.stringify([e.steps.filter((s) => s.kind === 'win' || s.kind === 'lose').map((s) => s.kind), e.loot]);

  it('a clingy pet has one encounter fewer', () => {
    for (const s of seeds(30)) {
      expect(encounterCount(resolveExpedition(input(pet(), WOODS, s)))).toBe(PLACE_TUNING['mossy-woods'].encounters);
      expect(encounterCount(resolveExpedition(input(pet({ traits: [CLINGY, SHY] }), WOODS, s)))).toBe(PLACE_TUNING['mossy-woods'].encounters - 1);
      expect(encounterCount(resolveExpedition(input(pet({ traits: [CLINGY, SHY] }), PEAKS, s)))).toBe(PLACE_TUNING['cloud-peaks'].encounters - 1);
    }
  });
  it("an aloof pet's Charm checks are 10 lower", () => {
    const aloof = (charm: number) => pet({ traits: [ALOOF, SHY], stats: { ...flat(25), charm } });
    const plain = (charm: number) => pet({ stats: { ...flat(25), charm } });
    let differs = false;
    for (const s of seeds(200)) {
      // Aloof at Charm 40 resolves exactly like a neutral pet at Charm 30 (only the aside wording may differ).
      expect(outcomes(resolveExpedition(input(aloof(40), PEAKS, s)))).toBe(outcomes(resolveExpedition(input(plain(30), PEAKS, s))));
      if (outcomes(resolveExpedition(input(aloof(40), PEAKS, s))) !== outcomes(resolveExpedition(input(plain(40), PEAKS, s)))) differs = true;
    }
    expect(differs).toBe(true);
  });
  it("an aloof pet's aside uses the aloof line", () => {
    const p = pet({ traits: [ALOOF, SHY] });
    const want = fillStory(ASIDES.aloof!, { name: 'Pip', place: 'Mossy Woods', fear: '', trait: 'Aloof' });
    const found = seeds(200).some((s) => resolveExpedition(input(p, WOODS, s)).steps.some((st) => st.kind === 'aside' && st.text === want));
    expect(found).toBe(true);
    expect(want).toBe('Pip wandered off alone and pretended not to care.');
  });
});
