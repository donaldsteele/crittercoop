import { describe, expect, it } from 'vitest';
import { GAME_TUNING, SNACK_RULES as R } from '../../data';
import { gameTier } from './common';
import { newSnackCatch, snackSchedule, stepSnack } from './snackCatch';
import type { SnackInput, SnackState } from './snackCatch';

const SEEDS = Array.from({ length: 20 }, (_, i) => 1000 + i * 7919);
const IDLE: SnackInput = { dir: 0, targetX: null };
const DURATION = GAME_TUNING['snack-catch'].durationMs;

function play(s: SnackState, stepMs: number, input: (s: SnackState) => SnackInput): SnackState {
  let cur = s;
  for (let guard = 0; !cur.done && guard < 100_000; guard++) cur = stepSnack(cur, stepMs, input(cur));
  return cur;
}
const bot = (s: SnackState): SnackInput => {
  const low = s.falling.filter((f) => f.kind !== 'pebble').sort((a, b) => b.y - a.y)[0];
  return { dir: 0, targetX: low ? low.x : null };
};

describe('snackSchedule', () => {
  it('is deterministic, ordered and inside the game', () => {
    for (const seed of SEEDS) {
      const a = snackSchedule(seed);
      expect(a).toEqual(snackSchedule(seed));
      expect(a.length).toBeGreaterThan(20);
      a.forEach((sp, i) => {
        expect(sp.at).toBeGreaterThanOrEqual(600);
        expect(sp.at).toBeLessThanOrEqual(28_500);
        if (i > 0) expect(sp.at).toBeGreaterThan(a[i - 1]!.at);
        expect(sp.x).toBeGreaterThanOrEqual(8);
        expect(sp.x).toBeLessThanOrEqual(112);
        if (sp.at < 10_000) expect(sp.kind).not.toBe('pebble');
        expect(sp.face).toBeGreaterThanOrEqual(0);
        expect(sp.face).toBeLessThan(6);
        if (sp.kind !== 'snack') expect(sp.face).toBe(0);
      });
    }
  });

  it('gets faster', () => {
    for (const seed of SEEDS) {
      const a = snackSchedule(seed);
      const meanGap = (from: number, to: number): number => {
        const part = a.filter((s) => s.at >= from && s.at < to);
        return (part[part.length - 1]!.at - part[0]!.at) / (part.length - 1);
      };
      expect(meanGap(DURATION - 10_000, DURATION)).toBeLessThan(meanGap(0, 10_000));
      expect(a[a.length - 1]!.speed).toBeGreaterThan(a[0]!.speed);
    }
  });
});

