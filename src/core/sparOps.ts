import { FOODS, LEAGUE, TUNING } from '../data';
import { DK } from '../data/diaryKinds';
import { dayIndex } from './day';
import { withDiary } from './diary';
import type { Env } from './env';
import { noteEvents } from './tally';
import { hash32 } from './hash';
import { LEAGUE_COOP_ID, LEAGUE_TIERS, afterWin, canChallenge, progressOf } from './league';
import { advance, readiness } from './needs';
import { createRng } from './rng';
import { SPAR_SIM_VERSION, decodeAnyCode, encodeSparCode } from './sharecode';
import type { DecodeError, Plan, SparPayload } from './sharecode';
import { pickPlan, sideOf, simulateSpar } from './spar';
import type { SparResult } from './spar';
import { trainCharm } from './training';
import type { ActivityRefusal, CoopId, CoopState, OpResult, Pet, PetEntry, PetId, Rival } from './types';

export type SparMode = 'friend' | 'practice' | 'rival' | 'league' | 'partner';
/** 'no-pet' | 'in-meadow' | 'away' | 'ran-away' | 'asleep' | 'tired', shared with the expedition check. */
export type SparRefusal = ActivityRefusal;
export type FriendCodeError = DecodeError | 'not-spar' | 'own-code' | 'wrong-reply';

const SPECIAL_FOODS = FOODS.filter((f) => !f.basic);
const clamp = (n: number): number => Math.min(100, Math.max(0, n));

export function canSpar(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: SparRefusal } {
  return readiness(coop.pets[petId], now, TUNING.sparMinEnergy);
}

/** Round-trips through the spar code, so the payload holds exactly what a code can carry. */
export function normalised(p: SparPayload): SparPayload {
  const d = decodeAnyCode(encodeSparCode(p));
  if (!d.ok || d.kind !== 'spar') throw new Error('spar payload does not round-trip');
  return d.payload;
}

/**
 * A fresh snapshot of one of your pets with your plan and a fresh nonce. `replyTo` is 0 for an opener, or the
 * nonce of the friend's code this one answers.
 */
export function makeSparPayload(coop: CoopState, petId: PetId, plan: Plan, env: Env, replyTo = 0): SparPayload {
  const entry = coop.pets[petId];
  if (!entry) throw new Error(`no pet ${petId}`);
  const { pet } = advance(entry, env.now());
  return normalised({
    pet, senderCoopId: coop.coopId, senderCoopName: coop.coopName, plan, nonce: env.randomU32() >>> 0, simVersion: SPAR_SIM_VERSION, replyTo,
  });
}

/** A solo opponent: the pet snapshot with a personality-weighted plan, seeded by its own fresh nonce. */
export function opponentPayload(src: { pet: Pet; senderCoopId: CoopId; senderCoopName: string }, env: Env): SparPayload {
  const nonce = env.randomU32() >>> 0;
  return normalised({
    pet: src.pet, senderCoopId: src.senderCoopId, senderCoopName: src.senderCoopName,
    plan: pickPlan(src.pet, createRng(nonce)), nonce, simVersion: SPAR_SIM_VERSION, replyTo: 0,
  });
}

/**
 * A reply (replyTo ≠ 0) answers one locked code: it can only be fought with the plan locked under that nonce.
 * An opener (replyTo 0) fights with or without a lock.
 */
export function isWrongReply(theirs: SparPayload, lockedNonce: number | null): boolean {
  return theirs.replyTo !== 0 && theirs.replyTo !== lockedNonce;
}

/** Check a friend's code before fighting it. `lockedNonce` is the nonce of your locked plan, or null. */
export function checkFriendCode(
  coop: CoopState, code: string, lockedNonce: number | null,
): { ok: true; payload: SparPayload } | { ok: false; error: FriendCodeError } {
  const d = decodeAnyCode(code);
  if (!d.ok) return { ok: false, error: d.error };
  if (d.kind !== 'spar') return { ok: false, error: 'not-spar' };
  if (d.payload.senderCoopId === coop.coopId) return { ok: false, error: 'own-code' };
  if (isWrongReply(d.payload, lockedNonce)) return { ok: false, error: 'wrong-reply' };
  return { ok: true, payload: d.payload };
}

