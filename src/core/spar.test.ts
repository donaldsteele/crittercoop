import { describe, expect, it } from 'vitest';
import fixtures from '../../tests/fixtures/spar.v1.json';
import fixturesM2 from '../../tests/fixtures/spar.m2.json';
import fixturesM4 from '../../tests/fixtures/spar.m4.json';
import fixturesM5 from '../../tests/fixtures/spar.m5.json';
import { FEARS, SPAR_EVENTS, SPAR_TRAIT_EFFECTS, SPAR_TUNING, TRAITS } from '../data';
import { createRng } from './rng';
import type { Rng } from './rng';
import { decodeAnyCode, encodeSparCode } from './sharecode';
import type { Move, Plan, SparPayload } from './sharecode';
import { V1_EVENT_COUNT, pickPlan, sideOf, simulateSpar } from './spar';
import type { SparResult } from './spar';
import type { Pet, Stats } from './types';

const MOVES: readonly Move[] = ['pounce', 'guard', 'trick'];
const traitId = (key: string): number => TRAITS.find((t) => t.key === key)!.id;
const fearId = (key: string): number => FEARS.find((f) => f.key === key)!.id;
/** Traits with no spar effect, used as filler. */
const PLAIN: [string, string] = ['greedy', 'cheerful'];

interface Build {
  id?: string; stats?: Partial<Stats>; traits?: [string, string]; fear?: string; plan?: Plan; nonce?: number;
}

/** A spar payload with chosen stats, traits, fear, plan and nonce. Defaults: all stats 50, no spar traits, fear heights. */
function payload(b: Build = {}): SparPayload {
  const stats: Stats = { brawn: 50, speed: 50, wits: 50, charm: 50, ...b.stats };
  const pet: Pet = {
    id: b.id ?? '0123456789ab',
    name: 'Pip',
    seed: 1,
    genes: {
      speciesId: 1, formId: 1, patternId: 0, size: 'normal',
      traits: (b.traits ?? PLAIN).map(traitId) as [number, number],
      favFood: 1, hatedFood: 2, favGame: 1, fear: fearId(b.fear ?? 'heights'), habit: 1, speech: 1, quirk: 1,
    },
    stats,
    stage: 'adult',
    bornAt: Date.UTC(2026, 0, 2),
    coopAgeMs: 0,
    careScore: 0,
    origin: { coopId: 'aaaaaaaa', coopName: 'Home', how: 'copy' },
    lineage: [],
  };
  return { pet, senderCoopId: 'aaaaaaaa', senderCoopName: 'Home', plan: b.plan ?? ['pounce', 'pounce', 'pounce'], nonce: b.nonce ?? 1, simVersion: 1, replyTo: 0 };
}

/** Two payloads in a known canonical order: `a` gets nonce n, `b` gets n + 1. */
function pair(a: Build, b: Build, n = 100): [SparPayload, SparPayload] {
  return [payload({ id: 'aaaaaaaaaaaa', ...a, nonce: n }), payload({ id: 'bbbbbbbbbbbb', ...b, nonce: n + 1 })];
}

const same = (m: Move): Plan => [m, m, m];

