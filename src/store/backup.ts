import { migrate, SaveError } from './save';
import type { SaveFile } from './save';

export function exportBackup(save: SaveFile): string {
  return JSON.stringify({ app: 'crittercoop', ...save });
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
  try {
    return { ok: true, save: migrate(rest) };
  } catch (e) {
    return { ok: false, error: e instanceof SaveError && e.code === 'newer' ? 'newer' : 'invalid' };
  }
}
