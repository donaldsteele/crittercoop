import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import fixtureJson from '../../tests/fixtures/save.v1.json';
import m2Json from '../../tests/fixtures/save.m2.json';
import m3Json from '../../tests/fixtures/save.m3.json';
import m4Json from '../../tests/fixtures/save.m4.json';
import m5Json from '../../tests/fixtures/save.m5.json';
import m7Json from '../../tests/fixtures/save.m7.json';
import m8Json from '../../tests/fixtures/save.m8.json';
import m9Json from '../../tests/fixtures/save.m9.json';
import m11Json from '../../tests/fixtures/save.m11.json';
import m12Json from '../../tests/fixtures/save.m12.json';
import m13Json from '../../tests/fixtures/save.m13.json';
import m14Json from '../../tests/fixtures/save.m14.json';
import m15Json from '../../tests/fixtures/save.m15.json';
import m16Json from '../../tests/fixtures/save.m16.json';
import m17Json from '../../tests/fixtures/save.m17.json';
import m18Json from '../../tests/fixtures/save.m18.json';
import m19Json from '../../tests/fixtures/save.m19.json';
import m20Json from '../../tests/fixtures/save.m20.json';
import m21Json from '../../tests/fixtures/save.m21.json';
import { bedState, spotReadyAt, treeReadyAt } from '../core/worldGather';
import { yardPlacements } from '../core/decor';
import { dayIndex } from '../core/day';
import { newCoop } from '../core/coop';
import { testEnv } from '../core/env';
import { petMedal } from '../core/medals';
import { decideEncounter, openEncounter, planExpedition } from '../core/expeditionPlan';
import { settleReturns } from '../core/expeditionOps';
import type { CoopState } from '../core/types';
import { resetSaveStore, saveStore } from './db';
import { loadSave, migrate, readRawSave, writeSave } from './save';
import type { SaveFile } from './save';

function makeCoop(): CoopState {
  const r = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
}

