// Interactive expeditions (v0.7.0). A trip is planned when it starts, everything except each encounter's outcome,
// which is decided when the player answers or when the encounter's window closes. Trips planned by v0.6.0 have no
// `encounters` and stay on `resolveExpedition`'s path.
//
// Randomness, all from the trip seed, so the same seed and choices give the same trip whenever it is decided:
// - the plan stream, createRng(seed): encounter picks, other stats, asides, finds and the home line, at planning;
// - one stream per encounter, createRng(hash32('enc', seed, i)), always drawn in the same order: the roll (stored at
//   planning), the comfort draw, the win food and the early home line;
// - createRng(hash32('bondline', seed)): from Close up, one Bond aside and where it goes, so no other draw changes;
// - createRng(hash32('team', seed)): on a team trip (v0.14.0), the team aside, where it goes, and the team home line;
// - createRng(hash32('consolation', seed)) for the consolation food at settlement;
// - createRng(hash32('season', seed)) for the seasonal find at settlement (v0.17.0), read from seasonAtStart;
// - createRng(hash32('decor', seed)) for the decor find at settlement (v0.18.0).
//
// A seasonal place (v0.17.0, PLACE_TUNING seasonWeight) adds the season food to its food table and draws its trinket
// from the season trinket only; every other place uses its tables as they are, so its trips are draw for draw as before.

import {
  ASIDES, BOND_LINES, DECOR_FIND_LINE, ENCOUNTERS, FEAR_LINES, FIND_LINES, HOME_LINES, PLACE_TUNING, SEASON_FIND_LINE, STAT_KEYS, TEAM_LINES, TUNING, fillStory,
  decorOfPlace, getSeason, seasonOfTrinket, withArticle,
} from '../data';
import type { PlaceDef, PlaceKey, StatKey, TrinketEffect } from '../data';
import { bondRollBonus, bondStep } from './bond';
import {
  fearOf, foodName, mergeEffects, need, placeOrThrow, schedule, speciesName, traitOf, trinketName,
} from './expedition';
import type { ExpeditionInput, RawStep } from './expedition';
import { hash32 } from './hash';
import { createRng } from './rng';
import type { Choice, CoopId, Expedition, ExpeditionStep, PendingEncounter, Pet } from './types';

/**
 * `bond` is the pet's Bond value at the start; it is kept on the trip as `bondAtStart`. `friend` (v0.14.0) is the
 * friend's pet on a team trip, from its team code; it is snapshotted as `Expedition.friend`. `season` (v0.17.0) is the
 * season id at the start; it is kept on the trip as `seasonAtStart`.
 */
export interface PlanInput extends ExpeditionInput {
  bond: number; perk?: TrinketEffect; friend?: { pet: Pet; coopId: CoopId; coopName: string }; season?: number;
}

const TEAM_ASIDES = TEAM_LINES.filter((l) => l.kind === 'aside');
const TEAM_HOMES = TEAM_LINES.filter((l) => l.kind === 'home');

/** Story text of an encounter step until it is decided. */
const PENDING_LINE = '{name} stops. Something is up ahead…';
/** What a stat choice adds in front of the decided step's text. */
const STAT_PREFIX: Record<StatKey, string> = {
  speed: 'You said dash: ', brawn: 'You said push: ', wits: 'You said think: ', charm: 'You cheered: ',
};
/** What a choice adds in front of the decided step's text. */
const choicePrefix = (choice: Choice): string =>
  choice.kind === 'stat' ? STAT_PREFIX[choice.stat] : choice.kind === 'treat' ? 'You tossed a treat: ' : 'You comforted {name}: ';

type FoodTable = readonly (readonly [number, number])[];

/**
 * The food table a trip draws from: at a seasonal place with a known season, the place's foods plus the season food at
 * `seasonWeight`; otherwise the place's own table, the same array.
 */
