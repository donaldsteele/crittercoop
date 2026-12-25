import { describe, expect, it } from 'vitest';
import { newCoop } from '../core/coop';
import { testEnv } from '../core/env';
import { FEARS, FOODS, GAMES, HABITS, QUIRKS, SPECIES, SPEECH_STYLES, TRAITS, getSpecies } from '../data';
import type { CoopState, Egg, Genes } from '../core/types';
import { BACKUP_SCHEMA_MAX, backupFileName, backupSchema, exportBackup, parseBackup, rawBackupText, readableByV010 } from './backup';
import v010 from './v010-content.json';
import backupsM6 from '../../tests/fixtures/backups.m6.json';
import backupsMoreM6 from '../../tests/fixtures/backups-more.m6.json';
import shareM5 from '../../tests/fixtures/sharecodes.m5.json';
import v1Json from '../../tests/fixtures/save.v1.json';
import m2Json from '../../tests/fixtures/save.m2.json';
import m3Json from '../../tests/fixtures/save.m3.json';
import m4Json from '../../tests/fixtures/save.m4.json';
import m5Json from '../../tests/fixtures/save.m5.json';
import m7Json from '../../tests/fixtures/save.m7.json';
import m8Json from '../../tests/fixtures/save.m8.json';
import m9Json from '../../tests/fixtures/save.m9.json';
import m11Json from '../../tests/fixtures/save.m11.json';
import m12Json from '../../tests/fixtures/save.m12.json';
import m14Json from '../../tests/fixtures/save.m14.json';
import m15Json from '../../tests/fixtures/save.m15.json';
import backupM15 from '../../tests/fixtures/backup.m15.json';
import m16Json from '../../tests/fixtures/save.m16.json';
import backupM16 from '../../tests/fixtures/backup.m16.json';
import m17Json from '../../tests/fixtures/save.m17.json';
import backupM17 from '../../tests/fixtures/backup.m17.json';
import m18Json from '../../tests/fixtures/save.m18.json';
import backupM18 from '../../tests/fixtures/backup.m18.json';
import backupM19 from '../../tests/fixtures/backup.m19.json';
import backupM20 from '../../tests/fixtures/backup.m20.json';
import backupM21 from '../../tests/fixtures/backup.m21.json';
import type { SaveFile } from './save';

const r = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
if (!r.ok) throw new Error(r.error);
const save: SaveFile = { schema: 1, revision: 3, savedAt: 99, coop: r.coop };
/** A pre-M5 save as a restore returns it: with the M5 default `recipes: {}` filled in. */
const withRecipes = (s: SaveFile): SaveFile => ({ ...s, coop: { ...s.coop, recipes: {}, treats: {} } });

