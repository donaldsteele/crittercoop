import { describe, expect, it } from 'vitest';
import { newCoop } from './coop';
import { COMFORT_KEYS, setComfort } from './comfort';
import { testEnv } from './env';

const r = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
if (!r.ok) throw new Error(r.error);
const base = r.coop;

describe('setComfort', () => {
  it('sets one key and keeps the others, the rest of settings and the coop', () => {
    expect(COMFORT_KEYS).toEqual(['big', 'contrast', 'slow']);
    const withSettings = { ...base, settings: { ...base.settings, lastBackupAt: 5, comfort: { slow: true } } };
    const out = setComfort(withSettings, 'big', true);
    if (!out.ok) throw new Error(out.error);
    expect(out.coop).toEqual({ ...withSettings, settings: { ...withSettings.settings, comfort: { slow: true, big: true } } });
    expect(out.coop.pets).toBe(withSettings.pets);
    const off = setComfort(out.coop, 'slow', false);
    if (!off.ok) throw new Error(off.error);
    expect(off.coop.settings.comfort).toEqual({ slow: false, big: true });
    expect(base.settings.comfort).toBeUndefined();
  });
});