/** A pre-M5 save as migrate returns it: with the M5 default `recipes: {}` filled in. */
const withRecipes = (s: SaveFile): SaveFile => ({ ...s, coop: { ...s.coop, recipes: {}, treats: {} } });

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
    expect(loaded).toEqual({ status: 'ok', save: withRecipes({ schema: 1, revision: 1, savedAt: 1234, coop }) });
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

  it('a stored save that fails validation loads as corrupt, not unavailable', async () => {
    const { set } = await import('idb-keyval');
    await set('save', { schema: 1, junk: true }, saveStore());
    expect(await loadSave()).toEqual({ status: 'corrupt' });
    await set('save', 'not an object', saveStore());
    expect(await loadSave()).toEqual({ status: 'corrupt' });
  });

  it('writeSave refuses to write over a newer save', async () => {
    const { set, get } = await import('idb-keyval');
    const newer = { schema: 2, revision: 1, savedAt: 1, coop: makeCoop() };
    await set('save', newer, saveStore());
    expect(await writeSave(makeCoop(), 1, 5)).toEqual({ ok: false, reason: 'newer' });
    expect(await get('save', saveStore())).toEqual(newer);
  });

  it('readRawSave returns the stored value as it is, without checking it', async () => {
    const { set } = await import('idb-keyval');
    expect(await readRawSave()).toBeUndefined();
    await set('save', { schema: 1, junk: [1, 2] }, saveStore());
    expect(await readRawSave()).toEqual({ schema: 1, junk: [1, 2] });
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
    expect(migrate(JSON.parse(JSON.stringify(save)))).toEqual(withRecipes(save));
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

  it('the v1 save fixture loads with only the M2 and M5 defaults added', async () => {
    const fixture = JSON.parse(JSON.stringify(fixtureJson)) as SaveFile;
    const expected = { ...fixture, coop: { ...fixture.coop, trinkets: {}, reports: [], recipes: {}, treats: {} } };
    expect(migrate(JSON.parse(JSON.stringify(fixtureJson)))).toEqual(expected);
    expect('runawayArmedAt' in migrate(JSON.parse(JSON.stringify(fixtureJson))).coop).toBe(false);
    const { set } = await import('idb-keyval');
    await set('save', fixture, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: expected });
  });

  it('a schema-1 save without treats migrates to treats {}', () => {
    const m = migrate(JSON.parse(JSON.stringify(m5Json)));
    expect(m.coop.treats).toEqual({});
  });

  it('the M2 save fixture loads with only recipes {} added', () => {
    const m2 = JSON.parse(JSON.stringify(m2Json)) as SaveFile;
    expect(migrate(JSON.parse(JSON.stringify(m2)))).toEqual(withRecipes(m2));
  });

  it('the M3 save fixture loads with only recipes {} added', () => {
    const m3 = JSON.parse(JSON.stringify(m3Json)) as SaveFile;
    expect(migrate(JSON.parse(JSON.stringify(m3)))).toEqual(withRecipes(m3));
  });

  it('an M4 save gains recipes {}', () => {
    const m4 = JSON.parse(JSON.stringify(m4Json)) as SaveFile;
    expect('recipes' in m4.coop).toBe(false);
    expect(migrate(JSON.parse(JSON.stringify(m4)))).toEqual(withRecipes(m4));
    const lives = Object.values(migrate(JSON.parse(JSON.stringify(m4Json))).coop.pets).map((e) => e.life);
    expect(lives.filter((l) => l.drift !== undefined)).toHaveLength(2);
    // A pet without a drift record keeps the key absent: migrate adds no default.
    expect(lives.some((l) => !('drift' in l))).toBe(true);
  });

  it('the M5 save fixture loads unchanged', () => {
    const m5 = JSON.parse(JSON.stringify(m5Json)) as SaveFile;
    expect(migrate(JSON.parse(JSON.stringify(m5)))).toEqual({ ...m5, coop: { ...m5.coop, treats: {} } });
    expect(Object.keys(m5.coop.recipes ?? {})).toEqual(['2']);
    const combined = Object.values(m5.coop.pets).filter((e) => e.life.combinedAt !== undefined);
    expect(combined.length).toBeGreaterThanOrEqual(2);
    // A pet that never combined keeps the key absent: migrate adds no default.
    expect(Object.values(m5.coop.pets).some((e) => !('combinedAt' in e.life))).toBe(true);
    expect(m5.coop.eggs.some((e) => e.parents.length === 2 && e.incubating)).toBe(true);
  });

  it('the M7 save fixture (v0.7.0) loads with only recipes {} added and round-trips through storage', async () => {
    const raw = JSON.parse(JSON.stringify(m7Json)) as SaveFile;
    // A coop that never combined has no recipes key; migrate fills it in, as for every save before M5.
    expect('recipes' in raw.coop).toBe(false);
    const m7 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m7).toEqual({ ...raw, coop: { ...raw.coop, recipes: {} } });
    // What the fixture is for: Bond with a tuck and today's visits, treats on hand, and a trip in flight.
    const lives = Object.values(m7.coop.pets).map((e) => e.life);
    expect(lives.some((l) => (l.bond?.value ?? 0) > 0 && (l.bond?.visits ?? 0) > 0)).toBe(true);
    expect(lives.some((l) => l.sleeping && l.bond?.tucked === true)).toBe(true);
    expect(Object.values(m7.coop.treats ?? {}).some((n) => n > 0)).toBe(true);
    const away = lives.find((l) => l.away?.encounters)!.away!;
    expect(away.difficultyAtStart).toBeGreaterThan(0);
    expect(away.encounters!.map((e) => e.chosen?.kind)).toEqual(['stat', 'treat', undefined]);
    expect(openEncounter(away, m7.savedAt)).toBe(2);
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    const loaded = await loadSave();
    expect(loaded).toEqual({ status: 'ok', save: m7 });
    expect(await writeSave(m7.coop, m7.revision, m7.savedAt + 1)).toEqual({ ok: true, revision: m7.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m7, revision: m7.revision + 1, savedAt: m7.savedAt + 1 } });
  });

  it('the M8 save fixture (v0.8.0) loads unchanged and round-trips through storage', async () => {
    const raw = JSON.parse(JSON.stringify(m8Json)) as SaveFile;
    const m8 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m8).toEqual(raw);
    // What the fixture is for: a pet best with a medal, Kitchen bests, and goals with one done and one open.
    const lives = Object.values(m8.coop.pets).map((e) => e.life);
    expect(lives.some((l) => (l.best?.[1] ?? 0) > 0 && petMedal(l, 1) === 'gold')).toBe(true);
    expect(m8.coop.kitchenBest).toEqual({ 'berry-patch': 12, stir: 31 });
    const items = m8.coop.goals!.items;
    expect(items).toHaveLength(3);
    expect(items.some((i) => i.done)).toBe(true);
    expect(items.some((i) => !i.done)).toBe(true);
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m8 });
    expect(await writeSave(m8.coop, m8.revision, m8.savedAt + 1)).toEqual({ ok: true, revision: m8.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m8, revision: m8.revision + 1, savedAt: m8.savedAt + 1 } });
  });

  it('the M9 save fixture (v0.9.0) loads unchanged and round-trips through storage', async () => {
    const raw = JSON.parse(JSON.stringify(m9Json)) as SaveFile;
    const m9 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m9).toEqual(raw);
    // What the fixture is for: a pet wearing a found trinket, and a Best pet with today's gift collected.
    const lives = Object.values(m9.coop.pets).map((e) => e.life);
    const worn = lives.find((l) => l.wearing !== undefined)!;
    expect(m9.coop.trinkets?.[worn.wearing!]).toBeGreaterThan(0);
    expect(lives.some((l) => (l.bond?.value ?? 0) >= 80 && l.bond?.giftDay !== undefined)).toBe(true);
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m9 });
    expect(await writeSave(m9.coop, m9.revision, m9.savedAt + 1)).toEqual({ ok: true, revision: m9.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m9, revision: m9.revision + 1, savedAt: m9.savedAt + 1 } });
  });

  it('the M11 save fixture (v0.11.0) loads unchanged, holds the sitter and round-trips through storage', async () => {
    const raw = JSON.parse(JSON.stringify(m11Json)) as SaveFile;
    const m11 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m11).toEqual(raw);
    expect(m11.coop.sitter).toEqual({ since: m11.savedAt });
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m11 });
    expect(await writeSave(m11.coop, m11.revision, m11.savedAt + 1)).toEqual({ ok: true, revision: m11.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m11, revision: m11.revision + 1, savedAt: m11.savedAt + 1 } });
  });

  it('save.m12.json loads, and gameNight survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m12Json)) as SaveFile;
    const m12 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m12).toEqual(raw);
    // What the fixture is for: the M11 save with one pet holding a Game night record.
    const records = Object.values(m12.coop.pets).map((e) => e.life.gameNight).filter((g) => g !== undefined);
    expect(records).toEqual([{ played: 3, trophies: 1, best: 1, nights: [2864434397, 17, 3735928559] }]);
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m12 });
    expect(await writeSave(m12.coop, m12.revision, m12.savedAt + 1)).toEqual({ ok: true, revision: m12.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m12, revision: m12.revision + 1, savedAt: m12.savedAt + 1 } });
  });

  it('save.m13.json loads, its diary is kept, and an unknown kind survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m13Json)) as SaveFile;
    const m13 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m13).toEqual(raw);
    const diaries = Object.values(m13.coop.pets).map((e) => e.life.diary).filter((d) => d !== undefined);
    expect(diaries).toHaveLength(1);
    const kinds = diaries[0]!.map((d) => d.k);
    for (const k of [1, 3, 9, 11, 14, 99]) expect(kinds).toContain(k);
    expect(diaries[0]!.find((d) => d.k === 3)?.b).toBeDefined();
    expect(diaries[0]!.find((d) => d.k === 9)?.n).toBeDefined();
    expect(diaries[0]!.find((d) => d.k === 99)).toBeDefined();
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m13 });
    expect(await writeSave(m13.coop, m13.revision, m13.savedAt + 1)).toEqual({ ok: true, revision: m13.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m13, revision: m13.revision + 1, savedAt: m13.savedAt + 1 } });
  });

  it('save.m14.json loads, keeps takenCodes, giftsMade and the friend on the trip and report, and survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m14Json)) as SaveFile;
    const m14 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m14).toEqual(raw);
    expect(m14.coop.takenCodes!.some((k) => k.startsWith('g:'))).toBe(true);
    expect(m14.coop.takenCodes!.some((k) => k.startsWith('t:'))).toBe(true);
    expect(m14.coop.giftsMade).toHaveLength(1);
    const away = Object.values(m14.coop.pets).map((e) => e.life.away).find((a) => a?.friend);
    expect(away?.friend?.name).toBe('Mochi');
    expect(away?.encounters?.length).toBeGreaterThan(0);
    expect(away?.petAtStart).toBeDefined();
    expect(m14.coop.reports!.filter((x) => x.friend)).toHaveLength(1);
    const diaries = Object.values(m14.coop.pets).flatMap((e) => e.life.diary ?? []);
    expect(diaries.find((d) => d.k === 15)).toMatchObject({ k: 15, a: expect.any(Number), b: expect.any(Number) });
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m14 });
    expect(await writeSave(m14.coop, m14.revision, m14.savedAt + 1)).toEqual({ ok: true, revision: m14.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m14, revision: m14.revision + 1, savedAt: m14.savedAt + 1 } });
  });

  it('save.m15.json loads, keeps hat, hatsTried, hats, achievements, title and tally, and survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m15Json)) as SaveFile;
    const m15 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m15).toEqual(raw);
    const wearer = Object.values(m15.coop.pets).find((e) => e.life.hat !== undefined);
    expect(wearer?.life.hat).toBe(2);
    expect(wearer?.life.hatsTried).toEqual([2, 9]);
    expect(wearer?.life.diary).toEqual([{ at: expect.any(Number), k: 16, a: 2, n: 2 }]);
    expect(m15.coop.hats).toEqual([9]);
    expect(Object.keys(m15.coop.achievements!)).toHaveLength(2);
    expect(m15.coop.achievements![4]).toBeDefined();
    expect(m15.coop.title).toBe(4);
    expect(m15.coop.tally).toEqual({ pat: 50, game: 3, trip: 2 });
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m15 });
    expect(await writeSave(m15.coop, m15.revision, m15.savedAt + 1)).toEqual({ ok: true, revision: m15.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m15, revision: m15.revision + 1, savedAt: m15.savedAt + 1 } });
  });

  it('save.m16.json loads, keeps festival, hats, tally.festival, the k 17 diary entry and settings.comfort, and survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m16Json)) as SaveFile;
    const m16 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m16).toEqual(raw);
    expect(m16.coop.festival).toEqual({ week: 2933, steps: [8, 10, 2], done: true });
    expect(m16.coop.hats).toEqual([9, 17]);
    expect(m16.coop.tally!.festival).toBe(1);
    const rowan = Object.values(m16.coop.pets).find((e) => e.pet.name === 'Rowan')!;
    expect(rowan.life.diary!.at(-1)).toEqual({ at: m16.savedAt - 3600000, k: 17, a: 5 });
    expect(m16.coop.settings).toEqual({ muted: false, comfort: { big: true, slow: false } });
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m16 });
    expect(await writeSave(m16.coop, m16.revision, m16.savedAt + 1)).toEqual({ ok: true, revision: m16.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m16, revision: m16.revision + 1, savedAt: m16.savedAt + 1 } });
  });

  it('save.m17.json loads, keeps settings.seasons, season, the k 18 entry, seasonal stash, trinket, treat, hat, title and both seasonAtStart fields, and survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m17Json)) as SaveFile;
    const m17 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m17).toEqual(raw);
    expect(m17.coop.settings).toEqual({ muted: false, comfort: { big: true, slow: false }, seasons: { south: true, off: false } });
    expect(m17.coop.season).toBe(3);
    const rowan = Object.values(m17.coop.pets).find((e) => e.pet.name === 'Rowan')!;
    expect(rowan.life.diary).toContainEqual({ at: m17.savedAt - 7200000, k: 18, a: 3 });
    expect(m17.coop.inventory).toMatchObject({ 11: 1, 12: 1, 13: 2, 14: 1 });
    expect(m17.coop.trinkets![19]).toBe(1);
    expect(m17.coop.treats![10]).toBe(1);
    expect(m17.coop.hats).toEqual([9, 17, 21]);
    expect(m17.coop.achievements!['24']).toBe(m17.savedAt - 600000);
    const tumble = Object.values(m17.coop.pets).find((e) => e.pet.name === 'Tumble')!;
    expect(tumble.life.away!.seasonAtStart).toBe(3);
    expect(m17.coop.reports!.at(-1)).toMatchObject({ id: 'a17a17a17a17', placeId: 5, seasonAtStart: 3, seen: true });
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m17 });
    expect(await writeSave(m17.coop, m17.revision, m17.savedAt + 1)).toEqual({ ok: true, revision: m17.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m17, revision: m17.revision + 1, savedAt: m17.savedAt + 1 } });
  });

  it('save.m18.json loads, keeps decor, yard, decorUsed, the k 19 entry, title 26 and the report decorId, draws six placements, and survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m18Json)) as SaveFile;
    const m18 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m18).toEqual(raw);
    expect(m18.coop.decor).toEqual({ 4: 1, 6: 1, 7: 2, 8: 1, 12: 1, 13: 1 });
    expect(m18.coop.yard).toEqual({ 0: 6, 2: 1, 3: 12, 6: 7, 7: 7, 9: 13 });
    expect(m18.coop.decorUsed).toEqual([1, 6, 7, 12, 13]);
    const rowan = Object.values(m18.coop.pets).find((e) => e.pet.name === 'Rowan')!;
    expect(rowan.life.diary).toContainEqual({ at: m18.savedAt - 3600000, k: 19, a: 6, n: 2 });
    expect(m18.coop.achievements!['26']).toBe(m18.savedAt - 300000);
    expect(m18.coop.tally!.cook).toBeGreaterThanOrEqual(25);
    expect(m18.coop.reports!.at(-1)).toMatchObject({ id: 'a18a18a18a18', placeId: 5, loot: { decorId: 8 }, seen: true });
    expect(yardPlacements(m18.coop)).toHaveLength(6);
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m18 });
    expect(await writeSave(m18.coop, m18.revision, m18.savedAt + 1)).toEqual({ ok: true, revision: m18.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m18, revision: m18.revision + 1, savedAt: m18.savedAt + 1 } });
  });

  it('save.m19.json loads, keeps keeper and keeperAsked, and survives a save round-trip', async () => {
    const raw = JSON.parse(JSON.stringify(m19Json)) as SaveFile;
    const m19 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m19).toEqual(raw);
    expect(m19.coop.keeper).toEqual({ skin: 2, hair: 2, hairColor: 3, shirt: 4 });
    expect(m19.coop.keeperAsked).toBe(dayIndex(m19.savedAt));
    expect(m19.coop.sitter).toBeDefined();
    const m18 = JSON.parse(JSON.stringify(m18Json)) as SaveFile;
    const { keeper: _k, keeperAsked: _a, ...rest } = m19.coop;
    expect({ ...m19, coop: rest }).toEqual(m18);
    const { set } = await import('idb-keyval');
    await set('save', raw, saveStore());
    expect(await loadSave()).toEqual({ status: 'ok', save: m19 });
    expect(await writeSave(m19.coop, m19.revision, m19.savedAt + 1)).toEqual({ ok: true, revision: m19.revision + 1 });
    expect(await loadSave()).toEqual({ status: 'ok', save: { ...m19, revision: m19.revision + 1, savedAt: m19.savedAt + 1 } });
  });

  it('save.m20.json loads with bed 0 ripe, bed 1 dry and bush 2 bare at savedAt', () => {
    const raw = JSON.parse(JSON.stringify(m20Json)) as SaveFile;
    const m20 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m20).toEqual(raw);
    const t = m20.savedAt;
    expect(m20.coop.garden).toEqual({ 0: { planted: t - 7_200_000, watered: t - 7_000_000 }, 1: { planted: t - 60_000 } });
    expect(m20.coop.forage).toEqual({ 2: t - 600_000 });
    expect(bedState(m20.coop, 0, t).kind).toBe('ripe');
    expect(bedState(m20.coop, 1, t).kind).toBe('dry');
    expect(spotReadyAt(m20.coop, 2)).toBeGreaterThan(t);
    expect(spotReadyAt(m20.coop, 3)).toBe(0);
    const { garden: _g, forage: _f, ...rest } = m20.coop;
    expect({ ...m20, coop: rest }).toEqual(JSON.parse(JSON.stringify(m19Json)));
  });

  it('save.m21.json loads with tree 0 bare, bush 5 bare and Hush resting in the Meadow at savedAt', () => {
    const raw = JSON.parse(JSON.stringify(m21Json)) as SaveFile;
    const m21 = migrate(JSON.parse(JSON.stringify(raw)));
    expect(m21).toEqual(raw);
    const t = m21.savedAt;
    expect(m21.coop.orchard).toEqual({ 0: t - 600_000 });
    expect(m21.coop.forage).toEqual({ 2: t - 600_000, 5: t - 60_000 });
    expect(treeReadyAt(m21.coop, 0)).toBeGreaterThan(t);
    for (const slot of [1, 2, 3, 4]) expect(treeReadyAt(m21.coop, slot)).toBe(0);
    expect(spotReadyAt(m21.coop, 5)).toBeGreaterThan(t);
    expect(spotReadyAt(m21.coop, 6)).toBe(0);
    expect(spotReadyAt(m21.coop, 7)).toBe(0);
    const meadow = Object.values(m21.coop.pets).filter((e) => e.life.place === 'meadow').map((e) => e.pet.name);
    expect(meadow).toEqual(['Hush']);
    // Built from the frozen save.m20.json: the orchard, bush 5 and Hush's place are all that changed.
    const m20 = JSON.parse(JSON.stringify(m20Json)) as SaveFile;
    const { orchard: _o, forage: _f, ...rest } = m21.coop;
    const hush = Object.keys(m20.coop.pets).find((id) => m20.coop.pets[id]!.pet.name === 'Hush')!;
    const pets = { ...rest.pets, [hush]: { ...rest.pets[hush]!, life: { ...rest.pets[hush]!.life, place: 'coop' as const } } };
    expect({ ...m21, coop: { ...rest, pets, forage: m20.coop.forage } }).toEqual(m20);
  });

  it('every earlier save fixture still migrates to itself', () => {
    for (const j of [fixtureJson, m2Json, m3Json, m4Json, m5Json, m7Json, m8Json, m9Json, m11Json, m12Json, m13Json, m14Json, m15Json]) {
      const raw = JSON.parse(JSON.stringify(j));
      const once = migrate(JSON.parse(JSON.stringify(raw)));
      expect(migrate(JSON.parse(JSON.stringify(once)))).toEqual(once);
    }
    for (const j of [m11Json, m12Json, m13Json, m14Json, m15Json, m16Json, m17Json, m18Json, m19Json, m20Json, m21Json]) {
      const raw = JSON.parse(JSON.stringify(j)) as SaveFile;
      expect(migrate(JSON.parse(JSON.stringify(raw)))).toEqual(raw);
    }
  });

  it('takenCodes and giftsMade round-trip; absent stays absent (m13 still migrates to itself)', () => {
    const raw = JSON.parse(JSON.stringify(m13Json)) as SaveFile;
    expect(migrate(JSON.parse(JSON.stringify(raw)))).toEqual(raw);
    expect('takenCodes' in migrate(JSON.parse(JSON.stringify(raw))).coop).toBe(false);
    expect('giftsMade' in migrate(JSON.parse(JSON.stringify(raw))).coop).toBe(false);
    const withBoth = { ...raw, coop: { ...raw.coop, takenCodes: ['g:abcd1234:5', 't:abcd1234:0'], giftsMade: [{ code: 'x', at: 3 }] } };
    expect(migrate(JSON.parse(JSON.stringify(withBoth)))).toEqual(withBoth);
  });

  it('a takenCodes list with junk, 500 keys or a non-array loads, keeping the newest 200 well-formed keys', () => {
    const raw = JSON.parse(JSON.stringify(m13Json)) as SaveFile;
    const keys = Array.from({ length: 500 }, (_, i) => `g:abcd1234:${i}`);
    const mixed = [...keys.slice(0, 250), 'junk', 7, null, ...keys.slice(250)];
    const loaded = migrate({ ...raw, coop: { ...raw.coop, takenCodes: mixed } });
    expect(loaded.coop.takenCodes).toEqual(keys.slice(-200));
    const bad = migrate({ ...raw, coop: { ...raw.coop, takenCodes: 'nope' } });
    expect('takenCodes' in bad.coop).toBe(false);
  });

  it('a giftsMade list with a bad item keeps the good ones; a non-array is dropped', () => {
    const raw = JSON.parse(JSON.stringify(m13Json)) as SaveFile;
    const good = { code: 'a', at: 1 };
    const loaded = migrate({ ...raw, coop: { ...raw.coop, giftsMade: [good, { code: 5, at: 1 }, { code: 'b', at: 'x' }, null, { code: 'c', at: 2 }] } });
    expect(loaded.coop.giftsMade).toEqual([good, { code: 'c', at: 2 }]);
    const many = Array.from({ length: 14 }, (_, i) => ({ code: String(i), at: i }));
    expect(migrate({ ...raw, coop: { ...raw.coop, giftsMade: many } }).coop.giftsMade).toEqual(many.slice(-10));
    expect('giftsMade' in migrate({ ...raw, coop: { ...raw.coop, giftsMade: {} } }).coop).toBe(false);
  });

  it('the M7 trip settled long after it ends gives the same report as settling every window on time', () => {
    const m7 = migrate(JSON.parse(JSON.stringify(m7Json)));
    const env = testEnv(m7.savedAt, 1);
    const petId = Object.keys(m7.coop.pets).find((id) => m7.coop.pets[id]!.life.away?.encounters)!;
    const late = settleReturns(m7.coop, m7.savedAt + 30 * 86_400_000, env).coop;

    let onTime = m7.coop;
    for (;;) {
      const away = onTime.pets[petId]!.life.away;
      if (!away) break;
      const due = away.encounters!.find((e) => e.result === undefined);
      onTime = settleReturns(onTime, due ? away.startedAt + due.closesAt : away.endsAt, env).coop;
    }
    const reportOf = (c: CoopState) => c.reports!.find((r) => r.petId === petId);
    expect(reportOf(late)).toBeDefined();
    expect(reportOf(late)).toEqual(reportOf(onTime));
    expect(reportOf(late)!.encounters!.every((e) => e.result !== undefined)).toBe(true);
  });

  it('migrate keeps M2 data that is already there', () => {
    const m2 = JSON.parse(JSON.stringify(m2Json)) as SaveFile;
    const kept = migrate(JSON.parse(JSON.stringify(m2)));
    expect(kept.coop.runawayArmedAt).toBe(m2.coop.runawayArmedAt);
    expect(kept.coop.trinkets).toEqual(m2.coop.trinkets);
    expect(kept.coop.reports).toEqual(m2.coop.reports);
    expect(Object.values(kept.coop.pets).filter((e) => e.life.away)).toHaveLength(2);
    expect(kept.coop.eggs.some((e) => e.foundIn !== undefined)).toBe(true);
  });

  it('runawayArmedAt, trinkets, reports and away survive writeSave then loadSave', async () => {
    const m2 = JSON.parse(JSON.stringify(m2Json)) as SaveFile;
    expect(m2.coop.runawayArmedAt).toBeDefined();
    expect(await writeSave(m2.coop, 0, 5)).toEqual({ ok: true, revision: 1 });
    const loaded = await loadSave();
    if (loaded.status !== 'ok') throw new Error(loaded.status);
    expect(loaded.save.coop).toEqual(withRecipes(m2).coop);
    expect(loaded.save.coop.runawayArmedAt).toBe(m2.coop.runawayArmedAt);
  });
});

