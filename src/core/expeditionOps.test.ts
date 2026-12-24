import { describe, expect, it } from 'vitest';
import saveV1 from '../../tests/fixtures/save.v1.json';
import { BASIC_FOOD_ID, DISHES, TEAM_LINES, TUNING, fillStory, getSeason } from '../data';
import { createRng } from './rng';
import { seasonNow } from './season';
import { migrate } from '../store/save';
import { carePet, coopCount, feedPet, makeShare, movePet, newCoop, renamePet, restoredCoop, tick } from './coop';
import type { CoopEvent } from './coop';
import { testEnv } from './env';
import { hideoutOf } from './expedition';
import { decideDue, decideEncounter, finishExpedition, planExpedition } from './expeditionPlan';
import {
  canExplore, checkRunaways, chooseEncounter, markReportSeen, petStatus, settleReturns, startExpedition, startSearch, unseenReports,
} from './expeditionOps';
import { runawayGraceMs } from './bond';
import { startTeamTrip } from './expeditionOps';
import { codeKey } from './giftOps';
import type { TeamPayload } from './sharecode';
import { hash32 } from './hash';
import { decodeShareCode } from './sharecode';
import { canSpar } from './sparOps';
import type { Choice, CoopState, Egg, Expedition, OpResult, Pet, PetId, PetLife } from './types';

const T0 = Date.UTC(2026, 11, 2, 10, 0, 0);
const MIN = 60_000;
const H = 3_600_000;
const DAY = 86_400_000;
const RUN = TUNING.runawayAfterMs;
const WOODS = 1;
const PEAKS = 3;
const BRAVE = 3; // immune to fears on expeditions; no need multipliers
const SHY = 4; // no expedition effect; no need multipliers
const FEAR_WATER = 5; // a Sunken Shore hazard only

type Env = ReturnType<typeof testEnv>;

function ok<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r as Extract<OpResult<T>, { ok: true }>;
}

const lifeOf = (coop: CoopState, id: PetId): PetLife => coop.pets[id]!.life;

/** `coop` with one pet's life fields changed. */
function patchLife(coop: CoopState, id: PetId, life: Partial<PetLife>): CoopState {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, life: { ...e.life, ...life } } } };
}

function patchPet(coop: CoopState, id: PetId, pet: Partial<Pet>): CoopState {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, pet: { ...e.pet, ...pet } } } };
}

/** Full needs at `now`, without touching lastCareAt (so the runaway clock is unchanged). */
const rested = (coop: CoopState, id: PetId, now: number): CoopState =>
  patchLife(coop, id, { needs: { hunger: 100, fun: 100, energy: 100 }, updatedAt: now, sleeping: false });

/**
 * A coop whose starter egg hatched at `hatchedAt`; that tick also arms the runaway clock. The pet is made Brave and
 * Shy (no need multipliers, never meets its fear) so trips always run their full length.
 */
function setup(seed = 1): { coop: CoopState; env: Env; petId: PetId; hatchedAt: number } {
  const env = testEnv(T0, seed);
  const start = ok(newCoop('Moon barn', env)).coop;
  env.advance(TUNING.hatchMs);
  const hatched = tick(start, env).coop;
  const petId = Object.keys(hatched.pets)[0]!;
  const genes = { ...hatched.pets[petId]!.pet.genes, traits: [BRAVE, SHY] as [number, number], fear: FEAR_WATER };
  return { coop: patchPet(hatched, petId, { genes }), env, petId, hatchedAt: env.now() };
}

function go(coop: CoopState, env: Env, id: PetId, placeId: number): { coop: CoopState; exp: Expedition } {
  const r = ok(startExpedition(coop, id, placeId, env));
  return { coop: r.coop, exp: lifeOf(r.coop, id).away! };
}

/** Move the env clock to exactly `at`. */
const to = (env: Env, at: number): void => env.advance(at - env.now());

const typesOf = (events: CoopEvent[]): string[] => events.map((e) => e.type);
/** Event types without the daily treat, which any tick that crosses midnight also gives. */
const tripTypes = (events: CoopEvent[]): string[] => typesOf(events).filter((t) => t !== 'treat');

function basketEgg(n: number, over: Partial<Egg> = {}): Egg {
  return {
    id: n.toString(16).padStart(12, '0'), speciesId: 1, parents: [], hatchSeed: n,
    origin: { coopId: 'c0ffee00', coopName: 'Elsewhere', how: 'egg' }, incubating: false, arrivedAt: T0, ...over,
  };
}

describe('canExplore', () => {
  it('returns each refusal reason', () => {
    const { coop, petId, env } = setup();
    const now = env.now();
    expect(canExplore(coop, petId, now)).toEqual({ ok: true });
    expect(canExplore(coop, 'ffffffffffff', now)).toEqual({ ok: false, reason: 'no-pet' });
    expect(canExplore(patchLife(coop, petId, { place: 'meadow' }), petId, now)).toEqual({ ok: false, reason: 'in-meadow' });
    expect(canExplore(patchLife(coop, petId, { ranAwayAt: now }), petId, now)).toEqual({ ok: false, reason: 'ran-away' });
    expect(canExplore(go(coop, env, petId, WOODS).coop, petId, now)).toEqual({ ok: false, reason: 'away' });
    expect(canExplore(patchLife(coop, petId, { sleeping: true }), petId, now)).toEqual({ ok: false, reason: 'asleep' });
    const energy = (e: number) => patchLife(coop, petId, { needs: { hunger: 100, fun: 100, energy: e } });
    expect(canExplore(energy(29), petId, now)).toEqual({ ok: false, reason: 'tired' });
    expect(canExplore(energy(TUNING.expMinEnergy), petId, now)).toEqual({ ok: true });
  });

  it('checks energy after advancing to now', () => {
    const { coop, petId, env } = setup();
    // Energy 100 falls 4 per hour: below 30 after 17.5 hours.
    expect(canExplore(coop, petId, env.now() + 17 * H)).toEqual({ ok: true });
    expect(canExplore(coop, petId, env.now() + 18 * H)).toEqual({ ok: false, reason: 'tired' });
  });
});

describe('startExpedition', () => {
  it('startExpedition sets away and lastCareAt, and keeps the coop slot', () => {
    const { coop, env, petId } = setup();
    env.advance(MIN);
    const before = coopCount(coop);
    const r = ok(startExpedition(patchLife(coop, petId, { sleeping: false }), petId, WOODS, env));
    const life = lifeOf(r.coop, petId);
    const away = life.away!;
    expect(away.id).toBe(r.expeditionId);
    expect(away.kind).toBe('explore');
    expect(away.placeId).toBe(WOODS);
    expect(away.startedAt).toBe(env.now());
    expect(away).toEqual(planExpedition({
      id: r.expeditionId, placeId: WOODS, pet: r.coop.pets[petId]!.pet, startedAt: env.now(), seed: away.seed, canFindEgg: true, bond: 0,
      season: seasonNow(r.coop.settings, env.now()).id,
    }));
    expect(life.lastCareAt).toBe(env.now());
    expect(life.updatedAt).toBe(env.now());
    expect(life.sleeping).toBe(false);
    expect(life.place).toBe('coop');
    expect(coopCount(r.coop)).toBe(before);
    expect(petStatus(r.coop.pets[petId]!)).toBe('away');
  });

  it('snapshots the pet Bond on the trip and plans every encounter', () => {
    const { coop, env, petId } = setup();
    const bonded = patchLife(coop, petId, { bond: { value: 60, day: 0, gained: 0 } });
    const { exp } = go(bonded, env, petId, WOODS);
    expect(exp.bondAtStart).toBe(60);
    expect(exp.encounters).toHaveLength(2);
  });

  it('an unknown place is no-place', () => {
    const { coop, env, petId } = setup();
    expect(startExpedition(coop, petId, 99, env)).toEqual({ ok: false, error: 'no-place' });
    expect(startExpedition(coop, petId, 0, env)).toEqual({ ok: false, error: 'no-place' });
  });

  it('refuses with the canExplore reason', () => {
    const { coop, env, petId } = setup();
    expect(startExpedition(coop, 'ffffffffffff', WOODS, env)).toEqual({ ok: false, error: 'no-pet' });
    const tired = patchLife(coop, petId, { needs: { hunger: 100, fun: 100, energy: 29 } });
    expect(startExpedition(tired, petId, WOODS, env)).toEqual({ ok: false, error: 'tired' });
  });

  it('a pet with unknown content ids is refused instead of throwing', () => {
    const { coop, env, petId } = setup();
    const odd = patchPet(coop, petId, { genes: { ...coop.pets[petId]!.pet.genes, fear: 0 } });
    expect(startExpedition(odd, petId, WOODS, env)).toEqual({ ok: false, error: 'unknown-content' });
  });
});

