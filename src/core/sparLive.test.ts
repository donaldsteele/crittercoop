import { describe, expect, it } from 'vitest';
import { LEAGUE, TELL_TUNING, TRAITS } from '../data';
import { rollPet } from './generate';
import { createRng } from './rng';
import { MOVES } from './sharecode';
import type { Move, Plan, SparPayload } from './sharecode';
import { sideOf, simulateSpar } from './spar';
import { normalised } from './sparOps';
import { finalMine, liveResult, liveScore, pickMove, readOf, roundBeats, startLive, tellChance, tellFor } from './sparLive';
import type { LiveSpar } from './sparLive';
import type { Pet } from './types';

const SPAR_TRAITS = ['brave', 'sneaky', 'proud', 'energetic', 'playful', 'grumpy', 'clumsy', 'sleepy', 'dreamy', 'dramatic'];
const traitId = (key: string): number => TRAITS.find((t) => t.key === key)!.id;
const ORIGIN = { coopId: 'ffffffff', coopName: 'Test', how: 'copy' } as const;

const pool: Pet[] = [
  ...LEAGUE.map((o) => o.pet),
  ...Array.from({ length: 150 }, (_, i) => rollPet({ id: (i + 1).toString(16).padStart(12, '0'), speciesId: 1 + (i % 3), seed: 7000 + i, now: 0, origin: ORIGIN })),
  // One pet per spar trait, so every effect is represented whatever the rolls gave.
  ...SPAR_TRAITS.map((k, i) => {
    const p = rollPet({ id: (0xabc000 + i).toString(16).padStart(12, '0'), speciesId: 1, seed: 9000 + i, now: 0, origin: ORIGIN });
    return { ...p, genes: { ...p.genes, traits: [traitId(k), traitId(SPAR_TRAITS[(i + 3) % 10]!)] as [number, number] } };
  }),
];

const allPlans = (): Plan[] => MOVES.flatMap((a) => MOVES.flatMap((b) => MOVES.map((c): Plan => [a, b, c])));
const payload = (pet: Pet, plan: Plan, nonce: number): SparPayload =>
  normalised({ pet, senderCoopId: 'ffffffff', senderCoopName: 'Test', plan, nonce, simVersion: 1, replyTo: 0 });

function withPicks(live: LiveSpar, picks: readonly Move[]): LiveSpar {
  return picks.reduce(pickMove, live);
}

describe('prefix property of sim v1', () => {
  it('beats and points of round k do not depend on my later moves', () => {
    const rng = createRng(12345);
    const seen = new Set<string>();
    let pairs = 0;
    for (let n = 0; n < 300; n++) {
      // The first 10 pairs put each spar trait on my side so none is left to chance.
      const mine = n < 10 ? pool[pool.length - 10 + n]! : rng.pick(pool);
      const theirs = rng.pick(pool);
      for (const p of [mine, theirs]) for (const t of p.genes.traits) seen.add(TRAITS.find((x) => x.id === t)!.key);
      const opp = payload(theirs, [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)], rng.int(2 ** 32));
      const me = payload(mine, ['guard', 'guard', 'guard'], rng.int(2 ** 32));
      pairs++;
      for (const plan of allPlans()) {
        const full = withPicks(startLive(me, opp), plan);
        const done = liveResult(full);
        for (const k of [1, 2] as const) {
          const part = withPicks(startLive(me, opp), plan.slice(0, k));
          expect(roundBeats(part, k)).toEqual(roundBeats(full, k));
          for (let j = 1; j <= k; j++) expect(roundBeats(part, j as 1 | 2)).toEqual(roundBeats(full, j as 1 | 2));
          const side = sideOf(done, finalMine(full));
          const want = done.rounds.slice(0, k).reduce((s, x) => s + x.points[side === 'a' ? 0 : 1], 0);
          const wantT = done.rounds.slice(0, k).reduce((s, x) => s + x.points[side === 'a' ? 1 : 0], 0);
          expect(liveScore(part)).toEqual({ mine: want, theirs: wantT });
        }
      }
    }
    expect(pairs).toBe(300);
    for (const k of SPAR_TRAITS) expect(seen.has(k)).toBe(true);
  }, 120_000);
});

