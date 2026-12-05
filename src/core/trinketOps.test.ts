import { describe, expect, it } from 'vitest';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { entry, T0 } from './trinketFixtures';
import { advance } from './needs';
import { canWear, wearTrinket, wornBy } from './trinketOps';
import { perkOf } from './trinketPerks';
import type { CoopState, PetEntry } from './types';

const H = 3_600_000;
const ID = 'abcdef0123456789';
const ID2 = 'abcdef0123456790';
const ACORN = 1;

function coopWith(found: Record<number, number>, ...pets: PetEntry[]): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  let c: CoopState = { ...r.coop, pets: {}, trinkets: found };
  for (const p of pets) c = withEntry(c, p);
  return c;
}
const second = (over: Parameters<typeof entry>[0] = {}): PetEntry => {
  const e = entry(over);
  return { ...e, pet: { ...e.pet, id: ID2 } };
};

describe('canWear', () => {
  it('gives each refusal in order', () => {
    const c = coopWith({ 1: 1 }, entry());
    expect(canWear(c, 'nope', 1)).toEqual({ ok: false, reason: 'no-pet' });
    expect(canWear(c, ID, 1)).toEqual({ ok: true });
    expect(canWear(c, ID, 2)).toEqual({ ok: false, reason: 'no-trinket' });
    expect(canWear(c, ID, 99)).toEqual({ ok: false, reason: 'no-trinket' });
    expect(canWear(coopWith({ 99: 1 }, entry()), ID, 99)).toEqual({ ok: false, reason: 'no-trinket' });
    const gone = entry();
    expect(canWear(coopWith({ 1: 1 }, { ...gone, life: { ...gone.life, ranAwayAt: T0 } }), ID, 1))
      .toEqual({ ok: false, reason: 'ran-away' });
  });
  it('one copy worn by another pet is in-use, two copies are fine', () => {
    const one = coopWith({ 1: 1 }, entry(), second({ wearing: 1 }));
    expect(canWear(one, ID, 1)).toEqual({ ok: false, reason: 'in-use' });
    expect(wornBy(one, 1).map((e) => e.pet.id)).toEqual([ID2]);
    expect(canWear(coopWith({ 1: 2 }, entry(), second({ wearing: 1 })), ID, 1)).toEqual({ ok: true });
  });
  it('a pet already wearing the only copy may keep it', () => {
    expect(canWear(coopWith({ 1: 1 }, entry({ wearing: 1 })), ID, 1)).toEqual({ ok: true });
  });
});

describe('wearTrinket', () => {
  it('sets and removes wearing, and removing never fails for a missing trinket', () => {
    const env = testEnv(T0, 1);
    const on = wearTrinket(coopWith({ 1: 1 }, entry()), ID, 1, env);
    if (!on.ok) throw new Error(on.error);
    expect(on.coop.pets[ID]!.life.wearing).toBe(1);
    const off = wearTrinket(on.coop, ID, null, env);
    if (!off.ok) throw new Error(off.error);
    expect('wearing' in off.coop.pets[ID]!.life).toBe(false);
    expect(wearTrinket(coopWith({}, entry({ wearing: 1 })), ID, null, env).ok).toBe(true);
  });
  it('returns the refusal as the error', () => {
    const env = testEnv(T0, 1);
    expect(wearTrinket(coopWith({}, entry()), 'nope', 1, env)).toEqual({ ok: false, error: 'no-pet' });
    expect(wearTrinket(coopWith({}, entry()), ID, 1, env)).toEqual({ ok: false, error: 'no-trinket' });
    expect(wearTrinket(coopWith({ 1: 1 }, entry(), second({ wearing: 1 })), ID, 1, env)).toEqual({ ok: false, error: 'in-use' });
  });
  it('wearing the same trinket again changes only the clock', () => {
    const env = testEnv(T0, 1);
    const c = coopWith({ 1: 1 }, entry({ wearing: 1 }));
    env.advance(H);
    const r = wearTrinket(c, ID, 1, env);
    if (!r.ok) throw new Error(r.error);
    expect(r.coop.pets[ID]!.life.wearing).toBe(1);
  });
  it('succeeds for a pet away on a trip and leaves the trip alone', () => {
    const env = testEnv(T0, 1);
    const e = entry();
    const away = { id: 't', kind: 'trip', placeId: 0, startedAt: T0, endsAt: T0 + 5 * H, seed: 1, steps: [], loot: { foods: {} }, fearHit: false } as never;
    const r = wearTrinket(coopWith({ 1: 1 }, { ...e, life: { ...e.life, away } }), ID, 1, env);
    if (!r.ok) throw new Error(r.error);
    expect(r.coop.pets[ID]!.life.wearing).toBe(1);
    expect(r.coop.pets[ID]!.life.away).toEqual(away);
  });
  it('may change trinket while asleep', () => {
    const env = testEnv(T0, 1);
    expect(wearTrinket(coopWith({ 1: 1 }, entry({ sleeping: true })), ID, 1, env).ok).toBe(true);
  });
  it('the old perk covers the time before: Acorn Cap from hour 5 of 10 loses the full rate for 5 h', () => {
    const env = testEnv(T0, 1);
    const c = coopWith({ [ACORN]: 1 }, entry());
    env.advance(5 * H);
    const r = wearTrinket(c, ID, ACORN, env);
    if (!r.ok) throw new Error(r.error);
    env.advance(5 * H);
    const lost = 100 - advance10(r.coop.pets[ID]!, env.now());
    const plainRate = 100 - advancePlain(5 * H);
    expect(lost).toBeCloseTo(plainRate + plainRate * 0.8, 6);
    expect(perkOf(r.coop.pets[ID]!.life)).toEqual({ needsMul: { hunger: 0.8 } });
  });
});

const advance10 = (e: PetEntry, now: number): number => advance(e, now).life.needs.hunger;
const advancePlain = (ms: number): number => advance(entry(), T0 + ms).life.needs.hunger;
