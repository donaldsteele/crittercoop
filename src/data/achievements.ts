import type { GoalEvent } from './goals';

export type AchievementGroup = 'play' | 'care' | 'trip' | 'kitchen' | 'spar' | 'friends';
/** A number the core measures from the save (core/achievements.ts); `tally.<event>` is the lifetime count of a goal event. */
export type AchievementMetric =
  | 'medals' | 'golds' | 'kitchenGolds' | 'bondBest' | 'adults' | 'trinkets' | 'teamTrips' | 'sparWins' | 'leagueTier'
  | 'champions' | 'trophies' | 'rivals' | 'giftsMade' | 'species' | 'secrets' | 'festivals' | 'seasonFoods' | 'seasonTrinkets' | 'decorPlaced' | `tally.${GoalEvent}`;
export interface AchievementDef { id: number; key: string; group: AchievementGroup; title: string; how: string; metric: AchievementMetric; need: number; hat?: number;
  /** a DECOR id this title pays (v0.18.0) */
  decor?: number }

/**
 * Lifetime titles (v0.15.0): earned once `metric` reaches `need`, kept for good, and some pay out a hat (data/hats.ts) or, from v0.18.0, a decoration (data/decor.ts).
 * Append-only: ids, keys, groups, titles, how-to lines, metrics, needs, hats and decor are never changed or reused.
 */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 1, key: 'first-medal', group: 'play', title: 'Medal Winner', how: 'Win a medal in any game', metric: 'medals', need: 1 },
  { id: 2, key: 'game-fan', group: 'play', title: 'Game Fan', how: 'Play 25 games', metric: 'tally.game', need: 25 },
  { id: 3, key: 'gold-star', group: 'play', title: 'Gold Star', how: 'Win 5 gold medals in games', metric: 'golds', need: 5, hat: 12 },
  { id: 4, key: 'gentle-paws', group: 'care', title: 'Gentle Paws', how: 'Pat your pets 50 times', metric: 'tally.pat', need: 50, hat: 9 },
  { id: 5, key: 'sandman', group: 'care', title: 'Sandman', how: 'Tuck in a sleeping pet 10 times', metric: 'tally.tuck', need: 10, hat: 5 },
  { id: 6, key: 'best-friend', group: 'care', title: 'Best Friend', how: 'Become Best Friends with a pet', metric: 'bondBest', need: 1, hat: 10 },
  { id: 7, key: 'proud-keeper', group: 'care', title: 'Proud Keeper', how: 'Raise 3 pets to adults', metric: 'adults', need: 3 },
  { id: 8, key: 'explorer', group: 'trip', title: 'Explorer', how: 'Send pets exploring 10 times', metric: 'tally.trip', need: 10, hat: 8 },
  { id: 9, key: 'trusty-guide', group: 'trip', title: 'Trusty Guide', how: 'Help your pets 25 times on trips', metric: 'tally.choice', need: 25 },
  { id: 10, key: 'collector', group: 'trip', title: 'Collector', how: 'Find 6 different trinkets', metric: 'trinkets', need: 6 },
  { id: 11, key: 'team-player', group: 'trip', title: 'Team Player', how: "Go on a team trip with a friend's pet", metric: 'teamTrips', need: 1 },
  { id: 12, key: 'head-chef', group: 'kitchen', title: 'Head Chef', how: 'Cook 10 dishes', metric: 'tally.cook', need: 10, hat: 7 },
  { id: 13, key: 'treat-fairy', group: 'kitchen', title: 'Treat Fairy', how: 'Give your pets 15 treats', metric: 'tally.treat', need: 15 },
  { id: 14, key: 'kitchen-star', group: 'kitchen', title: 'Kitchen Star', how: 'Win a gold medal in a Kitchen game', metric: 'kitchenGolds', need: 1 },
  { id: 15, key: 'scrapper', group: 'spar', title: 'Scrapper', how: 'Win 10 spars', metric: 'sparWins', need: 10 },
  { id: 16, key: 'climber', group: 'spar', title: 'Climber', how: 'Reach the Acorn tier of the Spar League', metric: 'leagueTier', need: 4 },
  { id: 17, key: 'league-champion', group: 'spar', title: 'League Champion', how: 'Become a Spar League champion', metric: 'champions', need: 1, hat: 6 },
  { id: 18, key: 'game-night-hero', group: 'spar', title: 'Game Night Hero', how: 'Win a Game night', metric: 'trophies', need: 1 },
  { id: 19, key: 'social-butterfly', group: 'friends', title: 'Social Butterfly', how: "Spar 5 different friends' pets", metric: 'rivals', need: 5, hat: 11 },
  { id: 20, key: 'generous-heart', group: 'friends', title: 'Generous Heart', how: 'Send 3 gifts', metric: 'giftsMade', need: 3 },
  { id: 21, key: 'naturalist', group: 'friends', title: 'Naturalist', how: 'Meet 12 different species', metric: 'species', need: 12, hat: 4 },
  { id: 22, key: 'matchmaker', group: 'friends', title: 'Matchmaker', how: 'Find 3 secret hybrids', metric: 'secrets', need: 3 },
  { id: 23, key: 'festival-fan', group: 'play', title: 'Festival Fan', how: 'Finish 4 festivals', metric: 'festivals', need: 4 },
  { id: 24, key: 'four-seasons', group: 'kitchen', title: 'Four Seasons', how: 'Have all four seasonal foods at once', metric: 'seasonFoods', need: 4, hat: 21 },
  { id: 25, key: 'orchard-keeper', group: 'trip', title: 'Orchard Keeper', how: 'Find all four Old Orchard trinkets', metric: 'seasonTrinkets', need: 4, hat: 22 },
  { id: 26, key: 'picnic-chef', group: 'kitchen', title: 'Picnic Chef', how: 'Cook 25 dishes', metric: 'tally.cook', need: 25, decor: 13 },
  { id: 27, key: 'trophy-keeper', group: 'spar', title: 'Trophy Keeper', how: 'Win 2 Game nights', metric: 'trophies', need: 2, decor: 14 },
  { id: 28, key: 'party-planner', group: 'play', title: 'Party Planner', how: 'Finish 5 festivals', metric: 'festivals', need: 5, decor: 15 },
  { id: 29, key: 'home-sweet-coop', group: 'care', title: 'Home Sweet Coop', how: 'Decorate 6 spots in the yard', metric: 'decorPlaced', need: 6, decor: 16 },
  { id: 30, key: 'snuggle-expert', group: 'care', title: 'Snuggle Expert', how: 'Tuck in a sleeping pet 30 times', metric: 'tally.tuck', need: 30, decor: 17 },
  { id: 31, key: 'ball-champ', group: 'care', title: 'Ball Champ', how: 'Play ball 40 times', metric: 'tally.ball', need: 40, decor: 18 },
  { id: 32, key: 'best-buddies', group: 'care', title: 'Best Buddies', how: 'Become Best Friends with 2 pets', metric: 'bondBest', need: 2, decor: 19 },
  { id: 33, key: 'spar-star', group: 'spar', title: 'Spar Star', how: 'Win 25 spars', metric: 'sparWins', need: 25, decor: 20 },
];

export const getAchievement = (id: number): AchievementDef | undefined => ACHIEVEMENTS.find((a) => a.id === id);