export function foodTable(placeKey: PlaceKey, season: number | undefined): FoodTable {
  const { foods, seasonWeight } = PLACE_TUNING[placeKey];
  const s = season === undefined ? undefined : getSeason(season);
  return seasonWeight !== undefined && s ? [...foods, [s.food, seasonWeight]] : foods;
}

/**
 * The trinkets a trip can find: at a seasonal place only the season's (none for an unknown season); otherwise the
 * place's own list, the same array.
 */
export function trinketPool(place: PlaceDef, season: number | undefined): readonly number[] {
  if (PLACE_TUNING[place.key].seasonWeight === undefined) return place.trinkets;
  return place.trinkets.filter((id) => seasonOfTrinket(id)?.id === season);
}

function encounterDraws(seed: number, i: number, foods: FoodTable): { roll: number; comfort: number; foodId: number; earlyHome: string } {
  const rng = createRng(hash32('enc', seed, i));
  const roll = rng.range(0, TUNING.expStatRoll);
  const comfort = rng.next();
  const foodId = rng.weighted(foods);
  const earlyHome = rng.pick(HOME_LINES.early);
  return { roll, comfort, foodId, earlyHome };
}

const encountersOf = (exp: Expedition): PendingEncounter[] => exp.encounters ?? [];

/** When a pet scared at `at` (ms after startedAt) gets home: at plus a share of what was left of a trip of `dur`. */
const scaredEnd = (at: number, dur: number): number => at + Math.round(TUNING.expFearReturnFrac * (dur - at));

