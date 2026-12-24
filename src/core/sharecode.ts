import { DECOR, DISHES, FEARS, FOODS, GAMES, HABITS, QUIRKS, SPEECH_STYLES, TRINKETS, TRAITS, getSpecies } from '../data';
import { ByteReader, ByteWriter, crc16, fromBase64Url, toBase64Url } from './bytes';
import { bytesToHex, hexToBytes } from './hash';
import { COOP_NAME_MAX, NAME_CHARSET, PET_NAME_MAX, sanitizeName } from './names';
import type { CoopId, EggId, Genes, ParentRef, Pet, PetId, Size } from './types';

// Share code v1. The byte layout is frozen from the first public deploy: never change how v1 is
// read or written. Later versions must keep the version byte first and the CRC-16 last, so that a
// v1 app reports them as 'newer-version' rather than 'corrupt'.

export type ShareKind = 'copy' | 'egg';
export interface SharePayload { kind: ShareKind; pet: Pet; senderCoopId: CoopId; senderCoopName: string; eggId?: EggId }
/** 'game-night': an entry or trophy code (kinds 3 and 4), which only Game night reads. */
/** 'gift' / 'team': a gift or team code (kinds 5 and 6), which only the Friends screens read. */
export type DecodeError = 'corrupt' | 'newer-version' | 'unknown-content' | 'game-night' | 'gift' | 'team';
export type DecodeResult =
  | { ok: true; payload: SharePayload }
  | { ok: false; error: DecodeError };

// Spar codes (kind 2): the copy body, then plan u8, nonce u32, simVersion u8 and replyTo u32, then reserved and CRC.
// replyTo is 0 for an opener; a reply carries the nonce of the locked code it answers. It is not a sim input.
export type Move = 'pounce' | 'guard' | 'trick';
export type Plan = [Move, Move, Move];
export interface SparPayload { pet: Pet; senderCoopId: CoopId; senderCoopName: string; plan: Plan; nonce: number; simVersion: number; replyTo: number }
export type AnyDecodeResult =
  | { ok: true; kind: ShareKind; payload: SharePayload }
  | { ok: true; kind: 'spar'; payload: SparPayload }
  | { ok: false; error: DecodeError };
// Game night codes. Entry (kind 3): the copy body, then nonce u32, then reserved and CRC. Trophy (kind 4): version,
// kind, nightId u32, at u32 (minutes since EPOCH_MS), size u8 (2..8), champion name, champion coop name, then `size`
// results of petId (6 bytes), coopId (4 bytes) and place u8 (1..4), exactly one of them 1; then reserved and CRC.
export interface EntryPayload { pet: Pet; senderCoopId: CoopId; senderCoopName: string; nonce: number }
/** 1 champion, 2 runner-up, 3 semi-final, 4 quarter-final. */
export type Placing = 1 | 2 | 3 | 4;
export interface TrophyPayload {
  nightId: number; at: number; size: number; championName: string; championCoopName: string;
  results: { coopId: CoopId; petId: PetId; place: Placing }[];
}
export type GameNightDecodeResult =
  | { ok: true; kind: 'entry'; payload: EntryPayload }
  | { ok: true; kind: 'trophy'; payload: TrophyPayload }
  | { ok: false; error: DecodeError | 'not-game-night' };
// Friends codes. Gift (kind 5): nonce u32, coop id (4 bytes), coop name, then item type u8 (0 food, 1 dish, 2 trinket, 3 decor),
// item id u8 and count u8 (1..5); then reserved and CRC. Team (kind 6): the copy body, then nonce u32, then reserved and CRC.
export type GiftItemType = 'food' | 'dish' | 'trinket' | 'decor';
/** The index is the item type byte. Append-only: 3 'decor' is v0.18.0; older apps read it as newer-version. */
export const GIFT_ITEM_TYPES: readonly GiftItemType[] = ['food', 'dish', 'trinket', 'decor'];
export const GIFT_COUNT_MAX = 5;
export interface GiftPayload { nonce: number; senderCoopId: CoopId; senderCoopName: string; item: GiftItemType; itemId: number; count: number }
export interface TeamPayload { pet: Pet; senderCoopId: CoopId; senderCoopName: string; nonce: number }
export type GiftOrTeamDecodeResult =
  | { ok: true; kind: 'gift'; payload: GiftPayload }
  | { ok: true; kind: 'team'; payload: TeamPayload }
  | { ok: false; error: DecodeError | 'not-gift-or-team' };
