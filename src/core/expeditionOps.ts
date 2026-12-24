import { PLACES, TUNING, getDish } from '../data';
import { DK, TRIP_EGG, TRIP_SCARED, TRIP_TRINKET } from '../data/diaryKinds';
import { addBond, bondValue, runawayGraceMs } from './bond';
import type { CoopEvent } from './coop';
import { newEggId } from './env';
import type { Env } from './env';
import { withDiary } from './diary';
import { addDecor } from './decor';
import { hideoutOf, resolveSearch } from './expedition';
import { noteEvents } from './tally';
import { decideDue, decideEncounter, finishExpedition, openEncounter, planExpedition } from './expeditionPlan';
import type { PlanInput } from './expeditionPlan';
import { codeKey, rememberCode } from './giftOps';
import type { TeamPayload } from './sharecode';
import { hash32 } from './hash';
import { seasonNow } from './season';
import { sitterOn } from './sitter';
import { perkOf } from './trinketPerks';
import { advance, readiness } from './needs';
import type { ActivityRefusal, BondStep, DiaryEntry, Choice, CoopState, Egg, Expedition, ExpeditionReport, OpResult, PendingEncounter, PetEntry, PetId, PetLife } from './types';

/** 'no-pet' | 'in-meadow' | 'away' | 'ran-away' | 'asleep' | 'tired', shared with the spar check. */
export type ExploreRefusal = ActivityRefusal;
export type PetStatus = 'home' | 'away' | 'ran-away' | 'searching';

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function withEntry(coop: CoopState, entry: PetEntry): CoopState {
  return { ...coop, pets: { ...coop.pets, [entry.pet.id]: entry } };
}

/** `life` without the given optional keys: they are deleted, never set to undefined. */
function without(life: PetLife, ...keys: ('away' | 'ranAwayAt')[]): PetLife {
  const next = { ...life };
  for (const k of keys) delete next[k];
  return next;
}

export function petStatus(entry: PetEntry): PetStatus {
  const { ranAwayAt, away } = entry.life;
  if (ranAwayAt !== undefined) return away?.kind === 'search' ? 'searching' : 'ran-away';
  return away ? 'away' : 'home';
}

export function canExplore(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: ExploreRefusal } {
  return readiness(coop.pets[petId], now, TUNING.expMinEnergy);
}

/**
 * Run the resolver, which throws on content ids it doesn't know. A pet in a live coop should never have one, but a
 * restored or hand-edited save could: refuse the trip rather than crash the op.
 */
function resolved(build: () => Expedition): Expedition | null {
  try {
    return build();
  } catch {
    return null;
  }
}

/**
 * Send a pet on a trip. The trip is planned now, everything but each encounter's outcome (decided by a choice or when
 * its window closes); the pet's Bond is snapshotted for those decisions. The loot is granted by `settleReturns`.
 */
export function startExpedition(coop: CoopState, petId: PetId, placeId: number, env: Env): OpResult<{ expeditionId: string }> {
  return sendOnTrip(coop, petId, placeId, env);
}

/**
 * Send a pet on a team trip (v0.14.0) with the friend's pet from a team code: a trip like any other, but each encounter
 * scores the better of the two pets. Refuses the sender's own pet ('own-pet') and a code this coop already used
 * ('used-code'), then as startExpedition does. On success the code is remembered, so it works once.
 */
export function startTeamTrip(coop: CoopState, petId: PetId, placeId: number, team: TeamPayload, env: Env): OpResult<{ expeditionId: string }> {
  if (team.senderCoopId === coop.coopId) return fail('own-pet');
  const key = codeKey('t', team.senderCoopId, team.nonce);
  if (coop.takenCodes?.includes(key)) return fail('used-code');
  const r = sendOnTrip(coop, petId, placeId, env, { pet: team.pet, coopId: team.senderCoopId, coopName: team.senderCoopName });
  return r.ok ? { ...r, coop: rememberCode(r.coop, key) } : r;
}

function sendOnTrip(coop: CoopState, petId: PetId, placeId: number, env: Env, friend?: PlanInput['friend']): OpResult<{ expeditionId: string }> {
  const now = env.now();
  const check = canExplore(coop, petId, now);
  if (!check.ok) return fail(check.reason);
  if (!PLACES.some((p) => p.id === placeId)) return fail('no-place');
  const entry = advance(coop.pets[petId]!, now);
  const seed = env.randomU32() >>> 0;
  const id = newEggId(env);
  const away = resolved(() =>
    planExpedition({
      id, placeId, pet: entry.pet, startedAt: now, seed, canFindEgg: coop.eggs.length < TUNING.expEggCap, bond: bondValue(entry), perk: perkOf(entry.life),
      season: seasonNow(coop.settings, now).id,
      ...(friend ? { friend } : {}),
    }),
  );
  if (!away) return fail('unknown-content');
  const life: PetLife = { ...entry.life, away, lastCareAt: now, sleeping: false };
  return { ok: true, coop: noteEvents(withEntry(coop, { pet: entry.pet, life }), ['trip'], now), expeditionId: id };
}