describe('stepSnack', () => {
  it('an idle pet scores little', () => {
    for (const seed of SEEDS) {
      const end = play(newSnackCatch(seed, null), 16, () => IDLE);
      expect(gameTier(1, end.score), `seed ${seed} scored ${end.score}`).toBe(0);
    }
  });

  it('a good player reaches tier 2', () => {
    for (const seed of SEEDS) {
      const end = play(newSnackCatch(seed, null), 16, bot);
      expect(gameTier(1, end.score), `seed ${seed} scored ${end.score}`).toBe(2);
    }
  });

  it('catching a pebble costs a point but never goes below 0', () => {
    const pebble = { at: 0, x: 60, kind: 'pebble' as const, face: 0, speed: 60 };
    const snack = { at: 0, x: 60, kind: 'snack' as const, face: 2, speed: 60 };
    const base = newSnackCatch(1, null);
    const atZero = play({ ...base, schedule: [pebble] }, 20, () => IDLE);
    expect(atZero.score).toBe(0);
    expect(atZero.caught).toBe(0);
    const s: SnackState = { ...base, schedule: [snack, { ...pebble, at: 2000 }] };
    let cur: SnackState = s;
    const seen: string[] = [];
    while (!cur.done) {
      cur = stepSnack(cur, 20, IDLE);
      seen.push(...cur.events.map((e) => e.type));
      if (cur.t === 1900) expect(cur.score).toBe(1);
    }
    expect(seen).toEqual(['catch', 'pebble']);
    expect(cur.score).toBe(0);
  });

  it('scores a star and reports a missed snack', () => {
    const base = newSnackCatch(1, null);
    const star = { at: 0, x: 60, kind: 'star' as const, face: 0, speed: 60 };
    const far = { at: 0, x: 8, kind: 'snack' as const, face: 1, speed: 60 };
    const end = play({ ...base, schedule: [star, far] }, 20, () => IDLE);
    expect(end.score).toBe(R.starPoints);
    let cur: SnackState = { ...base, schedule: [far] };
    const seen: string[] = [];
    while (!cur.done) { cur = stepSnack(cur, 20, IDLE); seen.push(...cur.events.map((e) => e.type)); }
    expect(seen).toEqual(['miss']);
  });

  it('the pet stays in bounds, and targetX does not overshoot', () => {
    let s = newSnackCatch(1, null);
    for (let i = 0; i < 100; i++) s = stepSnack(s, 20, { dir: -1, targetX: null });
    expect(s.petX).toBe(R.minX);
    for (let i = 0; i < 100; i++) s = stepSnack(s, 20, { dir: 1, targetX: null });
    expect(s.petX).toBe(R.maxX);
    for (let i = 0; i < 100; i++) s = stepSnack(s, 20, { dir: 1, targetX: 1000 });
    expect(s.petX).toBe(R.maxX);
    s = newSnackCatch(1, null);
    s = stepSnack(s, 20, { dir: -1, targetX: 61 });
    expect(s.petX).toBe(61);
    s = stepSnack(s, 20, { dir: 0, targetX: 60.5 });
    expect(s.petX).toBe(60.5);
    s = stepSnack(s, 20, { dir: 0, targetX: 50 });
    expect(s.petX).toBeCloseTo(60.5 - (R.petSpeed * 20) / 1000, 9);
  });

  it('the game ends at 30 s, and a give-up ends it early with gaveUp', () => {
    const full = play(newSnackCatch(3, null), 16, () => IDLE);
    expect(full.done).toBe(true);
    expect(full.gaveUp).toBe(false);
    expect(full.t).toBeGreaterThanOrEqual(DURATION);
    expect(full.t).toBeLessThan(DURATION + 16);
    const early = play(newSnackCatch(3, 20_000), 20, () => IDLE);
    expect(early.t).toBe(20_000);
    expect(early.done).toBe(true);
    expect(early.gaveUp).toBe(true);
    expect(newSnackCatch(3, 99_999).endAt).toBe(DURATION);
  });

  it('is frame-rate independent for scripted input (10 ms vs 20 ms)', () => {
    const script = (s: SnackState): SnackInput => {
      const phase = Math.floor(s.t / 1500) % 4;
      return phase === 0 ? { dir: 1, targetX: null } : phase === 1 ? { dir: 0, targetX: 30 }
        : phase === 2 ? { dir: -1, targetX: null } : { dir: 0, targetX: 75 };
    };
    for (const seed of SEEDS) {
      const a = play(newSnackCatch(seed, null), 10, script);
      const b = play(newSnackCatch(seed, null), 20, script);
      expect(Math.abs(a.score - b.score), `seed ${seed}: ${a.score} vs ${b.score}`).toBeLessThanOrEqual(1);
      expect(a.t).toBe(b.t);
    }
  });

  it('a 10 s frame advances at most 100 ms', () => {
    const s = newSnackCatch(1, null);
    expect(stepSnack(s, 10_000, IDLE).t - s.t).toBe(100);
  });

  it('a done game does not change', () => {
    const end = play(newSnackCatch(5, null), 20, bot);
    const again = stepSnack(end, 100, { dir: 1, targetX: null });
    expect(again).toEqual({ ...end, events: [] });
  });

  it('a baby catches on the rules line; adult art (24 px) catches at its drawn head, 8 px higher and 4 px wider', () => {
    const baby = newSnackCatch(1, null);
    expect([baby.catchY, baby.catchRadius]).toEqual([R.catchY, R.catchRadius]);
    const adult = newSnackCatch(1, null, 24);
    expect([adult.catchY, adult.catchRadius]).toEqual([R.catchY - 8, R.catchRadius + 4]);
    // Straight above the pet: the adult catches it sooner, at its higher head.
    const above = { at: 0, x: 60, kind: 'snack' as const, face: 0, speed: 60 };
    const caughtAt = (s: SnackState): number => {
      let cur = s;
      while (!cur.done) {
        cur = stepSnack(cur, 20, IDLE);
        if (cur.events.some((e) => e.type === 'catch')) return cur.t;
      }
      return -1;
    };
    const tBaby = caughtAt({ ...baby, schedule: [above] });
    const tAdult = caughtAt({ ...adult, schedule: [above] });
    expect(tBaby).toBeGreaterThan(0);
    expect(tAdult).toBeGreaterThan(0);
    expect(tBaby - tAdult).toBeGreaterThanOrEqual((8 / 60) * 1000 - 20);
    // Just past a baby's reach but over an adult's wider head.
    const side = { ...above, x: 60 + R.catchRadius + 3 };
    expect(play({ ...baby, schedule: [side] }, 20, () => IDLE).caught).toBe(0);
    expect(play({ ...adult, schedule: [side] }, 20, () => IDLE).caught).toBe(1);
  });
});