describe('simulateSpar: rounds', () => {
  const beats: Record<Move, Move> = { pounce: 'trick', trick: 'guard', guard: 'pounce' };

  it('RPS table: each of the 9 move pairs with equal stats', () => {
    for (const ma of MOVES) {
      for (const mb of MOVES) {
        const [x, y] = pair({ plan: same(ma) }, { plan: same(mb) });
        const r = simulateSpar(x, y);
        expect(r.a.nonce).toBe(x.nonce);
        const round = r.rounds[0]!;
        expect(round.moves).toEqual([ma, mb]);
        if (ma === mb) {
          // Same move with equal stats: luck decides, at most 1 point.
          expect(round.points[0] + round.points[1]).toBeLessThanOrEqual(1);
        } else if (beats[ma] === mb) {
          expect(round.points, `${ma} vs ${mb}`).toEqual([1, 0]);
        } else {
          expect(round.points, `${ma} vs ${mb}`).toEqual([0, 1]);
        }
      }
    }
  });

  it('clash keys name the winning move', () => {
    const [x, y] = pair({ plan: same('pounce') }, { plan: same('trick') });
    const r = simulateSpar(x, y);
    const clash = r.log.find((b) => b.kind === 'clash' && b.round === 1)!;
    expect(clash).toMatchObject({ key: 'clash.pounce-beats-trick', side: 'a', moves: ['pounce', 'trick'] });
  });

  it('critical: a 30-point stat gap scores 2', () => {
    const [x, y] = pair({ plan: same('pounce'), stats: { brawn: 80 } }, { plan: same('trick'), stats: { wits: 50 } });
    const r = simulateSpar(x, y);
    expect(r.rounds.map((rd) => rd.points)).toEqual([[2, 0], [2, 0], [2, 0]]);
    expect(r.log.some((b) => b.kind === 'score' && b.key === 'score.critical')).toBe(true);
    const [x2, y2] = pair({ plan: same('pounce'), stats: { brawn: 79 } }, { plan: same('trick'), stats: { wits: 50 } });
    expect(simulateSpar(x2, y2).rounds[0]!.points).toEqual([1, 0]);
  });

  it('stand-off: a loser with at least 30 more stat holds its ground and nobody scores', () => {
    const [x, y] = pair({ plan: same('pounce'), stats: { brawn: 20 } }, { plan: same('trick'), stats: { wits: 50 } });
    const r = simulateSpar(x, y);
    expect(r.rounds.map((rd) => rd.points)).toEqual([[0, 0], [0, 0], [0, 0]]);
    expect(r.log.some((b) => b.kind === 'score' && b.key === 'score.standoff')).toBe(true);
    const [x2, y2] = pair({ plan: same('pounce'), stats: { brawn: 21 } }, { plan: same('trick'), stats: { wits: 50 } });
    expect(simulateSpar(x2, y2).rounds[0]!.points).toEqual([1, 0]);
  });

  it('same move: stat + luck decides; a gap above the luck range always wins', () => {
    const gap = SPAR_TUNING.sameMoveLuck + 1;
    for (let n = 0; n < 200; n += 2) {
      const [x, y] = pair({ plan: same('guard'), stats: { speed: 50 + gap } }, { plan: same('guard') }, n);
      expect(simulateSpar(x, y).rounds.map((rd) => rd.points)).toEqual([[1, 0], [1, 0], [1, 0]]);
    }
  });

  it('same move: equal totals score 0, and the clash carries both totals', () => {
    let ties = 0;
    let wins = 0;
    for (let n = 0; n < 400; n += 2) {
      const [x, y] = pair({ plan: same('trick') }, { plan: same('trick') }, n);
      const r = simulateSpar(x, y);
      r.rounds.forEach((rd, i) => {
        const clash = r.log.find((b) => b.kind === 'clash' && b.round === i + 1)!;
        const [ta, tb] = clash.points!;
        expect(ta).toBeGreaterThanOrEqual(50);
        expect(ta).toBeLessThanOrEqual(50 + SPAR_TUNING.sameMoveLuck);
        expect(tb).toBeGreaterThanOrEqual(50);
        expect(tb).toBeLessThanOrEqual(50 + SPAR_TUNING.sameMoveLuck);
        if (ta === tb) {
          ties++;
          expect(rd.points).toEqual([0, 0]);
        } else {
          wins++;
          expect(rd.points).toEqual(ta > tb ? [1, 0] : [0, 1]);
        }
      });
    }
    expect(ties).toBeGreaterThan(0);
    expect(wins).toBeGreaterThan(ties);
  });
});

/** The event a pair of payloads draws (the event depends only on nonces and pet IDs). */
const eventOf = (x: SparPayload, y: SparPayload): { key: string; round: 1 | 2 | 3 } => simulateSpar(x, y).event;
const fearOfEvent = (key: string): string => SPAR_EVENTS.find((e) => e.key === key)!.fearKey;

