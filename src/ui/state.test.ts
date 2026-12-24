import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { feedPet, newCoop, renameCoop, tick } from '../core/coop';
import { testEnv } from '../core/env';
import type { CoopState } from '../core/types';
import { TUNING } from '../data';
import { resetSaveStore, saveStore } from '../store/db';
import { loadSave, writeSave } from '../store/save';
import { noteFestival } from '../core/festival';
import type { GoalEvent } from '../data';
import { boot, coop, festivalToast, titleToast, replaceCoop, createCoop, freezeForUpdate, resetState, runOp, runTick, storage } from './state';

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

  it('an op that crosses a threshold saves the unlock and the hat in the same write and toasts it', async () => {
    await boot(testEnv(T0, 1));
    await createCoop('Moon barn');
    await runOp((c) => ({ ok: true, coop: { ...c, tally: { pat: 50 } } }));
    expect(titleToast.value?.text).toBe('New title: Gentle Paws! You got the Big Bow too!');
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(saved.save.coop.achievements?.[4]).toBe(T0);
    expect(saved.save.coop.hats).toEqual([9]);
  });

  it('the first op on a coop without achievements toasts one summary, and no single toasts', async () => {
    await boot(testEnv(T0, 1));
    await createCoop('Moon barn');
    const { achievements: _a, ...old } = coop.value!; // a coop saved before titles existed
    coop.value = old;
    const first = titleToast.value;
    await runOp((c) => ({ ok: true, coop: { ...c, tally: { pat: 50, game: 25 } } }));
    expect(first).toBeNull();
    expect(titleToast.value?.text).toBe("You've earned 2 titles! See them in the Journal.");
    const id = titleToast.value!.id;
    await runOp((c) => ({ ok: true, coop: c }));
    expect(titleToast.value?.id).toBe(id); // a reload or later op never re-announces
  });

  it('a tick that only earns a title is saved', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    await createCoop('Moon barn');
    coop.value = { ...coop.value!, tally: { pat: 50 } };
    const before = await loadSave();
    if (before.status !== 'ok') throw new Error(before.status);
    await runTick(); // no events, well under the 60 s rule
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(saved.save.revision).toBeGreaterThan(before.save.revision);
    expect(saved.save.coop.achievements?.[4]).toBe(T0);
  });

  describe('festival toast', () => {
    /** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival, in every time zone. */
    const W = Date.UTC(2026, 11, 23, 12);
    const times = (e: GoalEvent, n: number): GoalEvent[] => Array.from({ length: n }, () => e);
    const nearly = (c: CoopState): CoopState => noteFestival(c, [...times('feed', 8), ...times('pat', 10), 'tuck'], W);

    it('the pat that finishes the festival saves the hat in the same write and toasts "You finished the Snuggle Festival! You got the Flower Crown!"', async () => {
      await boot(testEnv(W, 1));
      await createCoop('Moon barn');
      await runOp((c) => ({ ok: true, coop: nearly(c) }));
      expect(festivalToast.value).toBeNull();
      await runOp((c) => ({ ok: true, coop: noteFestival(c, ['tuck'], W) }));
      expect(festivalToast.value?.text).toBe('You finished the Snuggle Festival! You got the Flower Crown!');
      const saved = await loadSave();
      if (saved.status !== 'ok') throw new Error(saved.status);
      expect(saved.save.coop.hats).toContain(17);
      expect(saved.save.coop.festival?.done).toBe(true);
    });

    it('finishing with the hat owned toasts the treat; a stale write announces only what was saved; a reload never re-announces', async () => {
      await boot(testEnv(W, 1));
      await createCoop('Moon barn');
      await runOp((c) => ({ ok: true, coop: nearly({ ...c, hats: [17] }) }));
      await runOp((c) => ({ ok: true, coop: noteFestival(c, ['tuck'], W) }));
      expect(festivalToast.value?.text).toMatch(/^You finished the Snuggle Festival! You got a .+\.$/);
      expect(festivalToast.value?.text).not.toContain('Flower Crown');
      const id = festivalToast.value!.id;
      await runOp((c) => ({ ok: true, coop: c }));
      expect(festivalToast.value?.id).toBe(id);
      // A reload shows no toast.
      resetState();
      await boot(testEnv(W, 1));
      expect(festivalToast.value).toBeNull();

      // Another tab already finished it: this tab's stale write re-runs on that save and announces nothing.
      resetState();
      resetSaveStore();
      await clear(saveStore());
      await boot(testEnv(W, 2));
      const base = nearly(starterCoop());
      coop.value = base; // this tab still holds revision 0
      const other = noteFestival(base, ['tuck'], W);
      expect(other.festival?.done).toBe(true);
      expect(await writeSave(other, 0, W)).toEqual({ ok: true, revision: 1 });
      await runOp((c) => ({ ok: true, coop: noteFestival(c, ['tuck'], W) }));
      expect(festivalToast.value).toBeNull();
      expect(coop.value?.tally?.festival).toBe(1);
    });
  });
});
