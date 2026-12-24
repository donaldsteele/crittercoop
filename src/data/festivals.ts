import type { GoalEvent } from './goals';

export interface FestivalStep { event: GoalEvent; need: number; text: string }
export interface FestivalDef {
  id: number; key: string; name: string; blurb: string;
  steps: readonly [FestivalStep, FestivalStep, FestivalStep];
  /** The hat (data/hats.ts) finishing it pays, once ever; after that it pays a cooked treat. */
  hat: number;
}

/**
 * Weekly festivals (v0.16.0): each local week (Monday to Sunday) has one, picked from the week number alone, with a
 * three-step task counted from goal events. Names read after "the". Append-only: ids, keys, names, blurbs, steps
 * (event, need and text, in order) and hats are never changed or reused. FESTIVAL_CYCLE and FESTIVAL_EPOCH_WEEK are
 * frozen; a later list adds a new cycle from a stated future week.
 */
export const FESTIVALS: readonly FestivalDef[] = [
  {
    id: 1, key: 'kitchen-fair', name: 'Kitchen Fair', blurb: 'Aprons on! The coop is cooking up a storm this week.',
    steps: [
      { event: 'gather', need: 4, text: 'Gather in the Kitchen 4 times' },
      { event: 'cook', need: 2, text: 'Cook 2 dishes' },
      { event: 'treat', need: 3, text: 'Give your pets 3 treats' },
    ],
    hat: 13,
  },
  {
    id: 2, key: 'trail-parade', name: 'Trail Parade', blurb: "Maps out and boots on: it's a week for exploring.",
    steps: [
      { event: 'trip', need: 3, text: 'Send pets exploring 3 times' },
      { event: 'choice', need: 3, text: 'Help your pets 3 times on trips' },
      { event: 'feed', need: 5, text: 'Feed your pets 5 times' },
    ],
    hat: 14,
  },
  {
    id: 3, key: 'spar-cup', name: 'Spar Cup', blurb: 'Friendly spars all week, with a rosette for the keenest.',
    steps: [
      { event: 'spar', need: 4, text: 'Finish 4 spars' },
      { event: 'spar-win', need: 2, text: 'Win 2 spars' },
      { event: 'pat', need: 5, text: 'Pat your pets 5 times' },
    ],
    hat: 15,
  },
  {
    id: 4, key: 'games-gala', name: 'Games Gala', blurb: 'Games on every table. Who will take home a medal?',
    steps: [
      { event: 'game', need: 6, text: 'Play 6 games' },
      { event: 'game-medal', need: 2, text: 'Get a medal score 2 times' },
      { event: 'ball', need: 3, text: 'Play ball 3 times' },
    ],
    hat: 16,
  },
  {
    id: 5, key: 'snuggle-festival', name: 'Snuggle Festival', blurb: 'A slow, cozy week of cuddles, snacks and early nights.',
    steps: [
      { event: 'feed', need: 8, text: 'Feed your pets 8 times' },
      { event: 'pat', need: 10, text: 'Pat your pets 10 times' },
      { event: 'tuck', need: 2, text: 'Tuck in a sleeping pet 2 times' },
    ],
    hat: 17,
  },
  {
    id: 6, key: 'friendship-feast', name: 'Friendship Feast', blurb: 'Share a treat, spar a friend and give out pats.',
    steps: [
      { event: 'treat', need: 2, text: 'Give your pets 2 treats' },
      { event: 'spar', need: 3, text: 'Finish 3 spars' },
      { event: 'pat', need: 6, text: 'Pat your pets 6 times' },
    ],
    hat: 18,
  },
  {
    id: 7, key: 'meadow-picnic', name: 'Meadow Picnic', blurb: 'Blankets on the grass, snacks in the basket and a ball to chase.',
    steps: [
      { event: 'feed', need: 5, text: 'Feed your pets 5 times' },
      { event: 'gather', need: 3, text: 'Gather in the Kitchen 3 times' },
      { event: 'ball', need: 4, text: 'Play ball 4 times' },
    ],
    hat: 19,
  },
  {
    id: 8, key: 'starry-night', name: 'Starry Night', blurb: 'Lanterns up! Late games under the stars, then off to bed.',
    steps: [
      { event: 'game', need: 4, text: 'Play 4 games' },
      { event: 'choice', need: 2, text: 'Help your pets 2 times on trips' },
      { event: 'tuck', need: 3, text: 'Tuck in a sleeping pet 3 times' },
    ],
    hat: 20,
  },
];

/** Festival ids in week order from FESTIVAL_EPOCH_WEEK (a fixed shuffle); weeks before the epoch cycle the same way. Frozen. */
export const FESTIVAL_CYCLE: readonly number[] = [5, 1, 4, 2, 7, 3, 6, 8];
/** The week (core/day.ts `festivalWeek`) that has FESTIVAL_CYCLE[0]: Mon 2026-12-21 to Sun 2026-12-27. Frozen. */
export const FESTIVAL_EPOCH_WEEK = 2973;

export const getFestival = (id: number): FestivalDef | undefined => FESTIVALS.find((f) => f.id === id);
