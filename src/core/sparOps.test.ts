import { describe, expect, it } from 'vitest';
import { FOODS, TUNING } from '../data';
import { dayIndex, newCoop } from './coop';
import { testEnv } from './env';
import type { Env } from './env';
import { rollPet } from './generate';
import { decodeAnyCode, encodeSparCode, encodeShareCode } from './sharecode';
import type { Plan, SparPayload } from './sharecode';
import { sideOf, simulateSpar } from './spar';
import { LEAGUE } from '../data';
import { LEAGUE_COOP_ID, LEAGUE_TIERS, leaguePayload, partnerPayload } from './league';
import { applySpar, canSpar, checkFriendCode, makeSparPayload, opponentPayload } from './sparOps';
import type { SparMode } from './sparOps';
import type { CoopState, Expedition, PetId } from './types';

const T0 = Date.UTC(2026, 11, 2, 10, 0, 0);
const DAY = 86_400_000;
const PLAN: Plan = ['pounce', 'guard', 'trick'];
const SPECIALS = FOODS.filter((f) => !f.basic);

/** A coop holding pets with the given ids, all fully fed and awake in the Coop. */
function coopWith(name: string, ids: string[], seed: number): { coop: CoopState; env: Env & { advance(ms: number): void } } {
  const env = testEnv(T0, seed);
  const r = newCoop(name, env);
  if (!r.ok) throw new Error(r.error);
  const pets: CoopState['pets'] = {};
  ids.forEach((id, i) => {
    const pet = rollPet({
      id, speciesId: 1 + (i % 3), seed: seed * 10 + i, now: T0, name: `Pet${i}`,
      origin: { coopId: r.coop.coopId, coopName: name, how: 'hatched' },
    });
    pets[id] = { pet, life: { needs: { hunger: 100, fun: 50, energy: 80 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false } };
  });
  return { coop: { ...r.coop, pets }, env };
}

const MINE = 'aaaaaaaaaaaa';
const MATE = 'bbbbbbbbbbbb';
const FRIEND = 'cccccccccccc';

function setup() {
  const me = coopWith('Moon barn', [MINE, MATE], 1);
  const fr = coopWith('Mossy Hollow', [FRIEND], 2);
  return { ...me, fr };
}

/** Friend payloads (fresh nonces) until the fight comes out as wanted for `mine`. */
function friendFight(mine: SparPayload, want: boolean, fr: ReturnType<typeof coopWith>, from = 0): SparPayload {
  for (let i = from; i < 400; i++) {
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const r = simulateSpar(mine, theirs);
    if ((r.winner === sideOf(r, mine)) === want) return theirs;
  }
  throw new Error('no fight found');
}

/** Fresh needs for MINE, so long loops do not wear it out. */
const rested = (c: CoopState, at = T0): CoopState => ({
  ...c, pets: { ...c.pets, [MINE]: { ...c.pets[MINE]!, life: { ...c.pets[MINE]!.life, updatedAt: at, needs: { hunger: 100, fun: 50, energy: 80 } } } },
});

/** `coop` with one pet's life changed. */
const patch = (coop: CoopState, id: PetId, life: Partial<CoopState['pets'][string]['life']>): CoopState => ({
  ...coop, pets: { ...coop.pets, [id]: { ...coop.pets[id]!, life: { ...coop.pets[id]!.life, ...life } } },
});

/** `coop` with one pet's Charm set, so a test doesn't depend on the rolled stat. */
const withCharm = (coop: CoopState, charm: number, id: PetId = MINE): CoopState => {
  const e = coop.pets[id]!;
  return { ...coop, pets: { ...coop.pets, [id]: { ...e, pet: { ...e.pet, stats: { ...e.pet.stats, charm } } } } };
};

function apply(coop: CoopState, env: Env, input: Parameters<typeof applySpar>[1]) {
  const r = applySpar(coop, input, env);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe('canSpar', () => {
  it('returns each reason', () => {
    const { coop } = setup();
    expect(canSpar(coop, MINE, T0)).toEqual({ ok: true });
    expect(canSpar(coop, 'ffffffffffff', T0)).toEqual({ ok: false, reason: 'no-pet' });
    const at = (patch: Partial<CoopState['pets'][string]['life']>): CoopState => ({
      ...coop, pets: { ...coop.pets, [MINE]: { ...coop.pets[MINE]!, life: { ...coop.pets[MINE]!.life, ...patch } } },
    });
    expect(canSpar(at({ place: 'meadow' }), MINE, T0)).toEqual({ ok: false, reason: 'in-meadow' });
    const away: Expedition = {
      id: 'abcdef012345', kind: 'explore', placeId: 1, startedAt: T0, endsAt: T0 + DAY, seed: 1, steps: [], loot: { foods: {} }, fearHit: false,
    };
    expect(canSpar(at({ ranAwayAt: T0 }), MINE, T0)).toEqual({ ok: false, reason: 'ran-away' });
    expect(canSpar(at({ ranAwayAt: T0, away: { ...away, kind: 'search' } }), MINE, T0)).toEqual({ ok: false, reason: 'ran-away' });
    expect(canSpar(at({ away }), MINE, T0)).toEqual({ ok: false, reason: 'away' });
    expect(canSpar(at({ sleeping: true }), MINE, T0)).toEqual({ ok: false, reason: 'asleep' });
    expect(canSpar(at({ needs: { hunger: 100, fun: 100, energy: TUNING.sparMinEnergy - 1 } }), MINE, T0)).toEqual({ ok: false, reason: 'tired' });
    expect(canSpar(at({ needs: { hunger: 100, fun: 100, energy: TUNING.sparMinEnergy } }), MINE, T0)).toEqual({ ok: true });
  });
});

describe('payloads and codes', () => {
  it('makeSparPayload round-trips and uses fresh nonces', () => {
    const { coop, env } = setup();
    const a = makeSparPayload(coop, MINE, PLAN, env);
    const d = decodeAnyCode(encodeSparCode(a));
    expect(d).toEqual({ ok: true, kind: 'spar', payload: a });
    expect(a.senderCoopId).toBe(coop.coopId);
    expect(a.plan).toEqual(PLAN);
    expect(makeSparPayload(coop, MINE, PLAN, env).nonce).not.toBe(a.nonce);
  });

  it('opponentPayload picks a plan and a fresh nonce', () => {
    const { coop, env, fr } = setup();
    const src = { pet: fr.coop.pets[FRIEND]!.pet, senderCoopId: fr.coop.coopId, senderCoopName: 'Mossy Hollow' };
    const a = opponentPayload(src, env);
    const b = opponentPayload(src, env);
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.pet.id).toBe(FRIEND);
    expect(decodeAnyCode(encodeSparCode(a))).toEqual({ ok: true, kind: 'spar', payload: a });
    expect(coop.coopId).not.toBe(a.senderCoopId);
  });

  it('checkFriendCode', () => {
    const { coop, env, fr } = setup();
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    expect(checkFriendCode(coop, encodeSparCode(theirs), null)).toEqual({ ok: true, payload: theirs });
    expect(checkFriendCode(coop, encodeSparCode(makeSparPayload(coop, MINE, PLAN, env)), null)).toEqual({ ok: false, error: 'own-code' });
    const copy = encodeShareCode({ kind: 'copy', pet: theirs.pet, senderCoopId: theirs.senderCoopId, senderCoopName: 'x' });
    expect(checkFriendCode(coop, copy, null)).toEqual({ ok: false, error: 'not-spar' });
    expect(checkFriendCode(coop, 'nonsense', null)).toEqual({ ok: false, error: 'corrupt' });
  });

  it('makeSparPayload makes an opener (replyTo 0) unless given the nonce it answers', () => {
    const { coop, env } = setup();
    expect(makeSparPayload(coop, MINE, PLAN, env).replyTo).toBe(0);
    const reply = makeSparPayload(coop, MINE, PLAN, env, 0xabcdef01);
    expect(reply.replyTo).toBe(0xabcdef01);
    expect(decodeAnyCode(encodeSparCode(reply))).toEqual({ ok: true, kind: 'spar', payload: reply });
  });

  it('opponentPayload is always an opener', () => {
    const { env, fr } = setup();
    const src = { pet: fr.coop.pets[FRIEND]!.pet, senderCoopId: fr.coop.coopId, senderCoopName: 'Mossy Hollow' };
    expect(opponentPayload(src, env).replyTo).toBe(0);
  });

  it('checkFriendCode: an opener is accepted with or without a lock', () => {
    const { coop, fr } = setup();
    const opener = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    expect(checkFriendCode(coop, encodeSparCode(opener), null)).toEqual({ ok: true, payload: opener });
    expect(checkFriendCode(coop, encodeSparCode(opener), 1234)).toEqual({ ok: true, payload: opener });
  });

  it('checkFriendCode: a reply needs the matching locked nonce, else wrong-reply', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const reply = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env, mine.nonce);
    expect(checkFriendCode(coop, encodeSparCode(reply), mine.nonce)).toEqual({ ok: true, payload: reply });
    expect(checkFriendCode(coop, encodeSparCode(reply), null)).toEqual({ ok: false, error: 'wrong-reply' });
    expect(checkFriendCode(coop, encodeSparCode(reply), (mine.nonce + 1) >>> 0)).toEqual({ ok: false, error: 'wrong-reply' });
  });
});