describe('simulateSpar: fear events and flinch', () => {
  it('draws one of the six events in round 1-3 and logs it in that round', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 300; n += 2) {
      const [x, y] = pair({}, {}, n);
      const r = simulateSpar(x, y);
      seen.add(r.event.key);
      expect([1, 2, 3]).toContain(r.event.round);
      expect(r.log.filter((b) => b.kind === 'event')).toEqual([{ kind: 'event', round: r.event.round, key: `event.${r.event.key}` }]);
    }
    expect([...seen].sort()).toEqual(SPAR_EVENTS.map((e) => e.key).sort());
  });

  it('a pet whose fear matches the event flinches in that round, and flinch loses to any move', () => {
    for (let n = 0; n < 60; n += 2) {
      const ev = eventOf(...pair({}, {}, n));
      const [x, y] = pair({ fear: fearOfEvent(ev.key), plan: same('pounce') }, { plan: same('guard') }, n);
      const r = simulateSpar(x, y);
      const i = ev.round - 1;
      expect(r.rounds[i]!.moves).toEqual(['flinch', 'guard']);
      expect(r.rounds[i]!.points).toEqual([0, 1]);
      expect(r.log.some((b) => b.kind === 'moment' && b.key === 'moment.fear' && b.side === 'a' && b.round === ev.round)).toBe(true);
      // Only that round.
      r.rounds.forEach((rd, j) => j !== i && expect(rd.moves).toEqual(['pounce', 'guard']));
    }
  });

  it('brave pets do not flinch', () => {
    for (let n = 0; n < 60; n += 2) {
      const ev = eventOf(...pair({}, {}, n));
      const [x, y] = pair({ fear: fearOfEvent(ev.key), traits: ['brave', 'greedy'], plan: same('guard') }, {}, n);
      const r = simulateSpar(x, y);
      expect(r.rounds[ev.round - 1]!.moves[0]).toBe('guard');
      expect(r.log.some((b) => b.key === 'moment.brave-steady' && b.side === 'a')).toBe(true);
    }
  });

  it('flinch vs flinch scores 0', () => {
    const ev = eventOf(...pair({}, {}, 10));
    const fear = fearOfEvent(ev.key);
    const [x, y] = pair({ fear }, { fear }, 10);
    const r = simulateSpar(x, y);
    expect(r.rounds[ev.round - 1]).toEqual({ moves: ['flinch', 'flinch'], points: [0, 0] });
  });

  it('being-alone and heights never trigger', () => {
    for (let n = 0; n < 200; n += 2) {
      const r = simulateSpar(...pair({ fear: 'being-alone' }, { fear: 'heights' }, n));
      expect(r.rounds.flatMap((rd) => rd.moves)).not.toContain('flinch');
    }
  });
});

/** Points for side a in each round, with `a` as given vs a plain opponent. */
const pointsA = (r: SparResult): number[] => r.rounds.map((rd) => rd.points[0]);