describe('migrate validates every field', () => {
  type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** A deep copy of the v1 fixture (pets, an incubating egg, registry) with `change` applied. */
  const broken = (change: (s: Raw) => void): Raw => {
    const s = JSON.parse(JSON.stringify(fixtureJson)) as Raw;
    change(s);
    return s;
  };
  /** A deep copy of the M3 fixture, whose pets carry (or lack) a train record. */
  const brokenM3 = (change: (train: Raw) => unknown): Raw => {
    const s = JSON.parse(JSON.stringify(m3Json)) as Raw;
    const trained = Object.values(s.coop.pets as Record<string, Raw>).find((e) => e.life.train !== undefined)!;
    trained.life.train = change(trained.life.train);
    return s;
  };
  const firstPet = (s: Raw): Raw => Object.values(s.coop.pets as Record<string, Raw>)[0]!;
  const firstEgg = (s: Raw): Raw => (s.coop.eggs as Raw[])[0]!;

  const m2Pets = (s: Raw): Raw[] => Object.values(s.coop.pets as Record<string, Raw>);
  const awayPet = (s: Raw): Raw => m2Pets(s).find((e) => e.life.away?.kind === 'explore')!;
  const m2cases: [string, (s: Raw) => void][] = [
    ["away kind 'swim'", (s) => { awayPet(s).life.away.kind = 'swim'; }],
    ['away endsAt before startedAt', (s) => { const a = awayPet(s).life.away; a.endsAt = a.startedAt - 1; }],
    ['away step text 5', (s) => { awayPet(s).life.away.steps[0].text = 5; }],
    ['away step at beyond the trip', (s) => { const a = awayPet(s).life.away; a.steps[0].at = a.endsAt - a.startedAt + 1; }],
    ['away step kind unknown', (s) => { awayPet(s).life.away.steps[0].kind = 'dance'; }],
    ['away fearHit missing', (s) => { delete awayPet(s).life.away.fearHit; }],
    ['loot food count -1', (s) => { awayPet(s).life.away.loot.foods[1] = -1; }],
    ["loot food key 'x'", (s) => { awayPet(s).life.away.loot.foods.x = 1; }],
    ['loot eggSpeciesId 300', (s) => { awayPet(s).life.away.loot.eggSpeciesId = 300; }],
    ["trinkets value 'x'", (s) => { s.coop.trinkets[1] = 'x'; }],
    ['reports not an array', (s) => { s.coop.reports = {}; }],
    ['report seen missing', (s) => { delete s.coop.reports[0].seen; }],
    ['report petName empty', (s) => { s.coop.reports[0].petName = ''; }],
    ['egg foundIn 300', (s) => { s.coop.eggs.find((e: Raw) => e.foundIn !== undefined).foundIn = 300; }],
    ["runawayArmedAt 'soon'", (s) => { s.coop.runawayArmedAt = 'soon'; }],
  ];

  const cases: [string, (s: Raw) => void][] = [
    ['pet id not hex12', (s) => { firstPet(s).pet.id = 'xyz'; }],
    ['pet keyed under another id', (s) => { const e = firstPet(s); s.coop.pets['000000000000'] = e; }],
    ['pet name empty', (s) => { firstPet(s).pet.name = ''; }],
    ['pet name outside the charset', (s) => { firstPet(s).pet.name = 'Pip!'; }],
    ['pet name too long', (s) => { firstPet(s).pet.name = 'Abcdefghijklm'; }],
    ['gene id 256', (s) => { firstPet(s).pet.genes.favFood = 256; }],
    ['gene id fractional', (s) => { firstPet(s).pet.genes.speciesId = 1.5; }],
    ['gene id a string', (s) => { firstPet(s).pet.genes.habit = '3'; }],
    ['traits not a pair', (s) => { firstPet(s).pet.genes.traits = [1]; }],
    ['unknown size', (s) => { firstPet(s).pet.genes.size = 'huge'; }],
    ['stat over 100', (s) => { firstPet(s).pet.stats.brawn = 101; }],
    ['stat NaN (null in JSON)', (s) => { firstPet(s).pet.stats.wits = null; }],
    ['unknown stage', (s) => { firstPet(s).pet.stage = 'elder'; }],
    ['bornAt not a number', (s) => { firstPet(s).pet.bornAt = 'yesterday'; }],
    ['origin missing', (s) => { delete firstPet(s).pet.origin; }],
    ['lineage not an array', (s) => { firstPet(s).pet.lineage = {}; }],
    ['lineage entry malformed', (s) => { firstPet(s).pet.lineage = [{ shortId: 5 }]; }],
    ['needs not finite', (s) => { firstPet(s).life.needs.hunger = null; }],
    ['unknown place', (s) => { firstPet(s).life.place = 'moon'; }],
    ['updatedAt missing', (s) => { delete firstPet(s).life.updatedAt; }],
    ['sleeping not boolean', (s) => { firstPet(s).life.sleeping = 'no'; }],
    ['life.spar malformed', (s) => { firstPet(s).life.spar = { w: 1, l: -1, ribbons: 0 }; }],
    ['league tier 0', (s) => { firstPet(s).life.league = { tier: 0, beaten: [] }; }],
    ['league tier 9', (s) => { firstPet(s).life.league = { tier: 9, beaten: [] }; }],
    ['league tier fractional', (s) => { firstPet(s).life.league = { tier: 1.5, beaten: [] }; }],
    ['league beaten out of range', (s) => { firstPet(s).life.league = { tier: 1, beaten: [24] }; }],
    ['league beaten duplicate', (s) => { firstPet(s).life.league = { tier: 1, beaten: [2, 2] }; }],
    ['league beaten not an array', (s) => { firstPet(s).life.league = { tier: 1, beaten: 3 }; }],
    ['league champion false', (s) => { firstPet(s).life.league = { tier: 8, beaten: [], champion: false }; }],
    ['pet entry null', (s) => { s.coop.pets[firstPet(s).pet.id] = null; }],
    ['egg id not hex12', (s) => { firstEgg(s).id = 7; }],
    ['egg hatchAt not finite', (s) => { firstEgg(s).hatchAt = 'soon'; }],
    ['egg parents malformed', (s) => { firstEgg(s).parents = [{ genes: null }]; }],
    ['egg incubating missing', (s) => { delete firstEgg(s).incubating; }],
    ['egg null', (s) => { s.coop.eggs.push(null); }],
    ['settings missing', (s) => { delete s.coop.settings; }],
    ['muted not boolean', (s) => { s.coop.settings.muted = 'yes'; }],
    ['lastBackupAt not finite', (s) => { s.coop.settings.lastBackupAt = 'never'; }],
    ['inventory count negative', (s) => { s.coop.inventory[1] = -1; }],
    ['inventory count fractional', (s) => { s.coop.inventory[1] = 0.5; }],
    ['registry entry malformed', (s) => { s.coop.registry.abcdef12 = { shortId: 'abcdef12', name: 3 }; }],
    ['adoptedEggIds not strings', (s) => { s.coop.adoptedEggIds = [1]; }],
    ['coopName not a string', (s) => { s.coop.coopName = null; }],
    ['savedAt not finite', (s) => { s.savedAt = null; }],
    ['coopId upper-case hex', (s) => { s.coop.coopId = 'ABCDEF12'; }],
    ["coopId 'dev'", (s) => { s.coop.coopId = 'dev'; }],
    ['coopId 9 hex', (s) => { s.coop.coopId = `${s.coop.coopId}0`; }],
  ];

  /** A deep copy of the M4 fixture with `change` applied to the drift record of the pet that drifted. */
  const brokenM4 = (change: (drift: Raw) => unknown): Raw => {
    const s = JSON.parse(JSON.stringify(m4Json)) as Raw;
    const drifted = Object.values(s.coop.pets as Record<string, Raw>).find((e) => e.life.drift?.lastDriftAt !== undefined)!;
    drifted.life.drift = change(drifted.life.drift);
    return s;
  };
  const m4cases: [string, (drift: Raw) => unknown][] = [
    ['drift windowStart -1', (d) => ({ ...d, windowStart: -1 })],
    ['drift neglectMs NaN', (d) => ({ ...d, neglectMs: NaN })],
    ['drift pampers 1.5', (d) => ({ ...d, pampers: 1.5 })],
    ["drift neglectDays 'x'", (d) => ({ ...d, neglectDays: 'x' })],
    ['drift lastDriftAt -5', (d) => ({ ...d, lastDriftAt: -5 })],
    ['drift is an array', () => []],
    ['drift pamperDays missing', ({ pamperDays: _p, ...d }) => d],
    ["drift lastPamperAt 'soon'", (d) => ({ ...d, lastPamperAt: 'soon' })],
    ['drift null', () => null],
  ];

  /** The first M5 fixture pet that has combined. */
  const combinedPet = (s: Raw): Raw => Object.values(s.coop.pets as Record<string, Raw>).find((e) => e.life.combinedAt !== undefined)!;
  const m5cases: [string, (s: Raw) => void][] = [
    ["combinedAt 'x'", (s) => { combinedPet(s).life.combinedAt = 'x'; }],
    ['combinedAt NaN', (s) => { combinedPet(s).life.combinedAt = NaN; }],
    ['recipes is an array', (s) => { s.coop.recipes = [1]; }],
    ["recipes key 'a'", (s) => { s.coop.recipes.a = 5; }],
    ["recipes key '007'", (s) => { s.coop.recipes['007'] = 5; }],
    ['recipes value null', (s) => { s.coop.recipes[2] = null; }],
  ];

  it.each(m5cases)('M5: %s is invalid', (_name, change) => {
    const s = JSON.parse(JSON.stringify(m5Json)) as Raw;
    change(s);
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  const m6cases: [string, (s: Raw) => void][] = [
    ['life treats {day: -1}', (s) => { Object.values(s.coop.pets as Record<string, Raw>)[0]!.life.treats = { day: -1, count: 1 }; }],
    ['life treats without count', (s) => { Object.values(s.coop.pets as Record<string, Raw>)[0]!.life.treats = { day: 3 }; }],
    ['coop treats is an array', (s) => { s.coop.treats = [1]; }],
    ['coop treats count -1', (s) => { s.coop.treats = { 1: -1 }; }],
  ];

  it.each(m6cases)('M6: %s is invalid', (_name, change) => {
    const s = JSON.parse(JSON.stringify(m5Json)) as Raw;
    change(s);
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  const bondCases: [string, unknown][] = [
    ['value 101', { value: 101, day: 1, gained: 0 }], ['value -1', { value: -1, day: 1, gained: 0 }],
    ['value 1.5', { value: 1.5, day: 1, gained: 0 }], ['no day', { value: 1, gained: 0 }],
    ['gained -1', { value: 1, day: 1, gained: -1 }], ['tucked 1', { value: 1, day: 1, gained: 0, tucked: 1 }],
    ['visits -1', { value: 1, day: 1, gained: 0, visits: -1 }],
    ['giftDay string', { value: 1, day: 1, gained: 0, giftDay: '3' }],
  ];
  it.each(bondCases)('Bond: life bond with %s is invalid', (_n, bond) => {
    const s = JSON.parse(JSON.stringify(m5Json)) as Raw;
    Object.values(s.coop.pets as Record<string, Raw>)[0]!.life.bond = bond;
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it('Bond: an absent bond and a full one are valid', () => {
    const s = JSON.parse(JSON.stringify(m5Json)) as Raw;
    expect(Object.values(migrate(JSON.parse(JSON.stringify(s))).coop.pets)[0]!.life.bond).toBeUndefined();
    const bond = { value: 100, day: 3, gained: 4, tucked: true, visits: 2, giftDay: 3 };
    Object.values(s.coop.pets as Record<string, Raw>)[0]!.life.bond = bond;
    expect(Object.values(migrate(s).coop.pets)[0]!.life.bond).toEqual(bond);
  });

  /** The M2 fixture with its away explorer on an interactive (v0.7.0) trip, its first encounter decided by `change`. */
  const interactive = (change: (exp: Raw) => void = () => {}): Raw => {
    const s = JSON.parse(JSON.stringify(m2Json)) as Raw;
    const e = awayPet(s);
    const a = e.life.away;
    const planned = planExpedition({ id: a.id, placeId: a.placeId, pet: e.pet, startedAt: a.startedAt, seed: a.seed, canFindEgg: true, bond: 40 });
    e.life.away = JSON.parse(JSON.stringify(decideEncounter(planned, 0, { kind: 'stat', stat: planned.encounters![0]!.stat })));
    change(e.life.away);
    return s;
  };
  it('Bond: a trip with encounters is valid and kept; one without them (v0.6.0) still is', () => {
    const s = interactive();
    const away = awayPet(s).life.away;
    expect(away.encounters[0].chosen).toBeDefined();
    const kept = Object.values(migrate(s).coop.pets).find((e) => e.life.away?.encounters)!.life.away!;
    expect(kept).toEqual(away);
    expect(() => migrate(JSON.parse(JSON.stringify(m2Json)))).not.toThrow();
  });
  const encounterCases: [string, (exp: Raw) => void][] = [
    ['encounters not an array', (x) => { x.encounters = {}; }],
    ['encounter stat unknown', (x) => { x.encounters[0].stat = 'luck'; }],
    ['encounter roll -1', (x) => { x.encounters[0].roll = -1; }],
    ['encounter options of one', (x) => { x.encounters[0].options = ['brawn']; }],
    ['encounter fear missing', (x) => { delete x.encounters[0].fear; }],
    ['encounter closesAt before at', (x) => { x.encounters[0].closesAt = x.encounters[0].at - 1; }],
    ['encounter encId 5', (x) => { x.encounters[0].encId = 5; }],
    ["encounter result 'maybe'", (x) => { x.encounters[0].result = 'maybe'; }],
    ["encounter chosen kind 'dance'", (x) => { x.encounters[0].chosen = { kind: 'dance' }; }],
    ['encounter treat dishId -1', (x) => { x.encounters[0].chosen = { kind: 'treat', dishId: -1 }; }],
    ['encounter treat dishId 0', (x) => { x.encounters[0].chosen = { kind: 'treat', dishId: 0 }; }],
    ['encounter statScore missing', (x) => { delete x.encounters[0].statScore; }],
    ['petAtStart missing', (x) => { delete x.petAtStart; }],
    ['petAtStart name empty', (x) => { x.petAtStart.name = ''; }],
    ['petAtStart extraFood 1', (x) => { x.petAtStart.extraFood = 1; }],
    ['bondAtStart 101', (x) => { x.bondAtStart = 101; }],
    ['difficultyAtStart -1', (x) => { x.difficultyAtStart = -1; }],
    ["difficultyAtStart 'hard'", (x) => { x.difficultyAtStart = 'hard'; }],
  ];
  it('a friend snapshot on away and on a report survives a round-trip; a friend with a bad coopId fails the save', () => {
    const friend = { petId: '0123456789ab', name: 'Biscuit', speciesId: 2, coopId: 'feedbeef', coopName: 'Far Farm', stats: { brawn: 10, speed: 20, wits: 30, charm: 40 } };
    const s = interactive((x) => { x.friend = friend; });
    s.coop.reports[0].friend = friend;
    const loaded = migrate(JSON.parse(JSON.stringify(s)));
    expect(Object.values(loaded.coop.pets).find((e) => e.life.away?.friend)!.life.away!.friend).toEqual(friend);
    expect(loaded.coop.reports![0]!.friend).toEqual(friend);
    expect(migrate(JSON.parse(JSON.stringify(loaded)))).toEqual(loaded);
    const bad = (change: (fr: Raw) => void, onReport = false): Raw => {
      const b = JSON.parse(JSON.stringify(s)) as Raw;
      change(onReport ? b.coop.reports[0].friend : awayPet(b).life.away.friend);
      return b;
    };
    const invalid = expect.objectContaining({ code: 'invalid' });
    expect(() => migrate(bad((fr) => { fr.coopId = 'xyz'; }))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { fr.coopId = 'xyz'; }, true))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { fr.petId = 'nope'; }))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { fr.name = ''; }))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { fr.speciesId = 300; }))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { fr.coopName = 5; }))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { fr.stats.wits = 101; }))).toThrowError(invalid);
    expect(() => migrate(bad((fr) => { delete fr.stats; }))).toThrowError(invalid);
  });
  it('seasonAtStart on an away trip and a report round-trips; absent stays absent; 1.5 fails the save like a bad difficultyAtStart', () => {
    const plain = migrate(interactive());
    expect('seasonAtStart' in Object.values(plain.coop.pets).find((e) => e.life.away?.encounters)!.life.away!).toBe(false);
    expect('seasonAtStart' in plain.coop.reports![0]!).toBe(false);
    const s = interactive((x) => { x.seasonAtStart = 4; });
    s.coop.reports[0].seasonAtStart = 1;
    const loaded = migrate(JSON.parse(JSON.stringify(s)));
    expect(Object.values(loaded.coop.pets).find((e) => e.life.away?.encounters)!.life.away!.seasonAtStart).toBe(4);
    expect(loaded.coop.reports![0]!.seasonAtStart).toBe(1);
    expect(migrate(JSON.parse(JSON.stringify(loaded)))).toEqual(loaded);
    const invalid = expect.objectContaining({ code: 'invalid' });
    expect(() => migrate(interactive((x) => { x.seasonAtStart = 1.5; }))).toThrowError(invalid);
    expect(() => migrate(interactive((x) => { x.seasonAtStart = 'winter'; }))).toThrowError(invalid);
    expect(() => migrate(interactive((x) => { x.seasonAtStart = 256; }))).toThrowError(invalid);
    const badReport = JSON.parse(JSON.stringify(s)) as Raw;
    badReport.coop.reports[0].seasonAtStart = 1.5;
    expect(() => migrate(badReport)).toThrowError(invalid);
    // Like a bad difficultyAtStart, which fails the same way.
    expect(() => migrate(interactive((x) => { x.difficultyAtStart = 1.5; }))).toThrowError(invalid);
  });
  it.each(encounterCases)('Bond: a trip with %s is invalid', (_n, change) => {
    expect(() => migrate(interactive(change))).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it('M6: a life with treats {day: 3, count: 2} is valid', () => {
    const s = JSON.parse(JSON.stringify(m5Json)) as Raw;
    Object.values(s.coop.pets as Record<string, Raw>)[0]!.life.treats = { day: 3, count: 2 };
    expect(Object.values(migrate(s).coop.pets)[0]!.life.treats).toEqual({ day: 3, count: 2 });
  });

  it('M5: an unknown recipe id from a later version is kept', () => {
    const s = JSON.parse(JSON.stringify(m5Json)) as Raw;
    s.coop.recipes[99] = 5;
    expect(migrate(s)).toEqual({ ...s, coop: { ...s.coop, treats: {} } });
  });

  it.each(m4cases)('M4: %s is invalid', (_name, change) => {
    expect(() => migrate(brokenM4(change))).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it('M4: a minimal drift record, without the optional times, is accepted', () => {
    const ok = brokenM4(() => ({ windowStart: 0, neglectMs: 0.5, pampers: 0, neglectDays: 0, pamperDays: 0 }));
    expect(migrate(ok)).toEqual(withRecipes(ok as SaveFile));
  });

  const m3cases: [string, (train: Raw) => unknown][] = [
    ['train day -1', (t) => ({ ...t, day: -1 })],
    ["train points 'x'", (t) => ({ ...t, points: 'x' })],
    ['train charm 1.5', (t) => ({ ...t, charm: 1.5 })],
    ["train last 'zz'", (t) => ({ ...t, last: 'zz' })],
    ['train is an array', () => []],
  ];

  it.each(m3cases)('M3: %s is invalid', (_name, change) => {
    expect(() => migrate(brokenM3(change))).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it('M3: a well-formed train, with or without last, is accepted', () => {
    expect(() => migrate(brokenM3((t) => ({ day: t.day, points: 0, charm: 0 })))).not.toThrow();
    expect(() => migrate(brokenM3((t) => t))).not.toThrow();
  });

  it.each(m2cases)('M2: %s is invalid', (_name, change) => {
    const s = JSON.parse(JSON.stringify(m2Json)) as Raw;
    change(s);
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it.each(cases)('%s is invalid', (_name, change) => {
    expect(() => migrate(broken(change))).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it('accepts optional fields that are present and well formed', () => {
    const ok = broken((s) => {
      const e = firstPet(s);
      e.life.spar = { w: 2, l: 1, ribbons: 1 };
      e.life.lastPatAt = 5;
      e.life.league = { tier: 8, beaten: [0, 1, 23], champion: true };
      s.coop.settings.lastBackupAt = 9;
    });
    expect(migrate(ok)).toEqual({ ...ok, coop: { ...ok.coop, trinkets: {}, reports: [], recipes: {}, treats: {} } });
  });
});

describe('best scores validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m5Json)) as R;
  const life = (s: R): R => (Object.values(s.coop.pets as R)[0] as R).life as R;

  it('accepts valid best and kitchenBest, keeping unknown game ids', () => {
    const s = fresh();
    life(s).best = { 1: 12, 99: 4 };
    s.coop.kitchenBest = { pond: 7.5, stir: 30 };
    const m = migrate(s);
    expect(Object.values(m.coop.pets)[0]!.life.best).toEqual({ 1: 12, 99: 4 });
    expect(m.coop.kitchenBest).toEqual({ pond: 7.5, stir: 30 });
    expect(petMedal(Object.values(m.coop.pets)[0]!.life, 99)).toBe('none');
  });

  const bad: [string, (s: R) => void][] = [
    ['non-numeric best value', (s) => { life(s).best = { 1: 'x' }; }],
    ['fractional best value', (s) => { life(s).best = { 1: 1.5 }; }],
    ['negative best value', (s) => { life(s).best = { 1: -1 }; }],
    ['non-numeric best key', (s) => { life(s).best = { abc: 1 }; }],
    ['leading-zero best key', (s) => { life(s).best = { '01': 1 }; }],
    ['best is an array', (s) => { life(s).best = [1]; }],
    ['kitchenBest non-numeric', (s) => { s.coop.kitchenBest = { pond: 'x' }; }],
    ['kitchenBest negative', (s) => { s.coop.kitchenBest = { pond: -1 }; }],
    ['kitchenBest infinite', (s) => { s.coop.kitchenBest = { pond: 1e999 }; }],
    ['kitchenBest array', (s) => { s.coop.kitchenBest = [1]; }],
  ];
  it.each(bad)('%s is invalid', (_n, change) => {
    const s = fresh();
    change(s);
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });
});

describe('daily goals validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m5Json)) as R;

  it('accepts no goals, and goals with unknown ids kept as they are', () => {
    expect(migrate(fresh()).coop.goals).toBeUndefined();
    const s = fresh();
    s.coop.goals = { day: 20000, items: [{ id: 1, n: 1 }, { id: 99, n: 0 }, { id: 3, n: 3, done: true }] };
    expect(migrate(s).coop.goals).toEqual(s.coop.goals);
  });

  const items = (n: number): R[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, n: 0 }));
  const bad: [string, unknown][] = [
    ['goals not an object', 5],
    ['no day', { items: [] }],
    ['fractional day', { day: 1.5, items: [] }],
    ['negative day', { day: -1, items: [] }],
    ['items not an array', { day: 1, items: {} }],
    ['too many items', { day: 1, items: items(9) }],
    ['item id fractional', { day: 1, items: [{ id: 1.5, n: 0 }] }],
    ['item n negative', { day: 1, items: [{ id: 1, n: -1 }] }],
    ['item n missing', { day: 1, items: [{ id: 1 }] }],
    ['done false', { day: 1, items: [{ id: 1, n: 0, done: false }] }],
    ['item not an object', { day: 1, items: [3] }],
  ];
  it.each(bad)('%s is invalid', (_n, goals) => {
    const s = fresh();
    s.coop.goals = goals;
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });
});

describe('worn trinket validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m5Json)) as R;
  const life = (s: R): R => (Object.values(s.coop.pets as R)[0] as R).life as R;

  it('accepts no wearing, and an id from 0 to 255', () => {
    expect(Object.values(migrate(fresh()).coop.pets)[0]!.life.wearing).toBeUndefined();
    for (const id of [0, 3, 255]) {
      const s = fresh();
      life(s).wearing = id;
      expect(Object.values(migrate(s).coop.pets)[0]!.life.wearing).toBe(id);
    }
  });
  it.each([['negative', -1], ['too big', 256], ['fractional', 1.5], ['a string', 'x'], ['null', null]])('%s is invalid', (_n, v) => {
    const s = fresh();
    life(s).wearing = v;
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });
});

describe('Game night record validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m5Json)) as R;
  const life = (s: R): R => (Object.values(s.coop.pets as R)[0] as R).life as R;
  const ok = { played: 2, trophies: 1, best: 1, nights: [0, 4294967295] };

  it('accepts no gameNight, and well-formed records', () => {
    expect(Object.values(migrate(fresh()).coop.pets)[0]!.life.gameNight).toBeUndefined();
    const full = { played: 60, trophies: 0, best: 4, nights: Array.from({ length: 50 }, (_, i) => i) };
    for (const gn of [ok, full, { played: 0, trophies: 0, best: 3, nights: [] }]) {
      const s = fresh();
      life(s).gameNight = gn;
      expect(Object.values(migrate(s).coop.pets)[0]!.life.gameNight).toEqual(gn);
    }
  });
  it('a bad gameNight (best 7, nights not numbers) fails validation', () => {
    const bad: [string, unknown][] = [
      ['best 7', { ...ok, best: 7 }],
      ['best 0', { ...ok, best: 0 }],
      ['best fractional', { ...ok, best: 1.5 }],
      ['nights not numbers', { ...ok, nights: ['a', 'b'] }],
      ['nights not an array', { ...ok, nights: 3 }],
      ['a night above u32', { ...ok, nights: [4294967296] }],
      ['a negative night', { ...ok, nights: [-1] }],
      ['more than 50 nights', { ...ok, nights: Array.from({ length: 51 }, (_, i) => i) }],
      ['played negative', { ...ok, played: -1 }],
      ['trophies missing', { played: 2, best: 1, nights: [] }],
      ['not an object', 5],
      ['null', null],
    ];
    for (const [name, gn] of bad) {
      const s = fresh();
      life(s).gameNight = gn;
      expect(() => migrate(s), name).toThrowError(expect.objectContaining({ code: 'invalid' }));
    }
  });
});

describe('pet sitter validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m5Json)) as R;

  it('round-trips a sitter and accepts none', () => {
    expect(migrate(fresh()).coop.sitter).toBeUndefined();
    const s = fresh();
    s.coop.sitter = { since: 1_700_000_000_000 };
    expect(migrate(s).coop.sitter).toEqual({ since: 1_700_000_000_000 });
  });

  const bad: [string, unknown][] = [
    ['not an object', 5], ['null', null], ['an array', [1]], ['no since', {}], ['string since', { since: 'x' }],
    ['negative since', { since: -1 }], ['fractional since', { since: 1.5 }], ['infinite since', { since: 1e999 }],
  ];
  it.each(bad)('a sitter that is %s is invalid', (_n, sitter) => {
    const s = fresh();
    s.coop.sitter = sitter;
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });
});

describe('Diary validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m5Json)) as R;
  const life = (s: R): R => (Object.values(s.coop.pets as R)[0] as R).life as R;

  it('bad diary is dropped, save still loads (other pets and fields intact)', () => {
    const s = fresh();
    life(s).diary = [{ at: 1, k: 0 }];
    life(s).bond = { value: 5, day: 1, gained: 0 };
    const out = migrate(s);
    const l = Object.values(out.coop.pets)[0]!.life;
    expect(l.diary).toBeUndefined();
    expect(l.bond).toEqual({ value: 5, day: 1, gained: 0 });
    expect(out.coop.createdAt).toBe(s.coop.createdAt);
    expect(Object.keys(out.coop.pets)).toEqual(Object.keys(s.coop.pets));
    expect(life(s).diary).toEqual([{ at: 1, k: 0 }]); // input not mutated
  });
  it('a valid diary with an unknown kind survives a save round-trip', async () => {
    const s = fresh();
    const diary = [{ at: 5, k: 40, a: 2, n: 3 }, { at: 6, k: 14 }];
    life(s).diary = diary;
    const migrated = migrate(s);
    expect(await writeSave(migrated.coop, 0, 7)).toEqual({ ok: true, revision: 1 });
    const loaded = await loadSave();
    if (loaded.status !== 'ok') throw new Error('not ok');
    expect(Object.values(loaded.save.coop.pets)[0]!.life.diary).toEqual(diary);
  });
});

