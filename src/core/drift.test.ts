import { describe, expect, it } from 'vitest';
import { DRIFT_TRAITS, TRAITS, TUNING } from '../data';
import { driftSlot, freshDrift, noteNeglect, notePamper, settleDrift } from './drift';
import { hash32 } from './hash';
import { createRng } from './rng';
import type { DriftRecord, Genes, Pet, PetEntry, PetLife } from './types';

const H = 3_600_000;
const MIN = 60_000;
const DAY = 24 * H;
const T0 = 1_000_000_000_000;
const [GREEDY, LAZY, BRAVE, CUDDLY] = [1, 2, 3, 8];
const ALOOF = DRIFT_TRAITS.aloof.id;
const CLINGY = DRIFT_TRAITS.clingy.id;
const COOP = 'c0ffee01';
const PET = 'abcdef012345';

/** Fixed, derived ids: no randomness outside the seeded functions under test. */
const hex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');
const coopIdOf = (i: number): string => hex8(hash32('test-coop', i));
const petIdOf = (i: number): string => hex8(hash32('test-pet', i)) + (i & 0xffff).toString(16).padStart(4, '0');

function entry(over: {
  id?: string; stage?: Pet['stage']; traits?: [number, number]; coopAgeMs?: number; drift?: Partial<DriftRecord> | null;
} = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: over.traits ?? [BRAVE, CUDDLY], favFood: 3,
    hatedFood: 1, favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const coopAgeMs = over.coopAgeMs ?? 100 * H;
  const pet: Pet = {
    id: over.id ?? PET, name: 'Pip', seed: 1, genes, stats: { brawn: 30, speed: 30, wits: 30, charm: 30 },
    stage: over.stage ?? 'adult', bornAt: 0, coopAgeMs, careScore: 0,
    origin: { coopId: COOP, coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  const life: PetLife = {
    needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false,
  };
  if (over.drift !== null) life.drift = { ...freshDrift(0), ...over.drift };
  return { pet, life };
}

/** Age the pet by `ms` of Coop time, as `advance` would. */
const age = (e: PetEntry, ms: number): PetEntry => ({ ...e, pet: { ...e.pet, coopAgeMs: e.pet.coopAgeMs + ms } });

/** Count `n` pampers 31 min apart, starting at wall-clock `at`. */
function pamper(e: PetEntry, n: number, at: number): PetEntry {
  let life = e.life;
  for (let k = 0; k < n; k++) life = notePamper(life, 100, at + k * 31 * MIN);
  return { ...e, life };
}

type DayKind = 'pampered' | 'neglected' | 'steady';

/** Live one Coop day of the given kind (closing exactly one window), then settle. */
function liveDay(e: PetEntry, kind: DayKind, coopId: string, dayNo: number) {
  let next = e;
  if (kind === 'pampered') next = pamper(next, TUNING.driftPampersPerDay, T0 + dayNo * DAY);
  if (kind === 'neglected') next = { ...next, life: noteNeglect(next.life, 20 * H) };
  return settleDrift(age(next, DAY), coopId);
}

const traitKey = (id: number): string | undefined => TRAITS.find((t) => t.id === id)?.key;

describe('drift data', () => {
  it('drift numbers and traits are as tuned', () => {
    expect(TUNING.driftWindowMs).toBe(DAY);
    expect(TUNING.driftNeglectMs).toBe(12 * H);
    expect(TUNING.driftCooldownMs).toBe(72 * H);
    expect(traitKey(ALOOF)).toBe('aloof');
    expect(traitKey(CLINGY)).toBe('clingy');
    for (const def of Object.values(DRIFT_TRAITS)) {
      for (const key of def.replaces) expect(TRAITS.some((t) => t.key === key)).toBe(true);
    }
  });
});

describe('records', () => {
  it('a baby gets no record', () => {
    const baby = entry({ stage: 'baby', drift: null });
    const r = settleDrift(baby, COOP);
    expect(r.change).toBeNull();
    expect(r.entry).toBe(baby);
    expect(r.entry.life.drift).toBeUndefined();
  });

  it('an adult without a record gets a fresh one at its coopAgeMs, with no change', () => {
    expect(freshDrift(5 * H)).toEqual({ windowStart: 5 * H, neglectMs: 0, pampers: 0, neglectDays: 0, pamperDays: 0 });
    const e = entry({ coopAgeMs: 80 * H, drift: null });
    const r = settleDrift(e, COOP);
    expect(r.change).toBeNull();
    expect(r.entry.life.drift).toEqual(freshDrift(80 * H));
    expect(r.entry.pet).toBe(e.pet);
  });

  it('noteNeglect adds ms, and does nothing without a record', () => {
    const e = entry({ drift: { neglectMs: 10 } });
    expect(noteNeglect(e.life, 5).drift!.neglectMs).toBe(15);
    expect(noteNeglect(e.life, 0)).toBe(e.life);
    expect(noteNeglect(e.life, -3)).toBe(e.life);
    const bare = entry({ drift: null }).life;
    expect(noteNeglect(bare, 5)).toBe(bare);
  });

  it('notePamper counts at 80 or above, at most every 30 min', () => {
    let life = entry().life;
    life = notePamper(life, 79, T0);
    expect(life.drift!.pampers).toBe(0);
    life = notePamper(life, 80, T0);
    expect(life.drift!.pampers).toBe(1);
    expect(life.drift!.lastPamperAt).toBe(T0);
    life = notePamper(life, 80, T0 + 29 * MIN);
    expect(life.drift!.pampers).toBe(1);
    life = notePamper(life, 80, T0 + 31 * MIN);
    expect(life.drift!.pampers).toBe(2);
    expect(life.drift!.lastPamperAt).toBe(T0 + 31 * MIN);
    const bare = entry({ drift: null }).life;
    expect(notePamper(bare, 100, T0)).toBe(bare);
  });

  it('a lastPamperAt in the future (a clock set back) does not block pampers', () => {
    const ahead = entry({ drift: { lastPamperAt: T0 + 10 * DAY } }).life;
    const life = notePamper(ahead, 80, T0);
    expect(life.drift!.pampers).toBe(1);
    expect(life.drift!.lastPamperAt).toBe(T0);
    // The gap still holds from the new stamp.
    expect(notePamper(life, 80, T0 + 29 * MIN).drift!.pampers).toBe(1);
  });
});

describe('settleDrift', () => {
  it('one neglected day starts a streak but never drifts', () => {
    for (let i = 0; i < 200; i++) {
      const r = liveDay(entry({ coopAgeMs: 0 }), 'neglected', coopIdOf(i), 0);
      expect(r.change).toBeNull();
      expect(r.entry.life.drift).toMatchObject({ neglectDays: 1, pamperDays: 0, windowStart: DAY, neglectMs: 0 });
      expect(r.entry.pet.genes.traits).toEqual([BRAVE, CUDDLY]);
    }
  });

  it('two neglected days drift to aloof in about half of coops', () => {
    let drifts = 0;
    for (let i = 0; i < 1000; i++) {
      const coopId = coopIdOf(i);
      const one = liveDay(entry({ coopAgeMs: 0 }), 'neglected', coopId, 0);
      const two = liveDay(one.entry, 'neglected', coopId, 1);
      const d = two.entry.life.drift!;
      if (two.change) {
        drifts++;
        expect(two.change).toEqual({ petId: PET, from: CUDDLY, to: ALOOF });
        expect(two.entry.pet.genes.traits).toEqual([BRAVE, ALOOF]);
        expect(d).toMatchObject({ lastDriftAt: 2 * DAY, neglectDays: 0, pamperDays: 0 });
      } else {
        expect(two.entry.pet.genes.traits).toEqual([BRAVE, CUDDLY]);
        expect(d.neglectDays).toBe(2);
        expect(d.lastDriftAt).toBeUndefined();
      }
    }
    expect(drifts / 1000).toBeGreaterThanOrEqual(0.45);
    expect(drifts / 1000).toBeLessThanOrEqual(0.55);
  });

  it('two pampered days drift to clingy, replacing brave', () => {
    let drifts = 0;
    for (let i = 0; i < 40; i++) {
      const coopId = coopIdOf(i);
      const one = liveDay(entry({ coopAgeMs: 0 }), 'pampered', coopId, 0);
      expect(one.change).toBeNull();
      expect(one.entry.life.drift).toMatchObject({ pamperDays: 1, neglectDays: 0, pampers: 0 });
      const two = liveDay(one.entry, 'pampered', coopId, 1);
      if (!two.change) {
        expect(two.entry.life.drift!.pamperDays).toBe(2);
        continue;
      }
      drifts++;
      expect(two.change).toEqual({ petId: PET, from: BRAVE, to: CLINGY });
      expect(two.entry.pet.genes.traits).toEqual([CLINGY, CUDDLY]);
    }
    expect(drifts).toBeGreaterThan(0);
  });

  it('a day with 8 pampers and 1 ms of neglect is steady', () => {
    const e = pamper(entry({ coopAgeMs: 0, drift: { pamperDays: 1, neglectMs: 1 } }), 8, T0);
    const r = settleDrift(age(e, DAY), COOP);
    expect(r.change).toBeNull();
    expect(r.entry.life.drift).toMatchObject({ pamperDays: 0, neglectDays: 0, neglectMs: 0, pampers: 0 });
  });

  it('neglect under 1 ms is float dust: a clean day with dust still counts as pampered', () => {
    for (const dust of [1e-9, 0.25, 0.999]) {
      const e = pamper(entry({ coopAgeMs: 0, drift: { neglectMs: dust } }), 8, T0);
      const r = settleDrift(age(e, DAY), COOP);
      expect(r.entry.life.drift).toMatchObject({ pamperDays: 1, neglectDays: 0 });
    }
  });

  it('7 pampers is not a pampered day', () => {
    const e = pamper(entry({ coopAgeMs: 0, drift: { pamperDays: 1 } }), 7, T0);
    expect(settleDrift(age(e, DAY), COOP).entry.life.drift).toMatchObject({ pamperDays: 0, neglectDays: 0 });
  });

  it('a pet already aloof does not roll for aloof', () => {
    for (let i = 0; i < 200; i++) {
      const coopId = coopIdOf(i);
      const start = entry({ coopAgeMs: 0, traits: [ALOOF, CUDDLY] });
      const two = liveDay(liveDay(start, 'neglected', coopId, 0).entry, 'neglected', coopId, 1);
      expect(two.change).toBeNull();
      expect(two.entry.pet.genes.traits).toEqual([ALOOF, CUDDLY]);
      expect(two.entry.life.drift!.neglectDays).toBe(2);
    }
  });

  it('the cooldown blocks a second drift for 72 h of Coop time', () => {
    let later = 0;
    for (let i = 0; i < 200; i++) {
      const coopId = coopIdOf(i);
      // Drifted (to clingy, say) at the end of day 1; neglected every day since.
      let e = entry({ coopAgeMs: DAY, traits: [CLINGY, CUDDLY], drift: { windowStart: DAY, lastDriftAt: DAY } });
      for (let d = 1; d < 3; d++) {
        const r = liveDay(e, 'neglected', coopId, d);
        expect(r.change).toBeNull();
        e = r.entry;
      }
      expect(e.life.drift!.neglectDays).toBe(2);
      const r = liveDay(e, 'neglected', coopId, 3);
      if (r.change) {
        later++;
        expect(r.change).toEqual({ petId: PET, from: CLINGY, to: ALOOF });
        expect(r.entry.life.drift!.lastDriftAt).toBe(4 * DAY);
      }
    }
    expect(later).toBeGreaterThan(0);
  });

  it('a 60 h gap with empty needs closes 2 neglected days and can drift once', () => {
    const outcomes = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const e = entry({ coopAgeMs: 0 });
      const r = settleDrift(age({ ...e, life: noteNeglect(e.life, 60 * H) }, 60 * H), coopIdOf(i));
      const d = r.entry.life.drift!;
      expect(d.windowStart).toBe(48 * H);
      expect(d.neglectMs).toBeLessThanOrEqual(12 * H);
      expect(d.neglectDays).toBe(r.change ? 0 : 2);
      outcomes.add(r.change ? 'drifted' : 'kept');
    }
    expect(outcomes).toEqual(new Set(['drifted', 'kept']));
  });

  it('at most 7 days are judged per settle', () => {
    const e = entry({ coopAgeMs: 0, traits: [ALOOF, CUDDLY] });
    const gap = 30 * DAY + 5 * H;
    const r = settleDrift(age({ ...e, life: noteNeglect(e.life, gap) }, gap), COOP);
    expect(r.change).toBeNull();
    expect(r.entry.life.drift).toMatchObject({ windowStart: 30 * DAY, neglectDays: 7, neglectMs: 5 * H, pampers: 0 });
  });

  it('a long settle changes at most one trait, even across the cooldown', () => {
    let changed = 0;
    for (let i = 0; i < 200; i++) {
      // Two pampered days lead into 20 days of empty bowls: clingy could come first, then aloof after the cooldown.
      const start = pamper(entry({ coopAgeMs: 0, drift: { pamperDays: 1 } }), 8, T0);
      const r = settleDrift(age({ ...start, life: noteNeglect(start.life, 20 * DAY) }, 21 * DAY), coopIdOf(i));
      const before = start.pet.genes.traits;
      const after = r.entry.pet.genes.traits;
      const diff = [0, 1].filter((s) => before[s] !== after[s]).length;
      expect(diff).toBe(r.change ? 1 : 0);
      if (r.change) changed++;
      expect(after.includes(ALOOF) && after.includes(CLINGY)).toBe(false);
    }
    expect(changed).toBeGreaterThan(0);
  });
});

describe('driftSlot', () => {
  it('driftSlot prefers the listed traits, else uses rng', () => {
    const rng = createRng(1);
    expect(driftSlot([CLINGY, BRAVE], 'aloof', rng)).toBe(0);
    expect(driftSlot([BRAVE, CUDDLY], 'aloof', rng)).toBe(1);
    expect(driftSlot([BRAVE, CUDDLY], 'clingy', rng)).toBe(0);
    // List order wins over slot order: clingy is listed before cuddly.
    expect(driftSlot([CUDDLY, CLINGY], 'aloof', rng)).toBe(1);
    for (let seed = 0; seed < 50; seed++) {
      const expected = createRng(seed).int(2);
      expect(driftSlot([GREEDY, LAZY], 'aloof', createRng(seed))).toBe(expected);
    }
  });
});

describe('sequences', () => {
  it('pampering an aloof pet makes it clingy, and neglecting a clingy pet makes it aloof; never both', () => {
    const kinds: DayKind[] = ['pampered', 'neglected', 'steady'];
    const starts: [number, number][] = [[BRAVE, CUDDLY], [ALOOF, BRAVE], [CLINGY, CUDDLY], [GREEDY, LAZY], [CUDDLY, ALOOF]];
    const seen = { toAloof: 0, toClingy: 0, aloofToClingy: 0, clingyToAloof: 0 };
    for (let i = 0; i < 500; i++) {
      const rng = createRng(hash32('drift-seq', i));
      const coopId = coopIdOf(i);
      let e = entry({ id: petIdOf(i), coopAgeMs: 0, traits: starts[i % starts.length]! });
      for (let d = 0; d < 30; d++) {
        // Runs of the same kind, so streaks actually build.
        const kind = kinds[Math.floor(d / 3 + rng.int(2)) % 3]!;
        const r = liveDay(e, kind, coopId, d);
        e = r.entry;
        const t = e.pet.genes.traits;
        expect(t.includes(ALOOF) && t.includes(CLINGY)).toBe(false);
        if (!r.change) continue;
        if (r.change.to === ALOOF) seen.toAloof++;
        if (r.change.to === CLINGY) seen.toClingy++;
        if (r.change.from === ALOOF) seen.aloofToClingy++;
        if (r.change.from === CLINGY) seen.clingyToAloof++;
      }
    }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
  });

  it('two copies with the same care grow apart', () => {
    const cycle: DayKind[] = ['pampered', 'pampered', 'pampered', 'pampered', 'neglected', 'neglected', 'neglected', 'neglected'];
    const run = (id: string, coopId: string): [number, number] => {
      let e = entry({ id, coopAgeMs: 0 });
      let d = 0;
      for (let c = 0; c < 10; c++) for (const kind of cycle) e = liveDay(e, kind, coopId, d++).entry;
      return e.pet.genes.traits;
    };
    const apart: number[] = [];
    for (let i = 0; i < 20; i++) {
      const a = run(petIdOf(i), 'c0ffee01');
      const b = run(petIdOf(i), '0badf00d');
      if (a[0] !== b[0] || a[1] !== b[1]) apart.push(i);
    }
    expect(apart.length).toBeGreaterThan(0);
    // Pinned: a change to the hash, the seed parts or the draw order would move this.
    expect(apart).toEqual(PINNED_APART);
  });
});

/** Pet indexes (of the first 20) whose two copies end with different traits. */
const PINNED_APART: number[] = [1, 3, 4, 5, 12, 14, 15, 18, 19];
