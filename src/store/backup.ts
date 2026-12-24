import { decodeAnyCode } from '../core/sharecode';
import type { CoopState, Genes } from '../core/types';
import { migrate, SAVE_SCHEMA, SaveError } from './save';
import type { SaveFile } from './save';
import V010 from './v010-content.json';

/**
 * The highest backup-file schema this app reads. The stored save stays schema 1; only a backup file says 2, and only
 * when its coop holds content v0.1.0 doesn't know. v0.1.0 refuses any schema above 1 as "newer", so a friend still on
 * v0.1.0 sees "This backup is from a newer Critter Coop" instead of restoring pets it can't draw or tick.
 */
export const BACKUP_SCHEMA_MAX = 2;

type IdLists = Record<string, readonly number[] | undefined>;
const inList = (list: readonly number[] | undefined, id: number): boolean => list !== undefined && list.includes(id);
const knownSpecies = (id: number): boolean => inList(V010.species, id);

function genesOk(g: Genes): boolean {
  const key = String(g.speciesId);
  return (
    knownSpecies(g.speciesId) && inList((V010.forms as IdLists)[key], g.formId) && inList((V010.patterns as IdLists)[key], g.patternId) &&
    g.traits.every((t) => inList(V010.traits, t)) && inList(V010.foods, g.favFood) && inList(V010.foods, g.hatedFood) &&
    inList(V010.games, g.favGame) && inList(V010.fears, g.fear) && inList(V010.habits, g.habit) &&
    inList(V010.speech, g.speech) && inList(V010.quirks, g.quirk)
  );
}

/**
 * A rival's code is kept for its pet snapshot, which v0.1.0 decodes on a rematch. A code this app can't decode is
 * no worse there than here, so only a decoded snapshot holding newer content counts.
 */
function rivalCodeOk(code: string): boolean {
  const d = decodeAnyCode(code);
  return !d.ok || (genesOk(d.payload.pet.genes) && d.payload.pet.lineage.every((p) => knownSpecies(p.speciesId)));
}

/**
 * True when every content ID in the coop is one v0.1.0's tables hold (src/store/v010-content.json, frozen). A coop
 * that isn't well formed (the app only exports migrated coops) is not one v0.1.0 can read.
 */
export function readableByV010(coop: CoopState): boolean {
  try {
    return (
      Object.values(coop.pets).every(({ pet }) => genesOk(pet.genes) && pet.lineage.every((p) => knownSpecies(p.speciesId))) &&
      // v0.1.0 hatches an egg from parents[0] only, so a two-parent (combine) egg would lose a parent for good.
      coop.eggs.every((e) =>
        knownSpecies(e.speciesId) && e.parents.length <= 1 &&
        e.parents.every((p) => genesOk(p.genes) && knownSpecies(p.ref.speciesId))) &&
      Object.values(coop.registry).every((r) => knownSpecies(r.speciesId)) &&
      (coop.rivals ?? []).every((r) => knownSpecies(r.speciesId) && rivalCodeOk(r.code)) &&
      Object.keys(coop.inventory).every((k) => inList(V010.foods, Number(k))) &&
      // v0.1.0 knows no treats, so a coop holding one or a pet that has eaten one needs a v0.6.0 reader.
      Object.values(coop.treats ?? {}).every((n) => !(n > 0)) &&
      Object.values(coop.pets).every(({ life }) => life.treats === undefined) &&
      // v0.1.0 knows no Bond, so a pet with any needs a v0.7.0 reader.
      Object.values(coop.pets).every(({ life }) => !((life.bond?.value ?? 0) > 0)) &&
      // v0.1.0 knows no best scores or medals, so any on a pet or in the Kitchen need a v0.8.0 reader.
      Object.values(coop.pets).every(({ life }) => Object.keys(life.best ?? {}).length === 0) &&
      Object.keys(coop.kitchenBest ?? {}).length === 0 &&
      // v0.1.0 knows no worn trinkets, so a pet wearing one needs a v0.9.0 reader.
      Object.values(coop.pets).every(({ life }) => life.wearing === undefined) &&
      // v0.1.0 knows no Game night, so a pet with a Game night record needs a v0.12.0 reader.
      Object.values(coop.pets).every(({ life }) => life.gameNight === undefined) &&
      // v0.1.0 knows no diary, so a pet with one needs a v0.13.0 reader.
      Object.values(coop.pets).every(({ life }) => life.diary === undefined) &&
      // v0.1.0 knows no team trips, so a pet away on one, or a team report, needs a v0.14.0 reader.
      Object.values(coop.pets).every(({ life }) => life.away?.friend === undefined) &&
      // A raw save's reports may not be a list; v0.1.0 ignores them, so only a list can hold a team report.
      (Array.isArray(coop.reports) ? coop.reports : []).every((r) => r?.friend === undefined) &&
      // v0.1.0 knows no daily goals, so stored goals need a v0.8.0 reader.
      coop.goals === undefined &&
      // v0.1.0 would ignore the sitter and let the pets starve, so a backup with the sitter on says schema 2: readers
      // from v0.2.0 on accept schema 2 (before v0.11.0 they ignore the field).
      coop.sitter === undefined
    );
  } catch {
    // Reached only by malformed input (a hand-built coop, or a stored save migrate refused); tests pin true for the
    // v1 to M4 saves. Failing safe here means schema 2, which v0.1.0 refuses as newer.
    return false;
  }
}