/** Plans a new trip: every encounter, with no truncation at a fear, and `endsAt` at the full length. */
export function planExpedition(input: PlanInput): Expedition {
  const { id, placeId, pet, startedAt, seed, canFindEgg, bond, perk = {}, friend, season } = input;
  const place = placeOrThrow(placeId);
  const tuning = PLACE_TUNING[place.key];
  const foods = foodTable(place.key, season);
  const seasonDef = tuning.seasonWeight !== undefined && season !== undefined ? getSeason(season) : undefined;
  const rng = createRng(seed);
  const fear = fearOf(pet);
  const { effects, bonus } = mergeEffects(pet);
  const perkStat = (stat: StatKey): number => (perk.tripStat && (perk.tripStat.stat === 'all' || perk.tripStat.stat === stat) ? perk.tripStat.amount : 0);
  const fearImmune = effects.some((e) => e.fearImmune);
  // A friend helps with its stat plus trait bonus (no perk, no Bond); fear, encounters and extra food stay your pet's.
  const friendBonus = friend ? mergeEffects(friend.pet).bonus : undefined;
  const scoreOf = (stat: StatKey): number => {
    const solo = pet.stats[stat] + bonus(stat) + perkStat(stat);
    return friend && friendBonus ? Math.max(solo, friend.pet.stats[stat] + friendBonus(stat)) : solo;
  };
  const n = Math.max(1, tuning.encounters + (effects.some((e) => e.extraEncounter) ? 1 : 0) - (effects.some((e) => e.fewerEncounters) ? 1 : 0));

  const base = { name: pet.name, place: place.name, fear: fear.name };
  // A seasonal place opens with its season line, before any encounter.
  const raw: RawStep[] = seasonDef ? [{ kind: 'aside', text: fillStory(seasonDef.orchard, base) }] : [];
  const planned: (Omit<PendingEncounter, 'at' | 'closesAt'> & { step: number })[] = [];
  // Scoring reads these snapshots, never the live pet (see Expedition.petAtStart).
  for (let i = 0; i < n; i++) {
    const enc = rng.pick(ENCOUNTERS[place.key]);
    const other = rng.pick(STAT_KEYS.filter((k) => k !== enc.stat));
    planned.push({
      encId: enc.key, stat: enc.stat, statScore: scoreOf(enc.stat), roll: encounterDraws(seed, i, foods).roll, options: [enc.stat, other],
      fear: enc.fearKey === fear.key && !fearImmune, step: raw.length,
    });
    raw.push({ kind: 'encounter', text: fillStory(PENDING_LINE, base) });
    if (rng.chance(TUNING.expAsideChance)) {
      const trait = traitOf(rng.pick(pet.genes.traits));
      const line = ASIDES[trait.key]; // non-rollable traits have no aside
      if (line) raw.push({ kind: 'aside', text: fillStory(line, { ...base, trait: trait.name }) });
    }
  }

  const loot: Expedition['loot'] = { foods: {} };
  if (canFindEgg && rng.chance(tuning.eggChance + (perk.eggChance ?? 0))) {
    const speciesId = rng.weighted(tuning.eggs);
    loot.eggSpeciesId = speciesId;
    raw.push({ kind: 'find', text: fillStory(rng.pick(FIND_LINES.egg), { ...base, species: speciesName(speciesId) }) });
  }
  if (rng.chance(tuning.trinketChance + (perk.trinketChance ?? 0))) {
    const pool = trinketPool(place, season);
    if (pool.length > 0) {
      const trinketId = rng.pick(pool);
      loot.trinketId = trinketId;
      raw.push({ kind: 'find', text: fillStory(rng.pick(FIND_LINES.trinket), { ...base, trinket: trinketName(trinketId) }) });
    }
  }

  if (bondStep(bond) !== 'friendly') {
    const b = createRng(hash32('bondline', seed));
    const line = b.pick(BOND_LINES);
    // Before scheduling, so steps stay evenly spread; at most just before the home step, never after it.
    const at = b.int(raw.length + 1);
    const text = fillStory(line.text, base);
    for (const e of planned) if (e.step >= at) e.step++;
    raw.splice(at, 0, { kind: 'aside', text });
  }

  // Drawn from the plan stream whether or not a friend comes, so the plan stream is the same either way.
  let homeText = fillStory(rng.pick(HOME_LINES.normal), base);
  if (friend) {
    const t = createRng(hash32('team', seed));
    const teamBase = { ...base, friend: friend.pet.name };
    const line = t.pick(TEAM_ASIDES);
    // Placed like the Bond line: at most just before the home step.
    const at = t.int(raw.length + 1);
    for (const e of planned) if (e.step >= at) e.step++;
    raw.splice(at, 0, { kind: 'aside', text: fillStory(line.text, teamBase) });
    homeText = fillStory(t.pick(TEAM_HOMES).text, teamBase);
  }

  const duration = Math.round(tuning.durationMs / 1000) * 1000;
  const steps = schedule(raw, { kind: 'home', text: homeText }, duration);
  const encounters = planned.map(({ step, ...e }): PendingEncounter => {
    const at = steps[step]!.at;
    const next = steps[step + 1]!.at;
    // A fear's window closes no later than the scared return, so an unanswered fear sends the pet home on time.
    return { ...e, at, closesAt: e.fear ? Math.min(next, scaredEnd(at, duration)) : next };
  });
  return {
    id, kind: 'explore', placeId, startedAt, endsAt: startedAt + duration, seed, steps, loot, fearHit: false,
    encounters, bondAtStart: bond, difficultyAtStart: tuning.difficulty,
    petAtStart: { name: pet.name, fear: fear.key, fearName: fear.name, extraFood: effects.some((e) => e.extraFood) || perk.extraFood === true },
    ...(friend ? {
      friend: {
        petId: friend.pet.id, name: friend.pet.name, speciesId: friend.pet.genes.speciesId, coopId: friend.coopId, coopName: friend.coopName,
        stats: { ...friend.pet.stats },
      },
    } : {}),
    ...(season !== undefined ? { seasonAtStart: season } : {}),
  };
}

function choiceBonus(enc: PendingEncounter, choice: Choice | undefined): number {
  if (!choice) return 0;
  if (choice.kind === 'treat') return TUNING.choiceTreatBonus;
  if (choice.kind === 'stat') return choice.stat === enc.stat ? TUNING.choiceMatchBonus : TUNING.choiceOtherBonus;
  return 0; // comfort helps only at a fear
}

