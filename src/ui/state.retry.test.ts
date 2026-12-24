import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { BASIC_FOOD_ID, TUNING } from '../data';
import { combinePets } from '../core/combine';
import { feedPet, newCoop, renameCoop, tick } from '../core/coop';
import { testEnv } from '../core/env';
import { startExpedition } from '../core/expeditionOps';
import { rollPet } from '../core/generate';
import type { CoopState, PetEntry } from '../core/types';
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
const { boot, coop, resetState, runOp, runTick, storage, titleToast } = await import('./state');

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

  it('a feed retried onto a save where another tab sent the pet away fails with away, and loot lands once', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    const made = newCoop('Moon barn', env);
    if (!made.ok) throw new Error(made.error);
    env.advance(TUNING.hatchMs);
    const hatched = tick(made.coop, env).coop;
    const petId = Object.keys(hatched.pets)[0]!;
    coop.value = hatched; // this tab holds revision 0 with the pet at home

    // Tab A sends the pet away and saves just before this tab's first write.
    let otherWrites = 0;
    hooks.beforeWrite = async () => {
      if (otherWrites >= 1) return;
      otherWrites++;
      const sent = startExpedition(hatched, petId, 1, testEnv(env.now(), 2));
      if (!sent.ok) throw new Error(sent.error);
      const r = await writeSave(sent.coop, 0, env.now());
      if (!r.ok) throw new Error('other tab failed to write');
    };

    const r = await runOp((c, e) => feedPet(c, petId, BASIC_FOOD_ID, e));
    expect(r).toEqual({ ok: false, error: 'away' });
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(saved.save.revision).toBe(1);
    const exp = saved.save.coop.pets[petId]!.life.away!;
    expect(exp).toBeDefined();
    expect(coop.value!.pets[petId]!.life.away).toEqual(exp); // this tab now shows the reloaded coop

    // The trip ends; repeated ticks grant its loot once.
    hooks.beforeWrite = undefined;
    env.advance(exp.endsAt - env.now() + 60_000);
    await runTick();
    await runTick();
    await runTick();
    const after = await loadSave();
    if (after.status !== 'ok') throw new Error(after.status);
    for (const c of [after.save.coop, coop.value!]) {
      expect(c.reports).toHaveLength(1);
      expect(c.pets[petId]!.life.away).toBeUndefined();
      // Encounters are decided as the trip goes, so the loot is the settled report's.
      const { loot } = c.reports![0]!;
      expect(Object.keys(loot.foods).length).toBeGreaterThan(0);
      for (const [id, n] of Object.entries(loot.foods)) {
        expect(c.inventory[Number(id)]).toBe((hatched.inventory[Number(id)] ?? 0) + n);
      }
    }
  });


  it('a combine retried onto a save where another tab combined the same pair fails with cooldown, and one egg is laid', async () => {
    const env = testEnv(T0, 1);
    await boot(env);
    const made = newCoop('Moon barn', env);
    if (!made.ok) throw new Error(made.error);
    const origin = { coopId: made.coop.coopId, coopName: made.coop.coopName, how: 'hatched' as const };
    const adult = (id: string, speciesId: number, seed: number): PetEntry => ({
      pet: { ...rollPet({ id, speciesId, seed, now: T0 - 4 * 86_400_000, origin }), stage: 'adult' },
      life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: T0, lastCareAt: T0, sleeping: false },
    });
    const a = adult('aaaaaaaaaaa1', 1, 101);
    const b = adult('bbbbbbbbbbb2', 10, 202);
    const start: CoopState = { ...made.coop, eggs: [], pets: { [a.pet.id]: a, [b.pet.id]: b } };
    coop.value = start; // this tab holds revision 0 with both pets ready

    // Tab A combines the same pair and saves just before this tab's first write.
    let otherWrites = 0;
    hooks.beforeWrite = async () => {
      if (otherWrites >= 1) return;
      otherWrites++;
      const other = combinePets(start, a.pet.id, b.pet.id, testEnv(env.now(), 2));
      if (!other.ok) throw new Error(other.error);
      const r = await writeSave(other.coop, 0, env.now());
      if (!r.ok) throw new Error('other tab failed to write');
    };

    const r = await runOp((c, e) => combinePets(c, a.pet.id, b.pet.id, e));
    expect(r).toEqual({ ok: false, error: 'cooldown' });
    expect(otherWrites).toBe(1);
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(saved.save.revision).toBe(1);
    for (const c of [saved.save.coop, coop.value!]) {
      expect(c.eggs).toHaveLength(1);
      expect(c.recipes).toEqual({ 1: T0 });
      expect(c.pets[a.pet.id]!.life.combinedAt).toBe(T0);
      expect(c.pets[b.pet.id]!.life.combinedAt).toBe(T0);
    }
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

  it('a stale write re-runs the op with settling and announces only what was saved', async () => {
    await boot(testEnv(T0, 1));
    coop.value = { ...starterCoop(), achievements: {} }; // this tab holds revision 0
    let otherWrites = 0;
    hooks.beforeWrite = async () => {
      if (otherWrites >= 1) return;
      otherWrites++;
      // The other tab already earned Gentle Paws (id 4).
      const r = await writeSave({ ...starterCoop(), achievements: { 4: T0 }, hats: [9] }, 0, T0);
      if (!r.ok) throw new Error('other tab failed to write');
    };
    await runOp((c) => ({ ok: true, coop: { ...c, tally: { pat: 50, game: 25 } } }));
    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error(saved.status);
    expect(Object.keys(saved.save.coop.achievements ?? {}).sort()).toEqual(['2', '4']);
    expect(titleToast.value?.text).toBe('New title: Game Fan!'); // Gentle Paws was the other tab's
  });
});
