import { describe, expect, it } from 'vitest';
import saveV1 from '../../tests/fixtures/save.v1.json';
import { BASIC_FOOD_ID, CLASSIC_FOODS, FOODS, TUNING } from '../data';
import { migrate } from '../store/save';
import {
  adopt, carePet, coopCount, dayIndex, feedPet, makeShare, movePet, newCoop, renameCoop, renamePet, restoredCoop, tick,
} from './coop';
import { addBond } from './bond';
import { testEnv } from './env';
import { freshDrift } from './drift';
import { startExpedition } from './expeditionOps';
import { shortIdOf } from './generate';
import { hash32 } from './hash';
import { seasonDecor, seasonNow, seasonTreat } from './season';
import { DK } from '../data/diaryKinds';
import { decodeGiftOrTeam, decodeShareCode } from './sharecode';
import { makeTeamCode } from './coop';
import type { SharePayload, ShareKind } from './sharecode';
import type { CoopState, DriftRecord, OpResult, PetEntry, PetId } from './types';

const T0 = Date.UTC(2026, 11, 2, 10, 0, 0);
const MIN = 60_000;
const DAY = 86_400_000;
const SPECIALS = FOODS.filter((f) => !f.basic);

function ok<T>(r: OpResult<T>): CoopState {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.coop;
}

/** A coop whose starter egg has hatched; returns the coop, its env and the hatchling's id. */
function hatchedCoop(seed: number, name = 'Coop') {
  const env = testEnv(T0, seed);
  const start = ok(newCoop(name, env));
  env.advance(TUNING.hatchMs);
  const { coop } = tick(start, env);
  const petId = Object.keys(coop.pets)[0]!;
  return { coop, env, petId };
}

/** A decoded share payload for a freshly hatched pet from another coop. */
function donor(seed: number, kind: ShareKind): SharePayload {
  const d = hatchedCoop(seed, `Donor ${seed}`);
  const { code } = makeShare(d.coop, d.petId, kind, d.env);
  const r = decodeShareCode(code);
  if (!r.ok) throw new Error(r.error);
  return r.payload;
}

it('tick backfills every pet without a diary, and a second tick adds nothing', () => {
  const { coop, env } = hatchedCoop(3);
  const stripped: CoopState = { ...coop, pets: Object.fromEntries(Object.entries(coop.pets).map(([id, e]) => { const { diary: _d, ...life } = e.life; return [id, { ...e, life }]; })) };
  env.advance(MIN);
  const a = tick(stripped, env).coop;
  for (const e of Object.values(a.pets)) expect(e.life.diary!.map((d) => d.k)).toEqual([1, 14]);
  env.advance(MIN);
  const b = tick(a, env).coop;
  for (const [id, e] of Object.entries(b.pets)) expect(e.life.diary).toEqual(a.pets[id]!.life.diary);
});

describe('newCoop', () => {
  it('newCoop gives an incubating starter egg and 2 of each special food', () => {
    const env = testEnv(T0, 1);
    const coop = ok(newCoop('  My Coop ', env));
    expect(coop.coopName).toBe('My Coop');
    expect(coop.coopId).toMatch(/^[0-9a-f]{8}$/);
    expect(coop.eggs).toHaveLength(1);
    const egg = coop.eggs[0]!;
    expect(egg.incubating).toBe(true);
    expect(egg.hatchAt).toBe(T0 + TUNING.hatchMs);
    expect(egg.parents).toEqual([]);
    expect(egg.origin).toEqual({ coopId: coop.coopId, coopName: 'My Coop', how: 'hatched' });
    expect(Object.keys(coop.pets)).toHaveLength(0);
    for (const f of CLASSIC_FOODS) expect(coop.inventory[f.id]).toBe(2);
    expect(coop.inventory[BASIC_FOOD_ID]).toBeUndefined();
    expect(coop.lastTreatDay).toBe(dayIndex(T0));
  });

  it('newCoop has no trinkets or reports, and leaves the runaway clock unarmed', () => {
    const coop = ok(newCoop('Coop', testEnv(T0, 1)));
    expect(coop.trinkets).toEqual({});
    expect(coop.reports).toEqual([]);
    expect(coop.runawayArmedAt).toBeUndefined();
  });

  it("'🦊' is bad-name", () => {
    expect(newCoop('🦊', testEnv(T0, 1))).toEqual({ ok: false, error: 'bad-name' });
  });
});

