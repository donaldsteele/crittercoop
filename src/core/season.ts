import { SEASONS, TUNING, getSeason } from '../data';
import type { SeasonDef, SeasonKey } from '../data/seasons';
import { DK } from '../data/diaryKinds';
import { localMonth } from './day';
import { withDiary } from './diary';
import { hash32, hexToBytes } from './hash';
import { sitterOn } from './sitter';
import type { CoopState, OpResult, PetEntry, PetId } from './types';

/** The Seasons setting (v0.17.0). Northern is the default. */
export type SeasonMode = 'north' | 'south' | 'off';

/** Off when `off` is true, else south when `south` is true, else north. */
export function seasonMode(settings: CoopState['settings']): SeasonMode {
  const s = settings.seasons;
  return s?.off === true ? 'off' : s?.south === true ? 'south' : 'north';
}

/** The season id for a month (0 to 11). Southern adds six months first. The rule is frozen. */
export function seasonIdAt(month: number, south: boolean): number {
  const m = south ? (month + 6) % 12 : month;
  return m >= 2 && m <= 4 ? 1 : m >= 5 && m <= 7 ? 2 : m >= 8 && m <= 10 ? 3 : 4;
}

/** The season of the stored hemisphere at `now`, whatever the mode (finds follow it even when Off). */
export function seasonNow(settings: CoopState['settings'], now: number, offsetMin?: number): SeasonDef {
  const id = seasonIdAt(localMonth(now, offsetMin), settings.seasons?.south === true);
  return getSeason(id) ?? SEASONS[0]!;
}

/** The yard's season look, or undefined when Off (or with no settings): the yard keeps its summer look. */
export function seasonLook(settings: CoopState['settings'] | undefined, now: number, offsetMin?: number): SeasonKey | undefined {
  if (!settings || seasonMode(settings) === 'off') return undefined;
  return seasonNow(settings, now, offsetMin).key;
}

/**
 * Store a Seasons choice. Northern and Southern also note the current season silently, so switching hemisphere or
 * turning seasons back on never writes a diary line. Off keeps `south` as it was. No pet advances.
 */
export function setSeasons(coop: CoopState, mode: SeasonMode, now: number, offsetMin?: number): OpResult {
  const current = coop.settings.seasons;
  const seasons = mode === 'off' ? { ...current, off: true } : { south: mode === 'south', off: false };
  const settings = { ...coop.settings, seasons };
  if (mode === 'off') return { ok: true, coop: { ...coop, settings } };
  return { ok: true, coop: { ...coop, settings, season: seasonNow(settings, now, offsetMin).id } };
}

/**
 * Note the season at the end of a tick. Off, or the sitter on, or no change: the coop itself. First sight sets the
 * marker silently, and so does a step back to the season just before the marker (a clock or time zone move across an
 * edge), so one change never writes twice. A change forward moves the marker and writes one kind 18 entry to every pet
 * that is home, except a pet whose newest kind 18 entry already names this season.
 */
export function noteSeason(coop: CoopState, now: number, offsetMin?: number): CoopState {
  if (seasonMode(coop.settings) === 'off' || sitterOn(coop)) return coop;
  const id = seasonNow(coop.settings, now, offsetMin).id;
  if (coop.season === id) return coop;
  if (coop.season === undefined) return { ...coop, season: id };
  if (id === ((coop.season + 2) % 4) + 1) return { ...coop, season: id };
  const pets: Record<PetId, PetEntry> = {};
  for (const [pid, e] of Object.entries(coop.pets)) {
    const home = e.life.place === 'coop' && !e.life.away && e.life.ranAwayAt === undefined;
    pets[pid] = home && lastSeasonLine(e) !== id ? withDiary(e, { at: now, k: DK.season, a: id }) : e;
  }
  return { ...coop, pets, season: id };
}

/** The season id named by a pet's newest kind 18 entry (latest `at`, later in the list on a tie), if any. */
function lastSeasonLine(e: PetEntry): number | undefined {
  let best: { at: number; a?: number } | undefined;
  for (const d of e.life.diary ?? []) if (d.k === DK.season && (!best || d.at >= best.at)) best = d;
  return best?.a;
}

/** Whether today's snack brings a seasonal food too (stable per coop and UTC day). */
export function seasonTreat(coopId: string, day: number): boolean {
  return hash32('season-treat', hexToBytes(coopId), day) < TUNING.seasonTreatChance * 2 ** 32;
}

/** Whether the daily snack brings this season's decor piece today (v0.18.0): its own hash label, so no other roll changes. */
export function seasonDecor(coopId: string, day: number): boolean {
  return hash32('season-decor', hexToBytes(coopId), day) < TUNING.seasonDecorChance * 2 ** 32;
}
