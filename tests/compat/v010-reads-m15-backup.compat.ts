// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves v0.1.0 restores a v0.15.0 backup (a worn hat, unlocked hats, a title and a tally, no diary: schema 1)
// without throwing and keeps every pet's stats. The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { parseBackup } from '../../src/store/backup';
import backupM15 from '../fixtures/backup.m15.json';

describe('v0.1.0 reads an M15 backup', () => {
  it('restores it and keeps every pet\'s stats', () => {
    const text = JSON.stringify(backupM15);
    const raw = JSON.parse(text) as { coop: { pets: Record<string, { pet: { stats: unknown }; life: { hat?: number } }> } };
    expect(Object.values(raw.coop.pets).some((e) => e.life.hat !== undefined)).toBe(true);
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ids = Object.keys(raw.coop.pets);
    expect(Object.keys(r.save.coop.pets)).toEqual(ids);
    for (const id of ids) expect(r.save.coop.pets[id]!.pet.stats, id).toEqual(raw.coop.pets[id]!.pet.stats);
  });
});
