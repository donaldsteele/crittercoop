import { describe, expect, it } from 'vitest';
import { newCoop, withEntry } from './coop';
import { testEnv } from './env';
import { canJoin, recordGameNight } from './gameNightOps';
import type { TrophyPayload } from './sharecode';
import { entry, PET_ID, T0 } from './trinketFixtures';
import type { CoopState, PetEntry } from './types';

const ID2 = 'abcdef0123456790';
const OTHER_COOP = '0badf00d';

function coopWith(...pets: PetEntry[]): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  let c: CoopState = { ...r.coop, pets: {} };
  for (const p of pets) c = withEntry(c, p);
  return c;
}
const second = (): PetEntry => {
  const e = entry();
  return { ...e, pet: { ...e.pet, id: ID2 } };
};
const trophy = (nightId: number, results: TrophyPayload['results']): TrophyPayload => ({
  nightId, at: T0, size: results.length, championName: 'Pip', championCoopName: 'K', results,
});

describe('recordGameNight', () => {
  it('records champion: played 1, trophies 1, best 1, nights [id]', () => {
    const c = coopWith(entry());
    const r = recordGameNight(c, trophy(7, [
      { coopId: c.coopId, petId: PET_ID, place: 1 },
      { coopId: OTHER_COOP, petId: ID2, place: 2 },
    ]));
    if (!r.ok) throw new Error(r.error);
    expect(r.recorded).toEqual([{ petId: PET_ID, place: 1 }]);
    expect(r.already).toBe(0);
    expect(r.coop.pets[PET_ID]!.life.gameNight).toEqual({ played: 1, trophies: 1, best: 1, nights: [7] });
    expect(c.pets[PET_ID]!.life.gameNight).toBeUndefined();
  });

  it('runner-up: trophies stay 0, best 2', () => {
    const c = coopWith(entry());
    const r = recordGameNight(c, trophy(8, [
      { coopId: OTHER_COOP, petId: PET_ID, place: 1 },
      { coopId: c.coopId, petId: PET_ID, place: 2 },
    ]));
    if (!r.ok) throw new Error(r.error);
    expect(r.recorded).toEqual([{ petId: PET_ID, place: 2 }]);
    expect(r.coop.pets[PET_ID]!.life.gameNight).toEqual({ played: 1, trophies: 0, best: 2, nights: [8] });
    // A later quarter-final keeps the best at 2; a later win lowers it to 1.
    const q = recordGameNight(r.coop, trophy(9, [{ coopId: c.coopId, petId: PET_ID, place: 4 }]));
    if (!q.ok) throw new Error(q.error);
    expect(q.coop.pets[PET_ID]!.life.gameNight).toEqual({ played: 2, trophies: 0, best: 2, nights: [8, 9] });
    const w = recordGameNight(q.coop, trophy(10, [{ coopId: c.coopId, petId: PET_ID, place: 1 }]));
    if (!w.ok) throw new Error(w.error);
    expect(w.coop.pets[PET_ID]!.life.gameNight).toEqual({ played: 3, trophies: 1, best: 1, nights: [8, 9, 10] });
  });

  it('same night twice: already 1, nothing changes', () => {
    const c = coopWith(entry());
    const t = trophy(7, [{ coopId: c.coopId, petId: PET_ID, place: 3 }, { coopId: OTHER_COOP, petId: ID2, place: 1 }]);
    const once = recordGameNight(c, t);
    if (!once.ok) throw new Error(once.error);
    const twice = recordGameNight(once.coop, t);
    if (!twice.ok) throw new Error(twice.error);
    expect(twice.recorded).toEqual([]);
    expect(twice.already).toBe(1);
    expect(twice.coop).toEqual(once.coop);
  });

  it('records only the pets that have not seen the night yet', () => {
    const c = coopWith(entry(), second());
    const first = recordGameNight(c, trophy(5, [{ coopId: c.coopId, petId: PET_ID, place: 1 }]));
    if (!first.ok) throw new Error(first.error);
    const r = recordGameNight(first.coop, trophy(5, [
      { coopId: c.coopId, petId: PET_ID, place: 1 },
      { coopId: c.coopId, petId: ID2, place: 2 },
    ]));
    if (!r.ok) throw new Error(r.error);
    expect(r.recorded).toEqual([{ petId: ID2, place: 2 }]);
    expect(r.already).toBe(1);
    expect(r.coop.pets[PET_ID]!.life.gameNight).toEqual({ played: 1, trophies: 1, best: 1, nights: [5] });
    expect(r.coop.pets[ID2]!.life.gameNight).toEqual({ played: 1, trophies: 0, best: 2, nights: [5] });
  });

  it('other coop only: none-played', () => {
    const c = coopWith(entry());
    expect(recordGameNight(c, trophy(7, [
      { coopId: OTHER_COOP, petId: PET_ID, place: 1 },
      { coopId: OTHER_COOP, petId: ID2, place: 2 },
    ]))).toEqual({ ok: false, error: 'none-played' });
  });

  it('a listed pet no longer in the coop is skipped, the rest recorded', () => {
    const c = coopWith(entry());
    const r = recordGameNight(c, trophy(7, [
      { coopId: c.coopId, petId: ID2, place: 1 },
      { coopId: c.coopId, petId: PET_ID, place: 2 },
    ]));
    if (!r.ok) throw new Error(r.error);
    expect(r.recorded).toEqual([{ petId: PET_ID, place: 2 }]);
    expect(Object.keys(r.coop.pets)).toEqual([PET_ID]);
    expect(recordGameNight(c, trophy(8, [{ coopId: c.coopId, petId: ID2, place: 1 }])))
      .toEqual({ ok: false, error: 'none-played' });
  });

  it('nights keeps the newest 50', () => {
    let c = coopWith(entry());
    for (let id = 1; id <= 52; id++) {
      const r = recordGameNight(c, trophy(id, [{ coopId: c.coopId, petId: PET_ID, place: id === 3 ? 1 : 3 }]));
      if (!r.ok) throw new Error(r.error);
      c = r.coop;
    }
    const gn = c.pets[PET_ID]!.life.gameNight!;
    expect(gn.played).toBe(52);
    expect(gn.trophies).toBe(1);
    expect(gn.best).toBe(1);
    expect(gn.nights).toHaveLength(50);
    expect(gn.nights[0]).toBe(3);
    expect(gn.nights[49]).toBe(52);
  });
});

