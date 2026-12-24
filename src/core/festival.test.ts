import { expect, test } from 'vitest';
import { DISHES, FESTIVALS, getHat } from '../data';
import type { GoalEvent } from '../data';
import { DK } from '../data/diaryKinds';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { festivalBonus, festivalDoneSince, festivalFor, festivalNow, noteFestival, stepsDone } from './festival';
import type { CoopState, Expedition, Genes, Pet, PetEntry, PetLife } from './types';

const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** Wednesday 2026-12-23 12:00 UTC: week 2973 (the Snuggle Festival) in every time zone. */
const W = Date.UTC(2026, 11, 23, 12);
const SNUGGLE = 5; // feed 8, pat 10, tuck 2; hat 17
const KITCHEN_FAIR = 1;

function entry(n: number, life: Partial<PetLife> = {}): PetEntry {
  const genes: Genes = {
    speciesId: 1, formId: 0, patternId: 0, size: 'normal', traits: [0, 0], favFood: 9, hatedFood: 8,
    favGame: 0, fear: 0, habit: 0, speech: 1, quirk: 1,
  };
  const pet: Pet = {
    id: `abcdef01234567${n.toString(16).padStart(2, '0')}`, name: `Pip${n}`, seed: n, genes, stats: { brawn: 1, speed: 1, wits: 1, charm: 1 },
    stage: 'baby', bornAt: W - WEEK, coopAgeMs: 0, careScore: 0,
    origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' }, lineage: [],
  };
  return { pet, life: { needs: { hunger: 50, fun: 50, energy: 50 }, place: 'coop', updatedAt: W, lastCareAt: W, sleeping: false, ...life } };
}

function coopAt(seed = 1): CoopState {
  const r = newCoop('Fair barn', testEnv(W - WEEK, seed));
  if (!r.ok) throw new Error(r.error);
  return withEntry({ ...r.coop, pets: {}, registry: {}, treats: {} }, entry(1));
}

const times = (e: GoalEvent, n: number): GoalEvent[] => Array.from({ length: n }, () => e);
/** Every event Snuggle needs, short of the last tuck. */
const almost = (c: CoopState, now = W): CoopState => noteFestival(c, [...times('feed', 8), ...times('pat', 10), 'tuck'], now);

test('festivalFor(2973) is the Snuggle Festival, 2974 the Kitchen Fair, 2981 the Snuggle Festival again, and 2965 the Snuggle Festival', () => {
  expect(festivalFor(2973).key).toBe('snuggle-festival');
  expect(festivalFor(2974).key).toBe('kitchen-fair');
  expect(festivalFor(2981).key).toBe('snuggle-festival');
  expect(festivalFor(2965).key).toBe('snuggle-festival');
  expect(festivalFor(2972).key).toBe('starry-night');
  expect(festivalFor(0).key).toBe('trail-parade');
  expect([...Array(8)].map((_, i) => festivalFor(2973 + i).id)).toEqual([5, 1, 4, 2, 7, 3, 6, 8]);
});

test('festivalNow gives zero steps for a stored past or future week, and the stored steps for this week; daysLeft is 6 on Monday and 0 on Sunday', () => {
  const c = coopAt();
  const now = festivalNow(c, W);
  expect(now).toMatchObject({ week: 2973, steps: [0, 0, 0], done: false });
  expect(now.def.id).toBe(SNUGGLE);
  for (const week of [2972, 2974]) {
    expect(festivalNow({ ...c, festival: { week, steps: [3, 3, 1], done: true } }, W)).toMatchObject({ week: 2973, steps: [0, 0, 0], done: false });
  }
  expect(festivalNow({ ...c, festival: { week: 2973, steps: [3, 4, 1] } }, W)).toMatchObject({ steps: [3, 4, 1], done: false });
  expect(festivalNow({ ...c, festival: { week: 2973, steps: [8, 10, 2], done: true } }, W).done).toBe(true);
  expect(festivalNow(c, Date.UTC(2026, 11, 21, 0, 0), 0).daysLeft).toBe(6);
  expect(festivalNow(c, Date.UTC(2026, 11, 27, 23, 59), 0).daysLeft).toBe(0);
  expect(festivalNow(c, Date.UTC(2026, 11, 28, 0, 0), 0)).toMatchObject({ week: 2974, daysLeft: 6 });
  expect(festivalNow(c, Date.UTC(2026, 11, 28, 0, 0), 0).def.id).toBe(KITCHEN_FAIR);
  // Pure: nothing is written.
  expect(c.festival).toBeUndefined();
});

test('noteFestival counts matching events, caps at need, and returns the coop itself for no match', () => {
  const c = coopAt();
  expect(noteFestival(c, ['spar', 'cook', 'game'], W)).toBe(c);
  expect(noteFestival(c, [], W)).toBe(c);
  const a = noteFestival(c, ['pat', 'spar', 'pat', 'feed'], W);
  expect(a.festival).toEqual({ week: 2973, steps: [1, 2, 0] });
  const b = noteFestival(a, times('pat', 30), W);
  expect(b.festival).toEqual({ week: 2973, steps: [1, 10, 0] });
  // A step already at its need does not count as a move.
  expect(noteFestival(b, ['pat'], W)).toBe(b);
  expect(stepsDone(b.festival!.steps, festivalFor(2973))).toBe(1);
  expect(stepsDone([8, 10, 1], festivalFor(2973))).toBe(2);
  expect(stepsDone([0, 0, 0], festivalFor(2973))).toBe(0);
  // Nothing else changes before the festival is done.
  const { festival: _f, ...rest } = b;
  expect(rest).toEqual(c);
});