describe('hats validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m14Json)) as R;
  const lives = (s: R): R[] => Object.values(s.coop.pets as R).map((e) => (e as R).life as R);

  it('hat, hatsTried and hats round-trip; absent stays absent (m14 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    const m = migrate(fresh());
    expect(m.coop.hats).toBeUndefined();
    expect(Object.values(m.coop.pets).every((e) => e.life.hat === undefined && e.life.hatsTried === undefined)).toBe(true);
    const s = fresh();
    lives(s)[0]!.hat = 4;
    lives(s)[0]!.hatsTried = [1, 4];
    s.coop.hats = [4, 6];
    const out = migrate(s);
    expect(Object.values(out.coop.pets)[0]!.life).toMatchObject({ hat: 4, hatsTried: [1, 4] });
    expect(out.coop.hats).toEqual([4, 6]);
  });

  it.each([['negative', -1], ['too big', 256], ['a string', 'x'], ['fractional', 1.5]])('a hat that is %s fails the save', (_n, v) => {
    const s = fresh();
    lives(s)[0]!.hat = v;
    expect(() => migrate(s)).toThrowError(expect.objectContaining({ code: 'invalid' }));
  });

  it.each([['not an array', 'x'], ['duplicates', [1, 1]], ['out of range', [1, 256]], ['junk', [1, 'a']], ['too long', Array.from({ length: 257 }, (_, i) => i % 256)]])(
    'a bad hatsTried (%s) is dropped from that pet only; the rest loads', (_n, v) => {
      const s = fresh();
      lives(s)[0]!.hatsTried = v;
      lives(s)[0]!.hat = 4;
      const first = Object.values(migrate(s).coop.pets)[0]!;
      expect(first.life).not.toHaveProperty('hatsTried');
      expect(first.life.hat).toBe(4);
    });

  it('a good hatsTried on another pet is kept when this pet loses its own', () => {
    const s = fresh();
    expect(lives(s).length).toBeGreaterThan(1);
    lives(s)[0]!.hatsTried = [1, 1];
    lives(s)[1]!.hatsTried = [2];
    const out = Object.values(migrate(s).coop.pets);
    expect(out[0]!.life.hatsTried).toBeUndefined();
    expect(out[1]!.life.hatsTried).toEqual([2]);
  });

  it('hats with junk, duplicates or out-of-range ids keeps the good ids sorted; a non-array is dropped', () => {
    const s = fresh();
    s.coop.hats = [12, 4, 'x', 4, -1, 256, 1.5, null, 6];
    expect(migrate(s).coop.hats).toEqual([4, 6, 12]);
    s.coop.hats = 'nope';
    expect(migrate(s).coop).not.toHaveProperty('hats');
    s.coop.hats = {};
    expect(migrate(s).coop).not.toHaveProperty('hats');
  });
});