/** Move codes in the plan byte; 3 is invalid. */
export const MOVES: readonly Move[] = ['pounce', 'guard', 'trick'];
export const SPAR_SIM_VERSION = 1;

const VERSION = 1;
const EPOCH_MS = Date.UTC(2026, 0, 1);
const MINUTE_MS = 60_000;
const U32_MAX = 0xffffffff;
const KINDS: readonly ShareKind[] = ['copy', 'egg'];
const SPAR_KIND = 2;
const ENTRY_KIND = 3;
const TROPHY_KIND = 4;
const GIFT_KIND = 5;
const TEAM_KIND = 6;
const LAST_KIND = TEAM_KIND;
const TROPHY_MIN = 2;
const TROPHY_MAX = 8;
const COPY_EGG: ReadonlySet<number> = new Set([0, 1]);
const COPY_EGG_SPAR: ReadonlySet<number> = new Set([0, 1, SPAR_KIND]);
const GAME_NIGHT: ReadonlySet<number> = new Set([ENTRY_KIND, TROPHY_KIND]);
const GIFT_TEAM: ReadonlySet<number> = new Set([GIFT_KIND, TEAM_KIND]);
const SIZES: readonly Size[] = ['small', 'normal', 'chonky'];
const SHARE_BASE = 'https://crittercoop.com/#/adopt/';
const SPAR_BASE = 'https://crittercoop.com/#/spar/';
const JOIN_BASE = 'https://crittercoop.com/#/join/';
const TROPHY_BASE = 'https://crittercoop.com/#/trophy/';
const GIFT_BASE = 'https://crittercoop.com/#/gift/';
const TEAM_BASE = 'https://crittercoop.com/#/team/';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(v) || 0));

function writeHex(w: ByteWriter, hex: string, bytes: number, what: string): void {
  if (hex.length !== bytes * 2) throw new Error(`${what} must be ${bytes * 2} hex chars`);
  w.bytes(hexToBytes(hex));
}

function writeId8(w: ByteWriter, id: number, what: string): void {
  if (!Number.isInteger(id) || id < 0 || id > 255) throw new Error(`${what} must be an integer 0..255`);
  w.u8(id);
}

function writeName(w: ByteWriter, raw: string, max: number, what: string, required: boolean): void {
  const name = sanitizeName(raw, max);
  if (required && name === '') throw new Error(`${what} is empty after sanitizing`);
  w.u8(name.length);
  let acc = 0;
  let bits = 0;
  for (const ch of name) {
    acc = ((acc << 6) | NAME_CHARSET.indexOf(ch)) & 0xfff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      w.u8(acc >>> bits);
    }
  }
  if (bits > 0) w.u8(acc << (8 - bits));
}

class Corrupt extends Error {}
class Newer extends Error {}
/** A known kind the caller doesn't read. */
class Refused extends Error {
  constructor(readonly kindIndex: number) {
    super();
  }
}

/** Reads a name; only the canonical (already sanitized) form is accepted. */
function readName(r: ByteReader, max: number, required: boolean): string {
  const len = r.u8();
  if (len > max || (required && len === 0)) throw new Corrupt();
  const packed = r.bytes(Math.ceil((len * 6) / 8));
  let name = '';
  let acc = 0;
  let bits = 0;
  let i = 0;
  while (name.length < len) {
    if (bits < 6) {
      acc = ((acc << 8) | packed[i++]!) & 0xffff;
      bits += 8;
    }
    bits -= 6;
    name += NAME_CHARSET[(acc >>> bits) & 63];
  }
  if ((acc & ((1 << bits) - 1)) !== 0 || sanitizeName(name, max) !== name) throw new Corrupt();
  return name;
}

