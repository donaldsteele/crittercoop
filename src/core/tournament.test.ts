import { describe, expect, it, test } from 'vitest';
import { turnOf } from './duoSpar';
import { rollPet } from './generate';
import { createRng } from './rng';
import { decodeGameNightCode, encodeEntryCode, encodeShareCode, encodeSparCode, encodeTrophyCode, MOVES } from './sharecode';
import {
  addEntrant, champion, duoFor, finishMatch, isTournament, newTournament, nextMatch, placings, removeEntrant, savePick,
  startBracket, tournamentTrophy,
} from './tournament';
import type { Tournament } from './tournament';
import type { Pet } from './types';

const EPOCH = Date.UTC(2026, 0, 1);
const NOW = EPOCH + 340 * 24 * 60 * 60_000;

const petOf = (i: number, coopId: string): Pet =>
  rollPet({ id: (0x5000 + i).toString(16).padStart(12, '0'), speciesId: 1 + (i % 3), seed: 4000 + i, now: 0, origin: { coopId, coopName: 'Coop', how: 'hatched' } });
/** An entry code for pet i of a coop. */
const entryCode = (i: number, coopId = `c0ffee0${i % 4}`, nonce = 1000 + i): string =>
  encodeEntryCode({ pet: petOf(i, coopId), senderCoopId: coopId, senderCoopName: `Coop ${coopId}`, nonce });

function withEntrants(n: number): Tournament {
  let t = newTournament(0xfeed0001, NOW);
  for (let i = 0; i < n; i++) {
    const r = addEntrant(t, entryCode(i), i === 0);
    if (!r.ok) throw new Error(r.reason);
    t = r.t;
  }
  return t;
}

/** Plays the next match to the end with random picks. */
function playMatch(t: Tournament, rng: ReturnType<typeof createRng>): Tournament {
  const next = nextMatch(t)!;
  for (let turn = turnOf(duoFor(t, next.round, next.match)); turn; turn = turnOf(duoFor(t, next.round, next.match))) {
    t = savePick(t, turn.side, rng.pick(MOVES));
  }
  return finishMatch(t);
}

function playAll(t: Tournament, seed: number): { t: Tournament; played: { a: number; b: number; winner: number }[] } {
  const rng = createRng(seed);
  const played: { a: number; b: number; winner: number }[] = [];
  for (let next = nextMatch(t); next; next = nextMatch(t)) {
    t = playMatch(t, rng);
    played.push({ a: next.a, b: next.b, winner: t.winners[next.round]![next.match]! });
  }
  return { t, played };
}

