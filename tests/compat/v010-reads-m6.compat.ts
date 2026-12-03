// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves what v0.1.0 does with M6's backup files. A backup of a coop holding content v0.1.0 doesn't know (a newer
// species, form, pattern, trait or food anywhere: pets, lineage, basket eggs and their parents, the registry, rivals
// and their code snapshots, the inventory) says schema 2, and v0.1.0 refuses it as 'newer' ("This backup is from a
// newer Critter Coop"), so it never restores pets it can't draw or a hybrid egg that freezes its tick. A backup of a
// coop v0.1.0 can read says schema 1 and restores with every pet intact. backups-more.m6.json adds a coop with a
// two-parent (combine) egg, which v0.1.0 would hatch from one parent, and two "Download my save" files of saves this
// app's stricter migrate refuses: the M5 one says schema 2, the all-v0.1.0 M4 one keeps schema 1 and restores. And src/store/v010-content.json, which the
// app checks against, is exactly v0.1.0's tables.
// The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { parseBackup } from '../../src/store/backup';
import { FEARS, FOODS, GAMES, HABITS, QUIRKS, SPECIES, SPEECH_STYLES, TRAITS } from '../../src/data';
import backups from '../fixtures/backups.m6.json';
import moreBackups from '../fixtures/backups-more.m6.json';
import v010 from '../../src/store/v010-content.json';

type BackupFixture = { name: string; schema: 1 | 2; text: string };
type RawPets = { coop: { pets: Record<string, { pet: { genes: unknown; stage: unknown; lineage: unknown } }> } };

const list = [...(backups as BackupFixture[]), ...(moreBackups as BackupFixture[])];
const ids = (table: readonly { id: number }[]): number[] => table.map((d) => d.id);

describe('v0.1.0 reads M6 backups', () => {
  it('v0.1.0 refuses every schema-2 backup as newer', () => {
    const newer = list.filter((f) => f.schema === 2);
    expect(newer.length).toBeGreaterThanOrEqual(9);
    for (const f of newer) {
      expect(JSON.parse(f.text).schema, f.name).toBe(2);
      expect(parseBackup(f.text), f.name).toEqual({ ok: false, error: 'newer' });
    }
  });

  it('v0.1.0 restores every schema-1 backup', () => {
    const readable = list.filter((f) => f.schema === 1);
    expect(readable.length).toBeGreaterThanOrEqual(5);
    for (const f of readable) {
      const r = parseBackup(f.text);
      expect(r.ok, f.name).toBe(true);
      if (!r.ok) continue;
      const want = (JSON.parse(f.text) as RawPets).coop.pets;
      expect(Object.keys(r.save.coop.pets), f.name).toEqual(Object.keys(want));
      for (const [id, e] of Object.entries(want)) {
        const got = r.save.coop.pets[id]!.pet;
        expect(got.genes, `${f.name} ${id}`).toEqual(e.pet.genes);
        expect(got.stage, `${f.name} ${id}`).toEqual(e.pet.stage);
        expect(got.lineage, `${f.name} ${id}`).toEqual(e.pet.lineage);
      }
    }
  });

  it('v010-content.json is exactly v0.1.0\'s tables', () => {
    expect(ids(SPECIES)).toEqual(v010.species);
    const forms = v010.forms as Record<string, number[]>;
    const patterns = v010.patterns as Record<string, number[]>;
    expect(Object.keys(forms).map(Number)).toEqual(ids(SPECIES));
    expect(Object.keys(patterns).map(Number)).toEqual(ids(SPECIES));
    for (const sp of SPECIES) {
      expect(ids(sp.forms), sp.key).toEqual(forms[String(sp.id)]);
      expect(ids(sp.patterns), sp.key).toEqual(patterns[String(sp.id)]);
    }
    expect(ids(TRAITS)).toEqual(v010.traits);
    expect(ids(FOODS)).toEqual(v010.foods);
    expect(ids(GAMES)).toEqual(v010.games);
    expect(ids(FEARS)).toEqual(v010.fears);
    expect(ids(HABITS)).toEqual(v010.habits);
    expect(ids(SPEECH_STYLES)).toEqual(v010.speech);
    expect(ids(QUIRKS)).toEqual(v010.quirks);
  });
});