/** Writes everything up to and including the lineage entries. */
function writeBody(w: ByteWriter, kindIndex: number, pet: Pet, senderCoopId: CoopId, senderCoopName: string, eggId?: EggId): void {
  const g = pet.genes;
  if (pet.lineage.length > 2) throw new Error('at most 2 parents');
  w.u8(VERSION);
  w.u8(kindIndex);
  writeHex(w, pet.id, 6, 'pet id');
  writeHex(w, senderCoopId, 4, 'coop id');
  w.u8((eggId !== undefined ? 1 : 0) | (pet.lineage.length << 1));
  if (eggId !== undefined) writeHex(w, eggId, 6, 'egg id');
  writeId8(w, g.speciesId, 'species id');
  writeId8(w, g.formId, 'form id');
  writeId8(w, g.patternId, 'pattern id');
  w.u8(SIZES.indexOf(g.size) | (pet.stage === 'adult' ? 4 : 0));
  w.u32(pet.seed >>> 0);
  for (const id of [...g.traits, g.favFood, g.hatedFood, g.favGame, g.fear, g.habit, g.speech, g.quirk]) writeId8(w, id, 'gene id');
  for (const v of [pet.stats.brawn, pet.stats.speed, pet.stats.wits, pet.stats.charm]) w.u8(clamp(v, 0, 100));
  w.i16(clamp(pet.careScore, -0x8000, 0x7fff));
  w.u32(clamp((pet.bornAt - EPOCH_MS) / MINUTE_MS, 0, U32_MAX));
  w.u32(clamp(pet.coopAgeMs / MINUTE_MS, 0, U32_MAX));
  writeName(w, pet.name, PET_NAME_MAX, 'pet name', true);
  writeName(w, senderCoopName, COOP_NAME_MAX, 'coop name', true);
  for (const parent of pet.lineage) {
    writeHex(w, parent.shortId, 4, 'parent short id');
    writeId8(w, parent.speciesId, 'parent species id');
    writeName(w, parent.name, PET_NAME_MAX, 'parent name', false);
  }
}

/** Writes the reserved u16 and the CRC, and returns the finished bytes. */
function finishCode(w: ByteWriter): Uint8Array {
  w.u16(0);
  const body = w.finish();
  w.u16(crc16(body));
  return w.finish();
}

export function encodeShareBytes(p: SharePayload): Uint8Array {
  if ((p.kind === 'egg') !== (p.eggId !== undefined)) throw new Error('an egg share needs an eggId, a copy share must not have one');
  const w = new ByteWriter();
  writeBody(w, KINDS.indexOf(p.kind), p.pet, p.senderCoopId, p.senderCoopName, p.eggId);
  return finishCode(w);
}

export function encodeSparBytes(p: SparPayload): Uint8Array {
  if (!Array.isArray(p.plan) || p.plan.length !== 3) throw new Error('a plan has exactly 3 moves');
  const codes = p.plan.map((m) => MOVES.indexOf(m));
  if (codes.some((c) => c < 0)) throw new Error('unknown move in plan');
  if (!Number.isInteger(p.nonce) || p.nonce < 0 || p.nonce > U32_MAX) throw new Error('nonce must be a u32');
  if (p.simVersion !== SPAR_SIM_VERSION) throw new Error(`simVersion must be ${SPAR_SIM_VERSION}`);
  if (!Number.isInteger(p.replyTo) || p.replyTo < 0 || p.replyTo > U32_MAX) throw new Error('replyTo must be a u32');
  const w = new ByteWriter();
  writeBody(w, SPAR_KIND, p.pet, p.senderCoopId, p.senderCoopName);
  w.u8(codes[0]! | (codes[1]! << 2) | (codes[2]! << 4));
  w.u32(p.nonce);
  w.u8(p.simVersion);
  w.u32(p.replyTo);
  return finishCode(w);
}

/** The same pet (same coop id and pet id) listed twice. Ids are compared lower-cased, as the code stores bytes. */
const hasDuplicateEntrant = (results: TrophyPayload['results']): boolean =>
  new Set(results.map((r) => `${r.coopId.toLowerCase()}:${r.petId.toLowerCase()}`)).size !== results.length;

const isU32 = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= U32_MAX;

export function encodeEntryCode(p: EntryPayload): string {
  if (!isU32(p.nonce)) throw new Error('nonce must be a u32');
  const w = new ByteWriter();
  writeBody(w, ENTRY_KIND, p.pet, p.senderCoopId, p.senderCoopName);
  w.u32(p.nonce);
  return toBase64Url(finishCode(w));
}

export function encodeTeamCode(p: TeamPayload): string {
  if (!isU32(p.nonce)) throw new Error('nonce must be a u32');
  const w = new ByteWriter();
  writeBody(w, TEAM_KIND, p.pet, p.senderCoopId, p.senderCoopName);
  w.u32(p.nonce);
  return toBase64Url(finishCode(w));
}

