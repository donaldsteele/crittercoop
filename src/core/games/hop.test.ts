import { describe, expect, it } from 'vitest';
import { GAME_TUNING, HOP_RULES as R } from '../../data';
import { gameTier } from './common';
import { hopSchedule, newHop, obstacleX, stepHop } from './hop';
import type { HopState, Obstacle } from './hop';

const SEEDS = Array.from({ length: 20 }, (_, i) => 1000 + i * 7919);
const DURATION = GAME_TUNING.hop.durationMs;

function play(s: HopState, stepMs: number, press: (s: HopState) => boolean): HopState {
  let cur = s;
  for (let guard = 0; !cur.done && guard < 100_000; guard++) cur = stepHop(cur, stepMs, press(cur));
  return cur;
}
const never = (): boolean => false;
const bot = (s: HopState): boolean => {
  const i = s.schedule.findIndex((o, k) => !s.resolved[k] && o.at <= s.t);
  if (i < 0) return false;
  const d = obstacleX(s.schedule[i]!, s.t) - (R.petX + R.petW / 2);
  return s.y === 0 && d >= 6 && d <= 14;
};
const rock = (at: number): Obstacle => ({ at, kind: 'rock', speed: 60 });

describe('hopSchedule', () => {
  it('is deterministic and ascending, and speeds rise', () => {
    for (const seed of SEEDS) {
      const a = hopSchedule(seed);
      expect(a).toEqual(hopSchedule(seed));
      expect(a.length).toBeGreaterThan(20);
      expect(a[0]!.at).toBe(R.firstAt);
      a.forEach((o, i) => {
        expect(o.at).toBeLessThan(DURATION);
        if (i > 0) expect(o.at).toBeGreaterThan(a[i - 1]!.at);
      });
      expect(a[a.length - 1]!.speed).toBeGreaterThan(a[0]!.speed);
    }
  });
});

