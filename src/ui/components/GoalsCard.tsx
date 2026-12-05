import { goalBonus, goalReward, goalsToday } from '../../core/goals';
import type { CoopState } from '../../core/types';
import { FOODS, getDish, getGoal } from '../../data';
import { GOALS_BONUS, GOALS_HEADING, GOAL_DONE, goalBonusDoneText, goalProgressText, goalRewardText } from '../goalText';

/** Today's three goals with progress, and what each paid once done. */
export function GoalsCard({ c, now }: { c: CoopState; now: number }) {
  const goals = goalsToday(c, now);
  const allDone = goals.items.length === 3 && goals.items.every((i) => i.done);
  const dish = allDone ? (getDish(goalBonus(c.coopId, goals.day).dishId)?.name ?? 'a treat') : '';
  return (
    <section class="panel notch goals-card stack" aria-labelledby="goals-heading">
      <h3 id="goals-heading">{GOALS_HEADING}</h3>
      <ul class="goal-list">
        {goals.items.map((item) => {
          const def = getGoal(item.id);
          if (!def) return null;
          const reward = goalReward(c.coopId, goals.day, item.id);
          const food = FOODS.find((f) => f.id === reward.foodId)?.name ?? 'a snack';
          return (
            <li key={item.id} class={item.done ? 'goal done' : 'goal'}>
              <span>{def.text}</span>
              <span class="goal-state">
                {item.done ? `${GOAL_DONE} ${goalRewardText(food, reward.count)}` : goalProgressText(item.n, def.need)}
              </span>
            </li>
          );
        })}
      </ul>
      <p class="hint">{allDone ? goalBonusDoneText(dish) : GOALS_BONUS}</p>
    </section>
  );
}
