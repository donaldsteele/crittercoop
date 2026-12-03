// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves v0.1.0 reads what M4 makes: adult and drifted-trait (aloof 21, clingy 22) share codes decode exactly,
// spars between them replay to the same result, and an M4 save (pets carrying a `drift` record) restores with every
// pet's stage, traits and stats intact. The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { decodeAnyCode, decodeShareCode } from '../../src/core/sharecode';
import type { SharePayload, SparPayload } from '../../src/core/sharecode';
import { simulateSpar } from '../../src/core/spar';
import { migrate } from '../../src/store/save';
import shareFixtures from '../fixtures/sharecodes.m4.json';
import sparFixtures from '../fixtures/spar.m4.json';
import saveM4 from '../fixtures/save.m4.json';

describe('v0.1.0 reads M4', () => {
  it('v0.1.0 decodes M4 codes exactly', () => {
    const list = shareFixtures as unknown as { code: string; payload: SharePayload }[];
    expect(list.length).toBeGreaterThanOrEqual(4);
    const traits = new Set(list.flatMap((f) => f.payload.pet.genes.traits));
    expect(traits.has(21) && traits.has(22)).toBe(true);
    for (const { code, payload } of list) {
      expect(payload.pet.stage, code).toBe('adult');
      expect(decodeShareCode(code), code).toEqual({ ok: true, payload });
    }
  });

  it('v0.1.0 replays M4 spars identically', () => {
    const list = sparFixtures as unknown as { name: string; codes: [string, string]; result: unknown }[];
    expect(list).toHaveLength(3);
    for (const f of list) {
      const [x, y] = f.codes.map((c) => {
        const d = decodeAnyCode(c);
        if (!d.ok || d.kind !== 'spar') throw new Error(`M4 spar code does not decode as spar: ${f.name}`);
        return d.payload;
      }) as [SparPayload, SparPayload];
      const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
      expect(rest, f.name).toEqual(f.result);
    }
  });

  it('v0.1.0 restores an M4 save', () => {
    type Raw = { coop: { pets: Record<string, { pet: { stage: unknown; genes: { traits: unknown }; stats: unknown }; life: { drift?: unknown } }> } };
    const raw = JSON.parse(JSON.stringify(saveM4)) as Raw;
    expect(Object.values(raw.coop.pets).some((e) => e.life.drift !== undefined)).toBe(true);
    const out = migrate(JSON.parse(JSON.stringify(saveM4)));
    const ids = Object.keys(raw.coop.pets);
    expect(Object.keys(out.coop.pets)).toEqual(ids);
    for (const id of ids) {
      const want = raw.coop.pets[id]!.pet;
      const got = out.coop.pets[id]!.pet;
      expect(got.stage, id).toEqual(want.stage);
      expect(got.genes.traits, id).toEqual(want.genes.traits);
      expect(got.stats, id).toEqual(want.stats);
    }
  });
});