describe('an away pet', () => {
  it('feed, care, spar and move refuse an away pet', () => {
    const { coop: c0, env, petId } = setup();
    const { coop } = go(c0, env, petId, PEAKS);
    expect(feedPet(coop, petId, BASIC_FOOD_ID, env)).toEqual({ ok: false, error: 'away' });
    expect(carePet(coop, petId, 'pat', env)).toEqual({ ok: false, error: 'away' });
    expect(carePet(coop, petId, 'rest', env)).toEqual({ ok: false, error: 'away' });
    expect(canSpar(coop, petId, env.now())).toEqual({ ok: false, reason: 'away' });
    expect(movePet(coop, petId, 'meadow', env)).toEqual({ ok: false, error: 'away' });
    // The guard comes before the "already there" early return.
    expect(movePet(coop, petId, 'coop', env)).toEqual({ ok: false, error: 'away' });
  });

  it('rename and makeShare still work while away', () => {
    const { coop: c0, env, petId } = setup();
    const { coop } = go(c0, env, petId, PEAKS);
    const renamed = ok(renamePet(coop, petId, 'Rover')).coop;
    expect(renamed.pets[petId]!.pet.name).toBe('Rover');
    expect(lifeOf(renamed, petId).away).toBeDefined();
    env.advance(H);
    const { code } = makeShare(renamed, petId, 'copy', env);
    const d = decodeShareCode(code);
    expect(d.ok && d.payload.pet.name).toBe('Rover');
  });

  it('needs drain at half rate while away', () => {
    const { coop: c0, env, petId } = setup();
    const { coop, exp } = go(c0, env, petId, PEAKS);
    expect(exp.endsAt - exp.startedAt).toBe(3 * H);
    env.advance(2 * H);
    const life = lifeOf(tick(coop, env).coop, petId);
    expect(life.away).toBeDefined();
    expect(life.needs.hunger).toBeCloseTo(100 - 6 * 0.5 * 2);
    expect(life.needs.fun).toBeCloseTo(100 - 5 * 0.5 * 2);
    expect(life.needs.energy).toBeCloseTo(100 - 4 * 0.5 * 2);
  });
});