describe('titles validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m14Json)) as R;

  it('achievements, title and tally round-trip; absent stays absent (m14 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    const m = migrate(fresh());
    expect(m.coop).not.toHaveProperty('achievements');
    expect(m.coop).not.toHaveProperty('title');
    expect(m.coop).not.toHaveProperty('tally');
    const s = fresh();
    s.coop.achievements = { 1: 1000, 8: 0, 99: 5 };
    s.coop.title = 8;
    s.coop.tally = { pat: 50, 'spar-win': 0, later: 3 };
    const out = migrate(s);
    expect(out.coop.achievements).toEqual({ 1: 1000, 8: 0, 99: 5 });
    expect(out.coop.title).toBe(8);
    expect(out.coop.tally).toEqual({ pat: 50, 'spar-win': 0, later: 3 });
    expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
    const empty = fresh();
    empty.coop.achievements = {};
    empty.coop.tally = {};
    expect(migrate(empty).coop).toMatchObject({ achievements: {}, tally: {} });
  });

  it('achievements, title and tally with junk keep the good entries; a wrong type is dropped; never fatal', () => {
    const s = fresh();
    s.coop.achievements = { 1: 1000, '01': 5, '-1': 5, x: 5, 2: -1, 3: 'x', 4: Infinity, 5: null, 6: 1.5 };
    s.coop.title = 256;
    s.coop.tally = { pat: 3, Pat: 1, '1x': 1, 'a-very-long-event-name-xyz': 1, 'spar-win': -1, cook: 1.5, treat: '2', tuck: 2 };
    const out = migrate(s);
    expect(out.coop.achievements).toEqual({ 1: 1000, 6: 1.5 });
    expect(out.coop).not.toHaveProperty('title');
    expect(out.coop.tally).toEqual({ pat: 3, tuck: 2 });
    for (const bad of ['x', 1, null, [1, 2], true]) {
      const t = fresh();
      t.coop.achievements = bad;
      t.coop.tally = bad;
      const o = migrate(t);
      expect(o.coop).not.toHaveProperty('achievements');
      expect(o.coop).not.toHaveProperty('tally');
    }
    for (const bad of [-1, 1.5, '8', null, {}, [8]]) {
      const t = fresh();
      t.coop.title = bad;
      expect(migrate(t).coop).not.toHaveProperty('title');
    }
  });
});