/** Go looking for a pet that ran away, at the hideout its note names. */
export function startSearch(coop: CoopState, petId: PetId, env: Env): OpResult<{ expeditionId: string }> {
  const found = coop.pets[petId];
  if (!found) return fail('no-pet');
  const ranAwayAt = found.life.ranAwayAt;
  if (ranAwayAt === undefined) return fail('not-ran-away');
  if (found.life.away) return fail('away');
  const now = env.now();
  const entry = advance(found, now);
  const seed = env.randomU32() >>> 0;
  const id = newEggId(env);
  const away = resolved(() => resolveSearch({ id, placeId: hideoutOf(entry.pet, ranAwayAt), pet: entry.pet, startedAt: now, seed }));
  if (!away) return fail('unknown-content');
  return { ok: true, coop: withEntry(coop, { pet: entry.pet, life: { ...entry.life, away } }), expeditionId: id };
}

/**
 * Answer the open encounter of a trip. Due encounters are decided first (a lapsed fear may scare and drop this one), then
 * `index` must be the open encounter. A failed op returns only the error and writes nothing, so those earlier
 * decisions are not kept: settlement makes the same ones. A treat takes one from `coop.treats`, not the daily treat.
 * Bond is given for the choice whether or not it works (the daily cap applies).
 */
export function chooseEncounter(
  coop: CoopState, petId: PetId, index: number, choice: Choice, env: Env,
): OpResult<{ result: PendingEncounter['result']; bondStepUp?: BondStep }> {
  const entry = coop.pets[petId];
  if (!entry) return fail('no-pet');
  const stored = entry.life.away;
  if (!stored) return fail('not-away');
  const now = env.now();
  const away = resolved(() => decideDue(stored, now));
  if (!away) return fail('unknown-content');
  if (index !== openEncounter(away, now)) return fail('closed');
  const enc = away.encounters![index]!;
  if (choice.kind === 'comfort' ? !enc.fear : enc.fear || (choice.kind === 'stat' && !enc.options.includes(choice.stat))) return fail('bad-choice');
  let treats = coop.treats;
  if (choice.kind === 'treat') {
    const have = getDish(choice.dishId) ? (coop.treats?.[choice.dishId] ?? 0) : 0;
    if (have < 1) return fail('no-treat');
    treats = { ...coop.treats, [choice.dishId]: have - 1 };
  }
  const decided = resolved(() => decideEncounter(away, index, choice));
  if (!decided) return fail('unknown-content');
  const amount = choice.kind === 'treat' ? TUNING.bondTreatChoice : choice.kind === 'comfort' ? TUNING.bondComfort : TUNING.bondChoice;
  const bonded = addBond({ pet: entry.pet, life: { ...entry.life, away: decided } }, amount, now);
  const next = noteEvents(withEntry(treats ? { ...coop, treats } : coop, bonded.entry), ['choice'], now);
  const result = decided.encounters?.[index]?.result;
  return { ok: true, coop: next, result, ...(bonded.stepUp ? { bondStepUp: bonded.stepUp } : {}) };
}

/**
 * Decide every encounter whose window closed by `now` on interactive trips (v0.7.0), which can bring a trip's end
 * forward. Content lookups that fail (a hand-edited save) leave that trip as stored rather than throw.
 */
function decideAllDue(coop: CoopState, now: number): CoopState {
  let next = coop;
  for (const entry of Object.values(coop.pets)) {
    const away = entry.life.away;
    if (!away?.encounters) continue;
    const decided = resolved(() => decideDue(away, now));
    if (decided && decided !== away) next = withEntry(next, { pet: entry.pet, life: { ...entry.life, away: decided } });
  }
  return next;
}

/**
 * Bring home every pet whose trip ended by `now`, in endsAt order, granting each trip's loot exactly once: the trip
 * is removed as it is granted. Interactive trips first have their due encounters decided and, at the end, their
 * consolation food; a trip without `encounters` (v0.6.0) uses only stored data. Never throws.
 */
