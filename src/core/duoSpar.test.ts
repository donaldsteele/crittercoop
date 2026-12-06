import { describe, expect, it } from 'vitest';
import { LEAGUE, TRAITS } from '../data';
import { duoResult, duoRoundBeats, duoScore, duoWinner, firstPicker, pickDuo, startDuo, turnOf } from './duoSpar';
import type { DuoSpar } from './duoSpar';
import { rollPet } from './generate';
import { createRng } from './rng';
import { MOVES } from './sharecode';
import type { Move, Plan, SparPayload } from './sharecode';
import { sideOf, simulateSpar } from './spar';
import { normalised } from './sparOps';
import type { Pet } from './types';

const SPAR_TRAITS = ['brave', 'sneaky', 'proud', 'energetic', 'playful', 'grumpy', 'clumsy', 'sleepy', 'dreamy', 'dramatic'];
const traitId = (key: string): number => TRAITS.find((t) => t.key === key)!.id;
const ORIGIN = { coopId: 'ffffffff', coopName: 'Test', how: 'copy' } as const;

// One pet per spar trait, so every effect is represented whatever the rolls gave.
const traitPets: Pet[] = SPAR_TRAITS.map((k, i) => {
  const p = rollPet({ id: (0xabc000 + i).toString(16).padStart(12, '0'), speciesId: 1, seed: 9000 + i, now: 0, origin: ORIGIN });
  return { ...p, genes: { ...p.genes, traits: [traitId(k), traitId(SPAR_TRAITS[(i + 3) % 10]!)] as [number, number] } };
});
const pool: Pet[] = [
  ...LEAGUE.map((o) => o.pet),
  ...Array.from({ length: 150 }, (_, i) => rollPet({ id: (i + 1).toString(16).padStart(12, '0'), speciesId: 1 + (i % 3), seed: 7000 + i, now: 0, origin: ORIGIN })),
  ...traitPets,
];

const GUARDS: Plan = ['guard', 'guard', 'guard'];
const allPlans = (): Plan[] => MOVES.flatMap((a) => MOVES.flatMap((b) => MOVES.map((c): Plan => [a, b, c])));
/** A duo entrant's payload, as an entry code gives it: all-guard plan, sim v1, no reply, its own nonce. */
const entrant = (pet: Pet, nonce: number, coop = 'ffffffff'): SparPayload =>
  normalised({ pet, senderCoopId: coop, senderCoopName: 'Test', plan: GUARDS, nonce, simVersion: 1, replyTo: 0 });

/** Plays both plans in turn order through the duo layer. */
function play(d: DuoSpar, px: readonly Move[], py: readonly Move[]): DuoSpar {
  const plans = [px, py];
  for (let t = turnOf(d); t && d.picks[t.side].length < plans[t.side]!.length; t = turnOf(d)) {
    d = pickDuo(d, t.side, plans[t.side]![t.round - 1]!);
  }
  return d;
}

const cut = (plan: Plan, k: number): Plan => [0, 1, 2].map((i) => (i < k ? plan[i]! : 'guard')) as Plan;

function checkPrefix(x: SparPayload, y: SparPayload, px: Plan, py: Plan): void {
  const full = simulateSpar({ ...x, plan: px }, { ...y, plan: py });
  for (const k of [1, 2] as const) {
    const part = simulateSpar({ ...x, plan: cut(px, k) }, { ...y, plan: cut(py, k) });
    expect(part.log.filter((b) => b.round >= 1 && b.round <= k)).toEqual(full.log.filter((b) => b.round >= 1 && b.round <= k));
    expect(part.rounds.slice(0, k)).toEqual(full.rounds.slice(0, k));
  }
}

describe('prefix property of sim v1 with both sides padded', () => {
  it('holds exhaustively over all 27×27 plan pairs for seeded pairs covering every spar trait', () => {
    const rng = createRng(4242);
    const plans = allPlans();
    // The first 5 pairs put trait pet 2i against 2i+1, so each spar trait appears; then 15 random pairs.
    for (let i = 0; i < 20; i++) {
      const x = entrant(i < 5 ? traitPets[2 * i]! : rng.pick(pool), rng.int(2 ** 32));
      const y = entrant(i < 5 ? traitPets[2 * i + 1]! : rng.pick(pool), rng.int(2 ** 32));
      for (const px of plans) for (const py of plans) checkPrefix(x, y, px, py);
    }
  }, 120_000);

  it('holds for 1000 seeded random pairs with random plans', () => {
    const rng = createRng(777);
    const plan = (): Plan => [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)];
    for (let n = 0; n < 1000; n++) {
      const x = entrant(rng.pick(pool), rng.int(2 ** 32));
      const y = entrant(rng.pick(pool), rng.int(2 ** 32));
      checkPrefix(x, y, plan(), plan());
    }
  }, 60_000);
});