function withNeeds(entry: PetEntry, now: number, won: boolean, ribbon: boolean): PetEntry {
  const adv = advance(entry, now);
  const n = adv.life.needs;
  const prev = adv.life.spar ?? { w: 0, l: 0, ribbons: 0 };
  return {
    pet: adv.pet,
    life: {
      ...adv.life,
      needs: { ...n, fun: clamp(n.fun + TUNING.sparFun), energy: clamp(n.energy - TUNING.sparEnergy) },
      spar: { w: prev.w + (won ? 1 : 0), l: prev.l + (won ? 0 : 1), ribbons: prev.ribbons + (ribbon ? 1 : 0) },
    },
  };
}

function upsertRival(
  rivals: Rival[], mode: SparMode, theirs: SparPayload, code: string, won: boolean, now: number,
): Rival[] {
  if (mode === 'practice' || mode === 'league' || mode === 'partner') return rivals;
  const old = rivals.find((r) => r.petId === theirs.pet.id);
  const base = old ?? { code, petId: theirs.pet.id, name: '', speciesId: 0, coopName: '', lastAt: now, w: 0, l: 0 };
  const next: Rival = {
    ...base,
    // Friend mode refreshes the snapshot; rival mode keeps the stored code.
    ...(mode === 'friend'
      ? { code, name: theirs.pet.name, speciesId: theirs.pet.genes.speciesId, coopName: theirs.senderCoopName }
      : {}),
    lastAt: now,
    // Your record against this rival.
    w: base.w + (won ? 1 : 0),
    l: base.l + (won ? 0 : 1),
  };
  if (mode === 'rival' && !old) return rivals;
  const list = [...rivals.filter((r) => r.petId !== next.petId), next];
  // Newest first by lastAt, then drop the oldest beyond the cap.
  return list.sort((a, b) => b.lastAt - a.lastAt).slice(0, TUNING.rivalsMax);
}

/**
 * Simulate and apply a fight once. Errors: a SparRefusal, 'own-code', 'bad-opponent' (practice), 'used-code'
 * (friend: their code was already used in a different fight) or 'wrong-reply' (friend: their code answers a plan
 * other than `lockedNonce`, or `mine` is not that locked plan). An exact repeat replays and changes nothing.
 */
