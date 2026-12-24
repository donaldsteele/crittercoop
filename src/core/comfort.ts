import type { ComfortKey, CoopState, OpResult } from './types';

export const COMFORT_KEYS: readonly ComfortKey[] = ['big', 'contrast', 'slow'];

/** Set one comfort choice. Nothing else changes, and no pet advances. */
export function setComfort(coop: CoopState, key: ComfortKey, on: boolean): OpResult {
  const { settings } = coop;
  return { ok: true, coop: { ...coop, settings: { ...settings, comfort: { ...settings.comfort, [key]: on } } } };
}
