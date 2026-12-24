import { CLASSIC_DISHES, CLASSIC_FOODS, GOALS, getGoal } from '../data';
import type { GoalDef, GoalEvent, GoalGroup } from '../data';
import { dayIndex } from './day';
import { hash32, hexToBytes } from './hash';
import { createRng } from './rng';
import type { CoopState } from './types';

type Goals = NonNullable<CoopState['goals']>;

const GROUPS: readonly GoalGroup[] = ['play', 'care', 'trip', 'kitchen', 'spar'];
const SPECIAL_FOODS = CLASSIC_FOODS;

/** Three goal ids from three different groups, the same for a coop and a day. */
export function rollGoals(coopId: string, day: number): number[] {
  const rng = createRng(hash32('goals', hexToBytes(coopId), day));
  const groups = [...GROUPS];
  const ids: number[] = [];
  for (let i = 0; i < 3; i++) {
    const group = groups.splice(rng.int(groups.length), 1)[0]!;
    ids.push(rng.pick(GOALS.filter((g) => g.group === group)).id);
  }
  return ids;
}

/**
 * Today's goals: the stored ones when they are today's, or re-dated when the clock moved backwards (like training, so a
 * wrong clock never wipes progress); otherwise a fresh roll. Pure: nothing is written until `noteGoal` moves an item.
 */
export function goalsToday(coop: CoopState, now: number): Goals {
  const today = dayIndex(now);
  const stored = coop.goals;
  if (stored && stored.day === today) return stored;
  if (stored && today < stored.day) return { ...stored, day: today };
  return { day: today, items: rollGoals(coop.coopId, today).map((id) => ({ id, n: 0 })) };
}

/** The special food a finished goal pays: 2 of one non-basic food. */
export function goalReward(coopId: string, day: number, goalId: number): { foodId: number; count: 2 } {
  const rng = createRng(hash32('goal-reward', hexToBytes(coopId), day, goalId));
  return { foodId: rng.pick(SPECIAL_FOODS).id, count: 2 };
}

/** The cooked treat paid when all three goals of a day are done. */
export function goalBonus(coopId: string, day: number): { dishId: number } {
  return { dishId: createRng(hash32('goal-bonus', hexToBytes(coopId), day)).pick(CLASSIC_DISHES).id };
}

/**
 * Count real events toward today's goals. A goal reaching its need is done and pays at once; the third one done adds
 * the bonus dish. Returns `coop` itself when no item moved, so a coop with nothing stored stays without goals.
 */
export function noteGoal(coop: CoopState, events: readonly GoalEvent[], now: number): CoopState {
  const goals = goalsToday(coop, now);
  let moved = false;
  let inventory = coop.inventory;
  const items = goals.items.map((item) => {
    const def = getGoal(item.id);
    if (!def || item.done) return item;
    const hits = events.filter((e) => e === def.event).length;
    if (hits === 0) return item;
    moved = true;
    const n = item.n + hits;
    if (n < def.need) return { ...item, n };
    const reward = goalReward(coop.coopId, goals.day, item.id);
    inventory = { ...inventory, [reward.foodId]: (inventory[reward.foodId] ?? 0) + reward.count };
    return { id: item.id, n, done: true as const };
  });
  if (!moved) return coop;
  let treats = coop.treats;
  // Something moved, so a goal was not done before: all done now means this is the third.
  if (items.every((i) => i.done)) {
    const { dishId } = goalBonus(coop.coopId, goals.day);
    treats = { ...treats, [dishId]: (treats?.[dishId] ?? 0) + 1 };
  }
  return { ...coop, goals: { day: goals.day, items }, inventory, ...(treats ? { treats } : {}) };
}

/** Goals done in `after` and not in `before` (same day), with what they paid, for the toast. */
export function goalsDoneSince(
  before: CoopState, after: CoopState,
): { goal: GoalDef; reward: { foodId: number; count: number }; bonusDishId?: number }[] {
  const now = after.goals;
  if (!now) return [];
  // A clock moved back leaves before.day ahead of after.day; its items are still the baseline.
  const was = before.goals && before.goals.day >= now.day ? before.goals.items : [];
  const out: { goal: GoalDef; reward: { foodId: number; count: number }; bonusDishId?: number }[] = [];
  for (const item of now.items) {
    const goal = getGoal(item.id);
    if (!goal || !item.done || was.some((w) => w.id === item.id && w.done)) continue;
    out.push({ goal, reward: goalReward(after.coopId, now.day, item.id) });
  }
  const bonus = now.items.length === 3 && now.items.every((i) => i.done) && !(was.length === 3 && was.every((i) => i.done)) ? goalBonus(after.coopId, now.day) : undefined;
  if (bonus && out.length > 0) out[out.length - 1] = { ...out[out.length - 1]!, bonusDishId: bonus.dishId };
  return out;
}