describe('applySpar', () => {
  it('moves needs: fun +15 capped, energy -10 floored', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = friendFight(mine, true, fr);
    const r = apply(coop, env, { mode: 'friend', mine, theirs });
    expect(r.coop.pets[MINE]!.life.needs).toMatchObject({ fun: 50 + TUNING.sparFun, energy: 80 - TUNING.sparEnergy });
    const full: CoopState = { ...coop, pets: { ...coop.pets, [MINE]: { ...coop.pets[MINE]!, life: { ...coop.pets[MINE]!.life, needs: { hunger: 100, fun: 95, energy: 25 } } } } };
    const r2 = apply(full, env, { mode: 'friend', mine, theirs });
    expect(r2.coop.pets[MINE]!.life.needs).toMatchObject({ fun: 100, energy: 25 - TUNING.sparEnergy });
    expect(r.coop.pets[MATE]).toEqual(coop.pets[MATE]);
  });

  it('friend spar win adds {k 9, a 1}; a repeat adds nothing; practice gives one pet a 1 and the other a 0', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const win = apply(coop, env, { mode: 'friend', mine, theirs: friendFight(mine, true, fr) });
    expect(win.coop.pets[MINE]!.life.diary).toEqual([{ at: T0, k: 9, a: 1 }]);
    expect(win.coop.pets[MATE]!.life.diary).toBeUndefined();
    const loss = apply(coop, env, { mode: 'friend', mine, theirs: friendFight(mine, false, fr) });
    expect(loss.coop.pets[MINE]!.life.diary).toEqual([{ at: T0, k: 9, a: 0 }]);

    const theirs = friendFight(mine, true, fr);
    const first = apply(coop, env, { mode: 'friend', mine, theirs });
    const again = apply(first.coop, env, { mode: 'friend', mine, theirs });
    expect(again.repeat).toBe(true);
    expect(again.coop.pets[MINE]!.life.diary).toEqual(first.coop.pets[MINE]!.life.diary);

    const a = makeSparPayload(coop, MINE, PLAN, env);
    const b = makeSparPayload(coop, MATE, ['trick', 'trick', 'trick'], env);
    const pr = apply(coop, env, { mode: 'practice', mine: a, theirs: b, myOtherPetId: MATE });
    const got = [MINE, MATE].map((id) => pr.coop.pets[id]!.life.diary);
    expect(got.map((d) => d!.length)).toEqual([1, 1]);
    expect(got.map((d) => d![0]!.a).sort()).toEqual([0, 1]);
    expect(got[0]![0]!.a).toBe(pr.won ? 1 : 0);
  });

  it('records w/l and ribbons: friend win +1, loss none, practice none', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const win = apply(coop, env, { mode: 'friend', mine, theirs: friendFight(mine, true, fr) });
    expect(win.won).toBe(true);
    expect(win.ribbon).toBe(true);
    expect(win.coop.pets[MINE]!.life.spar).toEqual({ w: 1, l: 0, ribbons: 1 });
    const mine2 = makeSparPayload(coop, MINE, PLAN, env);
    const loss = apply(coop, env, { mode: 'friend', mine: mine2, theirs: friendFight(mine2, false, fr) });
    expect(loss.won).toBe(false);
    expect(loss.ribbon).toBe(false);
    expect(loss.coop.pets[MINE]!.life.spar).toEqual({ w: 0, l: 1, ribbons: 0 });

    const a = makeSparPayload(coop, MINE, PLAN, env);
    const b = makeSparPayload(coop, MATE, ['trick', 'trick', 'trick'], env);
    const pr = apply(coop, env, { mode: 'practice', mine: a, theirs: b, myOtherPetId: MATE });
    expect(pr.ribbon).toBe(false);
    const sa = pr.coop.pets[MINE]!.life.spar!;
    const sb = pr.coop.pets[MATE]!.life.spar!;
    expect(sa.ribbons + sb.ribbons).toBe(0);
    expect(sa.w + sb.w).toBe(1);
    expect(sa.l + sb.l).toBe(1);
    // both pets get needs in practice
    expect(pr.coop.pets[MATE]!.life.needs).toMatchObject({ fun: 65, energy: 70 });
    expect(pr.coop.rivals ?? []).toEqual([]);
    expect(pr.coop.sparRewardsToday).toBe(1);
  });

  it('the 4th spar of a day gives no food; the next day resets', () => {
    const { coop: c0, env, fr } = setup();
    let coop = c0;
    const stock = (c: CoopState): number => SPECIALS.reduce((n, f) => n + (c.inventory[f.id] ?? 0), 0);
    const before = stock(coop);
    const outcomes: (number | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      const mine = makeSparPayload(coop, MINE, PLAN, env);
      const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
      const r = apply(rested(coop), env, { mode: 'friend', mine, theirs });
      outcomes.push(r.rewardFood);
      coop = r.coop;
    }
    expect(outcomes.slice(0, 3).every((f) => f !== undefined && SPECIALS.some((s) => s.id === f))).toBe(true);
    expect(outcomes[3]).toBeUndefined();
    expect(stock(coop)).toBe(before + 3);
    expect(coop.sparRewardsToday).toBe(3);
    env.advance(DAY);
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const r = apply(rested(coop, env.now()), env, { mode: 'friend', mine, theirs: makeSparPayload(fr.coop, FRIEND, PLAN, fr.env) });
    expect(r.rewardFood).toBeDefined();
    expect(r.coop.sparDay).toBe(dayIndex(env.now()));
    expect(r.coop.sparRewardsToday).toBe(1);
  });

  it('the same pair twice is a repeat and changes nothing', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const first = apply(coop, env, { mode: 'friend', mine, theirs });
    expect(first.repeat).toBe(false);
    env.advance(60_000);
    const again = apply(first.coop, env, { mode: 'friend', mine, theirs });
    expect(again.repeat).toBe(true);
    expect(again.coop).toEqual(first.coop);
    expect(again.won).toBe(first.won);
    expect(again.result.key).toBe(first.result.key);
    // the friend's view of the same fight (sides swapped) is a repeat too
    expect(apply(first.coop, env, { mode: 'friend', mine: theirs, theirs: mine }).repeat).toBe(true);
  });

  it('a friend spar gives my pet +1 Charm', () => {
    const { coop: c0, env, fr } = setup();
    const coop = withCharm(c0, 20);
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const r = apply(coop, env, { mode: 'friend', mine, theirs });
    expect(r.coop.pets[MINE]!.pet.stats.charm).toBe(21);
    expect(r.coop.pets[MINE]!.life.train).toEqual({ day: dayIndex(env.now()), points: 0, charm: 1 });
    expect(r.coop.pets[MINE]!.life.needs).toMatchObject({ fun: 50 + TUNING.sparFun, energy: 80 - TUNING.sparEnergy });
    expect(r.coop.pets[FRIEND]).toBeUndefined();
    // The fight itself is unchanged: Charm is trained after the sim, from the payloads as they were.
    expect(r.result).toEqual(simulateSpar(mine, theirs));
  });

  it('a rival spar gives my pet +1 Charm, practice gives none, and a replay gives none', () => {
    const { coop: c0, env, fr } = setup();
    const coop = withCharm(withCharm(c0, 20), 20, MATE);
    const t1 = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const friend = apply(coop, env, { mode: 'friend', mine: makeSparPayload(coop, MINE, PLAN, env), theirs: t1 });
    const opp = opponentPayload({ pet: t1.pet, senderCoopId: t1.senderCoopId, senderCoopName: t1.senderCoopName }, env);
    const rival = apply(rested(friend.coop), env, { mode: 'rival', mine: makeSparPayload(friend.coop, MINE, PLAN, env), theirs: opp });
    expect(rival.coop.pets[MINE]!.pet.stats.charm).toBe(22);

    const a = makeSparPayload(coop, MINE, PLAN, env);
    const b = makeSparPayload(coop, MATE, PLAN, env);
    const pr = apply(coop, env, { mode: 'practice', mine: a, theirs: b, myOtherPetId: MATE });
    expect(pr.coop.pets[MINE]!.pet.stats.charm).toBe(20);
    expect(pr.coop.pets[MATE]!.pet.stats.charm).toBe(20);
    expect(pr.coop.pets[MINE]!.life.train).toBeUndefined();

    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const first = apply(coop, env, { mode: 'friend', mine, theirs });
    const replay = apply(first.coop, env, { mode: 'friend', mine, theirs });
    expect(replay.repeat).toBe(true);
    expect(replay.coop.pets[MINE]!.pet.stats.charm).toBe(21);
  });

  it('solo modes refuse tired or sleeping pets at Start', () => {
    const { coop, env } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const b = makeSparPayload(coop, MATE, PLAN, env);
    expect(applySpar(patch(coop, MATE, { sleeping: true }), { mode: 'practice', mine, theirs: b, myOtherPetId: MATE }, env)).toEqual({ ok: false, error: 'asleep' });
    expect(applySpar(patch(coop, MINE, { needs: { hunger: 100, fun: 100, energy: 5 } }), { mode: 'practice', mine, theirs: b, myOtherPetId: MATE }, env)).toEqual({ ok: false, error: 'tired' });
  });

  it('friend mode checked energy and sleep at Lock: a pet that tired since still fights, energy floored at 0', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const tired = apply(patch(coop, MINE, { needs: { hunger: 100, fun: 100, energy: 5 } }), env, { mode: 'friend', mine, theirs });
    expect(tired.coop.pets[MINE]!.life.needs.energy).toBe(0);
    expect(apply(patch(coop, MINE, { sleeping: true }), env, { mode: 'friend', mine, theirs }).repeat).toBe(false);
    // Still refused: a pet that left the Coop or is gone.
    expect(applySpar(patch(coop, MINE, { place: 'meadow' }), { mode: 'friend', mine, theirs }, env)).toEqual({ ok: false, error: 'in-meadow' });
    expect(applySpar(patch(coop, MINE, { ranAwayAt: T0 }), { mode: 'friend', mine, theirs }, env)).toEqual({ ok: false, error: 'ran-away' });
    const away: Expedition = {
      id: 'abcdef012345', kind: 'explore', placeId: 1, startedAt: T0, endsAt: T0 + DAY, seed: 1, steps: [], loot: { foods: {} }, fearHit: false,
    };
    expect(applySpar(patch(coop, MINE, { away }), { mode: 'friend', mine, theirs }, env)).toEqual({ ok: false, error: 'away' });
    const { [MINE]: _gone, ...rest } = coop.pets;
    expect(applySpar({ ...coop, pets: rest }, { mode: 'friend', mine, theirs }, env)).toEqual({ ok: false, error: 'no-pet' });
  });

  it("friend mode refuses a friend's code already used in another fight, but replays the exact same fight", () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const first = apply(coop, env, { mode: 'friend', mine, theirs });
    const fresh = makeSparPayload(first.coop, MINE, PLAN, env);
    expect(applySpar(first.coop, { mode: 'friend', mine: fresh, theirs }, env)).toEqual({ ok: false, error: 'used-code' });
    expect(apply(first.coop, env, { mode: 'friend', mine, theirs }).repeat).toBe(true);
    // A new code from the friend is fine.
    const next = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    expect(apply(first.coop, env, { mode: 'friend', mine: fresh, theirs: next }).repeat).toBe(false);
  });

  it('friend mode: a reply fights only the locked payload it answers', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const reply = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env, mine.nonce);
    // No lock, or a different lock: refused, nothing changes.
    expect(applySpar(coop, { mode: 'friend', mine, theirs: reply }, env)).toEqual({ ok: false, error: 'wrong-reply' });
    expect(applySpar(coop, { mode: 'friend', mine, theirs: reply, lockedNonce: null }, env)).toEqual({ ok: false, error: 'wrong-reply' });
    expect(applySpar(coop, { mode: 'friend', mine, theirs: reply, lockedNonce: (mine.nonce + 1) >>> 0 }, env)).toEqual({ ok: false, error: 'wrong-reply' });
    // The lock matches but the fight would use a different payload of mine: refused too.
    const other = makeSparPayload(coop, MINE, PLAN, env);
    expect(applySpar(coop, { mode: 'friend', mine: other, theirs: reply, lockedNonce: mine.nonce }, env)).toEqual({ ok: false, error: 'wrong-reply' });
    // With the matching lock it fights.
    expect(apply(coop, env, { mode: 'friend', mine, theirs: reply, lockedNonce: mine.nonce }).repeat).toBe(false);
  });

  it('friend mode: an opener fights with or without a lock', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const opener = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    expect(apply(coop, env, { mode: 'friend', mine, theirs: opener, lockedNonce: null }).repeat).toBe(false);
    expect(apply(coop, env, { mode: 'friend', mine, theirs: opener, lockedNonce: mine.nonce }).repeat).toBe(false);
  });

  it('replyTo is not a sim input: the same fight with any replyTo has the same result', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    // Everything but the echoed payloads (which carry replyTo) must match.
    const fight = (x: SparPayload, y: SparPayload) => {
      const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
      return rest;
    };
    const base = fight(mine, theirs);
    expect(fight(mine, { ...theirs, replyTo: mine.nonce })).toEqual(base);
    expect(fight({ ...mine, replyTo: 7 }, { ...theirs, replyTo: 0xffffffff })).toEqual(base);
  });

  it('rivals: friend upserts by pet id with the latest code, capped at 12', () => {
    const { coop, env, fr } = setup();
    let c = coop;
    const m1 = makeSparPayload(c, MINE, PLAN, env);
    const t1 = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    c = apply(c, env, { mode: 'friend', mine: m1, theirs: t1, theirCode: encodeSparCode(t1) }).coop;
    expect(c.rivals).toHaveLength(1);
    expect(c.rivals![0]).toMatchObject({ petId: FRIEND, name: 'Pet0', coopName: 'Mossy Hollow', lastAt: env.now() });
    expect(c.rivals![0]!.w + c.rivals![0]!.l).toBe(1);
    env.advance(1000);
    const m2 = makeSparPayload(c, MINE, PLAN, env);
    const t2 = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    c = apply(rested(c), env, { mode: 'friend', mine: m2, theirs: t2, theirCode: encodeSparCode(t2) }).coop;
    expect(c.rivals).toHaveLength(1);
    expect(c.rivals![0]!.code).toBe(encodeSparCode(t2));
    expect(c.rivals![0]!.w + c.rivals![0]!.l).toBe(2);
    expect(c.rivals![0]!.lastAt).toBe(env.now());

    // cap: 14 more distinct friends; the oldest lastAt go first
    for (let i = 0; i < 14; i++) {
      env.advance(1000);
      const id = (0x100000000000 + i).toString(16).padStart(12, '0');
      const other = coopWith('F' + i, [id], 50 + i);
      const m = makeSparPayload(c, MINE, PLAN, env);
      c = apply(rested(c), env, { mode: 'friend', mine: m, theirs: makeSparPayload(other.coop, id, PLAN, other.env) }).coop;
    }
    expect(c.rivals).toHaveLength(TUNING.rivalsMax);
    expect(c.rivals!.some((r) => r.petId === FRIEND)).toBe(false);
  });

  it('rival mode updates w/l and lastAt, keeps the code', () => {
    const { coop, env, fr } = setup();
    const t1 = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const code = encodeSparCode(t1);
    let c = apply(coop, env, { mode: 'friend', mine: makeSparPayload(coop, MINE, PLAN, env), theirs: t1, theirCode: code }).coop;
    env.advance(5000);
    const rival = c.rivals![0]!;
    const opp = opponentPayload({ pet: t1.pet, senderCoopId: t1.senderCoopId, senderCoopName: t1.senderCoopName }, env);
    const mine = makeSparPayload(c, MINE, PLAN, env);
    const r = apply(rested(c), env, { mode: 'rival', mine, theirs: opp });
    c = r.coop;
    expect(c.rivals).toHaveLength(1);
    expect(c.rivals![0]).toMatchObject({ code, lastAt: env.now(), w: rival.w + (r.won ? 1 : 0), l: rival.l + (r.won ? 0 : 1) });
    expect(r.ribbon).toBe(r.won);
  });

  it('sparSeen keeps the last 50', () => {
    const { coop, env, fr } = setup();
    let c = coop;
    const keys: string[] = [];
    for (let i = 0; i < 52; i++) {
      const r = apply(rested(c), env, { mode: 'friend', mine: makeSparPayload(c, MINE, PLAN, env), theirs: makeSparPayload(fr.coop, FRIEND, PLAN, fr.env) });
      keys.push(r.result.key);
      c = r.coop;
    }
    expect(c.sparSeen).toHaveLength(TUNING.sparSeenMax);
    expect(c.sparSeen).toEqual(keys.slice(-TUNING.sparSeenMax));
  });
});