export function encodeGiftCode(p: GiftPayload): string {
  if (!isU32(p.nonce)) throw new Error('nonce must be a u32');
  const type = GIFT_ITEM_TYPES.indexOf(p.item);
  if (type < 0) throw new Error('unknown gift item type');
  if (!Number.isInteger(p.count) || p.count < 1 || p.count > GIFT_COUNT_MAX) throw new Error(`count must be 1..${GIFT_COUNT_MAX}`);
  if (p.item === 'food' && FOODS.find((f) => f.id === p.itemId)?.basic) throw new Error('basic food is not giftable');
  const w = new ByteWriter();
  w.u8(VERSION);
  w.u8(GIFT_KIND);
  w.u32(p.nonce);
  writeHex(w, p.senderCoopId, 4, 'coop id');
  writeName(w, p.senderCoopName, COOP_NAME_MAX, 'coop name', true);
  w.u8(type);
  writeId8(w, p.itemId, 'item id');
  w.u8(p.count);
  return toBase64Url(finishCode(w));
}

export function encodeTrophyCode(p: TrophyPayload): string {
  if (!isU32(p.nightId)) throw new Error('nightId must be a u32');
  const minutes = Math.floor((p.at - EPOCH_MS) / MINUTE_MS);
  if (!isU32(minutes)) throw new Error('at is outside the code epoch');
  if (!Number.isInteger(p.size) || p.size < TROPHY_MIN || p.size > TROPHY_MAX) throw new Error(`size must be ${TROPHY_MIN}..${TROPHY_MAX}`);
  if (p.results.length !== p.size) throw new Error('a trophy has exactly `size` results');
  if (p.results.some((r) => !Number.isInteger(r.place) || r.place < 1 || r.place > 4)) throw new Error('place must be 1..4');
  if (p.results.filter((r) => r.place === 1).length !== 1) throw new Error('a trophy has exactly one champion');
  if (hasDuplicateEntrant(p.results)) throw new Error('a pet appears twice in a trophy');
  const w = new ByteWriter();
  w.u8(VERSION);
  w.u8(TROPHY_KIND);
  w.u32(p.nightId);
  w.u32(minutes);
  w.u8(p.size);
  writeName(w, p.championName, PET_NAME_MAX, 'champion name', true);
  writeName(w, p.championCoopName, COOP_NAME_MAX, 'champion coop name', true);
  for (const r of p.results) {
    writeHex(w, r.petId, 6, 'pet id');
    writeHex(w, r.coopId, 4, 'coop id');
    w.u8(r.place);
  }
  return toBase64Url(finishCode(w));
}

export function encodeSparCode(p: SparPayload): string {
  return toBase64Url(encodeSparBytes(p));
}

export function encodeShareCode(p: SharePayload): string {
  return toBase64Url(encodeShareBytes(p));
}

type Parsed =
  | { kind: ShareKind; payload: SharePayload }
  | { kind: 'spar'; payload: SparPayload }
  | { kind: 'entry'; payload: EntryPayload }
  | { kind: 'trophy'; payload: TrophyPayload }
  | { kind: 'gift'; payload: GiftPayload }
  | { kind: 'team'; payload: TeamPayload };

/** The reserved u16 (non-zero means a newer writer) and nothing left but the CRC. */
function readEnd(r: ByteReader): void {
  if (r.u16() !== 0) throw new Newer();
  if (r.remaining !== 2) throw new Corrupt();
}

function readGift(r: ByteReader): GiftPayload {
  const nonce = r.u32();
  const senderCoopId = bytesToHex(r.bytes(4));
  const senderCoopName = readName(r, COOP_NAME_MAX, true);
  const type = r.u8();
  if (type >= GIFT_ITEM_TYPES.length) throw new Newer();
  const itemId = r.u8();
  const count = r.u8();
  if (count < 1 || count > GIFT_COUNT_MAX) throw new Corrupt();
  if (type === 0 && itemId === 0) throw new Corrupt();
  readEnd(r);
  return { nonce, senderCoopId, senderCoopName, item: GIFT_ITEM_TYPES[type]!, itemId, count };
}