describe('tick', () => {
  it('tick hatches the egg after 10 minutes into the coop', () => {
    const env = testEnv(T0, 2);
    const start = ok(newCoop('Coop', env));
    env.advance(TUNING.hatchMs - 1);
    expect(tick(start, env).coop.eggs).toHaveLength(1);
    env.advance(1);
    const { coop, events } = tick(start, env);
    expect(coop.eggs).toHaveLength(0);
    const entries = Object.values(coop.pets);
    expect(entries).toHaveLength(1);
    const { pet, life } = entries[0]!;
    expect(pet.lineage).toEqual([]);
    expect(pet.origin.how).toBe('hatched');
    expect(pet.genes.speciesId).toBe(start.eggs[0]!.speciesId);
    expect(life.place).toBe('coop');
    expect(life.needs).toEqual({ hunger: 100, fun: 100, energy: 100 });
    expect(events).toEqual([{ type: 'hatched', petId: pet.id, place: 'coop' }]);
    expect(coop.registry[shortIdOf(pet.id)]).toEqual({
      shortId: shortIdOf(pet.id), name: pet.name, speciesId: pet.genes.speciesId, parents: [],
    });
    expect(start.eggs).toHaveLength(1); // input untouched
  });

  it('a fifth hatchling goes to the meadow', () => {
    const env = testEnv(T0, 3);
    let coop = ok(newCoop('Coop', env));
    for (let i = 0; i < 4; i++) coop = ok(adopt(coop, donor(100 + i, 'copy'), env));
    expect(coopCount(coop)).toBe(4);
    env.advance(TUNING.hatchMs);
    const r = tick(coop, env);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ type: 'hatched', place: 'meadow' });
    expect(coopCount(r.coop)).toBe(4);
    expect(Object.keys(r.coop.pets)).toHaveLength(5);
  });

  it('the daily treat arrives once per UTC day', () => {
    const { coop, env } = hatchedCoop(4);
    const before = Object.values(coop.inventory).reduce((a, b) => a + b, 0);
    expect(tick(coop, env).events).toEqual([]);
    const toMidnight = (dayIndex(env.now()) + 1) * DAY - env.now();
    env.advance(toMidnight);
    const first = tick(coop, env);
    expect(first.events).toHaveLength(1);
    const treat = first.events[0]!;
    if (treat.type !== 'treat') throw new Error('expected treat');
    expect(SPECIALS.map((f) => f.id)).toContain(treat.foodId);
    expect(first.coop.inventory[treat.foodId]).toBe(coop.inventory[treat.foodId]! + 1);
    // v0.17.0: on a season-treat day the snack also brings one seasonal food (treat.extra).
    expect(Object.values(first.coop.inventory).reduce((a, b) => a + b, 0)).toBe(before + 1 + (treat.extra !== undefined ? 1 : 0));
    expect(first.coop.lastTreatDay).toBe(dayIndex(env.now()));
    env.advance(DAY - 1);
    expect(tick(first.coop, env).events).toEqual([]);
    env.advance(1);
    expect(tick(first.coop, env).events.map((e) => e.type)).toEqual(['treat']);
  });

  it('the daily snack keeps the same first food as v0.16.0 and, on a seasonTreat day, adds one season food and extra on the event', () => {
    const { coop, env } = hatchedCoop(4);
    env.advance((dayIndex(env.now()) + 1) * DAY - env.now() + 12 * 60 * MIN);
    const today = dayIndex(env.now());
    // Two coop ids, one with a season treat today and one without; the same env draws give the same first food.
    const hexes = Array.from({ length: 64 }, (_, i) => `c0ffee${i.toString(16).padStart(2, '0')}`);
    const yes = hexes.find((h) => seasonTreat(h, today))!;
    const no = hexes.find((h) => !seasonTreat(h, today))!;
    const run = (coopId: string) => tick({ ...coop, coopId }, testEnv(env.now(), 77));
    const a = run(yes);
    const b = run(no);
    const ta = a.events.find((e) => e.type === 'treat')!;
    const tb = b.events.find((e) => e.type === 'treat')!;
    if (ta.type !== 'treat' || tb.type !== 'treat') throw new Error('expected treat');
    expect(ta.foodId).toBe(tb.foodId);
    expect(CLASSIC_FOODS.map((f) => f.id)).toContain(ta.foodId);
    expect(tb).toEqual({ type: 'treat', foodId: tb.foodId });
    const extra = seasonNow(coop.settings, env.now()).food;
    expect(ta).toEqual({ type: 'treat', foodId: ta.foodId, extra });
    const sum = (inv: Record<number, number>): number => Object.values(inv).reduce((x, y) => x + y, 0);
    expect(sum(a.coop.inventory)).toBe(sum(coop.inventory) + 2);
    expect(sum(b.coop.inventory)).toBe(sum(coop.inventory) + 1);
    expect(a.coop.inventory[extra]).toBe((coop.inventory[extra] ?? 0) + 1);
    expect(a.coop.inventory[ta.foodId]).toBe((coop.inventory[ta.foodId] ?? 0) + 1);
  });

  it('on a seasonDecor day the snack keeps its food and extra, adds 1 of the season piece (south and Off follow the stored hemisphere) and sets decor on the event', () => {
    const { coop, env } = hatchedCoop(4);
    // Mid-July: summer in the north (piece 10, Paddling Pool), winter in the south (piece 12, Snowman).
    env.advance(Date.UTC(2027, 6, 15, 12) - env.now());
    const today = dayIndex(env.now());
    const hexes = Array.from({ length: 256 }, (_, i) => `c0ffee${i.toString(16).padStart(2, '0')}`);
    const yes = hexes.find((h) => seasonDecor(h, today) && seasonTreat(h, today))!;
    const no = hexes.find((h) => !seasonDecor(h, today) && seasonTreat(h, today))!;
    expect(yes).toBeDefined();
    expect(no).toBeDefined();
    const run = (coopId: string, seasons?: CoopState['settings']['seasons'], decor?: Record<number, number>) =>
      tick({ ...coop, coopId, settings: { ...coop.settings, ...(seasons ? { seasons } : {}) }, ...(decor ? { decor } : {}) }, testEnv(env.now(), 77));
    const treatOf = (r: ReturnType<typeof tick>) => r.events.find((e) => e.type === 'treat')!;
    const a = run(yes);
    const b = run(no);
    const ta = treatOf(a);
    const tb = treatOf(b);
    if (ta.type !== 'treat' || tb.type !== 'treat') throw new Error('expected treat');
    expect(tb.decor).toBeUndefined();
    expect('decor' in tb).toBe(false);
    expect(ta).toEqual({ ...tb, decor: 10 });
    expect(a.coop.inventory).toEqual(b.coop.inventory);
    expect(a.coop.decor).toEqual({ 10: 1 });
    expect('decor' in b.coop).toBe(false);
    // The south's extra is its own season food too; only decor is checked against it here.
    const south = treatOf(run(yes, { south: true }));
    if (south.type !== 'treat') throw new Error('expected treat');
    expect(south).toEqual({ type: 'treat', foodId: tb.foodId, extra: south.extra, decor: 12 });
    expect(treatOf(run(yes, { off: true }))).toEqual({ ...tb, decor: 10 });
    const southOff = run(yes, { off: true, south: true }, { 12: 2, 4: 1 });
    expect(treatOf(southOff)).toEqual(south);
    expect(southOff.coop.decor).toEqual({ 12: 3, 4: 1 });
  });

  it('tick notes the season: a coop marked winter ticked in spring writes "spring" (k 18, a 1) for its home pets once', () => {
    const env = testEnv(Date.UTC(2027, 3, 15, 10), 9);
    const start = ok(newCoop('Coop', env));
    env.advance(TUNING.hatchMs);
    const hatched = tick(start, env).coop;
    expect(hatched.season).toBe(1);
    const petId = Object.keys(hatched.pets)[0]!;
    expect(hatched.pets[petId]!.life.diary!.filter((d) => d.k === DK.season)).toEqual([]);
    env.advance(MIN);
    const r = tick({ ...hatched, season: 4 }, env);
    expect(r.coop.season).toBe(1);
    expect(r.coop.pets[petId]!.life.diary!.filter((d) => d.k === DK.season)).toEqual([{ at: env.now(), k: DK.season, a: 1 }]);
    expect(r.events.map((e) => e.type)).not.toContain('season');
    env.advance(MIN);
    const again = tick(r.coop, env).coop;
    expect(again.pets[petId]!.life.diary!.filter((d) => d.k === DK.season)).toHaveLength(1);
  });
});

describe('movePet', () => {
  it('movePet to a full coop is coop-full; meadow to coop works once a slot frees', () => {
    const env = testEnv(T0, 5);
    let coop = ok(newCoop('Coop', env));
    const ids: PetId[] = [];
    for (let i = 0; i < 5; i++) {
      const r = adopt(coop, donor(200 + i, 'copy'), env);
      if (!r.ok) throw new Error(r.error);
      coop = r.coop;
      ids.push(r.petId!);
      expect(r.placed).toBe(i < 4 ? 'coop' : 'meadow');
    }
    const meadowPet = ids[4]!;
    expect(movePet(coop, meadowPet, 'coop', env)).toEqual({ ok: false, error: 'coop-full' });
    expect(movePet(coop, 'nope', 'coop', env)).toEqual({ ok: false, error: 'no-pet' });
    coop = ok(movePet(coop, ids[0]!, 'meadow', env));
    expect(coop.pets[ids[0]!]!.life.place).toBe('meadow');
    coop = ok(movePet(coop, meadowPet, 'coop', env));
    expect(coop.pets[meadowPet]!.life.place).toBe('coop');
    expect(coopCount(coop)).toBe(4);
  });
});