test('noteFestival on a new week replaces last week\'s progress (also for a clock moved back)', () => {
  const c = coopAt();
  const last = { ...c, festival: { week: 2972, steps: [4, 3, 1] } };
  expect(noteFestival(last, ['pat'], W).festival).toEqual({ week: 2973, steps: [0, 1, 0] });
  const doneLast = { ...c, festival: { week: 2972, steps: [4, 2, 3], done: true as const } };
  expect(noteFestival(doneLast, ['feed'], W).festival).toEqual({ week: 2973, steps: [1, 0, 0] });
  // No matching event this week leaves last week's value alone.
  expect(noteFestival(last, ['spar'], W)).toBe(last);
  // A clock moved back to week 2972 (Starry Night: game, choice, tuck) resets it too.
  const ahead = noteFestival(c, ['pat', 'tuck'], W);
  expect(noteFestival(ahead, ['tuck'], W - WEEK).festival).toEqual({ week: 2972, steps: [0, 0, 1] });
});

test('finishing pays the hat once: hats gains it sorted, tally.festival is 1, done is set, and a later event that week changes nothing', () => {
  const c = { ...coopAt(), hats: [4, 20] };
  const before = almost(c);
  expect(before.festival).toEqual({ week: 2973, steps: [8, 10, 1] });
  expect(before.hats).toEqual([4, 20]);
  const after = noteFestival(before, ['tuck', 'tuck'], W);
  expect(after.festival).toEqual({ week: 2973, steps: [8, 10, 2], done: true });
  expect(after.hats).toEqual([4, 17, 20]);
  expect(after.tally).toEqual({ festival: 1 });
  expect(after.treats).toEqual(c.treats);
  expect(noteFestival(after, ['feed', 'pat', 'tuck'], W)).toBe(after);
  // With no hats stored yet, the list is made.
  expect(noteFestival(almost(coopAt()), ['tuck'], W).hats).toEqual([17]);
  // Tally adds to what is there.
  expect(noteFestival(almost({ ...coopAt(), tally: { pat: 3, festival: 2 } }), ['tuck'], W).tally).toEqual({ pat: 3, festival: 3 });
});

test('finishing with the hat owned pays one festivalBonus treat and no hat', () => {
  const c = { ...coopAt(), hats: [17], treats: { 1: 2 } };
  const after = noteFestival(almost(c), ['tuck'], W);
  const { dishId } = festivalBonus(c.coopId, 2973);
  expect(after.hats).toEqual([17]);
  expect(after.treats).toEqual(dishId === 1 ? { 1: 3 } : { 1: 2, [dishId]: 1 });
  expect(after.tally).toEqual({ festival: 1 });
  expect(after.festival!.done).toBe(true);
});

test('finishing writes diary k 17 a festivalId to home pets in the coop, not to pets away, in the meadow or run away', () => {
  const away = { id: 'x' } as unknown as Expedition;
  let c = coopAt();
  c = withEntry(c, entry(2, { diary: [{ at: W - DAY, k: DK.hat, a: 4 }] }));
  c = withEntry(c, entry(3, { away }));
  c = withEntry(c, entry(4, { place: 'meadow' }));
  c = withEntry(c, entry(5, { ranAwayAt: W - DAY }));
  const before = almost(c);
  const now = W + 3_600_000;
  const after = noteFestival(before, ['tuck'], now);
  const diary = (n: number) => after.pets[entry(n).pet.id]!.life.diary;
  expect(diary(1)).toEqual([{ at: now, k: 17, a: SNUGGLE }]);
  expect(diary(2)).toEqual([{ at: W - DAY, k: DK.hat, a: 4 }, { at: now, k: 17, a: SNUGGLE }]);
  for (const n of [3, 4, 5]) expect(after.pets[entry(n).pet.id]).toBe(before.pets[entry(n).pet.id]);
  // Steps that move without finishing write no diary.
  expect(Object.values(before.pets).every((e) => e === c.pets[e.pet.id])).toBe(true);
});

test('festivalBonus is the same for a coop and week and differs across weeks for some coop', () => {
  const c = coopAt();
  expect(festivalBonus(c.coopId, 2973)).toEqual(festivalBonus(c.coopId, 2973));
  const ids = DISHES.map((d) => d.id);
  const seen = new Set<number>();
  for (let w = 2973; w < 2993; w++) {
    const { dishId } = festivalBonus(c.coopId, w);
    expect(ids).toContain(dishId);
    seen.add(dishId);
  }
  expect(seen.size).toBeGreaterThan(1);
});

test('festivalDoneSince: the hat case, the treat case, nothing when before was already done that week, and nothing when not done', () => {
  const c = coopAt();
  const before = almost(c);
  const after = noteFestival(before, ['tuck'], W);
  const hat = festivalDoneSince(before, after);
  expect(hat).toEqual({ def: FESTIVALS[4], hat: getHat(17) });
  expect(festivalDoneSince(c, after)).toEqual({ def: FESTIVALS[4], hat: getHat(17) });

  const owned = { ...c, hats: [17] };
  const b2 = almost(owned);
  const a2 = noteFestival(b2, ['tuck'], W);
  expect(festivalDoneSince(b2, a2)).toEqual({ def: FESTIVALS[4], dishId: festivalBonus(c.coopId, 2973).dishId });

  expect(festivalDoneSince(after, after)).toBeUndefined();
  expect(festivalDoneSince(after, noteFestival(after, ['pat'], W))).toBeUndefined();
  expect(festivalDoneSince(c, before)).toBeUndefined();
  expect(festivalDoneSince(c, c)).toBeUndefined();
  // Done last week does not hide this week's finish.
  const lastWeek = { ...after, festival: { week: 2972, steps: [4, 2, 3], done: true as const } };
  expect(festivalDoneSince(lastWeek, a2)?.def.id).toBe(SNUGGLE);
});