describe('tell', () => {
  const base = (myWits: number, theirWits: number, nonceA = 1, nonceB = 2): LiveSpar => {
    const a = pool[0]!, b = pool[1]!;
    const mk = (p: Pet, w: number) => ({ ...p, stats: { ...p.stats, wits: w } });
    return startLive(payload(mk(a, myWits), ['guard', 'guard', 'guard'], nonceA), payload(mk(b, theirWits), ['pounce', 'guard', 'trick'], nonceB));
  };

  it('chance follows Wits and is clamped', () => {
    expect(tellChance(base(50, 50))).toBeCloseTo(0.6);
    expect(tellChance(base(100, 40))).toBe(TELL_TUNING.max);
    expect(tellChance(base(40, 100))).toBe(TELL_TUNING.min);
    expect(readOf(base(100, 40))).toBe('sharp');
    expect(readOf(base(50, 50))).toBe('fair');
    expect(readOf(base(40, 100))).toBe('shaky');
  });

  it('is stable; a false tell is one of the other two moves and ignores my picks', () => {
    const live = base(50, 50);
    for (const r of [1, 2, 3] as const) expect(tellFor(live, r)).toBe(tellFor(live, r));
    let falseTells = 0;
    for (let n = 0; n < 500; n++) {
      const l = base(50, 50, n, n + 9999);
      const other = { ...l, mine: { ...l.mine, plan: ['trick', 'pounce', 'guard'] as typeof l.mine.plan }, picks: ['trick', 'trick', 'trick'] as typeof l.picks };
      for (const r of [1, 2, 3] as const) {
        const t = tellFor(l, r);
        const real = l.theirs.plan[r - 1]!;
        expect(MOVES).toContain(t);
        if (t !== real) {
          falseTells++;
          expect(MOVES.filter((m) => m !== real)).toContain(t);
        }
        expect(tellFor(other, r)).toBe(t);
        expect(tellFor({ ...l, picks: [...MOVES].slice(0, r - 1) }, r)).toBe(t);
      }
    }
    expect(falseTells).toBeGreaterThan(100);
  });

  const rate = (myW: number, theirW: number): number => {
    let hit = 0, n = 0;
    for (let i = 0; i < 1000; i++) {
      const l = base(myW, theirW, i * 7 + 1, i * 13 + 5);
      for (const r of [1, 2, 3] as const) { n++; if (tellFor(l, r) === l.theirs.plan[r - 1]) hit++; }
    }
    return hit / n;
  };
  it('shows the truth 60% at equal Wits, 85% capped, 40% floored', () => {
    expect(Math.abs(rate(50, 50) - 0.6)).toBeLessThan(0.03);
    expect(Math.abs(rate(100, 40) - 0.85)).toBeLessThan(0.03);
    expect(Math.abs(rate(40, 100) - 0.4)).toBeLessThan(0.03);
  });
});

describe('live state', () => {
  it('finalMine keeps the nonce and takes the picks; guards misuse', () => {
    const me = payload(pool[0]!, ['trick', 'trick', 'trick'], 77);
    const opp = payload(pool[1]!, ['pounce', 'guard', 'trick'], 88);
    let live = startLive(me, opp);
    expect(live.picks).toEqual([]);
    expect(() => finalMine(live)).toThrow();
    expect(() => roundBeats(live, 1)).toThrow();
    live = withPicks(live, ['pounce', 'guard', 'trick']);
    expect(finalMine(live).nonce).toBe(me.nonce);
    expect(finalMine(live).plan).toEqual(['pounce', 'guard', 'trick']);
    expect(() => pickMove(live, 'guard')).toThrow();
    expect(liveResult(live).key).toBe(simulateSpar(finalMine(live), opp).key);
    expect(liveResult(live).log).toEqual(simulateSpar(finalMine(live), opp).log);
  });
});

