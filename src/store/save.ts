import { get, update } from 'idb-keyval';
import type { CoopState } from '../core/types';
import { saveStore } from './db';

export const SAVE_SCHEMA = 1;
const KEY = 'save';

export interface SaveFile { schema: 1; revision: number; savedAt: number; coop: CoopState }
export type LoadResult =
  | { status: 'ok'; save: SaveFile }
  | { status: 'empty' }
  | { status: 'unavailable' }
  | { status: 'newer' };
export type WriteResult = { ok: true; revision: number } | { ok: false; reason: 'stale' | 'unavailable' };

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

export function migrate(raw: unknown): SaveFile {
  if (!isObject(raw) || typeof raw.schema !== 'number') throw new SaveError('invalid');
  if (raw.schema > SAVE_SCHEMA) throw new SaveError('newer');
  if (raw.schema !== SAVE_SCHEMA) throw new SaveError('invalid');
  const coop = raw.coop;
  if (
    !isCount(raw.revision) || typeof raw.savedAt !== 'number' || !isObject(coop) ||
    typeof coop.coopId !== 'string' || !isObject(coop.pets) || !Array.isArray(coop.eggs) || !isObject(coop.inventory)
  ) throw new SaveError('invalid');
  // Spar fields arrived after the first schema-1 saves; fill them in. PetLife.spar stays absent until a spar.
  const file = raw as unknown as SaveFile;
  const c = file.coop;
  return {
    ...file,
    coop: {
      ...c,
      rivals: Array.isArray(c.rivals) ? c.rivals.filter(isRival) : [],
      sparSeen: Array.isArray(c.sparSeen) ? c.sparSeen.filter(isString) : [],
      sparDay: isCount(c.sparDay) ? c.sparDay : 0,
      sparRewardsToday: isCount(c.sparRewardsToday) ? c.sparRewardsToday : 0,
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
    return { status: 'unavailable' };
  }
}

/** Compare-and-set on the revision, inside one readwrite transaction, so concurrent writers cannot both win. */
export async function writeSave(coop: CoopState, baseRevision: number, now: number): Promise<WriteResult> {
  let result: WriteResult = { ok: false, reason: 'stale' };
  try {
    await update<unknown>(
      KEY,
      (stored) => {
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