describe('tally keys', () => {
  it('every goal event and every tally metric an achievement reads is a valid tally key', async () => {
    const { GOALS, ACHIEVEMENTS } = await import('../data');
    const { TALLY_KEY } = await import('./save');
    for (const g of GOALS) expect(g.event, g.key).toMatch(TALLY_KEY);
    for (const a of ACHIEVEMENTS) if (a.metric.startsWith('tally.')) expect(a.metric.slice(6), a.key).toMatch(TALLY_KEY);
  });
});

describe('festival validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m15Json)) as R;

  it('festival round-trips; absent stays absent (m15 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    expect(migrate(fresh()).coop).not.toHaveProperty('festival');
    for (const festival of [{ week: 2973, steps: [3, 0, 1] }, { week: 2973, steps: [8, 10, 2], done: true }, { week: 0, steps: [0, 0, 0] }]) {
      const s = fresh();
      s.coop.festival = festival;
      const out = migrate(s);
      expect(out.coop.festival).toEqual(festival);
      expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
    }
  });

  it('festival with a bad week, two steps, a negative step or done: false is dropped, never fatal', () => {
    const bad: unknown[] = [
      { week: -1, steps: [0, 0, 0] }, { week: 1.5, steps: [0, 0, 0] }, { week: '2973', steps: [0, 0, 0] }, { steps: [0, 0, 0] },
      { week: 2973, steps: [1, 2] }, { week: 2973, steps: [1, 2, 3, 4] }, { week: 2973, steps: [1, -1, 0] }, { week: 2973, steps: [1, 0.5, 0] },
      { week: 2973, steps: 'x' }, { week: 2973 }, { week: 2973, steps: [0, 0, 0], done: false }, { week: 2973, steps: [0, 0, 0], done: 1 },
      'x', 7, null, [2973, [0, 0, 0]], true,
    ];
    for (const festival of bad) {
      const s = fresh();
      s.coop.festival = festival;
      const out = migrate(s);
      expect(out.coop, JSON.stringify(festival)).not.toHaveProperty('festival');
      expect(out).toEqual(fresh());
    }
  });
});