describe('diary', () => {
  it('recordGameNight adds {k 11, a place, b size} at the trophy date, once; already-recorded adds nothing', () => {
    const c = coopWith(entry());
    const at = T0 + 3 * 86_400_000;
    const t: TrophyPayload = { ...trophy(7, [
      { coopId: c.coopId, petId: PET_ID, place: 2 }, { coopId: OTHER_COOP, petId: ID2, place: 1 }, { coopId: OTHER_COOP, petId: 'a1', place: 3 },
    ]), at };
    const r = recordGameNight(c, t);
    if (!r.ok) throw new Error(r.error);
    expect(r.coop.pets[PET_ID]!.life.diary).toEqual([{ at, k: 11, a: 2, b: 3 }]);
    const again = recordGameNight(r.coop, t);
    if (!again.ok) throw new Error(again.error);
    expect(again.already).toBe(1);
    expect(again.coop.pets[PET_ID]!.life.diary).toEqual([{ at, k: 11, a: 2, b: 3 }]);
  });
});

describe('canJoin', () => {
  it('canJoin: tired pet ok; asleep, away, meadow, ran-away refused', () => {
    const base = entry();
    const at = (life: Partial<PetEntry['life']>): CoopState => coopWith({ ...base, life: { ...base.life, ...life } });
    expect(canJoin(coopWith(entry()), PET_ID, T0)).toEqual({ ok: true });
    expect(canJoin(coopWith(entry({ needs: { energy: 1 } })), PET_ID, T0)).toEqual({ ok: true });
    expect(canJoin(coopWith(entry({ sleeping: true, needs: { energy: 10 } })), PET_ID, T0)).toEqual({ ok: false, reason: 'asleep' });
    expect(canJoin(coopWith(entry()), 'nope', T0)).toEqual({ ok: false, reason: 'no-pet' });
    expect(canJoin(at({ place: 'meadow' }), PET_ID, T0)).toEqual({ ok: false, reason: 'in-meadow' });
    expect(canJoin(at({ ranAwayAt: T0 }), PET_ID, T0)).toEqual({ ok: false, reason: 'ran-away' });
    const away = { ...base.life, away: {} as NonNullable<PetEntry['life']['away']> };
    expect(canJoin(coopWith({ ...base, life: away }), PET_ID, T0)).toEqual({ ok: false, reason: 'away' });
  });
});