describe('returns', () => {
  it('the pet returns at endsAt with loot', () => {
    const { coop: c0, env, petId } = setup();
    const { coop, exp: planned } = go(c0, env, petId, PEAKS);
    // The trip as it settles: every encounter decided with no choice, then its finish.
    const exp = finishExpedition(decideDue(planned, planned.endsAt));
    to(env, exp.endsAt + MIN);
    const { coop: after, events } = tick(coop, env);
    const life = lifeOf(after, petId);
    expect('away' in life).toBe(false);
    expect(life.lastCareAt).toBe(exp.endsAt);
    // Fun: 100 − 5 × 0.5 × 3 = 92.5 at endsAt, +20 capped at 100, then one minute at the normal rate.
    expect(life.needs.fun).toBeCloseTo(100 - 5 / 60);
    // Hunger: half rate for the 3 hours, normal rate for the last minute.
    expect(life.needs.hunger).toBeCloseTo(100 - 6 * 0.5 * 3 - 6 / 60);
    expect(Object.keys(exp.loot.foods).length).toBeGreaterThan(0);
    const ids = new Set([...Object.keys(coop.inventory), ...Object.keys(exp.loot.foods)].map(Number));
    for (const id of ids) expect(after.inventory[id] ?? 0).toBe((coop.inventory[id] ?? 0) + (exp.loot.foods[id] ?? 0));
    if (exp.loot.trinketId !== undefined) expect(after.trinkets).toEqual({ [exp.loot.trinketId]: 1 });
    else expect(after.trinkets).toEqual({});
    const reports = unseenReports(after);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toEqual({ ...exp, petId, petName: coop.pets[petId]!.pet.name, seen: false });
    expect(events).toContainEqual({ type: 'returned', petId, reportId: exp.id, kind: 'explore' });
    expect(petStatus(after.pets[petId]!)).toBe('home');
  });

  it('settleReturns leaves a pet whose trip is not over', () => {
    const { coop: c0, env, petId } = setup();
    const { coop, exp } = go(c0, env, petId, WOODS);
    expect(settleReturns(coop, exp.startedAt + exp.encounters![0]!.closesAt - 1, env).coop).toBe(coop);
    const r = settleReturns(coop, exp.endsAt - 1, env);
    expect(r.events).toEqual([]);
    expect(lifeOf(r.coop, petId).away).toEqual(decideDue(exp, exp.endsAt - 1));
    // Only the trip changed: the rest of the coop and the pet's other life fields are as they were.
    const { pets: _p, ...rest } = r.coop;
    const { pets: _q, ...restBefore } = coop;
    expect(rest).toEqual(restBefore);
    expect(r.coop.pets[petId]!.pet).toBe(coop.pets[petId]!.pet);
    expect({ ...lifeOf(r.coop, petId), away: undefined }).toEqual({ ...lifeOf(coop, petId), away: undefined });
    const done = settleReturns(coop, exp.endsAt, env);
    expect(typesOf(done.events)).toEqual(['returned']);
  });

  it('tick twice gives one return', () => {
    const { coop: c0, env, petId } = setup();
    const { coop, exp } = go(c0, env, petId, PEAKS);
    to(env, exp.endsAt + MIN);
    const once = tick(coop, env);
    const twice = tick(once.coop, env);
    expect(twice.events).toEqual([]);
    expect(twice.coop.inventory).toEqual(once.coop.inventory);
    expect(twice.coop.trinkets).toEqual(once.coop.trinkets);
    expect(twice.coop.reports).toHaveLength(1);
  });

  it('a backward clock never returns early', () => {
    const { coop: c0, env, petId } = setup();
    const T = env.now();
    const { coop, exp } = go(c0, env, petId, WOODS);
    expect(exp.endsAt).toBe(T + 15 * MIN);
    to(env, T + 10 * MIN);
    let c = tick(coop, env).coop;
    to(env, T + 5 * MIN);
    const back = tick(c, env);
    c = back.coop;
    // Encounters closed by 10 min were decided then; endsAt is unchanged.
    expect(lifeOf(c, petId).away).toEqual(decideDue(exp, T + 10 * MIN));
    expect(lifeOf(c, petId).away!.endsAt).toBe(exp.endsAt);
    expect(c.reports ?? []).toEqual([]);
    expect(back.events).toEqual([]);
    to(env, T + 16 * MIN);
    const r = tick(c, env);
    expect(lifeOf(r.coop, petId).away).toBeUndefined();
    expect(lifeOf(r.coop, petId).lastCareAt).toBe(exp.endsAt);
    expect(typesOf(r.events)).toEqual(['returned']);
  });

  it('an expedition egg lands in the basket when the incubator is full, and carries foundIn', () => {
    let found: { coop: CoopState; env: Env; petId: PetId; exp: Expedition } | undefined;
    for (let seed = 1; seed <= 200 && !found; seed++) {
      const s = setup(seed);
      const full = { ...s.coop, eggs: [1, 2].map((n) => basketEgg(n, { incubating: true, hatchAt: T0 + 100 * DAY })) };
      const g = go(full, s.env, s.petId, PEAKS);
      if (g.exp.loot.eggSpeciesId !== undefined) found = { ...s, ...g };
    }
    if (!found) throw new Error('no seed gave an egg');
    const { env, coop, exp } = found;
    to(env, exp.endsAt);
    const after = tick(coop, env).coop;
    expect(after.eggs).toHaveLength(3);
    expect(after.eggs[2]).toEqual({
      id: exp.id, speciesId: exp.loot.eggSpeciesId, parents: [], hatchSeed: hash32('exp-egg', exp.seed),
      origin: { coopId: coop.coopId, coopName: coop.coopName, how: 'hatched' }, incubating: false, arrivedAt: exp.endsAt,
      foundIn: PEAKS,
    });
  });

  it('an expedition egg starts incubating in the same tick when there is room', () => {
    let found: { coop: CoopState; env: Env; exp: Expedition } | undefined;
    for (let seed = 1; seed <= 200 && !found; seed++) {
      const s = setup(seed);
      const g = go(s.coop, s.env, s.petId, PEAKS);
      if (g.exp.loot.eggSpeciesId !== undefined) found = { env: s.env, ...g };
    }
    if (!found) throw new Error('no seed gave an egg');
    to(found.env, found.exp.endsAt + MIN);
    const egg = tick(found.coop, found.env).coop.eggs.find((e) => e.id === found.exp.id)!;
    expect(egg.incubating).toBe(true);
    expect(egg.hatchAt).toBe(found.env.now() + TUNING.hatchMs);
  });

  it('no egg is rolled when the coop already has 8 eggs', () => {
    let eggsWithRoom = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = setup(seed);
      const full = { ...s.coop, eggs: Array.from({ length: TUNING.expEggCap }, (_, i) => basketEgg(i + 1)) };
      const { exp, coop } = go(full, s.env, s.petId, PEAKS);
      const pet = coop.pets[s.petId]!.pet;
      const args = { id: exp.id, placeId: PEAKS, pet, startedAt: exp.startedAt, seed: exp.seed, bond: 0,
        season: seasonNow(coop.settings, exp.startedAt).id };
      expect(exp).toEqual(planExpedition({ ...args, canFindEgg: false }));
      expect(exp.loot.eggSpeciesId).toBeUndefined();
      if (planExpedition({ ...args, canFindEgg: true }).loot.eggSpeciesId !== undefined) eggsWithRoom++;
    }
    expect(eggsWithRoom).toBeGreaterThan(0); // the same trips would have found eggs with room
  });

  it('a full basket at return leaves the egg behind and says so in the report', () => {
    let found: { env: Env; coop: CoopState; exp: Expedition; petId: PetId } | undefined;
    for (let seed = 1; seed <= 40 && !found; seed++) {
      const s = setup(seed);
      const g = go(s.coop, s.env, s.petId, PEAKS);
      if (g.exp.loot.eggSpeciesId !== undefined) found = { env: s.env, petId: s.petId, ...g };
    }
    if (!found) throw new Error('no seed gave an egg');
    // Other pets brought eggs home while this one was away.
    const full = { ...found.coop, eggs: Array.from({ length: TUNING.expEggCap }, (_, i) => basketEgg(i + 1)) };
    const r = settleReturns(full, found.exp.endsAt, found.env);
    expect(r.coop.eggs).toHaveLength(TUNING.expEggCap);
    expect(r.coop.eggs.some((e) => e.id === found!.exp.id)).toBe(false);
    const report = r.coop.reports!.find((x) => x.id === found!.exp.id)!;
    expect(report.eggSkipped).toBe(true);
    expect(report.loot.eggSpeciesId).toBeUndefined();
    expect(typesOf(r.events)).toEqual(['returned']);
    // With room, the egg is kept and nothing is flagged.
    const roomy = settleReturns(found.coop, found.exp.endsAt, found.env);
    expect(roomy.coop.eggs.some((e) => e.id === found!.exp.id)).toBe(true);
    expect(roomy.coop.reports![0]!.eggSkipped).toBeUndefined();
  });

  it('reports keep the last 20', () => {
    const s = setup();
    let coop = s.coop;
    const ids: string[] = [];
    for (let i = 0; i < TUNING.reportsMax + 1; i++) {
      const g = go(rested(coop, s.petId, s.env.now()), s.env, s.petId, WOODS);
      ids.push(g.exp.id);
      to(s.env, g.exp.endsAt);
      coop = tick(g.coop, s.env).coop;
    }
    expect(coop.reports!.map((r) => r.id)).toEqual(ids.slice(1));
  });

  it('markReportSeen flips seen; unseenReports is oldest first; an unknown ID is no-report', () => {
    const s = setup();
    let coop = s.coop;
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const g = go(rested(coop, s.petId, s.env.now()), s.env, s.petId, WOODS);
      ids.push(g.exp.id);
      to(s.env, g.exp.endsAt);
      coop = tick(g.coop, s.env).coop;
    }
    expect(unseenReports(coop).map((r) => r.id)).toEqual(ids);
    const seen = ok(markReportSeen(coop, ids[0]!)).coop;
    expect(seen.reports!.find((r) => r.id === ids[0])!.seen).toBe(true);
    expect(unseenReports(seen).map((r) => r.id)).toEqual([ids[1]]);
    expect(markReportSeen(coop, 'nope')).toEqual({ ok: false, error: 'no-report' });
  });
});

describe('restoring a backup', () => {
  it('a backup 10 days stale does not run every pet away on the next tick', () => {
    const { coop, env, petId, hatchedAt } = setup();
    const stale = patchLife(coop, petId, { lastCareAt: hatchedAt });
    expect(stale.runawayArmedAt).toBe(hatchedAt);
    to(env, hatchedAt + 10 * DAY);
    // Without the helper the old clock stands and the pet is long overdue.
    expect(typesOf(tick(stale, env).events)).toContain('ran-away');
    const restored = restoredCoop(stale);
    expect('runawayArmedAt' in restored).toBe(false);
    const r = tick(restored, env);
    expect(typesOf(r.events)).not.toContain('ran-away');
    expect(r.coop.runawayArmedAt).toBe(env.now());
    to(env, env.now() + RUN + MIN);
    expect(typesOf(tick(r.coop, env).events)).toContain('ran-away');
  });
});

