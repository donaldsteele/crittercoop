import { FEARS, FOODS, GAMES, HABITS, QUIRKS, SPEECH_STYLES, TRAITS, getSpecies } from '../data';
import { ByteReader, ByteWriter, crc16, fromBase64Url, toBase64Url } from './bytes';
import { bytesToHex, hexToBytes } from './hash';
import { COOP_NAME_MAX, NAME_CHARSET, PET_NAME_MAX, sanitizeName } from './names';
import type { CoopId, EggId, Genes, ParentRef, Pet, Size } from './types';

// Share code v1. The byte layout is frozen from the first public deploy: never change how v1 is
// read or written. Later versions must keep the version byte first and the CRC-16 last, so that a
// v1 app reports them as 'newer-version' rather than 'corrupt'.

export type ShareKind = 'copy' | 'egg';
export interface SharePayload { kind: ShareKind; pet: Pet; senderCoopId: CoopId; senderCoopName: string; eggId?: EggId }
export type DecodeResult =
  | { ok: true; payload: SharePayload }
  | { ok: false; error: 'corrupt' | 'newer-version' | 'unknown-content' };

const VERSION = 1;
const EPOCH_MS = Date.UTC(2026, 0, 1);
const MINUTE_MS = 60_000;
const U32_MAX = 0xffffffff;
const KINDS: readonly ShareKind[] = ['copy', 'egg'];
const SIZES: readonly Size[] = ['small', 'normal', 'chonky'];
const SHARE_BASE = 'https://crittercoop.com/#/adopt/';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(v) || 0));

function writeHex(w: ByteWriter, hex: string, bytes: number, what: string): void {
  if (hex.length !== bytes * 2) throw new Error(`${what} must be ${bytes * 2} hex chars`);
  w.bytes(hexToBytes(hex));
}

function writeName(w: ByteWriter, raw: string, max: number): void {
  const name = sanitizeName(raw, max);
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

function readName(r: ByteReader, max: number): string {
  const len = r.u8();
  if (len > max) throw new Corrupt();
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
  if ((acc & ((1 << bits) - 1)) !== 0) throw new Corrupt();
  return name;
}

export function encodeShareBytes(p: SharePayload): Uint8Array {
  const { pet } = p;
  const g = pet.genes;
  if (pet.lineage.length > 2) throw new Error('at most 2 parents');
  const w = new ByteWriter();
  w.u8(VERSION);
  w.u8(KINDS.indexOf(p.kind));
  writeHex(w, pet.id, 6, 'pet id');
  writeHex(w, p.senderCoopId, 4, 'coop id');
  w.u8((p.eggId !== undefined ? 1 : 0) | (pet.lineage.length << 1));
  if (p.eggId !== undefined) writeHex(w, p.eggId, 6, 'egg id');
  w.u8(g.speciesId);
  w.u8(g.formId);
  w.u8(g.patternId);
  w.u8(SIZES.indexOf(g.size) | (pet.stage === 'adult' ? 4 : 0));
  w.u32(pet.seed >>> 0);
  for (const id of [...g.traits, g.favFood, g.hatedFood, g.favGame, g.fear, g.habit, g.speech, g.quirk]) w.u8(id);
  for (const v of [pet.stats.brawn, pet.stats.speed, pet.stats.wits, pet.stats.charm]) w.u8(clamp(v, 0, 100));
  w.i16(clamp(pet.careScore, -0x8000, 0x7fff));
  w.u32(clamp((pet.bornAt - EPOCH_MS) / MINUTE_MS, 0, U32_MAX));
  w.u32(clamp(pet.coopAgeMs / MINUTE_MS, 0, U32_MAX));
  writeName(w, pet.name, PET_NAME_MAX);
  writeName(w, p.senderCoopName, COOP_NAME_MAX);
  for (const parent of pet.lineage) {
    writeHex(w, parent.shortId, 4, 'parent short id');
    w.u8(parent.speciesId);
    writeName(w, parent.name, PET_NAME_MAX);
  }
  w.u16(0);
  const body = w.finish();
  w.u16(crc16(body));
  return w.finish();
}

export function encodeShareCode(p: SharePayload): string {
  return toBase64Url(encodeShareBytes(p));
}

function parse(bytes: Uint8Array): SharePayload {
  const r = new ByteReader(bytes);
  const version = r.u8();
  if (version > VERSION) throw new Newer();
  if (version !== VERSION) throw new Corrupt();
  const kind = KINDS[r.u8()];
  if (!kind) throw new Corrupt();
  const id = bytesToHex(r.bytes(6));
  const senderCoopId = bytesToHex(r.bytes(4));
  const flags = r.u8();
  const parentCount = (flags >>> 1) & 3;
  if (flags & 0xf8 || parentCount > 2) throw new Newer();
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
  const name = readName(r, PET_NAME_MAX);
  const senderCoopName = readName(r, COOP_NAME_MAX);
  const lineage: ParentRef[] = [];
  for (let i = 0; i < parentCount; i++) {
    lineage.push({ shortId: bytesToHex(r.bytes(4)), speciesId: r.u8(), name: readName(r, PET_NAME_MAX) });
  }
  if (r.u16() !== 0) throw new Newer();
  if (r.remaining !== 2) throw new Corrupt();

  const genes: Genes = {
    speciesId, formId, patternId, size, traits: [t0!, t1!],
    favFood: favFood!, hatedFood: hatedFood!, favGame: favGame!, fear: fear!, habit: habit!, speech: speech!, quirk: quirk!,
  };
  const pet: Pet = {
    id, name, seed, genes, stats: { brawn: brawn!, speed: speed!, wits: wits!, charm: charm! },
    stage: sizeStage & 4 ? 'adult' : 'baby', bornAt, coopAgeMs, careScore,
    origin: { coopId: senderCoopId, coopName: senderCoopName, how: kind }, lineage,
  };
  const payload: SharePayload = { kind, pet, senderCoopId, senderCoopName };
  if (eggId !== undefined) payload.eggId = eggId;
  return payload;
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

export function decodeShareCode(code: string): DecodeResult {
  const bytes = fromBase64Url(code);
  if (!bytes || bytes.length < 3) return { ok: false, error: 'corrupt' };
  const n = bytes.length;
  if (crc16(bytes.subarray(0, n - 2)) !== ((bytes[n - 2]! << 8) | bytes[n - 1]!)) return { ok: false, error: 'corrupt' };
  let payload: SharePayload;
  try {
    payload = parse(bytes);
  } catch (e) {
    if (e instanceof Newer) return { ok: false, error: 'newer-version' };
    if (e instanceof Corrupt || e instanceof RangeError) return { ok: false, error: 'corrupt' };
    throw e;
  }
  if (!knowsContent(payload.pet)) return { ok: false, error: 'unknown-content' };
  return { ok: true, payload };
}

export function shareUrl(code: string): string {
  return SHARE_BASE + code;
}

/** Pull a share code out of pasted text: a full share URL, a URL with an escaped '#', or a bare code. */
export function extractCode(text: string): string | null {
  let rest = text;
  for (const marker of ['#/adopt/', '%23/adopt/']) {
    const at = text.indexOf(marker);
    if (at >= 0) {
      rest = text.slice(at + marker.length);
      break;
    }
  }
  const code = rest.replace(/\s+/g, '').replace(/[^A-Za-z0-9_-]+$/, '');
  return code.length >= 20 ? code : null;
}
