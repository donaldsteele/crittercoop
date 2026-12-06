import { describe, expect, it } from 'vitest';
import sharecodesV1 from '../../tests/fixtures/sharecodes.v1.json';
import sharecodesM2 from '../../tests/fixtures/sharecodes.m2.json';
import sharecodesM4 from '../../tests/fixtures/sharecodes.m4.json';
import sharecodesM5 from '../../tests/fixtures/sharecodes.m5.json';
import sharecodesM12 from '../../tests/fixtures/sharecodes.m12.json';
import sparV1 from '../../tests/fixtures/spar.v1.json';
import sparM2 from '../../tests/fixtures/spar.m2.json';
import sparM4 from '../../tests/fixtures/spar.m4.json';
import sparM5 from '../../tests/fixtures/spar.m5.json';
import { crc16, fromBase64Url, toBase64Url } from './bytes';
import {
  decodeAnyCode, decodeGameNightCode, decodeShareCode, encodeEntryCode, encodeShareCode, encodeSparCode, encodeTrophyCode,
  extractCode, extractLink, joinUrl, trophyUrl,
} from './sharecode';
import type { EntryPayload, SharePayload, TrophyPayload } from './sharecode';
import type { Pet } from './types';

const EPOCH = Date.UTC(2026, 0, 1);
const MIN = 60_000;

const pet: Pet = {
  id: '0123456789ab',
  name: 'Biscuit',
  seed: 0xdeadbeef,
  genes: {
    speciesId: 1, formId: 2, patternId: 1, size: 'chonky',
    traits: [3, 7], favFood: 2, hatedFood: 3, favGame: 1, fear: 1, habit: 1, speech: 1, quirk: 1,
  },
  stats: { brawn: 12, speed: 40, wits: 100, charm: 0 },
  stage: 'adult',
  bornAt: EPOCH + 1234 * MIN,
  coopAgeMs: 98 * MIN,
  careScore: -321,
  origin: { coopId: 'a1b2c3d4', coopName: 'Willow barn', how: 'copy' },
  lineage: [],
};

