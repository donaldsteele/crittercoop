// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves v0.1.0 restores a v0.16.0 backup (a festival, a festival hat, a tally and a comfort setting, no diary: schema 1)
// without throwing and keeps every pet's stats. The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { parseBackup } from '../../src/store/backup';
import backupM16 from '../fixtures/backup.m16.json';

describe('v0.1.0 reads an M16 backup', () => {
  it('restores it and keeps every pet\'s stats', () => {
    const text = JSON.stringify(backupM16);
    const raw = JSON.parse(text) as { coop: { pets: Record<string, { pet: { stats: unknown }; life: { hat?: number } }> } };
    expect((raw.coop as unknown as { festival?: unknown }).festival).toBeDefined();
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ids = Object.keys(raw.coop.pets);
    expect(Object.keys(r.save.coop.pets)).toEqual(ids);
    for (const id of ids) expect(r.save.coop.pets[id]!.pet.stats, id).toEqual(raw.coop.pets[id]!.pet.stats);
  });
});