describe('runaways', () => {
  it('a runaway cannot be shared', () => {
    const { coop, env, petId } = setup();
    expect(() => makeShare(patchLife(coop, petId, { ranAwayAt: env.now() }), petId, 'copy', env)).toThrow(/ran away/);
    expect(() => makeShare(coop, petId, 'copy', env)).not.toThrow();
  });

  it('a pet runs away 72 h after its last care', () => {
    const { coop, env, petId, hatchedAt } = setup();
    expect(coop.runawayArmedAt).toBe(hatchedAt);
    const care = lifeOf(coop, petId).lastCareAt;
    expect(care).toBe(hatchedAt);
    to(env, care + RUN - 1);
    const before = tick(coop, env);
    expect(typesOf(before.events)).not.toContain('ran-away');
    expect(lifeOf(before.coop, petId).ranAwayAt).toBeUndefined();
    to(env, care + RUN + MIN);
    const r = tick(before.coop, env);
    expect(r.events).toContainEqual({ type: 'ran-away', petId });
    expect(lifeOf(r.coop, petId).ranAwayAt).toBe(care + RUN);
    expect(petStatus(r.coop.pets[petId]!)).toBe('ran-away');
    const frozen = r.coop.pets[petId]!;
    env.advance(5 * DAY);
    const later = tick(r.coop, env).coop.pets[petId]!;
    expect(later.life.needs).toEqual(frozen.life.needs);
    expect(later.pet.careScore).toBe(frozen.pet.careScore);
    expect(later.pet.coopAgeMs).toBe(frozen.pet.coopAgeMs);
  });

  it('Bond 100 adds the grace: no runaway at 72 h + 1 min, runs at 120 h + 1 min', () => {
    const { coop, env, petId, hatchedAt } = setup();
    const bonded = patchLife(coop, petId, { bond: { value: 100, day: 0, gained: 0 } });
    to(env, hatchedAt + RUN + MIN);
    const r = tick(bonded, env);
    expect(lifeOf(r.coop, petId).ranAwayAt).toBeUndefined();
    to(env, hatchedAt + 120 * H + MIN);
    expect(lifeOf(tick(r.coop, env).coop, petId).ranAwayAt).toBe(hatchedAt + RUN + TUNING.bondRunawayGraceMaxMs);
  });

  it('Bond 0 runs away at 72 h + 1 min as before', () => {
    const { coop, env, petId, hatchedAt } = setup();
    to(env, hatchedAt + RUN + MIN);
    expect(lifeOf(tick(coop, env).coop, petId).ranAwayAt).toBe(hatchedAt + RUN);
  });

  it('care resets the clock', () => {
    const { coop: c0, env, petId, hatchedAt } = setup();
    to(env, hatchedAt + 48 * H);
    const fed = ok(feedPet(c0, petId, BASIC_FOOD_ID, env)).coop;
    expect(lifeOf(fed, petId).lastCareAt).toBe(hatchedAt + 48 * H);
    to(env, hatchedAt + RUN + MIN);
    const r = tick(fed, env);
    expect(lifeOf(r.coop, petId).ranAwayAt).toBeUndefined();
    to(env, hatchedAt + 120 * H + runawayGraceMs(1) + MIN);
    expect(lifeOf(tick(r.coop, env).coop, petId).ranAwayAt).toBe(hatchedAt + 48 * H + RUN + runawayGraceMs(1)); // the feed gave 1 Bond
  });

  it('the first M2 tick arms the clock', () => {
    const save = migrate(structuredClone(saveV1));
    expect(save.coop.runawayArmedAt).toBeUndefined();
    const now = save.savedAt + 30 * DAY;
    const env = testEnv(now, 1);
    const first = tick(save.coop, env);
    expect(typesOf(first.events)).not.toContain('ran-away');
    expect(first.coop.runawayArmedAt).toBe(now);
    for (const e of Object.values(first.coop.pets)) expect(e.life.ranAwayAt).toBeUndefined();

    // Send one pet to the Meadow (not care), then wait out the clock.
    const resting = Object.keys(first.coop.pets)[0]!;
    const c = ok(movePet(first.coop, resting, 'meadow', env)).coop;
    env.advance(RUN + MIN);
    const second = tick(c, env);
    const coopPets = Object.values(second.coop.pets).filter((e) => e.life.place === 'coop');
    expect(coopPets.length).toBeGreaterThan(0);
    for (const e of coopPets) expect(e.life.ranAwayAt).toBe(now + RUN);
    expect(typesOf(second.events).filter((t) => t === 'ran-away')).toHaveLength(coopPets.length);
    expect(lifeOf(second.coop, resting).place).toBe('meadow');
    expect(lifeOf(second.coop, resting).ranAwayAt).toBeUndefined();
  });

  it('checkRunaways keeps an armed clock and stores an absent one', () => {
    const { coop, petId, hatchedAt } = setup();
    expect(checkRunaways(coop, hatchedAt + 10 * DAY).coop.runawayArmedAt).toBe(hatchedAt);
    const { runawayArmedAt: _, ...unarmed } = coop;
    const r = checkRunaways(unarmed, hatchedAt + 10 * DAY);
    expect(r.coop.runawayArmedAt).toBe(hatchedAt + 10 * DAY);
    expect(r.events).toEqual([]);
    expect(lifeOf(r.coop, petId).ranAwayAt).toBeUndefined();
  });

  it('the runaway clock pauses while away', () => {
    const { coop: c0, env, petId, hatchedAt } = setup();
    to(env, hatchedAt + 70 * H);
    const { coop, exp } = go(rested(c0, petId, env.now()), env, petId, PEAKS);
    expect(exp.endsAt).toBe(hatchedAt + 73 * H);
    to(env, hatchedAt + RUN + MIN); // past the old deadline, mid-trip
    let c = tick(coop, env).coop;
    expect(lifeOf(c, petId).ranAwayAt).toBeUndefined();
    expect(lifeOf(c, petId).away).toBeDefined();
    to(env, exp.endsAt + RUN - 1);
    const r1 = tick(c, env);
    c = r1.coop;
    // 72 h of Coop time since `rested` reset the clock at 70 h: it grows up on the same tick it comes home.
    expect(tripTypes(r1.events)).toEqual(['returned', 'grew']);
    expect(lifeOf(c, petId).ranAwayAt).toBeUndefined();
    to(env, exp.endsAt + RUN + MIN);
    const r2 = tick(c, env);
    expect(tripTypes(r2.events)).toEqual(['ran-away']);
    expect(lifeOf(r2.coop, petId).ranAwayAt).toBe(exp.endsAt + RUN);
  });

  it('a month later in one tick', () => {
    const { coop: c0, env, petId } = setup();
    const { coop, exp } = go(c0, env, petId, WOODS);
    env.advance(30 * DAY);
    const r = tick(coop, env);
    expect(tripTypes(r.events)).toEqual(['returned', 'ran-away']);
    const life = lifeOf(r.coop, petId);
    expect(life.away).toBeUndefined();
    expect(life.lastCareAt).toBe(exp.endsAt);
    expect(life.ranAwayAt).toBe(exp.endsAt + RUN);
    expect(r.coop.reports).toHaveLength(1);
    // Needs froze at the runaway: 72 hours at the normal rate from the return drains everything.
    expect(life.needs).toEqual({ hunger: 0, fun: 0, energy: 0 });
  });

  it('meadow pets never run away, and bringing one back counts as care', () => {
    const { coop: c0, env, petId } = setup();
    const resting = ok(movePet(c0, petId, 'meadow', env)).coop;
    env.advance(10 * DAY);
    const t = tick(resting, env);
    expect(typesOf(t.events)).not.toContain('ran-away');
    expect(lifeOf(t.coop, petId).ranAwayAt).toBeUndefined();
    const back = ok(movePet(t.coop, petId, 'coop', env)).coop;
    expect(lifeOf(back, petId).lastCareAt).toBe(env.now());
    env.advance(H);
    const after = tick(back, env);
    expect(lifeOf(after.coop, petId).ranAwayAt).toBeUndefined();
    expect(lifeOf(after.coop, petId).place).toBe('coop');
  });

  it('a runaway keeps its slot and refuses everything except search and rename', () => {
    const { coop: c0, env, petId, hatchedAt } = setup();
    to(env, hatchedAt + RUN + MIN);
    const coop = tick(c0, env).coop;
    expect(lifeOf(coop, petId).ranAwayAt).toBeDefined();
    expect(coopCount(coop)).toBe(1);
    expect(feedPet(coop, petId, BASIC_FOOD_ID, env)).toEqual({ ok: false, error: 'ran-away' });
    expect(carePet(coop, petId, 'ball', env)).toEqual({ ok: false, error: 'ran-away' });
    expect(movePet(coop, petId, 'meadow', env)).toEqual({ ok: false, error: 'ran-away' });
    expect(movePet(coop, petId, 'coop', env)).toEqual({ ok: false, error: 'ran-away' });
    expect(canExplore(coop, petId, env.now())).toEqual({ ok: false, reason: 'ran-away' });
    expect(startExpedition(coop, petId, WOODS, env)).toEqual({ ok: false, error: 'ran-away' });
    expect(canSpar(coop, petId, env.now())).toEqual({ ok: false, reason: 'ran-away' });
    expect(renamePet(coop, petId, 'Wanderer').ok).toBe(true);
    expect(startSearch(coop, petId, env).ok).toBe(true);
  });
});

