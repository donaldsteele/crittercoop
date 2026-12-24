import { describe, expect, test } from 'vitest';
import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS } from '../data';
import { localDay } from './day';
import { testEnv } from './env';
import { newCoop } from './coop';
import { DEFAULT_KEEPER, isKeeperLook, keeperDue, keeperOf, setKeeper, snoozeKeeper } from './keeper';
import type { CoopState } from './types';

const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
const DAY = 86_400_000;
const coop = (): CoopState => {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
};

test('isKeeperLook accepts every in-range look and refuses 4 skins, -1, 1.5, strings, null and arrays', () => {
  for (let skin = 0; skin < KEEPER_SKINS.length; skin++) for (let hair = 0; hair < KEEPER_HAIRSTYLES.length; hair++)
    for (let hairColor = 0; hairColor < KEEPER_HAIR_COLORS.length; hairColor++) for (let shirt = 0; shirt < KEEPER_SHIRTS.length; shirt++)
      expect(isKeeperLook({ skin, hair, hairColor, shirt })).toBe(true);
  expect(isKeeperLook(DEFAULT_KEEPER)).toBe(true);
  const bad = [{ ...DEFAULT_KEEPER, skin: 4 }, { ...DEFAULT_KEEPER, hair: 4 }, { ...DEFAULT_KEEPER, hairColor: 6 }, { ...DEFAULT_KEEPER, shirt: 6 },
    { ...DEFAULT_KEEPER, skin: -1 }, { ...DEFAULT_KEEPER, shirt: 1.5 }, { ...DEFAULT_KEEPER, hair: '0' }, { skin: 0, hair: 0, hairColor: 0 },
    null, undefined, [], [0, 0, 0, 0], 'x', 3];
  for (const b of bad) expect(isKeeperLook(b), JSON.stringify(b)).toBe(false);
});

test('keeperDue: absent keeper is due; Later today is not; tomorrow is again; a set keeper never is', () => {
  const c = coop();
  expect(keeperOf(c)).toBe(DEFAULT_KEEPER);
  expect(keeperDue(c, T0)).toBe(true);
  const r = snoozeKeeper(c, T0);
  if (!r.ok) throw new Error(r.error);
  expect(keeperDue(r.coop, T0)).toBe(false);
  expect(keeperDue(r.coop, T0 + DAY)).toBe(true);
  const s = setKeeper(r.coop, { skin: 2, hair: 1, hairColor: 3, shirt: 4 });
  if (!s.ok) throw new Error(s.error);
  expect(keeperDue(s.coop, T0 + DAY)).toBe(false);
  expect(keeperDue(s.coop, T0)).toBe(false);
  expect(keeperOf(s.coop)).toEqual({ skin: 2, hair: 1, hairColor: 3, shirt: 4 });
});

test('setKeeper stores only the four keys, clears keeperAsked, and refuses bad-look', () => {
  const snoozed = snoozeKeeper(coop(), T0);
  if (!snoozed.ok) throw new Error(snoozed.error);
  const look = { skin: 3, hair: 2, hairColor: 5, shirt: 0, extra: 9 } as never;
  const r = setKeeper(snoozed.coop, look);
  if (!r.ok) throw new Error(r.error);
  expect(r.coop.keeper).toEqual({ skin: 3, hair: 2, hairColor: 5, shirt: 0 });
  expect(r.coop).not.toHaveProperty('keeperAsked');
  expect(setKeeper(snoozed.coop, { ...DEFAULT_KEEPER, skin: 4 })).toEqual({ ok: false, error: 'bad-look' });
});

test('snoozeKeeper writes the local day and returns the coop itself the second time that day', () => {
  const a = snoozeKeeper(coop(), T0);
  if (!a.ok) throw new Error(a.error);
  expect(a.coop.keeperAsked).toBe(localDay(T0));
  const b = snoozeKeeper(a.coop, T0);
  if (!b.ok) throw new Error(b.error);
  expect(b.coop).toBe(a.coop);
});
