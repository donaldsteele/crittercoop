import { describe, expect, it } from 'vitest';
import { TUNING } from '../data';
import { newCoop, tick } from './coop';
import { dayIndex } from './day';
import { testEnv } from './env';
import type { GameResult } from './games/common';
import { canPlay, finishGame } from './playOps';
import { decodeShareCode, encodeShareCode } from './sharecode';
import type { SharePayload } from './sharecode';
import { makeSparPayload } from './sparOps';
import type { CoopState, Expedition, Needs, OpResult, Pet, PetId, PetLife } from './types';

const T0 = Date.UTC(2026, 11, 2, 10, 0, 0);
const H = 3_600_000;
const SNACK = 1;
const MATCH = 3;
const LAZY = 2;
const BRAVE = 3; // no play effect, no need multipliers
const SHY = 4; // no play effect, no need multipliers
const GRUMPY = 10;
const ENERGETIC = 12;
const PLAYFUL = 20;
const TIER2 = 64; // Match tiers are [60, 64]

type Env = ReturnType<typeof testEnv>;

function ok<T>(r: OpResult<T>): Extract<OpResult<T>, { ok: true }> {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r as Extract<OpResult<T>, { ok: true }>;
}

function patchLife(coop: CoopState, id: PetId, life: Partial<PetLife>): CoopState {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, life: { ...e.life, ...life } } } };
}

function patchPet(coop: CoopState, id: PetId, pet: Partial<Pet>): CoopState {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, pet: { ...e.pet, ...pet } } } };
}

const sid = (n: number): string => n.toString(16).padStart(12, '0');
const match = (score: number, n = 1, gaveUp = false): GameResult => ({ sessionId: sid(n), gameId: MATCH, score, gaveUp });

/**
 * A coop whose starter egg has hatched. The pet is Brave and Shy (no play effects, no need multipliers), its
 * favourite game is Snack Catch, its stats are 30, and its needs are set at `now` so nothing decays before the game.
 */
function setup(
  over: { traits?: [number, number]; favGame?: number; needs?: Needs; wits?: number } = {},
): { coop: CoopState; env: Env; petId: PetId; now: number } {
  const env = testEnv(T0, 1);
  const start = ok(newCoop('Moon barn', env)).coop;
  env.advance(TUNING.hatchMs);
  const hatched = tick(start, env).coop;
  const petId = Object.keys(hatched.pets)[0]!;
  const now = env.now();
  const base = hatched.pets[petId]!.pet;
  let coop = patchPet(hatched, petId, {
    genes: { ...base.genes, traits: over.traits ?? [BRAVE, SHY], favGame: over.favGame ?? SNACK },
    stats: { brawn: 30, speed: 30, wits: over.wits ?? 30, charm: 30 },
  });
  coop = patchLife(coop, petId, {
    needs: over.needs ?? { hunger: 50, fun: 40, energy: 80 }, updatedAt: now, lastCareAt: now - H, sleeping: false,
  });
  return { coop, env, petId, now };
}

const AWAY: Expedition = {
  id: 'abcdef012345', kind: 'explore', placeId: 1, startedAt: T0, endsAt: T0 + 10 * H, seed: 1, steps: [],
  loot: { foods: {} }, fearHit: false,
};

describe('canPlay', () => {
  it('returns each refusal, tired below 15 energy, ok at 15', () => {
    const { coop, petId, now } = setup();
    const at = (life: Partial<PetLife>) => canPlay(patchLife(coop, petId, life), petId, now);
    expect(canPlay(coop, petId, now)).toEqual({ ok: true });
    expect(canPlay(coop, 'ffffffffffff', now)).toEqual({ ok: false, reason: 'no-pet' });
    expect(at({ place: 'meadow' })).toEqual({ ok: false, reason: 'in-meadow' });
    expect(at({ away: AWAY })).toEqual({ ok: false, reason: 'away' });
    expect(at({ ranAwayAt: now })).toEqual({ ok: false, reason: 'ran-away' });
    expect(at({ sleeping: true })).toEqual({ ok: false, reason: 'asleep' });
    expect(at({ needs: { hunger: 50, fun: 50, energy: 14 } })).toEqual({ ok: false, reason: 'tired' });
    expect(at({ needs: { hunger: 50, fun: 50, energy: 15 } })).toEqual({ ok: true });
  });
});