describe('adopt', () => {
  it('adopting a copy places it in the coop', () => {
    const { coop, env, petId } = hatchedCoop(6);
    const p = donor(300, 'copy');
    const r = adopt(coop, p, env);
    if (!r.ok) throw new Error(r.error);
    expect(r.placed).toBe('coop');
    expect(r.petId).toBe(p.pet.id);
    const entry = r.coop.pets[p.pet.id]!;
    expect(entry.pet.origin.how).toBe('copy');
    expect(entry.life).toEqual({
      needs: { hunger: TUNING.adoptedNeeds, fun: TUNING.adoptedNeeds, energy: TUNING.adoptedNeeds },
      place: 'coop', updatedAt: env.now(), lastCareAt: env.now(), sleeping: false,
      diary: [{ at: env.now(), k: 1, a: 2 }],
    });
    expect(r.coop.registry[shortIdOf(p.pet.id)]!.name).toBe(p.pet.name);
    expect(adopt(r.coop, p, env)).toEqual({ ok: false, error: 'already-have' });

    const mine = makeShare(coop, petId, 'copy', env).code;
    const own = decodeShareCode(mine);
    if (!own.ok) throw new Error(own.error);
    const otherId = { ...own.payload, pet: { ...own.payload.pet, id: 'aaaaaaaaaaaa' } };
    expect(adopt(coop, otherId, env)).toEqual({ ok: false, error: 'already-have' });
  });

  it('an adopted copy takes its origin from the sender, not from the payload pet', () => {
    const { coop, env } = hatchedCoop(6);
    const p = donor(301, 'copy');
    const lying: SharePayload = {
      ...p, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow',
      pet: { ...p.pet, origin: { coopId: '00000000', coopName: 'Elsewhere', how: 'hatched' } },
    };
    const r = ok(adopt(coop, lying, env));
    expect(r.pets[p.pet.id]!.pet.origin).toEqual({ coopId: 'abcdef12', coopName: 'Mossy Hollow', how: 'copy' });
  });

  it('two coops adopting one egg code hatch different pets of the same species', () => {
    const p = donor(400, 'egg');
    const a = hatchedCoop(7, 'Alpha');
    const b = hatchedCoop(8, 'Beta');
    const ra = adopt(a.coop, p, a.env);
    const rb = adopt(b.coop, p, b.env);
    if (!ra.ok || !rb.ok) throw new Error('adopt failed');
    expect(ra.placed).toBe('incubator');
    expect(ra.eggId).toBe(p.eggId);
    expect(ra.coop.adoptedEggIds).toEqual([p.eggId]);
    expect(adopt(ra.coop, p, a.env)).toEqual({ ok: false, error: 'already-adopted' });

    a.env.advance(TUNING.hatchMs);
    b.env.advance(TUNING.hatchMs);
    const ha = tick(ra.coop, a.env);
    const hb = tick(rb.coop, b.env);
    const ea = ha.events[0];
    const eb = hb.events[0];
    if (ea?.type !== 'hatched' || eb?.type !== 'hatched') throw new Error('expected hatch');
    const pa = ha.coop.pets[ea.petId]!.pet;
    const pb = hb.coop.pets[eb.petId]!.pet;
    expect(pa.genes.speciesId).toBe(p.pet.genes.speciesId);
    expect(pb.genes.speciesId).toBe(p.pet.genes.speciesId);
    expect(pa.seed).not.toBe(pb.seed);
    expect(pa.genes).not.toEqual(pb.genes);
    expect(pa.origin).toEqual({ coopId: p.senderCoopId, coopName: p.senderCoopName, how: 'egg' });
    expect(pa.lineage).toEqual([{ shortId: shortIdOf(p.pet.id), speciesId: p.pet.genes.speciesId, name: p.pet.name }]);
  });

  it('your own egg gives own-egg', () => {
    const { coop, env, petId } = hatchedCoop(9);
    const r = decodeShareCode(makeShare(coop, petId, 'egg', env).code);
    if (!r.ok) throw new Error(r.error);
    expect(adopt(coop, r.payload, env)).toEqual({ ok: false, error: 'own-egg' });
  });

  it('a third egg waits in the basket and starts when the incubator frees', () => {
    const env = testEnv(T0, 10);
    let coop = ok(newCoop('Coop', env)); // starter egg incubating
    env.advance(MIN);
    const r1 = adopt(coop, donor(500, 'egg'), env);
    if (!r1.ok) throw new Error(r1.error);
    expect(r1.placed).toBe('incubator');
    const r2 = adopt(r1.coop, donor(501, 'egg'), env);
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.placed).toBe('basket');
    coop = r2.coop;
    const waiting = coop.eggs.find((e) => e.id === r2.eggId)!;
    expect(waiting.incubating).toBe(false);
    expect(waiting.hatchAt).toBeUndefined();

    env.advance(TUNING.hatchMs - MIN); // starter is ready, the first adopted egg is not
    const t = tick(coop, env);
    expect(t.events).toHaveLength(1);
    const started = t.coop.eggs.find((e) => e.id === r2.eggId)!;
    expect(started.incubating).toBe(true);
    expect(started.hatchAt).toBe(env.now() + TUNING.hatchMs);
    expect(t.coop.eggs.filter((e) => e.incubating)).toHaveLength(2);
  });

  it('the registry records the egg parent\'s name and species', () => {
    const p = donor(600, 'egg');
    const { coop, env } = hatchedCoop(11);
    const r = ok(adopt(coop, p, env));
    expect(r.registry[shortIdOf(p.pet.id)]).toEqual({
      shortId: shortIdOf(p.pet.id), name: p.pet.name, speciesId: p.pet.genes.speciesId, parents: [],
    });
    env.advance(TUNING.hatchMs);
    const { coop: after, events } = tick(r, env);
    const e = events[0];
    if (e?.type !== 'hatched') throw new Error('expected hatch');
    expect(after.registry[shortIdOf(e.petId)]!.parents).toEqual([shortIdOf(p.pet.id)]);
  });
});