describe('startSearch', () => {
  it('checks the pet and starts a search at its hideout', () => {
    const { coop: c0, env, petId, hatchedAt } = setup();
    expect(startSearch(c0, petId, env)).toEqual({ ok: false, error: 'not-ran-away' });
    expect(startSearch(c0, 'ffffffffffff', env)).toEqual({ ok: false, error: 'no-pet' });
    to(env, hatchedAt + RUN + MIN);
    const ran = tick(c0, env).coop;
    const ranAwayAt = lifeOf(ran, petId).ranAwayAt!;
    const r = ok(startSearch(ran, petId, env));
    const life = lifeOf(r.coop, petId);
    expect(life.away!.kind).toBe('search');
    expect(life.away!.id).toBe(r.expeditionId);
    expect(life.away!.placeId).toBe(hideoutOf(ran.pets[petId]!.pet, ranAwayAt));
    expect(life.away!.endsAt - life.away!.startedAt).toBe(TUNING.searchMs);
    expect(petStatus(r.coop.pets[petId]!)).toBe('searching');
    expect(startSearch(r.coop, petId, env)).toEqual({ ok: false, error: 'away' });
    expect(canExplore(r.coop, petId, env.now())).toEqual({ ok: false, reason: 'ran-away' });
  });

  it('the search brings the pet home', () => {
    const { coop: c0, env, petId, hatchedAt } = setup();
    to(env, hatchedAt + RUN + MIN);
    const searching = ok(startSearch(tick(c0, env).coop, petId, env)).coop;
    const exp = lifeOf(searching, petId).away!;
    to(env, exp.endsAt - 1);
    expect(tick(searching, env).events).toEqual([]);
    to(env, exp.endsAt);
    const r = tick(searching, env);
    const life = lifeOf(r.coop, petId);
    expect('ranAwayAt' in life).toBe(false);
    expect('away' in life).toBe(false);
    expect(life.needs).toEqual({ hunger: 60, fun: 60, energy: 60 });
    expect(life.lastCareAt).toBe(exp.endsAt);
    // It ran away at exactly 72 h of Coop time, so it grows up as soon as it is found, not while it was gone.
    expect(r.coop.pets[petId]!.pet.stage).toBe('adult');
    expect(searching.pets[petId]!.pet.stage).toBe('baby');
    expect(r.events).toEqual([{ type: 'returned', petId, reportId: exp.id, kind: 'search' }, { type: 'grew', petId }]);
    expect(unseenReports(r.coop).map((x) => x.kind)).toEqual(['search']);
    expect(petStatus(r.coop.pets[petId]!)).toBe('home');
    // Home again, with a fresh runaway clock from endsAt.
    to(env, exp.endsAt + RUN - 1);
    expect(lifeOf(tick(r.coop, env).coop, petId).ranAwayAt).toBeUndefined();
  });
});

describe('tick order', () => {
  it('settles returns first, then hatches and gives the treat, keeping every event', () => {
    const { coop: c0, env, petId } = setup();
    const egg = basketEgg(1, { incubating: true, hatchAt: env.now() + 5 * MIN });
    const { coop } = go({ ...c0, eggs: [egg] }, env, petId, WOODS);
    env.advance(DAY);
    const r = tick(coop, env);
    expect(typesOf(r.events)).toEqual(['returned', 'hatched', 'treat']);
    expect(Object.keys(r.coop.pets)).toHaveLength(2);
    expect(r.coop.lastTreatDay).toBe(Math.floor(env.now() / DAY));
  });
});

describe('tick never crashes a live save', () => {
  it('pets with unknown content ids, away to an unknown place or ran away, tick through', () => {
    const { coop: c0, env, petId } = setup();
    const { coop: awayCoop, exp } = go(c0, env, petId, WOODS);
    const genes = { ...c0.pets[petId]!.pet.genes, fear: 0, traits: [0, 0] as [number, number] };
    const odd = patchLife(patchPet(awayCoop, petId, { genes }), petId, { away: { ...exp, placeId: 99 } });
    to(env, exp.endsAt + 30 * DAY);
    const r = tick(odd, env);
    expect(tripTypes(r.events)).toEqual(['returned', 'ran-away']);
    expect(() => tick(r.coop, env)).not.toThrow();
  });
});

