import { describe, expect, test } from 'vitest';
import { GAME_TUNING } from '../../data';
import { gapMs, litMs } from './copy';
import {
  duoBopHole, duoBopWinner, duoFlip, duoMatchWinner, duoPad, litDuoPad, newDuoBop, newDuoCopy, newDuoMatch,
  stepDuoBop, stepDuoCopy, stepDuoMatch,
} from './duo';
import type { DuoCopy, DuoMatch } from './duo';

const fixedMatch = (): DuoMatch => {
  const d = newDuoMatch(1);
  return { ...d, m: { ...d.m, faces: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5] } };
};
const flips = (d: DuoMatch, ...ix: number[]): DuoMatch => ix.reduce((acc, i) => duoFlip(acc, i).d, d);

describe('duo match', () => {
  test('a pair keeps the turn and scores for that player', () => {
    const d = flips(fixedMatch(), 0, 1);
    expect(d.pairs).toEqual([1, 0]);
    expect(d.turn).toBe(0);
  });
  test('a miss passes the turn after the cards turn down', () => {
    let d = flips(fixedMatch(), 0, 2);
    expect(d.turn).toBe(0);
    d = stepDuoMatch(d, 100);
    expect(d.turn).toBe(0);
    for (let i = 0; i < 40; i++) d = stepDuoMatch(d, 50);
    expect(d.m.up).toEqual([]);
    expect(d.turn).toBe(1);
    d = flips(d, 2, 3);
    expect(d.pairs).toEqual([0, 1]);
    expect(d.turn).toBe(1);
  });
  test('flipping on during a miss passes the turn to the next player', () => {
    const d = flips(fixedMatch(), 0, 2, 4);
    expect(d.turn).toBe(1);
    expect(d.m.up).toEqual([4]);
  });
  test('equal pairs at the end is a draw; no timer ends it', () => {
    let d = fixedMatch();
    for (let i = 0; i < 100; i++) d = stepDuoMatch(d, 1000);
    expect(d.m.done).toBe(false);
    expect(duoMatchWinner(d)).toBeNull();
    d = flips(d, 0, 1, 2, 3, 4, 5); // player 0: 3 pairs
    d = flips(d, 6, 8, 6, 7); // miss then fix: hand over
    for (let i = 0; i < 40; i++) d = stepDuoMatch(d, 50);
    expect(d.turn).toBe(1);
    d = flips(d, 6, 7, 8, 9, 10, 11); // player 1: 3 pairs
    expect(d.pairs).toEqual([3, 3]);
    expect(d.m.done).toBe(true);
    expect(duoMatchWinner(d)).toBe('draw');
  });
  test('a larger count wins', () => {
    let d = flips(fixedMatch(), 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);
    expect(duoMatchWinner(d)).toBe(0);
    d = { ...d, pairs: [1, 5] };
    expect(duoMatchWinner(d)).toBe(1);
  });
});

const run = (d: DuoCopy): DuoCopy => {
  let c = d;
  for (let i = 0; i < 1000 && c.phase === 'show'; i++) c = stepDuoCopy(c, 50);
  return c;
};

describe('duo copy', () => {
  test('player 0 adds, player 1 sees it shown, repeats it, adds one', () => {
    let d = newDuoCopy();
    expect([d.turn, d.phase, d.seq]).toEqual([0, 'add', []]);
    d = duoPad(d, 2).d;
    expect([d.turn, d.phase, d.seq]).toEqual([1, 'show', [2]]);
    d = run(d);
    expect(d.phase).toBe('repeat');
    const r = duoPad(d, 2);
    expect(r.event).toBe('right');
    d = r.d;
    expect(d.phase).toBe('add');
    const a = duoPad(d, 1);
    expect(a.event).toBe('added');
    expect([a.d.turn, a.d.phase, a.d.seq]).toEqual([0, 'show', [2, 1]]);
  });
  test('litDuoPad follows the show timing', () => {
    let d = duoPad(newDuoCopy(), 3).d;
    d = duoPad(run(duoPad(run(d), 3).d), 0).d;
    expect(d.seq).toEqual([3, 0]);
    expect(litDuoPad(d)).toBeNull();
    const start = d.t;
    const probe = (ms: number): number | null => litDuoPad({ ...d, t: start + ms });
    expect(probe(1)).toBeNull(); // lead
    expect(probe(400)).toBe(3);
    const per = litMs(2) + gapMs(2);
    expect(probe(400 + per)).toBe(0);
  });
  test('a wrong pad in repeat makes that player the loser', () => {
    let d = run(duoPad(newDuoCopy(), 2).d);
    const r = duoPad(d, 3);
    expect(r.event).toBe('wrong');
    expect(r.d.phase).toBe('over');
    expect(r.d.loser).toBe(1);
    d = r.d;
    expect(duoPad(d, 2).event).toBe('ignored');
  });
  test('pads during show are ignored', () => {
    const d = duoPad(newDuoCopy(), 2).d;
    const r = duoPad(d, 2);
    expect(r.event).toBe('ignored');
    expect(r.d).toBe(d);
  });
});

describe('duo bop', () => {
  test('both halves get identical schedules', () => {
    const d = newDuoBop(77);
    expect(d.a.schedule).toEqual(d.b.schedule);
    expect(d.a.endAt).toBe(GAME_TUNING.bop.durationMs);
  });
  test('a hit on one side does not change the other', () => {
    let d = newDuoBop(77);
    const first = d.a.schedule[0]!;
    for (let t = 0; t < first.at + 10; t += 10) d = stepDuoBop(d, 10);
    const r = duoBopHole(d, 0, first.hole);
    expect(r.event).toBe('bop');
    expect(r.d.a.score).toBeGreaterThan(0);
    expect(r.d.b).toBe(d.b);
    expect(r.d.b.score).toBe(0);
  });
  test('the winner is known once both are done', () => {
    let d = newDuoBop(5);
    expect(duoBopWinner(d)).toBeNull();
    for (let i = 0; i < 4000 && !(d.a.done && d.b.done); i++) d = stepDuoBop(d, 100);
    expect(duoBopWinner(d)).toBe('draw');
    d = { ...d, a: { ...d.a, score: 9 } };
    expect(duoBopWinner(d)).toBe(0);
  });
});