describe('simulateSpar: trait effects', () => {
  it('Brave: +10 Brawn on Pounce', () => {
    const opp: Build = { plan: same('trick'), stats: { wits: 50 } };
    expect(pointsA(simulateSpar(...pair({ plan: same('pounce'), stats: { brawn: 70 } }, opp)))).toEqual([1, 1, 1]);
    expect(pointsA(simulateSpar(...pair({ plan: same('pounce'), stats: { brawn: 70 }, traits: ['brave', 'greedy'] }, opp)))).toEqual([2, 2, 2]);
  });

  it('Sneaky: +15 Wits on Trick', () => {
    const opp: Build = { plan: same('guard'), stats: { speed: 50 } };
    expect(pointsA(simulateSpar(...pair({ plan: same('trick'), stats: { wits: 65 } }, opp)))).toEqual([1, 1, 1]);
    const r = simulateSpar(...pair({ plan: same('trick'), stats: { wits: 65 }, traits: ['sneaky', 'greedy'] }, opp));
    expect(pointsA(r)).toEqual([2, 2, 2]);
    expect(r.log.some((b) => b.kind === 'moment' && b.key === 'moment.sneaky' && b.side === 'a')).toBe(true);
  });

  it('Proud: +15 Speed on Guard', () => {
    const opp: Build = { plan: same('pounce'), stats: { brawn: 50 } };
    expect(pointsA(simulateSpar(...pair({ plan: same('guard'), stats: { speed: 65 } }, opp)))).toEqual([1, 1, 1]);
    expect(pointsA(simulateSpar(...pair({ plan: same('guard'), stats: { speed: 65 }, traits: ['proud', 'greedy'] }, opp)))).toEqual([2, 2, 2]);
  });

  it('a move bonus only applies to its own move', () => {
    const opp: Build = { plan: same('trick'), stats: { wits: 50 } };
    expect(pointsA(simulateSpar(...pair({ plan: same('pounce'), stats: { brawn: 70 }, traits: ['sneaky', 'proud'] }, opp)))).toEqual([1, 1, 1]);
  });

  it('Energetic and Playful: +10 to all stats in round 1 only', () => {
    for (const t of ['energetic', 'playful']) {
      for (const [mine, theirs, stat] of [['pounce', 'trick', 'brawn'], ['guard', 'pounce', 'speed'], ['trick', 'guard', 'wits']] as const) {
        const r = simulateSpar(...pair({ plan: same(mine), stats: { [stat]: 70 }, traits: [t, 'greedy'] }, { plan: same(theirs) }));
        expect(pointsA(r), `${t} ${mine}`).toEqual([2, 1, 1]);
      }
    }
  });

  it('Grumpy: +10 Brawn in the round after it loses a round', () => {
    const grumpy: Build = { plan: ['trick', 'pounce', 'pounce'], stats: { brawn: 70 }, traits: ['grumpy', 'greedy'] };
    const opp: Build = { plan: ['pounce', 'trick', 'trick'], stats: { wits: 50 } };
    const r = simulateSpar(...pair(grumpy, opp));
    // Loses round 1, so round 2 has brawn 80 vs wits 50 (critical); round 2 was won, so round 3 is plain.
    expect(r.rounds.map((rd) => rd.points)).toEqual([[0, 1], [2, 0], [1, 0]]);
    expect(r.log.some((b) => b.key === 'moment.grumpy' && b.round === 2)).toBe(true);
    const plain = simulateSpar(...pair({ ...grumpy, traits: PLAIN }, opp));
    expect(plain.rounds.map((rd) => rd.points)).toEqual([[0, 1], [1, 0], [1, 0]]);
  });

  it('Clumsy: a Pounce may trip into a flinch, at most once per fight', () => {
    let fights = 0;
    for (let n = 0; n < 2000; n += 2) {
      const r = simulateSpar(...pair({ plan: same('pounce'), traits: ['clumsy', 'greedy'] }, { plan: same('guard') }, n));
      const trips = r.log.filter((b) => b.key === 'moment.trip');
      expect(trips.length).toBeLessThanOrEqual(1);
      const flinches = r.rounds.filter((rd) => rd.moves[0] === 'flinch').length;
      expect(flinches).toBe(trips.length);
      if (trips.length) fights++;
    }
    // P(at least one trip in 3 pounces) = 1 - 0.75^3 ≈ 0.58.
    expect(fights / 1000).toBeGreaterThan(0.5);
    expect(fights / 1000).toBeLessThan(0.66);
  });

  it('Clumsy never trips on Guard or Trick', () => {
    for (let n = 0; n < 400; n += 2) {
      const r = simulateSpar(...pair({ plan: ['guard', 'trick', 'guard'], traits: ['clumsy', 'greedy'] }, { plan: same('guard') }, n));
      expect(r.log.some((b) => b.key === 'moment.trip')).toBe(false);
    }
  });

  it('Sleepy and Dreamy: may doze in round 3 only, at most once', () => {
    for (const t of ['sleepy', 'dreamy']) {
      let dozed = 0;
      for (let n = 0; n < 2000; n += 2) {
        const r = simulateSpar(...pair({ plan: same('trick'), traits: [t, 'greedy'] }, { plan: same('guard') }, n));
        const dozes = r.log.filter((b) => b.key === 'moment.doze');
        expect(dozes.length).toBeLessThanOrEqual(1);
        if (dozes.length) {
          dozed++;
          expect(dozes[0]!.round).toBe(3);
          expect(r.rounds[2]!.moves[0]).toBe('flinch');
        }
        expect(r.rounds[0]!.moves[0]).not.toBe('flinch');
        expect(r.rounds[1]!.moves[0]).not.toBe('flinch');
      }
      expect(dozed / 1000).toBeGreaterThan(0.2);
      expect(dozed / 1000).toBeLessThan(0.3);
    }
  });

  it('Dramatic: each round lost adds the dramatic bonus to its finale roll', () => {
    let checked = 0;
    for (let n = 0; n < 2000 && checked < 20; n += 2) {
      // Lose round 1 (trick vs pounce), win round 2 (pounce vs trick), round 3 guard vs guard.
      const a: Build = { plan: ['trick', 'pounce', 'guard'], traits: ['dramatic', 'greedy'] };
      const b: Build = { plan: ['pounce', 'trick', 'guard'] };
      const r = simulateSpar(...pair(a, b, n));
      if (!r.finale) continue;
      const plain = simulateSpar(...pair({ ...a, traits: PLAIN }, b, n));
      const lost = r.rounds.filter((rd) => rd.points[1] > 0).length;
      expect(lost).toBeGreaterThanOrEqual(1);
      const f = r.log.find((x) => x.kind === 'finale' && x.key === 'finale.showoff')!;
      const pf = plain.log.find((x) => x.kind === 'finale' && x.key === 'finale.showoff')!;
      expect(f.points![0] - pf.points![0]).toBe(lost * SPAR_TUNING.dramaticBonus);
      expect(f.points![1]).toBe(pf.points![1]);
      expect(r.log.some((x) => x.key === 'moment.dramatic' && x.side === 'a')).toBe(true);
      checked++;
    }
    expect(checked).toBe(20);
  });
});