describe('bracket', () => {
  test.each([2, 3, 4, 5, 6, 7, 8])('bracket of %i: every entrant plays until out, one champion', (n) => {
    for (const seed of [1, 2, 3, 42]) {
      const t0 = startBracket(withEntrants(n), seed);
      const size = t0.rounds[0]!.length;
      expect(size).toBeGreaterThanOrEqual(n);
      expect(size / 2).toBeLessThan(n);
      expect(t0.rounds[0]!.filter((s) => s === null)).toHaveLength(size - n);
      for (let m = 0; m < size / 2; m++) expect(t0.rounds[0]![2 * m]).not.toBeNull(); // never two byes
      expect(isTournament(t0)).toBe(true);

      const { t, played } = playAll(t0, seed);
      expect(played).toHaveLength(n - 1);
      const champ = champion(t);
      expect(champ).not.toBeNull();
      expect(nextMatch(t)).toBeNull();
      expect(t.current).toBeNull();
      const losses = new Map<number, number>();
      for (const p of played) {
        const loser = p.winner === p.a ? p.b : p.a;
        expect([p.a, p.b]).toContain(p.winner);
        losses.set(loser, (losses.get(loser) ?? 0) + 1);
        // nobody plays after losing
        expect(played.slice(played.indexOf(p) + 1).some((q) => q.a === loser || q.b === loser)).toBe(false);
      }
      expect(losses.has(champ!)).toBe(false);
      for (let i = 0; i < n; i++) if (i !== champ) expect(losses.get(i)).toBe(1);
      expect(isTournament(t)).toBe(true);
    }
  });

  test('3 entrants: one bye, the bye pet is in the final, the round-one loser places 3', () => {
    const t0 = startBracket(withEntrants(3), 7);
    const first = t0.rounds[0]!;
    const byeMatch = first[1] === null ? 0 : 1;
    const byePet = first[2 * byeMatch]!;
    expect(t0.winners[0]![byeMatch]).toBe(byePet);
    expect(t0.rounds[1]![byeMatch]).toBe(byePet);
    const { t, played } = playAll(t0, 7);
    expect(played).toHaveLength(2);
    const final = played[1]!;
    expect([final.a, final.b]).toContain(byePet);
    const roundOneLoser = played[0]!.winner === played[0]!.a ? played[0]!.b : played[0]!.a;
    const finalLoser = final.winner === final.a ? final.b : final.a;
    const places = placings(t);
    expect(places[roundOneLoser]).toBe(3);
    expect(places[finalLoser]).toBe(2);
    expect(places[champion(t)!]).toBe(1);
  });

  test('8 entrants: places are 1, 2, 3, 3, 4, 4, 4, 4', () => {
    const { t } = playAll(startBracket(withEntrants(8), 11), 11);
    expect([...placings(t)].sort()).toEqual([1, 2, 3, 3, 4, 4, 4, 4]);
  });

  test.each([[2, [1, 2]], [5, [1, 2, 3, 3, 4]], [6, [1, 2, 3, 3, 4, 4]]] as const)('%i entrants place %j', (n, want) => {
    const { t } = playAll(startBracket(withEntrants(n), 5), 5);
    expect([...placings(t)].sort()).toEqual(want);
  });

  it('shuffles by seed, the same seed giving the same bracket', () => {
    const t = withEntrants(8);
    expect(startBracket(t, 9).rounds).toEqual(startBracket(t, 9).rounds);
    const seen = new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(startBracket(t, s).rounds[0])));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('refuses to start with fewer than 2 entrants or twice', () => {
    expect(() => startBracket(withEntrants(1), 1)).toThrow();
    expect(() => startBracket(startBracket(withEntrants(2), 1), 1)).toThrow();
  });

  it('keeps picks in current, side 0 as slot a, and refuses a pick out of turn', () => {
    let t = startBracket(withEntrants(4), 3);
    const next = nextMatch(t)!;
    const d = duoFor(t, next.round, next.match);
    expect(d.x.pet.id).toBe(t.entrants[next.a]!.petId);
    expect(d.y.pet.id).toBe(t.entrants[next.b]!.petId);
    expect(() => savePick(t, 1, 'pounce')).toThrow(); // x picks first in round 1
    t = savePick(t, 0, 'trick');
    expect(t.current).toEqual({ round: next.round, match: next.match, picks: [['trick'], []] });
    expect(duoFor(t, next.round, next.match).picks).toEqual([['trick'], []]);
    expect(() => finishMatch(t)).toThrow();
    expect(nextMatch(t)).toEqual(next);
  });
});

describe('entrants', () => {
  test('the same pet twice is refused as duplicate', () => {
    const t = withEntrants(2);
    expect(addEntrant(t, entryCode(1, 'c0ffee01', 999), false)).toEqual({ ok: false, reason: 'duplicate' });
    // the same pet id from another coop is a different pet
    expect(addEntrant(t, entryCode(1, 'abcdef12'), false).ok).toBe(true);
  });

  test('a 9th entrant is refused as full', () => {
    expect(addEntrant(withEntrants(8), entryCode(8), false)).toEqual({ ok: false, reason: 'full' });
  });

  test('a spar or adoption code is refused as not-entry', () => {
    const t = withEntrants(1);
    const pet = petOf(5, 'c0ffee01');
    const spar = encodeSparCode({ pet, senderCoopId: 'c0ffee01', senderCoopName: 'Coop', plan: ['guard', 'pounce', 'trick'], nonce: 1, simVersion: 1, replyTo: 0 });
    const adopt = encodeShareCode({ kind: 'copy', pet, senderCoopId: 'c0ffee01', senderCoopName: 'Coop' });
    expect(addEntrant(t, spar, false)).toEqual({ ok: false, reason: 'not-entry' });
    expect(addEntrant(t, adopt, false)).toEqual({ ok: false, reason: 'not-entry' });
    expect(addEntrant(t, 'not a code at all', false)).toEqual({ ok: false, reason: 'corrupt' });
  });

  test('a trophy code is refused as not-entry', () => {
    const { t } = playAll(startBracket(withEntrants(2), 1), 1);
    expect(addEntrant(withEntrants(1), encodeTrophyCode(tournamentTrophy(t, NOW)), false)).toEqual({ ok: false, reason: 'not-entry' });
  });

  test('adding after start is refused', () => {
    expect(addEntrant(startBracket(withEntrants(2), 1), entryCode(5), false)).toEqual({ ok: false, reason: 'started' });
  });

  it('records the entrant from its code', () => {
    const t = withEntrants(2);
    const pet = petOf(0, 'c0ffee00');
    expect(t.entrants[0]).toEqual({ code: entryCode(0), coopId: 'c0ffee00', petId: pet.id, name: pet.name, coopName: 'Coop c0ffee00', own: true });
    expect(t.entrants[1]!.own).toBe(false);
  });

  it('removes an entrant before the start only', () => {
    const t = withEntrants(3);
    expect(removeEntrant(t, 1).entrants.map((e) => e.petId)).toEqual([t.entrants[0]!.petId, t.entrants[2]!.petId]);
    expect(() => removeEntrant(t, 3)).toThrow();
    expect(() => removeEntrant(startBracket(t, 1), 0)).toThrow();
  });
});

