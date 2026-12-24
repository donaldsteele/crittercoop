// Pins (v0.18.0): decor finds and the seasonal piece come from their own streams, so with them taken out every trip
// and every daily snack is exactly as v0.17.0. The digests were captured on the v0.17.0 code, before Task 4.
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { newCoop, tick } from './coop';
import type { CoopEvent } from './coop';
import { testEnv } from './env';
import { decideEncounter, finishExpedition, planExpedition } from './expeditionPlan';
import { rollPet } from './generate';
import type { CoopState, Expedition } from './types';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 10, 12);

const sha = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex');

const PET = rollPet({
  id: 'abcdef0123456789', speciesId: 1, seed: 7, now: 0, name: 'Pip',
  origin: { coopId: 'c0ffee00', coopName: 'Test', how: 'hatched' },
});

/** A finished trip without what Task 4 adds: `loot.decorId` and its find step, the one just before home. */
function withoutDecor(exp: Expedition): Expedition {
  if (exp.loot.decorId === undefined) return exp;
  const { decorId: _d, ...loot } = exp.loot;
  return { ...exp, loot, steps: [...exp.steps.slice(0, -2), exp.steps.at(-1)!] };
}

test('finishExpedition over 5 places × 40 seeds, with loot.decorId and its find step removed, matches the v0.17.0 digest', () => {
  const out: Expedition[] = [];
  for (let placeId = 1; placeId <= 5; placeId++) {
    for (let seed = 1; seed <= 40; seed++) {
      let exp = planExpedition({
        id: 'abcdef012345', placeId, pet: PET, startedAt: 1_000_000, seed, canFindEgg: true, bond: 0, season: ((seed - 1) % 4) + 1,
      });
      for (let i = 0; i < exp.encounters!.length; i++) exp = decideEncounter(exp, i, undefined);
      out.push(withoutDecor(finishExpedition(exp)));
    }
  }
  expect(sha(out)).toBe('953eeae33829e72d0507c64ffae51ef31bf3dbea08fd5db817b0db34a0cd9d93');
});

test('30 days of tick snack events and inventory, with decor removed from events and coop.decor ignored, match the v0.17.0 digest', () => {
  const out: unknown[] = [];
  for (let seed = 1; seed <= 3; seed++) {
    const env = testEnv(T0, seed);
    const r = newCoop('Coop', env);
    if (!r.ok) throw new Error(r.error);
    let coop: CoopState = r.coop;
    for (let d = 0; d < 30; d++) {
      env.advance(DAY);
      const t = tick(coop, env);
      coop = t.coop;
      const treats = t.events.filter((e): e is Extract<CoopEvent, { type: 'treat' }> => e.type === 'treat')
        .map(({ decor: _d, ...e }: { decor?: number } & Record<string, unknown>) => e);
      out.push({ treats, inventory: coop.inventory });
    }
  }
  expect(sha(out)).toBe('1f68855ddcbd8b15f17b92a098219d6658b2c906b8939f905e67f2b0b224ffd5');
});