describe('simulateSpar: winning', () => {
  it('the finale runs only when points are tied, and there is always a winner', () => {
    let finales = 0;
    const rng = createRng(42);
    for (let i = 0; i < 2000; i++) {
      const [x, y] = randomPair(rng);
      const r = simulateSpar(x, y);
      const [pa, pb] = r.points;
      expect(pa).toBe(r.rounds.reduce((s, rd) => s + rd.points[0], 0));
      expect(pb).toBe(r.rounds.reduce((s, rd) => s + rd.points[1], 0));
      expect(r.finale).toBe(pa === pb);
      expect(r.log.some((b) => b.kind === 'finale')).toBe(r.finale);
      if (r.finale) finales++;
      else expect(r.winner).toBe(pa > pb ? 'a' : 'b');
      expect(['a', 'b']).toContain(r.winner);
      expect(r.log.at(-1)).toEqual({ kind: 'result', round: 0, side: r.winner, key: `result.${r.winner}-wins`, points: r.points });
    }
    expect(finales).toBeGreaterThan(0);
  });

  it('a finale tie-break picks a winner', () => {
    // Identical pets on the same moves every round: points tie whenever luck ties or splits evenly.
    let tieBreaks = 0;
    for (let n = 0; n < 4000 && tieBreaks === 0; n += 2) {
      const r = simulateSpar(...pair({ plan: same('guard') }, { plan: same('guard') }, n));
      if (r.log.some((b) => b.key === 'finale.tie-break')) {
        tieBreaks++;
        const f = r.log.find((b) => b.key === 'finale.showoff')!;
        expect(f.points![0]).toBe(f.points![1]);
      }
    }
    expect(tieBreaks).toBe(1);
  });
});

describe('simulateSpar: determinism', () => {
  it('argument order does not matter and the same inputs give the same log', () => {
    const rng = createRng(7);
    for (let i = 0; i < 300; i++) {
      const [x, y] = randomPair(rng);
      const r = simulateSpar(x, y);
      expect(simulateSpar(y, x)).toEqual(r);
      expect(simulateSpar(x, y)).toEqual(r);
      const xFirst = (x.nonce >>> 0) < (y.nonce >>> 0);
      expect(sideOf(r, x)).toBe(xFirst ? 'a' : 'b');
      expect(sideOf(r, y)).toBe(xFirst ? 'b' : 'a');
    }
  });

  it('orders sides by nonce (unsigned), then pet ID', () => {
    const lo = payload({ id: 'ffffffffffff', nonce: 5 });
    const hi = payload({ id: '000000000000', nonce: 0x90000000 });
    const r = simulateSpar(hi, lo);
    expect(r.a.pet.id).toBe('ffffffffffff');
    expect(r.key).toBe('00000005:90000000');
    const p1 = payload({ id: '0000000000ff', nonce: 9 });
    const p2 = payload({ id: '000000000100', nonce: 9 });
    expect(simulateSpar(p2, p1).a.pet.id).toBe('0000000000ff');
  });

  it('is symmetric for equal nonces with different pet IDs', () => {
    for (let n = 0; n < 50; n++) {
      const x = payload({ id: '00000000000a', nonce: n, plan: ['pounce', 'trick', 'guard'], traits: ['clumsy', 'dramatic'] });
      const y = payload({ id: '00000000000b', nonce: n, plan: ['trick', 'trick', 'pounce'], traits: ['sleepy', 'brave'] });
      const r = simulateSpar(x, y);
      expect(simulateSpar(y, x)).toEqual(r);
      expect(r.a.pet.id).toBe('00000000000a');
    }
  });

  it('is symmetric for equal nonce and pet ID with different coop names', () => {
    for (let n = 0; n < 50; n++) {
      const x = { ...payload({ nonce: n, plan: ['guard', 'guard', 'trick'] }), senderCoopName: 'Moon barn' };
      const y = { ...payload({ nonce: n, plan: ['pounce', 'trick', 'trick'], stats: { brawn: 90 } }), senderCoopName: 'Sun barn' };
      const r = simulateSpar(x, y);
      expect(simulateSpar(y, x)).toEqual(r);
      expect(r.a.senderCoopName).toBe('Moon barn'); // the lower encoded bytes
    }
  });

  it('normalises raw payloads through their code, so phones cannot diverge', () => {
    for (let n = 0; n < 50; n += 2) {
      const raw = payload({ id: 'ABCDEF012345', nonce: n, stats: { brawn: 70.6, speed: 140, wits: -3, charm: 49.5 }, plan: same('pounce') });
      raw.pet.bornAt += 29_000;
      raw.pet.coopAgeMs = 1234.5;
      const rawOpp = payload({ id: 'bbbbbbbbbbbb', nonce: n + 1, plan: same('trick') });
      const decode = (p: SparPayload): SparPayload => {
        const d = decodeAnyCode(encodeSparCode(p));
        if (!d.ok || d.kind !== 'spar') throw new Error('no round-trip');
        return d.payload;
      };
      const r = simulateSpar(raw, rawOpp);
      expect(r).toEqual(simulateSpar(decode(raw), decode(rawOpp)));
      expect(r.a.pet.id).toBe('abcdef012345');
      expect(r.a.pet.stats).toEqual({ brawn: 71, speed: 100, wits: 0, charm: 50 });
      expect(sideOf(r, raw)).toBe('a');
    }
  });

  it('rejects payloads that cannot be encoded', () => {
    const [x, y] = pair({}, {});
    expect(() => simulateSpar({ ...x, simVersion: 2 }, y)).toThrow();
    expect(() => simulateSpar({ ...x, plan: ['pounce', 'guard', 'kick'] as unknown as Plan }, y)).toThrow();
  });
});

