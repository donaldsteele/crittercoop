import { describe, expect, it } from 'vitest';
import { newCoop } from '../core/coop';
import { testEnv } from '../core/env';
import { backupFileName, exportBackup, parseBackup } from './backup';
import m2Json from '../../tests/fixtures/save.m2.json';
import m3Json from '../../tests/fixtures/save.m3.json';
import m4Json from '../../tests/fixtures/save.m4.json';
import m5Json from '../../tests/fixtures/save.m5.json';
import type { SaveFile } from './save';

const r = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
if (!r.ok) throw new Error(r.error);
const save: SaveFile = { schema: 1, revision: 3, savedAt: 99, coop: r.coop };
/** A pre-M5 save as a restore returns it: with the M5 default `recipes: {}` filled in. */
const withRecipes = (s: SaveFile): SaveFile => ({ ...s, coop: { ...s.coop, recipes: {} } });

describe('backup', () => {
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
    expect(parseBackup(exportBackup(m5))).toEqual({ ok: true, save: m5 });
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