/**
 * Decides encounter `i` with the player's choice, or none. Pure: the result depends only on the stored trip (its plan
 * and the pet and Bond snapshots taken at the start) and the choice, never on the clock or the live pet. An encounter
 * already decided, or not on the trip, is left alone.
 */
export function decideEncounter(exp: Expedition, i: number, choice: Choice | undefined): Expedition {
  const all = encountersOf(exp);
  const enc = all[i];
  if (!enc || enc.result !== undefined) return exp;
  const place = placeOrThrow(exp.placeId);
  const tuning = PLACE_TUNING[place.key];
  const def = need(ENCOUNTERS[place.key].find((d) => d.key === enc.encId), 'encounter', enc.encId);
  const who = need(exp.petAtStart, 'pet snapshot on trip', exp.id);
  const base = { name: who.name, place: place.name, fear: who.fearName };
  const draws = encounterDraws(exp.seed, i, foodTable(place.key, exp.seasonAtStart));
  const bond = exp.bondAtStart ?? 0;
  const prefix = choice ? fillStory(choicePrefix(choice), base) : '';
  const found = exp.steps.findIndex((s) => s.at === enc.at);
  const k = need(found >= 0 ? found : undefined, 'step for encounter', i);
  const decided = (result: NonNullable<PendingEncounter['result']>): PendingEncounter => (choice ? { ...enc, chosen: choice, result } : { ...enc, result });

  if (enc.fear && !(choice?.kind === 'comfort' && draws.comfort < TUNING.comfortBase + bond / 200)) {
    // Scared: home early, at the fear step plus a share of what was left. Later steps and the planned finds go.
    const dur = exp.endsAt - exp.startedAt;
    const short = scaredEnd(enc.at, dur);
    const steps: ExpeditionStep[] = [
      ...exp.steps.slice(0, k),
      { at: enc.at, kind: 'fear', text: prefix + fillStory(need(FEAR_LINES[who.fear], 'fear line', who.fear), base) },
      { at: short, kind: 'home', text: fillStory(draws.earlyHome, base) },
    ];
    return {
      ...exp, endsAt: exp.startedAt + short, steps, loot: { foods: exp.loot.foods }, fearHit: true,
      encounters: [...all.slice(0, i), decided('scared')],
    };
  }

  const extra = enc.fear ? 0 : choiceBonus(enc, choice);
  // The difficulty snapshotted at the start, so a later TUNING change can't alter an in-flight trip.
  const win = enc.statScore + bondRollBonus(bond) + extra + enc.roll >= (exp.difficultyAtStart ?? tuning.difficulty);
  const foods = { ...exp.loot.foods };
  if (win) foods[draws.foodId] = (foods[draws.foodId] ?? 0) + (who.extraFood ? 2 : 1);
  const steps = exp.steps.map((s, j): ExpeditionStep =>
    j === k ? { at: s.at, kind: win ? 'win' : 'lose', text: prefix + fillStory(win ? def.win : def.lose, base) } : s);
  return {
    ...exp, steps, loot: { ...exp.loot, foods },
    encounters: all.map((e, j) => (j === i ? decided(win ? 'win' : 'lose') : e)),
  };
}

/** The undecided encounter whose window holds `now`, if any. */
export function openEncounter(exp: Expedition, now: number): number | undefined {
  if (now >= exp.endsAt) return undefined;
  const t = now - exp.startedAt;
  const i = encountersOf(exp).findIndex((e) => e.result === undefined && e.at <= t && t < e.closesAt);
  return i < 0 ? undefined : i;
}

/**
 * Decides, in order and with no choice, every undecided encounter whose window closed by `now`. `now` only picks the
 * windows, so deciding late gives the same trip as deciding on time. Returns `exp` itself when nothing was due.
 */