describe('hardening', () => {
  it('friend and rival modes refuse a payload from your own coop', () => {
    const { coop, env } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const own = makeSparPayload(coop, MATE, PLAN, env);
    expect(applySpar(coop, { mode: 'friend', mine, theirs: own }, env)).toEqual({ ok: false, error: 'own-code' });
    expect(applySpar(coop, { mode: 'rival', mine, theirs: own }, env)).toEqual({ ok: false, error: 'own-code' });
  });

  it('practice needs a matching coop-mate opponent', () => {
    const { coop, env, fr } = setup();
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const mate = makeSparPayload(coop, MATE, PLAN, env);
    const foreign = makeSparPayload(fr.coop, FRIEND, PLAN, fr.env);
    const bad = { ok: false, error: 'bad-opponent' };
    expect(applySpar(coop, { mode: 'practice', mine, theirs: mate }, env)).toEqual(bad);
    expect(applySpar(coop, { mode: 'practice', mine, theirs: mate, myOtherPetId: FRIEND }, env)).toEqual(bad);
    expect(applySpar(coop, { mode: 'practice', mine, theirs: foreign, myOtherPetId: FRIEND }, env)).toEqual(bad);
    expect(applySpar(coop, { mode: 'practice', mine, theirs: mine, myOtherPetId: MINE }, env)).toEqual(bad);
  });

  it('a replayed practice fight changes nothing', () => {
    const { coop, env } = setup();
    const a = makeSparPayload(coop, MINE, PLAN, env);
    const b = makeSparPayload(coop, MATE, PLAN, env);
    const first = apply(coop, env, { mode: 'practice', mine: a, theirs: b, myOtherPetId: MATE });
    const again = apply(first.coop, env, { mode: 'practice', mine: a, theirs: b, myOtherPetId: MATE });
    expect(again.repeat).toBe(true);
    expect(again.coop).toEqual(first.coop);
  });
});