describe('trophy', () => {
  test('trophy lists every entrant with its place and names the champion', () => {
    const { t } = playAll(startBracket(withEntrants(6), 21), 21);
    const trophy = tournamentTrophy(t, NOW);
    const champ = t.entrants[champion(t)!]!;
    expect(trophy).toMatchObject({ nightId: 0xfeed0001, at: NOW, size: 6, championName: champ.name, championCoopName: champ.coopName });
    const places = placings(t);
    expect(trophy.results).toEqual(t.entrants.map((e, i) => ({ coopId: e.coopId, petId: e.petId, place: places[i] })));
    const back = decodeGameNightCode(encodeTrophyCode(trophy));
    expect(back.ok && back.kind === 'trophy' && back.payload.results).toEqual(trophy.results);
  });

  it('has no placings before the final', () => {
    expect(() => placings(startBracket(withEntrants(4), 1))).toThrow();
  });
});

describe('isTournament', () => {
  const mid = savePick(startBracket(withEntrants(5), 8), 0, 'pounce');
  const edit = (f: (t: Tournament) => void): unknown => {
    const c = JSON.parse(JSON.stringify(mid)) as Tournament;
    f(c);
    return c;
  };

  it('accepts a tournament at every stage', () => {
    expect(isTournament(newTournament(1, NOW))).toBe(true);
    expect(isTournament(withEntrants(3))).toBe(true);
    expect(isTournament(mid)).toBe(true);
  });

  test.each([
    ['not an object', () => 'hi'],
    ['wrong version', () => edit((t) => { (t as { v: number }).v = 2; })],
    ['nightId not a u32', () => edit((t) => { t.nightId = -1; })],
    ['an entrant code swapped for another pet', () => edit((t) => { t.entrants[0]!.code = entryCode(7); })],
    ['an entrant code that is not an entry', () => edit((t) => { t.entrants[0]!.code = 'junk'; })],
    ['too few slots', () => edit((t) => { t.rounds[0]!.pop(); })],
    ['an entrant index out of range', () => edit((t) => { t.rounds[0]![0] = 9; })],
    ['an entrant in two slots', () => edit((t) => { t.rounds[0]![2] = t.rounds[0]![0]!; })],
    ['a winner not in its match', () => edit((t) => { t.winners[0]![0] = 99; })],
    ['a bye with no winner', () => edit((t) => { const m = t.rounds[0]!.indexOf(null) >> 1; t.winners[0]![m] = null; })],
    ['picks out of turn', () => edit((t) => { t.current!.picks = [[], ['guard']]; })],
    ['an unknown move', () => edit((t) => { t.current!.picks = [['bite' as never], []]; })],
    ['current on the wrong match', () => edit((t) => { t.current!.round = 2; })],
    ['current missing', () => edit((t) => { delete (t as Partial<Tournament>).current; })],
  ])('refuses %s', (_, make) => {
    expect(isTournament(make())).toBe(false);
  });
});
