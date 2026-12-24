import { CLASSIC_FOODS, FOODS, SPECIES, TUNING, decorOfSeason } from '../data';
import { feed, pat, playBall, toggleRest } from './care';
import type { CareResult, Reaction } from './care';
import { newCoopId, newEggId, newPetId } from './env';
import type { Env } from './env';
import { rollChild, shortIdOf } from './generate';
import { hash32, hexToBytes } from './hash';
import { COOP_NAME_MAX, PET_NAME_MAX, sanitizeName } from './names';
import { dayIndex } from './day';
import { DK } from '../data/diaryKinds';
import { arrivedHow, backfillDiary, withDiary } from './diary';
import { addBond } from './bond';
import { addDecor } from './decor';
import { noteEvents } from './tally';
import { checkRunaways, settleReturns } from './expeditionOps';
import { settleDrift } from './drift';
import { growUp } from './growth';
import { advance, isEggReady } from './needs';
import { sitterOn } from './sitter';
import { noteSeason, seasonDecor, seasonNow, seasonTreat } from './season';
import { encodeShareCode, encodeTeamCode } from './sharecode';
import type { SharePayload, ShareKind } from './sharecode';
import { trainCharm } from './training';
import type {
  BondStep, CoopState, Egg, EggId, ExpeditionKind, Needs, OpResult, ParentRef, Pet, PetEntry, PetId, Place, RegistryEntry,
} from './types';

export type CoopEvent =
  | { type: 'hatched'; petId: PetId; place: Place } | { type: 'treat'; foodId: number; extra?: number; decor?: number }
  | { type: 'returned'; petId: PetId; reportId: string; kind: ExpeditionKind } | { type: 'ran-away'; petId: PetId }
  | { type: 'grew'; petId: PetId } | { type: 'drifted'; petId: PetId; from: number; to: number };

const SPECIAL_FOODS = CLASSIC_FOODS;
const STARTERS = SPECIES.filter((s) => s.starter);

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const pickIndex = (env: Env, n: number): number => (env.randomU32() >>> 0) % n;
const fullNeeds = (v: number): Needs => ({ hunger: v, fun: v, energy: v });

export { dayIndex };

export function coopCount(coop: CoopState): number {
  return Object.values(coop.pets).filter((e) => e.life.place === 'coop').length;
}

const hasRoom = (coop: CoopState): boolean => coopCount(coop) < TUNING.coopSlots;
export const incubatingCount = (eggs: Egg[]): number => eggs.filter((e) => e.incubating).length;

/** Add or update one registry entry. A known entry keeps its parents unless new ones are given. */
function registerRef(registry: Record<string, RegistryEntry>, ref: ParentRef, parents: string[]): Record<string, RegistryEntry> {
  const prev = registry[ref.shortId];
  const keep = parents.length === 0 && prev ? prev.parents : parents;
  return { ...registry, [ref.shortId]: { shortId: ref.shortId, name: ref.name, speciesId: ref.speciesId, parents: keep } };
}

export const refOf = (pet: Pet): ParentRef => ({ shortId: shortIdOf(pet.id), speciesId: pet.genes.speciesId, name: pet.name });

/** Register a pet and its lineage parents. */
export function registerPet(registry: Record<string, RegistryEntry>, pet: Pet): Record<string, RegistryEntry> {
  let next = registry;
  for (const parent of pet.lineage) next = registerRef(next, parent, []);
  return registerRef(next, refOf(pet), pet.lineage.map((p) => p.shortId));
}

export function withEntry(coop: CoopState, entry: PetEntry): CoopState {
  return { ...coop, pets: { ...coop.pets, [entry.pet.id]: entry } };
}

export function newCoop(name: string, env: Env): OpResult {
  const coopName = sanitizeName(name, COOP_NAME_MAX);
  if (coopName === '') return fail('bad-name');
  const now = env.now();
  const coopId = newCoopId(env);
  const egg: Egg = {
    id: newEggId(env),
    speciesId: STARTERS[pickIndex(env, STARTERS.length)]!.id,
    parents: [],
    hatchSeed: env.randomU32() >>> 0,
    origin: { coopId, coopName, how: 'hatched' },
    incubating: true,
    hatchAt: now + TUNING.hatchMs,
    arrivedAt: now,
  };
  const inventory: Record<number, number> = {};
  for (const f of SPECIAL_FOODS) inventory[f.id] = TUNING.starterFoodEach;
  return {
    ok: true,
    coop: {
      coopId, coopName, createdAt: now, pets: {}, eggs: [egg], adoptedEggIds: [], registry: {},
      inventory, lastTreatDay: dayIndex(now), settings: { muted: false },
      rivals: [], sparSeen: [], sparDay: 0, sparRewardsToday: 0, trinkets: {}, reports: [],
    },
  };
}

