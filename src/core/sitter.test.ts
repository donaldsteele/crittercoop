import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { newCoop, tick } from './coop';
import { testEnv } from './env';
import { startExpedition } from './expeditionOps';
import { endSitter, sitterOn, startSitter } from './sitter';
import type { CoopState, Egg, OpResult, PetId, PetLife } from './types';

const T0 = Date.UTC(2026, 11, 2, 10, 0, 0);
const H = 3_600_000;
const DAY = 86_400_000;
const BRAVE = 3;
const SHY = 4;
const WOODS = 1;

type Env = ReturnType<typeof testEnv>;

function ok<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r as Extract<OpResult<T>, { ok: true }>;
}

const patchLife = (coop: CoopState, id: PetId, life: Partial<PetLife>): CoopState => {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, life: { ...e.life, ...life } } } };
};

/** A coop with a Coop pet, a Meadow pet and a runaway, all brought up to `now`. */
function setup(): { coop: CoopState; env: Env; petId: PetId; meadowId: PetId; runId: PetId } {
  const env = testEnv(T0, 1);
  const start = ok(newCoop('Moon barn', env)).coop;
  env.advance(TUNING.hatchMs);
  const hatched = tick(start, env).coop;
  const petId = Object.keys(hatched.pets)[0]!;
  const base = hatched.pets[petId]!;
  const genes = { ...base.pet.genes, traits: [BRAVE, SHY] as [number, number] };
  const mk = (id: PetId, life: Partial<PetLife>) => ({
    pet: { ...base.pet, id, genes }, life: { ...base.life, ...life },
  });
  const meadowId = 'bbbbbbbbbbbb';
  const runId = 'cccccccccccc';
  const coop: CoopState = {
    ...hatched,
    pets: {
      [petId]: mk(petId, {}),
      [meadowId]: mk(meadowId, { place: 'meadow' }),
      [runId]: mk(runId, { ranAwayAt: env.now() }),
    },
  };
  return { coop, env, petId, meadowId, runId };
}

