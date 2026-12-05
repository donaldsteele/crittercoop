export type GoalEvent =
  | 'game' | 'game-medal' | 'feed' | 'pat' | 'ball' | 'trip' | 'choice' | 'gather' | 'cook' | 'treat' | 'spar' | 'spar-win' | 'tuck';
export type GoalGroup = 'play' | 'care' | 'trip' | 'kitchen' | 'spar';
export interface GoalDef { id: number; key: string; group: GoalGroup; event: GoalEvent; need: number; text: string }

/** Daily goals: each day a coop gets three, from three different groups. Append-only: ids and keys are never changed or reused. */
export const GOALS: readonly GoalDef[] = [
  { id: 1, key: 'play-2', group: 'play', event: 'game', need: 2, text: 'Play 2 games' },
  { id: 2, key: 'medal-run', group: 'play', event: 'game-medal', need: 1, text: 'Get a medal score in a game' },
  { id: 3, key: 'feed-3', group: 'care', event: 'feed', need: 3, text: 'Feed your pets 3 times' },
  { id: 4, key: 'pat-2', group: 'care', event: 'pat', need: 2, text: 'Pat a pet 2 times' },
  { id: 5, key: 'ball-2', group: 'care', event: 'ball', need: 2, text: 'Play ball 2 times' },
  { id: 6, key: 'trip', group: 'trip', event: 'trip', need: 1, text: 'Send a pet exploring' },
  { id: 7, key: 'help', group: 'trip', event: 'choice', need: 1, text: 'Help a pet on a trip' },
  { id: 8, key: 'gather-2', group: 'kitchen', event: 'gather', need: 2, text: 'Gather in the Kitchen 2 times' },
  { id: 9, key: 'cook', group: 'kitchen', event: 'cook', need: 1, text: 'Cook a dish' },
  { id: 10, key: 'treat', group: 'kitchen', event: 'treat', need: 1, text: 'Give a pet a treat' },
  { id: 11, key: 'spar', group: 'spar', event: 'spar', need: 1, text: 'Finish a spar' },
  { id: 12, key: 'spar-win', group: 'spar', event: 'spar-win', need: 1, text: 'Win a spar' },
  { id: 13, key: 'tuck', group: 'care', event: 'tuck', need: 1, text: 'Tuck in a sleeping pet' },
];

export const getGoal = (id: number): GoalDef | undefined => GOALS.find((g) => g.id === id);
