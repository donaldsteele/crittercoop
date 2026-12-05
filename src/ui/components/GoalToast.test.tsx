import { act, cleanup, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { dayIndex } from '../../core/day';
import { testEnv } from '../../core/env';
import { goalBonus, goalReward } from '../../core/goals';
import { DISHES, FOODS } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { boot, createCoop, goalToast, resetState, runOp } from '../state';
import { GoalToast } from './GoalToast';

const T0 = Date.UTC(2026, 2, 14);

beforeEach(async () => {
  resetState();
  resetSaveStore();
  await clear(saveStore());
});
afterEach(() => {
  cleanup();
  resetState();
  vi.useRealTimers();
});

describe('GoalToast', () => {
  it('appears after an op finishes a goal, as a status', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    render(<GoalToast />);
    const day = dayIndex(T0);
    await act(async () => {
      await runOp((c) => ({
        ok: true,
        coop: { ...c, goals: { day, items: [{ id: 1, n: 2, done: true }, { id: 3, n: 0 }, { id: 6, n: 0 }] } },
      }));
    });
    const c = (await import('../state')).coop.value!;
    const food = FOODS.find((f) => f.id === goalReward(c.coopId, day, 1).foodId)!.name;
    expect(screen.getByRole('status').textContent).toBe(`Goal done: Play 2 games. +2 ${food}`);
    expect(document.querySelector('p.goal')!.getAttribute('role')).toBeNull();
  });

  it('adds the bonus when the third goal finishes', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    render(<GoalToast />);
    const day = dayIndex(T0);
    const done = [{ id: 1, n: 2, done: true as const }, { id: 3, n: 3, done: true as const }];
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, goals: { day, items: [...done, { id: 6, n: 0 }] } } }));
    });
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: { ...c, goals: { day, items: [...done, { id: 6, n: 1, done: true }] } } }));
    });
    const c = (await import('../state')).coop.value!;
    const dish = DISHES.find((d) => d.id === goalBonus(c.coopId, day).dishId)!.name;
    expect(screen.getByRole('status').textContent).toContain(`. All 3 done: +1 ${dish}.`);
    expect(goalToast.value?.text).toContain('Send a pet exploring');
  });

  it('shows nothing when no goal finished', async () => {
    await boot(testEnv(T0, 3));
    await createCoop('Moon barn');
    render(<GoalToast />);
    await act(async () => {
      await runOp((c) => ({ ok: true, coop: c }));
    });
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