/**
 * Advance time. Order matters: trips that ended come home first (at their endsAt), then runaways are decided from
 * that settled coop, then every pet catches up to now, then babies with enough Coop time grow up (wherever they are,
 * in pet-ID order), then adults settle trait drift (also in pet-ID order, after every pet has grown, so all `grew`
 * events come before all `drifted` ones), then eggs (including ones just brought home) and the treat.
 */
export function tick(coopIn: CoopState, env: Env): { coop: CoopState; events: CoopEvent[] } {
  const now = env.now();
  // Backfill first, so a moment recorded below (a trip home, a run away) never leaves an old pet without its first entries.
  // backfillDiary returns the same entry when the diary already has its arrived entry, so this is cheap.
  const filled = Object.entries(coopIn.pets).map(([id, e]) => [id, backfillDiary(e, coopIn.createdAt, now)] as const);
  const coop: CoopState = filled.some(([id, e]) => e !== coopIn.pets[id]) ? { ...coopIn, pets: Object.fromEntries(filled) } : coopIn;
  const settled = settleReturns(coop, now, env);
  const runaways = checkRunaways(settled.coop, now);
  const events: CoopEvent[] = [...settled.events, ...runaways.events];
  const pets: Record<PetId, PetEntry> = {};
  const frozen = sitterOn(runaways.coop);
  for (const [id, entry] of Object.entries(runaways.coop.pets)) {
    // The pet sitter freezes every pet that is home, like the Meadow: only the clock moves. Trips keep their timeline.
    pets[id] = frozen && !entry.life.away && now > entry.life.updatedAt
      ? { pet: entry.pet, life: { ...entry.life, updatedAt: now } } : advance(entry, now);
  }
  for (const id of Object.keys(pets).sort()) {
    const grown = growUp(pets[id]!);
    if (!grown.grew) continue;
    pets[id] = withDiary(grown.entry, { at: now, k: DK.grew });
    events.push({ type: 'grew', petId: id });
  }
  for (const id of Object.keys(pets).sort()) {
    const r = settleDrift(pets[id]!, runaways.coop.coopId);
    pets[id] = r.change ? withDiary(r.entry, { at: now, k: DK.trait, a: r.change.from, b: r.change.to }) : r.entry;
    if (r.change) events.push({ type: 'drifted', ...r.change });
  }
  let next: CoopState = { ...runaways.coop, pets };

  const waiting: Egg[] = [];
  for (const egg of next.eggs) {
    if (!isEggReady(egg, now)) {
      waiting.push(egg);
      continue;
    }
    const pet = rollChild({ id: newPetId(env), egg, now });
    const place: Place = hasRoom(next) ? 'coop' : 'meadow';
    next = withEntry(next, {
      pet, life: {
        needs: fullNeeds(100), place, updatedAt: now, lastCareAt: now, sleeping: false,
        diary: [{ at: now, k: DK.arrived, a: arrivedHow(egg.origin.how) }],
      },
    });
    next = { ...next, registry: registerPet(next.registry, pet) };
    events.push({ type: 'hatched', petId: pet.id, place });
  }

  const free = TUNING.incubatorSlots - incubatingCount(waiting);
  const toStart = new Set(
    waiting.filter((e) => !e.incubating).sort((a, b) => a.arrivedAt - b.arrivedAt).slice(0, Math.max(0, free)),
  );
  next = {
    ...next,
    eggs: waiting.map((e) => (toStart.has(e) ? { ...e, incubating: true, hatchAt: now + TUNING.hatchMs } : e)),
  };

  const today = dayIndex(now);
  if (today > coop.lastTreatDay && SPECIAL_FOODS.length > 0) {
    const foodId = SPECIAL_FOODS[pickIndex(env, SPECIAL_FOODS.length)]!.id;
    // v0.17.0: on a season-treat day the snack brings one of this season's food too. It draws nothing from env.
    const extra = seasonTreat(coop.coopId, today) ? seasonNow(coop.settings, now).food : undefined;
    const inventory = { ...next.inventory, [foodId]: (next.inventory[foodId] ?? 0) + 1 };
    if (extra !== undefined) inventory[extra] = (inventory[extra] ?? 0) + 1;
    // v0.18.0: on a season-decor day it brings this season's decor piece too (stored hemisphere, even when Off).
    const decor = seasonDecor(coop.coopId, today) ? decorOfSeason(seasonNow(coop.settings, now).id)?.id : undefined;
    next = { ...next, inventory, lastTreatDay: today };
    if (decor !== undefined) next = addDecor(next, decor, 1);
    events.push({ type: 'treat', foodId, ...(extra !== undefined ? { extra } : {}), ...(decor !== undefined ? { decor } : {}) });
  }
  next = noteSeason(next, now);
  return { coop: next, events };
}

