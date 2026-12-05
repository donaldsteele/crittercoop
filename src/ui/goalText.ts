export const GOALS_HEADING = "Today's goals";
export const GOALS_BONUS = 'All 3: a treat';
export const goalBonusDoneText = (dish: string): string => `All 3 done: +1 ${dish}`;
export const GOAL_DONE = 'Done';

export const goalProgressText = (n: number, need: number): string => `${Math.min(n, need)}/${need}`;
export const goalRewardText = (foodName: string, count: number): string => `+${count} ${foodName}`;

export function goalToastText(goalText: string, rewardFood: string, count: number, bonusDish?: string): string {
  const base = `Goal done: ${goalText}. ${goalRewardText(rewardFood, count)}`;
  return bonusDish ? `${base}. All 3 done: +1 ${bonusDish}.` : base;
}