describe('finishGame', () => {
  it('a tier-2 Match trains Wits by 3, adds Fun 30, costs 12 Energy and 6 Hunger, and counts as care', () => {
    const { coop, env, petId, now } = setup();
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    const e = r.coop.pets[petId]!;
    expect(e.pet.stats.wits).toBe(33);
    expect(e.pet.stats.speed).toBe(30);
    expect(e.life.needs).toEqual({ hunger: 44, fun: 70, energy: 68 });
    expect(e.life.lastCareAt).toBe(now);
    expect(e.pet.careScore).toBe(coop.pets[petId]!.pet.careScore + 1); // Fun was below 50
    expect(e.life.train).toEqual({ day: dayIndex(now), points: 3, charm: 0, last: sid(1) });
    expect(r.outcome).toEqual({
      stat: 'wits', points: 3, gained: 3, limit: 'none', fun: 30, favourite: false, gaveUp: false, repeat: false,
      trainingLeft: 3, best: { score: TIER2, isNew: true, medal: 'gold', medalUp: true },
    });
  });

  it('outcome.fun is the Fun actually gained after the clamp, from the advanced needs', () => {
    const { coop, env, petId } = setup({ needs: { hunger: 50, fun: 90, energy: 80 } });
    expect(ok(finishGame(coop, petId, match(TIER2), env)).outcome.fun).toBe(10);
    // An hour later Fun has decayed by 5 before the game, so 85 + 30 clamps to 100: a gain of 15.
    env.advance(H);
    const later = ok(finishGame(coop, petId, match(TIER2), env));
    expect(later.coop.pets[petId]!.life.needs.fun).toBe(100);
    expect(later.outcome.fun).toBe(100 - (90 - TUNING.funPerHour));
  });

  it('score 0 trains nothing but still gives Fun 20', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(coop, petId, match(0), env));
    expect(r.coop.pets[petId]!.pet.stats.wits).toBe(30);
    expect(r.coop.pets[petId]!.life.needs.fun).toBe(60);
    expect(r.outcome).toMatchObject({ points: 0, gained: 0, limit: 'none', fun: 20 });
    expect(r.coop.pets[petId]!.life.train).toMatchObject({ points: 0, last: sid(1) });
  });

  it('the favourite game adds 15 Fun and sets favourite', () => {
    const { coop, env, petId } = setup({ favGame: MATCH });
    const r = ok(finishGame(coop, petId, match(0), env));
    expect(r.outcome.fun).toBe(20 + 15);
    expect(r.outcome.favourite).toBe(true);
  });

  it('a hand-made favGame 4 (Dance Off, not one of the frozen GAMES) gets no favourite bonus', () => {
    const { coop, env, petId } = setup({ favGame: 4 });
    const r = ok(finishGame(coop, petId, { sessionId: sid(1), gameId: 4, score: 0, gaveUp: false }, env));
    expect(r.outcome.favourite).toBe(false);
    expect(r.outcome.fun).toBe(20);
  });

  it('the daily allowance is 6 points, and the allowance resets next day', () => {
    const { coop: c0, env, petId } = setup({ needs: { hunger: 100, fun: 0, energy: 100 } });
    let coop = c0;
    const outs = [1, 2, 3].map((n) => {
      const r = ok(finishGame(coop, petId, match(TIER2, n), env));
      coop = r.coop;
      return r.outcome;
    });
    expect(outs.map((o) => o.gained)).toEqual([3, 3, 0]);
    expect(outs.map((o) => o.limit)).toEqual(['none', 'none', 'day']);
    expect(outs.map((o) => o.trainingLeft)).toEqual([3, 0, 0]);
    expect(outs[2]!.fun).toBe(30);
    expect(coop.pets[petId]!.pet.stats.wits).toBe(36);
    expect(coop.pets[petId]!.life.train!.points).toBe(6);

    env.advance(24 * H);
    const next = ok(finishGame(coop, petId, match(TIER2, 4), env));
    expect(next.outcome.gained).toBe(3);
    expect(next.coop.pets[petId]!.pet.stats.wits).toBe(39);
    expect(next.coop.pets[petId]!.life.train).toEqual({ day: dayIndex(env.now()), points: 3, charm: 0, last: sid(4) });
  });

  it('a backward clock keeps today\'s use', () => {
    const { coop: c0, env, petId, now } = setup();
    const today = dayIndex(now);
    const coop = patchLife(c0, petId, { train: { day: today + 1, points: 6, charm: 0 } });
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    expect(r.outcome).toMatchObject({ gained: 0, limit: 'day', trainingLeft: 0 });
    expect(r.coop.pets[petId]!.life.train).toEqual({ day: today, points: 6, charm: 0, last: sid(1) });
  });

  it('a far-future record does not lock training out past the next real midnight', () => {
    const { coop: c0, env, petId, now } = setup();
    const today = dayIndex(now);
    const coop = patchLife(c0, petId, { train: { day: today + 300, points: 6, charm: 0 } });
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    expect(r.outcome).toMatchObject({ gained: 0, limit: 'day', trainingLeft: 0 });
    env.advance(24 * H);
    const next = ok(finishGame(r.coop, petId, match(TIER2, 2), env));
    expect(next.outcome).toMatchObject({ gained: 3, limit: 'none', trainingLeft: TUNING.trainPointsPerDay - 3 });
  });

  it('the stat cap: wits 49, then tier 2 → 50 with limit cap', () => {
    const { coop, env, petId } = setup({ wits: 49 });
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    expect(r.coop.pets[petId]!.pet.stats.wits).toBe(50);
    expect(r.outcome).toMatchObject({ points: 3, gained: 1, limit: 'cap', trainingLeft: 5 });
    expect(r.coop.pets[petId]!.life.train!.points).toBe(1);
    const again = ok(finishGame(r.coop, petId, match(TIER2, 2), env));
    expect(again.coop.pets[petId]!.pet.stats.wits).toBe(50);
    expect(again.outcome).toMatchObject({ gained: 0, limit: 'cap' });
  });

  it('the same session twice applies once', () => {
    const { coop, env, petId, now } = setup();
    const first = ok(finishGame(coop, petId, match(TIER2), env));
    const again = ok(finishGame(first.coop, petId, match(TIER2), env));
    expect(again.outcome).toMatchObject({ repeat: true, gained: 0, fun: 0 });
    expect(again.coop).toEqual(first.coop);
    // The runOp stale-write retry: the same result onto a reloaded coop that already carries the session.
    const reloaded = patchLife(coop, petId, { train: { day: dayIndex(now), points: 3, charm: 0, last: sid(1) } });
    const snapshot = structuredClone(reloaded);
    const retry = ok(finishGame(reloaded, petId, match(TIER2), env));
    expect(retry.outcome.repeat).toBe(true);
    expect(retry.coop).toBe(reloaded);
    expect(reloaded).toEqual(snapshot);
    expect(first.outcome.repeat).toBe(false);
  });

  it('finishGame refuses an away, meadow or asleep pet, and changes nothing', () => {
    const { coop, env, petId, now } = setup();
    const cases: [Partial<PetLife>, string][] = [
      [{ away: AWAY }, 'away'], [{ place: 'meadow' }, 'in-meadow'], [{ sleeping: true }, 'asleep'],
      [{ ranAwayAt: now }, 'ran-away'],
    ];
    for (const [life, error] of cases) {
      const c = patchLife(coop, petId, life);
      const snapshot = structuredClone(c);
      expect(finishGame(c, petId, match(TIER2), env)).toEqual({ ok: false, error });
      expect(c).toEqual(snapshot);
    }
    expect(finishGame(coop, 'ffffffffffff', match(TIER2), env)).toEqual({ ok: false, error: 'no-pet' });
  });

  it('a finished game counts as care even when every need is already at its clamp', () => {
    const { coop, env, petId, now } = setup({ needs: { hunger: 0, fun: 100, energy: 0 } });
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    const e = r.coop.pets[petId]!;
    expect(e.life.needs).toEqual({ hunger: 0, fun: 100, energy: 0 });
    expect(e.life.lastCareAt).toBe(now);
    expect(r.outcome).toMatchObject({ fun: 0, gained: 3, repeat: false });
  });

  it('a tired pet still finishes the game it started', () => {
    const { coop, env, petId } = setup({ needs: { hunger: 50, fun: 40, energy: 5 } });
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    expect(r.coop.pets[petId]!.life.needs.energy).toBe(0);
  });

  it('no-game for gameId 9, and bad-result for score -1, 2.5 or a bad sessionId', () => {
    const { coop, env, petId } = setup();
    expect(finishGame(coop, petId, { ...match(10), gameId: 9 }, env)).toEqual({ ok: false, error: 'no-game' });
    for (const score of [-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(finishGame(coop, petId, match(score), env)).toEqual({ ok: false, error: 'bad-result' });
    }
    for (const sessionId of ['', 'abc', 'ABCDEF012345', '0123456789abc', '0123456789ag']) {
      expect(finishGame(coop, petId, { ...match(10), sessionId }, env)).toEqual({ ok: false, error: 'bad-result' });
    }
  });

  it("a lazy pet's gave-up result still applies, with gaveUp in the outcome", () => {
    const { coop, env, petId } = setup({ traits: [LAZY, SHY] });
    const r = ok(finishGame(coop, petId, match(30, 1, true), env));
    expect(r.outcome).toMatchObject({ gaveUp: true, points: 1, gained: 1, fun: 20 });
    expect(r.coop.pets[petId]!.pet.stats.wits).toBe(31);
  });

  it('personality: playful +10 Fun, grumpy -10 Fun, energetic costs 6 Energy', () => {
    const run = (traits: [number, number]) => {
      const { coop, env, petId } = setup({ traits });
      const r = ok(finishGame(coop, petId, match(0), env));
      return { fun: r.outcome.fun, energy: r.coop.pets[petId]!.life.needs.energy };
    };
    expect(run([PLAYFUL, SHY])).toEqual({ fun: 30, energy: 68 });
    expect(run([GRUMPY, SHY])).toEqual({ fun: 10, energy: 68 });
    expect(run([ENERGETIC, SHY])).toEqual({ fun: 20, energy: 74 });
  });

  it('a stat-50 pet still round-trips share and spar codes', () => {
    const { coop, env, petId } = setup({ wits: 49 });
    let c = patchPet(coop, petId, { stats: { brawn: 50, speed: 50, wits: 49, charm: 50 } });
    c = ok(finishGame(c, petId, match(TIER2), env)).coop;
    const pet = c.pets[petId]!.pet;
    expect(pet.stats).toEqual({ brawn: 50, speed: 50, wits: 50, charm: 50 });
    const payload: SharePayload = { kind: 'copy', pet, senderCoopId: c.coopId, senderCoopName: c.coopName };
    const d = decodeShareCode(encodeShareCode(payload));
    if (!d.ok) throw new Error(d.error);
    expect(d.payload.pet.stats).toEqual(pet.stats);
    expect(decodeShareCode(encodeShareCode(d.payload))).toEqual(d);
    expect(() => makeSparPayload(c, petId, ['pounce', 'guard', 'trick'], env)).not.toThrow();
  });
});

