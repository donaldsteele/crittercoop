// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves what v0.1.0 does with M5's combined pets. A hybrid (species 13-20, laid by a real combine) and a hybrid's
// child (an old-species pet with a hybrid lineage parent) come back as 'unknown-content' ("needs a newer Critter
// Coop"), never a crash or a misread. A blended child of two old-species parents decodes exactly, two-parent lineage
// included, and spars to the same result. An M5 save (combinedAt, recipes, a two-parent egg) restores. A ready hybrid
// egg makes v0.1.0's tick throw (time stops; pinned as a known limit).
// The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { decodeAnyCode, decodeShareCode } from '../../src/core/sharecode';
import type { SharePayload, SparPayload } from '../../src/core/sharecode';
import { simulateSpar } from '../../src/core/spar';
import { tick } from '../../src/core/coop';
import { testEnv } from '../../src/core/env';
import { migrate } from '../../src/store/save';
import shareFixtures from '../fixtures/sharecodes.m5.json';
import sparFixtures from '../fixtures/spar.m5.json';
import saveM5 from '../fixtures/save.m5.json';

const UNKNOWN = { ok: false, error: 'unknown-content' };
const isHybridId = (id: number): boolean => id >= 13 && id <= 20;

describe('v0.1.0 reads M5', () => {
  it('v0.1.0 refuses hybrid codes as unknown-content and decodes the rest exactly', () => {
    const list = shareFixtures as unknown as { code: string; payload: SharePayload; newSpecies: boolean }[];
    expect(list.length).toBeGreaterThanOrEqual(5);
    // The fixture must hold each case this test is about.
    const hybrid = list.filter((f) => isHybridId(f.payload.pet.genes.speciesId));
    const hybridChild = list.filter((f) => f.payload.pet.genes.speciesId <= 6 && f.payload.pet.lineage.some((p) => isHybridId(p.speciesId)));
    const blended = list.filter((f) => !f.newSpecies && f.payload.pet.lineage.length === 2);
    expect(hybrid.length).toBeGreaterThanOrEqual(1);
    expect(hybridChild.length).toBeGreaterThanOrEqual(1);
    expect(blended.length).toBeGreaterThanOrEqual(1);
    for (const f of [...hybrid, ...hybridChild]) expect(f.newSpecies, f.code).toBe(true);

    for (const { code, payload, newSpecies } of list) {
      if (newSpecies) expect(decodeShareCode(code), code).toEqual(UNKNOWN);
      else expect(decodeShareCode(code), code).toEqual({ ok: true, payload });
    }
  });

  it('v0.1.0 refuses the hybrid spar and replays the two-parent spar identically', () => {
    const list = sparFixtures as unknown as { name: string; codes: [string, string]; result: unknown }[];
    expect(list).toHaveLength(2);
    const [hybridFight, blendedFight] = list as [(typeof list)[number], (typeof list)[number]];
    // The Emberfox's code (the opener) is unreadable, so the fight can't start; the fox answering it is an ordinary
    // species 1-6 pet and still decodes.
    expect(decodeAnyCode(hybridFight.codes[0]), hybridFight.name).toEqual(UNKNOWN);
    const fox = decodeAnyCode(hybridFight.codes[1]);
    expect(fox.ok && fox.kind === 'spar' && fox.payload.pet.genes.speciesId, hybridFight.name).toBe(1);

    const [x, y] = blendedFight.codes.map((c) => {
      const d = decodeAnyCode(c);
      if (!d.ok || d.kind !== 'spar') throw new Error(`M5 spar code does not decode as spar: ${blendedFight.name}`);
      return d.payload;
    }) as [SparPayload, SparPayload];
    expect([x, y].some((p) => p.pet.lineage.length === 2)).toBe(true);
    const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
    expect(rest, blendedFight.name).toEqual(blendedFight.result);
  });

  it('v0.1.0 restores an M5 save', () => {
    type Raw = {
      coop: { recipes?: unknown; pets: Record<string, { pet: { stage: unknown; genes: unknown; lineage: unknown }; life: { combinedAt?: unknown } }> };
    };
    const raw = JSON.parse(JSON.stringify(saveM5)) as Raw;
    expect(raw.coop.recipes).toBeDefined();
    expect(Object.values(raw.coop.pets).some((e) => e.life.combinedAt !== undefined)).toBe(true);
    const out = migrate(JSON.parse(JSON.stringify(saveM5)));
    const ids = Object.keys(raw.coop.pets);
    expect(Object.keys(out.coop.pets)).toEqual(ids);
    for (const id of ids) {
      const want = raw.coop.pets[id]!.pet;
      const got = out.coop.pets[id]!.pet;
      expect(got.genes, id).toEqual(want.genes);
      expect(got.stage, id).toEqual(want.stage);
      expect(got.lineage, id).toEqual(want.lineage);
    }
  });

  // Pins a known limit (plan: "Known limit"): a ready hybrid egg restored into v0.1.0 makes every tick throw, so the
  // whole coop's time stops there (no hatches, no treat, no saves) until the app is updated. Nothing is lost: the save
  // is never written past the throw.
  it('v0.1.0 tick throws on a ready hybrid egg and ticks fine without it', () => {
    const save = migrate(JSON.parse(JSON.stringify(saveM5)));
    const [egg] = save.coop.eggs;
    expect(egg).toBeDefined();
    const t = Math.max(save.savedAt, egg!.hatchAt ?? 0) + 60_000;
    const hybridEgg = { ...egg!, id: '0000000000e3', speciesId: 13, incubating: true, hatchAt: t - 1 };
    const withHybrid = { ...save.coop, eggs: [hybridEgg] };
    expect(() => tick(withHybrid, testEnv(t, 1))).toThrow('unknown species 13');

    const plain = tick(save.coop, testEnv(t, 1));
    expect(plain.events.some((e) => e.type === 'hatched')).toBe(true); // the fixture's species 1-6 egg hatches
    expect(tick({ ...save.coop, eggs: [] }, testEnv(t, 1)).coop.eggs).toEqual([]);
  });
});