describe('sim v1 frozen tables', () => {
  // Spar sim v1 is frozen from the first public deploy and the golden fixtures depend on these.
  // Changing any value here changes v1 fights: it requires simVersion 2, never an edit to v1.
  it('draws events from the first 6 rows, whose fears are fixed', () => {
    expect(V1_EVENT_COUNT).toBe(6);
    expect(SPAR_EVENTS.slice(0, V1_EVENT_COUNT).map((e) => [e.id, e.key, e.fearKey])).toEqual([
      [1, 'thunderclap', 'thunder'],
      [2, 'lights-flicker', 'the-dark'],
      [3, 'splash', 'water'],
      [4, 'crowd-roars', 'loud-noises'],
      [5, 'beetle', 'bugs'],
      [6, 'spooky-mist', 'ghosts'],
    ]);
  });

  it('pins the trait effects and tuning numbers', () => {
    expect(SPAR_TRAIT_EFFECTS).toEqual({
      brave: { fearImmune: true, moveBonus: { move: 'pounce', amount: 10 } },
      sneaky: { moveBonus: { move: 'trick', amount: 15 } },
      proud: { moveBonus: { move: 'guard', amount: 15 } },
      energetic: { round1Bonus: 10 },
      playful: { round1Bonus: 10 },
      grumpy: { afterLossBrawn: 10 },
      clumsy: { trips: true },
      sleepy: { dozes: true },
      dreamy: { dozes: true },
      dramatic: { dramatic: true },
    });
    expect(SPAR_TUNING).toEqual({ critGap: 30, sameMoveLuck: 50, finaleLuck: 60, dramaticBonus: 10, tripChance: 0.25, dozeChance: 0.25 });
  });

  it('sideOf finds a decoded copy of the payload', () => {
    const [x, y] = pair({}, {});
    const r = simulateSpar(y, x);
    expect(sideOf(r, { ...x, pet: { ...x.pet } })).toBe('a');
    expect(sideOf(r, { ...y })).toBe('b');
  });
});

// ---- fairness ---------------------------------------------------------------------------------

const ROLLABLE = TRAITS.filter((t) => t.rollable);
const hex = (rng: Rng, n: number): string => Array.from({ length: n }, () => rng.int(16).toString(16)).join('');

function randomPet(rng: Rng): Build {
  const t1 = rng.pick(ROLLABLE).key;
  let t2 = rng.pick(ROLLABLE).key;
  while (t2 === t1) t2 = rng.pick(ROLLABLE).key;
  return {
    id: hex(rng, 12),
    stats: { brawn: rng.range(0, 100), speed: rng.range(0, 100), wits: rng.range(0, 100), charm: rng.range(0, 100) },
    traits: [t1, t2],
    fear: rng.pick(FEARS).key,
  };
}

const randomPlan = (rng: Rng): Plan => [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)];

function randomPair(rng: Rng): [SparPayload, SparPayload] {
  return [
    payload({ ...randomPet(rng), plan: randomPlan(rng), nonce: rng.int(2 ** 32) }),
    payload({ ...randomPet(rng), plan: randomPlan(rng), nonce: rng.int(2 ** 32) }),
  ];
}

