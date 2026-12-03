// Writes the frozen compatibility fixtures under tests/fixtures/. Run with `npm run fixtures`.
// Everything here is deterministic: fixed seeds, fixed IDs and fixed timestamps, never Date.now().
// Fixture files are committed and must not be regenerated once a format has shipped; add new
// sections (and new files) below instead of changing existing ones.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSpecies } from '../src/data';
import { rollPet, shortIdOf } from '../src/core/generate';
import { adopt, newCoop, tick } from '../src/core/coop';
import { testEnv } from '../src/core/env';
import type { SaveFile } from '../src/store/save';
import { decodeShareCode, encodeShareCode } from '../src/core/sharecode';
import type { SharePayload } from '../src/core/sharecode';
import type { Origin, ParentRef, Pet } from '../src/core/types';

// ---- shared helpers -------------------------------------------------------------------------

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** 2026-03-14T15:09:00Z, the fixed "now" for every fixture. */
export const FIXED_NOW = Date.UTC(2026, 2, 14, 15, 9, 0);
export const HOUR_MS = 3_600_000;

export function writeFixture(relPath: string, data: unknown): void {
  const path = resolve(ROOT, relPath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
  console.log(`wrote ${relPath}`);
}

export const hatchedIn = (coopId: string, coopName: string): Origin => ({ coopId, coopName, how: 'hatched' });

/** First seed from `start` whose roll for `speciesId` has a rare form. */
export function firstRareSeed(speciesId: number, start: number): number {
  const sp = getSpecies(speciesId)!;
  for (let seed = start; ; seed++) {
    const pet = rollPet({ id: '000000000000', speciesId, seed, now: FIXED_NOW, origin: hatchedIn('00000000', '') });
    if (sp.forms.find((f) => f.id === pet.genes.formId)?.rare) return seed;
  }
}

export const refOf = (pet: Pet): ParentRef => ({ shortId: shortIdOf(pet.id), speciesId: pet.genes.speciesId, name: pet.name });

// ---- share code v1 --------------------------------------------------------------------------

function shareCodesV1(): { code: string; payload: SharePayload }[] {
  const home = hatchedIn('c0ffee01', 'Moon barn');
  const roll = (id: string, speciesId: number, seed: number, name?: string): Pet =>
    rollPet({ id, speciesId, seed, now: FIXED_NOW - 72 * HOUR_MS, origin: home, ...(name ? { name } : {}) });

  const fox: Pet = { ...roll('a1b2c3d4e5f6', 1, 101, 'Pom Pom'), coopAgeMs: 5 * HOUR_MS + 17 * 60_000, careScore: 42 };
  const owl: Pet = {
    ...roll('0a0b0c0d0e0f', 2, firstRareSeed(2, 1), 'Starry-Eyes'),
    stage: 'adult',
    stats: { brawn: 100, speed: 0, wits: 77, charm: 55 },
    coopAgeMs: 400 * HOUR_MS,
    careScore: -12,
  };
  const axolotl: Pet = { ...roll('ffeeddccbbaa', 3, 303), careScore: 32767 };
  const dragonMum = roll('1234567890ab', 4, 404, 'Ember');
  const dragonDad = roll('ba0987654321', 4, 405, 'Sir Hops');
  const dragon: Pet = {
    ...roll('d4a90e11c0de', 4, 406, 'Little Bit'),
    lineage: [refOf(dragonMum), refOf(dragonDad)],
    careScore: -32768,
  };
  const slime: Pet = { ...roll('5115e5115e51', 5, 505, 'Goo 9'), bornAt: Date.UTC(2026, 0, 1) };
  const mosslingParent = roll('0055aa00ffee', 6, 606, 'Fennel');
  const mossling: Pet = { ...roll('600d5eed0001', 6, 607), lineage: [refOf(mosslingParent)] };

  const payloads: SharePayload[] = [
    { kind: 'copy', pet: fox, senderCoopId: 'c0ffee01', senderCoopName: 'Moon barn' },
    { kind: 'copy', pet: owl, senderCoopId: 'c0ffee01', senderCoopName: 'Moon barn' },
    { kind: 'copy', pet: axolotl, senderCoopId: '00000000', senderCoopName: 'Q' },
    { kind: 'egg', pet: dragon, senderCoopId: 'ffffffff', senderCoopName: 'The Dragon Den 7', eggId: '0e0e0e0e0e0e' },
    { kind: 'copy', pet: slime, senderCoopId: '5eed5eed', senderCoopName: 'Goo-Goo Garden' },
    { kind: 'egg', pet: mossling, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow', eggId: 'e66e66e66e66' },
  ];

  return payloads.map((p) => {
    const code = encodeShareCode(p);
    const decoded = decodeShareCode(code);
    if (!decoded.ok) throw new Error(`fixture failed to decode: ${decoded.error}`);
    return { code, payload: decoded.payload };
  });
}

// ---- save file v1 ---------------------------------------------------------------------------

function saveV1(): SaveFile {
  const env = testEnv(FIXED_NOW - 100 * HOUR_MS, 7);
  const created = newCoop('Moon barn', env);
  if (!created.ok) throw new Error(created.error);
  // Let the starter egg hatch, then adopt a copy and an egg from another coop.
  env.advance(30 * HOUR_MS);
  let coop = tick(created.coop, env).coop;
  const friend = rollPet({
    id: 'f00dfeedcafe', speciesId: 2, seed: 77, now: FIXED_NOW - 50 * HOUR_MS,
    origin: hatchedIn('abcdef12', 'Mossy Hollow'), name: 'Biscuit',
  });
  const copy = adopt(coop, { kind: 'copy', pet: friend, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow' }, env);
  if (!copy.ok) throw new Error(copy.error);
  const eggPet = rollPet({
    id: 'e66e66e66e66', speciesId: 3, seed: 88, now: FIXED_NOW - 50 * HOUR_MS,
    origin: hatchedIn('abcdef12', 'Mossy Hollow'), name: 'Noodle',
  });
  const egg = adopt(copy.coop, {
    kind: 'egg', pet: eggPet, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow', eggId: '0e66e66e66e6',
  }, env);
  if (!egg.ok) throw new Error(egg.error);
  coop = egg.coop;
  if (Object.keys(coop.pets).length < 2 || !coop.eggs.some((e) => e.incubating)) throw new Error('save fixture lacks content');
  return { schema: 1, revision: 4, savedAt: FIXED_NOW, coop };
}

// ---- main -----------------------------------------------------------------------------------

writeFixture('tests/fixtures/sharecodes.v1.json', shareCodesV1());
writeFixture('tests/fixtures/save.v1.json', saveV1());
