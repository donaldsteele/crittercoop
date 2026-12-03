// Writes the frozen compatibility fixtures under tests/fixtures/. Run with `npm run fixtures`.
// Everything here is deterministic: fixed seeds, fixed IDs and fixed timestamps, never Date.now().
// Fixture files are committed and must not be regenerated once a format has shipped; add new
// sections (and new files) below instead of changing existing ones.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEARS, TRAITS, getSpecies } from '../src/data';
import { rollPet, shortIdOf } from '../src/core/generate';
import { adopt, newCoop, tick } from '../src/core/coop';
import { testEnv } from '../src/core/env';
import type { SaveFile } from '../src/store/save';
import { decodeAnyCode, decodeShareCode, encodeShareCode, encodeSparCode } from '../src/core/sharecode';
import type { Plan, SharePayload, SparPayload } from '../src/core/sharecode';
import { simulateSpar } from '../src/core/spar';
import type { SparResult } from '../src/core/spar';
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

// ---- spar sim v1 ----------------------------------------------------------------------------

interface SparFixture { name: string; codes: [string, string]; result: Omit<SparResult, 'a' | 'b'> }

const traitIds = (a: string, b: string): [number, number] => [a, b].map((k) => TRAITS.find((t) => t.key === k)!.id) as [number, number];
const fearIdOf = (k: string): number => FEARS.find((f) => f.key === k)!.id;

