import { describe, expect, it } from 'vitest';
import fixtures from '../../tests/fixtures/sharecodes.v1.json';
import fixturesM4 from '../../tests/fixtures/sharecodes.m4.json';
import fixturesM5 from '../../tests/fixtures/sharecodes.m5.json';
import { TRAITS, getSpecies } from '../data';
import { rollPet } from './generate';
import { crc16, fromBase64Url, toBase64Url } from './bytes';
import { NAME_CHARSET } from './names';
import {
  decodeAnyCode, decodeShareCode, encodeShareBytes, encodeShareCode, encodeSparBytes, encodeSparCode, extractCode,
  extractLink, shareUrl, sparUrl,
} from './sharecode';
import type { SharePayload, SparPayload } from './sharecode';
import type { Pet } from './types';

const EPOCH = Date.UTC(2026, 0, 1);
const MIN = 60_000;

function pet(over: Partial<Pet> = {}): Pet {
  return {
    id: '0123456789ab',
    name: 'Biscuit',
    seed: 0xdeadbeef,
    genes: {
      speciesId: 1, formId: 2, patternId: 1, size: 'chonky',
      traits: [3, 7], favFood: 2, hatedFood: 3, favGame: 1, fear: 1, habit: 1, speech: 1, quirk: 1,
    },
    stats: { brawn: 12, speed: 40, wits: 100, charm: 0 },
    stage: 'adult',
    bornAt: EPOCH + 1234 * MIN + 29_999,
    coopAgeMs: 98 * MIN + 30_000,
    careScore: -321,
    origin: { coopId: 'aaaaaaaa', coopName: 'Old Coop', how: 'hatched' },
    lineage: [],
    ...over,
  };
}

const copy: SharePayload = { kind: 'copy', pet: pet(), senderCoopId: 'c0ffee00', senderCoopName: 'Moon barn' };

/** What a decoder should give back for `p`: times rounded to the minute, origin rewritten. */
function expected(p: SharePayload): SharePayload {
  return {
    ...p,
    pet: {
      ...p.pet,
      bornAt: EPOCH + Math.round((p.pet.bornAt - EPOCH) / MIN) * MIN,
      coopAgeMs: Math.round(p.pet.coopAgeMs / MIN) * MIN,
      origin: { coopId: p.senderCoopId, coopName: p.senderCoopName, how: p.kind },
    },
  };
}

/** Recompute the trailing CRC of `b` (in place) and return the code. */
function withCrc(b: Uint8Array): string {
  const c = crc16(b.subarray(0, b.length - 2));
  b[b.length - 2] = c >>> 8;
  b[b.length - 1] = c & 0xff;
  return toBase64Url(b);
}

/** Change one byte of a valid encoding, recompute the CRC, and return the code. */
function patched(p: SharePayload, at: number, value: number): string {
  const b = encodeShareBytes(p);
  b[at] = value;
  return withCrc(b);
}

// Offsets in `copy`'s encoding (no egg ID): pet name length at 44, "Biscuit" packed in 45..50,
// coop name length at 51, "Moon barn" packed in 52..58.
const PET_NAME_AT = 44;
const COOP_NAME_AT = 51;

/** Overwrite character `index` of the packed name whose length byte is at `lenAt`. */
function setNameChar(b: Uint8Array, lenAt: number, index: number, ch: string): void {
  const code = NAME_CHARSET.indexOf(ch);
  for (let i = 0; i < 6; i++) {
    const bit = index * 6 + i;
    const byte = lenAt + 1 + (bit >> 3);
    const mask = 0x80 >> (bit & 7);
    b[byte] = code & (0x20 >> i) ? b[byte]! | mask : b[byte]! & ~mask;
  }
}

/** Replace the name whose length byte is at `lenAt` (and spans `packed` bytes) with an empty one. */
function emptyNameAt(b: Uint8Array, lenAt: number, packed: number): string {
  const out = new Uint8Array(b.length - packed);
  out.set(b.subarray(0, lenAt));
  out[lenAt] = 0;
  out.set(b.subarray(lenAt + 1 + packed), lenAt + 1);
  return withCrc(out);
}

