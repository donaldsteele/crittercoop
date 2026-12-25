// Writes the compatibility fixtures under tests/fixtures/. Run with `npm run fixtures`.
// Everything here is deterministic: fixed seeds, fixed IDs and fixed timestamps, never Date.now().
// Every file here has shipped and is frozen: the *.v1.json files since v0.1.0, the *.m2.json to *.m6.json files
// since v0.2.0, save.m7.json since v0.7.0 and save.m8.json since v0.8.0, save.m9.json since v0.9.0, save.m11.json since v0.11.0, sharecodes.m12.json since v0.12.0, save.m13.json since v0.13.0 (built by hand from save.m12.json, not generated), sharecodes.m14.json and save.m14.json since v0.14.0 (save.m14.json is built from save.m13.json, not generated), save.m15.json (built from save.m14.json, not generated) and backup.m15.json since v0.15.0, and save.m16.json (built from save.m15.json, not generated) and backup.m16.json since v0.16.0, and save.m17.json (built from save.m16.json, not generated) and backup.m17.json since v0.17.0, and save.m18.json (built from save.m17.json, not generated) and backup.m18.json since v0.18.0, and save.m19.json (built from save.m18.json, not generated) and backup.m19.json since v0.19.0, and save.m20.json (built from save.m19.json, not generated) and backup.m20.json since v0.20.0, and save.m21.json (built from save.m20.json, not generated) and backup.m21.json since v0.21.0. writeFrozen only ever creates a file; it never rewrites one, and it
// logs `frozen, not rewritten` when a generator no longer reproduces its file (save.v1.json does this, which is known and harmless).
// Add new sections and new files below; never change an existing file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRIFT_TRAITS, FEARS, GAME_TUNING, TRAITS, TUNING, getSpecies } from '../src/data';
import { rollPet } from '../src/core/generate';
import { adopt, carePet, feedPet, movePet, newCoop, refOf, tick, withEntry } from '../src/core/coop';
import { collectGift, meadowVisit, tuckIn } from '../src/core/bondOps';
import { startSitter } from '../src/core/sitter';
import { wearTrinket } from '../src/core/trinketOps';
import { finishCook, finishGather, missingFor } from '../src/core/kitchen';
import { openEncounter } from '../src/core/expeditionPlan';
import { combinePets } from '../src/core/combine';
import { finishGame } from '../src/core/playOps';
import { trainCharm } from '../src/core/training';
import { chooseEncounter, markReportSeen, startExpedition, startSearch } from '../src/core/expeditionOps';
import { testEnv } from '../src/core/env';
import { driftSlot } from '../src/core/drift';
import { createRng } from '../src/core/rng';
import { goalsToday } from '../src/core/goals';
import { migrate } from '../src/store/save';
import type { SaveFile } from '../src/store/save';
import { exportBackup, parseBackup, rawBackupText } from '../src/store/backup';
import { makeFrames } from '../src/store/transfer';
import {
  decodeAnyCode, decodeGameNightCode, decodeGiftOrTeam, decodeShareCode, encodeEntryCode, encodeGiftCode, encodeShareCode, encodeTeamCode, encodeSparCode, encodeTrophyCode,
} from '../src/core/sharecode';
import type { EntryPayload, GiftPayload, Plan, TeamPayload, SharePayload, SparPayload, TrophyPayload } from '../src/core/sharecode';
import { simulateSpar } from '../src/core/spar';
import type { SparResult } from '../src/core/spar';
import type { CoopState, Egg, Expedition, OpResult, Origin, Pet, Rival } from '../src/core/types';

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

/**
 * Writes a fixture whose format has shipped. An existing file is never overwritten: identical content
 * logs `kept`, different content logs `frozen, not rewritten` and leaves the file alone.
 */