function sparV1(): SparFixture[] {
  const roll = (id: string, speciesId: number, seed: number, name: string, over: Partial<Pet> = {}, traits?: [string, string], fear?: string): Pet => {
    const pet = { ...rollPet({ id, speciesId, seed, now: FIXED_NOW - 72 * HOUR_MS, origin: hatchedIn('c0ffee01', 'Moon barn'), name }), ...over };
    if (traits) pet.genes = { ...pet.genes, traits: traitIds(...traits) };
    if (fear) pet.genes = { ...pet.genes, fear: fearIdOf(fear) };
    return pet;
  };
  /** `replyTo` is 0 for an opener, or the nonce of the code answered. It is not a sim input. */
  const spar = (pet: Pet, coopId: string, coopName: string, plan: Plan, nonce: number, replyTo = 0): SparPayload =>
    ({ pet, senderCoopId: coopId, senderCoopName: coopName, plan, nonce, simVersion: 1, replyTo });

  /** Encode both sides, decode them back and fight: exactly what two phones do. */
  const fight = (name: string, x: SparPayload, y: SparPayload): SparFixture & { full: SparResult } => {
    const codes: [string, string] = [encodeSparCode(x), encodeSparCode(y)];
    const [dx, dy] = codes.map((c) => {
      const d = decodeAnyCode(c);
      if (!d.ok || d.kind !== 'spar') throw new Error(`spar fixture failed to decode: ${name}`);
      return d.payload;
    }) as [SparPayload, SparPayload];
    const full = simulateSpar(dx, dy);
    const { a: _a, b: _b, ...result } = full;
    return { name, codes, result, full };
  };
  /** The first nonce from `start` (stepping by 2; the other side gets n + 1) whose fight satisfies `want`. */
  const search = (name: string, start: number, make: (n: number) => [SparPayload, SparPayload], want: (r: SparResult) => boolean): SparFixture => {
    for (let n = start; n < start + 20_000; n += 2) {
      const f = fight(name, ...make(n));
      if (want(f.full)) return { name: f.name, codes: f.codes, result: f.result };
    }
    throw new Error(`no nonce found for spar fixture ${name}`);
  };
  const strip = (f: SparFixture & { full?: SparResult }): SparFixture => ({ name: f.name, codes: f.codes, result: f.result });
  const has = (r: SparResult, key: string): boolean => r.log.some((b) => b.key === key);

  const fox = roll('a1b2c3d4e5f6', 1, 101, 'Pom Pom');
  const owl = roll('0a0b0c0d0e0f', 2, 202, 'Starry-Eyes', { stage: 'adult', stats: { brawn: 35, speed: 70, wits: 88, charm: 60 } }, ['brave', 'sneaky'], 'thunder');
  const axolotl = roll('ffeeddccbbaa', 3, 303, 'Wib', {}, ['clumsy', 'grumpy']);
  const dragon = roll('d4a90e11c0de', 4, 406, 'Little Bit', {
    stats: { brawn: 90, speed: 20, wits: 15, charm: 40 },
    lineage: [refOf(roll('1234567890ab', 4, 404, 'Ember')), refOf(roll('ba0987654321', 4, 405, 'Sir Hops'))],
  }, ['energetic', 'proud']);
  const slime = roll('5115e5115e51', 5, 505, 'Goo 9', {}, ['sleepy', 'dramatic'], 'ghosts');
  const moss = roll('600d5eed0001', 6, 607, 'Abcdefghijkl', { stats: { brawn: 10, speed: 10, wits: 55, charm: 100 } }, ['dreamy', 'playful'], 'water');

  return [
    strip(fight('plain opening', spar(fox, 'c0ffee01', 'Moon barn', ['pounce', 'guard', 'trick'], 0x00000001), spar(axolotl, '00000000', 'Q', ['trick', 'trick', 'guard'], 0xfffffffe))),
    strip(fight('equal nonces order by pet id', spar(owl, 'abcdef12', 'Mossy Hollow', ['trick', 'trick', 'trick'], 0x12345678), spar(fox, 'c0ffee01', 'Moon barn', ['guard', 'pounce', 'guard'], 0x12345678, 0x12345678))),
    search('critical and stand-off', 0x1000, (n) => [
      spar(dragon, 'ffffffff', 'The Dragon Den 7', ['pounce', 'pounce', 'pounce'], n),
      spar(moss, 'abcdef12', 'Abcdefghijklmnop', ['trick', 'trick', 'guard'], n + 1, n),
    ], (r) => has(r, 'score.critical') && has(r, 'score.standoff')),
    search('fear flinch', 0x2000, (n) => [
      spar(slime, '5eed5eed', 'Goo-Goo Garden', ['guard', 'trick', 'pounce'], n),
      spar(fox, 'c0ffee01', 'Moon barn', ['trick', 'guard', 'guard'], n + 1, n),
    ], (r) => has(r, 'moment.fear')),
    search('brave holds steady', 0x3000, (n) => [
      spar(owl, 'abcdef12', 'Mossy Hollow', ['pounce', 'trick', 'guard'], n),
      spar(dragon, 'ffffffff', 'The Dragon Den 7', ['pounce', 'guard', 'trick'], n + 1, n),
    ], (r) => has(r, 'moment.brave-steady')),
    search('clumsy trip', 0x4000, (n) => [
      spar(axolotl, '00000000', 'Q', ['pounce', 'pounce', 'pounce'], n),
      spar(owl, 'abcdef12', 'Mossy Hollow', ['guard', 'trick', 'pounce'], n + 1, n),
    ], (r) => has(r, 'moment.trip') && has(r, 'moment.grumpy')),
    search('doze and dramatic finale', 0x5000, (n) => [
      spar(slime, '5eed5eed', 'Goo-Goo Garden', ['trick', 'guard', 'trick'], n),
      spar(moss, 'abcdef12', 'Abcdefghijklmnop', ['guard', 'trick', 'trick'], n + 1, n),
    ], (r) => has(r, 'moment.doze') && r.finale && has(r, 'moment.dramatic')),
    search('finale tie-break', 0x6000, (n) => [
      spar(fox, 'c0ffee01', 'Moon barn', ['guard', 'guard', 'guard'], n),
      spar({ ...fox, id: 'a1b2c3d4e5f7', name: 'Pom Pom Two' }, 'c0ffee02', 'Sun barn', ['guard', 'guard', 'guard'], n + 1, n),
    ], (r) => has(r, 'finale.tie-break')),
  ];
}

// ---- main -----------------------------------------------------------------------------------

writeFixture('tests/fixtures/sharecodes.v1.json', shareCodesV1());
writeFixture('tests/fixtures/save.v1.json', saveV1());
/**
 * The spar sim must never change: when spar.v1.json already exists, every fight keeps its exact result
 * (only the codes may change, e.g. when replyTo was added before the first deploy).
 */
function sameSparResults(next: SparFixture[]): SparFixture[] {
  const path = resolve(ROOT, 'tests/fixtures/spar.v1.json');
  if (!existsSync(path)) return next;
  const old = JSON.parse(readFileSync(path, 'utf8')) as SparFixture[];
  if (old.length !== next.length) throw new Error(`spar.v1.json has ${old.length} fights, the new set ${next.length}`);
  next.forEach((f, i) => {
    const was = old[i]!;
    if (was.name !== f.name || !isDeepStrictEqual(was.result, f.result)) throw new Error(`spar fixture result changed: ${f.name}`);
  });
  console.log(`spar.v1.json: all ${next.length} results unchanged`);
  return next;
}

writeFixture('tests/fixtures/spar.v1.json', sameSparResults(sparV1()));