describe('duo turns', () => {
  const x = entrant(pool[0]!, 11);
  const y = entrant(pool[1]!, 22, 'eeeeeeee');

  it('first picker alternates by round', () => {
    expect([firstPicker(1), firstPicker(2), firstPicker(3)]).toEqual([0, 1, 0]);
  });

  it('turn order alternates first picker: 0,1 then 1,0 then 0,1', () => {
    let d = startDuo(x, y);
    const seen: { round: number; side: number }[] = [];
    for (let t = turnOf(d); t; t = turnOf(d)) {
      seen.push(t);
      d = pickDuo(d, t.side, 'pounce');
    }
    expect(seen).toEqual([
      { round: 1, side: 0 }, { round: 1, side: 1 },
      { round: 2, side: 1 }, { round: 2, side: 0 },
      { round: 3, side: 0 }, { round: 3, side: 1 },
    ]);
    expect(d.picks).toEqual([['pounce', 'pounce', 'pounce'], ['pounce', 'pounce', 'pounce']]);
  });

  it('picking out of turn throws', () => {
    let d = startDuo(x, y);
    expect(() => pickDuo(d, 1, 'guard')).toThrow();
    d = pickDuo(d, 0, 'guard');
    expect(() => pickDuo(d, 0, 'guard')).toThrow();
    d = pickDuo(d, 1, 'trick');
    expect(() => pickDuo(d, 0, 'guard')).toThrow();
    d = pickDuo(pickDuo(d, 1, 'trick'), 0, 'pounce');
    d = pickDuo(pickDuo(d, 0, 'guard'), 1, 'guard');
    expect(turnOf(d)).toBeNull();
    expect(() => pickDuo(d, 0, 'guard')).toThrow();
    expect(() => pickDuo(d, 1, 'guard')).toThrow();
  });

  it('startDuo normalises and leaves picks empty; pickDuo does not mutate', () => {
    const d = startDuo(x, y);
    expect(d.x).toEqual(normalised(x));
    expect(d.picks).toEqual([[], []]);
    pickDuo(d, 0, 'trick');
    expect(d.picks).toEqual([[], []]);
  });
});

describe('duo results', () => {
  it('duoWinner matches simulateSpar on the full plans, mapped to x/y via sideOf', () => {
    const rng = createRng(99);
    let xWins = 0, yWins = 0;
    for (let n = 0; n < 200; n++) {
      const x = entrant(rng.pick(pool), rng.int(2 ** 32));
      const y = entrant(rng.pick(pool), rng.int(2 ** 32), 'eeeeeeee');
      const px: Plan = [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)];
      const py: Plan = [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)];
      const d = play(startDuo(x, y), px, py);
      const fx = { ...x, plan: px };
      const r = simulateSpar(fx, { ...y, plan: py });
      const want = r.winner === sideOf(r, fx) ? 0 : 1;
      expect(duoWinner(d)).toBe(want);
      if (want === 0) xWins++; else yWins++;
      expect(duoResult(d).log).toEqual(r.log);
      for (const k of [1, 2, 3] as const) expect(duoRoundBeats(d, k)).toEqual(r.log.filter((b) => b.round === k));
      const i = sideOf(r, fx) === 'a' ? 0 : 1;
      expect(duoScore(d)).toEqual([
        r.rounds.reduce((s, x) => s + x.points[i]!, 0),
        r.rounds.reduce((s, x) => s + x.points[1 - i]!, 0),
      ]);
    }
    expect(xWins).toBeGreaterThan(0);
    expect(yWins).toBeGreaterThan(0);
  });

  it('duoScore after round 1 equals round 1 points only', () => {
    const rng = createRng(5);
    for (let n = 0; n < 100; n++) {
      const x = entrant(rng.pick(pool), rng.int(2 ** 32));
      const y = entrant(rng.pick(pool), rng.int(2 ** 32), 'eeeeeeee');
      const px: Plan = [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)];
      const py: Plan = [rng.pick(MOVES), rng.pick(MOVES), rng.pick(MOVES)];
      let d = startDuo(x, y);
      expect(duoScore(d)).toEqual([0, 0]);
      d = pickDuo(d, 0, px[0]);
      expect(duoScore(d)).toEqual([0, 0]); // round 1 is not complete yet
      d = pickDuo(d, 1, py[0]);
      const fx = { ...x, plan: px };
      const r = simulateSpar(fx, { ...y, plan: py });
      const i = sideOf(r, fx) === 'a' ? 0 : 1;
      expect(duoScore(d)).toEqual([r.rounds[0]!.points[i], r.rounds[0]!.points[1 - i]]);
    }
  });

  it('round beats and the winner refuse incomplete rounds', () => {
    const x = entrant(pool[2]!, 5);
    const y = entrant(pool[3]!, 6, 'eeeeeeee');
    let d = pickDuo(startDuo(x, y), 0, 'trick');
    expect(() => duoRoundBeats(d, 1)).toThrow();
    expect(() => duoWinner(d)).toThrow();
    d = pickDuo(d, 1, 'pounce');
    expect(duoRoundBeats(d, 1).length).toBeGreaterThan(0);
    expect(() => duoRoundBeats(d, 2)).toThrow();
    d = play(d, ['trick', 'guard'], ['pounce', 'guard']);
    expect(() => duoRoundBeats(d, 3)).toThrow();
    expect(() => duoWinner(d)).toThrow();
  });
});