export function writeFrozen(relPath: string, data: unknown): void {
  const path = resolve(ROOT, relPath);
  if (existsSync(path)) {
    const same = readFileSync(path, 'utf8') === JSON.stringify(data, null, 2) + '\n';
    console.log(same ? `kept ${relPath}` : `frozen, not rewritten: ${relPath}`);
    return;
  }
  writeFixture(relPath, data);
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

function sparKit() {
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
  return { roll, spar, fight, search, strip, has };
}

function sparV1(): SparFixture[] {
  const { roll, spar, fight, search, strip, has } = sparKit();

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

// ---- M2 content: species 7-12 ---------------------------------------------------------------
// v0.1.0 does not know these species and must answer 'unknown-content' (tests/compat).

const NEW_SPECIES = [7, 8, 9, 10, 11, 12] as const;

function shareCodesM2(): { code: string; payload: SharePayload; newSpecies: boolean }[] {
  const home = hatchedIn('c0ffee02', 'Sun barn');
  const roll = (id: string, speciesId: number, seed: number, name?: string): Pet =>
    rollPet({ id, speciesId, seed, now: FIXED_NOW - 48 * HOUR_MS, origin: home, ...(name ? { name } : {}) });
  const hex = (sp: number, n: number): string => (0xa00000000000 + sp * 0x1000 + n).toString(16);
  const entries: { payload: SharePayload; newSpecies: boolean }[] = [];
  for (const sp of NEW_SPECIES) {
    entries.push({
      payload: { kind: 'copy', pet: roll(hex(sp, 1), sp, 700 + sp), senderCoopId: 'c0ffee02', senderCoopName: 'Sun barn' },
      newSpecies: true,
    });
    entries.push({
      payload: { kind: 'egg', pet: roll(hex(sp, 2), sp, 800 + sp, `Egg ${sp}`), senderCoopId: 'c0ffee02', senderCoopName: 'Sun barn', eggId: hex(sp, 3) },
      newSpecies: true,
    });
  }
  // Old species: v0.1.0 decodes these fine (the compat test's "ok" branch).
  entries.push({ payload: { kind: 'copy', pet: roll('c1c1c1c1c1c1', 2, 222, 'Plain Owl'), senderCoopId: 'c0ffee02', senderCoopName: 'Sun barn' }, newSpecies: false });
  entries.push({ payload: { kind: 'egg', pet: roll('c2c2c2c2c2c2', 3, 333, 'Plain Egg'), senderCoopId: 'c0ffee02', senderCoopName: 'Sun barn', eggId: 'c3c3c3c3c3c3' }, newSpecies: false });
  // An old-species pet whose lineage names a species-8 parent: v0.1.0 rejects it too.
  const parent = roll('b8b8b8b8b8b8', 8, 888, 'Bristle');
  const kit: Pet = { ...roll('b1b1b1b1b1b1', 1, 111, 'Half Hedge'), lineage: [refOf(parent)] };
  entries.push({ payload: { kind: 'copy', pet: kit, senderCoopId: 'c0ffee02', senderCoopName: 'Sun barn' }, newSpecies: true });

  return entries.map(({ payload, newSpecies }) => {
    const code = encodeShareCode(payload);
    const decoded = decodeShareCode(code);
    if (!decoded.ok) throw new Error(`fixture failed to decode: ${decoded.error}`);
    return { code, payload: decoded.payload, newSpecies };
  });
}

/** Four fights between new-species pets, so every code is unreadable to v0.1.0. */
function sparM2(): SparFixture[] {
  const { roll, spar, fight, strip } = sparKit();
  const redPanda = roll('a7a7a7a7a7a7', 7, 707, 'Rusty');
  const hedgehog = roll('a8a8a8a8a8a8', 8, 808, 'Bristle', {}, ['grumpy', 'proud'], 'water');
  const penguin = roll('a9a9a9a9a9a9', 9, 909, 'Waddle', { stats: { brawn: 30, speed: 60, wits: 70, charm: 40 } }, ['brave', 'clumsy']);
  const phoenix = roll('aaaaaaaaaaa1', 10, 1010, 'Cinder', { stage: 'adult' }, ['dramatic', 'energetic'], 'thunder');
  const jackalope = roll('aaaaaaaaaaa2', 11, 1111, 'Hopscotch', {}, ['sneaky', 'playful']);
  const griffin = roll('aaaaaaaaaaa3', 12, 1212, 'Gale', {
    stats: { brawn: 90, speed: 80, wits: 20, charm: 10 }, lineage: [refOf(redPanda), refOf(phoenix)],
  }, ['proud', 'sleepy'], 'ghosts');
  return [
    strip(fight('red panda v hedgehog', spar(redPanda, 'c0ffee02', 'Sun barn', ['pounce', 'guard', 'trick'], 0x2001), spar(hedgehog, 'c0ffee03', 'Moss barn', ['guard', 'guard', 'pounce'], 0x2002, 0x2001))),
    strip(fight('penguin v phoenix', spar(penguin, 'c0ffee04', 'Ice barn', ['trick', 'trick', 'guard'], 0x3001), spar(phoenix, 'c0ffee05', 'Ash barn', ['pounce', 'pounce', 'pounce'], 0x3002, 0x3001))),
    strip(fight('jackalope v griffin', spar(jackalope, 'c0ffee06', 'Hill barn', ['guard', 'trick', 'pounce'], 0x4001), spar(griffin, 'c0ffee07', 'Peak barn', ['pounce', 'trick', 'guard'], 0x4002, 0x4001))),
    strip(fight('equal nonces, new species', spar(griffin, 'c0ffee07', 'Peak barn', ['trick', 'guard', 'trick'], 0x5000), spar(redPanda, 'c0ffee02', 'Sun barn', ['guard', 'pounce', 'trick'], 0x5000))),
  ];
}

// ---- save file M2 ---------------------------------------------------------------------------

/** One try at the M2 save, driven by real ops with env seed `seed`; null unless the first trip found a trinket and an egg. */
function tryM2(seed: number): SaveFile | null {
  const env = testEnv(FIXED_NOW - 60 * HOUR_MS, seed);
  const created = newCoop('Sun barn', env);
  if (!created.ok) throw new Error(created.error);
  env.advance(TUNING.hatchMs);
  let coop: CoopState = tick(created.coop, env).coop;
  for (const [i, sp] of [[1, 2], [2, 3]] as const) {
    const friend = rollPet({
      id: `f00dfeedca0${i}`, speciesId: sp, seed: 70 + i, now: FIXED_NOW - 80 * HOUR_MS,
      origin: hatchedIn('abcdef12', 'Mossy Hollow'), name: i === 1 ? 'Biscuit' : 'Noodle',
    });
    const r = adopt(coop, { kind: 'copy', pet: friend, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow' }, env);
    if (!r.ok) throw new Error(r.error);
    coop = r.coop;
  }
  const [a, b, c] = Object.keys(coop.pets);
  if (!a || !b || !c) throw new Error('M2 save fixture needs three pets');

  // Pet a: a finished Mossy Woods trip, its report read. It must bring back a trinket and an egg.
  const trip = startExpedition(coop, a, 1, env);
  if (!trip.ok) return null;
  const away = trip.coop.pets[a]!.life.away!;
  if (away.loot.trinketId === undefined || away.loot.eggSpeciesId === undefined) return null;
  env.advance(away.endsAt - env.now() + 60_000);
  coop = tick(trip.coop, env).coop;
  const seen = markReportSeen(coop, coop.reports![0]!.id);
  if (!seen.ok) throw new Error(seen.error);
  coop = seen.coop;

  // Pet c heads for the Crystal Caves and pet b, which ran away, is being searched for: both still out at FIXED_NOW.
  env.advance(FIXED_NOW - HOUR_MS / 2 - env.now());
  const c0 = coop.pets[c]!;
  const rested = { ...c0.life, needs: { hunger: 100, fun: 100, energy: 100 }, updatedAt: env.now(), sleeping: false };
  coop = { ...coop, pets: { ...coop.pets, [c]: { ...c0, life: rested } } };
  const caves = startExpedition(coop, c, 2, env);
  if (!caves.ok) return null;
  coop = caves.coop;
  const b0 = coop.pets[b]!;
  coop = { ...coop, pets: { ...coop.pets, [b]: { ...b0, life: { ...b0.life, ranAwayAt: FIXED_NOW - HOUR_MS } } } };
  const search = startSearch(coop, b, env);
  if (!search.ok) throw new Error(search.error);
  coop = search.coop;
  if (coop.pets[c]!.life.away!.endsAt <= FIXED_NOW || coop.pets[b]!.life.away!.endsAt <= FIXED_NOW) return null;
  return { schema: 1, revision: 9, savedAt: FIXED_NOW, coop };
}

function saveM2(): SaveFile {
  for (let seed = 1; seed <= 5000; seed++) {
    const save = tryM2(seed);
    if (!save) continue;
    const { coop } = save;
    const complete =
      coop.runawayArmedAt !== undefined && (coop.reports ?? []).length === 1 && coop.reports![0]!.seen &&
      Object.keys(coop.trinkets ?? {}).length === 1 && coop.eggs.some((e) => e.foundIn !== undefined) &&
      Object.values(coop.pets).some((e) => e.life.away?.kind === 'explore') &&
      Object.values(coop.pets).some((e) => e.life.away?.kind === 'search' && e.life.ranAwayAt !== undefined);
    if (complete) return save;
  }
  throw new Error('no seed gives the M2 save fixture its content');
}

// ---- save file M3 ---------------------------------------------------------------------------

/** Three pets of species 1-6 (v0.1.0 reads them): trained twice, Charm 50 (the cap) with a full charm day, and never trained. */
function saveM3(): SaveFile {
  const env = testEnv(FIXED_NOW - 30 * HOUR_MS, 11);
  const created = newCoop('Sun barn', env);
  if (!created.ok) throw new Error(created.error);
  env.advance(TUNING.hatchMs);
  let coop: CoopState = tick(created.coop, env).coop;
  for (const [i, sp] of [[1, 2], [2, 3]] as const) {
    const friend = rollPet({
      // Distinct 8-hex prefixes, so the two friends' short ids differ.
      id: i === 1 ? 'b15c0170ca01' : 'd00d1e50ca02', speciesId: sp, seed: 90 + i, now: FIXED_NOW - 80 * HOUR_MS,
      origin: hatchedIn('abcdef12', 'Mossy Hollow'), name: i === 1 ? 'Biscuit' : 'Noodle',
    });
    const r = adopt(coop, { kind: 'copy', pet: friend, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow' }, env);
    if (!r.ok) throw new Error(r.error);
    coop = r.coop;
  }
  const [a, b, c] = Object.keys(coop.pets);
  if (!a || !b || !c) throw new Error('M3 save fixture needs three pets');
  env.advance(FIXED_NOW - 2 * HOUR_MS - env.now());

  // Pet a: Snack Catch then Match, both at the top tier, so Speed and Wits are trained.
  const g1 = finishGame(coop, a, { sessionId: 'a1a1a1a1a1a1', gameId: 1, score: 25, gaveUp: false }, env);
  if (!g1.ok) throw new Error(g1.error);
  env.advance(HOUR_MS);
  const g2 = finishGame(g1.coop, a, { sessionId: 'a2a2a2a2a2a2', gameId: 3, score: 64, gaveUp: false }, env);
  if (!g2.ok) throw new Error(g2.error);
  coop = g2.coop;

  // Pet b: Charm 48, then two Charm trainings, so Charm is at the cap of 50 and the day's Charm is full.
  const b0 = coop.pets[b]!;
  let eb = { ...b0, pet: { ...b0.pet, stats: { ...b0.pet.stats, charm: 48 } } };
  eb = trainCharm(eb, env.now()).entry;
  eb = trainCharm(eb, env.now()).entry;
  coop = { ...coop, pets: { ...coop.pets, [b]: eb } };

  // Pet c is left untouched: no train record.
  env.advance(FIXED_NOW - env.now());
  coop = tick(coop, env).coop;

  const { train: trainA } = coop.pets[a]!.life;
  const { train: trainB } = coop.pets[b]!.life;
  if (!trainA || trainA.points < 2 || trainA.last !== 'a2a2a2a2a2a2') throw new Error('M3 save fixture: pet a is not trained');
  if (coop.pets[b]!.pet.stats.charm !== 50 || trainB?.charm !== 2) throw new Error('M3 save fixture: pet b lacks Charm 50');
  if (coop.pets[c]!.life.train !== undefined) throw new Error('M3 save fixture: pet c has a train record');
  if (Object.values(coop.pets).some((e) => e.pet.genes.speciesId > 6)) throw new Error('M3 save fixture must use species 1-6 only');
  return { schema: 1, revision: 12, savedAt: FIXED_NOW, coop };
}

// ---- M4: adults and drifted traits ----------------------------------------------------------
// Species 1-6 only, so v0.1.0 reads every M4 code and save (tests/compat). Stage 'adult' and trait IDs 21
// (aloof) and 22 (clingy) are already part of share code v1.

/** Copy and egg codes of adults, two of them carrying a drifted trait. */
function shareCodesM4(): { code: string; payload: SharePayload }[] {
  const home = hatchedIn('c0ffee04', 'Elm barn');
  const roll = (id: string, speciesId: number, seed: number, name: string, over: Partial<Pet> = {}, traits?: [string, string]): Pet => {
    const pet: Pet = { ...rollPet({ id, speciesId, seed, now: FIXED_NOW - 200 * HOUR_MS, origin: home, name }), stage: 'adult', coopAgeMs: 150 * HOUR_MS, ...over };
    if (traits) pet.genes = { ...pet.genes, traits: traitIds(...traits) };
    return pet;
  };
  const fox = roll('a4a4a4a4a4a1', 1, 4101, 'Rusty', {}, ['aloof', 'brave']);
  const owl = roll('a4a4a4a4a4a2', 2, 4202, 'Hoot', { stats: { brawn: 50, speed: 50, wits: 50, charm: 50 } }, ['clingy', 'curious']);
  const axolotl = roll('a4a4a4a4a4a3', 3, 4303, 'Frill', {}, ['aloof', 'greedy']);
  const slime = roll('a4a4a4a4a4a5', 5, 4505, 'Blob', {
    lineage: [refOf(roll('a4a4a4a4a4b1', 5, 4506, 'Ooze')), refOf(roll('a4a4a4a4a4b2', 5, 4507, 'Gloop'))],
  });

  const payloads: SharePayload[] = [
    { kind: 'copy', pet: fox, senderCoopId: 'c0ffee04', senderCoopName: 'Elm barn' },
    { kind: 'copy', pet: owl, senderCoopId: 'c0ffee04', senderCoopName: 'Elm barn' },
    { kind: 'egg', pet: axolotl, senderCoopId: 'c0ffee04', senderCoopName: 'Elm barn', eggId: 'e4e4e4e4e4e4' },
    { kind: 'copy', pet: slime, senderCoopId: 'c0ffee04', senderCoopName: 'Elm barn' },
  ];
  return payloads.map((p) => {
    const code = encodeShareCode(p);
    const decoded = decodeShareCode(code);
    if (!decoded.ok) throw new Error(`fixture failed to decode: ${decoded.error}`);
    return { code, payload: decoded.payload };
  });
}

/** Aloof and clingy adults: no spar effect, so these pin that the sim ignores the drifted traits and the stage. */
function sparM4(): SparFixture[] {
  const { roll, spar, fight, strip } = sparKit();
  const aloof = roll('a4a4a4a4a4c1', 1, 4111, 'Rusty', { stage: 'adult', stats: { brawn: 42, speed: 50, wits: 30, charm: 18 } }, ['aloof', 'brave']);
  const clingy = roll('a4a4a4a4a4c2', 2, 4222, 'Hoot', { stage: 'adult', stats: { brawn: 50, speed: 50, wits: 50, charm: 50 } }, ['clingy', 'curious']);
  const baby = roll('a4a4a4a4a4c3', 3, 4333, 'Wib', {}, ['clumsy', 'grumpy']);
  return [
    strip(fight('aloof adult v clingy adult', spar(aloof, 'c0ffee04', 'Elm barn', ['pounce', 'guard', 'trick'], 0x7001), spar(clingy, 'c0ffee05', 'Ash barn', ['trick', 'pounce', 'guard'], 0x7002, 0x7001))),
    strip(fight('aloof adult v baby', spar(aloof, 'c0ffee04', 'Elm barn', ['guard', 'guard', 'pounce'], 0x7101), spar(baby, '00000000', 'Q', ['pounce', 'pounce', 'pounce'], 0x7102, 0x7101))),
    strip(fight('clingy adult rematch', spar(clingy, 'c0ffee05', 'Ash barn', ['guard', 'trick', 'trick'], 0x7201), spar(aloof, 'c0ffee04', 'Elm barn', ['trick', 'guard', 'pounce'], 0x7202, 0x7201))),
  ];
}

/**
 * One try at the M4 save with env seed `seed`. Pets a (the starter) and b (a copy) grow up the real way (`tick`,
 * Chow every 12 h) at 72 h of Coop time. Chow feeds only hunger, so Fun sits at 0 and every Coop day after that is
 * neglected: by FIXED_NOW three days have closed, and a must have drifted to Aloof through `tick` (a `drifted`
 * event) while b's rolls all missed. c is adopted late and stays a Baby with no record. Null if the rolls disagree.
 */
function tryM4(seed: number): SaveFile | null {
  const env = testEnv(FIXED_NOW - 150 * HOUR_MS, seed);
  const created = newCoop('Elm barn', env);
  if (!created.ok) throw new Error(created.error);
  env.advance(TUNING.hatchMs);
  let coop: CoopState = tick(created.coop, env).coop;
  const drifted: { petId: string; to: number }[] = [];
  const step = (): void => {
    const t = tick(coop, env);
    coop = t.coop;
    for (const e of t.events) if (e.type === 'drifted') drifted.push({ petId: e.petId, to: e.to });
  };
  const adoptFriend = (id: string, speciesId: number, petSeed: number, name: string): void => {
    const friend = rollPet({ id, speciesId, seed: petSeed, now: env.now(), origin: hatchedIn('abcdef12', 'Mossy Hollow'), name });
    const r = adopt(coop, { kind: 'copy', pet: friend, senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow' }, env);
    if (!r.ok) throw new Error(r.error);
    coop = r.coop;
  };
  adoptFriend('b4b4b4b4b4b1', 2, 94, 'Biscuit');
  const feedAll = (): void => {
    for (const id of Object.keys(coop.pets).sort()) {
      const r = feedPet(coop, id, 0, env);
      if (!r.ok) throw new Error(`M4 save fixture: feeding ${id} failed: ${r.error}`);
      coop = r.coop;
    }
  };
  feedAll();
  let adoptedC = false;
  while (env.now() + 12 * HOUR_MS <= FIXED_NOW) {
    env.advance(12 * HOUR_MS);
    step();
    if (!adoptedC && env.now() >= FIXED_NOW - 40 * HOUR_MS) {
      adoptFriend('c4c4c4c4c4c1', 3, 95, 'Noodle');
      adoptedC = true;
    }
    feedAll();
  }
  env.advance(FIXED_NOW - env.now());
  step();

  const ids = Object.keys(coop.pets);
  const a = ids.find((id) => !id.startsWith('b4') && !id.startsWith('c4'));
  if (!a || ids.length !== 3) throw new Error('M4 save fixture needs three pets');
  if (drifted.length !== 1 || drifted[0]!.petId !== a || drifted[0]!.to !== DRIFT_TRAITS.aloof.id) return null;
  return { schema: 1, revision: 20, savedAt: FIXED_NOW, coop };
}

function saveM4(): SaveFile {
  let save: SaveFile | null = null;
  for (let seed = 1; seed <= 500 && !save; seed++) save = tryM4(seed);
  if (!save) throw new Error('no seed drifts pet a (and only a) to Aloof for the M4 save fixture');
  let { coop } = save;
  const b = 'b4b4b4b4b4b1';
  const c = 'c4c4c4c4c4c1';
  const a = Object.keys(coop.pets).find((id) => id !== b && id !== c)!;
  for (const id of [a, b]) {
    const e = coop.pets[id]!;
    if (e.pet.stage !== 'adult' || !e.life.drift) throw new Error(`M4 save fixture: ${id} is not an Adult with a drift record`);
  }
  if (!coop.pets[a]!.pet.genes.traits.includes(DRIFT_TRAITS.aloof.id) || coop.pets[a]!.life.drift!.lastDriftAt === undefined) {
    throw new Error('M4 save fixture: pet a did not drift to Aloof');
  }

  // Pet b is hand-set Clingy: a clingy drift needs two pampered days (8 pampers each, no neglect), which Chow-only
  // care cannot give. Its state is one settleDrift could leave after a clingy drift at the close of the last Coop
  // day: the trait replaced in place (driftSlot), lastDriftAt at that day's end (= windowStart), both streaks
  // cleared, and its last pamper an hour before that day closed (Coop and wall time run together in the Coop).
  const eb = coop.pets[b]!;
  const db = eb.life.drift!;
  if (eb.pet.genes.traits.includes(DRIFT_TRAITS.clingy.id) || db.lastDriftAt !== undefined) {
    throw new Error('M4 save fixture: pet b must not have drifted');
  }
  const traits: [number, number] = [eb.pet.genes.traits[0], eb.pet.genes.traits[1]];
  const slot = driftSlot(traits, 'clingy', createRng(1));
  traits[slot] = DRIFT_TRAITS.clingy.id;
  const dayClosedAt = FIXED_NOW - (eb.pet.coopAgeMs - db.windowStart);
  coop = withEntry(coop, {
    pet: { ...eb.pet, genes: { ...eb.pet.genes, traits } },
    life: { ...eb.life, drift: { ...db, neglectDays: 0, pamperDays: 0, lastDriftAt: db.windowStart, lastPamperAt: dayClosedAt - HOUR_MS } },
  });

  if (Object.values(coop.pets).some((e) => e.life.ranAwayAt !== undefined)) throw new Error('M4 save fixture: a pet ran away');
  if (coop.pets[c]!.pet.stage !== 'baby' || 'drift' in coop.pets[c]!.life) throw new Error('M4 save fixture: pet c must be a Baby with no record');
  if (Object.values(coop.pets).some((e) => e.pet.genes.speciesId > 6)) throw new Error('M4 save fixture must use species 1-6 only');
  return { ...save, coop };
}

// ---- M5: hybrids and two-parent pets --------------------------------------------------------
// Every hybrid and every two-parent pet here is laid by a real `combinePets` and hatched by a real `tick`.
// v0.1.0 must answer 'unknown-content' for a hybrid (species 13-20) and for any pet whose lineage names one, and
// must decode a blended child of two old-species parents exactly (tests/compat).

const LAB = { senderCoopId: 'abcdef12', senderCoopName: 'Mossy Hollow' } as const;

/** An adult rolled for an M5 fixture. Stage and Coop age are hand-set: a state every pet reaches by growing up. */
function m5Adult(id: string, speciesId: number, seed: number, name: string): Pet {
  return {
    ...rollPet({ id, speciesId, seed, now: FIXED_NOW - 200 * HOUR_MS, origin: hatchedIn('abcdef12', 'Mossy Hollow'), name }),
    stage: 'adult',
    coopAgeMs: 150 * HOUR_MS,
  };
}

/**
 * The real way to a two-parent pet: a fresh coop (env seed `envSeed`) adopts copies of adults `a` and `b`,
 * combines them (`a` first) and ticks until the egg hatches. Returns the hatchling and the coop it hatched in.
 */
function hatchCombined(a: Pet, b: Pet, envSeed: number): { pet: Pet; coop: CoopState } {
  const env = testEnv(FIXED_NOW - 100 * HOUR_MS, envSeed);
  const created = newCoop('Lab barn', env);
  if (!created.ok) throw new Error(created.error);
  let coop = created.coop;
  for (const p of [a, b]) {
    const r = adopt(coop, { kind: 'copy', pet: p, ...LAB }, env);
    if (!r.ok) throw new Error(r.error);
    coop = r.coop;
  }
  const laid = combinePets(coop, a.id, b.id, env);
  if (!laid.ok) throw new Error(`M5 fixture: combine refused: ${laid.error}`);
  env.advance(TUNING.hatchMs);
  const hatched = tick(laid.coop, env).coop;
  if (hatched.eggs.some((e) => e.id === laid.eggId)) throw new Error('M5 fixture: the combined egg did not hatch');
  // A new id only: a hatchling whose id clashed with a pet already there would have replaced it.
  const pet = Object.values(hatched.pets).map((e) => e.pet).find((p) => !laid.coop.pets[p.id] && p.lineage.length === 2);
  if (!pet) throw new Error('M5 fixture: no two-parent hatchling');
  return { pet, coop: hatched };
}

/** The first env seed from `start` whose combine of `a` and `b` hatches a pet of `speciesId`. */
function hatchSpecies(a: Pet, b: Pet, speciesId: number, start: number): { pet: Pet; coop: CoopState } {
  for (let seed = start; seed < start + 500; seed++) {
    const r = hatchCombined(a, b, seed);
    if (r.pet.genes.speciesId === speciesId) return r;
  }
  throw new Error(`M5 fixture: no seed hatches species ${speciesId}`);
}

/** As a hatchling grows up: stage adult, Coop age past the 72 h mark. Everything else stays as hatched. */
const grown = (p: Pet): Pet => ({ ...p, stage: 'adult', coopAgeMs: 80 * HOUR_MS });

function m5Pets() {
  const fox = m5Adult('5f0c5f0c0001', 1, 5101, 'Sorrel');
  const owl = m5Adult('5ea15ea10002', 2, 5202, 'Hoot');
  const axolotl = m5Adult('5a0a5a0a0003', 3, 5303, 'Frill');
  const dragon = m5Adult('5d4a5d4a0004', 4, 5404, 'Ember');
  const mossling = m5Adult('5e055e050006', 6, 5606, 'Fennel');
  const phoenix = m5Adult('5f1e5f1e0010', 10, 5110, 'Cinder');

  const emberfox = hatchCombined(fox, phoenix, 1); // recipe 1: always an Emberfox
  const wyrmlotl = hatchCombined(axolotl, dragon, 2); // recipe 2: always a Wyrmlotl
  // Recipe 8: always a Bogalotl. The seed is searched so the hatchling's traits are [X, brave], with X a trait an
  // aloof drift replaces first (brave is not on that list), so one real drift makes it [aloof, brave].
  const bogalotl = hatchBraveBogalotl(axolotl, mossling);
  const blendedFox = hatchSpecies(fox, owl, 1, 100); // no recipe: a fox or an owl, by the egg id
  const hybridChild = hatchSpecies(fox, grown(emberfox.pet), 1, 200); // a fox with an Emberfox parent
  for (const [name, r, sp] of [['Emberfox', emberfox, 13], ['Wyrmlotl', wyrmlotl, 14], ['Bogalotl', bogalotl, 20]] as const) {
    if (r.pet.genes.speciesId !== sp) throw new Error(`M5 fixture: the ${name} recipe hatched species ${r.pet.genes.speciesId}`);
  }
  return { fox, owl, emberfox, wyrmlotl, bogalotl, blendedFox, hybridChild };
}

/** The first env seed from 300 whose axolotl x mossling Bogalotl hatches [X, brave], X on aloof's replace list. */
function hatchBraveBogalotl(axolotl: Pet, mossling: Pet): { pet: Pet; coop: CoopState } {
  const brave = traitIds('brave', 'brave')[0];
  for (let seed = 300; seed < 2300; seed++) {
    const r = hatchCombined(axolotl, mossling, seed);
    const [first, second] = r.pet.genes.traits;
    const key = TRAITS.find((t) => t.id === first)?.key;
    if (second === brave && key !== undefined && DRIFT_TRAITS.aloof.replaces.includes(key)) return r;
  }
  throw new Error('M5 fixture: no seed hatches a Bogalotl with traits [X, brave]');
}

/** A grown pet after one aloof drift, applied as settleDrift does: driftSlot picks the slot, aloof replaces it. */
function driftedAloof(p: Pet): Pet {
  const traits: [number, number] = [p.genes.traits[0], p.genes.traits[1]];
  traits[driftSlot(traits, 'aloof', createRng(1))] = DRIFT_TRAITS.aloof.id;
  return { ...p, genes: { ...p.genes, traits } };
}

const hasNewSpecies = (pet: Pet): boolean => [pet.genes.speciesId, ...pet.lineage.map((p) => p.speciesId)].some((id) => id > 6);

function shareCodesM5(): { code: string; payload: SharePayload; newSpecies: boolean }[] {
  const { emberfox, wyrmlotl, bogalotl, blendedFox, hybridChild } = m5Pets();
  const from = (coop: CoopState) => ({ senderCoopId: coop.coopId, senderCoopName: coop.coopName });
  // The grown Bogalotl drifts to aloof once (M4): its first trait is on aloof's replace list, so driftSlot always
  // picks slot 0 (the rng is never drawn) and the traits become [aloof, brave].
  const bogaAloof = driftedAloof(grown(bogalotl.pet));
  if (bogaAloof.genes.traits.join() !== traitIds('aloof', 'brave').join()) throw new Error('M5 fixture: the Bogalotl is not [aloof, brave]');
  const entries: { payload: SharePayload; newSpecies: boolean }[] = [
    { payload: { kind: 'copy', pet: emberfox.pet, ...from(emberfox.coop) }, newSpecies: true },
    { payload: { kind: 'egg', pet: grown(wyrmlotl.pet), ...from(wyrmlotl.coop), eggId: 'e5e5e5e5e5e1' }, newSpecies: true },
    { payload: { kind: 'copy', pet: blendedFox.pet, ...from(blendedFox.coop) }, newSpecies: false },
    { payload: { kind: 'copy', pet: hybridChild.pet, ...from(hybridChild.coop) }, newSpecies: true },
    { payload: { kind: 'copy', pet: bogaAloof, ...from(bogalotl.coop) }, newSpecies: true },
  ];
  return entries.map(({ payload, newSpecies }) => {
    if (hasNewSpecies(payload.pet) !== newSpecies) throw new Error(`M5 fixture: newSpecies is wrong for ${payload.pet.name}`);
    const code = encodeShareCode(payload);
    const decoded = decodeShareCode(code);
    if (!decoded.ok) throw new Error(`fixture failed to decode: ${decoded.error}`);
    return { code, payload: decoded.payload, newSpecies };
  });
}

/** A hybrid fight v0.1.0 can't read, and a fight of a blended two-parent fox (species 1-6 only) it must replay. */
function sparM5(): SparFixture[] {
  const { roll, spar, fight, strip } = sparKit();
  const { emberfox, blendedFox } = m5Pets();
  const fox = roll('a5a5a5a5a5c1', 1, 5111, 'Rusty', { stage: 'adult', stats: { brawn: 45, speed: 50, wits: 35, charm: 20 } }, ['brave', 'curious']);
  const owl = roll('a5a5a5a5a5c2', 2, 5222, 'Hoot', {}, ['sneaky', 'sleepy'], 'thunder');
  const two = blendedFox.pet;
  if (hasNewSpecies(two) || two.lineage.length !== 2) throw new Error('M5 spar fixture: the blended fox must have two old-species parents');
  return [
    strip(fight('emberfox adult v fox adult', spar(grown(emberfox.pet), 'c0ffee05', 'Ash barn', ['pounce', 'trick', 'guard'], 0x8001), spar(fox, 'c0ffee04', 'Elm barn', ['guard', 'pounce', 'trick'], 0x8002, 0x8001))),
    strip(fight('two-parent fox v owl', spar(two, 'c0ffee06', 'Hill barn', ['trick', 'guard', 'pounce'], 0x8101), spar(owl, 'c0ffee07', 'Peak barn', ['pounce', 'pounce', 'guard'], 0x8102, 0x8101))),
  ];
}

// ---- save file M5 ---------------------------------------------------------------------------

/**
 * The M5 save, for Task 9's e2e, built from FIXED_NOW with real ops only (`adopt`, `tick`, `movePet`, `feedPet`,
 * `combinePets`); `savedAt` is where the build ends. Adult pets arrive as friends' copies (`m5Adult`).
 * - savedAt - 24 h: a dragon and a second axolotl combine and find recipe 2; their Wyrmlotl hatches and all three
 *   go to the Meadow with the starter.
 * - savedAt - 65 min: the fox (pa), the phoenix (pb), the owl and the axolotl arrive, filling the Coop, and two
 *   friends' eggs fill both incubators.
 * - savedAt - 1 h: the owl and the axolotl combine; with both incubators busy their egg waits in the basket.
 * - savedAt - 2 min: the app opens again. Both friends' eggs hatch (to the Meadow, the Coop being full), the
 *   owl x axolotl egg starts incubating (hatchAt = savedAt + 8 min) and the axolotl goes to the Meadow.
 */
function saveM5(): SaveFile {
  const env = testEnv(FIXED_NOW, 5);
  const created = newCoop('Oak barn', env);
  if (!created.ok) throw new Error(created.error);
  const savedAt = FIXED_NOW + 26 * HOUR_MS;
  let coop: CoopState = created.coop;
  const must = <T>(r: OpResult<T>, what: string): OpResult<T> & { ok: true } => {
    if (!r.ok) throw new Error(`M5 save fixture: ${what}: ${r.error}`);
    return r;
  };
  const at = (t: number): void => {
    if (t < env.now()) throw new Error('M5 save fixture: time runs backwards');
    env.advance(t - env.now());
    coop = tick(coop, env).coop;
  };
  const adoptAdult = (pet: Pet): void => { coop = must(adopt(coop, { kind: 'copy', pet, ...LAB }, env), `adopting ${pet.name}`).coop; };
  const toMeadow = (id: string): void => { coop = must(movePet(coop, id, 'meadow', env), `moving ${id}`).coop; };

  // The starter hatches, then (24 h before the save) a dragon and an axolotl find recipe 2.
  at(FIXED_NOW + TUNING.hatchMs);
  const dragon = m5Adult('5d4a5d4a0104', 4, 5414, 'Ember');
  const axolotl2 = m5Adult('5b0b5b0b0103', 3, 5313, 'Wib');
  adoptAdult(dragon);
  adoptAdult(axolotl2);
  at(savedAt - 86_400_000);
  const found = must(combinePets(coop, dragon.id, axolotl2.id, env), 'axolotl x dragon');
  if (found.recipeId !== 2 || !found.firstFind) throw new Error('M5 save fixture: axolotl x dragon did not find recipe 2');
  coop = found.coop;
  at(env.now() + TUNING.hatchMs);
  for (const id of Object.keys(coop.pets).sort()) toMeadow(id);

  // The four Coop adults and two friends' eggs arrive; an hour before the save the owl and the axolotl combine.
  at(savedAt - 65 * 60_000);
  const fox = m5Adult('5f0c5f0c0101', 1, 5121, 'Sorrel');
  const phoenix = m5Adult('5f1e5f1e0110', 10, 5131, 'Cinder');
  const owl = m5Adult('5ea15ea10102', 2, 5212, 'Hoot');
  const axolotl = m5Adult('5a0a5a0a0103', 3, 5323, 'Frill');
  for (const p of [fox, phoenix, owl, axolotl]) adoptAdult(p);
  for (const [eggId, sp, seed] of [['e5e5e5e5e501', 5, 5505], ['e5e5e5e5e502', 6, 5616]] as const) {
    const pet = rollPet({ id: `${eggId.slice(0, 10)}aa`, speciesId: sp, seed, now: env.now(), origin: hatchedIn('abcdef12', 'Mossy Hollow') });
    coop = must(adopt(coop, { kind: 'egg', pet, ...LAB, eggId }, env), `adopting egg ${eggId}`).coop;
  }
  at(savedAt - HOUR_MS);
  const laid = must(combinePets(coop, owl.id, axolotl.id, env), 'owl x axolotl');
  if (laid.placed !== 'basket') throw new Error('M5 save fixture: the owl x axolotl egg should wait in the basket');
  coop = laid.coop;

  // The app opens again two minutes before the save.
  at(savedAt - 2 * 60_000);
  toMeadow(axolotl.id);
  for (const id of [fox.id, phoenix.id]) coop = must(feedPet(coop, id, 0, env), `feeding ${id}`).coop;
  at(savedAt);

  // Checked like saveM4: the state Task 9's e2e relies on.
  const inCoop = Object.values(coop.pets).filter((e) => e.life.place === 'coop');
  const ids = inCoop.map((e) => e.pet.id).sort();
  if (ids.join() !== [fox.id, phoenix.id, owl.id].sort().join()) throw new Error(`M5 save fixture: the Coop holds ${ids.join()}`);
  for (const id of [fox.id, phoenix.id]) {
    const e = coop.pets[id]!;
    if (e.pet.stage !== 'adult' || e.life.combinedAt !== undefined || e.life.sleeping || e.life.needs.energy < 60) {
      throw new Error(`M5 save fixture: ${id} is not ready to combine`);
    }
  }
  const combinedAt = savedAt - HOUR_MS;
  if (coop.pets[owl.id]!.life.combinedAt !== combinedAt || coop.pets[axolotl.id]!.life.combinedAt !== combinedAt) {
    throw new Error('M5 save fixture: the owl and the axolotl did not combine an hour before the save');
  }
  if (coop.pets[axolotl.id]!.life.place !== 'meadow') throw new Error('M5 save fixture: the axolotl is not in the Meadow');
  const egg = coop.eggs.find((e) => e.id === laid.eggId);
  if (!egg || !egg.incubating || egg.hatchAt === undefined || egg.hatchAt <= savedAt || egg.hatchAt > savedAt + 9 * 60_000) {
    throw new Error('M5 save fixture: the owl x axolotl egg is not incubating, due within 9 minutes');
  }
  if (egg.parents.map((p) => p.ref.shortId).join() !== [owl, axolotl].map((p) => refOf(p).shortId).join()) {
    throw new Error('M5 save fixture: the egg does not name the owl and the axolotl');
  }
  if (JSON.stringify(coop.recipes) !== JSON.stringify({ 2: savedAt - 86_400_000 })) throw new Error('M5 save fixture: recipes');
  if (Object.values(coop.pets).some((e) => e.life.ranAwayAt !== undefined)) throw new Error('M5 save fixture: a pet ran away');
  return { schema: 1, revision: 30, savedAt, coop };
}

// ---- backups (M6) ---------------------------------------------------------------------------

export type BackupFixture = { name: string; schema: 1 | 2; text: string };

/**
 * Backup files of the frozen saves, plus M4 or M2 with one piece of content v0.1.0 doesn't know. A backup of a coop
 * v0.1.0 can't read says schema 2, which v0.1.0 refuses as newer; one it can read says schema 1 and restores there.
 * Reads the frozen JSON files from disk, so it builds on exactly what shipped.
 */
function backupsM6(): BackupFixture[] {
  const read = <T>(name: string): T => JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures', name), 'utf8')) as T;
  const v1 = read<SaveFile>('save.v1.json');
  const m2 = read<SaveFile>('save.m2.json');
  const m3 = read<SaveFile>('save.m3.json');
  const m4 = read<SaveFile>('save.m4.json');
  const m5 = read<SaveFile>('save.m5.json');
  const shares = (name: string) => read<{ code: string; payload: SharePayload }[]>(name);
  const withCoop = (base: SaveFile, change: (c: CoopState) => CoopState): SaveFile => ({ ...base, coop: change(structuredClone(base.coop)) });
  const home = (c: CoopState): Origin => hatchedIn(c.coopId, c.coopName);
  const m4Pets = Object.values(m4.coop.pets);
  const egg = (c: CoopState, over: Partial<Egg>): Egg => ({
    id: 'e6e6e6e6e6e6', speciesId: 1, parents: [], hatchSeed: 6006, origin: home(c), incubating: false,
    arrivedAt: m4.savedAt - HOUR_MS, ...over,
  });
  const rivalFrom = (code: string, lastAt: number): Rival => {
    const d = decodeAnyCode(code);
    if (!d.ok) throw new Error('M6 backup fixture: a rival code does not decode');
    const pet = d.payload.pet;
    return { code, petId: pet.id, name: pet.name, speciesId: pet.genes.speciesId, coopName: d.payload.senderCoopName, lastAt, w: 1, l: 2 };
  };
  const twig = shares('sharecodes.m2.json').find((f) => f.payload.pet.name === 'Twig' && f.payload.pet.genes.speciesId === 9);
  // A fox whose lineage holds an Emberfox (13): its own species is v0.1.0's, only the snapshot's lineage is new.
  const bean = shares('sharecodes.m5.json').find((f) => f.payload.pet.name === 'Bean' && f.payload.pet.genes.speciesId === 1);
  if (!twig || !bean || !bean.payload.pet.lineage.some((p) => p.speciesId === 13)) throw new Error('M6 backup fixture: rival codes');

  const cases: { name: string; schema: 1 | 2; save: SaveFile }[] = [
    { name: 'v1 coop', schema: 1, save: v1 },
    { name: 'M2 coop (species 1-3)', schema: 1, save: m2 },
    { name: 'M3 coop', schema: 1, save: m3 },
    { name: 'M4 coop (adults, drift)', schema: 1, save: m4 },
    { name: 'M5 coop (phoenix, Wyrmlotl)', schema: 2, save: m5 },
    {
      name: 'only a pet is new (M2 + a species-7 pet)', schema: 2,
      save: withCoop(m2, (c) => {
        const life = structuredClone(Object.values(c.pets)[0]!.life);
        const pet = rollPet({ id: '7e7e7e7e7e7e', speciesId: 7, seed: 707, now: m2.savedAt - 2 * HOUR_MS, origin: home(c), name: 'Kiwi' });
        return withEntry(c, { pet, life });
      }),
    },
    {
      name: 'only a registry entry is new', schema: 2,
      save: withCoop(m4, (c) => ({ ...c, registry: { ...c.registry, feedf00d: { shortId: 'feedf00d', name: 'Umber', speciesId: 14, parents: [] } } })),
    },
    { name: 'only a basket egg is new', schema: 2, save: withCoop(m4, (c) => ({ ...c, eggs: [...c.eggs, egg(c, { speciesId: 8 })] })) },
    {
      name: "only an egg parent's lineage is new", schema: 2,
      save: withCoop(m4, (c) => ({
        ...c,
        eggs: [...c.eggs, egg(c, { parents: [{ genes: structuredClone(m4Pets[0]!.pet.genes), ref: { shortId: 'c1dec1de', speciesId: 13, name: 'Cinder' } }] })],
      })),
    },
    { name: 'only a rival is new', schema: 2, save: withCoop(m4, (c) => ({ ...c, rivals: [rivalFrom(twig.code, m4.savedAt - HOUR_MS)] })) },
    {
      name: "only a rival's code snapshot is new", schema: 2,
      save: withCoop(m4, (c) => ({ ...c, rivals: [rivalFrom(bean.code, m4.savedAt - HOUR_MS)] })),
    },
  ];
  return cases.map(({ name, schema, save }) => {
    const text = exportBackup(save);
    const said = (JSON.parse(text) as { schema: unknown }).schema;
    if (said !== schema) throw new Error(`M6 backup fixture: "${name}" says schema ${String(said)}, expected ${schema}`);
    if (!parseBackup(text).ok) throw new Error(`M6 backup fixture: "${name}" does not parse back`);
    return { name, schema, text };
  });
}

/**
 * More M6 backup rows, added after backups.m6.json was frozen. `parses` says whether this app restores the text.
 * - "Download my save" of a stored save this app's migrate refuses (a broken reports list, which v0.1.0 ignores):
 *   M5's says schema 2, so v0.1.0 refuses it as newer; M4's holds only v0.1.0 content and keeps schema 1.
 * - A coop with a two-parent (combine) egg of species 1-6 says schema 2: v0.1.0 would hatch it from one parent.
 */
function backupsMoreM6(): (BackupFixture & { parses: boolean })[] {
  const read = (name: string): SaveFile => JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures', name), 'utf8')) as SaveFile;
  const m4 = read('save.m4.json');
  const m5 = read('save.m5.json');
  const brokenReports = (save: SaveFile): unknown => ({ ...save, coop: { ...structuredClone(save.coop), reports: 'oops' } });
  const [a, , b] = Object.values(m4.coop.pets).map((e) => e.pet);
  if (!a || !b || a.genes.speciesId > 6 || b.genes.speciesId > 6) throw new Error('M6 more backups: M4 parents');
  const combineEgg: Egg = {
    id: 'e7e7e7e7e7e7', speciesId: a.genes.speciesId, hatchSeed: 7007, origin: hatchedIn(m4.coop.coopId, m4.coop.coopName),
    incubating: false, arrivedAt: m4.savedAt - HOUR_MS,
    parents: [a, b].map((p) => ({ genes: structuredClone(p.genes), ref: refOf(p) })),
  };
  const withCombineEgg: SaveFile = { ...m4, coop: { ...structuredClone(m4.coop), eggs: [combineEgg] } };

  const rows: { name: string; schema: 1 | 2; parses: boolean; text: string }[] = [
    { name: 'download of an M5 save with a broken reports list', schema: 2, parses: false, text: rawBackupText(brokenReports(m5)) },
    { name: 'download of an M4 save with a broken reports list', schema: 1, parses: false, text: rawBackupText(brokenReports(m4)) },
    { name: 'only a combine egg is new (two parents, species 1-6)', schema: 2, parses: true, text: exportBackup(withCombineEgg) },
  ];
  for (const r of rows) {
    const said = (JSON.parse(r.text) as { schema: unknown }).schema;
    if (said !== r.schema) throw new Error(`M6 more backups: "${r.name}" says schema ${String(said)}, expected ${r.schema}`);
    if (parseBackup(r.text).ok !== r.parses) throw new Error(`M6 more backups: "${r.name}" parses is not ${r.parses}`);
  }
  return rows;
}

// ---- save file M7 (v0.7.0 Bond) -------------------------------------------------------------

const DAY_MS = 86_400_000;
const SHORE = 4; // Sunken Shore: three encounters, 45 minutes

/**
 * One attempt at the M7 save from env seed `seed`, with real ops only; null when this seed's trip doesn't have the
 * shape the fixture needs (no fear at the first two encounters, and a third one to leave open).
 * - Days 1 to 4: Rowan (fox) rests in the Meadow and gets all three visits each day: Bond 24.
 * - Day 5: a Berry Patch round and a Stir make Berry Tarts; Rowan gets a pat (Bond 26, Close, so the trip has a
 *   Bond line) and comes home, Hush (owl) is put to bed and tucked in, and Rowan sets off for Sunken Shore.
 *   Encounter 0 is answered with its stat, encounter 1 with a Berry Tart, and the save is taken 1 s into
 *   encounter 2's window, which is still open.
 */
function tryM7(seed: number): SaveFile | null {
  const env = testEnv(FIXED_NOW, seed);
  const created = newCoop('Willow barn', env);
  if (!created.ok) throw new Error(created.error);
  let coop: CoopState = created.coop;
  const must = <T>(r: OpResult<T>, what: string): OpResult<T> & { ok: true } => {
    if (!r.ok) throw new Error(`M7 save fixture: ${what}: ${r.error}`);
    return r;
  };
  const at = (t: number): void => {
    if (t < env.now()) throw new Error('M7 save fixture: time runs backwards');
    env.advance(t - env.now());
    coop = tick(coop, env).coop;
  };
  const move = (id: string, place: 'coop' | 'meadow'): void => { coop = must(movePet(coop, id, place, env), `moving ${id}`).coop; };

  at(FIXED_NOW + TUNING.hatchMs);
  const starter = Object.keys(coop.pets)[0]!;
  const rowan = m5Adult('7f0c7f0c0001', 1, 7101, 'Rowan');
  const hush = m5Adult('7ea17ea10002', 2, 7202, 'Hush');
  for (const p of [rowan, hush]) coop = must(adopt(coop, { kind: 'copy', pet: p, ...LAB }, env), `adopting ${p.name}`).coop;
  // Everyone waits in the Meadow, where time stands still, so nobody runs away over the days.
  for (const id of [starter, rowan.id, hush.id]) move(id, 'meadow');
  for (let day = 1; day <= 4; day++) {
    at(FIXED_NOW + day * DAY_MS);
    for (const action of ['pat', 'brush', 'ball'] as const) coop = must(meadowVisit(coop, rowan.id, action, env), `visit ${action}`).coop;
  }

  const dayFive = FIXED_NOW + 5 * DAY_MS;
  at(dayFive);
  const gathered = must(finishGather(coop, { sessionId: 'm7-gather', game: 'berry-patch', score: 12 }, 7001, env.now()), 'gathering');
  coop = gathered.coop;
  if (Object.keys(missingFor(coop, 1)).length > 0) return null;
  coop = must(finishCook(coop, 1, { sessionId: 'm7-stir', game: 'stir', score: 31 }, env.now()), 'cooking').coop;
  coop = must(meadowVisit(coop, rowan.id, 'pat', env), 'visit pat').coop;
  move(rowan.id, 'coop');
  move(hush.id, 'coop');
  coop = must(carePet(coop, hush.id, 'rest', env), 'putting Hush to bed').coop;
  coop = must(tuckIn(coop, hush.id, env), 'tucking Hush in').coop;
  coop = must(startExpedition(coop, rowan.id, SHORE, env), 'setting off').coop;

  const trip = (): Expedition => coop.pets[rowan.id]!.life.away!;
  const plan = trip();
  const encs = plan.encounters!;
  if (encs.length < 3 || encs[0]!.fear || encs[1]!.fear) return null;
  at(plan.startedAt + encs[0]!.at + 1000);
  coop = must(chooseEncounter(coop, rowan.id, 0, { kind: 'stat', stat: encs[0]!.stat }, env), 'choosing a stat').coop;
  at(plan.startedAt + encs[1]!.at + 1000);
  coop = must(chooseEncounter(coop, rowan.id, 1, { kind: 'treat', dishId: 1 }, env), 'tossing a treat').coop;
  const savedAt = plan.startedAt + encs[2]!.at + 1000;
  at(savedAt);

  // Checked like saveM5: the state the M7 tests rely on.
  const now = trip().encounters!;
  if (now[0]!.chosen?.kind !== 'stat' || now[1]!.chosen?.kind !== 'treat' || now[2]!.result !== undefined) {
    throw new Error('M7 save fixture: the encounters are not stat, treat, open');
  }
  if (openEncounter(trip(), savedAt) !== 2) throw new Error('M7 save fixture: encounter 2 is not open at the save');
  if (trip().difficultyAtStart === undefined) throw new Error('M7 save fixture: no difficulty snapshot');
  if ((trip().bondAtStart ?? 0) < 25) throw new Error('M7 save fixture: Rowan set off below Close');
  const rowanBond = coop.pets[rowan.id]!.life.bond;
  if (!rowanBond || rowanBond.value <= 26 || rowanBond.visits !== 1) throw new Error(`M7 save fixture: Rowan's Bond ${JSON.stringify(rowanBond)}`);
  const hushLife = coop.pets[hush.id]!.life;
  if (!hushLife.sleeping || hushLife.bond?.tucked !== true) throw new Error('M7 save fixture: Hush is not tucked in');
  if (!Object.values(coop.treats ?? {}).some((n) => n > 0)) throw new Error('M7 save fixture: no treats left on hand');
  if (Object.values(coop.pets).some((e) => e.life.ranAwayAt !== undefined)) throw new Error('M7 save fixture: a pet ran away');
  return { schema: 1, revision: 40, savedAt, coop };
}

/** The M7 save: the first env seed from 7001 whose trip has the shape `tryM7` needs. No longer reproduces the frozen save.m7.json (ops now note goals); never regenerate it. */
function saveM7(): SaveFile {
  for (let seed = 7001; seed < 7201; seed++) {
    const save = tryM7(seed);
    if (save) return save;
  }
  throw new Error('M7 save fixture: no seed in range gives the trip it needs');
}

// ---- save file M8 (v0.8.0 medals and goals) --------------------------------------------------

/** Start of the day (UTC) the M8 save is taken on, a few days after the M7 save. */
const M8_DAY = FIXED_NOW + 6 * DAY_MS;

/**
 * The frozen M7 save, migrated, with real ops on top at fixed times: the starter plays Snack Catch to a gold score
 * (a best and a medal), a Berry Patch round and a Stir fill in the Kitchen bests, and two of that day's rolled goals
 * are completed by those ops. The third stays open.
 */
function saveM8(): SaveFile {
  const m7 = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.m7.json'), 'utf8')));
  const env = testEnv(M8_DAY, 8001);
  let coop: CoopState = m7.coop;
  const must = <T>(r: OpResult<T>, what: string): OpResult<T> & { ok: true } => {
    if (!r.ok) throw new Error(`M8 save fixture: ${what}: ${r.error}`);
    return r;
  };
  coop = tick(coop, env).coop;
  const starter = Object.values(coop.pets).find((e) => e.pet.name !== 'Rowan' && e.pet.name !== 'Hush')!.pet.id;
  coop = must(movePet(coop, starter, 'coop', env), 'moving the starter home').coop;
  const gold = GAME_TUNING['snack-catch'].tiers[1];
  const played = must(finishGame(coop, starter, { sessionId: '8a0c8a0c0001', gameId: 1, score: gold, gaveUp: false }, env), 'playing');
  coop = played.coop;
  coop = must(finishGather(coop, { sessionId: 'm8-gather', game: 'berry-patch', score: 12 }, 8001, env.now()), 'gathering').coop;
  coop = must(finishCook(coop, 1, { sessionId: 'm8-stir', game: 'stir', score: 31 }, env.now()), 'cooking').coop;

  const goals = goalsToday(coop, env.now());
  const done = goals.items.filter((i) => i.done).length;
  if (done < 1 || done > 2) throw new Error(`M8 save fixture: ${done} goals done of ${JSON.stringify(goals)}`);
  const life = coop.pets[starter]!.life;
  if (!life.best || life.best[1] !== gold) throw new Error('M8 save fixture: no best');
  if (!coop.kitchenBest?.['berry-patch'] || !coop.kitchenBest.stir) throw new Error('M8 save fixture: no kitchenBest');
  return { schema: 1, revision: 60, savedAt: env.now(), coop };
}

// ---- save file M9 (v0.9.0 trinkets and Bond unlocks) -------------------------------------------

/** The M9 save is taken an hour after the M8 save (no tick: a longer gap would let the starved pets run away). */
const M9_DAY = M8_DAY + HOUR_MS;

/**
 * The frozen M8 save, migrated, with real ops on top at a fixed time: Tumble wears the found Trinket 15 (wearTrinket),
 * and Rowan, at Bond 80, collects the daily gift (collectGift). Both are home in the Coop.
 */
function saveM9(): SaveFile {
  const m8 = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.m8.json'), 'utf8')));
  const env = testEnv(M9_DAY, 9001);
  let coop: CoopState = m8.coop;
  const must = <T>(r: OpResult<T>, what: string): OpResult<T> & { ok: true } => {
    if (!r.ok) throw new Error(`M9 save fixture: ${what}: ${r.error}`);
    return r;
  };
  const byName = (name: string) => Object.values(coop.pets).find((e) => e.pet.name === name)!.pet.id;
  const tumble = byName('Tumble');
  const rowan = byName('Rowan');
  // The M8 coop already holds one found trinket (id 15), plain data a trip granted. Fail loudly if that ever changes.
  if (!((coop.trinkets?.[15] ?? 0) > 0)) throw new Error('M9 save fixture: the M8 coop has no found trinket 15');
  coop = must(wearTrinket(coop, tumble, 15, env), 'wearing').coop;
  // Bond grows at most 10 a day through real ops, so this stands in for 8 or more days of care; the gift is the real op.
  const rowanEntry = coop.pets[rowan]!;
  coop = withEntry(coop, { ...rowanEntry, life: { ...rowanEntry.life, bond: { ...rowanEntry.life.bond!, value: 80 } } });
  coop = must(collectGift(coop, rowan, env), 'collecting the gift').coop;

  if (coop.pets[tumble]!.life.wearing !== 15 || coop.pets[tumble]!.life.place !== 'coop') throw new Error('M9 save fixture: Tumble is not wearing 15 at home');
  const bond = coop.pets[rowan]!.life.bond;
  if (!bond || bond.value < 80 || bond.giftDay === undefined || coop.pets[rowan]!.life.place !== 'coop') throw new Error('M9 save fixture: Rowan has no collected gift');
  return { schema: 1, revision: 70, savedAt: env.now(), coop };
}

const M11_DAY = M9_DAY + HOUR_MS;

/** save.m9.json with the pet sitter on: the real startSitter at a fixed clock. */
function saveM11(): SaveFile {
  const m9 = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.m9.json'), 'utf8')));
  const env = testEnv(M11_DAY, 11001);
  const r = startSitter(m9.coop, env);
  if (!r.ok) throw new Error(`M11 save fixture: starting the sitter: ${r.error}`);
  if (r.coop.sitter?.since !== M11_DAY) throw new Error('M11 save fixture: the sitter did not start at the fixed clock');
  return { schema: 1, revision: 71, savedAt: env.now(), coop: r.coop };
}

// ---- M12 (v0.12.0 Game night): entry and trophy codes -----------------------------------------

type GameNightFixture = { kind: 'entry'; code: string; payload: EntryPayload } | { kind: 'trophy'; code: string; payload: TrophyPayload };

/** One entry code (kind 3) and one trophy code (kind 4) for a 3-pet night. Payloads are the decoded form. */
function shareCodesM12(): GameNightFixture[] {
  const home = hatchedIn('9a3e1c07', 'Lantern barn');
  const pet: Pet = {
    ...rollPet({ id: '7c1e9a3e1c07', speciesId: 2, seed: 1212, now: FIXED_NOW - 30 * HOUR_MS, origin: home, name: 'Mochi' }),
    coopAgeMs: 30 * HOUR_MS, careScore: 18,
  };
  const entry = decodeGameNightCode(encodeEntryCode({ pet, senderCoopId: '9a3e1c07', senderCoopName: 'Lantern barn', nonce: 0x5eed1212 }));
  if (!entry.ok || entry.kind !== 'entry') throw new Error('M12 fixture: the entry code does not decode');
  const trophy = decodeGameNightCode(encodeTrophyCode({
    nightId: 0x12c0ffee, at: FIXED_NOW, size: 3, championName: 'Mochi', championCoopName: 'Lantern barn',
    results: [
      { coopId: 'c0ffee01', petId: 'a1b2c3d4e5f6', place: 2 },
      { coopId: '9a3e1c07', petId: '7c1e9a3e1c07', place: 1 },
      { coopId: 'bcec6243', petId: '3979c53d77a3', place: 3 },
    ],
  }));
  if (!trophy.ok || trophy.kind !== 'trophy') throw new Error('M12 fixture: the trophy code does not decode');
  return [
    { kind: 'entry', code: encodeEntryCode(entry.payload), payload: entry.payload },
    { kind: 'trophy', code: encodeTrophyCode(trophy.payload), payload: trophy.payload },
  ];
}

// ---- M14 (v0.14.0 Friends, further): gift and team codes -----------------------------------------

type FriendsFixture = { kind: 'gift'; code: string; payload: GiftPayload } | { kind: 'team'; code: string; payload: TeamPayload };

/** Three gift codes (a special food, a dish, a trinket) and a team code, with fixed nonces and ids. Payloads are the decoded form. */
function shareCodesM14(): FriendsFixture[] {
  const home = hatchedIn('9a3e1c07', 'Lantern barn');
  const pet: Pet = {
    ...rollPet({ id: '7c1e9a3e1c07', speciesId: 2, seed: 1414, now: FIXED_NOW - 30 * HOUR_MS, origin: home, name: 'Mochi' }),
    coopAgeMs: 30 * HOUR_MS, careScore: 18,
  };
  const base = { senderCoopId: '9a3e1c07', senderCoopName: 'Lantern barn' };
  const gifts: GiftPayload[] = [
    { ...base, nonce: 0x14000001, item: 'food', itemId: 3, count: 2 },
    { ...base, nonce: 0x14000002, item: 'dish', itemId: 2, count: 1 },
    { ...base, nonce: 0x14000003, item: 'trinket', itemId: 5, count: 1 },
  ];
  const out: FriendsFixture[] = [];
  for (const g of gifts) {
    const d = decodeGiftOrTeam(encodeGiftCode(g));
    if (!d.ok || d.kind !== 'gift') throw new Error('M14 fixture: a gift code does not decode');
    out.push({ kind: 'gift', code: encodeGiftCode(d.payload), payload: d.payload });
  }
  const t = decodeGiftOrTeam(encodeTeamCode({ pet, ...base, nonce: 0x14000004 }));
  if (!t.ok || t.kind !== 'team') throw new Error('M14 fixture: the team code does not decode');
  out.push({ kind: 'team', code: encodeTeamCode(t.payload), payload: t.payload });
  return out;
}

// ---- main -----------------------------------------------------------------------------------

// Every file is frozen: it is only ever created, never rewritten.
writeFrozen('tests/fixtures/sharecodes.v1.json', shareCodesV1());
writeFrozen('tests/fixtures/save.v1.json', saveV1());
writeFrozen('tests/fixtures/spar.v1.json', sparV1());
writeFrozen('tests/fixtures/sharecodes.m2.json', shareCodesM2());
writeFrozen('tests/fixtures/spar.m2.json', sparM2());
writeFrozen('tests/fixtures/save.m2.json', saveM2());
writeFrozen('tests/fixtures/save.m3.json', saveM3());
writeFrozen('tests/fixtures/sharecodes.m4.json', shareCodesM4());
writeFrozen('tests/fixtures/spar.m4.json', sparM4());
writeFrozen('tests/fixtures/save.m4.json', saveM4());
writeFrozen('tests/fixtures/sharecodes.m5.json', shareCodesM5());
writeFrozen('tests/fixtures/spar.m5.json', sparM5());
writeFrozen('tests/fixtures/save.m5.json', saveM5());
writeFrozen('tests/fixtures/backups.m6.json', backupsM6());
writeFrozen('tests/fixtures/backups-more.m6.json', backupsMoreM6());
writeFrozen('tests/fixtures/save.m7.json', saveM7());
writeFrozen('tests/fixtures/save.m8.json', saveM8());
writeFrozen('tests/fixtures/save.m9.json', saveM9());
writeFrozen('tests/fixtures/save.m11.json', saveM11());
writeFrozen('tests/fixtures/sharecodes.m12.json', shareCodesM12());
writeFrozen('tests/fixtures/sharecodes.m14.json', shareCodesM14());

// transfer.m9.txt: the QR frames of save.m9.json's backup text, one per line (sid TEST). Frozen once written.
async function transferM9(): Promise<void> {
  const rel = 'tests/fixtures/transfer.m9.txt';
  if (existsSync(resolve(ROOT, rel))) {
    console.log(`kept ${rel}`);
    return;
  }
  const save = JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.m9.json'), 'utf8')) as SaveFile;
  const frames = await makeFrames(exportBackup(save), 'TEST');
  writeFileSync(resolve(ROOT, rel), frames.join('\n') + '\n');
  console.log(`wrote ${rel} (${frames.length} frames)`);
}
await transferM9();

// transfer-n.m9.txt: the same backup text as raw UTF-8 frames (z = N, CompressionStream stubbed out), at the v0.11.0
// frame size of 300. Frozen once written.
async function transferNM9(): Promise<void> {
  const rel = 'tests/fixtures/transfer-n.m9.txt';
  if (existsSync(resolve(ROOT, rel))) {
    console.log(`kept ${rel}`);
    return;
  }
  const save = JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.m9.json'), 'utf8')) as SaveFile;
  const real = Object.getOwnPropertyDescriptor(globalThis, 'CompressionStream');
  Object.defineProperty(globalThis, 'CompressionStream', { value: undefined, configurable: true, writable: true });
  let frames: string[];
  try {
    frames = await makeFrames(exportBackup(save), 'TEST');
  } finally {
    if (real) Object.defineProperty(globalThis, 'CompressionStream', real);
  }
  writeFileSync(resolve(ROOT, rel), frames.join('\n') + '\n');
  console.log(`wrote ${rel} (${frames.length} frames)`);
}
await transferNM9();

// ---- M15 (v0.15.0 Dress up): a backup with a hat, a title and a tally ---------------------------
// backup.m15.json: the frozen save.v1.json migrated, plus one unlocked hat, one earned title and a tally, and a worn hat
// on its first pet. No diary, so it still says schema 1 and v0.1.0 can restore it. Frozen once written.
function backupM15(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const [firstId] = Object.keys(base.coop.pets);
  if (!firstId) throw new Error('M15 backup fixture: save.v1.json has no pets');
  const first = base.coop.pets[firstId]!;
  const save: SaveFile = {
    ...base,
    coop: {
      ...base.coop,
      hats: [9],
      achievements: { 4: FIXED_NOW },
      title: 4,
      tally: { pat: 50 },
      pets: { ...base.coop.pets, [firstId]: { ...first, life: { ...first.life, hat: 1, hatsTried: [1] } } },
    },
  };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M15 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M15 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m15.json', backupM15());

// ---- M16 (v0.16.0 Festivals): a backup with a festival, a festival hat and a comfort setting ------
// backup.m16.json: the frozen save.v1.json migrated, plus a festival in progress, one festival hat, a festival tally
// and a comfort setting. No diary, so it still says schema 1 and v0.1.0 can restore it. Frozen once written.
function backupM16(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const save: SaveFile = {
    ...base,
    coop: {
      ...base.coop,
      hats: [17],
      tally: { festival: 1 },
      festival: { week: 2973, steps: [1, 0, 0] },
      settings: { ...base.coop.settings, comfort: { contrast: true } },
    },
  };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M16 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M16 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m16.json', backupM16());

// ---- M17 (v0.17.0 Seasons): a backup with a southern-hemisphere setting, a seasonal hat and a seasonal title ------
// backup.m17.json: the frozen save.v1.json migrated, plus settings.seasons, the season marker, one seasonal hat and the
// seasonal title. No seasonal food and no diary, so it still says schema 1 and v0.1.0 can restore it. Frozen once written.
function backupM17(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const save: SaveFile = {
    ...base,
    coop: {
      ...base.coop,
      settings: { ...base.coop.settings, seasons: { south: true } },
      hats: [21],
      achievements: { 24: base.savedAt },
      season: 1,
    },
  };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M17 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M17 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m17.json', backupM17());

// ---- M18 (v0.18.0 Home sweet coop): a backup with decor, two placed pieces and a decor title ------
// backup.m18.json: the frozen save.v1.json migrated, plus a found decor piece, two yard placements, the pieces ever
// placed and the decor title. No diary, so it still says schema 1 and v0.1.0 can restore it. Frozen once written.
function backupM18(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const save: SaveFile = {
    ...base,
    coop: {
      ...base.coop,
      achievements: { 26: base.savedAt },
      decor: { 4: 1 },
      yard: { 2: 1, 6: 4 },
      decorUsed: [1, 4],
    },
  };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M18 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M18 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m18.json', backupM18());

// ---- M19 (v0.19.0 Walkable world): a backup with a keeper look ----------------------------------------------------
// backup.m19.json: the frozen save.v1.json migrated, plus a keeper look. No diary, so it still says schema 1 and
// v0.1.0 can restore it. Frozen once written.
function backupM19(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const save: SaveFile = { ...base, coop: { ...base.coop, keeper: { skin: 0, hair: 3, hairColor: 5, shirt: 0 } } };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M19 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M19 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m19.json', backupM19());

// ---- M20 (v0.20.0 Gathering in the world): a backup with a garden and a forage record ----------------------------
// backup.m20.json: the frozen save.v1.json migrated, plus a garden bed and a searched bush. No diary, so it still says
// schema 1 and v0.1.0 can restore it (it ignores both fields). Frozen once written.
function backupM20(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const save: SaveFile = { ...base, coop: { ...base.coop, garden: { 0: { planted: 1000, watered: 2000 } }, forage: { 0: 3000 } } };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M20 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M20 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m20.json', backupM20());

// ---- M21 (v0.21.0 Out of the yard): a backup with a shaken fruit tree ---------------------------------------------
// backup.m21.json: the frozen save.v1.json migrated, plus an orchard record (tree 0 shaken). No diary, so it still says
// schema 1 and v0.1.0 can restore it (it ignores the field). Frozen once written.
function backupM21(): unknown {
  const base = migrate(JSON.parse(readFileSync(resolve(ROOT, 'tests/fixtures/save.v1.json'), 'utf8')));
  const save: SaveFile = { ...base, coop: { ...base.coop, orchard: { 0: 1000 } } };
  const text = exportBackup(save);
  if (JSON.parse(text).schema !== 1) throw new Error('M21 backup fixture: expected schema 1');
  if (!parseBackup(text).ok) throw new Error('M21 backup fixture does not parse back');
  return JSON.parse(text);
}
writeFrozen('tests/fixtures/backup.m21.json', backupM21());