const entry: EntryPayload = { pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', nonce: 123456 };
const entryCode = encodeEntryCode(entry);

const results8: TrophyPayload['results'] = [1, 2, 3, 3, 4, 4, 4, 4].map((place, i) => ({
  coopId: `c0ffee0${i}`, petId: `00000000000${i}`, place: place as 1 | 2 | 3 | 4,
}));
const trophy8: TrophyPayload = {
  nightId: 0xfeedbeef, at: EPOCH + 480_000 * MIN, size: 8, championName: 'Mochi', championCoopName: 'Moon barn', results: results8,
};
const trophyCode = encodeTrophyCode(trophy8);

/** Re-signs a code after a byte edit, so only the edit is under test (not the CRC). */
function resign(code: string, edit: (b: Uint8Array) => Uint8Array): string {
  const b = edit(fromBase64Url(code)!.slice());
  const n = b.length;
  const crc = crc16(b.subarray(0, n - 2));
  b[n - 2] = crc >>> 8;
  b[n - 1] = crc & 0xff;
  return toBase64Url(b);
}

describe('entry codes (kind 3)', () => {
  it('entry code round-trips pet, coop and nonce', () => {
    const d = decodeGameNightCode(entryCode);
    expect(d).toMatchObject({ ok: true, kind: 'entry', payload: { senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', nonce: 123456 } });
    expect(d.ok && d.kind === 'entry' && d.payload.pet).toEqual(pet);
  });

  it('carries kind byte 3 and the copy body, then the nonce', () => {
    const b = fromBase64Url(entryCode)!;
    expect(b[0]).toBe(1);
    expect(b[1]).toBe(3);
    const copyBytes = fromBase64Url(encodeShareCode({ kind: 'copy', pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn' }))!;
    // Same body after the kind byte, up to the copy's reserved u16 and CRC.
    expect(Array.from(b.subarray(2, copyBytes.length - 4))).toEqual(Array.from(copyBytes.subarray(2, copyBytes.length - 4)));
    expect(b.length).toBe(copyBytes.length + 4);
  });

  it('rejects a nonce outside u32', () => {
    expect(() => encodeEntryCode({ ...entry, nonce: -1 })).toThrow();
    expect(() => encodeEntryCode({ ...entry, nonce: 2 ** 32 })).toThrow();
    expect(() => encodeEntryCode({ ...entry, nonce: 1.5 })).toThrow();
  });

  it('an entry pet with content this version does not know is unknown-content', () => {
    const code = encodeEntryCode({ ...entry, pet: { ...pet, genes: { ...pet.genes, speciesId: 250 } } });
    expect(decodeGameNightCode(code)).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('an entry with the egg flag set is corrupt', () => {
    const code = resign(entryCode, (b) => {
      b[12] = b[12]! | 1;
      return b;
    });
    expect(decodeGameNightCode(code)).toEqual({ ok: false, error: 'corrupt' });
  });
});

describe('trophy codes (kind 4)', () => {
  it('trophy code round-trips 8 results', () => {
    expect(decodeGameNightCode(trophyCode)).toEqual({ ok: true, kind: 'trophy', payload: trophy8 });
    expect(fromBase64Url(trophyCode)![1]).toBe(4);
  });

  it('round-trips 2 entrants and stores `at` as whole minutes (rounded down)', () => {
    const two: TrophyPayload = {
      nightId: 1, at: EPOCH + 5 * MIN + 59_999, size: 2, championName: 'Biscuit', championCoopName: 'Willow barn',
      results: [{ coopId: 'a1b2c3d4', petId: '0123456789ab', place: 2 }, { coopId: 'deadbeef', petId: 'abcdefabcdef', place: 1 }],
    };
    expect(decodeGameNightCode(encodeTrophyCode(two))).toEqual({ ok: true, kind: 'trophy', payload: { ...two, at: EPOCH + 5 * MIN } });
  });

  it('has the documented byte layout', () => {
    const one: TrophyPayload = {
      nightId: 0x01020304, at: EPOCH + 7 * MIN, size: 2, championName: 'A', championCoopName: 'B',
      results: [{ coopId: 'a1b2c3d4', petId: '0123456789ab', place: 1 }, { coopId: 'deadbeef', petId: 'abcdefabcdef', place: 2 }],
    };
    const b = Array.from(fromBase64Url(encodeTrophyCode(one))!);
    expect(b.slice(0, 11)).toEqual([1, 4, 1, 2, 3, 4, 0, 0, 0, 7, 2]);
    // names: length byte + 6-bit packed chars (1 char = 1 byte)
    expect(b[11]).toBe(1);
    expect(b[13]).toBe(1);
    // results: petId (6) + coopId (4) + place
    expect(b.slice(15, 26)).toEqual([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xa1, 0xb2, 0xc3, 0xd4, 1]);
    expect(b.slice(26, 37)).toEqual([0xab, 0xcd, 0xef, 0xab, 0xcd, 0xef, 0xde, 0xad, 0xbe, 0xef, 2]);
    expect(b.slice(37, 39)).toEqual([0, 0]); // reserved
    expect(b.length).toBe(41);
  });

  it('trophy with no champion or two champions is corrupt', () => {
    const none = results8.map((r) => (r.place === 1 ? { ...r, place: 2 as const } : r));
    const two = results8.map((r, i) => (i === 1 ? { ...r, place: 1 as const } : r));
    expect(() => encodeTrophyCode({ ...trophy8, results: none })).toThrow();
    expect(() => encodeTrophyCode({ ...trophy8, results: two })).toThrow();
    // A hand-made code with two champions is refused when read.
    const twoChampions = resign(trophyCode, (b) => {
      b[b.length - 5 - 6 * 11] = 1; // the second result's place byte (the last result's is at length - 5)
      return b;
    });
    expect(decodeGameNightCode(twoChampions)).toEqual({ ok: false, error: 'corrupt' });
  });

  it('the same pet twice is refused when encoding and corrupt when reading', () => {
    const dup = results8.map((r, i) => (i === 7 ? { ...r, coopId: results8[6]!.coopId, petId: results8[6]!.petId } : r));
    expect(() => encodeTrophyCode({ ...trophy8, results: dup })).toThrow('twice');
    const upper = results8.map((r, i) => (i === 7 ? { ...r, coopId: results8[6]!.coopId.toUpperCase(), petId: results8[6]!.petId } : r));
    expect(() => encodeTrophyCode({ ...trophy8, results: upper })).toThrow('twice');
    // Same pet id in another coop, or another pet in the same coop, is fine.
    const samePetOtherCoop = results8.map((r, i) => (i === 7 ? { ...r, petId: results8[6]!.petId } : r));
    expect(decodeGameNightCode(encodeTrophyCode({ ...trophy8, results: samePetOtherCoop })).ok).toBe(true);
    const otherPetSameCoop = results8.map((r, i) => (i === 7 ? { ...r, coopId: results8[6]!.coopId } : r));
    expect(decodeGameNightCode(encodeTrophyCode({ ...trophy8, results: otherPetSameCoop })).ok).toBe(true);
    // A hand-made code whose last result copies the seventh's pet id and coop id (place left as is).
    const dupCode = resign(trophyCode, (b) => {
      const last = b.length - 4 - 11;
      b.set(b.subarray(last - 11, last - 1), last);
      return b;
    });
    expect(decodeGameNightCode(dupCode)).toEqual({ ok: false, error: 'corrupt' });
  });

  it('refuses bad sizes, places, names and timestamps when encoding', () => {
    expect(() => encodeTrophyCode({ ...trophy8, size: 7 })).toThrow(); // size must match results
    expect(() => encodeTrophyCode({ ...trophy8, size: 1, results: [results8[0]!] })).toThrow();
    const nine = [...results8, { coopId: 'aaaaaaaa', petId: 'bbbbbbbbbbbb', place: 4 as const }];
    expect(() => encodeTrophyCode({ ...trophy8, size: 9, results: nine })).toThrow();
    expect(() => encodeTrophyCode({ ...trophy8, results: results8.map((r, i) => (i === 7 ? { ...r, place: 5 as 4 } : r)) })).toThrow();
    expect(() => encodeTrophyCode({ ...trophy8, championName: '' })).toThrow();
    expect(() => encodeTrophyCode({ ...trophy8, championCoopName: '!!!' })).toThrow();
    expect(() => encodeTrophyCode({ ...trophy8, at: EPOCH - MIN })).toThrow();
    expect(() => encodeTrophyCode({ ...trophy8, nightId: -1 })).toThrow();
  });

  it('refuses bad sizes and places when reading', () => {
    const sizeOne = resign(trophyCode, (b) => {
      b[10] = 1;
      return b;
    });
    expect(decodeGameNightCode(sizeOne)).toEqual({ ok: false, error: 'corrupt' });
    const placeFive = resign(trophyCode, (b) => {
      b[b.length - 5] = 5;
      return b;
    });
    expect(decodeGameNightCode(placeFive)).toEqual({ ok: false, error: 'corrupt' });
    const reservedSet = resign(trophyCode, (b) => {
      b[b.length - 3] = 1;
      return b;
    });
    expect(decodeGameNightCode(reservedSet)).toEqual({ ok: false, error: 'newer-version' });
  });

  it('a trophy carries no pet, so unknown content does not apply', () => {
    // Pet ids and coop ids are opaque; only the framing is checked.
    const d = decodeGameNightCode(trophyCode);
    expect(d.ok).toBe(true);
  });
});

describe('who reads which kind', () => {
  const sparCode = encodeSparCode({ pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', plan: ['pounce', 'guard', 'trick'], nonce: 9, simVersion: 1, replyTo: 0 });
  const copyCode = encodeShareCode({ kind: 'copy', pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn' });
  const eggCode = encodeShareCode({ kind: 'egg', pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', eggId: '0000000000e1' });

  it('adopt and spar decoders say game-night for kinds 3 and 4', () => {
    expect(decodeShareCode(entryCode)).toEqual({ ok: false, error: 'game-night' });
    expect(decodeShareCode(trophyCode)).toEqual({ ok: false, error: 'game-night' });
    expect(decodeAnyCode(entryCode)).toEqual({ ok: false, error: 'game-night' });
    expect(decodeAnyCode(trophyCode)).toEqual({ ok: false, error: 'game-night' });
  });

  it('decodeGameNightCode refuses copy, egg and spar codes', () => {
    expect(decodeGameNightCode(sparCode)).toEqual({ ok: false, error: 'not-game-night' });
    expect(decodeGameNightCode(copyCode)).toEqual({ ok: false, error: 'not-game-night' });
    expect(decodeGameNightCode(eggCode)).toEqual({ ok: false, error: 'not-game-night' });
  });

  it('a broken or newer code is reported as such by every decoder', () => {
    expect(decodeGameNightCode('not a code at all')).toEqual({ ok: false, error: 'corrupt' });
    const flipped = fromBase64Url(entryCode)!.slice();
    flipped[20] = flipped[20]! ^ 0xff;
    expect(decodeGameNightCode(toBase64Url(flipped))).toEqual({ ok: false, error: 'corrupt' });
    const kind5 = resign(entryCode, (b) => {
      b[1] = 5;
      return b;
    });
    expect(decodeGameNightCode(kind5)).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeShareCode(kind5)).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeAnyCode(kind5)).toEqual({ ok: false, error: 'newer-version' });
  });

  it('adopt still treats a spar code as newer-version (unchanged)', () => {
    expect(decodeShareCode(sparCode)).toEqual({ ok: false, error: 'newer-version' });
  });
});

describe('links', () => {
  it('builds join and trophy links', () => {
    expect(joinUrl('abc')).toBe('https://crittercoop.com/#/join/abc');
    expect(trophyUrl('abc')).toBe('https://crittercoop.com/#/trophy/abc');
  });

  it('extractLink finds join and trophy routes', () => {
    expect(extractLink(joinUrl(entryCode))).toEqual({ route: 'join', code: entryCode });
    expect(extractLink(`Trophy! ${trophyUrl(trophyCode)}`)).toEqual({ route: 'trophy', code: trophyCode });
    expect(extractLink(`https://crittercoop.com/%23/join/${entryCode}`)).toEqual({ route: 'join', code: entryCode });
    expect(extractCode(joinUrl(entryCode))).toBeNull();
  });
});

describe('fixtures', () => {
  type M12 =
    | { kind: 'entry'; code: string; payload: EntryPayload }
    | { kind: 'trophy'; code: string; payload: TrophyPayload };

  it('frozen m12 fixtures still decode', () => {
    const list = sharecodesM12 as unknown as M12[];
    expect(list.map((f) => f.kind)).toEqual(['entry', 'trophy']);
    for (const f of list) {
      expect(decodeGameNightCode(f.code), f.code).toEqual({ ok: true, kind: f.kind, payload: f.payload });
      expect(decodeShareCode(f.code)).toEqual({ ok: false, error: 'game-night' });
      if (f.kind === 'entry') expect(encodeEntryCode(f.payload)).toBe(f.code);
      else {
        expect(f.payload.size).toBe(3);
        expect(encodeTrophyCode(f.payload)).toBe(f.code);
      }
    }
  });

  it('every older fixture decodes exactly as before', () => {
    for (const f of sharecodesV1 as unknown as { code: string; payload: SharePayload }[]) {
      expect(decodeShareCode(f.code)).toEqual({ ok: true, payload: f.payload });
      expect(decodeAnyCode(f.code)).toEqual({ ok: true, kind: f.payload.kind, payload: f.payload });
      expect(decodeGameNightCode(f.code)).toEqual({ ok: false, error: 'not-game-night' });
    }
    for (const list of [sharecodesM2, sharecodesM4, sharecodesM5]) {
      for (const f of list as unknown as { code: string; payload: SharePayload }[]) {
        expect(decodeShareCode(f.code), f.code).toEqual({ ok: true, payload: f.payload });
        expect(decodeAnyCode(f.code), f.code).toEqual({ ok: true, kind: f.payload.kind, payload: f.payload });
        expect(decodeGameNightCode(f.code), f.code).toEqual({ ok: false, error: 'not-game-night' });
      }
    }
    for (const list of [sparV1, sparM2, sparM4, sparM5]) {
      for (const f of list as unknown as { codes: string[] }[]) {
        for (const code of f.codes) {
          const d = decodeAnyCode(code);
          expect(d.ok && d.kind, code).toBe('spar');
          expect(decodeShareCode(code)).toEqual({ ok: false, error: 'newer-version' });
          expect(decodeGameNightCode(code)).toEqual({ ok: false, error: 'not-game-night' });
        }
      }
    }
  });
});
