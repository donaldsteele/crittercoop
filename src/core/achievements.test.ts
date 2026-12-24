import { describe, expect, test } from 'vitest';
import { ACHIEVEMENTS, getAchievement } from '../data';
import type { AchievementMetric } from '../data';
import { achievementRows, achievementsSince, chooseTitle, metricValue, settleAchievements, titleOf } from './achievements';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { festivalFor, noteFestival } from './festival';
import type { CoopState, Genes, Pet, PetEntry, PetLife, Rival } from './types';

const T0 = Date.UTC(2026, 11, 24, 10, 0, 0);
const SNACK = 1; // tiers [12, 22]
const MATCH = 3; // tiers [60, 64]

function entry(n: number, over: { stage?: Pet['stage']; speciesId?: number; life?: Partial<PetLife> } = {}): PetEntry {
  const genes: Genes = {
    speciesId: over.speciesId ?? 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 9, hatedFood: 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: `abcdef01234567${n.toString(16).padStart(2, '0')}`, name: `Pip${n}`, seed: n, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: over.stage ?? 'baby', bornAt: T0, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return { pet, life: { needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false, ...over.life } };
}

function empty(): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return { ...r.coop, pets: {}, registry: {}, rivals: [], trinkets: {}, recipes: {} };
}
const withPets = (c: CoopState, ...es: PetEntry[]): CoopState => es.reduce((acc, e) => withEntry(acc, e), c);
const rival = (n: number, speciesId = 1): Rival => ({ code: `x${n}`, petId: `${n}`, name: `R${n}`, speciesId, coopName: 'F', lastAt: T0, w: 1, l: 0 });

/** A coop that meets nothing but a few metrics partway. */
function handBuilt(): CoopState {
  const a = entry(1, {
    stage: 'adult', speciesId: 2,
    life: {
      best: { [MATCH]: 64, [SNACK]: 12 }, bond: { value: 80, day: 1, gained: 0 }, spar: { w: 3, l: 1, ribbons: 0 },
      league: { tier: 3, beaten: [], champion: true }, gameNight: { played: 2, trophies: 1, best: 1, nights: [1, 2] },
    },
  });
  const b = entry(2, {
    stage: 'adult', speciesId: 3,
    life: {
      best: { [MATCH]: 60, [SNACK]: 30, 99: 1000 }, bond: { value: 79, day: 1, gained: 0 }, spar: { w: 4, l: 0, ribbons: 0 },
      league: { tier: 5, beaten: [] }, gameNight: { played: 1, trophies: 2, best: 1, nights: [3] },
    },
  });
  const c = entry(3, { speciesId: 1 });
  return withPets({
    ...empty(),
    kitchenBest: { stir: 30, pond: 24, forage: 39, nope: 99 },
    trinkets: { 1: 2, 5: 1, 9: 0, 99: 4 },
    takenCodes: ['g:c0ffee00:1', 't:c0ffee00:2', 't:deadbeef:3'],
    rivals: [rival(1, 4), rival(2, 5), rival(3, 999)],
    giftsMade: [{ code: 'a', at: T0 }, { code: 'b', at: T0 }],
    registry: { aa: { shortId: 'aa', name: 'x', speciesId: 6, parents: [] } },
    recipes: { 1: T0, 2: T0, 99: T0 },
    tally: { pat: 7, game: 30, 'spar-win': 2 },
  }, a, b, c);
}

