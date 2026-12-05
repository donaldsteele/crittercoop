import { describe, expect, it } from 'vitest';
import { DISHES, FOODS, GOALS, getGoal } from '../data';
import { testEnv } from './env';
import { newCoop } from './coop';
import { goalBonus, goalReward, goalsDoneSince, goalsToday, noteGoal, rollGoals } from './goals';
import type { CoopState } from './types';

const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
const DAY = 86_400_000;
const today = Math.floor(T0 / DAY);
const IDS = ['c0ffee00', '00000000', 'deadbeef', '12345678', 'ffffffff'];

function coop(): CoopState {
  const r = newCoop('K', testEnv(T0, 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
}
const withGoals = (c: CoopState, ids: number[], day = today): CoopState => ({ ...c, goals: { day, items: ids.map((id) => ({ id, n: 0 })) } });
const total = (inv: Record<number, number>): number => Object.values(inv).reduce((a, b) => a + b, 0);

describe('rollGoals', () => {
  it('is stable and gives three goals from three different groups', () => {
    for (const id of IDS) {
      for (let d = 0; d < 200; d++) {
        const a = rollGoals(id, d);
        expect(rollGoals(id, d)).toEqual(a);
        expect(a).toHaveLength(3);
        expect(new Set(a.map((g) => getGoal(g)!.group)).size).toBe(3);
      }
    }
  });
  it('varies over days', () => {
    const seen = new Set(Array.from({ length: 50 }, (_, d) => rollGoals(IDS[0]!, d).join()));
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe('goalsToday', () => {
  it('rolls fresh with n 0 when nothing is stored or the day is new', () => {
    const g = goalsToday(coop(), T0);
    expect(g).toEqual({ day: today, items: rollGoals(coop().coopId, today).map((id) => ({ id, n: 0 })) });
    const old = withGoals(coop(), [1, 3, 6], today - 1);
    expect(goalsToday(old, T0).items.map((i) => i.id)).toEqual(rollGoals(coop().coopId, today));
  });
  it('keeps stored goals of today as they are', () => {
    const c = withGoals(coop(), [1, 3, 6]);
    expect(goalsToday(c, T0)).toBe(c.goals);
  });
  it('keeps and re-dates stored goals when the clock moved backwards', () => {
    const c: CoopState = { ...coop(), goals: { day: today + 5, items: [{ id: 1, n: 1 }, { id: 3, n: 2, done: true }] } };
    expect(goalsToday(c, T0)).toEqual({ day: today, items: [{ id: 1, n: 1 }, { id: 3, n: 2, done: true }] });
  });
});

describe('goalReward and goalBonus', () => {
  it('give a stable non-basic food, 2 of it, and a known dish', () => {
    for (const id of IDS) {
      for (let g = 1; g <= 13; g++) {
        const r = goalReward(id, 7, g);
        expect(goalReward(id, 7, g)).toEqual(r);
        expect(r.count).toBe(2);
        expect(FOODS.find((f) => f.id === r.foodId)?.basic).toBe(false);
      }
      expect(DISHES.some((d) => d.id === goalBonus(id, 7).dishId)).toBe(true);
    }
  });
});

describe('noteGoal', () => {
  it('advances matching items and stores the rolled goals', () => {
    const c = withGoals(coop(), [1, 3, 6]);
    const n = noteGoal(c, ['game'], T0);
    expect(n.goals!.items).toEqual([{ id: 1, n: 1 }, { id: 3, n: 0 }, { id: 6, n: 0 }]);
  });
  it('rolls and stores goals on a coop with none, when an item moves', () => {
    const c = coop();
    const [a] = rollGoals(c.coopId, today);
    const ev = getGoal(a!)!.event;
    const n = noteGoal(c, [ev], T0);
    expect(n.goals!.day).toBe(today);
    expect(n.goals!.items.find((i) => i.id === a)!.n).toBe(1);
  });
  it('returns the same reference and stores nothing when nothing matches', () => {
    const c = withGoals(coop(), [1, 3, 6]);
    expect(noteGoal(c, ['spar'], T0)).toBe(c);
    expect(noteGoal(c, [], T0)).toBe(c);
    const bare = coop();
    expect(noteGoal(bare, [], T0)).toBe(bare);
    const ev = GOALS.map((g) => g.event).find((e) => !rollGoals(bare.coopId, today).some((id) => getGoal(id)!.event === e))!;
    const r = noteGoal(bare, [ev], T0);
    expect(r).toBe(bare);
    expect(r.goals).toBeUndefined();
  });
  it('completes at need and pays 2 of the goal food once', () => {
    const c = withGoals(coop(), [1, 3, 6]);
    const once = noteGoal(c, ['game'], T0);
    expect(once.inventory).toEqual(c.inventory);
    const done = noteGoal(once, ['game'], T0);
    expect(done.goals!.items[0]).toEqual({ id: 1, n: 2, done: true });
    const r = goalReward(c.coopId, today, 1);
    expect(done.inventory[r.foodId]).toBe((c.inventory[r.foodId] ?? 0) + 2);
    expect(total(done.inventory) - total(c.inventory)).toBe(2);
    expect(noteGoal(done, ['game'], T0)).toBe(done);
  });
  it('pays the bonus dish once when the third goal is done', () => {
    let c = withGoals(coop(), [2, 6, 9]);
    c = noteGoal(c, ['game-medal'], T0);
    c = noteGoal(c, ['trip'], T0);
    expect(c.treats ?? {}).toEqual({});
    c = noteGoal(c, ['cook'], T0);
    const { dishId } = goalBonus(c.coopId, today);
    expect(c.treats![dishId]).toBe(1);
    expect(noteGoal(c, ['cook', 'trip', 'game-medal'], T0)).toBe(c);
  });
  it('one action can advance several goals', () => {
    const c = noteGoal(withGoals(coop(), [1, 2, 6]), ['game', 'game-medal'], T0);
    expect(c.goals!.items.map((i) => i.n)).toEqual([1, 1, 0]);
    expect(c.goals!.items[1]!.done).toBe(true);
  });
  it('keeps an unknown goal id and never advances it', () => {
    const c: CoopState = { ...coop(), goals: { day: today, items: [{ id: 99, n: 0 }, { id: 1, n: 0 }, { id: 6, n: 0 }] } };
    const n = noteGoal(c, ['game', 'trip'], T0);
    expect(n.goals!.items).toEqual([{ id: 99, n: 0 }, { id: 1, n: 1 }, { id: 6, n: 1, done: true }]);
    expect(n.treats ?? {}).toEqual({});
  });
  it('re-dates stored goals when the clock moved backwards', () => {
    const c = withGoals(coop(), [1, 3, 6], today + 3);
    expect(noteGoal(c, ['game'], T0).goals).toEqual({ day: today, items: [{ id: 1, n: 1 }, { id: 3, n: 0 }, { id: 6, n: 0 }] });
  });
});

describe('goalsDoneSince', () => {
  it('lists exactly the newly done goals with rewards, and the bonus on the third', () => {
    const c = withGoals(coop(), [2, 6, 9]);
    const a = noteGoal(c, ['game-medal', 'trip'], T0);
    const first = goalsDoneSince(c, a);
    expect(first.map((d) => d.goal.id)).toEqual([2, 6]);
    expect(first[0]!.reward).toEqual(goalReward(c.coopId, today, 2));
    expect(first.every((d) => d.bonusDishId === undefined)).toBe(true);
    const b = noteGoal(a, ['cook'], T0);
    const last = goalsDoneSince(a, b);
    expect(last.map((d) => d.goal.id)).toEqual([9]);
    expect(last[0]!.bonusDishId).toBe(goalBonus(c.coopId, today).dishId);
    expect(goalsDoneSince(b, b)).toEqual([]);
  });
  it('does not announce done goals again after the clock moves back a day', () => {
    const doneBefore = noteGoal(withGoals(coop(), [1, 3, 6], today + 1), ['game', 'game'], T0 + DAY);
    const after = { ...doneBefore, goals: { day: today, items: doneBefore.goals!.items } };
    expect(goalsDoneSince(doneBefore, after)).toEqual([]);
  });
  it('treats a before without goals as nothing done', () => {
    const c = coop();
    const withOne = withGoals(c, [1, 3, 6]);
    expect(goalsDoneSince(c, noteGoal(withOne, ['game', 'game'], T0)).map((d) => d.goal.id)).toEqual([1]);
    const all = noteGoal(noteGoal(noteGoal(withOne, ['game', 'game'], T0), ['feed', 'feed', 'feed'], T0), ['trip'], T0);
    expect(goalsDoneSince(c, all).map((d) => d.bonusDishId !== undefined)).toEqual([false, false, true]);
  });
});
