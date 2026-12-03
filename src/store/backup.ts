import { decodeAnyCode } from '../core/sharecode';
import type { CoopState, Genes } from '../core/types';
import { migrate, SaveError } from './save';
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
      coop.eggs.every((e) => knownSpecies(e.speciesId) && e.parents.every((p) => genesOk(p.genes) && knownSpecies(p.ref.speciesId))) &&
      Object.values(coop.registry).every((r) => knownSpecies(r.speciesId)) &&
      (coop.rivals ?? []).every((r) => knownSpecies(r.speciesId) && rivalCodeOk(r.code)) &&
      Object.keys(coop.inventory).every((k) => inList(V010.foods, Number(k)))
    );
  } catch {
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
