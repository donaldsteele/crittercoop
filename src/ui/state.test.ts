import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { feedPet, newCoop, renameCoop, tick } from '../core/coop';
import { testEnv } from '../core/env';
import type { CoopState } from '../core/types';
import { TUNING } from '../data';
import { resetSaveStore, saveStore } from '../store/db';
import { loadSave, writeSave } from '../store/save';
import { boot, coop, replaceCoop, createCoop, freezeForUpdate, resetState, runOp, runTick, storage } from './state';

const T0 = Date.UTC(2026, 2, 14);

function starterCoop(): CoopState {
  const r = newCoop('Moon barn', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  resetState();
  resetSaveStore();
  await clear(saveStore());
});

afterEach(() => resetState());

describe('state', () => {
  it('boot with an empty save has no coop and storage ok', async () => {
    await boot(testEnv(T0, 1));
    expect(coop.value).toBeNull();
    expect(storage.value).toBe('ok');
  });

  it('createCoop saves the new coop', async () => {
    await boot(testEnv(T0, 1));
    const r = await createCoop('Moon barn');
    expect(r.ok).toBe(true);
    expect(coop.value?.coopName).toBe('Moon barn');
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.coopName).toBe('Moon barn');
  });

  it('runOp keeps the other tab\'s change', async () => {
    await boot(testEnv(T0, 1));
    const base = starterCoop();
    coop.value = base; // this tab still holds revision 0
    const later = testEnv(T0, 2);
    later.advance(TUNING.hatchMs);
    const other = tick(base, later).coop; // the other tab hatched the egg
    expect(Object.keys(other.pets)).toHaveLength(1);
    expect(await writeSave(other, 0, T0)).toEqual({ ok: true, revision: 1 });

    const r = await runOp((c) => renameCoop(c, 'Sun barn'));
    expect(r.ok).toBe(true);
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(saved.save.revision).toBe(2);
    expect(saved.save.coop.coopName).toBe('Sun barn');
    expect(Object.keys(saved.save.coop.pets)).toEqual(Object.keys(other.pets));
    expect(coop.value).toEqual(saved.save.coop);

    // the revision was updated, so the next op saves without conflict
    await runOp((c) => renameCoop(c, 'Star barn'));
    const again = await loadSave();
    expect(again.status === 'ok' && again.save.revision).toBe(3);
  });

  it('runOp with storage unavailable still updates state and sets storage', async () => {
    await boot(testEnv(T0, 1));
    coop.value = starterCoop();
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked');
    });
    resetSaveStore();
    const r = await runOp((c) => renameCoop(c, 'Sun barn'));
    expect(r.ok).toBe(true);
    expect(coop.value?.coopName).toBe('Sun barn');
    expect(storage.value).toBe('unavailable');
  });

  it('a corrupt save is never written over', async () => {
    const { set, get } = await import('idb-keyval');
    await set('save', { schema: 1, junk: true }, saveStore());
    await boot(testEnv(T0, 1));
    expect(storage.value).toBe('corrupt');
    await createCoop('Moon barn');
    expect(coop.value?.coopName).toBe('Moon barn');
    expect(await get('save', saveStore())).toEqual({ schema: 1, junk: true });
  });

  it('a newer save written by another tab mid-session is not written over, and blocks', async () => {
    const { set, get } = await import('idb-keyval');
    await boot(testEnv(T0, 1));
    await createCoop('Moon barn');
    const newer = { schema: 2, revision: 1, savedAt: 1, coop: starterCoop() }; // same revision this tab holds
    await set('save', newer, saveStore());
    await runOp((c) => renameCoop(c, 'Sun barn'));
    expect(storage.value).toBe('newer');
    expect(await get('save', saveStore())).toEqual(newer);
  });

  it('a newer save blocks and is not written over', async () => {
    const { set } = await import('idb-keyval');
    await set('save', { schema: 2, revision: 1, savedAt: 1, coop: starterCoop() }, saveStore());
    await boot(testEnv(T0, 1));
    expect(storage.value).toBe('newer');
    expect(coop.value).toBeNull();
  });

  it('a quiet tick is saved at most once a minute, but a hatch is saved at once', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    await createCoop('Moon barn'); // saved: revision 1
    const storedRevision = async (): Promise<number> => {
      const s = await loadSave();
      return s.status === 'ok' ? s.save.revision : -1;
    };
    env.advance(15_000);
    await runTick();
    expect(await storedRevision()).toBe(1);
    env.advance(30_000);
    await runTick();
    expect(await storedRevision()).toBe(1);
    env.advance(15_000); // 60 s since the last save
    await runTick();
    expect(await storedRevision()).toBe(2);
    env.advance(TUNING.hatchMs - 90_000); // 30 s before the egg is due
    await runTick();
    expect(await storedRevision()).toBe(3);
    env.advance(30_000); // the egg is due, only 30 s after the last save
    await runTick();
    expect(Object.keys(coop.value?.pets ?? {})).toHaveLength(1);
    expect(await storedRevision()).toBe(4);
  });

  it('the tick loop hatches the egg on schedule while visible', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const env = testEnv(T0, 1);
      await boot(env);
      await createCoop('Moon barn');
      env.advance(TUNING.hatchMs);
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.waitFor(() => expect(Object.keys(coop.value?.pets ?? {})).toHaveLength(1));
      const saved = await loadSave();
      expect(saved.status === 'ok' && Object.keys(saved.save.coop.pets)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('replaceCoop refuses under a newer save and leaves the coop alone', async () => {
    await boot(testEnv(T0, 1));
    await createCoop('Moon barn');
    const before = coop.value;
    storage.value = 'newer';
    const r = await replaceCoop({ ...before!, coopName: 'Other' });
    expect(r.ok).toBe(false);
    expect(coop.value).toBe(before);
  });

  it('replaceCoop reports saved: false when storage is unavailable', async () => {
    await boot(testEnv(T0, 1));
    await createCoop('Moon barn');
    storage.value = 'unavailable';
    const r = await replaceCoop({ ...coop.value!, coopName: 'Other' });
    expect(r.ok && r.saved).toBe(false);
    expect(coop.value!.coopName).toBe('Other');
  });
  it('an outdated tab neither ticks nor saves', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const env = testEnv(T0, 1);
      await boot(env);
      await createCoop('Moon barn');
      env.advance(TUNING.hatchMs);
      await runTick(); // hatched and saved
      const storedRevision = async (): Promise<number> => {
        const s = await loadSave();
        return s.status === 'ok' ? s.save.revision : -1;
      };
      // Control: a tab that is not outdated saves a quiet tick within a minute.
      const start = await storedRevision();
      env.advance(60_000);
      await vi.advanceTimersByTimeAsync(60_000);
      await vi.waitFor(async () => expect(await storedRevision()).toBe(start + 1));

      const rev = await storedRevision();
      const before = coop.value;
      const petId = Object.keys(before!.pets)[0]!;
      freezeForUpdate();
      freezeForUpdate(); // idempotent
      expect(storage.value).toBe('outdated');
      expect(await runOp((c, e) => feedPet(c, petId, 0, e))).toEqual({ ok: false, error: 'outdated' });
      expect(coop.value).toBe(before);
      expect(await runTick()).toEqual({ ok: false, error: 'outdated' });
      expect(await replaceCoop({ ...before!, coopName: 'Other' })).toEqual({ ok: false, error: 'outdated' });
      expect(await createCoop('Sun barn')).toEqual({ ok: false, error: 'outdated' });
      expect(coop.value).toBe(before);
      env.advance(60_000);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(coop.value).toBe(before);
      expect(await storedRevision()).toBe(rev);
    } finally {
      vi.useRealTimers();
    }
  });

  it('freezing under a newer save keeps the newer-save block', async () => {
    const { set } = await import('idb-keyval');
    await set('save', { schema: 2, revision: 1, savedAt: 1, coop: starterCoop() }, saveStore());
    await boot(testEnv(T0, 1));
    freezeForUpdate();
    expect(storage.value).toBe('newer');
  });

  it('freezing over a corrupt save keeps the corrupt save untouched and its banner', async () => {
    const { set, get } = await import('idb-keyval');
    await set('save', { schema: 1, junk: true }, saveStore());
    await boot(testEnv(T0, 1));
    freezeForUpdate();
    expect(storage.value).toBe('corrupt');
    expect(await get('save', saveStore())).toEqual({ schema: 1, junk: true });
  });
});