/** The schema a backup of this coop says: 1 if v0.1.0 can read it, else 2. */
export function backupSchema(coop: CoopState): 1 | 2 {
  return readableByV010(coop) ? 1 : 2;
}

export function exportBackup(save: SaveFile): string {
  return JSON.stringify({ app: 'crittercoop', ...save, schema: backupSchema(save.coop) });
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The schema a raw stored save's download should say, or undefined to keep the stored one. A save that migrates says
 * the backup schema of its migrated coop. This app's migrate is stricter than v0.1.0's, so a schema-1 save it refuses
 * may still restore there: it says 2 unless every ID in its coop is one v0.1.0 knows. Any other schema is kept.
 */
function rawBackupSchema(raw: Record<string, unknown>): 1 | 2 | undefined {
  try {
    return backupSchema(migrate(raw).coop);
  } catch {
    if (raw.schema !== SAVE_SCHEMA || !isPlainObject(raw.coop)) return undefined;
    return readableByV010(raw.coop as unknown as CoopState) ? undefined : 2;
  }
}

/**
 * The text of "Download my save": the stored value as IndexedDB holds it, for when it can't be read or the app has
 * crashed. An object gets the backup marker, so a save that is in fact fine can be restored from it, and `schema` is
 * the only field ever changed (see rawBackupSchema). Anything else is written as it is.
 */
export function rawBackupText(raw: unknown): string {
  if (!isPlainObject(raw)) return JSON.stringify(raw);
  const schema = rawBackupSchema(raw);
  return JSON.stringify({ app: 'crittercoop', ...raw, ...(schema === undefined ? {} : { schema }) });
}

export function backupFileName(now: number): string {
  return `crittercoop-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
}

export function parseBackup(text: string): { ok: true; save: SaveFile } | { ok: false; error: 'invalid' | 'newer' } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'invalid' };
  }
  if (typeof raw !== 'object' || raw === null || (raw as { app?: unknown }).app !== 'crittercoop') {
    return { ok: false, error: 'invalid' };
  }
  const { app: _app, ...rest } = raw as Record<string, unknown>;
  // A backup file may say schema 2 (see BACKUP_SCHEMA_MAX); its body is a schema-1 save, which is what gets stored.
  const body = rest.schema === 2 ? { ...rest, schema: 1 } : rest;
  try {
    return { ok: true, save: migrate(body) };
  } catch (e) {
    return { ok: false, error: e instanceof SaveError && e.code === 'newer' ? 'newer' : 'invalid' };
  }
}
