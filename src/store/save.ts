import { get, update } from 'idb-keyval';
import { isDiary } from '../core/diary';
import { GAME_NIGHTS_KEPT } from '../core/gameNightOps';
import { isCodeKey } from '../core/giftOps';
import { isKeeperLook } from '../core/keeper';
import { PET_NAME_MAX, sanitizeName } from '../core/names';
import { FORAGE_SPOTS, ORCHARD_TREES, GARDEN_BEDS, STAT_KEYS, YARD_SLOTS, getDecor } from '../data';
import { TUNING } from '../data/tuning';
import type { StatKey } from '../data';
import type { CoopState, GardenBed, StepKind } from '../core/types';
import { saveStore } from './db';

export const SAVE_SCHEMA = 1;
const KEY = 'save';

export interface SaveFile { schema: 1; revision: number; savedAt: number; coop: CoopState }
/** 'unavailable': storage can't be opened. 'corrupt': a save is stored but fails validation; it must never be written over. */
export type LoadResult =
  | { status: 'ok'; save: SaveFile }
  | { status: 'empty' }
  | { status: 'unavailable' }
  | { status: 'corrupt' }
  | { status: 'newer' };
/** 'newer': the stored save has a schema above SAVE_SCHEMA, so it is left untouched. */
export type WriteResult = { ok: true; revision: number } | { ok: false; reason: 'stale' | 'unavailable' | 'newer' };