describe('fairness (spec §11 model)', () => {
  const N = 10_000;

  it('no move wins more than 40% of decided rounds, and side A wins 48-52%', () => {
    const rng = createRng(0x5ba12);
    const wins: Record<string, number> = { pounce: 0, guard: 0, trick: 0, flinch: 0 };
    let decided = 0;
    let sideA = 0;
    for (let i = 0; i < N; i++) {
      const r = simulateSpar(...randomPair(rng));
      if (r.winner === 'a') sideA++;
      for (const rd of r.rounds) {
        if (rd.points[0] === rd.points[1]) continue;
        decided++;
        wins[rd.moves[rd.points[0] > rd.points[1] ? 0 : 1]]!++;
      }
    }
    for (const m of MOVES) expect(wins[m]! / decided, m).toBeLessThanOrEqual(0.4);
    expect(wins.flinch).toBe(0);
    expect(sideA / N).toBeGreaterThanOrEqual(0.48);
    expect(sideA / N).toBeLessThanOrEqual(0.52);
  });

  it('a pet with every stat 30 higher wins 55-85%', () => {
    const rng = createRng(0x5ba13);
    let xWins = 0;
    for (let i = 0; i < N; i++) {
      const base = randomPet(rng);
      const s = base.stats!;
      const up = (v: number): number => Math.min(100, v + 30);
      const x = payload({
        ...base, id: hex(rng, 12), plan: randomPlan(rng), nonce: rng.int(2 ** 32),
        stats: { brawn: up(s.brawn!), speed: up(s.speed!), wits: up(s.wits!), charm: up(s.charm!) },
      });
      const y = payload({ ...base, plan: randomPlan(rng), nonce: rng.int(2 ** 32) });
      const r = simulateSpar(x, y);
      if (r.winner === sideOf(r, x)) xWins++;
    }
    expect(xWins / N).toBeGreaterThanOrEqual(0.55);
    expect(xWins / N).toBeLessThanOrEqual(0.85);
  });
});

describe('pickPlan', () => {
  const petWith = (traits: [string, string]): Pet => payload({ traits }).pet;

  it('only returns valid moves', () => {
    const rng = createRng(1);
    for (let i = 0; i < 500; i++) {
      const plan = pickPlan(petWith(['curious', 'shy']), rng);
      expect(plan).toHaveLength(3);
      for (const m of plan) expect(MOVES).toContain(m);
    }
  });

  it('a brave+grumpy pet picks pounce more than 45% of the time', () => {
    const rng = createRng(2);
    const count: Record<Move, number> = { pounce: 0, guard: 0, trick: 0 };
    for (let i = 0; i < 1000; i++) for (const m of pickPlan(petWith(['brave', 'grumpy']), rng)) count[m]++;
    expect(count.pounce / 3000).toBeGreaterThan(0.45);
  });

  it('weights guard and trick by their traits, and plain pets uniformly', () => {
    const share = (traits: [string, string], m: Move): number => {
      const rng = createRng(3);
      let c = 0;
      for (let i = 0; i < 1000; i++) c += pickPlan(petWith(traits), rng).filter((x) => x === m).length;
      return c / 3000;
    };
    expect(share(['gentle', 'proud'], 'guard')).toBeGreaterThan(0.5);
    expect(share(['sneaky', 'mischievous'], 'trick')).toBeGreaterThan(0.5);
    const plain = share(PLAIN, 'pounce');
    expect(plain).toBeGreaterThan(0.28);
    expect(plain).toBeLessThan(0.39);
  });
});

// ---- golden fixtures ------------------------------------------------------------------------

interface SparFixture { codes: [string, string]; result: Omit<SparResult, 'a' | 'b'> }

describe('spar.v1.json golden fixtures', () => {
  it('has at least 8 fights that replay identically', () => {
    const list = fixtures as unknown as SparFixture[];
    expect(list.length).toBeGreaterThanOrEqual(8);
    for (const f of list) {
      const [x, y] = f.codes.map((c) => {
        const d = decodeAnyCode(c);
        if (!d.ok || d.kind !== 'spar') throw new Error(`fixture code does not decode as spar: ${c}`);
        return d.payload;
      }) as [SparPayload, SparPayload];
      const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
      expect(rest).toEqual(f.result);
    }
  });

  it('include openers (replyTo 0) and replies (replyTo = the other side’s nonce)', () => {
    const pairs = (fixtures as unknown as SparFixture[]).map((f) => f.codes.map((c) => {
      const d = decodeAnyCode(c);
      if (!d.ok || d.kind !== 'spar') throw new Error(`fixture code does not decode as spar: ${c}`);
      return d.payload;
    }));
    expect(pairs.some(([x, y]) => x!.replyTo === 0 && y!.replyTo === 0)).toBe(true);
    expect(pairs.some(([x, y]) => x!.replyTo === 0 && y!.replyTo === x!.nonce)).toBe(true);
  });

  it('cover a finale, a fear flinch, a trip, a doze, a critical and a stand-off', () => {
    const keys = new Set((fixtures as unknown as SparFixture[]).flatMap((f) => [
      ...f.result.log.map((b) => b.key),
      ...(f.result.finale ? ['finale'] : []),
    ]));
    for (const k of ['finale', 'moment.fear', 'moment.trip', 'moment.doze', 'score.critical', 'score.standoff']) {
      expect(keys.has(k), k).toBe(true);
    }
  });
});