export function applySpar(
  coop: CoopState,
  input: {
    mode: SparMode; mine: SparPayload; theirs: SparPayload; myOtherPetId?: PetId; theirCode?: string; lockedNonce?: number | null;
    leagueIndex?: number;
  },
  env: Env,
): OpResult<{
  result: SparResult; mySide: 'a' | 'b'; won: boolean; repeat: boolean; rewardFood?: number; ribbon: boolean;
  league?: { firstWin: boolean; tierUp: number | null; champion: boolean };
}> {
  const { mode, mine, theirs } = input;
  if (mode === 'friend' && theirs.replyTo !== 0) {
    const locked = input.lockedNonce ?? null;
    if (isWrongReply(theirs, locked) || mine.nonce !== locked) return { ok: false, error: 'wrong-reply' };
  }
  const now = env.now();
  const result = simulateSpar(mine, theirs);
  const mySide = sideOf(result, mine);
  const won = result.winner === mySide;

  // A fight already applied replays the playback and changes nothing.
  if ((coop.sparSeen ?? []).includes(result.key)) {
    return { ok: true, coop, result, mySide, won, repeat: true, ribbon: false };
  }

  const myIds: PetId[] = [mine.pet.id];
  if (mode === 'practice') {
    const other = input.myOtherPetId;
    if (other === undefined || theirs.pet.id !== other || theirs.senderCoopId !== coop.coopId || other === mine.pet.id) {
      return { ok: false, error: 'bad-opponent' };
    }
    myIds.push(other);
  } else if (mode === 'league') {
    const o = input.leagueIndex === undefined ? undefined : LEAGUE[input.leagueIndex];
    if (!o || theirs.senderCoopId !== LEAGUE_COOP_ID) return { ok: false, error: 'bad-opponent' };
    // The snapshot must be the frozen opponent as a payload carries it (same normalisation).
    const want = normalised({ ...theirs, pet: o.pet }).pet;
    if (JSON.stringify(want) !== JSON.stringify(theirs.pet)) return { ok: false, error: 'bad-opponent' };
    const own = coop.pets[mine.pet.id];
    if (own && !canChallenge(progressOf(own.life), input.leagueIndex!)) return { ok: false, error: 'locked' };
  } else if (mode === 'partner') {
    if (theirs.senderCoopId !== LEAGUE_COOP_ID || coop.pets[theirs.pet.id] || theirs.pet.id === mine.pet.id) {
      return { ok: false, error: 'bad-opponent' };
    }
  } else if (theirs.senderCoopId === coop.coopId) {
    return { ok: false, error: 'own-code' };
  }
  if (mode === 'friend') {
    // A friend's code belongs to one fight: a new fight with it would differ from what the friend saw.
    const theirNonce = (theirs.nonce >>> 0).toString(16).padStart(8, '0');
    if ((coop.sparSeen ?? []).some((k) => k.split(':').includes(theirNonce))) return { ok: false, error: 'used-code' };
  }
  for (const id of myIds) {
    const c = canSpar(coop, id, now);
    // Energy and sleep were checked at Lock for a friend fight (spec §11); the pet must still be in the Coop.
    const atLock = mode === 'friend' && !c.ok && (c.reason === 'tired' || c.reason === 'asleep');
    if (!c.ok && !atLock) return { ok: false, error: c.reason };
  }

  const leagueIndex = input.leagueIndex ?? -1;
  const after = mode === 'league' && won ? afterWin(progressOf(coop.pets[mine.pet.id]!.life), leagueIndex) : undefined;
  const ribbon = mode === 'league' ? after?.firstWin === true : (mode === 'friend' || mode === 'rival') && won;
  const pets = { ...coop.pets };
  myIds.forEach((id, i) => {
    // The second practice pet is the opponent: it won when mine lost, and never earns a ribbon.
    const side = i === 0 ? won : !won;
    pets[id] = withDiary(withNeeds(pets[id]!, now, side, i === 0 && ribbon), { at: now, k: DK.spar, a: side ? 1 : 0 });
  });
  // A social fight (friend, rival or league) trains my pet's Charm; practice and partner fights don't.
  if (mode === 'friend' || mode === 'rival' || mode === 'league') pets[myIds[0]!] = trainCharm(pets[myIds[0]!]!, now).entry;
  if (after) {
    const e = pets[mine.pet.id]!;
    const moved = { ...e, life: { ...e.life, league: after.progress } };
    const lg = after.tierUp !== null ? { a: after.tierUp - 1 } : after.champion ? { a: LEAGUE_TIERS, b: 1 } : null;
    pets[mine.pet.id] = lg ? withDiary(moved, { at: now, k: DK.league, ...lg }) : moved;
  }

  const today = dayIndex(now);
  const used = coop.sparDay === today ? coop.sparRewardsToday ?? 0 : 0;
  let inventory = coop.inventory;
  let rewardFood: number | undefined;
  if (used < TUNING.sparRewardsPerDay && SPECIAL_FOODS.length > 0) {
    rewardFood = SPECIAL_FOODS[createRng(hash32(result.key)).int(SPECIAL_FOODS.length)]!.id;
    inventory = { ...inventory, [rewardFood]: (inventory[rewardFood] ?? 0) + 1 };
  }

  const code = input.theirCode ?? encodeSparCode(theirs);
  const next: CoopState = {
    ...coop,
    pets,
    inventory,
    sparDay: today,
    sparRewardsToday: used + (rewardFood === undefined ? 0 : 1),
    sparSeen: [...(coop.sparSeen ?? []), result.key].slice(-TUNING.sparSeenMax),
    rivals: upsertRival(coop.rivals ?? [], mode, theirs, code, won, now),
  };
  return { ok: true, coop: noteEvents(next, won ? ['spar', 'spar-win'] : ['spar'], now), result, mySide, won, repeat: false, ...(rewardFood === undefined ? {} : { rewardFood }), ribbon,
    ...(mode === 'league' ? { league: { firstWin: after?.firstWin ?? false, tierUp: after?.tierUp ?? null, champion: after?.champion ?? false } } : {}) };
}