describe('backup', () => {
  it('treats make a backup schema 2', () => {
    const withTreats = (treats: Record<number, number>): CoopState => ({ ...save.coop, treats });
    expect(backupSchema(withTreats({ 1: 1 }))).toBe(2);
    expect(backupSchema(withTreats({ 1: 0 }))).toBe(1);
    expect(backupSchema(withTreats({}))).toBe(1);
    const m5 = JSON.parse(JSON.stringify(m5Json)) as SaveFile;
    const [id, entry] = Object.entries(m5.coop.pets)[0]!;
    const ate: CoopState = { ...m5.coop, pets: { ...m5.coop.pets, [id]: { ...entry, life: { ...entry.life, treats: { day: 3, count: 1 } } } } };
    expect(backupSchema(ate)).toBe(2);
  });

  it('takenCodes and giftsMade alone keep a v0.1.0-readable backup at schema 1', () => {
    const c: CoopState = { ...save.coop, takenCodes: ['g:abcd1234:5'], giftsMade: [{ code: 'x', at: 1 }] };
    expect(backupSchema(c)).toBe(1);
    expect(readableByV010(c)).toBe(true);
  });

  it('a bond above 0 makes a backup schema 2', () => {
    const m4 = JSON.parse(JSON.stringify(m4Json)) as SaveFile;
    const [id, entry] = Object.entries(m4.coop.pets)[0]!;
    const withBond = (value: number): CoopState => ({ ...m4.coop, pets: { ...m4.coop.pets, [id]: { ...entry, life: { ...entry.life, bond: { value, day: 3, gained: 0 } } } } });
    expect(backupSchema(withBond(1))).toBe(2);
    expect(backupSchema(withBond(0))).toBe(1);
  });

  it('parseBackup rejects bad input', () => {
    expect(parseBackup('not json')).toEqual({ ok: false, error: 'invalid' });
    expect(parseBackup('{}')).toEqual({ ok: false, error: 'invalid' });
    expect(parseBackup(JSON.stringify({ app: 'crittercoop', schema: 99 }))).toEqual({ ok: false, error: 'newer' });
    expect(parseBackup(JSON.stringify({ ...save, schema: 1 }))).toEqual({ ok: false, error: 'invalid' });
  });

  it('an exported backup parses back deep-equal', () => {
    const text = exportBackup(save);
    expect(JSON.parse(text).app).toBe('crittercoop');
    expect(parseBackup(text)).toEqual({ ok: true, save: withRecipes(save) });
  });

  it('an M5 backup round-trips', () => {
    const m5 = JSON.parse(JSON.stringify(m5Json)) as SaveFile;
    expect(Object.keys(m5.coop.recipes ?? {})).not.toHaveLength(0);
    expect(Object.values(m5.coop.pets).some((e) => e.life.combinedAt !== undefined)).toBe(true);
    expect(parseBackup(exportBackup(m5))).toEqual({ ok: true, save: { ...m5, coop: { ...m5.coop, treats: {} } } });
  });

  it('an M4 backup round-trips', () => {
    const m4 = JSON.parse(JSON.stringify(m4Json)) as SaveFile;
    expect(Object.values(m4.coop.pets).some((e) => e.pet.stage === 'adult' && e.life.drift !== undefined)).toBe(true);
    expect(parseBackup(exportBackup(m4))).toEqual({ ok: true, save: withRecipes(m4) });
  });

  it('an M3 backup round-trips', () => {
    const m3 = JSON.parse(JSON.stringify(m3Json)) as SaveFile;
    expect(Object.values(m3.coop.pets).some((e) => e.life.train !== undefined)).toBe(true);
    expect(parseBackup(exportBackup(m3))).toEqual({ ok: true, save: withRecipes(m3) });
  });

  it('an M2 backup round-trips', () => {
    const m2 = JSON.parse(JSON.stringify(m2Json)) as SaveFile;
    expect(m2.coop.runawayArmedAt).toBeDefined();
    expect(parseBackup(exportBackup(m2))).toEqual({ ok: true, save: withRecipes(m2) });
  });

  it('backupFileName uses the UTC date', () => {
    expect(backupFileName(Date.UTC(2026, 11, 2))).toBe('crittercoop-backup-2026-12-02.json');
  });
});

const load = (json: unknown): SaveFile => JSON.parse(JSON.stringify(json)) as SaveFile;
const m4Coop = (): CoopState => load(m4Json).coop;
const firstEntry = (c: CoopState) => Object.values(c.pets)[0]!;
/** save.m4 with the first pet's genes changed. */
const withGenes = (change: Partial<Genes>): CoopState => {
  const c = m4Coop();
  const e = firstEntry(c);
  e.pet.genes = { ...e.pet.genes, ...change };
  return c;
};
const m4Genes = (): Genes => firstEntry(m4Coop()).pet.genes;
const egg = (over: Partial<Egg>): Egg => ({
  id: '0000000000e6', speciesId: 1, parents: [], hatchSeed: 7, origin: { coopId: 'c0ffee01', coopName: 'Moon barn', how: 'egg' },
  incubating: false, arrivedAt: 0, ...over,
});
const withEgg = (e: Egg): CoopState => ({ ...m4Coop(), eggs: [e] });
const rival = (speciesId: number, code: string) => ({
  code, petId: '0000000000a1', name: 'Rook', speciesId, coopName: 'Far barn', lastAt: 0, w: 1, l: 0,
});
type ShareFixture = { code: string; payload: { pet: { genes: Genes; lineage: { speciesId: number }[] } }; newSpecies: boolean };
const shares = shareM5 as unknown as ShareFixture[];
const readableCode = shares.find((f) => !f.newSpecies)!.code;
// A fox (species 1) whose lineage holds an Emberfox (13): only the snapshot is new (ruling PF3).
const hybridChildCode = shares.find((f) => f.payload.pet.genes.speciesId === 1 && f.payload.pet.lineage.some((p) => p.speciesId === 13))!.code;