describe('finishGame best scores', () => {
  it('stores the first score as best and reports it new', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(coop, petId, match(12), env));
    expect(r.coop.pets[petId]!.life.best).toEqual({ [MATCH]: 12 });
    expect(r.outcome.best).toMatchObject({ score: 12, isNew: true });
  });

  it('a lower score later keeps the best and is not new', () => {
    const { coop, env, petId } = setup();
    const a = ok(finishGame(coop, petId, match(12, 1), env));
    const b = ok(finishGame(a.coop, petId, match(5, 2), env));
    expect(b.coop.pets[petId]!.life.best).toEqual({ [MATCH]: 12 });
    expect(b.outcome.best).toMatchObject({ score: 12, isNew: false, medalUp: false });
  });

  it('finishGame with a medal up adds {k 8, a gameId, b tier}; a new best without a medal change adds nothing', () => {
    const { coop, env, petId, now } = setup();
    const medals = (c: CoopState) => c.pets[petId]!.life.diary?.filter((d) => d.k === 8);
    const low = ok(finishGame(coop, petId, match(12, 1), env));
    expect(medals(low.coop)).toEqual([]);
    const gold = ok(finishGame(coop, petId, match(TIER2, 1), env));
    expect(medals(gold.coop)).toEqual([{ at: now, k: 8, a: MATCH, b: 2 }]);
    const better = ok(finishGame(gold.coop, petId, match(TIER2 + 1, 2), env));
    expect(better.outcome.best).toMatchObject({ isNew: true, medalUp: false });
    expect(medals(better.coop)).toEqual(medals(gold.coop));
    const silver = ok(finishGame(low.coop, petId, match(60, 2), env));
    expect(medals(silver.coop)).toEqual([{ at: now, k: 8, a: MATCH, b: 1 }]);
  });

  it('a medal rise is reported', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(coop, petId, match(TIER2), env));
    expect(r.outcome.best).toMatchObject({ isNew: true, medal: 'gold', medalUp: true });
  });

  it('a repeat finish reports the stored best, not new', () => {
    const { coop, env, petId } = setup();
    const a = ok(finishGame(coop, petId, match(12, 1), env));
    const again = ok(finishGame(a.coop, petId, match(30, 1), env));
    expect(again.outcome.repeat).toBe(true);
    expect(again.outcome.best).toEqual({ score: 12, isNew: false, medal: 'none', medalUp: false });
    expect(again.coop.pets[petId]!.life.best).toEqual({ [MATCH]: 12 });
  });

  it('a score of 0 leaves best absent', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(coop, petId, match(0), env));
    expect(r.coop.pets[petId]!.life.best).toBeUndefined();
    expect(r.outcome.best).toEqual({ score: 0, isNew: false, medal: 'none', medalUp: false });
  });

  it('a gave-up run counts', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(coop, petId, match(8, 1, true), env));
    expect(r.coop.pets[petId]!.life.best).toEqual({ [MATCH]: 8 });
  });
});

