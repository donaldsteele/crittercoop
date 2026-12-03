import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import fixtureJson from '../../tests/fixtures/save.v1.json';
import { newCoop } from '../core/coop';
import { testEnv } from '../core/env';
import type { CoopState } from '../core/types';
import { resetSaveStore, saveStore } from './db';
import { loadSave, migrate, writeSave } from './save';
import type { SaveFile } from './save';

function makeCoop(): CoopState {
  const r = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  resetSaveStore();
  await clear(saveStore());
});

describe('save', () => {
  it('write then load round-trips', async () => {
    const coop = makeCoop();
    expect(await writeSave(coop, 0, 1234)).toEqual({ ok: true, revision: 1 });
    const loaded = await loadSave();
    expect(loaded).toEqual({ status: 'ok', save: { schema: 1, revision: 1, savedAt: 1234, coop } });
  });

  it('an empty store loads as empty', async () => {
    expect(await loadSave()).toEqual({ status: 'empty' });
  });

  it('a stale write is rejected', async () => {
    const coop = makeCoop();
    expect(await writeSave(coop, 0, 1)).toEqual({ ok: true, revision: 1 });
    expect(await writeSave(coop, 0, 2)).toEqual({ ok: false, reason: 'stale' });
    expect(await writeSave(coop, 1, 3)).toEqual({ ok: true, revision: 2 });
  });

  it('concurrent writers from the same base cannot both succeed', async () => {
    const coop = makeCoop();
    const results = await Promise.all([writeSave(coop, 0, 1), writeSave(coop, 0, 2)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'stale' }]);
  });

  it('IndexedDB unavailable', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked');
    });
    resetSaveStore(); // force a new connection attempt
    expect(await loadSave()).toEqual({ status: 'unavailable' });
    expect(await writeSave(makeCoop(), 0, 1)).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('schema 2 is newer', async () => {
    const save: SaveFile = { schema: 1, revision: 1, savedAt: 1, coop: makeCoop() };
    expect(() => migrate({ ...save, schema: 2 })).toThrowError(expect.objectContaining({ code: 'newer' }));
    expect(() => migrate({ schema: 1 })).toThrowError(expect.objectContaining({ code: 'invalid' }));
    expect(() => migrate(null)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it('a stored schema 2 save loads as newer', async () => {
    const { set } = await import('idb-keyval');
    await set('save', { schema: 2, revision: 1, savedAt: 1, coop: makeCoop() }, saveStore());
    expect(await loadSave()).toEqual({ status: 'newer' });
  });

  it('a schema 1 save without the spar fields gets the defaults', () => {
    const old = JSON.parse(JSON.stringify(fixtureJson)) as { coop: Record<string, unknown> };
    for (const k of ['rivals', 'sparSeen', 'sparDay', 'sparRewardsToday']) delete old.coop[k];
    const { coop } = migrate(old);
    expect(coop).toMatchObject({ rivals: [], sparSeen: [], sparDay: 0, sparRewardsToday: 0 });
    for (const e of Object.values(coop.pets)) expect(e.life.spar).toBeUndefined();
    expect('spar' in Object.values(coop.pets)[0]!.life).toBe(false);
  });

  it('migrate keeps spar data that is already there', () => {
    const save: SaveFile = { schema: 1, revision: 1, savedAt: 1, coop: { ...makeCoop(), sparDay: 5, sparRewardsToday: 2, sparSeen: ['a:b'] } };
    expect(migrate(JSON.parse(JSON.stringify(save)))).toEqual(save);
  });

  it('migrate drops malformed rivals and sparSeen entries', () => {
    const good = { code: 'c', petId: 'p', name: 'n', speciesId: 1, coopName: 'k', lastAt: 5, w: 1, l: 0 };
    const raw = JSON.parse(JSON.stringify({ schema: 1, revision: 1, savedAt: 1, coop: makeCoop() }));
    raw.coop.rivals = [null, 7, {}, { ...good, w: 'x' }, good];
    raw.coop.sparSeen = ['a:b', null, 3, {}];
    const { coop } = migrate(raw);
    expect(coop.rivals).toEqual([good]);
    expect(coop.sparSeen).toEqual(['a:b']);
  });

  it('the v1 save fixture loads unchanged', async () => {
    const fixture: unknown = JSON.parse(JSON.stringify(fixtureJson));
    expect(migrate(fixture)).toEqual(fixture);
    const { set } = await import('idb-keyval');
    await set('save', fixture, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: fixture });
  });
});