export function settleReturns(coopIn: CoopState, now: number, _env: Env): { coop: CoopState; events: CoopEvent[] } {
  const coop = decideAllDue(coopIn, now);
  const due = Object.values(coop.pets)
    .filter((e): e is PetEntry & { life: { away: Expedition } } => e.life.away !== undefined && e.life.away.endsAt <= now)
    .sort((a, b) => a.life.away.endsAt - b.life.away.endsAt || (a.pet.id < b.pet.id ? -1 : 1));
  if (due.length === 0) return { coop, events: [] };

  const events: CoopEvent[] = [];
  let next = coop;
  for (const start of due) {
    const stored = start.life.away;
    const exp = stored.encounters ? (resolved(() => finishExpedition(stored)) ?? stored) : stored;
    const atEnd = advance(start, exp.endsAt);
    let life: PetLife = { ...without(atEnd.life, 'away'), lastCareAt: exp.endsAt };
    let eggSkipped = false;
    let eggKept = false;

    if (exp.kind === 'explore') {
      life = { ...life, needs: { ...life.needs, fun: Math.min(100, life.needs.fun + TUNING.expReturnFun) } };
      const inventory = { ...next.inventory };
      for (const [foodId, n] of Object.entries(exp.loot.foods)) inventory[Number(foodId)] = (inventory[Number(foodId)] ?? 0) + n;
      const trinkets = { ...(next.trinkets ?? {}) };
      if (exp.loot.trinketId !== undefined) trinkets[exp.loot.trinketId] = (trinkets[exp.loot.trinketId] ?? 0) + 1;
      const eggs = [...next.eggs];
      // The cap is checked at departure, but other pets may have brought eggs home since: re-check, and leave the egg if full.
      if (exp.loot.eggSpeciesId !== undefined && eggs.length >= TUNING.expEggCap) eggSkipped = true;
      else if (exp.loot.eggSpeciesId !== undefined) {
        const egg: Egg = {
          id: exp.id, speciesId: exp.loot.eggSpeciesId, parents: [], hatchSeed: hash32('exp-egg', exp.seed),
          origin: { coopId: next.coopId, coopName: next.coopName, how: 'hatched' }, incubating: false, arrivedAt: exp.endsAt,
          foundIn: exp.placeId,
        };
        eggs.push(egg);
        eggKept = true;
      }
      next = { ...next, inventory, trinkets, eggs };
      if (exp.loot.decorId !== undefined) next = addDecor(next, exp.loot.decorId, 1);
    } else {
      const v = TUNING.searchReturnNeeds;
      life = { ...without(life, 'ranAwayAt'), needs: { hunger: v, fun: v, energy: v } };
    }

    const report: ExpeditionReport = { ...exp, petId: atEnd.pet.id, petName: atEnd.pet.name, seen: false };
    if (eggSkipped) {
      const { eggSpeciesId: _egg, ...loot } = exp.loot;
      report.loot = loot;
      report.eggSkipped = true;
    }
    let moment: DiaryEntry = { at: exp.endsAt, k: DK.cameBack };
    if (exp.kind === 'explore') {
      const flags = (exp.loot.trinketId !== undefined ? TRIP_TRINKET : 0) | (eggKept ? TRIP_EGG : 0) | (exp.fearHit ? TRIP_SCARED : 0);
      moment = { at: exp.endsAt, k: exp.friend ? DK.teamTrip : DK.trip, a: exp.placeId, ...(flags ? { b: flags } : {}) };
    }
    next = withEntry(next, withDiary({ pet: atEnd.pet, life }, moment));
    next = { ...next, reports: [...(next.reports ?? []), report].slice(-TUNING.reportsMax) };
    events.push({ type: 'returned', petId: atEnd.pet.id, reportId: exp.id, kind: exp.kind });
  }
  return { coop: next, events };
}

/**
 * Run away every Coop pet left uncared for `runawayAfterMs`, counting from its last care or from when this coop's
 * clock was armed (its first M2 tick), whichever is later. Away, ran-away and Meadow pets are skipped.
 */
export function checkRunaways(coop: CoopState, now: number): { coop: CoopState; events: CoopEvent[] } {
  const armed = coop.runawayArmedAt ?? now;
  let next: CoopState = coop.runawayArmedAt === undefined ? { ...coop, runawayArmedAt: armed } : coop;
  if (!TUNING.runawayEnabled || sitterOn(coop)) return { coop: next, events: [] };

  const due = Object.values(coop.pets)
    .filter((e) => e.life.place === 'coop' && e.life.away === undefined && e.life.ranAwayAt === undefined)
    .map((e) => ({ e, runAt: Math.max(e.life.lastCareAt, armed) + TUNING.runawayAfterMs + runawayGraceMs(bondValue(e)) }))
    .filter((d) => d.runAt <= now)
    .sort((a, b) => a.runAt - b.runAt || (a.e.pet.id < b.e.pet.id ? -1 : 1));

  const events: CoopEvent[] = [];
  for (const { e, runAt } of due) {
    const atRun = advance(e, runAt);
    next = withEntry(next, withDiary({ pet: atRun.pet, life: { ...atRun.life, ranAwayAt: runAt } }, { at: runAt, k: DK.ranAway }));
    events.push({ type: 'ran-away', petId: e.pet.id });
  }
  return { coop: next, events };
}

export function markReportSeen(coop: CoopState, reportId: string): OpResult {
  const reports = coop.reports ?? [];
  if (!reports.some((r) => r.id === reportId)) return fail('no-report');
  return { ok: true, coop: { ...coop, reports: reports.map((r) => (r.id === reportId ? { ...r, seen: true } : r)) } };
}

/** Reports not yet seen, oldest first. */
export function unseenReports(coop: CoopState): ExpeditionReport[] {
  return (coop.reports ?? []).filter((r) => !r.seen);
}