/** Move a pet between the Coop and the Meadow. Bringing one into the Coop counts as care for the runaway clock. */
export function movePet(coop: CoopState, petId: PetId, place: Place, env: Env): OpResult {
  const entry = coop.pets[petId];
  if (!entry) return fail('no-pet');
  const busy = busyReason(entry);
  if (busy) return fail(busy);
  if (entry.life.place === place) return { ok: true, coop };
  if (place === 'coop' && !hasRoom(coop)) return fail('coop-full');
  const now = env.now();
  const advanced = advance(entry, now);
  const life = { ...advanced.life, place, updatedAt: now, ...(place === 'coop' ? { lastCareAt: now } : {}) };
  return { ok: true, coop: withEntry(coop, { ...advanced, life }) };
}

export function adopt(
  coop: CoopState, p: SharePayload, env: Env,
): OpResult<{ placed: 'coop' | 'meadow' | 'incubator' | 'basket'; petId?: PetId; eggId?: EggId }> {
  const own = p.senderCoopId === coop.coopId;
  const now = env.now();

  if (p.kind === 'copy') {
    if (coop.pets[p.pet.id] || own) return fail('already-have');
    const place: Place = hasRoom(coop) ? 'coop' : 'meadow';
    const entry: PetEntry = {
      pet: { ...p.pet, origin: { coopId: p.senderCoopId, coopName: p.senderCoopName, how: 'copy' } },
      life: {
        needs: fullNeeds(TUNING.adoptedNeeds), place, updatedAt: now, lastCareAt: now, sleeping: false,
        diary: [{ at: now, k: DK.arrived, a: arrivedHow('copy') }],
      },
    };
    const next = withEntry(coop, entry);
    return { ok: true, coop: { ...next, registry: registerPet(next.registry, p.pet) }, placed: place, petId: p.pet.id };
  }

  if (own) return fail('own-egg');
  const eggId = p.eggId;
  if (eggId === undefined) throw new Error('egg share without an eggId');
  if (coop.adoptedEggIds.includes(eggId)) return fail('already-adopted');
  const incubating = incubatingCount(coop.eggs) < TUNING.incubatorSlots;
  const egg: Egg = {
    id: eggId,
    speciesId: p.pet.genes.speciesId,
    parents: [{ genes: p.pet.genes, ref: refOf(p.pet) }],
    hatchSeed: hash32('egg', hexToBytes(eggId), hexToBytes(coop.coopId)),
    origin: { coopId: p.senderCoopId, coopName: p.senderCoopName, how: 'egg' },
    incubating,
    ...(incubating ? { hatchAt: now + TUNING.hatchMs } : {}),
    arrivedAt: now,
  };
  return {
    ok: true,
    coop: {
      ...coop,
      eggs: [...coop.eggs, egg],
      adoptedEggIds: [...coop.adoptedEggIds, eggId],
      registry: registerPet(coop.registry, p.pet),
    },
    placed: incubating ? 'incubator' : 'basket',
    eggId,
  };
}

export function makeShare(coop: CoopState, petId: PetId, kind: ShareKind, env: Env): { coop: CoopState; code: string } {
  const entry = coop.pets[petId];
  if (!entry) throw new Error(`no pet ${petId}`);
  if (entry.life.ranAwayAt !== undefined) throw new Error(`pet ${petId} ran away`);
  const advanced = advance(entry, env.now());
  const payload: SharePayload = { kind, pet: advanced.pet, senderCoopId: coop.coopId, senderCoopName: coop.coopName };
  if (kind === 'egg') payload.eggId = newEggId(env);
  return { coop: withEntry(coop, advanced), code: encodeShareCode(payload) };
}

/**
 * A team trip code (v0.14.0) for one of this coop's pets, as it is now, with a fresh nonce so a friend can use it once.
 * The pet stays home and nothing is stored but the advance. Throws like makeShare.
 */
export function makeTeamCode(coop: CoopState, petId: PetId, env: Env): { coop: CoopState; code: string } {
  const entry = coop.pets[petId];
  if (!entry) throw new Error(`no pet ${petId}`);
  if (entry.life.ranAwayAt !== undefined) throw new Error(`pet ${petId} ran away`);
  const advanced = advance(entry, env.now());
  const code = encodeTeamCode({ pet: advanced.pet, senderCoopId: coop.coopId, senderCoopName: coop.coopName, nonce: env.randomU32() >>> 0 });
  return { coop: withEntry(coop, advanced), code };
}

/**
 * A coop read back from a backup: the runaway clock is re-armed on its first tick, so a restored coop gets the same
 * fresh grace period as an updated one rather than running everyone away at once.
 */