describe('league and partner fights', () => {
  const strong = (coop: CoopState, id: PetId = MINE): CoopState => {
    const e = coop.pets[id]!;
    const stats = Object.fromEntries(Object.keys(e.pet.stats).map((k) => [k, 100])) as unknown as typeof e.pet.stats;
    return { ...coop, pets: { ...coop.pets, [id]: { ...e, pet: { ...e.pet, stats } } } };
  };
  const weak = (coop: CoopState): CoopState => {
    const e = coop.pets[MINE]!;
    const stats = Object.fromEntries(Object.keys(e.pet.stats).map((k) => [k, 0])) as unknown as typeof e.pet.stats;
    return { ...coop, pets: { ...coop.pets, [MINE]: { ...e, pet: { ...e.pet, stats } } } };
  };
  const mineOf = (c: CoopState, env: Env) => makeSparPayload(c, MINE, PLAN, env);
  /** A league payload for `index` that gives the wanted outcome for `mine`. */
  function leagueFight(mine: SparPayload, index: number, env: Env, want = true): SparPayload {
    for (let i = 0; i < 400; i++) {
      const t = leaguePayload(index, env);
      const r = simulateSpar(mine, t);
      if ((r.winner === sideOf(r, mine)) === want) return t;
    }
    throw new Error('no fight found');
  }
  const beat = (c: CoopState, index: number, env: Env): CoopState => {
    const mine = mineOf(c, env);
    return apply(rested(c), env, { mode: 'league', mine, theirs: leagueFight(mine, index, env), leagueIndex: index }).coop;
  };

  it('clearing a league tier adds {k 10, a tier}; champion adds {k 10, a LEAGUE_TIERS, b 1}', () => {
    const { coop: c0, env } = setup();
    let coop = strong(c0);
    const ordered = [...LEAGUE].sort((x, y) => x.tier - y.tier || x.index - y.index).map((o) => o.index);
    for (const i of ordered) coop = beat(coop, i, env);
    const entries = coop.pets[MINE]!.life.diary!.filter((d) => d.k === 10);
    expect(entries.map(({ k, a, b }) => ({ k, a, b }))).toEqual([
      ...Array.from({ length: LEAGUE_TIERS - 1 }, (_, t) => ({ k: 10, a: t + 1, b: undefined })),
      { k: 10, a: LEAGUE_TIERS, b: 1 },
    ]);
    expect(coop.pets[MATE]!.life.diary).toBeUndefined();
  });

  it('applies needs and the food cap, marks the win, gives a ribbon once, and trains Charm', () => {
    const { coop: c0, env } = setup();
    const coop = withCharm(strong(c0), 20);
    const mine = mineOf(coop, env);
    const r = apply(coop, env, { mode: 'league', mine, theirs: leagueFight(mine, 0, env), leagueIndex: 0 });
    expect(r.won).toBe(true);
    expect(r.ribbon).toBe(true);
    expect(r.league).toEqual({ firstWin: true, tierUp: null, champion: false });
    const life = r.coop.pets[MINE]!.life;
    expect(life.league).toEqual({ tier: 1, beaten: [0] });
    expect(life.needs.energy).toBeLessThan(80);
    expect(life.spar!.ribbons).toBe(1);
    expect(r.coop.pets[MINE]!.pet.stats.charm).toBe(21);
    expect(r.coop.sparRewardsToday).toBe(1);
    expect(r.coop.rivals).toEqual([]);
    const again = r.coop;
    const m2 = mineOf(again, env);
    const r2 = apply(rested(again), env, { mode: 'league', mine: m2, theirs: leagueFight(m2, 0, env), leagueIndex: 0 });
    expect(r2.ribbon).toBe(false);
    expect(r2.league!.firstWin).toBe(false);
    expect(r2.coop.pets[MINE]!.life.league).toEqual({ tier: 1, beaten: [0] });
  });

  it('repeating the same league fight gives no second ribbon and no second unlock', () => {
    const { coop: c0, env } = setup();
    let coop = strong(c0);
    const first = LEAGUE.filter((o) => o.tier === 1).map((o) => o.index);
    for (const i of first.slice(0, 2)) coop = beat(coop, i, env);
    const mine = mineOf(rested(coop), env);
    const input = { mode: 'league' as const, mine, theirs: leagueFight(mine, first[2]!, env), leagueIndex: first[2]! };
    const r1 = apply(rested(coop), env, input);
    expect(r1.league).toEqual({ firstWin: true, tierUp: 2, champion: false });
    const r2 = apply(rested(r1.coop), env, input);
    expect(r2.repeat).toBe(true);
    expect(r2.ribbon).toBe(false);
    expect(r2.coop.pets[MINE]!.life.league).toEqual({ tier: 2, beaten: first });
    expect(r2.coop.pets[MINE]!.life.spar!.ribbons).toBe(3);
  });

  it('three tier-1 wins reach tier 2, and a loss changes no progress', () => {
    const { coop: c0, env } = setup();
    let coop = strong(c0);
    const first = LEAGUE.filter((o) => o.tier === 1).map((o) => o.index);
    for (const i of first) coop = beat(coop, i, env);
    expect(coop.pets[MINE]!.life.league).toEqual({ tier: 2, beaten: first });
    const lost = weak(coop);
    const mine = mineOf(lost, env);
    const r = apply(rested(lost), env, { mode: 'league', mine, theirs: leagueFight(mine, 3, env, false), leagueIndex: 3 });
    expect(r.won).toBe(false);
    expect(r.ribbon).toBe(false);
    expect(r.coop.pets[MINE]!.life.league).toEqual({ tier: 2, beaten: first });
  });

  it('refuses a locked tier and a forged or foreign opponent', () => {
    const { coop, env } = setup();
    const mine = mineOf(coop, env);
    expect(applySpar(coop, { mode: 'league', mine, theirs: leaguePayload(3, env), leagueIndex: 3 }, env)).toEqual({ ok: false, error: 'locked' });
    const real = leaguePayload(0, env);
    const forged = { ...real, pet: { ...real.pet, stats: { ...real.pet.stats, brawn: (real.pet.stats.brawn + 7) % 100 } } };
    expect(applySpar(coop, { mode: 'league', mine, theirs: forged, leagueIndex: 0 }, env)).toEqual({ ok: false, error: 'bad-opponent' });
    expect(applySpar(coop, { mode: 'league', mine, theirs: leaguePayload(1, env), leagueIndex: 0 }, env)).toEqual({ ok: false, error: 'bad-opponent' });
    expect(applySpar(coop, { mode: 'league', mine, theirs: { ...real, senderCoopId: 'eeeeeeee' }, leagueIndex: 0 }, env))
      .toEqual({ ok: false, error: 'bad-opponent' });
    expect(applySpar(coop, { mode: 'league', mine, theirs: real }, env)).toEqual({ ok: false, error: 'bad-opponent' });
  });

  it('a partner fight counts toward the food cap but gives no ribbon, Charm or league change', () => {
    const { coop: c0, env } = setup();
    const coop = withCharm(strong(c0), 20);
    const mine = mineOf(coop, env);
    const theirs = partnerPayload(mine.pet, env);
    const r = apply(coop, env, { mode: 'partner', mine, theirs });
    expect(r.ribbon).toBe(false);
    expect(r.league).toBeUndefined();
    const life = r.coop.pets[MINE]!.life;
    expect(life.league).toBeUndefined();
    expect(r.coop.pets[MINE]!.pet.stats.charm).toBe(20);
    expect(life.spar!.ribbons).toBe(0);
    expect(r.coop.sparRewardsToday).toBe(1);
    expect(r.coop.rivals).toEqual([]);
    // an exact repeat changes nothing
    const rep = apply(r.coop, env, { mode: 'partner', mine, theirs });
    expect(rep.repeat).toBe(true);
    expect(rep.coop).toBe(r.coop);
  });

  it('refuses a partner that is not a computer opponent or is one of mine', () => {
    const { coop, env } = setup();
    const mine = mineOf(coop, env);
    const p = partnerPayload(mine.pet, env);
    expect(applySpar(coop, { mode: 'partner', mine, theirs: { ...p, senderCoopId: 'eeeeeeee' } }, env)).toEqual({ ok: false, error: 'bad-opponent' });
    expect(applySpar(coop, { mode: 'partner', mine, theirs: { ...p, pet: { ...p.pet, id: MATE } } }, env)).toEqual({ ok: false, error: 'bad-opponent' });
    expect(applySpar(coop, { mode: 'partner', mine, theirs: { ...p, pet: { ...p.pet, id: MINE } } }, env)).toEqual({ ok: false, error: 'bad-opponent' });
  });

  it('a coop with the reserved id can still fight both', () => {
    const { coop: c0, env } = setup();
    const coop = { ...strong(c0), coopId: LEAGUE_COOP_ID };
    const mine = mineOf(coop, env);
    expect(applySpar(coop, { mode: 'league', mine, theirs: leagueFight(mine, 0, env), leagueIndex: 0 }, env).ok).toBe(true);
    expect(applySpar(coop, { mode: 'partner', mine, theirs: partnerPayload(mine.pet, env) }, env).ok).toBe(true);
  });

  it('readiness refusals apply', () => {
    const { coop, env } = setup();
    const mine = mineOf(coop, env);
    const theirs = leaguePayload(0, env);
    const go = (c: CoopState) => applySpar(c, { mode: 'league', mine, theirs, leagueIndex: 0 }, env);
    expect(go(patch(coop, MINE, { place: 'meadow' }))).toEqual({ ok: false, error: 'in-meadow' });
    expect(go(patch(coop, MINE, { sleeping: true }))).toEqual({ ok: false, error: 'asleep' });
    expect(go(patch(coop, MINE, { needs: { hunger: 100, fun: 50, energy: 0 } }))).toEqual({ ok: false, error: 'tired' });
  });
});