function readTrophy(r: ByteReader): TrophyPayload {
  const nightId = r.u32();
  const at = EPOCH_MS + r.u32() * MINUTE_MS;
  const size = r.u8();
  if (size < TROPHY_MIN || size > TROPHY_MAX) throw new Corrupt();
  const championName = readName(r, PET_NAME_MAX, true);
  const championCoopName = readName(r, COOP_NAME_MAX, true);
  const results: TrophyPayload['results'] = [];
  for (let i = 0; i < size; i++) {
    const petId = bytesToHex(r.bytes(6));
    const coopId = bytesToHex(r.bytes(4));
    const place = r.u8();
    if (place < 1 || place > 4) throw new Corrupt();
    results.push({ coopId, petId, place: place as Placing });
  }
  if (results.filter((x) => x.place === 1).length !== 1 || hasDuplicateEntrant(results)) throw new Corrupt();
  readEnd(r);
  return { nightId, at, size, championName, championCoopName, results };
}

/**
 * Parses a CRC-checked code. Only the kind indexes in `accept` are read; another known kind (0..6) throws Refused,
 * and an unknown kind is newer.
 */
function parse(bytes: Uint8Array, accept: ReadonlySet<number>): Parsed {
  const r = new ByteReader(bytes);
  const version = r.u8();
  if (version > VERSION) throw new Newer();
  if (version !== VERSION) throw new Corrupt();
  const kindIndex = r.u8();
  if (kindIndex > LAST_KIND) throw new Newer();
  if (!accept.has(kindIndex)) throw new Refused(kindIndex);
  if (kindIndex === TROPHY_KIND) return { kind: 'trophy', payload: readTrophy(r) };
  if (kindIndex === GIFT_KIND) return { kind: 'gift', payload: readGift(r) };
  const kind: ShareKind | 'spar' | 'entry' | 'team' =
    kindIndex === SPAR_KIND ? 'spar' : kindIndex === ENTRY_KIND ? 'entry' : kindIndex === TEAM_KIND ? 'team' : KINDS[kindIndex]!;
  const id = bytesToHex(r.bytes(6));
  const senderCoopId = bytesToHex(r.bytes(4));
  const flags = r.u8();
  const parentCount = (flags >>> 1) & 3;
  if (flags & 0xf8 || parentCount > 2) throw new Newer();
  if ((kind === 'egg') !== ((flags & 1) === 1)) throw new Corrupt();
  const eggId = flags & 1 ? bytesToHex(r.bytes(6)) : undefined;
  const speciesId = r.u8();
  const formId = r.u8();
  const patternId = r.u8();
  const sizeStage = r.u8();
  const size = SIZES[sizeStage & 3];
  if (sizeStage & 0xf8 || !size) throw new Newer();
  const seed = r.u32();
  const [t0, t1, favFood, hatedFood, favGame, fear, habit, speech, quirk] = Array.from(r.bytes(9));
  const [brawn, speed, wits, charm] = Array.from(r.bytes(4));
  if ([brawn!, speed!, wits!, charm!].some((v) => v > 100)) throw new Corrupt();
  const careScore = r.i16();
  const bornAt = EPOCH_MS + r.u32() * MINUTE_MS;
  const coopAgeMs = r.u32() * MINUTE_MS;
  const name = readName(r, PET_NAME_MAX, true);
  const senderCoopName = readName(r, COOP_NAME_MAX, true);
  const lineage: ParentRef[] = [];
  for (let i = 0; i < parentCount; i++) {
    lineage.push({ shortId: bytesToHex(r.bytes(4)), speciesId: r.u8(), name: readName(r, PET_NAME_MAX, false) });
  }
  let spar: { plan: Plan; nonce: number; simVersion: number; replyTo: number } | undefined;
  if (kind === 'spar') {
    const planByte = r.u8();
    if (planByte & 0xc0) throw new Newer();
    const plan = [0, 2, 4].map((shift) => MOVES[(planByte >>> shift) & 3]);
    if (plan.some((m) => m === undefined)) throw new Corrupt();
    const nonce = r.u32();
    const simVersion = r.u8();
    if (simVersion === 0) throw new Corrupt();
    if (simVersion > SPAR_SIM_VERSION) throw new Newer();
    spar = { plan: plan as Plan, nonce, simVersion, replyTo: r.u32() };
  }
  const entryNonce = kind === 'entry' || kind === 'team' ? r.u32() : 0;
  readEnd(r);

  const genes: Genes = {
    speciesId, formId, patternId, size, traits: [t0!, t1!],
    favFood: favFood!, hatedFood: hatedFood!, favGame: favGame!, fear: fear!, habit: habit!, speech: speech!, quirk: quirk!,
  };
  const pet: Pet = {
    id, name, seed, genes, stats: { brawn: brawn!, speed: speed!, wits: wits!, charm: charm! },
    stage: sizeStage & 4 ? 'adult' : 'baby', bornAt, coopAgeMs, careScore,
    origin: { coopId: senderCoopId, coopName: senderCoopName, how: kind === 'spar' || kind === 'entry' || kind === 'team' ? 'copy' : kind }, lineage,
  };
  if (kind === 'spar') return { kind, payload: { pet, senderCoopId, senderCoopName, ...spar! } };
  if (kind === 'entry' || kind === 'team') return { kind, payload: { pet, senderCoopId, senderCoopName, nonce: entryNonce } };
  const payload: SharePayload = { kind, pet, senderCoopId, senderCoopName };
  if (eggId !== undefined) payload.eggId = eggId;
  return { kind, payload };
}