describe('chooseEncounter', () => {
  /** A trip at Whispering Woods with its first encounter open; `fear` makes that encounter the pet's fear. */
  function open(fear = false): { coop: CoopState; env: Env; petId: PetId; exp: Expedition } {
    const { coop: c0, env, petId } = setup();
    const trip = go(c0, env, petId, WOODS);
    const exp: Expedition = fear ? { ...trip.exp, encounters: trip.exp.encounters!.map((e, i) => (i === 0 ? { ...e, fear: true } : e)) } : trip.exp;
    to(env, exp.startedAt + exp.encounters![0]!.at);
    return { coop: patchLife(trip.coop, petId, { away: exp }), env, petId, exp };
  }
  const dish = DISHES[0]!.id;
  const stat0 = (exp: Expedition): Choice => ({ kind: 'stat', stat: exp.encounters![0]!.options[0] });

  it('a choice in the window decides that encounter and adds the choice Bond', () => {
    const { coop, env, petId, exp } = open();
    const choice = stat0(exp);
    const r = ok(chooseEncounter(coop, petId, 0, choice, env));
    const enc = lifeOf(r.coop, petId).away!.encounters![0]!;
    expect(enc.chosen).toEqual(choice);
    expect(['win', 'lose']).toContain(enc.result);
    expect(r.result).toBe(enc.result);
    expect(lifeOf(r.coop, petId).bond!.value).toBe(3);
    expect(lifeOf(r.coop, petId).away).toEqual(decideEncounter(decideDue(exp, env.now()), 0, choice));
  });

  it('a treat costs one treat, not the daily count, and adds the treat Bond', () => {
    const { coop: c0, env, petId } = open();
    const coop = { ...c0, treats: { [dish]: 2 } };
    const r = ok(chooseEncounter(coop, petId, 0, { kind: 'treat', dishId: dish }, env));
    expect(r.coop.treats).toEqual({ [dish]: 1 });
    expect(lifeOf(r.coop, petId).treats).toEqual(lifeOf(coop, petId).treats);
    expect(lifeOf(r.coop, petId).bond!.value).toBe(5);
    expect(lifeOf(r.coop, petId).away!.encounters![0]!.chosen).toEqual({ kind: 'treat', dishId: dish });
  });

  it('a treat with no stock or an unknown dish fails no-treat', () => {
    const { coop, env, petId } = open();
    expect(chooseEncounter(coop, petId, 0, { kind: 'treat', dishId: dish }, env)).toEqual({ ok: false, error: 'no-treat' });
    const stocked = { ...coop, treats: { 9999: 3, [dish]: 0 } };
    expect(chooseEncounter(stocked, petId, 0, { kind: 'treat', dishId: 9999 }, env)).toEqual({ ok: false, error: 'no-treat' });
    expect(chooseEncounter(stocked, petId, 0, { kind: 'treat', dishId: dish }, env)).toEqual({ ok: false, error: 'no-treat' });
  });

  it('choosing after closesAt fails closed', () => {
    const { coop, env, petId, exp } = open();
    to(env, exp.startedAt + exp.encounters![0]!.closesAt);
    expect(chooseEncounter(coop, petId, 0, stat0(exp), env)).toEqual({ ok: false, error: 'closed' });
  });

  it('an index that is not the open encounter, or one already decided, fails closed', () => {
    const { coop, env, petId, exp } = open();
    expect(chooseEncounter(coop, petId, 1, stat0(exp), env)).toEqual({ ok: false, error: 'closed' });
    const r = ok(chooseEncounter(coop, petId, 0, stat0(exp), env));
    expect(chooseEncounter(r.coop, petId, 0, stat0(exp), env)).toEqual({ ok: false, error: 'closed' });
  });

  it('refuses without a pet, or a pet that is home', () => {
    const { coop, env, petId } = setup();
    expect(chooseEncounter(coop, 'ffffffffffff', 0, { kind: 'comfort' }, env)).toEqual({ ok: false, error: 'no-pet' });
    expect(chooseEncounter(coop, petId, 0, { kind: 'comfort' }, env)).toEqual({ ok: false, error: 'not-away' });
  });

  it('comfort on a non-fear encounter, a stat outside the options, or a stat or treat on a fear, fails bad-choice', () => {
    const calm = open();
    const opts = calm.exp.encounters![0]!.options;
    const other = (['brawn', 'speed', 'wits', 'charm'] as const).find((s) => !opts.includes(s))!;
    expect(chooseEncounter(calm.coop, calm.petId, 0, { kind: 'comfort' }, calm.env)).toEqual({ ok: false, error: 'bad-choice' });
    expect(chooseEncounter(calm.coop, calm.petId, 0, { kind: 'stat', stat: other }, calm.env)).toEqual({ ok: false, error: 'bad-choice' });
    const f = open(true);
    const coop = { ...f.coop, treats: { [dish]: 1 } };
    expect(chooseEncounter(coop, f.petId, 0, stat0(f.exp), f.env)).toEqual({ ok: false, error: 'bad-choice' });
    expect(chooseEncounter(coop, f.petId, 0, { kind: 'treat', dishId: dish }, f.env)).toEqual({ ok: false, error: 'bad-choice' });
  });

  it('comfort on a fear gives comfort Bond whether or not it works', () => {
    const { coop, env, petId } = open(true);
    const r = ok(chooseEncounter(coop, petId, 0, { kind: 'comfort' }, env));
    expect(['win', 'lose', 'scared']).toContain(r.result);
    expect(lifeOf(r.coop, petId).bond!.value).toBe(3);
    expect(lifeOf(r.coop, petId).away!.encounters![0]!.chosen).toEqual({ kind: 'comfort' });
  });

  it('reports a Bond step-up only when one happens', () => {
    const { coop, env, petId, exp } = open();
    expect('bondStepUp' in ok(chooseEncounter(coop, petId, 0, stat0(exp), env))).toBe(false);
    const near = patchLife(coop, petId, { bond: { value: 23, day: 0, gained: 0 } });
    expect(ok(chooseEncounter(near, petId, 0, stat0(exp), env)).bondStepUp).toBe('close');
  });

  it('decides an earlier lapsed fear first: it scares, so the later encounter is gone', () => {
    const { coop: c0, env, petId } = setup();
    const trip = go(c0, env, petId, WOODS);
    const [a, b] = trip.exp.encounters!;
    expect(b!.at).toBeGreaterThanOrEqual(a!.closesAt);
    const exp = { ...trip.exp, encounters: [{ ...a!, fear: true }, b!] };
    const coop = patchLife(trip.coop, petId, { away: exp });
    to(env, exp.startedAt + b!.at);
    expect(chooseEncounter(coop, petId, 1, { kind: 'stat', stat: b!.options[0] }, env)).toEqual({ ok: false, error: 'closed' });
  });
});

/** `coop` with today's goals set by hand, and the progress of one goal. */
const goalsAt = (coop: CoopState, now: number, ids: number[]): CoopState => ({ ...coop, goals: { day: Math.floor(now / 86_400_000), items: ids.map((id) => ({ id, n: 0 })) } });
const goalN = (coop: CoopState, id: number): number | undefined => coop.goals?.items.find((i) => i.id === id)?.n;

describe('daily goal hooks', () => {
  it('startExpedition counts a trip, a refused start does not', () => {
    const { coop, env, petId } = setup();
    const c = goalsAt(coop, env.now(), [6, 7, 1]);
    const r = ok(startExpedition(c, petId, WOODS, env));
    expect(goalN(r.coop, 6)).toBe(1);
    expect(startExpedition(c, petId, 99, env).ok).toBe(false);
  });
  it('chooseEncounter counts a help on success only', () => {
    const { coop: c0, env, petId } = setup();
    const trip = go(c0, env, petId, WOODS);
    to(env, trip.exp.startedAt + trip.exp.encounters![0]!.at);
    const c = goalsAt(trip.coop, env.now(), [6, 7, 1]);
    const choice: Choice = { kind: 'stat', stat: trip.exp.encounters![0]!.options[0] };
    expect(goalN(ok(chooseEncounter(c, petId, 0, choice, env)).coop, 7)).toBe(1);
    expect(chooseEncounter(c, petId, 5, choice, env).ok).toBe(false);
  });
});

describe('startExpedition perks', () => {
  it('plans with the worn trinket perk', () => {
    const { coop, env, petId } = setup();
    env.advance(MIN);
    const worn = patchLife(patchLife(coop, petId, { sleeping: false }), petId, { wearing: 2 });
    const r = ok(startExpedition(worn, petId, WOODS, env));
    const away = lifeOf(r.coop, petId).away!;
    expect(away).toEqual(planExpedition({
      id: r.expeditionId, placeId: WOODS, pet: r.coop.pets[petId]!.pet, startedAt: env.now(), seed: away.seed, canFindEgg: true, bond: 0,
      season: seasonNow(r.coop.settings, env.now()).id,
      perk: { tripStat: { stat: 'all', amount: 4 } },
    }));
  });
});

describe('diary hooks', () => {
  /** A stored v0.6.0-style trip (no encounters) with the loot and fear given. */
  function tripWith(over: Partial<Expedition>, basket: Egg[] = []) {
    const { coop: c0, env, petId } = setup();
    const { exp } = go(c0, env, petId, PEAKS);
    const { encounters: _e, ...plain } = exp;
    const away: Expedition = { ...plain, ...over };
    const coop = { ...patchLife(c0, petId, { away }), eggs: basket };
    return { coop, env, petId, away };
  }

  it('trip return with trinket and fear adds {k 3, a placeId, b 5} at endsAt; a skipped egg sets no egg flag', () => {
    const full = Array.from({ length: TUNING.expEggCap }, (_, i) => basketEgg(i + 1));
    const t = tripWith({ loot: { foods: {}, trinketId: 1, eggSpeciesId: 1 }, fearHit: true }, full);
    const r = settleReturns(t.coop, t.away.endsAt + MIN, t.env);
    expect(lifeOf(r.coop, t.petId).diary!.filter((d) => d.k === 3)).toEqual([{ at: t.away.endsAt, k: 3, a: PEAKS, b: 5 }]);
  });

  it('a kept egg sets the egg flag, and no flags leaves b out', () => {
    const egg = tripWith({ loot: { foods: {}, eggSpeciesId: 1 }, fearHit: false });
    const a = settleReturns(egg.coop, egg.away.endsAt, egg.env);
    expect(lifeOf(a.coop, egg.petId).diary!.filter((d) => d.k === 3)).toEqual([{ at: egg.away.endsAt, k: 3, a: PEAKS, b: 2 }]);
    const none = tripWith({ loot: { foods: {} }, fearHit: false });
    const b = settleReturns(none.coop, none.away.endsAt, none.env);
    expect(lifeOf(b.coop, none.petId).diary!.filter((d) => d.k === 3)).toEqual([{ at: none.away.endsAt, k: 3, a: PEAKS }]);
  });

  it('search return adds {k 5} and no k 3', () => {
    const { coop: c0, env, petId } = setup();
    to(env, T0 + RUN + 2 * DAY);
    const ran = tick(c0, env).coop;
    const searching = ok(startSearch(ran, petId, env)).coop;
    const endsAt = lifeOf(searching, petId).away!.endsAt;
    const r = settleReturns(searching, endsAt, env);
    const diary = lifeOf(r.coop, petId).diary!;
    expect(diary.filter((d) => d.k === 5)).toEqual([{ at: endsAt, k: 5 }]);
    expect(diary.some((d) => d.k === 3)).toBe(false);
  });

  it('running away adds {k 4} at runAt', () => {
    const { coop, env, petId } = setup();
    const care = lifeOf(coop, petId).lastCareAt;
    to(env, care + RUN + MIN);
    const r = checkRunaways(coop, env.now());
    expect(lifeOf(r.coop, petId).diary!.filter((d) => d.k === 4)).toEqual([{ at: care + RUN, k: 4 }]);
  });
});

