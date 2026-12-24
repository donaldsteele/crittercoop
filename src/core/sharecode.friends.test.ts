import { describe, expect, it } from 'vitest';
import { crc16, fromBase64Url, toBase64Url } from './bytes';
import {
  GIFT_COUNT_MAX, GIFT_ITEM_TYPES, decodeAnyCode, decodeGameNightCode, decodeGiftOrTeam, decodeShareCode,
  encodeEntryCode, encodeGiftCode, encodeShareCode, encodeSparCode, encodeTeamCode, encodeTrophyCode,
  extractCode, extractLink, giftUrl, teamUrl,
} from './sharecode';
import type { GiftPayload, TeamPayload } from './sharecode';
import sharecodesV1 from '../../tests/fixtures/sharecodes.v1.json';
import sharecodesM2 from '../../tests/fixtures/sharecodes.m2.json';
import sharecodesM4 from '../../tests/fixtures/sharecodes.m4.json';
import sharecodesM5 from '../../tests/fixtures/sharecodes.m5.json';
import sharecodesM12 from '../../tests/fixtures/sharecodes.m12.json';
import sharecodesM14 from '../../tests/fixtures/sharecodes.m14.json';
import type { Pet } from './types';

const EPOCH = Date.UTC(2026, 0, 1);
const MIN = 60_000;

const pet: Pet = {
  id: '0123456789ab', name: 'Biscuit', seed: 0xdeadbeef,
  genes: {
    speciesId: 1, formId: 2, patternId: 1, size: 'chonky',
    traits: [3, 7], favFood: 2, hatedFood: 3, favGame: 1, fear: 1, habit: 1, speech: 1, quirk: 1,
  },
  stats: { brawn: 12, speed: 40, wits: 100, charm: 0 },
  stage: 'adult', bornAt: EPOCH + 1234 * MIN, coopAgeMs: 98 * MIN, careScore: -321,
  origin: { coopId: 'a1b2c3d4', coopName: 'Willow barn', how: 'copy' }, lineage: [],
};