const has = (table: readonly { id: number }[], id: number): boolean => table.some((d) => d.id === id);

function knowsContent(pet: Pet): boolean {
  const g = pet.genes;
  const sp = getSpecies(g.speciesId);
  return (
    !!sp && has(sp.forms, g.formId) && has(sp.patterns, g.patternId) &&
    g.traits.every((t) => has(TRAITS, t)) && has(FOODS, g.favFood) && has(FOODS, g.hatedFood) &&
    has(GAMES, g.favGame) && has(FEARS, g.fear) && has(HABITS, g.habit) &&
    has(SPEECH_STYLES, g.speech) && has(QUIRKS, g.quirk) &&
    pet.lineage.every((p) => getSpecies(p.speciesId) !== undefined)
  );
}

/** A gift names an item this version has: a non-basic food, a dish, a trinket or a decor piece. */
function knowsGift(g: GiftPayload): boolean {
  if (g.item === 'food') return FOODS.some((f) => f.id === g.itemId && !f.basic);
  return has(g.item === 'dish' ? DISHES : g.item === 'decor' ? DECOR : TRINKETS, g.itemId);
}

/** `refused` is a known kind (0..6) outside `accept`; each caller says what that means for it. */
function decodeBytes(code: string, accept: ReadonlySet<number>): Parsed | { error: DecodeError } | { refused: number } {
  const bytes = fromBase64Url(code);
  if (!bytes || bytes.length < 3) return { error: 'corrupt' };
  const n = bytes.length;
  if (crc16(bytes.subarray(0, n - 2)) !== ((bytes[n - 2]! << 8) | bytes[n - 1]!)) return { error: 'corrupt' };
  let parsed: Parsed;
  try {
    parsed = parse(bytes, accept);
  } catch (e) {
    if (e instanceof Refused) return { refused: e.kindIndex };
    if (e instanceof Newer) return { error: 'newer-version' };
    if (e instanceof Corrupt || e instanceof RangeError) return { error: 'corrupt' };
    throw e;
  }
  // A trophy carries pet and coop ids only, no pet content to check; a gift carries an item instead.
  if (parsed.kind === 'gift') {
    if (!knowsGift(parsed.payload)) return { error: 'unknown-content' };
  } else if (parsed.kind !== 'trophy' && !knowsContent(parsed.payload.pet)) return { error: 'unknown-content' };
  return parsed;
}

/** Copy, egg and spar codes read the Game night kinds (3 and 4) as 'game-night'. */
const refusedError = (kindIndex: number): DecodeError =>
  GAME_NIGHT.has(kindIndex) ? 'game-night' : kindIndex === GIFT_KIND ? 'gift' : kindIndex === TEAM_KIND ? 'team' : 'newer-version';

/**
 * Decodes a copy or egg code. Spar codes and unknown kinds give 'newer-version', so adopt never sees them; entry and
 * trophy codes give 'game-night'.
 */
export function decodeShareCode(code: string): DecodeResult {
  const r = decodeBytes(code, COPY_EGG);
  if ('refused' in r) return { ok: false, error: refusedError(r.refused) };
  if ('error' in r) return { ok: false, error: r.error };
  if (r.kind !== 'copy' && r.kind !== 'egg') throw new Error(`unreachable: ${r.kind} parsed as a share code`);
  return { ok: true, payload: r.payload };
}