describe('metricValue', () => {
  test('each metric measures a hand-built coop: medals, golds, kitchenGolds, bondBest, adults, trinkets, teamTrips, sparWins, leagueTier, champions, trophies, rivals, giftsMade, species, secrets, tally.*', () => {
    const c = handBuilt();
    const expected: Record<string, number> = {
      medals: 4, // pet 1: match gold, snack silver; pet 2: match silver, snack gold; unknown game 99 ignored
      golds: 2,
      kitchenGolds: 2, // stir 30 and forage 39; pond 24 is silver, 'nope' is unknown
      bondBest: 1,
      adults: 2,
      trinkets: 2, // 1 and 5; 9 has none and 99 is unknown
      teamTrips: 2,
      sparWins: 7,
      leagueTier: 5,
      champions: 1,
      trophies: 3,
      rivals: 3,
      giftsMade: 2,
      species: 6, // pets 1, 2, 3; rivals 4, 5 (999 unknown); registry 6
      secrets: 2, // recipe 99 is unknown
      'tally.pat': 7,
      'tally.game': 30,
      'tally.spar-win': 2,
      'tally.cook': 0,
    };
    for (const [m, n] of Object.entries(expected)) expect(metricValue(c, m as AchievementMetric), m).toBe(n);
    for (const a of ACHIEVEMENTS) expect(Number.isInteger(metricValue(empty(), a.metric)), a.key).toBe(true);
  });

  test('leagueTier is 1 with no league record; an unknown metric is 0', () => {
    expect(metricValue(empty(), 'leagueTier')).toBe(1);
    expect(metricValue(withPets(empty(), entry(1)), 'leagueTier')).toBe(1);
    expect(metricValue(handBuilt(), 'later' as AchievementMetric)).toBe(0);
    expect(metricValue(handBuilt(), 'tally.nope' as AchievementMetric)).toBe(0);
    expect(metricValue(handBuilt(), 'tally.constructor' as AchievementMetric)).toBe(0);
  });
});

describe('settleAchievements', () => {
  test('settle on a coop without achievements writes {} when nothing is met', () => {
    const c = empty();
    expect(c.achievements).toBeUndefined();
    const s = settleAchievements(c, T0);
    expect(s).not.toBe(c);
    expect(s.achievements).toEqual({});
    expect(s.hats).toBeUndefined();
    expect(settleAchievements(s, T0 + 1)).toBe(s);
  });

  test('settle earns every met title at now and appends its hat once; a second settle returns the same coop', () => {
    const c = { ...handBuilt(), hats: [12, 3] };
    const s = settleAchievements(c, T0);
    // medals (1), Game Fan (2), Best Friend (6, hat 10), Team Player (11), Kitchen Star (14), Climber (16), League Champion (17, hat 6), Game Night Hero (18).
    expect(Object.keys(s.achievements!).map(Number).sort((x, y) => x - y)).toEqual([1, 2, 6, 11, 14, 16, 17, 18, 27]);
    expect(Object.values(s.achievements!).every((t) => t === T0)).toBe(true);
    expect(s.hats).toEqual([3, 6, 10, 12]);
    expect(settleAchievements(s, T0 + 5)).toBe(s);
    // A newly met title later is stamped at its own time; earlier ones keep theirs, and a held hat is not added twice.
    const more = settleAchievements({ ...s, tally: { ...s.tally, pat: 50 }, hats: [9, ...s.hats!] }, T0 + 9);
    expect(more.achievements![4]).toBe(T0 + 9);
    expect(more.achievements![1]).toBe(T0);
    expect(more.hats).toEqual([3, 6, 9, 10, 12]);
  });

  test('an earned title stays earned after its metric drops (rival rolled off, pet ran away)', () => {
    const c = withPets({ ...empty(), rivals: [1, 2, 3, 4, 5].map((n) => rival(n)) }, entry(1, { life: { bond: { value: 90, day: 1, gained: 0 } } }));
    const s = settleAchievements(c, T0);
    expect(s.achievements![19]).toBe(T0);
    expect(s.achievements![6]).toBe(T0);
    const dropped: CoopState = { ...s, rivals: s.rivals!.slice(1), pets: {} };
    const again = settleAchievements(dropped, T0 + 1);
    expect(again).toBe(dropped);
    expect(again.achievements).toEqual(s.achievements);
  });

  test('unknown ids already in achievements are kept and never block settling', () => {
    const c = { ...handBuilt(), achievements: { 99: 5 } };
    const s = settleAchievements(c, T0);
    expect(s.achievements![99]).toBe(5);
    expect(s.achievements![1]).toBe(T0);
  });
});