describe('stepHop', () => {
  it('a jump peaks above the tallest obstacle and lands', () => {
    let s: HopState = { ...newHop(1, null), schedule: [], resolved: [] };
    let peak = 0;
    let landedAt = -1;
    s = stepHop(s, 20, true);
    for (let i = 0; i < 80 && landedAt < 0; i++) {
      peak = Math.max(peak, s.y);
      if (s.y === 0 && s.t > 20) landedAt = s.t;
      s = stepHop(s, 20, false);
    }
    expect(peak).toBeGreaterThanOrEqual(24);
    expect(landedAt).toBeGreaterThan(0);
    expect(landedAt).toBeLessThanOrEqual(800);
  });

  it('a press just before landing is buffered', () => {
    const empty: HopState = { ...newHop(1, null), schedule: [], resolved: [] };
    const run = (extraPressAt: number | null): { t: number; type: string }[] => {
      let s = empty;
      const log: { t: number; type: string }[] = [];
      for (let i = 0; i < 100; i++) {
        s = stepHop(s, 20, s.t === 0 || s.t === extraPressAt);
        s.events.forEach((e) => log.push({ t: s.t, type: e.type }));
      }
      return log;
    };
    const land = run(null).find((e) => e.type === 'land')!;
    expect(land).toBeDefined();
    const log = run(land.t - 100);
    expect(log.filter((e) => e.type === 'jump')).toHaveLength(2);
    // a press just before landing starts the next jump on the first grounded slice
    expect(log.filter((e) => e.type === 'jump')[1]!.t).toBe(land.t + 20);
    // pressed well before landing, the buffer expires and no second jump starts
    expect(run(land.t - 400).filter((e) => e.type === 'jump')).toHaveLength(1);
  });

  it('standing still loses 3 hearts and ends early, with tier 0', () => {
    for (const seed of SEEDS) {
      const end = play(newHop(seed, null), 16, never);
      expect(end.hearts, `seed ${seed}`).toBe(0);
      expect(end.done).toBe(true);
      expect(end.t).toBeLessThan(DURATION);
      expect(end.gaveUp).toBe(false);
      expect(end.score, `seed ${seed}`).toBe(0);
      expect(gameTier(2, end.score)).toBe(0);
    }
  });

  it('a good player reaches tier 2', () => {
    for (const seed of SEEDS) {
      const end = play(newHop(seed, null), 16, bot);
      expect(gameTier(2, end.score), `seed ${seed} scored ${end.score}, hearts ${end.hearts}`).toBe(2);
    }
  });

  it('a bump gives invulnerability', () => {
    const base = newHop(1, null);
    const s: HopState = { ...base, schedule: [rock(0), rock(400)], resolved: [false, false] };
    let cur = s;
    const bumps: number[] = [];
    while (cur.t < 3000) {
      cur = stepHop(cur, 20, false);
      cur.events.forEach((e) => { if (e.type === 'bump') bumps.push(cur.t); });
    }
    expect(bumps).toHaveLength(1);
    expect(cur.hearts).toBe(R.hearts - 1);
    expect(cur.resolved).toEqual([true, true]);
    expect(cur.score).toBe(0);
  });

  it('an obstacle passed while invulnerable gives no score', () => {
    const s: HopState = { ...newHop(1, null), schedule: [rock(0), rock(400)], resolved: [false, false], y: 0 };
    const end = play({ ...s, endAt: 4000 }, 20, never);
    expect(end.score).toBe(0);
  });

  it('a jumped obstacle scores a pass', () => {
    const s: HopState = { ...newHop(1, null), schedule: [rock(0)], resolved: [false] };
    let cur = s;
    const seen: string[] = [];
    for (let i = 0; i < 200; i++) {
      const d = obstacleX(cur.schedule[0]!, cur.t) - (R.petX + R.petW / 2);
      cur = stepHop(cur, 20, cur.y === 0 && d <= 10 && d > 0);
      seen.push(...cur.events.map((e) => e.type));
    }
    expect(seen).toContain('pass');
    expect(seen).not.toContain('bump');
    expect(cur.score).toBe(1);
    expect(cur.hearts).toBe(R.hearts);
  });

  it('give-up ends early with gaveUp', () => {
    const early = play(newHop(3, 10_000), 20, bot);
    expect(early.t).toBe(10_000);
    expect(early.done).toBe(true);
    expect(early.gaveUp).toBe(true);
    expect(newHop(3, 99_999).endAt).toBe(DURATION);
    const full = play(newHop(3, null), 16, bot);
    expect(full.gaveUp).toBe(false);
    expect(full.t).toBeGreaterThanOrEqual(DURATION);
  });

  it('is frame-rate independent for scripted presses (10 ms vs 20 ms)', () => {
    // Presses at absolute times, so the script does not depend on frame timing.
    const pressAt = (s: HopState): boolean => s.t % 900 === 0;
    for (const seed of SEEDS) {
      const a = play(newHop(seed, null), 10, pressAt);
      const b = play(newHop(seed, null), 20, pressAt);
      expect(Math.abs(a.score - b.score), `seed ${seed}: ${a.score} vs ${b.score}`).toBeLessThanOrEqual(1);
      expect(Math.abs(a.hearts - b.hearts), `seed ${seed}`).toBeLessThanOrEqual(1);
    }
  });

  it('a 10 s frame advances at most 100 ms', () => {
    const s = newHop(1, null);
    expect(stepHop(s, 10_000, false).t - s.t).toBe(100);
  });

  it('a done game does not change', () => {
    const end = play(newHop(5, null), 20, bot);
    const again = stepHop(end, 100, true);
    expect(again).toEqual({ ...end, events: [] });
  });

  it('the hit box is 12 of every 16 drawn px: 12 for a baby, 18 for adult art', () => {
    expect(newHop(1, null).petW).toBe(R.petW);
    expect(newHop(1, null, 24).petW).toBe(18);
    // An adult's wider body meets the same rock sooner.
    const firstBump = (s: HopState): number => {
      let cur: HopState = { ...s, schedule: [rock(0)], resolved: [false] };
      while (cur.t < 3000) {
        cur = stepHop(cur, 20, false);
        if (cur.events.some((e) => e.type === 'bump')) return cur.t;
      }
      return -1;
    };
    const baby = firstBump(newHop(1, null));
    const adult = firstBump(newHop(1, null, 24));
    expect(adult).toBeGreaterThan(0);
    expect(baby - adult).toBeGreaterThanOrEqual((3 / 60) * 1000 - 20);
  });
});
