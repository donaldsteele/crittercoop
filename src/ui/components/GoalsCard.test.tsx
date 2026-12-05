import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { goalBonus, goalReward } from '../../core/goals';
import { newCoop } from '../../core/coop';
import { testEnv } from '../../core/env';
import { dayIndex } from '../../core/day';
import { DISHES, FOODS } from '../../data';
import { GoalsCard } from './GoalsCard';

afterEach(cleanup);

const NOW = Date.UTC(2026, 2, 14);
const day = dayIndex(NOW);
const made = newCoop('Moon barn', testEnv(NOW, 3));
if (!made.ok) throw new Error('no coop');
const base = made.coop;
const withItems = (items: { id: number; n: number; done?: true }[]) => ({ ...base, goals: { day, items } });

describe('GoalsCard', () => {
  it('shows the heading, each goal with progress, and the bonus line', () => {
    render(<GoalsCard c={withItems([{ id: 1, n: 1 }, { id: 3, n: 0 }, { id: 6, n: 0 }])} now={NOW} />);
    expect(screen.getByRole('heading', { name: "Today's goals" })).toBeTruthy();
    expect(screen.getByText('Play 2 games')).toBeTruthy();
    expect(screen.getByText('1/2')).toBeTruthy();
    expect(screen.getByText('Feed your pets 3 times')).toBeTruthy();
    expect(screen.getByText('0/3')).toBeTruthy();
    expect(screen.getByText('All 3: a treat')).toBeTruthy();
  });

  it('shows Done and the reward for a finished goal', () => {
    const c = withItems([{ id: 1, n: 2, done: true }, { id: 3, n: 0 }, { id: 6, n: 0 }]);
    const food = FOODS.find((f) => f.id === goalReward(c.coopId, day, 1).foodId)!.name;
    render(<GoalsCard c={c} now={NOW} />);
    expect(screen.getByText(`Done +2 ${food}`)).toBeTruthy();
    expect(screen.queryByText('2/2')).toBeNull();
  });

  it('names the bonus dish once all three are done', () => {
    const c = withItems([{ id: 1, n: 2, done: true }, { id: 3, n: 3, done: true }, { id: 6, n: 1, done: true }]);
    const dish = DISHES.find((d) => d.id === goalBonus(c.coopId, day).dishId)!.name;
    render(<GoalsCard c={c} now={NOW} />);
    expect(screen.getByText(`All 3 done: +1 ${dish}`)).toBeTruthy();
    expect(screen.queryByText('All 3: a treat')).toBeNull();
  });

  it('skips a goal with an unknown id', () => {
    render(<GoalsCard c={withItems([{ id: 1, n: 0 }, { id: 999, n: 0 }, { id: 6, n: 0 }])} now={NOW} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
