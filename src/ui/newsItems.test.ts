import { afterEach, beforeEach, expect, test } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../core/env';
import { startExpedition } from '../core/expeditionOps';
import type { CoopState, Egg, ExpeditionReport, PetEntry, PetLife } from '../core/types';
import { TUNING } from '../data';
import { resetSaveStore, saveStore } from '../store/db';
import { newsItems } from './newsItems';
import { boot, coop, createCoop, resetState, runOp, runTick } from './state';

const T0 = Date.UTC(2026, 2, 14);
const idOf = (n: number): string => `${'0'.repeat(15)}${n}`;

beforeEach(async () => {
  resetState();
  resetSaveStore();
  await clear(saveStore());
});

afterEach(() => resetState());

/** A booted coop whose starter is out on a trip: the coop, the starter, its trip and the starter's first egg. */
async function seed() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  const egg = coop.value!.eggs[0]!;
  env.advance(TUNING.hatchMs);
  await runTick();
  const first = Object.keys(coop.value!.pets)[0]!;
  await runOp((c, e) => startExpedition(c, first, 1, e));
  const c = coop.value!;
  const entry = c.pets[first]!;
  return { c, entry, egg, away: entry.life.away! };
}

/** A copy of `entry` with id `idOf(n)`, `name`, and `life` changes; it is home unless given a trip. */
function petLike(entry: PetEntry, n: number, name: string, life: Partial<PetLife> = {}): [string, PetEntry] {
  const { away: _away, ...rest } = entry.life;
  return [idOf(n), { pet: { ...entry.pet, id: idOf(n), name }, life: { ...rest, ...life } }];
}

const report = (id: string, petName: string, seen: boolean) => ({ id, petName, seen, petId: idOf(9) }) as unknown as ExpeditionReport;
const incubating = (egg: Egg, id: string, hatchAt: number): Egg => ({ ...egg, id, incubating: true, hatchAt });

test('order: needy, report, notes, soonest egg, backup; "+2 more" with three needy pets', async () => {
  const { c, entry, egg, away } = await seed();
  const t = away.startedAt + away.encounters![0]!.at + 1000;
  const state: CoopState = {
    ...c,
    createdAt: t - TUNING.backupNudgeMs - 1,
    settings: { ...c.settings, lastBackupAt: undefined },
    pets: Object.fromEntries([
      petLike(entry, 1, 'Sorrel', { away }),
      petLike(entry, 2, 'Bean', { away }),
      petLike(entry, 3, 'Moss', { away }),
      petLike(entry, 4, 'Fern', { ranAwayAt: T0 }),
      petLike(entry, 5, 'Ivy', { ranAwayAt: T0 }),
      petLike(entry, 6, 'Plum'),
    ]),
    reports: [report('r0', 'Old', true), report('r1', 'Bean', false), report('r2', 'Moss', false)],
    eggs: [incubating(egg, 'e1', t + 90_000), incubating(egg, 'e2', t + 65_000)],
  };
  const items = newsItems(state, t);
  expect(items.map(({ key: _key, ...rest }) => rest)).toEqual([
    { text: 'Sorrel needs you!', more: '+2 more', open: { kind: 'link', href: `#/quest/${idOf(1)}` } },
    { text: 'Bean is back! See the report', open: { kind: 'report', id: 'r1' } },
    { text: 'Fern left a note', open: { kind: 'link', href: `#/note/${idOf(4)}` } },
    { text: 'Ivy left a note', open: { kind: 'link', href: `#/note/${idOf(5)}` } },
    { text: 'Egg hatches in 1:05', open: { kind: 'nest' } },
    { text: 'Time to back up your coop!', open: { kind: 'link', href: '#/settings' } },
  ]);
  expect(new Set(items.map((i) => i.key)).size).toBe(items.length);

  // One needy pet has no "more"; a recent backup drops the nudge.
  const one = newsItems({ ...state, pets: Object.fromEntries([petLike(entry, 1, 'Sorrel', { away })]), settings: { ...c.settings, lastBackupAt: t } }, t);
  expect(one[0]).toMatchObject({ text: 'Sorrel needs you!' });
  expect(one[0]!.more).toBeUndefined();
  expect(one.map((i) => i.text)).not.toContain('Time to back up your coop!');
});

test('the egg line counts down from hatchAt and picks the soonest incubating egg; a basket egg adds none', async () => {
  const { c, entry, egg } = await seed();
  const t = c.createdAt + 60_000;
  const home = Object.fromEntries([petLike(entry, 1, 'Sorrel')]);
  const basket: Egg = { ...egg, id: 'b1', incubating: false, hatchAt: undefined };
  const eggs = [incubating(egg, 'e1', t + 600_000), incubating(egg, 'e2', t + 125_500), basket];
  const state: CoopState = { ...c, pets: home, reports: [], eggs };
  expect(newsItems(state, t)).toEqual([{ key: 'egg', text: 'Egg hatches in 2:06', open: { kind: 'nest' } }]);
  expect(newsItems(state, t + 1000)[0]!.text).toBe('Egg hatches in 2:05');
  expect(newsItems({ ...state, eggs: [basket] }, t)).toEqual([]);
});

test('a coop with nothing to say has no items', async () => {
  const { c, entry } = await seed();
  const t = c.createdAt + 60_000;
  expect(newsItems({ ...c, pets: Object.fromEntries([petLike(entry, 1, 'Sorrel')]), reports: [], eggs: [] }, t)).toEqual([]);
  // No pets: no backup nudge, however old the coop.
  expect(newsItems({ ...c, pets: {}, reports: [], eggs: [], createdAt: t - TUNING.backupNudgeMs * 2 }, t)).toEqual([]);
});
