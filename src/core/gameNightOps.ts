import { DK } from '../data/diaryKinds';
import { withDiary } from './diary';
import { readiness } from './needs';
import type { Placing, TrophyPayload } from './sharecode';
import type { ActivityRefusal, CoopState, GameNightRecord, OpResult, PetId } from './types';

/** How many night ids a pet keeps for the once-per-pet check (newest last). */
export const GAME_NIGHTS_KEPT = 50;

export type JoinRefusal = ActivityRefusal;

/** Whether a pet may be entered in a Game night. Energy never blocks; asleep, away, in the Meadow and ran away do. */
export function canJoin(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: JoinRefusal } {
  return readiness(coop.pets[petId], now, 0);
}

function withNight(prev: GameNightRecord | undefined, nightId: number, place: Placing): GameNightRecord {
  return {
    played: (prev?.played ?? 0) + 1,
    trophies: (prev?.trophies ?? 0) + (place === 1 ? 1 : 0),
    best: Math.min(prev?.best ?? place, place),
    nights: [...(prev?.nights ?? []), nightId].slice(-GAME_NIGHTS_KEPT),
  };
}

/**
 * Record a trophy code for this coop's pets that played in it. Results for another coop, or for a pet no longer in
 * this one, are skipped; a pet that already holds the night id counts in `already` and is left as it is.
 */
export function recordGameNight(
  coop: CoopState, t: TrophyPayload,
): OpResult<{ recorded: { petId: PetId; place: Placing }[]; already: number }> {
  const mine = t.results.filter((r) => r.coopId === coop.coopId && coop.pets[r.petId] !== undefined);
  if (mine.length === 0) return { ok: false, error: 'none-played' };
  const recorded: { petId: PetId; place: Placing }[] = [];
  let already = 0;
  let pets = coop.pets;
  for (const { petId, place } of mine) {
    const entry = pets[petId]!;
    const prev = entry.life.gameNight;
    if (prev?.nights.includes(t.nightId)) {
      already++;
      continue;
    }
    const noted = { ...entry, life: { ...entry.life, gameNight: withNight(prev, t.nightId, place) } };
    pets = { ...pets, [petId]: withDiary(noted, { at: t.at, k: DK.gameNight, a: place, b: t.results.length }) };
    recorded.push({ petId, place });
  }
  return { ok: true, coop: recorded.length === 0 ? coop : { ...coop, pets }, recorded, already };
}