describe('achievementsSince', () => {
  test('achievementsSince: summary when before had no field; earned lists only new known ids in order', () => {
    const before = handBuilt();
    const after = settleAchievements(before, T0);
    const first = achievementsSince(before, after);
    expect(first.summary).toBe(true);
    expect(first.earned.map((a) => a.id)).toEqual([1, 2, 6, 11, 14, 16, 17, 18, 27]);
    const later = { ...after, achievements: { 99: T0, 21: T0, 3: T0, ...after.achievements } };
    const next = achievementsSince(after, later);
    expect(next.summary).toBe(false);
    expect(next.earned).toEqual([getAchievement(3), getAchievement(21)]);
    expect(achievementsSince(after, after)).toEqual({ summary: false, earned: [] });
  });
});

describe('titles', () => {
  test('chooseTitle sets an earned title, refuses an unearned or unknown one (not-earned), and null clears it', () => {
    const c = { ...empty(), achievements: { 8: T0, 99: T0 } };
    const r = chooseTitle(c, 8);
    if (!r.ok) throw new Error(r.error);
    expect(r.coop.title).toBe(8);
    expect(chooseTitle(c, 9)).toEqual({ ok: false, error: 'not-earned' });
    expect(chooseTitle(c, 99)).toEqual({ ok: false, error: 'not-earned' });
    expect(chooseTitle(empty(), 8)).toEqual({ ok: false, error: 'not-earned' });
    const cleared = chooseTitle(r.coop, null);
    if (!cleared.ok) throw new Error(cleared.error);
    expect(cleared.coop).not.toHaveProperty('title');
  });

  test('titleOf ignores a title that is not earned or not known', () => {
    const c = { ...empty(), achievements: { 8: T0, 99: T0 } };
    expect(titleOf({ ...c, title: 8 })).toBe(getAchievement(8));
    expect(titleOf({ ...c, title: 9 })).toBeUndefined();
    expect(titleOf({ ...c, title: 99 })).toBeUndefined();
    expect(titleOf(c)).toBeUndefined();
    expect(titleOf({ ...empty(), title: 8 })).toBeUndefined();
  });
});

describe('achievementRows', () => {
  test('achievementRows caps n at need and carries earnedAt', () => {
    const c = { ...handBuilt(), achievements: { 2: T0 - 7 } };
    const rows = achievementRows(c);
    expect(rows.map((r) => r.def)).toEqual([...ACHIEVEMENTS]);
    const row = (id: number) => rows.find((r) => r.def.id === id)!;
    expect(row(2)).toEqual({ def: getAchievement(2), n: 25, earnedAt: T0 - 7 }); // 30 games, capped at 25
    expect(row(4)).toEqual({ def: getAchievement(4), n: 7 });
    expect(row(16).n).toBe(4); // tier 5, capped at 4
    expect(row(1).earnedAt).toBeUndefined();
  });
});

describe('festivals', () => {
  test('metricValue festivals is tally.festival, 0 when absent; four finished festivals earn Festival Fan on settle', () => {
    expect(metricValue(empty(), 'festivals')).toBe(0);
    expect(metricValue({ ...empty(), tally: { pat: 9 } }, 'festivals')).toBe(0);
    expect(metricValue({ ...empty(), tally: { festival: 3 } }, 'festivals')).toBe(3);
    const WED = Date.UTC(2026, 11, 23, 12); // week 2973
    let c = withPets(empty(), entry(1));
    for (let i = 0; i < 4; i++) {
      const now = WED + i * 7 * 86_400_000;
      const def = festivalFor(2973 + i);
      c = noteFestival(c, def.steps.flatMap((s) => Array.from({ length: s.need }, () => s.event)), now);
      expect(c.festival).toMatchObject({ week: 2973 + i, done: true });
      c = settleAchievements(c, now);
      expect(c.achievements?.[23] !== undefined, `after ${i + 1}`).toBe(i === 3);
    }
    expect(metricValue(c, 'festivals')).toBe(4);
    expect(c.achievements![23]).toBe(WED + 3 * 7 * 86_400_000);
    expect(achievementRows(c).find((r) => r.def.id === 23)).toMatchObject({ n: 4 });
  });
});

