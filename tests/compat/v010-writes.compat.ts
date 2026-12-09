// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves that a v0.1.0 tab left open across an update keeps every newer field when it ticks and saves: v0.1.0
// spreads each coop, pet and life object, so a field it doesn't know (train, drift, combinedAt, spar, trinkets,
// reports, recipes, runawayArmedAt, an egg's second parent) is written back as it was read.
// The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { feedPet, tick } from '../../src/core/coop';
import { testEnv } from '../../src/core/env';
import { migrate } from '../../src/store/save';
import saveM3 from '../fixtures/save.m3.json';
import saveM4 from '../fixtures/save.m4.json';
import saveM5 from '../fixtures/save.m5.json';

type Obj = Record<string, unknown>;
type Entry = { pet: Obj; life: Obj };
type Coop = Obj & { pets: Record<string, Entry>; eggs: Obj[] };

/** Life keys v0.1.0's tick and care may change. */
const LIFE_CHANGES = ['needs', 'updatedAt', 'sleeping', 'lastCareAt', 'lastPatAt'];
/** Pet keys v0.1.0's tick may change. */
const PET_CHANGES = ['coopAgeMs', 'careScore'];
/** Egg keys v0.1.0's tick may change. */
const EGG_CHANGES = ['incubating', 'hatchAt'];
const COOP_KEEPS = ['trinkets', 'reports', 'recipes', 'runawayArmedAt'];

const without = (o: Obj, keys: string[]): Obj => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

describe('v0.1.0 writes', () => {
  it("v0.1.0's tick and care keep every newer field", () => {
    for (const [name, fixture] of [['save.m3', saveM3], ['save.m4', saveM4], ['save.m5', saveM5]] as const) {
      const input = JSON.parse(JSON.stringify(fixture)) as { savedAt: number; coop: Coop };
      const s = migrate(JSON.parse(JSON.stringify(fixture)));
      const env = testEnv(s.savedAt + 1, 7); // 1 ms on: no egg is due
      const ticked = tick(s.coop, env).coop;
      const petId = Object.keys(input.coop.pets).find((id) => {
        const life = input.coop.pets[id]!.life;
        return life.place === 'coop' && life.away === undefined && life.ranAwayAt === undefined;
      });
      expect(petId, name).toBeDefined();
      const fed = feedPet(ticked, petId!, 0, env);
      if (!fed.ok) throw new Error(`${name}: ${fed.error}`);
      const out = JSON.parse(JSON.stringify(fed.coop)) as Coop;

      expect(Object.keys(out.pets), name).toEqual(Object.keys(input.coop.pets));
      for (const [id, before] of Object.entries(input.coop.pets)) {
        const after = out.pets[id]!;
        for (const key of Object.keys(before.life)) expect(after.life, `${name} ${id}`).toHaveProperty(key);
        expect(without(after.life, LIFE_CHANGES), `${name} ${id} life`).toEqual(without(before.life, LIFE_CHANGES));
        expect(without(after.pet, PET_CHANGES), `${name} ${id} pet`).toEqual(without(before.pet, PET_CHANGES));
      }
      for (const key of COOP_KEEPS) {
        expect(key in out, `${name} ${key}`).toBe(key in input.coop);
        expect(out[key], `${name} ${key}`).toEqual(input.coop[key]);
      }
      expect(out.eggs.map((e) => without(e, EGG_CHANGES)), `${name} eggs`).toEqual(input.coop.eggs.map((e) => without(e, EGG_CHANGES)));
    }
    // The fixtures hold the newer fields this test is about.
    const m5 = saveM5 as unknown as { coop: Coop };
    expect(Object.values(m5.coop.pets).some((e) => e.life.combinedAt !== undefined)).toBe(true);
    expect(Object.values(m5.coop.pets).some((e) => e.life.drift !== undefined)).toBe(true);
    expect(m5.coop.eggs.some((e) => Array.isArray(e.parents) && e.parents.length === 2)).toBe(true);
    const m3 = saveM3 as unknown as { coop: Coop };
    expect(Object.values(m3.coop.pets).some((e) => e.life.train !== undefined)).toBe(true);
  });

  it("v0.1.0's tick and care keep a v0.13.0 pet diary, an unknown kind included", () => {
    // The m13 fixture itself holds hatching eggs and a sitter v0.1.0 knows nothing of, so a diary is added to the m5 pet.
    const input = JSON.parse(JSON.stringify(saveM5)) as { savedAt: number; coop: Coop };
    const petId = Object.keys(input.coop.pets).find((id) => {
      const life = input.coop.pets[id]!.life;
      return life.place === 'coop' && life.away === undefined && life.ranAwayAt === undefined;
    })!;
    const diary = [{ at: 1, k: 1, a: 1 }, { at: 2, k: 3, a: 2, b: 3, n: 2 }, { at: 3, k: 99, a: 7 }];
    input.coop.pets[petId]!.life.diary = diary;
    const s = migrate(JSON.parse(JSON.stringify(input)));
    const env = testEnv(s.savedAt + 1, 7);
    const fed = feedPet(tick(s.coop, env).coop, petId, 0, env);
    if (!fed.ok) throw new Error(fed.error);
    const out = JSON.parse(JSON.stringify(fed.coop)) as Coop;
    expect(out.pets[petId]!.life.diary).toEqual(diary);
  });
});