describe('backup schema 2', () => {
  it('readableByV010 is true for the v1, M2, M3 and M4 saves, and false for M5', () => {
    // M2 holds species 1-3 only (ruling PF2); M5 holds a Wyrmlotl (14) and a phoenix (10).
    expect(readableByV010(load(v1Json).coop)).toBe(true);
    expect(readableByV010(load(m2Json).coop)).toBe(true);
    expect(readableByV010(load(m3Json).coop)).toBe(true);
    expect(readableByV010(load(m4Json).coop)).toBe(true);
    expect(readableByV010(load(m5Json).coop)).toBe(false);
  });

  it('a pet away on a team trip, or a team report, makes a backup schema 2', () => {
    const friend = { petId: '0123456789ab', name: 'Biscuit', speciesId: 1, coopId: 'feedbeef', coopName: 'Far Farm', stats: { brawn: 10, speed: 20, wits: 30, charm: 40 } };
    expect(backupSchema(load(m2Json).coop)).toBe(1);
    const away = load(m2Json).coop;
    Object.values(away.pets).find((e) => e.life.away?.kind === 'explore')!.life.away!.friend = friend;
    expect(backupSchema(away)).toBe(2);
    const report = load(m2Json).coop;
    report.reports![0]!.friend = friend;
    expect(backupSchema(report)).toBe(2);
  });

  it('a pet wearing a trinket makes the coop unreadable by v0.1.0', () => {
    const c = m4Coop();
    expect(readableByV010(c)).toBe(true);
    firstEntry(c).life.wearing = 1;
    expect(readableByV010(c)).toBe(false);
  });

  it('a pet with a Game night record makes the coop unreadable by v0.1.0', () => {
    const c = m4Coop();
    expect(readableByV010(c)).toBe(true);
    firstEntry(c).life.gameNight = { played: 1, trophies: 0, best: 2, nights: [7] };
    expect(readableByV010(c)).toBe(false);
  });

  it('a backup with any diary says schema 2; without one it keeps its current rule', () => {
    const c = m4Coop();
    expect(backupSchema(c)).toBe(1);
    firstEntry(c).life.diary = [];
    expect(backupSchema(c)).toBe(2);
  });

  it('a malformed coop counts as unreadable instead of throwing', () => {
    expect(readableByV010({ ...m4Coop(), eggs: [null as unknown as Egg] })).toBe(false);
  });

  it('a rival whose code holds content v0.1.0 knows keeps the coop readable', () => {
    expect(readableByV010({ ...m4Coop(), rivals: [rival(1, readableCode)] })).toBe(true);
  });

  const lineageRef = (): CoopState => {
    const c = m4Coop();
    firstEntry(c).pet.lineage = [{ shortId: 'feedf00d', speciesId: 13, name: 'Cinder' }];
    return c;
  };
  const eggParent = (genes: Genes, refSpecies: number): CoopState =>
    withEgg(egg({ parents: [{ genes, ref: { shortId: 'feedf00d', speciesId: refSpecies, name: 'Cinder' } }] }));
  const withRegistry = (speciesId: number): CoopState => {
    const c = m4Coop();
    c.registry = { ...c.registry, feedf00d: { shortId: 'feedf00d', name: 'Umber', speciesId, parents: [] } };
    return c;
  };
  const rows: [string, () => CoopState][] = [
    ['a pet with species 7', () => withGenes({ speciesId: 7 })],
    ['a pet with trait 23', () => withGenes({ traits: [1, 23] })],
    ['a pet with fox form 5', () => withGenes({ speciesId: 1, formId: 5, patternId: 0 })],
    ['a pet with fox pattern 4', () => withGenes({ speciesId: 1, formId: 1, patternId: 4 })],
    ['a pet with favFood 11', () => withGenes({ favFood: 11 })],
    ['a pet with a lineage ref of species 13', lineageRef],
    ['an egg with species 8', () => withEgg(egg({ speciesId: 8 }))],
    ['an egg parent with genes of species 9', () => eggParent({ ...m4Genes(), speciesId: 9, formId: 1, patternId: 0 }, 1)],
    ['an egg parent with a ref of species 13', () => eggParent(m4Genes(), 13)],
    // v0.1.0 hatches an egg from parents[0] only, so a combine egg would lose a parent for good (ruling T6).
    ['an egg with two parents of species 1-6', () => {
      const [a, b] = Object.values(m4Coop().pets).map((e) => e.pet);
      const parent = (p: typeof a) => ({ genes: p!.genes, ref: { shortId: p!.id.slice(0, 8), speciesId: p!.genes.speciesId, name: p!.name } });
      return withEgg(egg({ speciesId: a!.genes.speciesId, parents: [parent(a), parent(b)] }));
    }],
    ['a registry entry with species 14', () => withRegistry(14)],
    ['a rival with species 9', () => ({ ...m4Coop(), rivals: [rival(9, readableCode)] })],
    ['a rival whose code snapshot has a hybrid parent', () => ({ ...m4Coop(), rivals: [rival(1, hybridChildCode)] })],
    ['an inventory key of 11', () => ({ ...m4Coop(), inventory: { ...m4Coop().inventory, 11: 1 } })],
  ];
  it.each(rows)('one new ID makes a coop unreadable to v0.1.0: %s', (_name, build) => {
    expect(readableByV010(m4Coop())).toBe(true); // the control: save.m4 as it is stays readable
    const c = build();
    expect(readableByV010(c)).toBe(false);
    expect(backupSchema(c)).toBe(2);
  });

  it('exportBackup writes schema 2 only when needed', () => {
    expect(BACKUP_SCHEMA_MAX).toBe(2);
    expect(JSON.parse(exportBackup(load(m4Json))).schema).toBe(1);
    expect(JSON.parse(exportBackup(load(m5Json))).schema).toBe(2);
  });

  it('the M7 save (v0.7.0) backs up as schema 2 and restores unchanged', () => {
    const m7 = load(m7Json);
    expect(readableByV010(m7.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m7)).schema).toBe(2);
    expect(parseBackup(exportBackup(m7))).toEqual({ ok: true, save: { ...m7, coop: { ...m7.coop, recipes: {} } } });
  });

  it('the M8 save (v0.8.0) is not readable by v0.1.0, backs up as schema 2 and restores unchanged', () => {
    const m8 = load(m8Json);
    expect(readableByV010(m8.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m8)).schema).toBe(2);
    expect(parseBackup(exportBackup(m8))).toEqual({ ok: true, save: m8 });
  });

  it('the M9 save (v0.9.0) is not readable by v0.1.0, backs up as schema 2 and restores unchanged', () => {
    const m9 = load(m9Json);
    expect(readableByV010(m9.coop)).toBe(false);
    expect(Object.values(m9.coop.pets).some((e) => e.life.wearing !== undefined)).toBe(true);
    expect(Object.values(m9.coop.pets).some((e) => e.life.bond?.giftDay !== undefined)).toBe(true);
    expect(JSON.parse(exportBackup(m9)).schema).toBe(2);
    expect(parseBackup(exportBackup(m9))).toEqual({ ok: true, save: m9 });
  });

  it('the M11 save (v0.11.0, pet sitter on) is not readable by v0.1.0, backs up as schema 2 and restores unchanged', () => {
    const m11 = load(m11Json);
    expect(m11.coop.sitter).toBeDefined();
    expect(readableByV010(m11.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m11)).schema).toBe(2);
    expect(parseBackup(exportBackup(m11))).toEqual({ ok: true, save: m11 });
  });

  it('a backup of save.m14 says schema 2', () => {
    const m14 = load(m14Json);
    expect(readableByV010(m14.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m14)).schema).toBe(2);
    expect(parseBackup(exportBackup(m14))).toEqual({ ok: true, save: m14 });
  });

  it('backup.m15.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM15);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.hats).toEqual([9]);
    expect(r.save.coop.title).toBe(4);
    expect(r.save.coop.tally).toEqual({ pat: 50 });
    expect(Object.values(r.save.coop.pets).filter((e) => e.life.hat === 1)).toHaveLength(1);
    expect(exportBackup(r.save)).toBe(text);
  });

  it('a backup of save.m15 says schema 2 (it holds diaries)', () => {
    const m15 = load(m15Json);
    expect(readableByV010(m15.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m15)).schema).toBe(2);
    expect(parseBackup(exportBackup(m15))).toEqual({ ok: true, save: m15 });
  });

  it('backup.m16.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM16);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.festival).toEqual({ week: 2973, steps: [1, 0, 0] });
    expect(r.save.coop.hats).toEqual([17]);
    expect(r.save.coop.tally).toEqual({ festival: 1 });
    expect(r.save.coop.settings.comfort).toEqual({ contrast: true });
    expect(exportBackup(r.save)).toBe(text);
  });

  it('a backup of save.m16 says schema 2 (it holds diaries)', () => {
    const m16 = load(m16Json);
    expect(readableByV010(m16.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m16)).schema).toBe(2);
    expect(parseBackup(exportBackup(m16))).toEqual({ ok: true, save: m16 });
  });

  it('backup.m17.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM17);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.settings.seasons).toEqual({ south: true });
    expect(r.save.coop.season).toBe(1);
    expect(r.save.coop.hats).toEqual([21]);
    expect(r.save.coop.achievements).toEqual({ 24: r.save.savedAt });
    expect(exportBackup(r.save)).toBe(text);
  });

  it('a backup of save.m17 says schema 2 (seasonal foods and diaries)', () => {
    const m17 = load(m17Json);
    expect(readableByV010(m17.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m17)).schema).toBe(2);
    expect(parseBackup(exportBackup(m17))).toEqual({ ok: true, save: m17 });
  });

  it('backup.m18.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM18);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.decor).toEqual({ 4: 1 });
    expect(r.save.coop.yard).toEqual({ 2: 1, 6: 4 });
    expect(r.save.coop.decorUsed).toEqual([1, 4]);
    expect(r.save.coop.achievements).toEqual({ 26: r.save.savedAt });
    expect(exportBackup(r.save)).toBe(text);
  });

  it('a backup of save.m18 says schema 2 (by the existing diary, treat and sitter rules)', () => {
    const m18 = load(m18Json);
    expect(readableByV010(m18.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m18)).schema).toBe(2);
    expect(parseBackup(exportBackup(m18))).toEqual({ ok: true, save: m18 });
  });

  it('backup.m19.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM19);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.keeper).toEqual({ skin: 0, hair: 3, hairColor: 5, shirt: 0 });
    expect(r.save.coop).not.toHaveProperty('keeperAsked');
    expect(exportBackup(r.save)).toBe(text);
  });

  it('backup.m20.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM20);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.garden).toEqual({ 0: { planted: 1000, watered: 2000 } });
    expect(r.save.coop.forage).toEqual({ 0: 3000 });
    expect(exportBackup(r.save)).toBe(text);
  });

  it('backup.m21.json says schema 1 and restores to the same save', () => {
    const text = JSON.stringify(backupM21);
    expect(JSON.parse(text).schema).toBe(1);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.coop.orchard).toEqual({ 0: 1000 });
    expect(exportBackup(r.save)).toBe(text);
  });

  it('the M12 save (v0.12.0, a Game night record) is not readable by v0.1.0, backs up as schema 2 and restores unchanged', () => {
    const m12 = load(m12Json);
    expect(Object.values(m12.coop.pets).some((e) => e.life.gameNight !== undefined)).toBe(true);
    expect(readableByV010(m12.coop)).toBe(false);
    expect(JSON.parse(exportBackup(m12)).schema).toBe(2);
    expect(parseBackup(exportBackup(m12))).toEqual({ ok: true, save: m12 });
  });

  it('parseBackup reads schema 2 as schema 1', () => {
    const m5 = load(m5Json);
    const r = parseBackup(exportBackup(m5));
    expect(r).toEqual({ ok: true, save: { ...m5, coop: { ...m5.coop, treats: {} } } });
    expect(r.ok && r.save.schema).toBe(1);
  });

  it('schema 3 is newer', () => {
    const text = JSON.stringify({ app: 'crittercoop', ...load(m4Json), schema: 3 });
    expect(parseBackup(text)).toEqual({ ok: false, error: 'newer' });
  });

  it('v010-content.json lists only IDs that still exist', () => {
    const has = (table: readonly { id: number }[], list: number[] | undefined) => {
      expect(list).toBeDefined();
      expect(table.map((d) => d.id)).toEqual(expect.arrayContaining(list!));
    };
    has(SPECIES, v010.species);
    const forms = v010.forms as Record<string, number[]>;
    const patterns = v010.patterns as Record<string, number[]>;
    expect(Object.keys(forms).map(Number)).toEqual(v010.species);
    expect(Object.keys(patterns).map(Number)).toEqual(v010.species);
    for (const sp of v010.species) {
      has(getSpecies(sp)!.forms, forms[String(sp)]);
      has(getSpecies(sp)!.patterns, patterns[String(sp)]);
    }
    has(TRAITS, v010.traits);
    has(FOODS, v010.foods);
    has(GAMES, v010.games);
    has(FEARS, v010.fears);
    has(HABITS, v010.habits);
    has(SPEECH_STYLES, v010.speech);
    has(QUIRKS, v010.quirks);
  });

  it('every backups.m6.json entry parses back', () => {
    const list = backupsM6 as { name: string; schema: 1 | 2; text: string }[];
    expect(list.filter((f) => f.schema === 1).length).toBeGreaterThanOrEqual(1);
    expect(list.filter((f) => f.schema === 2).length).toBeGreaterThanOrEqual(1);
    for (const f of list) {
      expect(parseBackup(f.text).ok, f.name).toBe(true);
      expect(JSON.parse(f.text).schema, f.name).toBe(f.schema);
    }
  });

  it('every backups-more.m6.json entry says its schema, and the exported ones parse back', () => {
    const list = backupsMoreM6 as { name: string; schema: 1 | 2; parses: boolean; text: string }[];
    expect(list.some((f) => f.schema === 1 && !f.parses)).toBe(true); // a rescue of a broken all-v0.1.0 save
    expect(list.some((f) => f.schema === 2 && !f.parses)).toBe(true); // a rescue of a broken M5 save
    expect(list.some((f) => f.schema === 2 && f.parses)).toBe(true); // a combine egg
    for (const f of list) {
      expect(JSON.parse(f.text).schema, f.name).toBe(f.schema);
      expect(parseBackup(f.text).ok, f.name).toBe(f.parses);
    }
  });
});

