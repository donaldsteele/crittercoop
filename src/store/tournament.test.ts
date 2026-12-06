import { afterEach, describe, expect, it, test, vi } from 'vitest';
import { rollPet } from '../core/generate';
import { encodeEntryCode } from '../core/sharecode';
import { addEntrant, newTournament, savePick, startBracket } from '../core/tournament';
import type { Tournament } from '../core/tournament';
import { clearTournament, loadTournament, saveTournament, TOURNAMENT_KEY, TOURNAMENT_STALE_MS } from './tournament';

const NOW = Date.UTC(2026, 11, 6, 20);

function threePets(): Tournament {
  let t = newTournament(0x12345678, NOW);
  for (let i = 0; i < 3; i++) {
    const coopId = `beef000${i}`;
    const pet = rollPet({ id: (0x7000 + i).toString(16).padStart(12, '0'), speciesId: 1, seed: 600 + i, now: 0, origin: { coopId, coopName: 'Coop', how: 'hatched' } });
    const r = addEntrant(t, encodeEntryCode({ pet, senderCoopId: coopId, senderCoopName: `Coop ${i}`, nonce: 50 + i }), i === 0);
    if (!r.ok) throw new Error(r.reason);
    t = r.t;
  }
  return t;
}

describe('saved tournament', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  test('round-trips a tournament mid-match with one side picked', () => {
    const t = savePick(startBracket(threePets(), 4), 0, 'trick');
    saveTournament(t);
    const back = loadTournament(NOW + 60_000);
    expect(back).toEqual({ t, stale: false });
    expect(back!.t.current!.picks).toEqual([['trick'], []]);
  });

  it('round-trips a tournament still taking entrants', () => {
    saveTournament(threePets());
    expect(loadTournament(NOW)).toEqual({ t: threePets(), stale: false });
  });

  test('older than 24h loads as stale', () => {
    saveTournament(threePets());
    expect(loadTournament(NOW + TOURNAMENT_STALE_MS)!.stale).toBe(false);
    expect(loadTournament(NOW + TOURNAMENT_STALE_MS + 1)!.stale).toBe(true);
  });

  test('garbage in the key loads as null', () => {
    for (const junk of ['{not json', '42', 'null', '[]', '{"v":1}', JSON.stringify({ ...threePets(), entrants: 'x' })]) {
      localStorage.setItem(TOURNAMENT_KEY, junk);
      expect(loadTournament(NOW)).toBeNull();
    }
  });

  it('loads null when nothing is saved, and after clearing', () => {
    expect(loadTournament(NOW)).toBeNull();
    saveTournament(threePets());
    clearTournament();
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
    expect(loadTournament(NOW)).toBeNull();
  });

  it('survives storage that throws', () => {
    const boom = (): never => { throw new Error('blocked'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
    expect(() => saveTournament(threePets())).not.toThrow();
    expect(() => clearTournament()).not.toThrow();
    expect(loadTournament(NOW)).toBeNull();
  });
});