export function decideDue(exp: Expedition, now: number): Expedition {
  let next = exp;
  // A scare removes the encounters after it, so the length is re-read each time round.
  for (let i = 0; i < encountersOf(next).length; i++) {
    const enc = encountersOf(next)[i]!;
    if (enc.result === undefined && next.startedAt + enc.closesAt <= now) next = decideEncounter(next, i, undefined);
  }
  return next;
}

/**
 * At settlement: a trip that won no encounter, and wasn't cut short by a scare, finds a consolation food on the way
 * home; then comes the seasonal find (v0.17.0), then the decor find (v0.18.0). Call once, after every encounter is decided; trips without
 * `encounters` are returned as they are.
 */
export function finishExpedition(exp: Expedition): Expedition {
  return decorFind(seasonFind(consolation(exp)));
}

function consolation(exp: Expedition): Expedition {
  const all = exp.encounters;
  if (!all || exp.fearHit || all.some((e) => e.result === 'win')) return exp;
  const who = need(exp.petAtStart, 'pet snapshot on trip', exp.id);
  const place = placeOrThrow(exp.placeId);
  const rng = createRng(hash32('consolation', exp.seed));
  const foodId = rng.weighted(foodTable(place.key, exp.seasonAtStart));
  const text = fillStory(rng.pick(FIND_LINES.consolation), { name: who.name, place: place.name, fear: who.fearName, food: foodName(foodId) });
  const home = exp.steps.at(-1)!;
  return {
    ...exp,
    loot: { ...exp.loot, foods: { ...exp.loot.foods, [foodId]: (exp.loot.foods[foodId] ?? 0) + 1 } },
    steps: [...exp.steps.slice(0, -1), { at: home.at, kind: 'find', text }, home],
  };
}

/**
 * At settlement, at every place (v0.17.0): a trip with `encounters`, not cut short by a scare, and with a known
 * `seasonAtStart` may find 1 of that season's food on the way home, from its own stream. It reads the snapshot, never
 * the clock. Otherwise, or when the draw misses, `exp` itself is returned.
 */
export function seasonFind(exp: Expedition): Expedition {
  const s = exp.seasonAtStart === undefined ? undefined : getSeason(exp.seasonAtStart);
  if (!exp.encounters || exp.fearHit || !s) return exp;
  const rng = createRng(hash32('season', exp.seed));
  if (!rng.chance(TUNING.seasonFindChance)) return exp;
  const who = need(exp.petAtStart, 'pet snapshot on trip', exp.id);
  const text = fillStory(SEASON_FIND_LINE, { name: who.name, food: foodName(s.food), season: s.name.toLowerCase() });
  const home = exp.steps.at(-1)!;
  return {
    ...exp,
    loot: { ...exp.loot, foods: { ...exp.loot.foods, [s.food]: (exp.loot.foods[s.food] ?? 0) + 1 } },
    steps: [...exp.steps.slice(0, -1), { at: home.at, kind: 'find', text }, home],
  };
}

/**
 * At settlement (v0.18.0): a trip with `encounters`, not cut short by a scare, at a place with a DECOR piece may find
 * that piece on the way home, from its own stream, so no other draw changes. Otherwise, or when the draw misses,
 * `exp` itself is returned.
 */
export function decorFind(exp: Expedition): Expedition {
  const def = decorOfPlace(exp.placeId);
  if (!exp.encounters || exp.fearHit || !def) return exp;
  const rng = createRng(hash32('decor', exp.seed));
  if (!rng.chance(TUNING.decorFindChance)) return exp;
  const who = need(exp.petAtStart, 'pet snapshot on trip', exp.id);
  const text = fillStory(DECOR_FIND_LINE, { name: who.name, decor: withArticle(def.name) });
  const home = exp.steps.at(-1)!;
  return {
    ...exp,
    loot: { ...exp.loot, decorId: def.id },
    steps: [...exp.steps.slice(0, -1), { at: home.at, kind: 'find', text }, home],
  };
}