describe('rawBackupText (Download my save)', () => {
  const broken = (json: unknown): Record<string, unknown> => {
    const raw = load(json) as unknown as { coop: Record<string, unknown> };
    raw.coop.reports = 'oops'; // refused by this app's migrate, ignored by v0.1.0's
    return raw as unknown as Record<string, unknown>;
  };

  it('a save that migrates says the schema of its migrated coop', () => {
    expect(JSON.parse(rawBackupText(load(m4Json)))).toEqual({ app: 'crittercoop', ...load(m4Json), schema: 1 });
    expect(JSON.parse(rawBackupText(load(m5Json)))).toEqual({ app: 'crittercoop', ...load(m5Json), schema: 2 });
  });

  it('a save that fails to migrate but holds newer content says schema 2', () => {
    const raw = broken(m5Json);
    expect(parseBackup(JSON.stringify({ app: 'crittercoop', ...raw }))).toEqual({ ok: false, error: 'invalid' });
    expect(JSON.parse(rawBackupText(raw))).toEqual({ app: 'crittercoop', ...raw, schema: 2 });
  });

  it('a save that fails to migrate with only v0.1.0 content downloads as stored', () => {
    const raw = broken(m4Json);
    expect(parseBackup(JSON.stringify({ app: 'crittercoop', ...raw }))).toEqual({ ok: false, error: 'invalid' });
    expect(JSON.parse(rawBackupText(raw))).toEqual({ app: 'crittercoop', ...raw });
  });

  it('a save that fails to migrate and has no coop object downloads as stored', () => {
    const raw = { schema: 1, revision: 1, savedAt: 0, coop: 'gone' };
    expect(JSON.parse(rawBackupText(raw))).toEqual({ app: 'crittercoop', ...raw });
  });

  it('a stored save with a schema other than 1 keeps it', () => {
    const raw = { ...load(m5Json), schema: 5 };
    expect(JSON.parse(rawBackupText(raw)).schema).toBe(5);
  });

  it('a stored value that is not an object downloads as it is', () => {
    expect(rawBackupText('not an object')).toBe('"not an object"');
    expect(rawBackupText([1, 2])).toBe('[1,2]');
  });
});

