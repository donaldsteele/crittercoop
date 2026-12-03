// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves v0.1.0 restores an M3 save (pets carrying a `train` record) without throwing and keeps every
// pet's stats. The script rewrites the two relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { migrate } from '../../src/store/save';
import saveM3 from '../fixtures/save.m3.json';

describe('v0.1.0 reads an M3 save', () => {
  it('migrates without throwing and keeps every pet\'s stats', () => {
    const raw = JSON.parse(JSON.stringify(saveM3)) as { coop: { pets: Record<string, { pet: { stats: unknown }; life: { train?: unknown } }> } };
    expect(Object.values(raw.coop.pets).some((e) => e.life.train !== undefined)).toBe(true);
    const out = migrate(JSON.parse(JSON.stringify(saveM3)));
    const ids = Object.keys(raw.coop.pets);
    expect(Object.keys(out.coop.pets)).toEqual(ids);
    for (const id of ids) expect(out.coop.pets[id]!.pet.stats, id).toEqual(raw.coop.pets[id]!.pet.stats);
  });
});
