import { KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS } from '../data';
import { localDay } from './day';
import type { CoopState, KeeperLook, OpResult } from './types';

/** The keeper drawn until the player makes one. */
export const DEFAULT_KEEPER: KeeperLook = { skin: 1, hair: 0, hairColor: 1, shirt: 1 };

const inRange = (v: unknown, len: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < len;

export function isKeeperLook(v: unknown): v is KeeperLook {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return inRange(o.skin, KEEPER_SKINS.length) && inRange(o.hair, KEEPER_HAIRSTYLES.length) &&
    inRange(o.hairColor, KEEPER_HAIR_COLORS.length) && inRange(o.shirt, KEEPER_SHIRTS.length);
}

export function keeperOf(c: CoopState): KeeperLook {
  return c.keeper ?? DEFAULT_KEEPER;
}

/** The creator is due until a look is saved, except for the rest of the day the player chose Later. */
export function keeperDue(c: CoopState, now: number): boolean {
  return c.keeper === undefined && c.keeperAsked !== localDay(now);
}

export function setKeeper(c: CoopState, look: KeeperLook): OpResult {
  if (!isKeeperLook(look)) return { ok: false, error: 'bad-look' };
  const { keeperAsked: _asked, ...rest } = c;
  return { ok: true, coop: { ...rest, keeper: { skin: look.skin, hair: look.hair, hairColor: look.hairColor, shirt: look.shirt } } };
}

export function snoozeKeeper(c: CoopState, now: number): OpResult {
  const day = localDay(now);
  if (c.keeperAsked === day) return { ok: true, coop: c };
  return { ok: true, coop: { ...c, keeperAsked: day } };
}