describe('best scores and backup schema', () => {
  it('a pet best or a kitchenBest makes a backup schema 2', () => {
    const m4 = JSON.parse(JSON.stringify(m4Json)) as SaveFile;
    const [id, entry] = Object.entries(m4.coop.pets)[0]!;
    const withBest = (best: Record<number, number>): CoopState => ({ ...m4.coop, pets: { ...m4.coop.pets, [id]: { ...entry, life: { ...entry.life, best } } } });
    expect(backupSchema(withBest({ 1: 5 }))).toBe(2);
    expect(backupSchema(withBest({}))).toBe(1);
    expect(backupSchema({ ...m4.coop, kitchenBest: { pond: 3 } })).toBe(2);
    expect(backupSchema({ ...m4.coop, kitchenBest: {} })).toBe(1);
  });
});

describe('daily goals and backup schema', () => {
  it('stored goals make a backup schema 2', () => {
    const m4 = JSON.parse(JSON.stringify(m4Json)) as SaveFile;
    expect(backupSchema({ ...m4.coop, goals: { day: 20000, items: [{ id: 1, n: 0 }] } })).toBe(2);
    expect(backupSchema(m4.coop)).toBe(1);
  });
});

describe('pet sitter and backup schema', () => {
  it('a sitter makes a backup schema 2', () => {
    const m4 = JSON.parse(JSON.stringify(m4Json)) as SaveFile;
    expect(backupSchema({ ...m4.coop, sitter: { since: 1_700_000_000_000 } })).toBe(2);
    expect(backupSchema(m4.coop)).toBe(1);
  });
});