describe('feedPet and carePet', () => {
  it("feeding a special uses one; at zero it's no-food; chow is unlimited", () => {
    let { coop, env, petId } = hatchedCoop(12);
    const genes = coop.pets[petId]!.pet.genes;
    const food = SPECIALS.find((f) => f.id !== genes.hatedFood)!;
    for (let i = 0; i < 2; i++) {
      env.advance(10 * 3_600_000); // get hungry
      const r = feedPet(coop, petId, food.id, env);
      if (!r.ok) throw new Error(r.error);
      expect(['yum', 'love']).toContain(r.reaction);
      coop = r.coop;
      expect(coop.inventory[food.id]).toBe(1 - i);
    }
    env.advance(10 * 3_600_000);
    expect(feedPet(coop, petId, food.id, env)).toEqual({ ok: false, error: 'no-food' });
    for (let i = 0; i < 3; i++) {
      env.advance(10 * 3_600_000);
      const r = feedPet(coop, petId, BASIC_FOOD_ID, env);
      if (!r.ok) throw new Error(r.error);
      expect(r.reaction).toBe('yum');
      coop = r.coop;
    }
    expect(feedPet(coop, 'nope', BASIC_FOOD_ID, env)).toEqual({ ok: false, error: 'no-pet' });
  });

  it('a hated special is not used up', () => {
    const { coop, env, petId } = hatchedCoop(13);
    const hated = coop.pets[petId]!.pet.genes.hatedFood;
    env.advance(10 * 3_600_000);
    const r = feedPet(coop, petId, hated, env);
    if (!r.ok) throw new Error(r.error);
    expect(r.reaction).toBe('yuck');
    expect(r.coop.inventory[hated]).toBe(2);
  });

  it('care works in the coop and is in-meadow in the meadow', () => {
    const { coop, env, petId } = hatchedCoop(14);
    env.advance(3_600_000);
    const r = carePet(coop, petId, 'pat', env);
    if (!r.ok) throw new Error(r.error);
    expect(r.reaction).toBe('happy');
    const rest = carePet(r.coop, petId, 'rest', env);
    if (!rest.ok) throw new Error(rest.error);
    expect(rest.coop.pets[petId]!.life.sleeping).toBe(true);
    const moved = ok(movePet(coop, petId, 'meadow', env));
    expect(carePet(moved, petId, 'ball', env)).toEqual({ ok: false, error: 'in-meadow' });
    expect(feedPet(moved, petId, BASIC_FOOD_ID, env)).toEqual({ ok: false, error: 'in-meadow' });
    expect(carePet(coop, 'nope', 'pat', env)).toEqual({ ok: false, error: 'no-pet' });
  });

  it('a pat that counts gives +1 Charm, a pat in cooldown gives none, and the third pat-day Charm is capped', () => {
    const h = hatchedCoop(17);
    let { coop } = h;
    const { env, petId } = h;
    const e0 = coop.pets[petId]!;
    coop = { ...coop, pets: { ...coop.pets, [petId]: { ...e0, pet: { ...e0.pet, stats: { ...e0.pet.stats, charm: 20 } } } } };
    const charm = (c: CoopState): number => c.pets[petId]!.pet.stats.charm;
    const patNow = (): void => {
      const r = carePet(coop, petId, 'pat', env);
      if (!r.ok) throw new Error(r.error);
      coop = r.coop;
    };
    env.advance(3_600_000);
    patNow();
    expect(charm(coop)).toBe(21);
    expect(coop.pets[petId]!.life.train).toEqual({ day: dayIndex(env.now()), points: 0, charm: 1 });
    env.advance(5 * MIN); // still in cooldown
    patNow();
    expect(charm(coop)).toBe(21);
    env.advance(3_600_000);
    patNow();
    expect(charm(coop)).toBe(22);
    env.advance(3_600_000);
    patNow(); // a pat that counts as care, but today's Charm is used up
    expect(coop.pets[petId]!.life.lastPatAt).toBe(env.now());
    expect(charm(coop)).toBe(22);
    expect(coop.pets[petId]!.life.train!.charm).toBe(TUNING.charmPerDay);
  });

  it('a pat on a pet with full Fun still trains Charm', () => {
    const { coop: c0, env, petId } = hatchedCoop(18);
    env.advance(3_600_000);
    const e = c0.pets[petId]!;
    const coop = { ...c0, pets: { ...c0.pets, [petId]: { ...e, life: { ...e.life, needs: { ...e.life.needs, fun: 100 }, updatedAt: env.now() } } } };
    const r = carePet(coop, petId, 'pat', env);
    if (!r.ok) throw new Error(r.error);
    expect(r.coop.pets[petId]!.pet.stats.charm).toBe(e.pet.stats.charm + 1);
    expect(r.coop.pets[petId]!.life.lastPatAt).toBe(env.now());
  });

  it('ball play changes no stat', () => {
    const { coop, env, petId } = hatchedCoop(18);
    env.advance(3_600_000);
    const r = carePet(coop, petId, 'ball', env);
    if (!r.ok) throw new Error(r.error);
    expect(r.reaction).toBe('happy');
    expect(r.coop.pets[petId]!.pet.stats).toEqual(coop.pets[petId]!.pet.stats);
    expect(r.coop.pets[petId]!.life.train).toBeUndefined();
  });
});

describe('bond from care', () => {
  const bondOf = (c: CoopState, id: string): number => c.pets[id]!.life.bond?.value ?? 0;
  it('a feed adds 1 Bond and a refused feed adds none', () => {
    const { coop, env, petId } = hatchedCoop(21);
    env.advance(10 * 3_600_000);
    const r = feedPet(coop, petId, BASIC_FOOD_ID, env);
    if (!r.ok) throw new Error(r.error);
    expect(bondOf(r.coop, petId)).toBe(1);
    const fresh = hatchedCoop(25);
    const full = feedPet(fresh.coop, fresh.petId, BASIC_FOOD_ID, fresh.env);
    if (!full.ok) throw new Error(full.error);
    expect(full.reaction).toBe('full');
    expect(bondOf(full.coop, fresh.petId)).toBe(0);
  });
  it('a pat that moves Fun adds 1, a pat in cooldown adds none, and a ball adds 1', () => {
    const { coop, env, petId } = hatchedCoop(22);
    env.advance(3_600_000);
    const p = carePet(coop, petId, 'pat', env);
    if (!p.ok) throw new Error(p.error);
    expect(bondOf(p.coop, petId)).toBe(1);
    const p2 = carePet(p.coop, petId, 'pat', env);
    if (!p2.ok) throw new Error(p2.error);
    expect(bondOf(p2.coop, petId)).toBe(1);
    const b = carePet(p2.coop, petId, 'ball', env);
    if (!b.ok) throw new Error(b.error);
    expect(bondOf(b.coop, petId)).toBe(b.reaction === 'happy' ? 2 : 1);
  });
  it('resting adds no Bond', () => {
    const { coop, env, petId } = hatchedCoop(23);
    env.advance(3_600_000);
    const r = carePet(coop, petId, 'rest', env);
    if (!r.ok) throw new Error(r.error);
    expect(bondOf(r.coop, petId)).toBe(0);
  });
  it('bondStepUp appears only when a step is crossed', () => {
    const { coop, env, petId } = hatchedCoop(24);
    env.advance(10 * 3_600_000);
    const e = coop.pets[petId]!;
    const near = { ...coop, pets: { ...coop.pets, [petId]: { ...e, life: { ...e.life, bond: { value: 24, day: 0, gained: 0 } } } } };
    const r = feedPet(near, petId, BASIC_FOOD_ID, env);
    if (!r.ok) throw new Error(r.error);
    expect(r.bondStepUp).toBe('close');
    const plain = feedPet(coop, petId, BASIC_FOOD_ID, env);
    if (!plain.ok) throw new Error(plain.error);
    expect('bondStepUp' in plain).toBe(false);
  });
});

