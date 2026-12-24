import { describe, expect, it } from 'vitest';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { codeKey, giftable, isCodeKey, makeGift, rememberCode, takeGift } from './giftOps';
import { decodeGiftOrTeam } from './sharecode';
import type { GiftPayload } from './sharecode';
import { entry, T0 } from './trinketFixtures';
import type { CoopState } from './types';

const env = () => testEnv(T0, 1);
function base(over: Partial<CoopState> = {}): CoopState {
  const r = newCoop('K', env());
  if (!r.ok) throw new Error(r.error);
  return { ...r.coop, pets: {}, inventory: { 0: 9, 1: 3, 2: 1 }, treats: { 2: 2, 5: 1 }, trinkets: { 1: 2, 3: 1 }, ...over };
}
const OTHER = 'abcdef01';
const payload = (over: Partial<GiftPayload> = {}): GiftPayload =>
  ({ nonce: 7, senderCoopId: OTHER, senderCoopName: 'Far', item: 'food', itemId: 1, count: 2, ...over });

describe('giftable', () => {
  it('lists special foods, dishes and spare trinkets; no Chow; a worn trinket is not spare', () => {
    const wearer = entry({ wearing: 3 });
    const c = withEntry(base(), wearer);
    expect(giftable(c)).toEqual([
      { item: 'food', itemId: 1, name: 'Glowberry', spare: 3 },
      { item: 'food', itemId: 2, name: 'Sunfish', spare: 1 },
      { item: 'dish', itemId: 2, name: 'Fish Crisp', spare: 2 },
      { item: 'dish', itemId: 5, name: 'Starfruit Jelly', spare: 1 },
      { item: 'trinket', itemId: 1, name: 'Acorn Cap', spare: 2 },
    ]);
  });
});

describe('makeGift', () => {
  it('removes exactly the items, returns a code that decodes to the same gift, and records it in giftsMade', () => {
    const c = base();
    const r = makeGift(c, { item: 'food', itemId: 1, count: 2 }, env());
    if (!r.ok) throw new Error(r.error);
    expect(r.coop.inventory).toEqual({ 0: 9, 1: 1, 2: 1 });
    expect(r.coop.treats).toEqual(c.treats);
    const d = decodeGiftOrTeam(r.code);
    expect(d.ok && d.kind === 'gift' && d.payload).toMatchObject({
      senderCoopId: c.coopId, item: 'food', itemId: 1, count: 2,
    });
    expect(r.coop.giftsMade).toEqual([{ code: r.code, at: T0 }]);
    const all = makeGift(c, { item: 'dish', itemId: 5, count: 1 }, env());
    if (!all.ok) throw new Error(all.error);
    expect(all.coop.treats).toEqual({ 2: 2, 5: 0 });
    const t = makeGift(c, { item: 'trinket', itemId: 3, count: 1 }, env());
    if (!t.ok) throw new Error(t.error);
    expect(t.coop.trinkets).toEqual({ 1: 2, 3: 0 });
  });
  it('refuses count 0, 6 and 2.5, more than spare, Chow and an unknown dish', () => {
    const c = base();
    const err = (g: Parameters<typeof makeGift>[1]) => {
      const r = makeGift(c, g, env());
      return r.ok ? 'ok' : r.error;
    };
    expect(err({ item: 'food', itemId: 1, count: 0 })).toBe('bad-count');
    expect(err({ item: 'food', itemId: 1, count: 6 })).toBe('bad-count');
    expect(err({ item: 'food', itemId: 1, count: 2.5 })).toBe('bad-count');
    expect(err({ item: 'food', itemId: 1, count: 4 })).toBe('not-enough');
    expect(err({ item: 'food', itemId: 0, count: 1 })).toBe('unknown-item');
    expect(err({ item: 'dish', itemId: 99, count: 1 })).toBe('unknown-item');
    const worn = withEntry(base({ trinkets: { 1: 1 } }), entry({ wearing: 1 }));
    const w = makeGift(worn, { item: 'trinket', itemId: 1, count: 1 }, env());
    expect(w).toEqual({ ok: false, error: 'not-enough' });
  });
  it('on a stale coop re-run removes items once (run the op twice on the same input: each result removes count once)', () => {
    const c = base();
    const a = makeGift(c, { item: 'food', itemId: 1, count: 2 }, env());
    const b = makeGift(c, { item: 'food', itemId: 1, count: 2 }, env());
    if (!a.ok || !b.ok) throw new Error('refused');
    expect(a.coop.inventory[1]).toBe(1);
    expect(b.coop.inventory[1]).toBe(1);
    expect(c.inventory[1]).toBe(3);
  });
  it('giftsMade keeps the newest 10', () => {
    let c = base({ inventory: { 0: 0, 1: 50 } });
    const e = env();
    const codes: string[] = [];
    for (let i = 0; i < 12; i++) {
      const r = makeGift(c, { item: 'food', itemId: 1, count: 1 }, e);
      if (!r.ok) throw new Error(r.error);
      codes.push(r.code);
      c = r.coop;
    }
    expect(c.giftsMade).toHaveLength(10);
    expect(c.giftsMade!.map((g) => g.code)).toEqual(codes.slice(-10));
  });
});