describe('hats and backups', () => {
  it('hat, hatsTried and hats alone keep a v0.1.0-readable backup at schema 1', () => {
    const c = m4Coop();
    expect(backupSchema(c)).toBe(1);
    firstEntry(c).life.hat = 4;
    firstEntry(c).life.hatsTried = [1, 4];
    c.hats = [4, 6];
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});

describe('titles and backups', () => {
  it('achievements, title and tally alone keep a v0.1.0-readable backup at schema 1', () => {
    const c = m4Coop();
    expect(backupSchema(c)).toBe(1);
    c.achievements = { 1: 1000, 8: 2000 };
    c.title = 8;
    c.tally = { pat: 50, game: 3 };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});

describe('festivals and backups', () => {
  it('festival, hats 13-20 and tally.festival alone keep a v0.1.0-readable backup at schema 1', () => {
    const c = m4Coop();
    expect(backupSchema(c)).toBe(1);
    c.festival = { week: 2973, steps: [8, 10, 2], done: true };
    c.hats = [13, 14, 15, 16, 17, 18, 19, 20];
    c.tally = { festival: 4, pat: 10 };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});

describe('comfort and backups', () => {
  it('settings.comfort alone keeps a v0.1.0-readable backup at schema 1', () => {
    const c: CoopState = { ...save.coop, settings: { ...save.coop.settings, comfort: { big: true, contrast: false, slow: true, later: true } as CoopState['settings']['comfort'] } };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});

describe('seasons and backups', () => {
  it('settings.seasons and season alone keep a v0.1.0-readable backup at schema 1; a strawberry in the stash says schema 2', () => {
    const c: CoopState = { ...save.coop, settings: { ...save.coop.settings, seasons: { south: true, off: false } }, season: 2 };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
    const berry: CoopState = { ...c, inventory: { ...c.inventory, 11: 1 } };
    expect(readableByV010(berry)).toBe(false);
    expect(backupSchema(berry)).toBe(2);
  });
});

describe('decor and backups', () => {
  it('decor, yard and decorUsed alone keep a v0.1.0-readable backup at schema 1', () => {
    const c: CoopState = { ...m4Coop(), decor: { 4: 1, 16: 2 }, yard: { 0: 16, 2: 1, 3: 4 }, decorUsed: [1, 4, 16] };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});

describe('keeper and backups', () => {
  it('keeper and keeperAsked alone keep a v0.1.0-readable backup at schema 1', () => {
    const c: CoopState = { ...m4Coop(), keeper: { skin: 2, hair: 3, hairColor: 4, shirt: 5 }, keeperAsked: 20811 };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});

describe('garden and forage and backups', () => {
  it('orchard alone keeps a backup at schema 1', () => {
    const c: CoopState = { ...m4Coop(), orchard: { 0: 100, 3: 200 } };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });

  it('garden and forage alone keep a v0.1.0-readable backup at schema 1', () => {
    const c: CoopState = { ...m4Coop(), garden: { 0: { planted: 5, watered: 6 } }, forage: { 1: 100 } };
    expect(readableByV010(c)).toBe(true);
    expect(backupSchema(c)).toBe(1);
  });
});