describe('spar.m2.json golden fixtures', () => {
  it('has 4 new-species fights that replay identically', () => {
    const list = fixturesM2 as unknown as SparFixture[];
    expect(list).toHaveLength(4);
    for (const f of list) {
      const [x, y] = f.codes.map((c) => {
        const d = decodeAnyCode(c);
        if (!d.ok || d.kind !== 'spar') throw new Error(`fixture code does not decode as spar: ${c}`);
        return d.payload;
      }) as [SparPayload, SparPayload];
      expect(x.pet.genes.speciesId).toBeGreaterThanOrEqual(7);
      expect(y.pet.genes.speciesId).toBeGreaterThanOrEqual(7);
      const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
      expect(rest).toEqual(f.result);
    }
  });
});

/** Both codes of a fixture fight, decoded as spar payloads. */
function decodedPair(f: SparFixture): [SparPayload, SparPayload] {
  return f.codes.map((c) => {
    const d = decodeAnyCode(c);
    if (!d.ok || d.kind !== 'spar') throw new Error(`fixture code does not decode as spar: ${c}`);
    return d.payload;
  }) as [SparPayload, SparPayload];
}

describe('spar.m4.json golden fixtures', () => {
  it('replays identically', () => {
    const list = fixturesM4 as unknown as SparFixture[];
    expect(list).toHaveLength(3);
    const drifted = new Set([traitId('aloof'), traitId('clingy')]);
    for (const f of list) {
      const [x, y] = decodedPair(f);
      expect([x, y].some((p) => p.pet.stage === 'adult' && p.pet.genes.traits.some((t) => drifted.has(t)))).toBe(true);
      const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
      expect(rest).toEqual(f.result);
    }
  });
});

describe('spar.m5.json golden fixtures', () => {
  it('spar.m5.json replays identically', () => {
    const list = fixturesM5 as unknown as SparFixture[];
    expect(list).toHaveLength(2);
    const [hybrid, blended] = list.map(decodedPair) as [[SparPayload, SparPayload], [SparPayload, SparPayload]];
    expect(hybrid.some((p) => p.pet.genes.speciesId >= 13)).toBe(true);
    for (const p of blended) expect([p.pet.genes.speciesId, ...p.pet.lineage.map((r) => r.speciesId)].every((id) => id <= 6)).toBe(true);
    expect(blended.some((p) => p.pet.lineage.length === 2)).toBe(true);
    for (const f of list) {
      const [x, y] = decodedPair(f);
      const { a: _a, b: _b, ...rest } = simulateSpar(x, y);
      expect(rest).toEqual(f.result);
    }
  });
});

describe('the sim ignores stage', () => {
  it('stage never changes a v1 fight', () => {
    for (const f of fixtures as unknown as SparFixture[]) {
      const flip = (p: SparPayload): SparPayload => {
        const flipped: SparPayload = { ...p, pet: { ...p.pet, stage: p.pet.stage === 'adult' ? 'baby' : 'adult' } };
        const d = decodeAnyCode(encodeSparCode(flipped));
        if (!d.ok || d.kind !== 'spar') throw new Error('re-encoded spar code does not decode');
        expect(d.payload.pet.stage).toBe(flipped.pet.stage);
        return d.payload;
      };
      const [x, y] = decodedPair(f);
      const { a: _a, b: _b, ...rest } = simulateSpar(flip(x), flip(y));
      expect(rest).toEqual(f.result);
    }
  });
});

describe('the sim ignores species', () => {
  it('gives the same result when both pets get species 10, form 1, pattern 0', () => {
    for (const f of fixtures as unknown as SparFixture[]) {
      const [x, y] = f.codes.map((c) => {
        const d = decodeAnyCode(c);
        if (!d.ok || d.kind !== 'spar') throw new Error(`fixture code does not decode as spar: ${c}`);
        return d.payload;
      }) as [SparPayload, SparPayload];
      const swap = (p: SparPayload): SparPayload => {
        const swapped: SparPayload = { ...p, pet: { ...p.pet, genes: { ...p.pet.genes, speciesId: 10, formId: 1, patternId: 0 } } };
        const d = decodeAnyCode(encodeSparCode(swapped));
        if (!d.ok || d.kind !== 'spar') throw new Error('re-encoded spar code does not decode');
        return d.payload;
      };
      const { a: _a, b: _b, ...rest } = simulateSpar(swap(x), swap(y));
      expect(rest).toEqual(f.result);
    }
  });
});
