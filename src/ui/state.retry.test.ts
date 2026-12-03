import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { newCoop, renameCoop } from '../core/coop';
import { testEnv } from '../core/env';
import type { CoopState } from '../core/types';
import { resetSaveStore, saveStore } from '../store/db';

// Another tab can save between every write this tab tries: `beforeWrite` plays that tab.
const hooks = vi.hoisted(() => ({ beforeWrite: undefined as (() => Promise<void>) | undefined }));

vi.mock('../store/save', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../store/save')>();
  return {
    ...mod,
    writeSave: async (...args: Parameters<typeof mod.writeSave>) => {
      await hooks.beforeWrite?.();
      return mod.writeSave(...args);
    },
  };
});

// The other tab writes with the real functions, so its writes don't trigger the hook.
const { loadSave, writeSave } = await vi.importActual<typeof import('../store/save')>('../store/save');
const { boot, coop, resetState, runOp, storage } = await import('./state');

const T0 = Date.UTC(2026, 2, 14);

function starterCoop(): CoopState {
  const r = newCoop('Moon barn', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
}

beforeEach(async () => {
  hooks.beforeWrite = undefined;
  resetState();
  resetSaveStore();
  await clear(saveStore());
});

afterEach(() => {
  hooks.beforeWrite = undefined;
  resetState();
});

describe('runOp stale retries', () => {
  it('survives two stale writes in a row and lands on the latest save', async () => {
    await boot(testEnv(T0, 1));
    coop.value = starterCoop(); // this tab holds revision 0
    // The other tab saves just before each of this tab's first two writes.
    let otherWrites = 0;
    hooks.beforeWrite = async () => {
      if (otherWrites >= 2) return;
      otherWrites++;
      const latest = await loadSave();
      const rev = latest.status === 'ok' ? latest.save.revision : 0;
      const base = latest.status === 'ok' ? latest.save.coop : starterCoop();
      const r = await writeSave({ ...base, lastTreatDay: base.lastTreatDay + 1 }, rev, T0);
      if (!r.ok) throw new Error('other tab failed to write');
    };

    const r = await runOp((c) => renameCoop(c, 'Sun barn'));
    expect(r.ok).toBe(true);
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(otherWrites).toBe(2);
    expect(saved.save.revision).toBe(3);
    expect(saved.save.coop.coopName).toBe('Sun barn');
    expect(saved.save.coop.lastTreatDay).toBe(starterCoop().lastTreatDay + 2); // both of the other tab's changes kept
    expect(coop.value).toEqual(saved.save.coop);
    expect(storage.value).toBe('ok');
  });

  it('gives up after 3 stale attempts without losing the in-memory change', async () => {
    await boot(testEnv(T0, 1));
    coop.value = starterCoop();
    let otherWrites = 0;
    hooks.beforeWrite = async () => {
      otherWrites++;
      const latest = await loadSave();
      const rev = latest.status === 'ok' ? latest.save.revision : 0;
      const base = latest.status === 'ok' ? latest.save.coop : starterCoop();
      await writeSave({ ...base, lastTreatDay: base.lastTreatDay + 1 }, rev, T0);
    };
    const r = await runOp((c) => renameCoop(c, 'Sun barn'));
    expect(r.ok).toBe(true);
    expect(otherWrites).toBe(3);
    expect(coop.value!.coopName).toBe('Sun barn');
  });
});