describe('sitter', () => {
  it('starts and ends with the right errors and field handling', () => {
    const { coop, env } = setup();
    expect(sitterOn(coop)).toBe(false);
    expect(endSitter(coop, env)).toEqual({ ok: false, error: 'not-on' });
    const on = ok(startSitter(coop, env)).coop;
    expect(sitterOn(on)).toBe(true);
    expect(on.sitter).toEqual({ since: env.now() });
    expect(startSitter(on, env)).toEqual({ ok: false, error: 'already-on' });
  });

  it('freezes every Coop pet for 14 days with no runaway', () => {
    const { coop, env, petId } = setup();
    const on = ok(startSitter(coop, env)).coop;
    const before = on.pets[petId]!;
    env.advance(14 * DAY);
    const r = tick(on, env);
    const after = r.coop.pets[petId]!;
    expect(after.life.needs).toEqual(before.life.needs);
    expect(after.life.sleeping).toBe(before.life.sleeping);
    expect(after.life.drift).toEqual(before.life.drift);
    expect(after.pet.careScore).toBe(before.pet.careScore);
    expect(after.pet.coopAgeMs).toBe(before.pet.coopAgeMs);
    expect(after.pet.stage).toBe(before.pet.stage);
    expect(after.life.updatedAt).toBe(env.now());
    expect(after.life.ranAwayAt).toBeUndefined();
    expect(r.events.map((e) => e.type)).not.toContain('ran-away');
  });

  it('keeps a sleeping pet asleep with the same Energy', () => {
    const { coop, env, petId } = setup();
    const asleep = patchLife(coop, petId, { sleeping: true, needs: { hunger: 80, fun: 70, energy: 20 }, updatedAt: env.now() });
    const on = ok(startSitter(asleep, env)).coop;
    env.advance(14 * DAY);
    const life = tick(on, env).coop.pets[petId]!.life;
    expect(life.sleeping).toBe(true);
    expect(life.needs).toEqual({ hunger: 80, fun: 70, energy: 20 });
  });

  it('brings a trip home with its loot once, then freezes the pet from endsAt', () => {
    const { coop, env, petId } = setup();
    const full = patchLife(coop, petId, { needs: { hunger: 100, fun: 100, energy: 100 }, updatedAt: env.now() });
    const away = ok(startExpedition(full, petId, WOODS, env)).coop;
    const endsAt = away.pets[petId]!.life.away!.endsAt;
    const on = ok(startSitter(away, env)).coop;
    expect(on.pets[petId]!.life.away).toBeDefined();
    env.advance(endsAt - env.now() + 2 * H);
    const r1 = tick(on, env);
    expect(r1.events.filter((e) => e.type === 'returned')).toHaveLength(1);
    expect(r1.coop.reports).toHaveLength(1);
    const life1 = r1.coop.pets[petId]!.life;
    expect(life1.away).toBeUndefined();
    expect(life1.updatedAt).toBe(env.now());
    env.advance(5 * DAY);
    const r2 = tick(r1.coop, env);
    expect(r2.events.filter((e) => e.type === 'returned')).toHaveLength(0);
    expect(r2.coop.reports).toHaveLength(1);
    expect(r2.coop.pets[petId]!.life.needs).toEqual(life1.needs);
    expect(r2.coop.pets[petId]!.life.ranAwayAt).toBeUndefined();
  });

  it('hatches an egg due during the sitter and freezes the new pet', () => {
    const env = testEnv(T0, 2);
    const start = ok(newCoop('Moon barn', env)).coop;
    const on = ok(startSitter(start, env)).coop;
    env.advance(TUNING.hatchMs + 3 * DAY);
    const r = tick(on, env);
    expect(r.events.map((e) => e.type)).toContain('hatched');
    const [pet] = Object.values(r.coop.pets);
    expect(pet!.life.needs).toEqual({ hunger: 100, fun: 100, energy: 100 });
    env.advance(3 * DAY);
    expect(tick(r.coop, env).coop.pets[pet!.pet.id]!.life.needs).toEqual({ hunger: 100, fun: 100, energy: 100 });
    const egg: Egg | undefined = r.coop.eggs[0];
    expect(egg).toBeUndefined();
  });

  it('endSitter cares for Coop pets, moves every clock, and reports whole days', () => {
    const { coop, env, petId, meadowId, runId } = setup();
    const on = ok(startSitter(coop, env)).coop;
    const startedAt = env.now();
    env.advance(14 * DAY + 5 * H);
    const ticked = tick(on, env).coop;
    const r = ok(endSitter(ticked, env));
    expect(r.days).toBe(14);
    expect('sitter' in r.coop).toBe(false);
    const now = env.now();
    expect(r.coop.pets[petId]!.life.lastCareAt).toBe(now);
    expect(r.coop.pets[petId]!.life.updatedAt).toBe(now);
    expect(r.coop.pets[meadowId]!.life.lastCareAt).toBe(coop.pets[meadowId]!.life.lastCareAt);
    expect(r.coop.pets[meadowId]!.life.updatedAt).toBe(now);
    expect(r.coop.pets[runId]!.life.lastCareAt).toBe(coop.pets[runId]!.life.lastCareAt);
    expect(r.coop.pets[runId]!.life.updatedAt).toBe(now);
    expect(startedAt).toBeLessThan(now);
    // one hour later: one hour of decay only
    const needs0 = r.coop.pets[petId]!.life.needs;
    env.advance(H);
    const later = tick(r.coop, env).coop.pets[petId]!.life.needs;
    expect(later.hunger).toBeLessThan(needs0.hunger);
    expect(later.hunger).toBeGreaterThan(needs0.hunger - 10);
  });

  it('endSitter leaves a pet that is still away on its own timeline', () => {
    const { coop, env, petId } = setup();
    const away = ok(startExpedition(coop, petId, WOODS, env)).coop;
    const on = ok(startSitter(away, env)).coop;
    const stored = on.pets[petId]!.life;
    env.advance(H);
    const r = ok(endSitter(on, env));
    expect(r.coop.pets[petId]!.life.updatedAt).toBe(stored.updatedAt);
    expect(r.coop.pets[petId]!.life.lastCareAt).toBe(stored.lastCareAt);
  });

  it('endSitter days are never negative', () => {
    const { coop, env } = setup();
    const on = ok(startSitter(coop, env)).coop;
    const back = testEnv(env.now() - DAY, 1);
    expect(ok(endSitter(on, back)).days).toBe(0);
  });

  it('start and end leave a Meadow pet and a runaway unchanged (apart from the clock on end)', () => {
    const { coop, env, meadowId, runId } = setup();
    const on = ok(startSitter(coop, env)).coop;
    expect(on.pets[meadowId]).toEqual(coop.pets[meadowId]);
    expect(on.pets[runId]).toEqual(coop.pets[runId]);
  });
});