describe('seasonal titles (v0.17.0)', () => {
  test('metricValue seasonFoods and seasonTrinkets count held seasonal foods and trinkets; holding all four foods earns Four Seasons and the Bobble Hat on settle', () => {
    const c = empty();
    expect(metricValue(c, 'seasonFoods')).toBe(0);
    expect(metricValue(c, 'seasonTrinkets')).toBe(0);
    const some = { ...c, inventory: { ...c.inventory, 11: 2, 12: 0, 13: 1 }, trinkets: { 17: 1, 18: 0, 20: 3 } };
    expect(metricValue(some, 'seasonFoods')).toBe(2);
    expect(metricValue(some, 'seasonTrinkets')).toBe(2);
    expect(settleAchievements(some, T0).achievements?.[24]).toBeUndefined();
    const all = { ...c, inventory: { ...c.inventory, 11: 1, 12: 1, 13: 1, 14: 1 }, trinkets: { 17: 1, 18: 1, 19: 1, 20: 1 } };
    const settled = settleAchievements(all, T0);
    expect(settled.achievements?.[24]).toBe(T0);
    expect(settled.achievements?.[25]).toBe(T0);
    expect(settled.hats).toEqual(expect.arrayContaining([21, 22]));
    expect(achievementRows(all).find((r) => r.def.id === 24)).toMatchObject({ n: 4 });
  });
});

describe('decorating titles (v0.18.0)', () => {
  test('decorPlaced counts the valid placements; filling 6 spots earns Home Sweet Coop and adds 1 Star Lamp to decor on settle', () => {
    const five: CoopState = { ...empty(), decor: { 4: 1, 7: 1 }, yard: { 2: 1, 3: 2, 4: 3, 5: 4, 6: 7, 0: 1, 7: 99, 8: 1 } };
    expect(metricValue(five, 'decorPlaced')).toBe(5);
    const s5 = settleAchievements(five, T0);
    expect(s5.achievements?.[29]).toBeUndefined();
    expect(s5).not.toHaveProperty('decor.16');
    const six: CoopState = { ...s5, decor: { ...s5.decor, 8: 1 }, yard: { ...s5.yard, 9: 8 } };
    expect(metricValue(six, 'decorPlaced')).toBe(6);
    const s6 = settleAchievements(six, T0 + 1);
    expect(s6.achievements?.[29]).toBe(T0 + 1);
    expect(s6.decor).toEqual({ 4: 1, 7: 1, 8: 1, 16: 1 });
    expect(s6.hats).toBe(six.hats);
  });

  test('a title with a decor prize adds it once; a coop with nothing new is returned as itself', () => {
    const c: CoopState = { ...empty(), achievements: {}, tally: { cook: 25 }, decor: { 13: 2 } };
    const s = settleAchievements(c, T0);
    expect(s.achievements?.[26]).toBe(T0);
    expect(s.decor).toEqual({ 13: 3 });
    expect(settleAchievements(s, T0 + 1)).toBe(s);
    expect(settleAchievements({ ...s, tally: { cook: 99 } }, T0 + 2).decor).toEqual({ 13: 3 });
    const none: CoopState = { ...empty(), achievements: {} };
    expect(settleAchievements(none, T0)).toBe(none);
    expect(none).not.toHaveProperty('decor');
  });
});