describe('comfort validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m15Json)) as R;

  it('settings.comfort round-trips; absent stays absent (m15 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    expect(migrate(fresh()).coop.settings).not.toHaveProperty('comfort');
    const s = fresh();
    s.coop.settings.comfort = { big: true, contrast: false, slow: true };
    expect(migrate(s).coop.settings.comfort).toEqual({ big: true, contrast: false, slow: true });
  });

  it('settings.comfort with junk keeps boolean entries with good keys, keeps an unknown boolean key, drops a non-object; never fatal', () => {
    const s = fresh();
    s.coop.settings.comfort = { big: true, slow: 'yes', Contrast: true, 'a-b': true, toolongkeyname12345: true, later: false, n: 1 };
    expect(migrate(s).coop.settings.comfort).toEqual({ big: true, later: false });
    for (const junk of [5, 'x', null, true, [true]]) {
      const t = fresh();
      t.coop.settings.comfort = junk;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t).coop.settings).not.toHaveProperty('comfort');
    }
  });
});

describe('seasons validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m16Json)) as R;

  it('settings.seasons and season round-trip; absent stays absent (m16 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    expect(migrate(fresh()).coop.settings).not.toHaveProperty('seasons');
    expect(migrate(fresh()).coop).not.toHaveProperty('season');
    for (const [seasons, season] of [[{ south: true, off: false }, 2], [{ off: true }, 4], [{}, 1], [{ south: false, off: false }, 255]] as const) {
      const s = fresh();
      s.coop.settings.seasons = seasons;
      s.coop.season = season;
      const out = migrate(s);
      expect(out.coop.settings.seasons).toEqual(seasons);
      expect(out.coop.season).toBe(season);
      expect(out.coop.settings.comfort).toEqual(fresh().coop.settings.comfort);
      expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
    }
  });

  it('settings.seasons junk keeps good boolean entries and drops a non-object; season 0, -1, 1.5 or "x" is dropped; never fatal', () => {
    const s = fresh();
    s.coop.settings.seasons = { south: true, off: 'yes', North: true, 'a-b': true, toolongkeyname12345: true, later: false, n: 1 };
    expect(migrate(s).coop.settings.seasons).toEqual({ south: true, later: false });
    for (const junk of [5, 'x', null, true, [true]]) {
      const t = fresh();
      t.coop.settings.seasons = junk;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t).coop.settings).not.toHaveProperty('seasons');
      expect(migrate(t)).toEqual(fresh());
    }
    for (const season of [0, -1, 1.5, 'x', 256, null, '1', [1]]) {
      const t = fresh();
      t.coop.season = season;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t).coop, JSON.stringify(season)).not.toHaveProperty('season');
      expect(migrate(t)).toEqual(fresh());
    }
  });
});