describe('bytes', () => {
  it('crc16 is CCITT-FALSE', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0x29b1);
  });

  it('base64url round-trips without padding', () => {
    for (let n = 0; n < 8; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 97 + 251) & 0xff);
      const s = toBase64Url(b);
      expect(s).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(fromBase64Url(s)).toEqual(b);
    }
    expect(toBase64Url(Uint8Array.of(0xfb, 0xff))).toBe('-_8');
    expect(fromBase64Url('ab=c')).toBeNull();
    expect(fromBase64Url('a')).toBeNull();
  });
});

describe('share code v1', () => {
  it('copy round-trips', () => {
    const r = decodeShareCode(encodeShareCode(copy));
    expect(r).toEqual({ ok: true, payload: expected(copy) });
  });

  it('egg round-trips with eggId', () => {
    const egg: SharePayload = {
      kind: 'egg',
      pet: pet({
        name: 'Moon-Pie 2',
        stage: 'baby',
        genes: { ...pet().genes, speciesId: 6, formId: 4, size: 'small' },
        lineage: [
          { shortId: '89abcdef', speciesId: 6, name: 'Mum' },
          { shortId: '01234567', speciesId: 3, name: 'Dad Two' },
        ],
      }),
      senderCoopId: 'deadbeef',
      senderCoopName: 'Far Away Coop',
      eggId: 'fedcba987654',
    };
    const r = decodeShareCode(encodeShareCode(egg));
    expect(r).toEqual({ ok: true, payload: expected(egg) });
  });

  it('sanitizes and clamps on encode', () => {
    const wild: SharePayload = {
      ...copy,
      senderCoopName: 'Zoë’s Wonderful Coop!!',
      pet: pet({
        name: 'Zoë 🦊 the  Great!',
        careScore: 99999,
        stats: { brawn: 140, speed: -5, wits: 50.6, charm: 3 },
        bornAt: EPOCH - 10 * MIN,
        lineage: [{ shortId: '89abcdef', speciesId: 2, name: 'Sir Wobbleton the Third' }],
      }),
    };
    const r = decodeShareCode(encodeShareCode(wild));
    if (!r.ok) throw new Error(r.error);
    expect(r.payload.senderCoopName).toBe('Zoes Wonderful C');
    expect(r.payload.pet.name).toBe('Zoe the Grea');
    expect(r.payload.pet.careScore).toBe(32767);
    expect(r.payload.pet.stats).toEqual({ brawn: 100, speed: 0, wits: 51, charm: 3 });
    expect(r.payload.pet.bornAt).toBe(EPOCH);
    expect(r.payload.pet.lineage[0]!.name).toBe('Sir Wobbleto');
  });

  it('worst case fits', () => {
    const worst: SharePayload = {
      kind: 'egg',
      pet: pet({
        name: 'Abcdefghijkl',
        lineage: [
          { shortId: '89abcdef', speciesId: 1, name: 'Mnopqrstuvwx' },
          { shortId: '01234567', speciesId: 1, name: 'Yzabcdefghij' },
        ],
      }),
      senderCoopId: 'deadbeef',
      senderCoopName: 'Abcdefghijklmnop',
      eggId: 'fedcba987654',
    };
    const bytes = encodeShareBytes(worst);
    expect(bytes.length).toBe(107);
    expect(bytes.length).toBeLessThanOrEqual(120);
    expect(shareUrl(encodeShareCode(worst)).length).toBeLessThanOrEqual(200);
  });

  it('one changed character is corrupt', () => {
    const code = encodeShareCode(copy);
    const i = Math.floor(code.length / 2);
    const swapped = code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1);
    expect(decodeShareCode(swapped)).toEqual({ ok: false, error: 'corrupt' });
  });

  it('truncated is corrupt', () => {
    const code = encodeShareCode(copy);
    expect(decodeShareCode(code.slice(0, -4))).toEqual({ ok: false, error: 'corrupt' });
  });

  it("'' is corrupt", () => {
    expect(decodeShareCode('')).toEqual({ ok: false, error: 'corrupt' });
  });

  it("'hello world' is corrupt", () => {
    expect(decodeShareCode('hello world')).toEqual({ ok: false, error: 'corrupt' });
  });

  it('version 2 is newer-version', () => {
    expect(decodeShareCode(patched(copy, 0, 2))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('non-zero reserved is newer-version', () => {
    const len = encodeShareBytes(copy).length;
    expect(decodeShareCode(patched(copy, len - 4, 1))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('set must-be-zero flag bits are newer-version', () => {
    expect(decodeShareCode(patched(copy, 12, 0x08))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeShareCode(patched(copy, 16, 0x08))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('version 0 is corrupt', () => {
    expect(decodeShareCode(patched(copy, 0, 0))).toEqual({ ok: false, error: 'corrupt' });
  });

  it('kind 2 (spar) and unknown kind 5 are newer-version for decodeShareCode; kind 3 (entry) is game-night', () => {
    expect(decodeShareCode(patched(copy, 1, 2))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeShareCode(patched(copy, 1, 3))).toEqual({ ok: false, error: 'game-night' });
    expect(decodeShareCode(patched(copy, 1, 5))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeShareCode(patched(copy, 1, 255))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('kind and egg-id flag must agree', () => {
    expect(decodeShareCode(patched(copy, 1, 1))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeShareCode(patched(copy, 12, 0x01))).toEqual({ ok: false, error: 'corrupt' });
    const egg: SharePayload = { ...copy, kind: 'egg', eggId: 'fedcba987654' };
    expect(decodeShareCode(patched(egg, 1, 0))).toEqual({ ok: false, error: 'corrupt' });
  });

  it('encoder rejects kind and eggId that disagree', () => {
    expect(() => encodeShareBytes({ ...copy, kind: 'egg' })).toThrow();
    expect(() => encodeShareBytes({ ...copy, eggId: 'fedcba987654' })).toThrow();
  });

  it('the setNameChar helper edits the right character', () => {
    const b = encodeShareBytes(copy);
    setNameChar(b, PET_NAME_AT, 0, 'M');
    const r = decodeShareCode(withCrc(b));
    expect(r.ok && r.payload.pet.name).toBe('Miscuit');
  });

  it('non-canonical names are corrupt', () => {
    const lead = encodeShareBytes(copy);
    setNameChar(lead, PET_NAME_AT, 0, ' ');
    expect(decodeShareCode(withCrc(lead))).toEqual({ ok: false, error: 'corrupt' });
    const trail = encodeShareBytes(copy);
    setNameChar(trail, PET_NAME_AT, 6, ' ');
    expect(decodeShareCode(withCrc(trail))).toEqual({ ok: false, error: 'corrupt' });
    const double = encodeShareBytes(copy);
    setNameChar(double, COOP_NAME_AT, 5, ' ');
    expect(decodeShareCode(withCrc(double))).toEqual({ ok: false, error: 'corrupt' });
  });

  it('non-canonical parent name is corrupt', () => {
    const p: SharePayload = { ...copy, pet: pet({ lineage: [{ shortId: '89abcdef', speciesId: 1, name: 'Mum' }] }) };
    const b = encodeShareBytes(p);
    // Parent: short ID 59..62, species 63, name length 64.
    setNameChar(b, 64, 0, ' ');
    expect(decodeShareCode(withCrc(b))).toEqual({ ok: false, error: 'corrupt' });
  });

  it('empty pet or coop name is corrupt; empty parent name is allowed', () => {
    expect(decodeShareCode(emptyNameAt(encodeShareBytes(copy), PET_NAME_AT, 6))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeShareCode(emptyNameAt(encodeShareBytes(copy), COOP_NAME_AT, 7))).toEqual({ ok: false, error: 'corrupt' });
    const p: SharePayload = { ...copy, pet: pet({ lineage: [{ shortId: '89abcdef', speciesId: 1, name: '!!' }] }) };
    const r = decodeShareCode(encodeShareCode(p));
    expect(r.ok && r.payload.pet.lineage[0]!.name).toBe('');
  });

  it('encoder rejects empty pet or coop names and out-of-range IDs', () => {
    expect(() => encodeShareBytes({ ...copy, pet: pet({ name: '🦊' }) })).toThrow();
    expect(() => encodeShareBytes({ ...copy, senderCoopName: '  ' })).toThrow();
    expect(() => encodeShareBytes({ ...copy, pet: pet({ genes: { ...pet().genes, speciesId: 256 } }) })).toThrow();
    expect(() => encodeShareBytes({ ...copy, pet: pet({ genes: { ...pet().genes, quirk: 300 } }) })).toThrow();
    expect(() => encodeShareBytes({ ...copy, pet: pet({ genes: { ...pet().genes, traits: [3, -1] } }) })).toThrow();
    expect(() =>
      encodeShareBytes({ ...copy, pet: pet({ lineage: [{ shortId: '89abcdef', speciesId: 999, name: 'Mum' }] }) }),
    ).toThrow();
  });

  it('new species round-trip', () => {
    for (let speciesId = 7; speciesId <= 12; speciesId++) {
      const rolled = rollPet({
        id: '0123456789ab', speciesId, seed: 4242 + speciesId, now: EPOCH + 5 * MIN,
        origin: { coopId: 'aaaaaaaa', coopName: 'Old Coop', how: 'hatched' },
      });
      const asCopy: SharePayload = { kind: 'copy', pet: rolled, senderCoopId: 'c0ffee00', senderCoopName: 'Moon barn' };
      const asEgg: SharePayload = { kind: 'egg', pet: rolled, senderCoopId: 'c0ffee00', senderCoopName: 'Moon barn', eggId: 'fedcba987654' };
      for (const p of [asCopy, asEgg]) {
        expect(decodeShareCode(encodeShareCode(p)), `species ${speciesId} ${p.kind}`).toEqual({ ok: true, payload: expected(p) });
      }
    }
  });

  it('hybrid round-trip', () => {
    for (let speciesId = 13; speciesId <= 20; speciesId++) {
      const rolled = rollPet({
        id: '0123456789ab', speciesId, seed: 4242 + speciesId, now: EPOCH + 5 * MIN,
        origin: { coopId: 'aaaaaaaa', coopName: 'Old Coop', how: 'hatched' },
      });
      expect(rolled.genes.speciesId).toBe(speciesId);
      const asCopy: SharePayload = { kind: 'copy', pet: rolled, senderCoopId: 'c0ffee00', senderCoopName: 'Moon barn' };
      const asEgg: SharePayload = { kind: 'egg', pet: rolled, senderCoopId: 'c0ffee00', senderCoopName: 'Moon barn', eggId: 'fedcba987654' };
      for (const p of [asCopy, asEgg]) {
        expect(decodeShareCode(encodeShareCode(p)), `species ${speciesId} ${p.kind}`).toEqual({ ok: true, payload: expected(p) });
      }
    }
  });

  it('species 200 and 21 are unknown-content', () => {
    expect(getSpecies(200)).toBeUndefined();
    expect(getSpecies(21)).toBeUndefined();
    expect(decodeShareCode(patched(copy, 13, 21))).toEqual({ ok: false, error: 'unknown-content' });
    expect(decodeShareCode(patched(copy, 13, 200))).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('trait 99 is unknown-content', () => {
    expect(TRAITS.some((t) => t.id === 99)).toBe(false);
    expect(decodeShareCode(patched(copy, 21, 99))).toEqual({ ok: false, error: 'unknown-content' });
  });
});

describe('spar codes (kind 2)', () => {
  const spar: SparPayload = {
    pet: pet(), senderCoopId: 'c0ffee00', senderCoopName: 'Moon barn',
    plan: ['trick', 'guard', 'pounce'], nonce: 0xfedcba98, simVersion: 1, replyTo: 0x01234567,
  };
  // Offsets counted back from the end of a spar encoding: plan, nonce (4), simVersion, replyTo (4), reserved (2), CRC (2).
  const PLAN_FROM_END = 14;
  const SIM_FROM_END = 9;
  const REPLY_FROM_END = 8;
  // Offsets from the start, as in a copy code: kind 1, flags 12, species 13.
  const KIND_AT = 1;
  const FLAGS_AT = 12;
  const SPECIES_AT = 13;

  function patchedSpar(p: SparPayload, at: number, value: number): string {
    const b = encodeSparBytes(p);
    b[at < 0 ? b.length + at : at] = value;
    return withCrc(b);
  }

  it('round-trips plan, nonce and simVersion', () => {
    const r = decodeAnyCode(encodeSparCode(spar));
    if (!r.ok || r.kind !== 'spar') throw new Error(JSON.stringify(r));
    expect(r.payload.plan).toEqual(spar.plan);
    expect(r.payload.nonce).toBe(spar.nonce);
    expect(r.payload.simVersion).toBe(1);
    expect(r.payload.senderCoopId).toBe(spar.senderCoopId);
    expect(r.payload.senderCoopName).toBe(spar.senderCoopName);
    const want = expected({ kind: 'copy', pet: spar.pet, senderCoopId: spar.senderCoopId, senderCoopName: spar.senderCoopName });
    expect(r.payload.pet).toEqual(want.pet);
    expect(r.payload.pet.origin).toEqual({ coopId: 'c0ffee00', coopName: 'Moon barn', how: 'copy' });
  });

  it('round-trips replyTo: 0 for an opener, any u32 for a reply', () => {
    for (const replyTo of [0, 1, 0x01234567, 0xffffffff]) {
      const r = decodeAnyCode(encodeSparCode({ ...spar, replyTo }));
      expect(r.ok && r.kind === 'spar' && r.payload.replyTo).toBe(replyTo);
    }
  });

  it('writes replyTo big-endian after simVersion, before the reserved u16', () => {
    const b = encodeSparBytes(spar);
    expect(Array.from(b.subarray(b.length - REPLY_FROM_END, b.length - 4))).toEqual([0x01, 0x23, 0x45, 0x67]);
  });

  it('encoder rejects a replyTo that is not a u32', () => {
    expect(() => encodeSparBytes({ ...spar, replyTo: -1 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, replyTo: 2 ** 32 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, replyTo: 0.5 })).toThrow();
  });

  it('round-trips nonce 0 and 0xffffffff', () => {
    for (const nonce of [0, 0xffffffff]) {
      const r = decodeAnyCode(encodeSparCode({ ...spar, nonce }));
      expect(r.ok && r.kind === 'spar' && r.payload.nonce).toBe(nonce);
    }
  });

  it('is the copy layout with kind 2, then plan, nonce, simVersion and replyTo before reserved and CRC', () => {
    const s = encodeSparBytes(spar);
    const c = encodeShareBytes({ kind: 'copy', pet: spar.pet, senderCoopId: spar.senderCoopId, senderCoopName: spar.senderCoopName });
    expect(s.length).toBe(c.length + 10);
    expect(s[KIND_AT]).toBe(2);
    expect(Array.from(s.subarray(2, c.length - 4))).toEqual(Array.from(c.subarray(2, c.length - 4)));
    expect(Array.from(s.subarray(c.length - 4, c.length + 6))).toEqual([0b00_01_10, 0xfe, 0xdc, 0xba, 0x98, 1, 0x01, 0x23, 0x45, 0x67]);
    expect(Array.from(s.subarray(s.length - 4, s.length - 2))).toEqual([0, 0]);
  });

  it('packs the plan as round1 | round2 << 2 | round3 << 4', () => {
    const b = encodeSparBytes(spar);
    expect(b[b.length - PLAN_FROM_END]).toBe(0b00_01_10);
    const b2 = encodeSparBytes({ ...spar, plan: ['pounce', 'trick', 'guard'] });
    expect(b2[b2.length - PLAN_FROM_END]).toBe(0b01_10_00);
  });

  it('a move value of 3 is corrupt', () => {
    expect(decodeAnyCode(patchedSpar(spar, -PLAN_FROM_END, 0b00_01_11))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeAnyCode(patchedSpar(spar, -PLAN_FROM_END, 0b11_01_10))).toEqual({ ok: false, error: 'corrupt' });
  });

  it('plan bits 6-7 set are newer-version', () => {
    expect(decodeAnyCode(patchedSpar(spar, -PLAN_FROM_END, 0b01_00_01_10))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeAnyCode(patchedSpar(spar, -PLAN_FROM_END, 0b10_00_01_10))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('simVersion 0 is corrupt and 2 is newer-version', () => {
    expect(decodeAnyCode(patchedSpar(spar, -SIM_FROM_END, 0))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeAnyCode(patchedSpar(spar, -SIM_FROM_END, 2))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('the egg flag set on kind 2 is corrupt', () => {
    expect(decodeAnyCode(patchedSpar(spar, FLAGS_AT, 0x01))).toEqual({ ok: false, error: 'corrupt' });
  });

  it('an unknown kind index 5 is newer-version from decodeAnyCode; kind 3 (entry) is game-night', () => {
    expect(decodeAnyCode(patched(copy, KIND_AT, 5))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeAnyCode(patchedSpar(spar, KIND_AT, 5))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeAnyCode(patchedSpar(spar, KIND_AT, 3))).toEqual({ ok: false, error: 'game-night' });
  });

  it('decodeShareCode gives newer-version for a spar code, so adopt never sees spar', () => {
    expect(decodeShareCode(encodeSparCode(spar))).toEqual({ ok: false, error: 'newer-version' });
  });

  it('decodeAnyCode reports copy and egg codes with their kind', () => {
    expect(decodeAnyCode(encodeShareCode(copy))).toEqual({ ok: true, kind: 'copy', payload: expected(copy) });
    const egg: SharePayload = { ...copy, kind: 'egg', eggId: 'fedcba987654' };
    expect(decodeAnyCode(encodeShareCode(egg))).toEqual({ ok: true, kind: 'egg', payload: expected(egg) });
  });

  it('decodeAnyCode reports corrupt and unknown-content like decodeShareCode', () => {
    const code = encodeSparCode(spar);
    expect(decodeAnyCode(code.slice(0, -4))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeAnyCode('')).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeAnyCode(patchedSpar(spar, SPECIES_AT, 200))).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('encoder rejects bad plans, nonces and sim versions', () => {
    expect(() => encodeSparBytes({ ...spar, plan: ['pounce', 'guard'] as unknown as SparPayload['plan'] })).toThrow();
    expect(() => encodeSparBytes({ ...spar, plan: ['pounce', 'guard', 'kick'] as unknown as SparPayload['plan'] })).toThrow();
    expect(() => encodeSparBytes({ ...spar, nonce: -1 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, nonce: 2 ** 32 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, nonce: 1.5 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, simVersion: 0 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, simVersion: 2 })).toThrow();
    expect(() => encodeSparBytes({ ...spar, pet: pet({ name: '🦊' }) })).toThrow();
  });

  it('worst case (2 parents, max-length names) fits in 120 bytes', () => {
    const worst: SparPayload = {
      ...spar,
      pet: pet({
        name: 'Abcdefghijkl',
        lineage: [
          { shortId: '89abcdef', speciesId: 1, name: 'Mnopqrstuvwx' },
          { shortId: '01234567', speciesId: 1, name: 'Yzabcdefghij' },
        ],
      }),
      senderCoopName: 'Abcdefghijklmnop',
    };
    const bytes = encodeSparBytes(worst);
    expect(bytes.length).toBe(111);
    expect(bytes.length).toBeLessThanOrEqual(120);
    const r = decodeAnyCode(encodeSparCode(worst));
    expect(r.ok && r.kind).toBe('spar');
    expect(sparUrl(encodeSparCode(worst)).length).toBeLessThanOrEqual(200);
  });

  it('sparUrl uses https://crittercoop.com/#/spar/', () => {
    const code = encodeSparCode(spar);
    expect(sparUrl(code)).toBe(`https://crittercoop.com/#/spar/${code}`);
    expect(extractLink(sparUrl(code))).toEqual({ route: 'spar', code });
  });
});

describe('extractCode', () => {
  const code = encodeShareCode(copy);
  const url = shareUrl(code);

  it('shareUrl uses https://crittercoop.com/#/adopt/', () => {
    expect(url).toBe(`https://crittercoop.com/#/adopt/${code}`);
  });

  it('handles the full URL', () => {
    expect(extractCode(url)).toBe(code);
  });

  it('handles the URL plus a trailing dot', () => {
    expect(extractCode(url + '.')).toBe(code);
  });

  it('handles a newline inside the code', () => {
    expect(extractCode(url.slice(0, -10) + '\n' + url.slice(-10))).toBe(code);
  });

  it('handles an escaped hash', () => {
    expect(extractCode(`https://crittercoop.com/%23/adopt/${code}`)).toBe(code);
  });

  it('handles the bare code', () => {
    expect(extractCode(code)).toBe(code);
  });

  it("gives null for 'hello'", () => {
    expect(extractCode('hello')).toBeNull();
  });

  it('gives null for a spar link, which is not an adopt code', () => {
    expect(extractCode(`https://crittercoop.com/#/spar/${code}`)).toBeNull();
  });
});

describe('extractLink', () => {
  const code = encodeShareCode(copy);

  it('tells adopt and spar links apart', () => {
    expect(extractLink(shareUrl(code))).toEqual({ route: 'adopt', code });
    expect(extractLink(`https://crittercoop.com/#/spar/${code}`)).toEqual({ route: 'spar', code });
    expect(extractLink(`https://crittercoop.com/%23/spar/${code}.`)).toEqual({ route: 'spar', code });
  });

  it('treats a bare code as an adopt code', () => {
    expect(extractLink(code)).toEqual({ route: 'adopt', code });
  });

  it('gives null for text without a code', () => {
    expect(extractLink('https://crittercoop.com/#/spar/short')).toBeNull();
  });

  it('ignores words after the link', () => {
    expect(extractLink(`${shareUrl(code)} Adopt Fox!`)).toEqual({ route: 'adopt', code });
    expect(extractLink(`Look: https://crittercoop.com/#/spar/${code}\nSpar me, Pip wants a rematch.`)).toEqual({ route: 'spar', code });
    expect(extractLink(`${code} Adopt Fox!`)).toEqual({ route: 'adopt', code });
  });

  it('still joins a code that a line break split, when the first piece does not decode', () => {
    expect(extractLink(`${shareUrl(code.slice(0, 30))}\n${code.slice(30)}`)).toEqual({ route: 'adopt', code });
    expect(extractLink(`${code.slice(0, 30)} ${code.slice(30)}.`)).toEqual({ route: 'adopt', code });
  });
});

describe('compatibility fixtures', () => {
  it('compatibility fixtures decode unchanged', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(6);
    for (const f of fixtures as { code: string; payload: SharePayload }[]) {
      expect(decodeShareCode(f.code)).toEqual({ ok: true, payload: f.payload });
    }
  });

  it('sharecodes.m4.json decodes to its payloads', () => {
    const list = fixturesM4 as { code: string; payload: SharePayload }[];
    expect(list.length).toBeGreaterThanOrEqual(4);
    for (const f of list) {
      expect(decodeShareCode(f.code)).toEqual({ ok: true, payload: f.payload });
      expect(encodeShareCode(f.payload)).toBe(f.code);
      expect(f.payload.pet.stage).toBe('adult');
    }
    const traits = new Set(list.flatMap((f) => f.payload.pet.genes.traits));
    expect(traits.has(21) && traits.has(22)).toBe(true);
  });

  it('sharecodes.m5.json decodes to its payloads', () => {
    const list = fixturesM5 as { code: string; payload: SharePayload; newSpecies: boolean }[];
    expect(list.length).toBeGreaterThanOrEqual(5);
    for (const f of list) {
      expect(decodeShareCode(f.code)).toEqual({ ok: true, payload: f.payload });
      expect(encodeShareCode(f.payload)).toBe(f.code);
      const species = [f.payload.pet.genes.speciesId, ...f.payload.pet.lineage.map((p) => p.speciesId)];
      expect(f.newSpecies, f.code).toBe(species.some((id) => id > 6));
    }
    // A real hybrid, a hybrid's child, and a blended child of two old species.
    expect(list.some((f) => f.payload.pet.genes.speciesId >= 13 && f.payload.pet.genes.speciesId <= 20)).toBe(true);
    expect(list.some((f) => f.payload.pet.genes.speciesId <= 6 && f.payload.pet.lineage.some((p) => p.speciesId >= 13))).toBe(true);
    expect(list.some((f) => !f.newSpecies && f.payload.pet.lineage.length === 2)).toBe(true);
  });

  it('an aloof adult round-trips', () => {
    const p: SharePayload = { ...copy, pet: pet({ stage: 'adult', genes: { ...pet().genes, traits: [21, 7] } }) };
    expect(decodeShareCode(encodeShareCode(p))).toEqual({ ok: true, payload: expected(p) });
  });

  it('fixture payloads re-encode to the same code', () => {
    for (const f of fixtures as { code: string; payload: SharePayload }[]) {
      expect(encodeShareCode(f.payload)).toBe(f.code);
    }
  });
});