export class SaveError extends Error {
  constructor(readonly code: 'newer' | 'invalid') {
    super(`save is ${code}`);
    this.name = 'SaveError';
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isRival = (v: unknown): boolean =>
  isObject(v) && isString(v.code) && isString(v.petId) && isString(v.name) && isString(v.coopName) &&
  isCount(v.speciesId) && isCount(v.w) && isCount(v.l) && typeof v.lastAt === 'number' && Number.isFinite(v.lastAt);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

// Deep shape checks, so a hand-edited or damaged backup can never be restored and then crash a screen.
const isGiftMade = (v: unknown): v is { code: string; at: number } => isObject(v) && isString(v.code) && isTime(v.at);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isOptTime = (v: unknown): boolean => v === undefined || isTime(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isHex = (n: number) => (v: unknown): v is string => isString(v) && new RegExp(`^[0-9a-f]{${n}}$`).test(v);
const isHex12 = isHex(12);
/**
 * The coop id goes through hexToBytes in tick (drift rolls, hatch seeds), which throws on non-hex or odd-length ids.
 * newCoopId always makes 8 lowercase hex, so anything else is a hand-edited or damaged save.
 */
const isHex8 = isHex(8);
const isNonNeg = (v: unknown): v is number => isTime(v) && v >= 0;
const isId8 = (v: unknown): v is number => isCount(v) && v <= 255;
const isPct = (v: unknown): boolean => isTime(v) && v >= 0 && v <= 100;
const isPetName = (v: unknown): boolean => isString(v) && v !== '' && sanitizeName(v, PET_NAME_MAX) === v;
const isArrayOf = (v: unknown, item: (x: unknown) => boolean): boolean => Array.isArray(v) && v.every(item);

const isGenes = (g: unknown): boolean =>
  isObject(g) &&
  ['speciesId', 'formId', 'patternId', 'favFood', 'hatedFood', 'favGame', 'fear', 'habit', 'speech', 'quirk'].every((k) => isId8(g[k])) &&
  ['small', 'normal', 'chonky'].includes(g.size as string) &&
  Array.isArray(g.traits) && g.traits.length === 2 && g.traits.every(isId8);
const isParentRef = (r: unknown): boolean => isObject(r) && isString(r.shortId) && isId8(r.speciesId) && isString(r.name);
const isOrigin = (o: unknown): boolean =>
  isObject(o) && isString(o.coopId) && isString(o.coopName) && ['hatched', 'copy', 'egg'].includes(o.how as string);
const isStats = (st: unknown): boolean => isObject(st) && STAT_KEYS.every((k) => isPct(st[k]));
const isPet = (p: unknown): boolean =>
  isObject(p) && isHex12(p.id) && isPetName(p.name) && isTime(p.seed) && isGenes(p.genes) && isStats(p.stats) &&
  (p.stage === 'baby' || p.stage === 'adult') && isTime(p.bornAt) && isTime(p.coopAgeMs) && isTime(p.careScore) &&
  isOrigin(p.origin) && isArrayOf(p.lineage, isParentRef);
const isSparRecord = (r: unknown): boolean => r === undefined || (isObject(r) && isCount(r.w) && isCount(r.l) && isCount(r.ribbons));
const isLeague = (x: unknown): boolean =>
  x === undefined || (isObject(x) && Number.isInteger(x.tier) && (x.tier as number) >= 1 && (x.tier as number) <= 8 &&
    Array.isArray(x.beaten) && x.beaten.every((n) => Number.isInteger(n) && n >= 0 && n <= 23) && new Set(x.beaten).size === x.beaten.length &&
    (x.champion === undefined || x.champion === true));
const STEP_KINDS: readonly StepKind[] = ['encounter', 'aside', 'fear', 'find', 'home', 'search', 'win', 'lose'];
const isCountMap = (v: unknown): boolean => isObject(v) && Object.values(v).every(isCount);
const isLoot = (l: unknown): boolean =>
  isObject(l) && isObject(l.foods) && Object.entries(l.foods).every(([k, n]) => /^\d+$/.test(k) && isCount(n)) &&
  (l.eggSpeciesId === undefined || isId8(l.eggSpeciesId)) && (l.trinketId === undefined || isId8(l.trinketId)) &&
  (l.decorId === undefined || isId8(l.decorId));
const isStatKey = (v: unknown): boolean => STAT_KEYS.includes(v as StatKey);
const isChoice = (c: unknown): boolean =>
  isObject(c) && ((c.kind === 'stat' && isStatKey(c.stat)) || (c.kind === 'treat' && isCount(c.dishId) && c.dishId >= 1) || c.kind === 'comfort');
/** One planned encounter of an interactive trip (v0.7.0). `at` and `closesAt` are ms after startedAt, like steps. */
const isPendingEncounter = (e: unknown): boolean =>
  isObject(e) && isString(e.encId) && isStatKey(e.stat) && isTime(e.statScore) && isCount(e.roll) &&
  Array.isArray(e.options) && e.options.length === 2 && e.options.every(isStatKey) && isBool(e.fear) &&
  isNonNeg(e.at) && isTime(e.closesAt) && e.closesAt >= e.at && (e.chosen === undefined || isChoice(e.chosen)) &&
  (e.result === undefined || ['win', 'lose', 'comforted', 'scared'].includes(e.result as string));
/** What an interactive trip snapshots from its pet at the start; required alongside `encounters`. */
const isPetAtStart = (p: unknown): boolean =>
  isObject(p) && isPetName(p.name) && isString(p.fear) && isString(p.fearName) && isBool(p.extraFood);
/** The friend's pet on a team trip (v0.14.0); optional, but a bad one fails the save like a bad petAtStart. */
const isFriendOnTrip = (f: unknown): boolean =>
  isObject(f) && isHex12(f.petId) && isPetName(f.name) && isId8(f.speciesId) && isHex8(f.coopId) && isString(f.coopName) && isStats(f.stats);
const isExpedition = (x: unknown): boolean =>
  isObject(x) && isHex12(x.id) && (x.kind === 'explore' || x.kind === 'search') && isId8(x.placeId) &&
  isTime(x.startedAt) && isTime(x.endsAt) && x.endsAt >= x.startedAt && isTime(x.seed) && isBool(x.fearHit) &&
  isArrayOf(x.steps, (st) =>
    isObject(st) && isTime(st.at) && st.at >= 0 && st.at <= (x.endsAt as number) - (x.startedAt as number) &&
    STEP_KINDS.includes(st.kind as StepKind) && isString(st.text)) &&
  isLoot(x.loot) && (x.encounters === undefined || (isArrayOf(x.encounters, isPendingEncounter) && isPetAtStart(x.petAtStart))) &&
  (x.bondAtStart === undefined || (isCount(x.bondAtStart) && x.bondAtStart <= 100)) &&
  (x.difficultyAtStart === undefined || isCount(x.difficultyAtStart)) &&
  (x.friend === undefined || isFriendOnTrip(x.friend)) && (x.seasonAtStart === undefined || isId8(x.seasonAtStart));
const isReport = (r: unknown): boolean => isExpedition(r) && isHex12((r as Record<string, unknown>).petId) &&
  isPetName((r as Record<string, unknown>).petName) && isBool((r as Record<string, unknown>).seen) &&
  ((r as Record<string, unknown>).eggSkipped === undefined || isBool((r as Record<string, unknown>).eggSkipped));
const isTrain = (x: unknown): boolean =>
  isObject(x) && isCount(x.day) && isCount(x.points) && isCount(x.charm) && (x.last === undefined || isHex12(x.last));
const isDrift = (x: unknown): boolean =>
  isObject(x) && isNonNeg(x.windowStart) && isNonNeg(x.neglectMs) && isCount(x.pampers) && isCount(x.neglectDays) &&
  isCount(x.pamperDays) && isOptTime(x.lastPamperAt) && (x.lastDriftAt === undefined || isNonNeg(x.lastDriftAt));
const isTreatsUse = (x: unknown): boolean => isObject(x) && isCount(x.day) && isCount(x.count);
const isBond = (x: unknown): boolean =>
  isObject(x) && isCount(x.value) && x.value <= 100 && isCount(x.day) && isCount(x.gained) &&
  (x.tucked === undefined || isBool(x.tucked)) && (x.visits === undefined || isCount(x.visits)) &&
  (x.giftDay === undefined || isCount(x.giftDay));
const isBest = (x: unknown): boolean =>
  isObject(x) && Object.entries(x).every(([k, n]) => /^(0|[1-9]\d*)$/.test(k) && isCount(n));
const isKitchenBest = (x: unknown): boolean =>
  isObject(x) && Object.values(x).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
const isGoals = (x: unknown): boolean =>
  isObject(x) && isCount(x.day) &&
  isArrayOf(x.items, (i) => isObject(i) && isCount(i.id) && isCount(i.n) && (i.done === undefined || i.done === true)) &&
  (x.items as unknown[]).length <= 8;
/** A pet keeps its newest GAME_NIGHTS_KEPT night ids; a night id is a u32. */
const isGameNight = (x: unknown): boolean =>
  isObject(x) && isCount(x.played) && isCount(x.trophies) && Number.isInteger(x.best) && (x.best as number) >= 1 &&
  (x.best as number) <= 4 && isArrayOf(x.nights, (n) => isCount(n) && n <= 0xffffffff) &&
  (x.nights as unknown[]).length <= GAME_NIGHTS_KEPT;
const isLife = (l: unknown): boolean =>
  isObject(l) && isObject(l.needs) && ['hunger', 'fun', 'energy'].every((k) => isTime((l.needs as Record<string, unknown>)[k])) &&
  (l.place === 'coop' || l.place === 'meadow') && isTime(l.updatedAt) && isTime(l.lastCareAt) && isBool(l.sleeping) &&
  isOptTime(l.lastPatAt) && isOptTime(l.ranAwayAt) && isSparRecord(l.spar) && (l.away === undefined || isExpedition(l.away)) &&
  (l.train === undefined || isTrain(l.train)) && (l.drift === undefined || isDrift(l.drift)) && isOptTime(l.combinedAt) &&
  isLeague(l.league) && (l.treats === undefined || isTreatsUse(l.treats)) &&
  (l.bond === undefined || isBond(l.bond)) && (l.best === undefined || isBest(l.best)) && (l.wearing === undefined || isId8(l.wearing)) &&
  (l.hat === undefined || isId8(l.hat)) &&
  (l.gameNight === undefined || isGameNight(l.gameNight));
const isEgg = (e: unknown): boolean =>
  isObject(e) && isHex12(e.id) && isId8(e.speciesId) && isTime(e.hatchSeed) && isOrigin(e.origin) && isBool(e.incubating) &&
  isOptTime(e.hatchAt) && isTime(e.arrivedAt) && (e.foundIn === undefined || isId8(e.foundIn)) &&
  isArrayOf(e.parents, (x) => isObject(x) && isGenes(x.genes) && isParentRef(x.ref));
/** Recipe id → time first found. Ids this version doesn't know are kept, for a save from a later version. */
const isRecipes = (v: unknown): boolean =>
  isObject(v) && Object.entries(v).every(([k, t]) => /^(0|[1-9]\d*)$/.test(k) && isTime(t));
const isRegistryEntry = (r: unknown): boolean =>
  isObject(r) && isString(r.shortId) && isString(r.name) && isId8(r.speciesId) && isArrayOf(r.parents, isString);

/** Every field the app reads, checked deeply. Spar and M2 fields are filled in or filtered by `migrate` instead. */
function isValidCoop(c: Record<string, unknown>): boolean {
  const pets = c.pets;
  const settings = c.settings;
  return (
    isHex8(c.coopId) && isString(c.coopName) && isTime(c.createdAt) && isTime(c.lastTreatDay) &&
    isObject(pets) && Object.entries(pets).every(([id, e]) => isObject(e) && isPet(e.pet) && (e.pet as { id: string }).id === id && isLife(e.life)) &&
    isArrayOf(c.eggs, isEgg) && isArrayOf(c.adoptedEggIds, isString) &&
    isObject(c.registry) && Object.values(c.registry).every(isRegistryEntry) &&
    isObject(c.inventory) && Object.values(c.inventory).every(isCount) &&
    isObject(settings) && isBool(settings.muted) && isOptTime(settings.lastBackupAt) &&
    (c.trinkets === undefined || isCountMap(c.trinkets)) && (c.reports === undefined || isArrayOf(c.reports, isReport)) &&
    isOptTime(c.runawayArmedAt) && (c.recipes === undefined || isRecipes(c.recipes)) &&
    (c.treats === undefined || isCountMap(c.treats)) && (c.kitchenBest === undefined || isKitchenBest(c.kitchenBest)) &&
    (c.goals === undefined || isGoals(c.goals)) && (c.sitter === undefined || (isObject(c.sitter) && isCount(c.sitter.since)))
  );
}

/** A hatsTried list is at most 256 unique id8 values. */
const isHatsTried = (v: unknown): boolean => Array.isArray(v) && v.length <= 256 && v.every(isId8) && new Set(v).size === v.length;

/**
 * A coop with any invalid pet diary or hatsTried removed (a bad one is dropped from that pet only, never fatal; backfill
 * rebuilds a diary). Never mutates.
 */
function withoutBadPetLists(coop: unknown): unknown {
  if (!isObject(coop) || !isObject(coop.pets)) return coop;
  const pets: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(coop.pets)) {
    if (isObject(e) && isObject(e.life)) {
      let life: Record<string, unknown> = e.life;
      if (life.diary !== undefined && !isDiary(life.diary)) {
        const { diary: _drop, ...rest } = life;
        life = rest;
      }
      if (life.hatsTried !== undefined && !isHatsTried(life.hatsTried)) {
        const { hatsTried: _drop, ...rest } = life;
        life = rest;
      }
      pets[id] = life === e.life ? e : { ...e, life };
    } else pets[id] = e;
  }
  return { ...coop, pets };
}

/** A tally key: a goal event name. */
export const TALLY_KEY = /^[a-z][a-z0-9-]{0,23}$/;

/** This week's festival (v0.16.0): a week, exactly three step counts, and `done` absent or true. */
const isFestival = (x: unknown): boolean =>
  isObject(x) && isCount(x.week) && Array.isArray(x.steps) && x.steps.length === 3 && x.steps.every(isCount) &&
  (x.done === undefined || x.done === true);

/** The entries of `o` whose key matches `key` and whose value passes `ok`. */
const goodEntries = (o: Record<string, unknown>, key: RegExp, ok: (v: unknown) => v is number): Record<string, number> =>
  Object.fromEntries(Object.entries(o).filter((kv): kv is [string, number] => key.test(kv[0]) && ok(kv[1])));

/** A flags object cut to its boolean entries under good keys, or undefined (drop it) when it is not an object. */
function cleanFlags(o: unknown): Record<string, boolean> | undefined {
  if (!isObject(o)) return undefined;
  return Object.fromEntries(Object.entries(o).filter((kv): kv is [string, boolean] => /^[a-z]{1,16}$/.test(kv[0]) && typeof kv[1] === 'boolean'));
}

/** Settings with `comfort` and `seasons` cut to their boolean entries under good keys; a non-object is dropped, absent stays absent. */
function cleanSettings(settings: CoopState['settings']): CoopState['settings'] {
  const { comfort: rawComfort, seasons: rawSeasons, ...rest } = settings as CoopState['settings'] & { comfort?: unknown; seasons?: unknown };
  const comfort = cleanFlags(rawComfort);
  const seasons = cleanFlags(rawSeasons);
  return { ...rest, ...(comfort ? { comfort } : {}), ...(seasons ? { seasons } : {}) };
}

/** Decor counts (v0.18.0) cut to an id8 key and a count value. */
const cleanDecor = (o: Record<string, unknown>): Record<number, number> =>
  Object.fromEntries(Object.entries(goodEntries(o, /^(0|[1-9]\d{0,2})$/, isCount)).filter(([k]) => Number(k) <= 255));

/** A yard layout (v0.18.0) cut to spots 0 to 9 holding a known piece that fits that spot. */
const cleanYard = (o: Record<string, unknown>): Record<number, number> =>
  Object.fromEntries(Object.entries(o).filter((kv): kv is [string, number] =>
    /^[0-9]$/.test(kv[0]) && typeof kv[1] === 'number' && getDecor(kv[1])?.spot === YARD_SLOTS[Number(kv[0])]));

/** A garden (v0.20.0) cut to beds 0 to GARDEN_BEDS - 1 holding a planted time and, if watered, a later-or-equal watered time. */
const cleanGarden = (o: Record<string, unknown>): Record<number, GardenBed> =>
  Object.fromEntries(Object.entries(o).flatMap(([k, v]): [string, GardenBed][] => {
    if (!isSlot(k, GARDEN_BEDS) || !isObject(v) || !isNonNeg(v.planted)) return [];
    if (v.watered === undefined) return [[k, { planted: v.planted }]];
    return isNonNeg(v.watered) && v.watered >= v.planted ? [[k, { planted: v.planted, watered: v.watered }]] : [];
  }));

/** Searched-bush times (v0.20.0) cut to bushes 0 to FORAGE_SPOTS - 1. */
const cleanForage = (o: Record<string, unknown>): Record<number, number> =>
  Object.fromEntries(Object.entries(goodEntries(o, /^(0|[1-9]\d?)$/, isNonNeg)).filter(([k]) => isSlot(k, FORAGE_SPOTS)));

/** Shaken-tree times (v0.21.0) cut to trees 0 to ORCHARD_TREES - 1. */
const cleanOrchard = (o: Record<string, unknown>): Record<number, number> =>
  Object.fromEntries(Object.entries(goodEntries(o, /^(0|[1-9]\d?)$/, isNonNeg)).filter(([k]) => isSlot(k, ORCHARD_TREES)));

const isSlot = (k: string, n: number): boolean => /^(0|[1-9]\d?)$/.test(k) && Number(k) < n;
/** `{ [key]: value }`, or nothing for an empty object. */
const nonEmpty = <K extends string, V extends object>(key: K, value: V): { [P in K]?: V } =>
  Object.keys(value).length > 0 ? ({ [key]: value } as { [P in K]?: V }) : {};

/** Check and upgrade a stored or restored save. Throws SaveError 'newer' or 'invalid'; never returns a malformed save. */
export function migrate(raw: unknown): SaveFile {
  if (!isObject(raw) || typeof raw.schema !== 'number') throw new SaveError('invalid');
  if (raw.schema > SAVE_SCHEMA) throw new SaveError('newer');
  if (raw.schema !== SAVE_SCHEMA) throw new SaveError('invalid');
  const coop = withoutBadPetLists(raw.coop);
  if (!isCount(raw.revision) || !isTime(raw.savedAt) || !isObject(coop) || !isValidCoop(coop)) throw new SaveError('invalid');
  // Spar fields arrived after the first schema-1 saves; fill them in. PetLife.spar stays absent until a spar.
  const file = { ...raw, coop } as unknown as SaveFile;
  const { takenCodes: rawTaken, giftsMade: rawGifts, hats: rawHats, achievements: rawEarned, title: rawTitle, tally: rawTally, festival: rawFestival, season: rawSeason,
    decor: rawDecor, yard: rawYard, decorUsed: rawUsed, keeper: rawKeeper, keeperAsked: rawAsked, garden: rawGarden, forage: rawForage, orchard: rawOrchard, ...c } = file.coop;
  return {
    ...file,
    coop: {
      ...c,
      // v0.14.0. Absent stays absent; a bad list is cut to its good items, a non-array is dropped.
      ...(Array.isArray(rawTaken) ? { takenCodes: rawTaken.filter(isCodeKey).slice(-TUNING.takenCodesMax) } : {}),
      ...(Array.isArray(rawGifts) ? { giftsMade: rawGifts.filter(isGiftMade).slice(-TUNING.giftsMadeMax) } : {}),
      // v0.15.0. Same rule: absent stays absent, junk is cut, a non-array is dropped.
      ...(Array.isArray(rawHats) ? { hats: [...new Set((rawHats as unknown[]).filter(isId8))].sort((a, b) => a - b) } : {}),
      // Titles: absent stays absent, bad entries are dropped, a wrong type drops the field (the next settle re-earns).
      ...(isObject(rawEarned) ? { achievements: goodEntries(rawEarned, /^(0|[1-9]\d*)$/, isNonNeg) } : {}),
      ...(isId8(rawTitle) ? { title: rawTitle } : {}),
      ...(isObject(rawTally) ? { tally: goodEntries(rawTally, TALLY_KEY, isCount) } : {}),
      // v0.16.0. Absent stays absent; anything malformed drops the field (the next counted event starts the week afresh).
      ...(isFestival(rawFestival) ? { festival: rawFestival } : {}),
      // v0.17.0. A season id: absent stays absent, anything else bad drops the field (the next tick notes it silently).
      ...(isId8(rawSeason) && rawSeason >= 1 ? { season: rawSeason } : {}),
      // v0.18.0. Absent stays absent and a wrong type drops the field. Decor counts keep unknown ids (as trinket counts
      // do); the yard keeps only known pieces in a spot of their kind (over-count is trimmed when drawing).
      ...(isObject(rawDecor) ? { decor: cleanDecor(rawDecor) } : {}),
      ...(isObject(rawYard) ? { yard: cleanYard(rawYard) } : {}),
      ...(Array.isArray(rawUsed) ? { decorUsed: [...new Set((rawUsed as unknown[]).filter(isId8))].sort((a, b) => a - b) } : {}),
      // v0.19.0. Absent stays absent; a bad look drops the field (the default keeper is drawn, the creator is due) and only the four keys are kept.
      ...(isKeeperLook(rawKeeper) ? { keeper: { skin: rawKeeper.skin, hair: rawKeeper.hair, hairColor: rawKeeper.hairColor, shirt: rawKeeper.shirt } } : {}),
      ...(isCount(rawAsked) ? { keeperAsked: rawAsked } : {}),
      // v0.20.0. Absent stays absent; a bad entry or a slot out of range drops only that entry, and an emptied object drops the field.
      ...nonEmpty('garden', isObject(rawGarden) ? cleanGarden(rawGarden) : {}),
      ...nonEmpty('forage', isObject(rawForage) ? cleanForage(rawForage) : {}),
      // v0.21.0. Same rule: a bad entry or a tree out of range drops only itself, and an emptied object drops the field.
      ...nonEmpty('orchard', isObject(rawOrchard) ? cleanOrchard(rawOrchard) : {}),
      // settings.comfort and settings.seasons: unknown boolean keys survive; a non-object drops the field.
      settings: cleanSettings(c.settings),
      rivals: Array.isArray(c.rivals) ? c.rivals.filter(isRival) : [],
      sparSeen: Array.isArray(c.sparSeen) ? c.sparSeen.filter(isString) : [],
      sparDay: isCount(c.sparDay) ? c.sparDay : 0,
      sparRewardsToday: isCount(c.sparRewardsToday) ? c.sparRewardsToday : 0,
      // M2 fields. runawayArmedAt, PetLife.away and Egg.foundIn stay absent until set (PetLife.train, M3, and
      // PetLife.drift, M4, likewise).
      trinkets: c.trinkets ?? {},
      reports: c.reports ?? [],
      // M5. PetLife.combinedAt stays absent until the pet first combines.
      recipes: c.recipes ?? {},
      // M6. PetLife.treats stays absent until the pet first eats a treat.
      treats: c.treats ?? {},
    },
  };
}

export async function loadSave(): Promise<LoadResult> {
  let raw: unknown;
  try {
    raw = await get(KEY, saveStore());
  } catch {
    return { status: 'unavailable' };
  }
  if (raw === undefined) return { status: 'empty' };
  try {
    return { status: 'ok', save: migrate(raw) };
  } catch (e) {
    if (e instanceof SaveError && e.code === 'newer') return { status: 'newer' };
    return { status: 'corrupt' };
  }
}

/** The stored save exactly as IndexedDB holds it, unchecked: for "Download my save" when it can't be read. */
export async function readRawSave(): Promise<unknown> {
  return get(KEY, saveStore());
}

/** Compare-and-set on the revision, inside one readwrite transaction, so concurrent writers cannot both win. */
export async function writeSave(coop: CoopState, baseRevision: number, now: number): Promise<WriteResult> {
  let result: WriteResult = { ok: false, reason: 'stale' };
  try {
    await update<unknown>(
      KEY,
      (stored) => {
        if (isObject(stored) && typeof stored.schema === 'number' && stored.schema > SAVE_SCHEMA) {
          result = { ok: false, reason: 'newer' };
          return stored;
        }
        const current = isObject(stored) && typeof stored.revision === 'number' ? stored.revision : 0;
        if (current !== baseRevision) {
          result = { ok: false, reason: 'stale' };
          return stored;
        }
        const revision = current + 1;
        result = { ok: true, revision };
        const save: SaveFile = { schema: SAVE_SCHEMA, revision, savedAt: now, coop };
        return save;
      },
      saveStore(),
    );
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  return result;
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