/** Decodes a copy, egg or spar code. Entry and trophy codes give 'game-night'. */
export function decodeAnyCode(code: string): AnyDecodeResult {
  const r = decodeBytes(code, COPY_EGG_SPAR);
  if ('refused' in r) return { ok: false, error: refusedError(r.refused) };
  if ('error' in r) return { ok: false, error: r.error };
  if (r.kind === 'spar') return { ok: true, kind: 'spar', payload: r.payload };
  if (r.kind === 'copy' || r.kind === 'egg') return { ok: true, kind: r.kind, payload: r.payload };
  throw new Error(`unreachable: ${r.kind} parsed by decodeAnyCode`);
}

/** Decodes an entry or trophy code. Copy, egg and spar codes give 'not-game-night'. */
export function decodeGameNightCode(code: string): GameNightDecodeResult {
  const r = decodeBytes(code, GAME_NIGHT);
  if ('refused' in r) return { ok: false, error: 'not-game-night' };
  if ('error' in r) return { ok: false, error: r.error };
  if (r.kind === 'entry') return { ok: true, kind: 'entry', payload: r.payload };
  if (r.kind === 'trophy') return { ok: true, kind: 'trophy', payload: r.payload };
  throw new Error(`unreachable: ${r.kind} parsed by decodeGameNightCode`);
}

/** Decodes a gift or team code. Every other known kind gives 'not-gift-or-team'. */
export function decodeGiftOrTeam(code: string): GiftOrTeamDecodeResult {
  const r = decodeBytes(code, GIFT_TEAM);
  if ('refused' in r) return { ok: false, error: 'not-gift-or-team' };
  if ('error' in r) return { ok: false, error: r.error };
  if (r.kind === 'gift') return { ok: true, kind: 'gift', payload: r.payload };
  if (r.kind === 'team') return { ok: true, kind: 'team', payload: r.payload };
  throw new Error(`unreachable: ${r.kind} parsed by decodeGiftOrTeam`);
}

export function shareUrl(code: string): string {
  return SHARE_BASE + code;
}

export function sparUrl(code: string): string {
  return SPAR_BASE + code;
}

export function joinUrl(code: string): string {
  return JOIN_BASE + code;
}

export function trophyUrl(code: string): string {
  return TROPHY_BASE + code;
}

export function giftUrl(code: string): string {
  return GIFT_BASE + code;
}

export function teamUrl(code: string): string {
  return TEAM_BASE + code;
}

export type LinkRoute = 'adopt' | 'spar' | 'join' | 'trophy' | 'gift' | 'team';
const LINK_ROUTES: readonly LinkRoute[] = ['adopt', 'spar', 'join', 'trophy', 'gift', 'team'];

/**
 * Pull a code and its route out of pasted or scanned text: a full link (`#/adopt/`, `#/spar/`, `#/join/` or `#/trophy/`),
 * a link with an escaped '#', or a bare code (taken as an adopt code). Words after the code ("… Adopt Fox!") are
 * ignored when the first word decodes; otherwise the pieces are joined, for a code a line break split.
 */
export function extractLink(text: string): { route: LinkRoute; code: string } | null {
  let route: LinkRoute = 'adopt';
  let rest = text;
  search: for (const r of LINK_ROUTES) {
    for (const marker of [`#/${r}/`, `%23/${r}/`]) {
      const at = text.indexOf(marker);
      if (at >= 0) {
        route = r;
        rest = text.slice(at + marker.length);
        break search;
      }
    }
  }
  const tidy = (s: string): string => s.replace(/[^A-Za-z0-9_-]+$/, '');
  const first = tidy(rest.trim().split(/\s+/)[0] ?? '');
  // Only a CRC failure means "not a whole code": newer or unknown content is still the right code to report on.
  const d = first.length >= 20 ? decodeAnyCode(first) : null;
  const code = d && (d.ok || d.error !== 'corrupt') ? first : tidy(rest.replace(/\s+/g, ''));
  return code.length >= 20 ? { route, code } : null;
}

/** Pull a share code out of pasted text: a full share URL, a URL with an escaped '#', or a bare code. Other links give null. */
export function extractCode(text: string): string | null {
  const link = extractLink(text);
  return link?.route === 'adopt' ? link.code : null;
}