export function restoredCoop(c: CoopState, movedAt?: number): CoopState {
  const { runawayArmedAt: _armed, ...rest } = c;
  if (movedAt === undefined) return rest;
  const pets: Record<PetId, PetEntry> = {};
  for (const [id, e] of Object.entries(rest.pets)) pets[id] = withDiary(backfillDiary(e, rest.createdAt, movedAt), { at: movedAt, k: DK.moved });
  return { ...rest, pets };
}

/** 'ran-away' or 'away' for a pet that isn't here to be cared for or moved; null otherwise. */
function busyReason(entry: PetEntry): 'ran-away' | 'away' | null {
  if (entry.life.ranAwayAt !== undefined) return 'ran-away';
  if (entry.life.away) return 'away';
  return null;
}

/** Look up a pet that can be cared for: it must exist, be in the Coop, and be home. */
export function carable(coop: CoopState, petId: PetId): PetEntry | string {
  const entry = coop.pets[petId];
  if (!entry) return 'no-pet';
  if (entry.life.place === 'meadow') return 'in-meadow';
  return busyReason(entry) ?? entry;
}

/** Ordinary care gives bondCare Bond; `stepUp` is set only when a named step was crossed. */
function withBond(entry: PetEntry, now: number): { entry: PetEntry; bondStepUp?: BondStep } {
  const b = addBond(entry, TUNING.bondCare, now);
  return b.stepUp ? { entry: b.entry, bondStepUp: b.stepUp } : { entry: b.entry };
}

export function feedPet(
  coop: CoopState, petId: PetId, foodId: number, env: Env,
): OpResult<{ reaction: Reaction; bondStepUp?: BondStep }> {
  const entry = carable(coop, petId);
  if (typeof entry === 'string') return fail(entry);
  const basic = FOODS.find((f) => f.id === foodId)?.basic === true;
  const have = coop.inventory[foodId] ?? 0;
  if (!basic && have <= 0) return fail('no-food');
  const r = feed(entry, foodId, env.now());
  const bond = r.changed ? withBond(r.entry, env.now()) : { entry: r.entry };
  let next = withEntry(coop, bond.entry);
  if (!basic && (r.reaction === 'love' || r.reaction === 'yum')) {
    next = { ...next, inventory: { ...next.inventory, [foodId]: have - 1 } };
  }
  if (r.reaction === 'yum' || r.reaction === 'love') next = noteEvents(next, ['feed'], env.now());
  return { ok: true, coop: next, reaction: r.reaction, ...('bondStepUp' in bond ? { bondStepUp: bond.bondStepUp } : {}) };
}

export function carePet(
  coop: CoopState, petId: PetId, action: 'pat' | 'ball' | 'rest', env: Env,
): OpResult<{ reaction: Reaction; bondStepUp?: BondStep }> {
  const entry = carable(coop, petId);
  if (typeof entry === 'string') return fail(entry);
  const now = env.now();
  if (action === 'pat') {
    // A pat off cooldown trains Charm, even when Fun was already full.
    const r = pat(entry, now);
    const trained = r.counted ? trainCharm(r.entry, now).entry : r.entry;
    const bond = r.changed ? withBond(trained, now) : { entry: trained };
    const next = r.counted ? noteEvents(withEntry(coop, bond.entry), ['pat'], now) : withEntry(coop, bond.entry);
    return { ok: true, coop: next, reaction: r.reaction, ...('bondStepUp' in bond ? { bondStepUp: bond.bondStepUp } : {}) };
  }
  const r: CareResult = action === 'ball' ? playBall(entry, now) : toggleRest(entry, now);
  const bond = action === 'ball' && r.changed ? withBond(r.entry, now) : { entry: r.entry };
  const placed = withEntry(coop, bond.entry);
  return { ok: true, coop: action === 'ball' && r.changed ? noteEvents(placed, ['ball'], now) : placed, reaction: r.reaction, ...('bondStepUp' in bond ? { bondStepUp: bond.bondStepUp } : {}) };
}

export function renamePet(coop: CoopState, petId: PetId, name: string): OpResult {
  const entry = coop.pets[petId];
  if (!entry) return fail('no-pet');
  const clean = sanitizeName(name, PET_NAME_MAX);
  if (clean === '') return fail('bad-name');
  const pet = { ...entry.pet, name: clean };
  const next = withEntry(coop, { ...entry, pet });
  return { ok: true, coop: { ...next, registry: registerPet(next.registry, pet) } };
}

export function renameCoop(coop: CoopState, name: string): OpResult {
  const coopName = sanitizeName(name, COOP_NAME_MAX);
  if (coopName === '') return fail('bad-name');
  return { ok: true, coop: { ...coop, coopName } };
}
