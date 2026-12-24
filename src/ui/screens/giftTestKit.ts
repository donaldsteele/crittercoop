import { newCoop, tick } from '../../core/coop';
import { testEnv } from '../../core/env';
import { makeGift } from '../../core/giftOps';
import type { GiftItem } from '../../core/giftOps';
import { encodeTeamCode } from '../../core/sharecode';
import { TUNING } from '../../data';
import type { CoopState } from '../../core/types';

export const T0 = Date.UTC(2026, 2, 14);

/** A gift code made by another coop ("Sunny barn"), plus its coop id. */
export function friendGift(g: GiftItem, seed = 99): { code: string; coopId: string; coop: CoopState } {
  const env = testEnv(T0, seed);
  const made = newCoop('Sunny barn', env);
  if (!made.ok) throw new Error('newCoop failed');
  const stocked: CoopState = { ...made.coop, inventory: { 1: 9 }, treats: { 1: 9 }, trinkets: { 1: 9 } };
  const r = makeGift(stocked, g, env);
  if (!r.ok) throw new Error(r.error);
  return { code: r.code, coopId: made.coop.coopId, coop: made.coop };
}

/** A team trip code from "Sunny barn" with one hatched pet. */
export function friendTeam(): string {
  const env = testEnv(T0 - 3_600_000, 99);
  const made = newCoop('Sunny barn', env);
  if (!made.ok) throw new Error('newCoop failed');
  env.advance(TUNING.hatchMs);
  const hatched = tick(made.coop, env).coop;
  const pet = Object.values(hatched.pets)[0]!.pet;
  return encodeTeamCode({ pet, senderCoopId: hatched.coopId, senderCoopName: hatched.coopName, nonce: 7 });
}