describe('takeGift', () => {
  it('adds a food, a dish and a trinket to the right maps and remembers g:<coopId>:<nonce>', () => {
    let c = base({ inventory: { 0: 1 }, treats: {}, trinkets: {} });
    for (const [i, p] of ([
      payload({ nonce: 1, item: 'food', itemId: 1, count: 2 }),
      payload({ nonce: 2, item: 'dish', itemId: 3, count: 1 }),
      payload({ nonce: 3, item: 'trinket', itemId: 4, count: 5 }),
    ] as GiftPayload[]).entries()) {
      const r = takeGift(c, p, env());
      if (!r.ok) throw new Error(`${i} ${r.error}`);
      c = r.coop;
    }
    expect(c.inventory).toEqual({ 0: 1, 1: 2 });
    expect(c.treats).toEqual({ 3: 1 });
    expect(c.trinkets).toEqual({ 4: 5 });
    expect(c.takenCodes).toEqual([codeKey('g', OTHER, 1), codeKey('g', OTHER, 2), codeKey('g', OTHER, 3)]);
  });
  it('taking the same gift twice adds it once (already-taken)', () => {
    const c = base();
    const first = takeGift(c, payload(), env());
    if (!first.ok) throw new Error(first.error);
    expect(first.coop.inventory[1]).toBe(5);
    expect(takeGift(first.coop, payload(), env())).toEqual({ ok: false, error: 'already-taken' });
  });
  it("refuses the coop's own gift (own-gift)", () => {
    const c = base();
    expect(takeGift(c, payload({ senderCoopId: c.coopId }), env())).toEqual({ ok: false, error: 'own-gift' });
  });
});

describe('remembered codes', () => {
  it('rememberCode keeps the newest 200', () => {
    let c = base();
    for (let i = 0; i < 205; i++) c = rememberCode(c, codeKey('g', OTHER, i));
    expect(c.takenCodes).toHaveLength(200);
    expect(c.takenCodes![0]).toBe(codeKey('g', OTHER, 5));
    expect(c.takenCodes![199]).toBe(codeKey('g', OTHER, 204));
  });
  it('codeKey lower-cases the coop id; isCodeKey rejects x:, a 7-hex coop id, nonce 2**32 and "g:abcd1234:01"', () => {
    expect(codeKey('t', 'ABCDEF01', 5)).toBe('t:abcdef01:5');
    expect(isCodeKey('g:abcd1234:0')).toBe(true);
    expect(isCodeKey('t:abcd1234:4294967295')).toBe(true);
    expect(isCodeKey('x:abcd1234:1')).toBe(false);
    expect(isCodeKey('g:abcd123:1')).toBe(false);
    expect(isCodeKey('g:abcd1234:4294967296')).toBe(false);
    expect(isCodeKey('g:abcd1234:01')).toBe(false);
    expect(isCodeKey(5)).toBe(false);
  });
});