/** `coop` with today's goals set by hand, and the progress of one goal. */
const goalsAt = (coop: CoopState, now: number, ids: number[]): CoopState => ({ ...coop, goals: { day: Math.floor(now / 86_400_000), items: ids.map((id) => ({ id, n: 0 })) } });
const goalN = (coop: CoopState, id: number): number | undefined => coop.goals?.items.find((i) => i.id === id)?.n;

describe('daily goal hooks', () => {
  it('a finished game counts as a game, and a medal score also as a medal run', () => {
    const { coop, env, petId, now } = setup();
    const c = goalsAt(coop, now, [1, 2, 6]);
    const none = ok(finishGame(c, petId, match(0, 1), env)).coop;
    expect(goalN(none, 1)).toBe(1);
    expect(goalN(none, 2)).toBe(0);
    const medal = ok(finishGame(c, petId, match(TIER2, 2), env)).coop;
    expect(goalN(medal, 1)).toBe(1);
    expect(goalN(medal, 2)).toBe(1);
  });
  it('a repeat finish does not count again, and an error leaves goals alone', () => {
    const { coop, env, petId, now } = setup();
    const first = ok(finishGame(goalsAt(coop, now, [1, 2, 6]), petId, match(TIER2, 3), env)).coop;
    const again = ok(finishGame(first, petId, match(TIER2, 3), env));
    expect(again.outcome.repeat).toBe(true);
    expect(again.coop).toBe(first);
    expect(goalN(first, 1)).toBe(1);
    expect(finishGame(goalsAt(coop, now, [1]), petId, match(-1, 4), env).ok).toBe(false);
  });
});

describe('finishGame with a worn trinket', () => {
  const ECHO_STONE = 7;
  const CLOUD_WISP = 9;
  const KITE_STRING = 12;

  it('Echo Stone adds 5 Fun to a finished game', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(patchLife(coop, petId, { wearing: ECHO_STONE }), petId, match(TIER2), env));
    expect(r.coop.pets[petId]!.life.needs.fun).toBe(75);
  });
  it('Cloud Wisp costs round(12 x 0.75) Energy', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(patchLife(coop, petId, { wearing: CLOUD_WISP }), petId, match(TIER2), env));
    expect(r.coop.pets[petId]!.life.needs.energy).toBe(80 - Math.round(12 * 0.75));
  });
  it('Kite String raises the day limit shown in the outcome to 8', () => {
    const { coop, env, petId } = setup();
    const r = ok(finishGame(patchLife(coop, petId, { wearing: KITE_STRING }), petId, match(TIER2), env));
    expect(r.outcome.trainingLeft).toBe(5);
  });
});