describe('team trips', () => {
  /** A team code payload for a pet from another coop. */
  function friendTeam(nonce = 42): TeamPayload {
    const other = setup(7);
    const pet = { ...other.coop.pets[other.petId]!.pet, name: 'Biscuit' };
    return { pet, senderCoopId: 'feedbeef', senderCoopName: 'Far Farm', nonce };
  }
  const friendOf = (t: TeamPayload) => ({ pet: t.pet, coopId: t.senderCoopId, coopName: t.senderCoopName });

  function teamGo(coop: CoopState, env: Env, id: PetId, placeId: number, t: TeamPayload): { coop: CoopState; exp: Expedition } {
    const r = ok(startTeamTrip(coop, id, placeId, t, env));
    return { coop: r.coop, exp: lifeOf(r.coop, id).away! };
  }

  it('startTeamTrip sends a ready pet with the friend, notes the trip goal and remembers t:<coopId>:<nonce>', () => {
    const { coop, env, petId } = setup();
    env.advance(MIN);
    const t = friendTeam();
    const c = goalsAt(coop, env.now(), [6, 7, 1]);
    const r = ok(startTeamTrip(c, petId, WOODS, t, env));
    const life = lifeOf(r.coop, petId);
    const away = life.away!;
    expect(away.id).toBe(r.expeditionId);
    expect(away).toEqual(planExpedition({
      id: r.expeditionId, placeId: WOODS, pet: r.coop.pets[petId]!.pet, startedAt: env.now(), seed: away.seed, canFindEgg: true, bond: 0,
      season: seasonNow(r.coop.settings, env.now()).id,
      friend: friendOf(t),
    }));
    expect(away.friend).toEqual({
      petId: t.pet.id, name: 'Biscuit', speciesId: t.pet.genes.speciesId, coopId: 'feedbeef', coopName: 'Far Farm', stats: t.pet.stats,
    });
    expect(life.lastCareAt).toBe(env.now());
    expect(life.sleeping).toBe(false);
    expect(petStatus(r.coop.pets[petId]!)).toBe('away');
    expect(goalN(r.coop, 6)).toBe(1);
    expect(r.coop.takenCodes).toEqual([codeKey('t', 'feedbeef', 42)]);
    expect(r.coop.takenCodes).toEqual(['t:feedbeef:42']);
  });

  it('startTeamTrip refuses own-pet, used-code, no-place and every readiness reason, writing nothing', () => {
    const { coop, env, petId } = setup();
    const t = friendTeam();
    const used: CoopState = { ...coop, takenCodes: [codeKey('t', t.senderCoopId, t.nonce)] };
    const own: TeamPayload = { ...t, senderCoopId: coop.coopId };
    const tired = (c: CoopState) => patchLife(c, petId, { needs: { hunger: 100, fun: 100, energy: 29 } });
    const refuse = (c: CoopState, p: TeamPayload, placeId = WOODS, id = petId) => startTeamTrip(c, id, placeId, p, env);
    expect(refuse(coop, own)).toEqual({ ok: false, error: 'own-pet' });
    expect(refuse({ ...used, takenCodes: [codeKey('t', coop.coopId, t.nonce)] }, own)).toEqual({ ok: false, error: 'own-pet' });
    expect(refuse(used, t)).toEqual({ ok: false, error: 'used-code' });
    expect(refuse(tired(used), t, 99)).toEqual({ ok: false, error: 'used-code' });
    // A gift key with the same coop and nonce is not the team key.
    expect(refuse({ ...coop, takenCodes: [codeKey('g', t.senderCoopId, t.nonce)] }, t).ok).toBe(true);
    expect(refuse(coop, t, 99)).toEqual({ ok: false, error: 'no-place' });
    expect(refuse(coop, t, 0)).toEqual({ ok: false, error: 'no-place' });
    const now = env.now();
    expect(refuse(coop, t, WOODS, 'ffffffffffff')).toEqual({ ok: false, error: 'no-pet' });
    expect(refuse(patchLife(coop, petId, { place: 'meadow' }), t)).toEqual({ ok: false, error: 'in-meadow' });
    expect(refuse(go(coop, env, petId, WOODS).coop, t)).toEqual({ ok: false, error: 'away' });
    expect(refuse(patchLife(coop, petId, { ranAwayAt: now }), t)).toEqual({ ok: false, error: 'ran-away' });
    expect(refuse(patchLife(coop, petId, { sleeping: true }), t)).toEqual({ ok: false, error: 'asleep' });
    expect(refuse(tired(coop), t)).toEqual({ ok: false, error: 'tired' });
    expect(refuse(tired(coop), t, 99)).toEqual({ ok: false, error: 'tired' });
    const odd = patchPet(coop, petId, { genes: { ...coop.pets[petId]!.pet.genes, fear: 0 } });
    expect(refuse(odd, t)).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('a team trip return adds diary {k 15, a placeId, b flags} and no k 3; two the same UTC day at one place merge to n 2', () => {
    const { coop: c0, env, petId } = setup();
    const first = teamGo(c0, env, petId, PEAKS, friendTeam(1));
    const done = finishExpedition(decideDue(first.exp, first.exp.endsAt));
    const flags = (done.loot.trinketId !== undefined ? 1 : 0) | (done.loot.eggSpeciesId !== undefined ? 2 : 0) | (done.fearHit ? 4 : 0);
    const back = settleReturns(first.coop, first.exp.endsAt, env).coop;
    const diary = lifeOf(back, petId).diary!;
    expect(diary.filter((d) => d.k === 15)).toEqual([{ at: first.exp.endsAt, k: 15, a: PEAKS, ...(flags ? { b: flags } : {}) }]);
    expect(diary.some((d) => d.k === 3)).toBe(false);

    to(env, first.exp.endsAt + MIN);
    const second = teamGo(rested(back, petId, env.now()), env, petId, PEAKS, friendTeam(2));
    expect(Math.floor(second.exp.endsAt / DAY)).toBe(Math.floor(first.exp.endsAt / DAY));
    const twice = lifeOf(settleReturns(second.coop, second.exp.endsAt, env).coop, petId).diary!;
    const k15 = twice.filter((d) => d.k === 15);
    expect(k15).toHaveLength(1);
    expect(k15[0]).toMatchObject({ at: first.exp.endsAt, k: 15, a: PEAKS, n: 2 });
    expect(twice.some((d) => d.k === 3)).toBe(false);
  });

  it('team trip loot lands in your coop exactly once and the report keeps friend', () => {
    const { coop: c0, env, petId } = setup();
    const { coop, exp: planned } = teamGo(c0, env, petId, PEAKS, friendTeam());
    const exp = finishExpedition(decideDue(planned, planned.endsAt));
    to(env, exp.endsAt + MIN);
    const once = settleReturns(coop, env.now(), env).coop;
    env.advance(H);
    const twice = settleReturns(once, env.now(), env).coop;
    const ids = new Set([...Object.keys(coop.inventory), ...Object.keys(exp.loot.foods)].map(Number));
    for (const id of ids) {
      expect(once.inventory[id] ?? 0).toBe((coop.inventory[id] ?? 0) + (exp.loot.foods[id] ?? 0));
      expect(twice.inventory[id] ?? 0).toBe(once.inventory[id] ?? 0);
    }
    const reports = unseenReports(twice);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toEqual({ ...exp, petId, petName: coop.pets[petId]!.pet.name, seen: false });
    expect(reports[0]!.friend).toEqual(planned.friend);
    expect(reports[0]!.friend).toBeDefined();
  });
});

describe('seasons on trips (v0.17.0)', () => {
  const ORCHARD = 5;
  const findHits = (seed: number): boolean => createRng(hash32('season', seed)).chance(TUNING.seasonFindChance);
  const withSeasons = (coop: CoopState, seasons: CoopState['settings']['seasons']): CoopState => ({ ...coop, settings: { ...coop.settings, seasons } });

  it('startExpedition snapshots seasonAtStart from settings (south shifts it); a winter trip settled in spring still pays a Chestnut when its find hits', () => {
    // T0 is 2 December: winter in the north, summer in the south.
    const north = setup();
    north.env.advance(MIN);
    expect(go(north.coop, north.env, north.petId, WOODS).exp.seasonAtStart).toBe(4);
    const south = setup();
    south.env.advance(MIN);
    expect(go(withSeasons(south.coop, { south: true }), south.env, south.petId, WOODS).exp.seasonAtStart).toBe(2);
    const off = setup();
    off.env.advance(MIN);
    expect(go(withSeasons(off.coop, { off: true }), off.env, off.petId, WOODS).exp.seasonAtStart).toBe(4);

    let checked = false;
    for (let seed = 1; seed <= 300 && !checked; seed++) {
      const s = setup(seed);
      s.env.advance(MIN);
      const { coop, exp } = go(s.coop, s.env, s.petId, WOODS);
      if (!findHits(exp.seed)) continue;
      to(s.env, Date.UTC(2027, 3, 1, 12)); // 1 April: spring
      const settled = settleReturns(coop, s.env.now(), s.env).coop;
      const report = settled.reports!.find((r) => r.id === exp.id)!;
      expect(report.seasonAtStart).toBe(4);
      expect(report.loot.foods[14]).toBe(1);
      expect(report.loot.foods[11]).toBeUndefined();
      const name = coop.pets[s.petId]!.pet.name;
      expect(report.steps.at(-2)).toEqual({ at: report.steps.at(-1)!.at, kind: 'find', text: `${name} found Chestnut, fresh for winter!` });
      expect(settled.inventory[14] ?? 0).toBe((coop.inventory[14] ?? 0) + 1);
      checked = true;
    }
    expect(checked).toBe(true);
  });

  it('a team trip to the Old Orchard opens with the season line and keeps the team asides', () => {
    const other = setup(7);
    const team: TeamPayload = { pet: { ...other.coop.pets[other.petId]!.pet, name: 'Biscuit' }, senderCoopId: 'feedbeef', senderCoopName: 'Far Farm', nonce: 42 };
    const { coop, env, petId } = setup();
    env.advance(MIN);
    const r = ok(startTeamTrip(coop, petId, ORCHARD, team, env));
    const exp = lifeOf(r.coop, petId).away!;
    const name = coop.pets[petId]!.pet.name;
    const vars = { name, friend: 'Biscuit', place: 'Old Orchard' };
    const seasonLine = fillStory(getSeason(4)!.orchard, vars);
    const lines = exp.steps.map((st) => st.text);
    expect(exp.seasonAtStart).toBe(4);
    expect(lines.filter((t) => t === seasonLine)).toHaveLength(1);
    // The season line comes first, unless the team aside was placed in front of it.
    const teamAsides = TEAM_LINES.filter((l) => l.kind === 'aside').map((l) => fillStory(l.text, vars));
    const first = lines.findIndex((t) => !teamAsides.includes(t));
    expect(lines[first]).toBe(seasonLine);
    expect(lines.filter((t) => teamAsides.includes(t))).toHaveLength(1);
    expect(lines.indexOf(seasonLine)).toBeLessThan(exp.steps.findIndex((st) => st.kind === 'encounter'));
    const teamHomes = TEAM_LINES.filter((l) => l.kind === 'home').map((l) => fillStory(l.text, vars));
    expect(teamHomes).toContain(exp.steps.at(-1)!.text);
    expect(exp.friend?.name).toBe('Biscuit');
  });
});

describe('decor finds (v0.18.0)', () => {
  const decorHits = (seed: number): boolean => createRng(hash32('decor', seed)).chance(TUNING.decorFindChance);

  it('settleReturns adds a found piece to coop.decor; a team trip finds the same way', () => {
    const { coop: c0, env, petId } = setup();
    const { coop: solo, exp: planned } = go(c0, env, petId, PEAKS);
    const seed = Array.from({ length: 2000 }, (_, i) => i).find((s) => decorHits(s) && !finishExpedition(decideDue({ ...planned, seed: s }, planned.endsAt)).fearHit)!;
    const run = (coop: CoopState, exp: Expedition): { before: CoopState; after: CoopState; done: Expedition } => {
      const before = patchLife({ ...coop, decor: { 6: 1, 9: 2 } }, petId, { away: { ...exp, seed } });
      const done = finishExpedition(decideDue({ ...exp, seed }, exp.endsAt));
      to(env, exp.endsAt + MIN);
      return { before, after: settleReturns(before, env.now(), env).coop, done };
    };
    const a = run(solo, planned);
    expect(a.done.loot.decorId).toBe(6);
    expect(a.after.decor).toEqual({ 6: 2, 9: 2 });
    expect(unseenReports(a.after)[0]!.loot.decorId).toBe(6);
    // A trip that finds nothing leaves coop.decor as it was (absent stays absent).
    const miss = Array.from({ length: 200 }, (_, i) => i).find((s) => !decorHits(s))!;
    const quiet = patchLife(solo, petId, { away: { ...planned, seed: miss } });
    expect('decor' in settleReturns(quiet, env.now(), env).coop).toBe(false);

    const other = setup(7);
    const t: TeamPayload = { pet: { ...other.coop.pets[other.petId]!.pet, name: 'Biscuit' }, senderCoopId: 'feedbeef', senderCoopName: 'Far Farm', nonce: 42 };
    const { coop: c1, env: env1, petId: p1 } = setup();
    const team = ok(startTeamTrip(c1, p1, PEAKS, t, env1));
    const tExp = lifeOf(team.coop, p1).away!;
    expect(tExp.friend).toBeDefined();
    const before = patchLife(team.coop, p1, { away: { ...tExp, seed } });
    const done = finishExpedition(decideDue({ ...tExp, seed }, tExp.endsAt));
    to(env1, tExp.endsAt + MIN);
    const after = settleReturns(before, env1.now(), env1).coop;
    expect(done.loot.decorId).toBe(6);
    expect(after.decor).toEqual({ 6: 1 });
  });
});