/** `coop` with today's goals set by hand, and the progress of one goal. */
const goalsAt = (coop: CoopState, now: number, ids: number[]): CoopState => ({ ...coop, goals: { day: Math.floor(now / 86_400_000), items: ids.map((id) => ({ id, n: 0 })) } });
const goalN = (coop: CoopState, id: number): number | undefined => coop.goals?.items.find((i) => i.id === id)?.n;

describe('daily goal hooks', () => {
  it('a spar counts, a win also counts as a win, a loss does not, a repeat does not', () => {
    const { coop, env, fr } = setup();
    const c = goalsAt(coop, T0, [11, 12, 1]);
    const mine = makeSparPayload(coop, MINE, PLAN, env);
    const theirs = friendFight(mine, true, fr);
    const win = apply(c, env, { mode: 'friend', mine, theirs });
    expect(goalN(win.coop, 11)).toBe(1);
    expect(goalN(win.coop, 12)).toBe(1);
    const mine2 = makeSparPayload(coop, MINE, PLAN, env);
    const loss = apply(c, env, { mode: 'friend', mine: mine2, theirs: friendFight(mine2, false, fr) });
    expect(goalN(loss.coop, 11)).toBe(1);
    expect(goalN(loss.coop, 12)).toBe(0);
    const again = apply(win.coop, env, { mode: 'friend', mine, theirs });
    expect(again.repeat).toBe(true);
    expect(goalN(again.coop, 11)).toBe(1);
  });
});
