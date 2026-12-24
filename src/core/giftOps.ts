import { DECOR, DISHES, FOODS, TRINKETS } from '../data';
import { TUNING } from '../data/tuning';
import { decorSpare } from './decor';
import type { Env } from './env';
import { GIFT_COUNT_MAX, encodeGiftCode } from './sharecode';
import type { GiftItemType, GiftPayload } from './sharecode';
import { wornBy } from './trinketOps';
import type { CoopId, CoopState, OpResult } from './types';

export interface GiftItem { item: GiftItemType; itemId: number; count: number }
export interface Giftable { item: GiftItemType; itemId: number; name: string; spare: number }

const FIELD = { food: 'inventory', dish: 'treats', trinket: 'trinkets', decor: 'decor' } as const;
const mapOf = (coop: CoopState, item: GiftItemType): Record<number, number> => coop[FIELD[item]] ?? {};

const known = (item: GiftItemType, id: number): boolean =>
  item === 'food' ? FOODS.some((f) => f.id === id && !f.basic)
    : item === 'dish' ? DISHES.some((d) => d.id === id)
      : item === 'decor' ? DECOR.some((d) => d.id === id)
        : TRINKETS.some((t) => t.id === id);

/**
 * How many of an item the coop can give away; a trinket a pet is wearing is not spare, and neither is a decor piece in
 * the yard or a starter's own copy.
 */
function spareOf(coop: CoopState, item: GiftItemType, id: number): number {
  if (item === 'decor') return decorSpare(coop, id);
  const have = mapOf(coop, item)[id] ?? 0;
  return item === 'trinket' ? have - wornBy(coop, id).length : have;
}

/** Everything the coop can give: special foods, then dishes, then trinkets, then decor pieces (v0.18.0), each by id. */
export function giftable(coop: CoopState): Giftable[] {
  const rows: Giftable[] = [];
  const add = (item: GiftItemType, defs: readonly { id: number; name: string }[]): void => {
    for (const d of [...defs].sort((a, b) => a.id - b.id)) {
      if (!known(item, d.id)) continue;
      const spare = spareOf(coop, item, d.id);
      if (spare > 0) rows.push({ item, itemId: d.id, name: d.name, spare });
    }
  };
  add('food', FOODS);
  add('dish', DISHES);
  add('trinket', TRINKETS);
  add('decor', DECOR);
  return rows;
}

export function codeKey(kind: 'g' | 't', coopId: CoopId, nonce: number): string {
  return `${kind}:${coopId.toLowerCase()}:${nonce}`;
}

export const isCodeKey = (v: unknown): v is string =>
  typeof v === 'string' && /^[gt]:[0-9a-f]{8}:(0|[1-9]\d{0,9})$/.test(v) && Number(v.slice(11)) <= 0xffffffff;

export function rememberCode(coop: CoopState, key: string): CoopState {
  return { ...coop, takenCodes: [...(coop.takenCodes ?? []), key].slice(-TUNING.takenCodesMax) };
}

export function makeGift(coop: CoopState, g: GiftItem, env: Env): OpResult<{ code: string }> {
  if (!Number.isInteger(g.count) || g.count < 1 || g.count > GIFT_COUNT_MAX) return { ok: false, error: 'bad-count' };
  if (!known(g.item, g.itemId)) return { ok: false, error: 'unknown-item' };
  if (g.count > spareOf(coop, g.item, g.itemId)) return { ok: false, error: 'not-enough' };
  const code = encodeGiftCode({
    nonce: env.randomU32() >>> 0, senderCoopId: coop.coopId, senderCoopName: coop.coopName,
    item: g.item, itemId: g.itemId, count: g.count,
  });
  const map = mapOf(coop, g.item);
  const next: CoopState = {
    ...coop,
    [FIELD[g.item]]: { ...map, [g.itemId]: (map[g.itemId] ?? 0) - g.count },
    giftsMade: [...(coop.giftsMade ?? []), { code, at: env.now() }].slice(-TUNING.giftsMadeMax),
  };
  return { ok: true, coop: next, code };
}

export function takeGift(coop: CoopState, p: GiftPayload, _env: Env): OpResult {
  if (p.senderCoopId === coop.coopId) return { ok: false, error: 'own-gift' };
  const key = codeKey('g', p.senderCoopId, p.nonce);
  if (coop.takenCodes?.includes(key)) return { ok: false, error: 'already-taken' };
  const map = mapOf(coop, p.item);
  const next: CoopState = { ...coop, [FIELD[p.item]]: { ...map, [p.itemId]: (map[p.itemId] ?? 0) + p.count } };
  return { ok: true, coop: rememberCode(next, key) };
}