const gift: GiftPayload = { nonce: 987654, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', item: 'food', itemId: 3, count: 2 };
const team: TeamPayload = { pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', nonce: 424242 };
const giftCode = encodeGiftCode(gift);
const teamCode = encodeTeamCode(team);

function resign(code: string, edit: (b: Uint8Array) => Uint8Array): string {
  const b = edit(fromBase64Url(code)!.slice());
  const n = b.length;
  const crc = crc16(b.subarray(0, n - 2));
  b[n - 2] = crc >>> 8;
  b[n - 1] = crc & 0xff;
  return toBase64Url(b);
}
const patch = (code: string, at: number, v: number): string => resign(code, (b) => { b[at] = v; return b; });
/** Offsets of type, id, count in a gift code (after the packed coop name). */
function tail(code: string): number {
  const b = fromBase64Url(code)!;
  return b.length - 2 - 2 - 3;
}

describe('gift codes (kind 5)', () => {
  it('round-trips a food, a dish and a trinket gift', () => {
    for (const g of [gift, { ...gift, item: 'dish' as const, itemId: 7, count: 5 }, { ...gift, item: 'trinket' as const, itemId: 16, count: 1 }]) {
      expect(decodeGiftOrTeam(encodeGiftCode(g))).toEqual({ ok: true, kind: 'gift', payload: g });
    }
  });

  it('has the documented byte layout: [1, 5, nonce×4, coopId×4, name…, type, id, count, 0, 0, crc×2]', () => {
    const b = fromBase64Url(giftCode)!;
    expect(Array.from(b.subarray(0, 2))).toEqual([1, 5]);
    expect(Array.from(b.subarray(2, 6))).toEqual([0, 0x0f, 0x12, 0x06]);
    expect(Array.from(b.subarray(6, 10))).toEqual([0xa1, 0xb2, 0xc3, 0xd4]);
    const nameLen = b[10]!;
    expect(nameLen).toBe('Willow barn'.length);
    const t = 11 + Math.ceil((nameLen * 6) / 8);
    expect(Array.from(b.subarray(t, t + 5))).toEqual([0, 3, 2, 0, 0]);
    expect(b.length).toBe(t + 5 + 2);
  });

  it('encoder refuses count 0 and 6, basic food 0, item type "hat", nonce -1 and 2**32, an empty coop name', () => {
    expect(GIFT_COUNT_MAX).toBe(5);
    expect(GIFT_ITEM_TYPES).toEqual(['food', 'dish', 'trinket', 'decor']);
    expect(() => encodeGiftCode({ ...gift, count: 0 })).toThrow();
    expect(() => encodeGiftCode({ ...gift, count: 6 })).toThrow();
    expect(() => encodeGiftCode({ ...gift, itemId: 0 })).toThrow();
    expect(() => encodeGiftCode({ ...gift, item: 'hat' as never })).toThrow();
    expect(() => encodeGiftCode({ ...gift, nonce: -1 })).toThrow();
    expect(() => encodeGiftCode({ ...gift, nonce: 2 ** 32 })).toThrow();
    expect(() => encodeGiftCode({ ...gift, itemId: 256 })).toThrow();
    expect(() => encodeGiftCode({ ...gift, senderCoopName: '   ' })).toThrow();
  });

  it('reading: count 0 or 6 is corrupt, food 0 is corrupt, item type 4 is newer-version and item type 3 reads as decor', () => {
    const t = tail(giftCode);
    expect(decodeGiftOrTeam(patch(giftCode, t + 2, 0))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeGiftOrTeam(patch(giftCode, t + 2, 6))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeGiftOrTeam(patch(giftCode, t + 1, 0))).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeGiftOrTeam(patch(giftCode, t, 4))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeGiftOrTeam(patch(giftCode, t, 3))).toEqual({ ok: true, kind: 'gift', payload: { ...gift, item: 'decor' } });
  });

  it('an item id this version does not know (food 200, dish 99, trinket 250) is unknown-content', () => {
    const t = tail(giftCode);
    const set = (type: number, id: number): string => resign(giftCode, (b) => { b[t] = type; b[t + 1] = id; return b; });
    expect(decodeGiftOrTeam(set(0, 200))).toEqual({ ok: false, error: 'unknown-content' });
    expect(decodeGiftOrTeam(set(1, 99))).toEqual({ ok: false, error: 'unknown-content' });
    expect(decodeGiftOrTeam(set(2, 250))).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('non-zero reserved is newer-version', () => {
    const b = fromBase64Url(giftCode)!;
    expect(decodeGiftOrTeam(patch(giftCode, b.length - 3, 1))).toEqual({ ok: false, error: 'newer-version' });
  });
});

describe('team codes (kind 6)', () => {
  it('round-trips pet, coop and nonce', () => {
    const d = decodeGiftOrTeam(teamCode);
    expect(d).toMatchObject({ ok: true, kind: 'team', payload: { senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', nonce: 424242 } });
    expect(d.ok && d.kind === 'team' && d.payload.pet).toEqual(pet);
  });

  it('carries kind byte 6 and the copy body, then the nonce (copy length + 4)', () => {
    const b = fromBase64Url(teamCode)!;
    expect(b[1]).toBe(6);
    const c = fromBase64Url(encodeShareCode({ kind: 'copy', pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn' }))!;
    expect(Array.from(b.subarray(2, c.length - 4))).toEqual(Array.from(c.subarray(2, c.length - 4)));
    expect(b.length).toBe(c.length + 4);
  });

  it('a team pet with content this version does not know is unknown-content', () => {
    const odd = encodeTeamCode({ ...team, pet: { ...pet, genes: { ...pet.genes, speciesId: 250 } } });
    expect(decodeGiftOrTeam(odd)).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('a team code with the egg flag set is corrupt', () => {
    const flagsAt = 2 + 6 + 4;
    expect(decodeGiftOrTeam(patch(teamCode, flagsAt, 1))).toEqual({ ok: false, error: 'corrupt' });
  });
});

describe('who reads which kind', () => {
  it('decodeShareCode and decodeAnyCode say gift for kind 5 and team for kind 6', () => {
    for (const d of [decodeShareCode, decodeAnyCode]) {
      expect(d(giftCode)).toEqual({ ok: false, error: 'gift' });
      expect(d(teamCode)).toEqual({ ok: false, error: 'team' });
    }
  });

  it('decodeGiftOrTeam refuses copy, egg, spar, entry and trophy codes as not-gift-or-team', () => {
    const copy = encodeShareCode({ kind: 'copy', pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn' });
    const egg = encodeShareCode({ kind: 'egg', pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', eggId: 'fedcba987654' });
    const spar = encodeSparCode({ pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', plan: ['pounce', 'guard', 'trick'], nonce: 1, simVersion: 1, replyTo: 0 });
    const entry = encodeEntryCode({ pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', nonce: 5 });
    const trophy = encodeTrophyCode({
      nightId: 1, at: EPOCH + 1000 * MIN, size: 2, championName: 'Mochi', championCoopName: 'Moon barn',
      results: [{ coopId: 'c0ffee01', petId: '000000000001', place: 1 }, { coopId: 'c0ffee02', petId: '000000000002', place: 2 }],
    });
    for (const c of [copy, egg, spar, entry, trophy]) expect(decodeGiftOrTeam(c)).toEqual({ ok: false, error: 'not-gift-or-team' });
  });

  it('decodeGameNightCode says not-game-night for kinds 5 and 6', () => {
    expect(decodeGameNightCode(giftCode)).toEqual({ ok: false, error: 'not-game-night' });
    expect(decodeGameNightCode(teamCode)).toEqual({ ok: false, error: 'not-game-night' });
  });

  it('kind 7 is newer-version for every decoder', () => {
    for (const code of [patch(giftCode, 1, 7), patch(teamCode, 1, 7)]) {
      for (const d of [decodeShareCode, decodeAnyCode, decodeGameNightCode, decodeGiftOrTeam]) {
        expect(d(code)).toEqual({ ok: false, error: 'newer-version' });
      }
    }
  });
});

describe('links', () => {
  it('builds gift and team links; extractLink finds both routes, escaped hash included; extractCode gives null for them', () => {
    expect(giftUrl(giftCode)).toBe(`https://crittercoop.com/#/gift/${giftCode}`);
    expect(teamUrl(teamCode)).toBe(`https://crittercoop.com/#/team/${teamCode}`);
    expect(extractLink(`hi ${giftUrl(giftCode)} bye`)).toEqual({ route: 'gift', code: giftCode });
    expect(extractLink(teamUrl(teamCode))).toEqual({ route: 'team', code: teamCode });
    expect(extractLink(`https://crittercoop.com/%23/gift/${giftCode}`)).toEqual({ route: 'gift', code: giftCode });
    expect(extractLink(`https://crittercoop.com/%23/team/${teamCode}`)).toEqual({ route: 'team', code: teamCode });
    expect(extractCode(giftUrl(giftCode))).toBeNull();
    expect(extractCode(teamUrl(teamCode))).toBeNull();
  });
});

describe('fixtures', () => {
  type M14 = { kind: 'gift'; code: string; payload: GiftPayload } | { kind: 'team'; code: string; payload: TeamPayload };

  it('frozen m14 fixtures still decode and re-encode byte for byte', () => {
    const list = sharecodesM14 as unknown as M14[];
    expect(list.map((f) => f.kind)).toEqual(['gift', 'gift', 'gift', 'team']);
    expect(list.slice(0, 3).map((f) => (f.payload as GiftPayload).item)).toEqual(['food', 'dish', 'trinket']);
    for (const f of list) {
      expect(decodeGiftOrTeam(f.code), f.code).toEqual({ ok: true, kind: f.kind, payload: f.payload });
      expect(decodeShareCode(f.code)).toEqual({ ok: false, error: f.kind });
      expect(f.kind === 'gift' ? encodeGiftCode(f.payload as GiftPayload) : encodeTeamCode(f.payload as TeamPayload)).toBe(f.code);
    }
  });
});

describe('decor gifts (v0.18.0)', () => {
  const decorGift: GiftPayload = { ...gift, item: 'decor', itemId: 6, count: 3 };

  it('a decor gift encodes item type 3 and round-trips', () => {
    expect(GIFT_ITEM_TYPES[3]).toBe('decor');
    const code = encodeGiftCode(decorGift);
    const b = fromBase64Url(code)!;
    const t = tail(code);
    expect(Array.from(b.subarray(t, t + 3))).toEqual([3, 6, 3]);
    expect(decodeGiftOrTeam(code)).toEqual({ ok: true, kind: 'gift', payload: decorGift });
    // A starter piece is a valid id too; whether it may be given is giftOps' business.
    expect(decodeGiftOrTeam(encodeGiftCode({ ...decorGift, itemId: 1 }))).toEqual({ ok: true, kind: 'gift', payload: { ...decorGift, itemId: 1 } });
  });

  it('a gift with item type byte 4 says newer-version; a decor id DECOR does not have says unknown-content', () => {
    const code = encodeGiftCode(decorGift);
    const t = tail(code);
    expect(decodeGiftOrTeam(patch(code, t, 4))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeGiftOrTeam(patch(code, t, 255))).toEqual({ ok: false, error: 'newer-version' });
    expect(decodeGiftOrTeam(patch(code, t + 1, 21))).toEqual({ ok: false, error: 'unknown-content' });
    expect(decodeGiftOrTeam(patch(code, t + 1, 0))).toEqual({ ok: false, error: 'unknown-content' });
    expect(decodeGiftOrTeam(patch(code, t + 1, 250))).toEqual({ ok: false, error: 'unknown-content' });
  });

  it('every frozen sharecodes fixture still decodes as before', () => {
    for (const list of [sharecodesV1, sharecodesM2, sharecodesM4, sharecodesM5]) {
      for (const f of list as unknown as { code: string; payload: { kind: string } }[]) {
        expect(decodeShareCode(f.code), f.code).toEqual({ ok: true, payload: f.payload });
        expect(decodeAnyCode(f.code), f.code).toEqual({ ok: true, kind: f.payload.kind, payload: f.payload });
      }
    }
    for (const f of sharecodesM12 as unknown as { kind: string; code: string; payload: unknown }[]) {
      expect(decodeGameNightCode(f.code), f.code).toEqual({ ok: true, kind: f.kind, payload: f.payload });
    }
    for (const f of sharecodesM14 as unknown as { kind: string; code: string; payload: unknown }[]) {
      expect(decodeGiftOrTeam(f.code), f.code).toEqual({ ok: true, kind: f.kind, payload: f.payload });
    }
  });
});