describe('makeShare', () => {
  it('makeShare codes decode back', () => {
    const { coop, env, petId } = hatchedCoop(15, 'Sharer');
    env.advance(3_600_000);
    const copy = makeShare(coop, petId, 'copy', env);
    expect(copy.coop.pets[petId]!.life.updatedAt).toBe(env.now());
    const c = decodeShareCode(copy.code);
    if (!c.ok) throw new Error(c.error);
    expect(c.payload.kind).toBe('copy');
    expect(c.payload.pet.id).toBe(petId);
    expect(c.payload.senderCoopId).toBe(coop.coopId);
    expect(c.payload.senderCoopName).toBe('Sharer');

    const egg = decodeShareCode(makeShare(coop, petId, 'egg', env).code);
    if (!egg.ok) throw new Error(egg.error);
    expect(egg.payload.kind).toBe('egg');
    expect(egg.payload.eggId).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe('makeTeamCode', () => {
  it('makeTeamCode encodes the advanced pet and a fresh nonce; throws for a ran-away pet', () => {
    const { coop, env, petId } = hatchedCoop(15, 'Sharer');
    env.advance(3_600_000);
    const a = makeTeamCode(coop, petId, env);
    expect(a.coop.pets[petId]!.life.updatedAt).toBe(env.now());
    expect(a.coop.pets[petId]!.life.away).toBeUndefined();
    const d = decodeGiftOrTeam(a.code);
    if (!d.ok || d.kind !== 'team') throw new Error('expected a team code');
    // A decoded copy body says how: 'copy'; everything else is the advanced pet.
    expect(d.payload.pet).toEqual({ ...a.coop.pets[petId]!.pet, origin: { ...a.coop.pets[petId]!.pet.origin, how: 'copy' } });
    expect(d.payload.senderCoopId).toBe(coop.coopId);
    expect(d.payload.senderCoopName).toBe('Sharer');
    expect(Number.isInteger(d.payload.nonce)).toBe(true);
    const b = decodeGiftOrTeam(makeTeamCode(a.coop, petId, env).code);
    if (!b.ok || b.kind !== 'team') throw new Error('expected a team code');
    expect(b.payload.nonce).not.toBe(d.payload.nonce);
    const e = coop.pets[petId]!;
    const ran: CoopState = { ...coop, pets: { ...coop.pets, [petId]: { ...e, life: { ...e.life, ranAwayAt: env.now() } } } };
    expect(() => makeTeamCode(ran, petId, env)).toThrow();
    expect(() => makeTeamCode(coop, 'ffffffffffff', env)).toThrow();
  });
});

describe('renaming and days', () => {
  it('renamePet and renameCoop sanitise, and empty is bad-name', () => {
    const { coop, petId } = hatchedCoop(16);
    const r = ok(renamePet(coop, petId, ' Bérry! '));
    expect(r.pets[petId]!.pet.name).toBe('Berry');
    expect(r.registry[shortIdOf(petId)]!.name).toBe('Berry');
    expect(renamePet(coop, petId, '!!')).toEqual({ ok: false, error: 'bad-name' });
    expect(renamePet(coop, 'nope', 'Bo')).toEqual({ ok: false, error: 'no-pet' });
    expect(ok(renameCoop(coop, 'New Name')).coopName).toBe('New Name');
    expect(renameCoop(coop, '🦊')).toEqual({ ok: false, error: 'bad-name' });
    expect(coop.pets[petId]!.pet.name).not.toBe('Berry');
  });

  it('dayIndex counts UTC days', () => {
    expect(dayIndex(0)).toBe(0);
    expect(dayIndex(DAY - 1)).toBe(0);
    expect(dayIndex(DAY)).toBe(1);
  });
});

describe('growth', () => {
  const H = 3_600_000;
  const ADULT = TUNING.babyToAdultMs;
  type Ticked = ReturnType<typeof tick>;
  const grewIds = (events: Ticked['events']): string[] =>
    events.flatMap((e) => (e.type === 'grew' ? [e.petId] : []));

  /** Tick every 12 h with a chow feed after each tick, so the pet never runs away. Returns each step's tick. */
  function homeSteps(start: CoopState, env: ReturnType<typeof testEnv>, petId: PetId, steps: number) {
    let coop = start;
    const ticks: Ticked[] = [];
    for (let i = 0; i < steps; i++) {
      env.advance(12 * H);
      const t = tick(coop, env);
      ticks.push(t);
      coop = ok(feedPet(t.coop, petId, BASIC_FOOD_ID, env));
    }
    return { coop, ticks };
  }

  it('growing up adds {k 2} at now', () => {
    const { coop, env, petId } = hatchedCoop(40);
    const { ticks } = homeSteps(coop, env, petId, 6);
    const grew = ticks[5]!.coop.pets[petId]!.life.diary!.filter((d) => d.k === 2);
    expect(grew).toEqual([{ at: env.now(), k: 2 }]);
    expect(ticks[4]!.coop.pets[petId]!.life.diary!.some((d) => d.k === 2)).toBe(false);
  });

  it('a hatched pet grows after 72 h at home, with a grew event', () => {
    const { coop, env, petId } = hatchedCoop(40);
    const before = coop.pets[petId]!.pet;
    const { coop: after, ticks } = homeSteps(coop, env, petId, 8);
    const grewAt = ticks.map((t) => grewIds(t.events));
    expect(grewAt).toEqual([[], [], [], [], [], [petId], [], []]);
    const atGrowth = ticks[5]!.coop.pets[petId]!.pet;
    expect(atGrowth.coopAgeMs).toBe(ADULT);
    expect(ticks[4]!.coop.pets[petId]!.pet.stage).toBe('baby');
    expect(atGrowth.stage).toBe('adult');
    const bonus = TUNING.growStatBonus;
    expect(atGrowth.stats).toEqual({
      brawn: before.stats.brawn + bonus, speed: before.stats.speed + bonus,
      wits: before.stats.wits + bonus, charm: before.stats.charm + bonus,
    });
    expect(after.pets[petId]!.pet.stats).toEqual(atGrowth.stats);
  });

  it('Meadow time does not count', () => {
    const { coop, env, petId } = hatchedCoop(41);
    const home = homeSteps(coop, env, petId, 4);
    expect(home.coop.pets[petId]!.pet.coopAgeMs).toBe(48 * H);
    const resting = ok(movePet(home.coop, petId, 'meadow', env));
    env.advance(48 * H);
    const meadow = tick(resting, env);
    expect(grewIds(meadow.events)).toEqual([]);
    expect(meadow.coop.pets[petId]!.pet.stage).toBe('baby');
    expect(meadow.coop.pets[petId]!.pet.coopAgeMs).toBe(48 * H);
    const back = ok(movePet(meadow.coop, petId, 'coop', env));
    const again = homeSteps(back, env, petId, 2);
    expect(again.ticks.map((t) => grewIds(t.events))).toEqual([[], [petId]]);
    expect(again.coop.pets[petId]!.pet.stage).toBe('adult');
  });

  it('trip time counts', () => {
    const { coop, env, petId } = hatchedCoop(42);
    // A 3 h trip at once, then a 1.5 h trip after the first 12 h step.
    const first = startExpedition(coop, petId, 3, env);
    if (!first.ok) throw new Error(first.error);
    let c = first.coop;
    const ticks: Ticked[] = [];
    for (let i = 0; i < 6; i++) {
      env.advance(12 * H);
      const t = tick(c, env);
      ticks.push(t);
      c = ok(feedPet(t.coop, petId, BASIC_FOOD_ID, env));
      if (i === 0) {
        const second = startExpedition(c, petId, 2, env);
        if (!second.ok) throw new Error(second.error);
        c = second.coop;
      }
    }
    expect(ticks.map((t) => t.events.filter((e) => e.type === 'returned').length)).toEqual([1, 1, 0, 0, 0, 0]);
    expect(ticks.map((t) => grewIds(t.events))).toEqual([[], [], [], [], [], [petId]]);
    expect(ticks[5]!.coop.pets[petId]!.pet.coopAgeMs).toBe(ADULT);
  });

  it('a pet away on a trip grows on time', () => {
    const { coop, env, petId } = hatchedCoop(43);
    const home = homeSteps(coop, env, petId, 5);
    env.advance(11 * H);
    const fed = ok(feedPet(tick(home.coop, env).coop, petId, BASIC_FOOD_ID, env));
    const e = fed.pets[petId]!;
    const rested = { ...fed, pets: { ...fed.pets, [petId]: { ...e, life: { ...e.life, needs: { ...e.life.needs, energy: 100 } } } } };
    const trip = startExpedition(rested, petId, 3, env);
    if (!trip.ok) throw new Error(trip.error);
    env.advance(H);
    const t = tick(trip.coop, env);
    expect(grewIds(t.events)).toEqual([petId]);
    expect(t.coop.pets[petId]!.life.away).toBeDefined();
    expect(t.coop.pets[petId]!.pet.stage).toBe('adult');
  });

  it('a v0.1.0 pet with 100 h of Coop time grows on the first tick', () => {
    const save = migrate(structuredClone(saveV1));
    const ids = Object.keys(save.coop.pets).sort();
    const [old, young] = [ids[0]!, ids[1]!];
    const oldEntry = save.coop.pets[old]!;
    save.coop.pets[old] = { ...oldEntry, pet: { ...oldEntry.pet, coopAgeMs: 100 * H } };
    expect(save.coop.pets[young]!.pet.coopAgeMs).toBe(0);
    const env = testEnv(save.savedAt, 1);
    const r = tick(save.coop, env);
    expect(grewIds(r.events)).toEqual([old]);
    for (const [id, e] of Object.entries(r.coop.pets)) {
      expect(e.pet.stage).toBe(e.pet.coopAgeMs >= ADULT ? 'adult' : 'baby');
      expect(e.pet.stage).toBe(id === old ? 'adult' : 'baby');
    }
    const s = oldEntry.pet.stats;
    const b = TUNING.growStatBonus;
    expect(r.coop.pets[old]!.pet.stats).toEqual({ brawn: s.brawn + b, speed: s.speed + b, wits: s.wits + b, charm: s.charm + b });
  });

  it('grew events come in pet-ID order, whatever order the pets were stored in', () => {
    const save = migrate(structuredClone(saveV1));
    const ids = Object.keys(save.coop.pets).sort();
    const pets: CoopState['pets'] = {};
    for (const id of [...ids].reverse()) {
      const e = save.coop.pets[id]!;
      pets[id] = { ...e, pet: { ...e.pet, coopAgeMs: 100 * H } };
    }
    const r = tick({ ...save.coop, pets }, testEnv(save.savedAt, 1));
    expect(grewIds(r.events)).toEqual(ids);
    expect(r.events.filter((e) => e.type === 'grew')).toHaveLength(ids.length);
  });

  it('a copy adopted into the Meadow with 80 h of Coop time grows on the next tick', () => {
    const env = testEnv(T0, 44);
    let coop = ok(newCoop('Coop', env));
    for (let i = 0; i < 4; i++) coop = ok(adopt(coop, donor(500 + i, 'copy'), env));
    const p = donor(510, 'copy');
    const old = { ...p, pet: { ...p.pet, coopAgeMs: 80 * H } };
    const r = adopt(coop, old, env);
    if (!r.ok) throw new Error(r.error);
    expect(r.placed).toBe('meadow');
    expect(r.coop.pets[p.pet.id]!.pet.stage).toBe('baby');
    env.advance(MIN);
    const t = tick(r.coop, env);
    expect(grewIds(t.events)).toEqual([p.pet.id]);
    expect(t.coop.pets[p.pet.id]!.pet.stage).toBe('adult');
    expect(t.coop.pets[p.pet.id]!.life.place).toBe('meadow');
  });

  it('a clock that moves back after growth neither grows again nor undoes it', () => {
    const { coop, env, petId } = hatchedCoop(46);
    const home = homeSteps(coop, env, petId, 5);
    env.advance(12 * H);
    const grown = tick(home.coop, env);
    expect(grewIds(grown.events)).toEqual([petId]);
    const stats = grown.coop.pets[petId]!.pet.stats;
    const grownAt = env.now();
    env.advance(-H);
    expect(env.now()).toBe(grownAt - H);
    const back = tick(grown.coop, env);
    expect(grewIds(back.events)).toEqual([]);
    expect(back.coop.pets[petId]!.pet.stage).toBe('adult');
    expect(back.coop.pets[petId]!.pet.stats).toEqual(stats);
  });

  it('tick twice at the same now grows once', () => {
    const { coop, env, petId } = hatchedCoop(45);
    const home = homeSteps(coop, env, petId, 5);
    env.advance(12 * H);
    const once = tick(home.coop, env);
    expect(grewIds(once.events)).toEqual([petId]);
    const twice = tick(once.coop, env);
    expect(grewIds(twice.events)).toEqual([]);
    expect(twice.coop.pets[petId]).toEqual(once.coop.pets[petId]);
    // The stale-write retry re-runs the op on the coop it loaded, so it comes out the same.
    const retry = tick(home.coop, env);
    expect(retry.coop.pets[petId]).toEqual(once.coop.pets[petId]);
  });
});

describe('drift', () => {
  const H = 3_600_000;
  const ADULT = TUNING.babyToAdultMs;
  const ALOOF = 21;
  type Ticked = ReturnType<typeof tick>;
  const drifted = (events: Ticked['events']) => events.filter((e) => e.type === 'drifted');
  const coopIdOf = (i: number): string => (hash32('test-coop', i) >>> 0).toString(16).padStart(8, '0');

  /** The coop's pet made a fresh adult, with Coop time just past growing up and no drift record yet. */
  function asAdult(coop: CoopState, petId: PetId): CoopState {
    const e = coop.pets[petId]!;
    return { ...coop, pets: { ...coop.pets, [petId]: { ...e, pet: { ...e.pet, stage: 'adult', coopAgeMs: ADULT } } } };
  }

  /**
   * A grown adult that gets one pat every 24 h and nothing else: cared for, so it never runs away, but its bowl stays
   * empty and Fun is back at 0 within 2 h. `before[d]` is the coop going into day d's tick.
   */
  function emptyBowls(seed: number, days: number) {
    const { coop, env, petId } = hatchedCoop(seed);
    const first = tick(asAdult(coop, petId), env);
    expect(first.coop.pets[petId]!.life.drift).toEqual(freshDrift(ADULT));
    let c = first.coop;
    const before: CoopState[] = [];
    const ticks: Ticked[] = [];
    for (let d = 0; d < days; d++) {
      before.push(c);
      env.advance(DAY);
      const t = tick(c, env);
      ticks.push(t);
      c = ok(carePet(t.coop, petId, 'pat', env));
    }
    return { env, petId, before, ticks, traits: coop.pets[petId]!.pet.genes.traits };
  }

  it('days with empty bowls can make an adult aloof', () => {
    let found = false;
    for (let seed = 1; seed <= 30 && !found; seed++) {
      const run = emptyBowls(seed, 6);
      expect(run.ticks.every((t) => !t.events.some((e) => e.type === 'ran-away'))).toBe(true);
      const at = run.ticks.findIndex((t) => drifted(t.events).length > 0);
      if (at < 0) continue;
      found = true;
      // Day 0 starts with full needs, so the first neglected days are 1 and 2: the earliest roll is on day 2.
      expect(at).toBeGreaterThanOrEqual(2);
      const pet = run.ticks[at]!.coop.pets[run.petId]!;
      const slot = pet.pet.genes.traits.indexOf(ALOOF);
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(drifted(run.ticks[at]!.events)).toEqual([
        { type: 'drifted', petId: run.petId, from: run.traits[slot], to: ALOOF },
      ]);
      expect(pet.life.drift!.lastDriftAt).toBe(pet.pet.coopAgeMs);
      // drift adds {k 6, a from, b to}
      expect(pet.life.diary!.filter((d) => d.k === 6).map(({ k, a, b }) => ({ k, a, b }))).toEqual([{ k: 6, a: run.traits[slot], b: ALOOF }]);
      expect(run.ticks.flatMap((t) => drifted(t.events))).toHaveLength(1);
    }
    expect(found).toBe(true);
  });

  it('a retried or second-tab tick drifts the same way, whatever the env seed or a later now in the same day', () => {
    let checked = false;
    for (let seed = 1; seed <= 30 && !checked; seed++) {
      const run = emptyBowls(seed, 6);
      const at = run.ticks.findIndex((t) => drifted(t.events).length > 0);
      if (at < 0) continue;
      checked = true;
      const now = run.env.now() - (5 - at) * DAY;
      const a = tick(run.before[at]!, testEnv(now, 999));
      const b = tick(run.before[at]!, testEnv(now + 7 * H, 123_456));
      expect(drifted(a.events)).toEqual(drifted(run.ticks[at]!.events));
      expect(drifted(b.events)).toEqual(drifted(a.events));
      const [pa, pb] = [a.coop.pets[run.petId]!, b.coop.pets[run.petId]!];
      expect(pb.pet.genes).toEqual(pa.pet.genes);
      const judged = ({ neglectMs: _n, ...rest }: DriftRecord) => rest;
      expect(judged(pb.life.drift!)).toEqual(judged(pa.life.drift!));
    }
    expect(checked).toBe(true);
  });

  it('a Meadow adult never drifts', () => {
    const { coop, env, petId } = hatchedCoop(60);
    const first = tick(asAdult(coop, petId), env);
    let c = ok(movePet(first.coop, petId, 'meadow', env));
    for (let d = 0; d < 10; d++) {
      env.advance(DAY);
      const t = tick(c, env);
      expect(drifted(t.events)).toEqual([]);
      c = t.coop;
    }
    expect(c.pets[petId]!.life.drift).toEqual(freshDrift(ADULT));
  });

  it('growing up creates the record on the same tick', () => {
    const { coop, env, petId } = hatchedCoop(61);
    let c = coop;
    for (let i = 0; i < 6; i++) {
      env.advance(12 * H);
      const t = tick(c, env);
      const e = t.coop.pets[petId]!;
      const grew = t.events.some((ev) => ev.type === 'grew');
      expect(e.life.drift === undefined).toBe(e.pet.stage === 'baby');
      if (grew) expect(e.life.drift).toEqual(freshDrift(ADULT));
      c = ok(feedPet(t.coop, petId, BASIC_FOOD_ID, env));
    }
    expect(c.pets[petId]!.pet.stage).toBe('adult');
  });

  /** save.v1.json's two pets, brought up to its savedAt, with `over` applied to each (keyed by sorted position). */
  function savedPair(over: [(e: PetEntry) => PetEntry, (e: PetEntry) => PetEntry]) {
    const save = migrate(structuredClone(saveV1));
    const ids = Object.keys(save.coop.pets).sort();
    const pets: CoopState['pets'] = {};
    // Stored in reverse order, so insertion order is not pet-ID order.
    for (const [k, id] of [...ids.entries()].reverse()) {
      const e = save.coop.pets[id]!;
      const at = { ...e, life: { ...e.life, updatedAt: save.savedAt, lastCareAt: save.savedAt } };
      pets[id] = over[k]!(at);
    }
    return { coop: { ...save.coop, pets }, ids, now: save.savedAt };
  }

  /** An adult whose second neglected day closes on the next tick, so it rolls for aloof. */
  const aboutToRoll = (e: PetEntry): PetEntry => ({
    pet: { ...e.pet, stage: 'adult', coopAgeMs: ADULT + 2 * DAY },
    life: {
      ...e.life,
      drift: { ...freshDrift(ADULT + DAY), neglectMs: DAY, neglectDays: 1 },
    },
  });
  const dueToGrow = (e: PetEntry): PetEntry => ({ ...e, pet: { ...e.pet, coopAgeMs: 100 * H } });

  it('every grew event comes before every drifted event, each in pet-ID order', () => {
    const { coop, ids, now } = savedPair([aboutToRoll, dueToGrow]);
    let found = false;
    for (let i = 0; i < 40 && !found; i++) {
      const r = tick({ ...coop, coopId: coopIdOf(i) }, testEnv(now, 1));
      const ev = r.events.filter((e) => e.type === 'grew' || e.type === 'drifted');
      if (drifted(ev).length === 0) continue;
      found = true;
      expect(ev.map((e) => [e.type, e.petId])).toEqual([['grew', ids[1]], ['drifted', ids[0]]]);
      // The pet that just grew gets a fresh record, so it cannot drift on the same tick.
      expect(r.coop.pets[ids[1]!]!.life.drift).toEqual(freshDrift(100 * H));
    }
    expect(found).toBe(true);
  });

  it('drifted events come in pet-ID order, whatever order the pets were stored in', () => {
    const { coop, ids, now } = savedPair([aboutToRoll, aboutToRoll]);
    let found = false;
    for (let i = 0; i < 80 && !found; i++) {
      const r = tick({ ...coop, coopId: coopIdOf(i) }, testEnv(now, 1));
      if (drifted(r.events).length < 2) continue;
      found = true;
      expect(drifted(r.events).map((e) => e.petId)).toEqual(ids);
    }
    expect(found).toBe(true);
  });
});

/** `coop` with today's goals set by hand, and the progress of one goal. */
const goalsAt = (coop: CoopState, now: number, ids: number[]): CoopState => ({ ...coop, goals: { day: Math.floor(now / 86_400_000), items: ids.map((id) => ({ id, n: 0 })) } });
const goalN = (coop: CoopState, id: number): number | undefined => coop.goals?.items.find((i) => i.id === id)?.n;

describe('daily goal hooks', () => {
  it('a eaten feed counts, a refused feed does not', () => {
    const { coop, env, petId } = hatchedCoop(3);
    const hungry = { ...coop.pets[petId]!, life: { ...coop.pets[petId]!.life, needs: { hunger: 10, fun: 50, energy: 80 }, updatedAt: env.now() } };
    const c = goalsAt({ ...coop, pets: { [petId]: hungry } }, env.now(), [3, 4, 6]);
    const fed = carePetOk(feedPet(c, petId, BASIC_FOOD_ID, env));
    expect(fed.reaction === 'yum' || fed.reaction === 'love').toBe(true);
    expect(goalN(fed.coop, 3)).toBe(1);
    const full = { ...hungry, life: { ...hungry.life, needs: { hunger: 100, fun: 50, energy: 80 } } };
    const r = carePetOk(feedPet(goalsAt({ ...coop, pets: { [petId]: full } }, env.now(), [3, 4, 6]), petId, BASIC_FOOD_ID, env));
    expect(r.reaction).toBe('full');
    expect(goalN(r.coop, 3)).toBe(0);
  });

  it('a pat off cooldown counts, a pat on cooldown does not', () => {
    const { coop, env, petId } = hatchedCoop(3);
    const c = goalsAt(coop, env.now(), [3, 4, 6]);
    const first = carePetOk(carePet(c, petId, 'pat', env));
    expect(goalN(first.coop, 4)).toBe(1);
    const again = carePetOk(carePet(first.coop, petId, 'pat', env));
    expect(goalN(again.coop, 4)).toBe(1);
  });

  it('a ball that was played counts, a too-tired ball does not', () => {
    const { coop, env, petId } = hatchedCoop(3);
    const life = { ...coop.pets[petId]!.life, needs: { hunger: 80, fun: 20, energy: 90 }, updatedAt: env.now() };
    const c = goalsAt({ ...coop, pets: { [petId]: { ...coop.pets[petId]!, life } } }, env.now(), [3, 5, 6]);
    expect(goalN(carePetOk(carePet(c, petId, 'ball', env)).coop, 5)).toBe(1);
    const tired = goalsAt({ ...coop, pets: { [petId]: { ...coop.pets[petId]!, life: { ...life, needs: { hunger: 80, fun: 20, energy: 0 } } } } }, env.now(), [3, 5, 6]);
    const r = carePetOk(carePet(tired, petId, 'ball', env));
    expect(r.reaction).toBe('too-tired');
    expect(goalN(r.coop, 5)).toBe(0);
  });

  it('a rest does not touch goals', () => {
    const { coop, env, petId } = hatchedCoop(3);
    expect(carePetOk(carePet(coop, petId, 'rest', env)).coop.goals).toBeUndefined();
  });
});

function carePetOk<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(r.error);
  return r as Extract<OpResult<T>, { ok: true }>;
}

describe('diary hooks', () => {
  it('hatching a starter egg gives the new pet diary [{k 1, a 1}] and no started entry', () => {
    const { coop, env, petId } = hatchedCoop(2);
    expect(coop.pets[petId]!.life.diary).toEqual([{ at: env.now(), k: 1, a: 1 }]);
    env.advance(MIN);
    expect(tick(coop, env).coop.pets[petId]!.life.diary).toEqual([{ at: coop.pets[petId]!.life.diary![0]!.at, k: 1, a: 1 }]);
  });

  it('hatching an egg from a friend gives the new pet diary [{k 1, a 3}]', () => {
    const { coop, env } = hatchedCoop(7);
    const r = adopt(coop, donor(301, 'egg'), env);
    if (!r.ok) throw new Error(r.error);
    env.advance(TUNING.hatchMs);
    const t = tick(r.coop, env).coop;
    const fresh = Object.values(t.pets).find((e) => e.pet.origin.how === 'egg')!;
    expect(fresh.life.diary).toEqual([{ at: env.now(), k: 1, a: 3 }]);
  });

  it('a hook on a diary-less pet before its first tick still gets the backfill at tick', () => {
    const { coop, env, petId } = hatchedCoop(10);
    const e = coop.pets[petId]!;
    const { diary: _d, ...life } = e.life;
    const bonded = addBond({ ...e, life }, 5, env.now() + 1).entry;
    bonded.life.diary = [{ at: env.now(), k: 7, a: 2 }];
    env.advance(MIN);
    const t = tick({ ...coop, pets: { [petId]: bonded } }, env).coop.pets[petId]!;
    expect(t.life.diary!.map((d) => d.k).sort((a, b) => a - b)).toEqual([1, 7, 14]);
  });

  it('restoredCoop(c, t) on a pet with no diary backfills first, then adds moved last', () => {
    const { coop } = hatchedCoop(9);
    const stripped: CoopState = { ...coop, pets: Object.fromEntries(Object.entries(coop.pets).map(([id, e]) => { const { diary: _d, ...life } = e.life; return [id, { ...e, life }]; })) };
    const moved = restoredCoop(stripped, T0 + 5 * DAY);
    for (const e of Object.values(moved.pets)) expect(e.life.diary!.map((d) => d.k)).toEqual([1, 14, 13]);
  });

  it('restoredCoop(c, t) adds {k 13} to every pet; restoredCoop(c) adds nothing', () => {
    const { coop } = hatchedCoop(8);
    const before = Object.values(coop.pets).map((e) => e.life.diary);
    expect(Object.values(restoredCoop(coop).pets).map((e) => e.life.diary)).toEqual(before);
    const moved = restoredCoop(coop, T0 + 5 * DAY);
    for (const e of Object.values(moved.pets)) expect(e.life.diary!.at(-1)).toEqual({ at: T0 + 5 * DAY, k: 13 });
    expect(Object.values(coop.pets).map((e) => e.life.diary)).toEqual(before);
  });
});