describe('decor validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m17Json)) as R;

  it('decor, yard and decorUsed round-trip; absent stays absent (m17 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    for (const k of ['decor', 'yard', 'decorUsed']) expect(migrate(fresh()).coop).not.toHaveProperty(k);
    const s = fresh();
    s.coop.decor = { 4: 2, 6: 1, 16: 1, 200: 3 };
    s.coop.yard = { 0: 6, 1: 16, 2: 1, 9: 4 };
    s.coop.decorUsed = [1, 4, 6, 16];
    const out = migrate(s);
    expect(out.coop.decor).toEqual({ 4: 2, 6: 1, 16: 1, 200: 3 });
    expect(out.coop.yard).toEqual({ 0: 6, 1: 16, 2: 1, 9: 4 });
    expect(out.coop.decorUsed).toEqual([1, 4, 6, 16]);
    expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
    const e = fresh();
    e.coop.decor = {};
    e.coop.yard = {};
    e.coop.decorUsed = [];
    expect(migrate(e).coop).toMatchObject({ decor: {}, yard: {}, decorUsed: [] });
  });

  it('decor keeps unknown ids and drops bad counts; yard drops slot 10, unknown ids and wrong-spot pieces; decorUsed is cut to id8s; a non-object or non-array drops the field; never fatal', () => {
    const s = fresh();
    s.coop.decor = { 1: 2, 99: 4, 0: 1, 255: 1, 256: 1, 1000: 1, '01': 1, '-1': 1, x: 1, 5: -1, 6: 1.5, 7: '2', 8: null, 9: 0 };
    s.coop.yard = { 0: 6, 1: 1, 2: 4, 3: 99, 4: 6, 5: '4', 10: 1, '-1': 1, '01': 1, x: 1, 9: 20, 8: 1.5 };
    s.coop.decorUsed = [6, 1, 6, 300, -1, 1.5, 'x', null, 0, 255];
    const out = migrate(s);
    expect(out.coop.decor).toEqual({ 0: 1, 1: 2, 9: 0, 99: 4, 255: 1 });
    expect(out.coop.yard).toEqual({ 0: 6, 2: 4, 9: 20 });
    expect(out.coop.decorUsed).toEqual([0, 1, 6, 255]);
    for (const junk of [5, 'x', null, true, [1, 2]]) {
      const t = fresh();
      t.coop.decor = junk;
      t.coop.yard = junk;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t)).toEqual(fresh());
    }
    for (const junk of [5, 'x', null, true, { 0: 1 }]) {
      const t = fresh();
      t.coop.decorUsed = junk;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t)).toEqual(fresh());
    }
  });

  it('Loot.decorId round-trips on a report; 1.5 or 300 fails the save like a bad trinketId', () => {
    expect('decorId' in migrate(fresh()).coop.reports![0]!.loot).toBe(false);
    const s = fresh();
    s.coop.reports[0].loot.decorId = 6;
    s.coop.reports[1].loot.decorId = 200;
    const out = migrate(JSON.parse(JSON.stringify(s)));
    expect(out.coop.reports![0]!.loot.decorId).toBe(6);
    expect(out.coop.reports![1]!.loot.decorId).toBe(200);
    expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
    const invalid = expect.objectContaining({ code: 'invalid' });
    for (const bad of [1.5, 300, -1, '6', null]) {
      const t = fresh();
      t.coop.reports[0].loot.decorId = bad;
      expect(() => migrate(t)).toThrowError(invalid);
      // Like a bad trinketId, which fails the same way.
      const u = fresh();
      u.coop.reports[0].loot.trinketId = bad;
      expect(() => migrate(u)).toThrowError(invalid);
    }
  });
});

describe('keeper validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m18Json)) as R;

  it('keeper and keeperAsked round-trip; absent stays absent (m18 still migrates to itself)', () => {
    expect(migrate(fresh())).toEqual(fresh());
    for (const k of ['keeper', 'keeperAsked']) expect(migrate(fresh()).coop).not.toHaveProperty(k);
    const s = fresh();
    s.coop.keeper = { skin: 3, hair: 2, hairColor: 5, shirt: 5 };
    s.coop.keeperAsked = 20811;
    const out = migrate(s);
    expect(out.coop.keeper).toEqual({ skin: 3, hair: 2, hairColor: 5, shirt: 5 });
    expect(out.coop.keeperAsked).toBe(20811);
    expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
  });

  it('a bad keeper (out of range, missing key, wrong type) drops the field; extra keys are cut; a bad keeperAsked drops; never fatal', () => {
    const good = { skin: 0, hair: 0, hairColor: 0, shirt: 0 };
    for (const k of [{ ...good, skin: 4 }, { ...good, hair: 4 }, { ...good, hairColor: 6 }, { ...good, shirt: -1 }, { skin: 0, hair: 0, hairColor: 0 },
      { ...good, shirt: 1.5 }, { ...good, hair: '1' }, 'x', 5, null, [], [0, 0, 0, 0]]) {
      const t = fresh();
      t.coop.keeper = k;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t).coop, JSON.stringify(k)).not.toHaveProperty('keeper');
      expect(migrate(t)).toEqual(fresh());
    }
    const x = fresh();
    x.coop.keeper = { ...good, shirt: 3, extra: 1 };
    expect(migrate(x).coop.keeper).toEqual({ ...good, shirt: 3 });
    for (const a of [-1, 1.5, '5', null, {}, true]) {
      const t = fresh();
      t.coop.keeperAsked = a;
      expect(() => migrate(t)).not.toThrow();
      expect(migrate(t).coop, JSON.stringify(a)).not.toHaveProperty('keeperAsked');
    }
  });
});

describe('garden and forage validation', () => {
  type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fresh = (): R => JSON.parse(JSON.stringify(m19Json)) as R;

  it('garden and forage survive a round-trip; absent stays absent', () => {
    expect(migrate(fresh())).toEqual(fresh());
    for (const k of ['garden', 'forage']) expect(migrate(fresh()).coop).not.toHaveProperty(k);
    const s = fresh();
    s.coop.garden = { 0: { planted: 5 }, 2: { planted: 9, watered: 12 } };
    s.coop.forage = { 0: 100, 4: 7 };
    const out = migrate(s);
    expect(out.coop.garden).toEqual({ 0: { planted: 5 }, 2: { planted: 9, watered: 12 } });
    expect(out.coop.forage).toEqual({ 0: 100, 4: 7 });
    expect(migrate(JSON.parse(JSON.stringify(out)))).toEqual(out);
  });

  it('a bad garden or forage entry drops only that entry', () => {
    const s = fresh();
    s.coop.garden = { 0: { planted: 5 }, 1: { planted: -1 }, 7: { planted: 5 }, 2: { planted: 9, watered: 3 } };
    s.coop.forage = { 0: 100, 8: 1, 2: 'x' };
    const out = migrate(s);
    expect(out.coop.garden).toEqual({ 0: { planted: 5 } });
    expect(out.coop.forage).toEqual({ 0: 100 });
  });

  it('an empty or non-object garden or forage is dropped', () => {
    for (const v of [{}, [], 'x', 5, null, true, { 9: { planted: 1 } }]) {
      const s = fresh();
      s.coop.garden = v;
      s.coop.forage = v === null || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length === 0 ? v : { 9: 1 };
      const out = migrate(s);
      expect(out.coop, JSON.stringify(v)).not.toHaveProperty('garden');
      expect(out.coop, JSON.stringify(v)).not.toHaveProperty('forage');
    }
  });
});

describe('orchard and forage validation (v0.21.0)', () => {
  const base = (): SaveFile => JSON.parse(JSON.stringify(m20Json)) as SaveFile;
  it('orchard validation keeps 0–4 finite ≥ 0 entries only; forage keeps 0–7', () => {
    const raw = base();
    const withBad = { ...raw, coop: { ...raw.coop,
      orchard: { 0: 5, 4: 0, 5: 9, 2: -1, 1: 'x', 3: null, abc: 1, 10: 2 },
      forage: { 0: 1, 7: 2, 8: 3, 12: 4, 3: -5 } } };
    const m = migrate(JSON.parse(JSON.stringify(withBad)));
    expect(m.coop.orchard).toEqual({ 0: 5, 4: 0 });
    expect(m.coop.forage).toEqual({ 0: 1, 7: 2 });
    for (const bad of [{}, { 9: 1 }, [], 'x', 5]) {
      expect('orchard' in migrate(JSON.parse(JSON.stringify({ ...raw, coop: { ...raw.coop, orchard: bad } }))).coop).toBe(false);
    }
    const good = { ...raw, coop: { ...raw.coop, orchard: { 1: 12345 } } };
    expect(migrate(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });
});
