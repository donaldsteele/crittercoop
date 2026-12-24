import { ACHIEVEMENTS, KITCHEN_GAMES, PLAY_GAMES, RECIPES, SEASONS, getAchievement } from '../data';
import type { AchievementDef, AchievementMetric } from '../data';
import { bondStep, bondValue } from './bond';
import { yardPlacements } from './decor';
import { discoveredSpeciesIds, trinketsFound } from './journal';
import { kitchenMedal, petMedal, petMedalCount } from './medals';
import type { CoopState, OpResult, PetEntry } from './types';

const sumPets = (coop: CoopState, f: (e: PetEntry) => number): number =>
  Object.values(coop.pets).reduce((n, e) => n + f(e), 0);
const countPets = (coop: CoopState, f: (e: PetEntry) => boolean): number => sumPets(coop, (e) => (f(e) ? 1 : 0));

/** The number a title's metric measures from the save as it is, over every pet in `coop.pets`. Unknown metrics are 0. */
export function metricValue(coop: CoopState, m: AchievementMetric): number {
  if (m.startsWith('tally.')) {
    const tally = coop.tally ?? {};
    const key = m.slice(6);
    return Object.hasOwn(tally, key) ? tally[key]! : 0;
  }
  switch (m) {
    case 'medals': return sumPets(coop, (e) => petMedalCount(e.life));
    case 'golds': return sumPets(coop, (e) => PLAY_GAMES.filter((g) => petMedal(e.life, g.id) === 'gold').length);
    case 'kitchenGolds': return KITCHEN_GAMES.filter((g) => kitchenMedal(coop, g.key) === 'gold').length;
    case 'bondBest': return countPets(coop, (e) => bondStep(bondValue(e)) === 'best');
    case 'adults': return countPets(coop, (e) => e.pet.stage === 'adult');
    case 'trinkets': return trinketsFound(coop);
    case 'teamTrips': return (coop.takenCodes ?? []).filter((k) => k.startsWith('t:')).length;
    case 'sparWins': return sumPets(coop, (e) => e.life.spar?.w ?? 0);
    case 'leagueTier': return Math.max(1, ...Object.values(coop.pets).map((e) => e.life.league?.tier ?? 1));
    case 'champions': return countPets(coop, (e) => e.life.league?.champion === true);
    case 'trophies': return sumPets(coop, (e) => e.life.gameNight?.trophies ?? 0);
    case 'rivals': return (coop.rivals ?? []).length;
    case 'giftsMade': return (coop.giftsMade ?? []).length;
    case 'species': return discoveredSpeciesIds(coop).length;
    case 'secrets': return RECIPES.filter((r) => coop.recipes?.[r.id] !== undefined).length;
    case 'festivals': return coop.tally?.festival ?? 0;
    case 'seasonFoods': return SEASONS.filter((s) => (coop.inventory[s.food] ?? 0) > 0).length;
    case 'seasonTrinkets': return SEASONS.filter((s) => (coop.trinkets?.[s.trinket] ?? 0) > 0).length;
    case 'decorPlaced': return yardPlacements(coop).length;
    default: return 0;
  }
}

export interface AchievementRow { def: AchievementDef; n: number; earnedAt?: number }

/** One row per title in ACHIEVEMENTS order: progress capped at `need`, and when it was earned. */
export function achievementRows(coop: CoopState): AchievementRow[] {
  return ACHIEVEMENTS.map((def) => {
    const n = Math.min(metricValue(coop, def.metric), def.need);
    const earnedAt = coop.achievements?.[def.id];
    return earnedAt === undefined ? { def, n } : { def, n, earnedAt };
  });
}

/**
 * Earn every known title whose metric has reached its need: record it at `now`, add its hat to `hats` and add one copy
 * of its decoration to `decor` (v0.18.0). Earned titles
 * are kept for good. The first settle writes `achievements` even as {}; otherwise returns `coop` itself when nothing is new.
 */
export function settleAchievements(coop: CoopState, now: number): CoopState {
  const held = coop.achievements;
  const fresh = ACHIEVEMENTS.filter((def) => held?.[def.id] === undefined && metricValue(coop, def.metric) >= def.need);
  if (held !== undefined && fresh.length === 0) return coop;
  const achievements: Record<number, number> = { ...held };
  const hats = new Set(coop.hats ?? []);
  const decor: Record<number, number> = { ...coop.decor };
  for (const def of fresh) {
    achievements[def.id] = now;
    if (def.hat !== undefined) hats.add(def.hat);
    if (def.decor !== undefined) decor[def.decor] = (decor[def.decor] ?? 0) + 1;
  }
  const paid = fresh.some((def) => def.hat !== undefined);
  const decorPaid = fresh.some((def) => def.decor !== undefined);
  return {
    ...coop, achievements,
    ...(paid ? { hats: [...hats].sort((a, b) => a - b) } : {}),
    ...(decorPaid ? { decor } : {}),
  };
}

/** What a settle earned, for the toast: a summary for the very first settle, else the new known titles in id order. */
export function achievementsSince(before: CoopState, after: CoopState): { summary: boolean; earned: AchievementDef[] } {
  const was = before.achievements ?? {};
  const earned = ACHIEVEMENTS.filter((def) => after.achievements?.[def.id] !== undefined && was[def.id] === undefined)
    .sort((a, b) => a.id - b.id);
  return { summary: before.achievements === undefined, earned };
}

/** Show an earned title under the coop name, or none with `null`. */
export function chooseTitle(coop: CoopState, id: number | null): OpResult {
  if (id === null) {
    const { title: _old, ...rest } = coop;
    return { ok: true, coop: rest };
  }
  if (!getAchievement(id) || coop.achievements?.[id] === undefined) return { ok: false, error: 'not-earned' };
  return { ok: true, coop: { ...coop, title: id } };
}

/** The coop's title while it is a known, earned one. */
export function titleOf(coop: CoopState): AchievementDef | undefined {
  const id = coop.title;
  if (id === undefined || coop.achievements?.[id] === undefined) return undefined;
  return getAchievement(id);
}
