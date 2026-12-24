import type { GameKey } from './games';
import type { PlaceKey } from './places';
import type { StatKey } from './stories';

export const TUNING = {
  // Needs
  hungerPerHour: 6,
  funPerHour: 5,
  energyPerHour: 4,
  sleepEnergyPerHour: 20,
  sleepHungerFactor: 0.5,
  // Eggs and coop
  hatchMs: 600_000,
  coopSlots: 4,
  incubatorSlots: 2,
  rareChance: 1 / 64,
  // Combining (M5): two-parent eggs
  sameSpeciesRareMul: 2,
  blendFormInherit: 0.75,
  blendPatternInherit: 0.6,
  blendTraitInherit: 0.6,
  combineMinEnergy: 30,
  combineEnergy: 15,
  combineFun: 10,
  combineCooldownMs: 86_400_000,
  // Runaway
  runawayEnabled: true,
  runawayAfterMs: 259_200_000,
  awayNeedsFactor: 0.5,
  // Expeditions
  expMinEnergy: 30,
  expReturnFun: 20,
  expEggCap: 8,
  expFearReturnFrac: 0.5,
  expAsideChance: 0.3,
  expStatRoll: 50,
  searchMs: 3_600_000,
  searchReturnNeeds: 60,
  reportsMax: 20,
  // Care
  ballFun: 25,
  ballEnergy: 10,
  ballHunger: 5,
  ballMinEnergy: 15,
  patFun: 8,
  patCooldownMs: 600_000,
  favFoodFunBonus: 15,
  fullAt: 95,
  // Kitchen treats (M6): Energy fades with each treat a pet eats in a day, down to a floor
  treatEnergy: [40, 30, 20, 15],
  treatEnergyFloor: 10,
  treatHeartyBonus: 10,
  treatFun: 5,
  // Bond (v0.7.0): gains per action, a daily cap, and what a high Bond gives back
  bondPerDay: 10,
  bondChoice: 3,
  bondTreatChoice: 5,
  bondComfort: 3,
  bondTuck: 2,
  bondVisit: 2,
  bondCare: 1,
  bondRunawayGraceMaxMs: 172_800_000,
  bondExpBonusMax: 5,
  bondTrainBonus: 2,
  choiceMatchBonus: 10,
  choiceOtherBonus: 3,
  choiceTreatBonus: 15,
  comfortBase: 0.5,
  seasonTreatChance: 0.25,
  seasonFindChance: 0.1,
  /** Chance a settled trip also brings a decoration for the coop (v0.18.0); drawn from its own stream. */
  decorFindChance: 0.08,
  /** Chance the daily snack also brings the current season's decoration (v0.18.0). */
  seasonDecorChance: 0.1,
  wellRestedFun: 10,
  // Food supply and arrivals
  starterFoodEach: 2,
  adoptedNeeds: 80,
  backupNudgeMs: 1_209_600_000,
  // Play (M3)
  playMinEnergy: 15,
  gameFun: 20,
  gameTierFun: 5,
  gameEnergy: 12,
  gameHunger: 6,
  favGameFunBonus: 15,
  trainPointsPerDay: 6,
  charmPerDay: 2,
  statTrainCap: 50,
  giveUpFrom: 0.5,
  giveUpTo: 0.8,
  gameMaxDtMs: 100,
  gameSliceMs: 20,
  // Sparring
  sparMinEnergy: 20,
  sparFun: 15,
  sparEnergy: 10,
  sparRewardsPerDay: 3,
  rivalsMax: 12,
  sparSeenMax: 50,
  // Friends, further (v0.14.0)
  takenCodesMax: 200,
  giftsMadeMax: 10,
  // Growth (M4)
  babyToAdultMs: 259_200_000,
  growStatBonus: 2,
  // Trait drift (M4)
  driftWindowMs: 86_400_000,
  driftNeglectMs: 43_200_000,
  driftPamperAt: 80,
  driftPamperGapMs: 1_800_000,
  driftPampersPerDay: 8,
  driftStreakDays: 2,
  driftChance: 0.5,
  driftCooldownMs: 259_200_000,
  driftMaxWindows: 7,
} as const;

export type DriftKind = 'aloof' | 'clingy';

/** The trait each drift gives (a trait id) and the trait keys it replaces first, in order (M4). */
export const DRIFT_TRAITS: Record<DriftKind, { id: number; replaces: readonly string[] }> = {
  aloof: { id: 21, replaces: ['clingy', 'cuddly', 'cheerful', 'gentle', 'chatty', 'playful'] },
  clingy: { id: 22, replaces: ['aloof', 'shy', 'grumpy', 'proud', 'sneaky', 'brave'] },
};

export interface PlaceTuning {
  durationMs: number; encounters: number; difficulty: number; eggChance: number; trinketChance: number;
  /** [species id, weight] */
  eggs: readonly (readonly [number, number])[];
  /** [food id, weight] */
  foods: readonly (readonly [number, number])[];
  /**
   * Marks a seasonal place (v0.17.0): its food table adds the trip's season food at this weight, its trinket pool is
   * the season's trinket only, and its trips open with the season's line. Absent for every other place.
   */
  seasonWeight?: number;
}

export const PLACE_TUNING: Record<PlaceKey, PlaceTuning> = {
  'mossy-woods': { durationMs: 900_000, encounters: 2, difficulty: 35, eggChance: 0.12, trinketChance: 0.25, eggs: [[1, 1], [8, 1], [6, 1], [7, 1]], foods: [[1, 3], [9, 3], [5, 2], [4, 2], [3, 1]] },
  'crystal-caves': { durationMs: 5_400_000, encounters: 3, difficulty: 50, eggChance: 0.22, trinketChance: 0.35, eggs: [[4, 1], [5, 1], [3, 1], [10, 1]], foods: [[1, 2], [4, 2], [6, 3], [9, 2], [10, 1]] },
  'cloud-peaks': { durationMs: 10_800_000, encounters: 4, difficulty: 55, eggChance: 0.3, trinketChance: 0.4, eggs: [[2, 1], [12, 1], [11, 1]], foods: [[7, 3], [3, 2], [10, 2], [6, 1]] },
  'sunken-shore': { durationMs: 2_700_000, encounters: 3, difficulty: 45, eggChance: 0.18, trinketChance: 0.3, eggs: [[9, 1], [3, 1], [5, 1]], foods: [[2, 3], [8, 3], [7, 1], [10, 1]] },
  'old-orchard': { durationMs: 1_800_000, encounters: 2, difficulty: 40, eggChance: 0.15, trinketChance: 0.3, eggs: [[8, 1], [7, 1], [11, 1]], foods: [[1, 2], [3, 2], [9, 1], [5, 1]], seasonWeight: 4 },
};

export interface ExpTraitEffect {
  fearImmune?: true; extraEncounter?: true; fewerEncounters?: true; extraFood?: true;
  statBonus?: { stat: StatKey | 'all'; amount: number };
}

/** Expedition effects, keyed by trait key. */
export const EXP_TRAIT_EFFECTS: Record<string, ExpTraitEffect> = {
  brave: { fearImmune: true },
  curious: { extraEncounter: true },
  lazy: { fewerEncounters: true },
  greedy: { extraFood: true },
  clumsy: { statBonus: { stat: 'all', amount: -10 } },
  sneaky: { statBonus: { stat: 'wits', amount: 10 } },
  energetic: { statBonus: { stat: 'speed', amount: 10 } },
  proud: { statBonus: { stat: 'brawn', amount: 10 } },
  cheerful: { statBonus: { stat: 'charm', amount: 10 } },
  gentle: { statBonus: { stat: 'charm', amount: 10 } },
  aloof: { statBonus: { stat: 'charm', amount: -10 } },
  clingy: { fewerEncounters: true },
};

export interface GameTuning { durationMs: number; tiers: readonly [number, number] }

export const GAME_TUNING: Record<GameKey, GameTuning> = {
  'snack-catch': { durationMs: 30_000, tiers: [12, 22] },
  hop: { durationMs: 40_000, tiers: [10, 20] },
  match: { durationMs: 90_000, tiers: [60, 64] },
  dance: { durationMs: 30_000, tiers: [50, 95] },
  visitors: { durationMs: 40_000, tiers: [30, 54] },
  copy: { durationMs: 60_000, tiers: [30, 56] },
  bop: { durationMs: 30_000, tiers: [16, 27] },
  stack: { durationMs: 45_000, tiers: [10, 20] },
};

export const SNACK_RULES = {
  fieldW: 120, fieldH: 96, catchY: 80, petSpeed: 90, catchRadius: 7, minX: 8, maxX: 112,
  firstAt: 600, gapStart: 900, gapEnd: 450, fallStart: 40, fallEnd: 70, lastSpawnBeforeEnd: 1500,
  pebbleChance: 0.15, pebbleFromMs: 10_000, starChance: 0.05, starPoints: 3, pebblePenalty: 1,
} as const;

export const HOP_RULES = {
  fieldW: 120, groundY: 80, petX: 20, petW: 12, petH: 12, gravity: 450, jumpV: 160, jumpBufferMs: 120,
  speedStart: 60, speedEnd: 90, firstAt: 1500, gapStart: [1300, 2000], gapEnd: [800, 1300],
  log: { w: 10, h: 8 }, rock: { w: 8, h: 12 }, hearts: 3, invulnMs: 1000,
} as const;

export const MATCH_RULES = {
  pairs: 6, cols: 4, rows: 3, missShowMs: 800, pairPoints: 10, perfectBonus: 20, missCost: 2,
} as const;

/**
 * Dance Off: three equal lanes spanning the whole field (fieldW / 3 each, so each sits above its button), notes falling `fallMs` to the hit line. The chart's gap shrinks from gapStart to gapEnd
 * (ms), the first note lands at firstAt and the last lastBeforeEnd before the end. A press consumes the nearest
 * unjudged note in its lane from goodMs behind to reachMs ahead (the reach looks forward): within greatMs it scores
 * greatPoints, within goodMs goodPoints, otherwise that note is a miss. A note unjudged goodMs past its time is a miss
 * too. A late press (within reachMs after a note in its lane was missed) is ignored, with no lock, so one late press
 * costs only its own note. Any other press with no note in reach is a
 * stray: free, but it locks every lane for strayLockMs (presses while locked are ignored and don't extend it), so a
 * wrong lane loses the note in play. No mashing: a per-lane lock can't bite on a lane-cycling masher (each lane is only
 * pressed every 300-375 ms at 8-10 presses a second, and a 6/s masher out-scored tier 1 with any per-lane lock), so the
 * lock covers every lane. Cycling lanes at 3-15 presses a second then stays below tier 1 on 30 seeds. The chart has a fixed
 * number of notes (42: gaps don't depend on the seed), so the best score is 126; tiers are 50 (40%) and 95 (75%).
 * Every-other-note great and the rest good lands in tier 1, all great in tier 2 (see dance.test.ts).
 */
export const DANCE_RULES = {
  fieldW: 120, fieldH: 104, hitY: 78, fallMs: 1600, firstAt: 1200, lastBeforeEnd: 1500, gapStart: 900, gapEnd: 450,
  greatMs: 80, goodMs: 160, reachMs: 350, strayLockMs: 350, greatPoints: 3, goodPoints: 1,
} as const;

export interface PlayTraitEffect { giveUpChance?: number; funBonus?: number; energyMul?: number }

/** Play effects, keyed by trait key. */
export const PLAY_TRAIT_EFFECTS: Record<string, PlayTraitEffect> = {
  lazy: { giveUpChance: 0.5 },
  sleepy: { giveUpChance: 0.3 },
  playful: { funBonus: 10 },
  grumpy: { funBonus: -10 },
  energetic: { energyMul: 0.5 },
  aloof: { giveUpChance: 0.2, funBonus: -5 },
  clingy: { funBonus: 10 },
};

/**
 * Visitors: each visitor wants one of 6 snacks and is offered `choices` snacks, one of them right. Patience (how long
 * it waits) shrinks linearly from patienceStart to patienceEnd (ms) by the time it arrives across the game. The right
 * snack scores rightPoints, plus quickBonus if picked from quickFromMs to half its patience (an instant pick is a guess,
 * not a read: no bonus); the next visitor arrives gapMs later (the first too). A timeout scores nothing; a wrong pick
 * costs wrongPenalty (score floors at 0) and saves no time: the next visitor arrives when it would have after a timeout,
 * arrivedAt + patience + gapMs. No mashing: always picking the first snack at 100-300 ms intervals stays below tier 1
 * on 30 seeds (without the penalty and the quickFromMs a lucky seed reached 42). Tiers are 30 and 54: 15
 * visitors served without any bonus is tier 1, 18 served all quickly (3 points each) is tier 2. A pick every 1.5 s is
 * about 26 visitors, so both are reachable (see visitors.test.ts).
 */
export const VISITORS_RULES = {
  fieldW: 120, fieldH: 96, choices: 3, patienceStart: 4000, patienceEnd: 2000, gapMs: 400, rightPoints: 2, quickBonus: 1, quickFromMs: 300, wrongPenalty: 1,
} as const;

/**
 * Copy Me: 4 pads. Round n shows the first n steps of a seeded sequence of `seqLen` steps. A step lights for
 * max(litMin, litStart - litShrink * (n - 1)) ms, then a gap of max(gapMin, gapStart - gapShrink * (n - 1)) ms, so the
 * show speeds up a little with length. The opening and each round are followed by a pause of pauseMs, and a show opens with a leadMs lead-in ("Watch" is announced before the first pad lights). Each correct
 * press scores 1 and finishing round n adds n, so a clean round n is worth 2n. A wrong press is a mistake: the same
 * round replays from its first step, and the maxMistakes-th mistake ends the game. Tiers are 30 and 56: finishing
 * round 5 (2 * 15 = 30) is tier 1, finishing round 7 (2 * 28 = 56) is tier 2 (72, round 8, left almost no slack for a
 * slower player). A player pressing every 600 ms gets past round 7 inside 60 s (see copy.test.ts).
 */
export const COPY_RULES = {
  pads: 4, seqLen: 32, litStart: 500, litShrink: 20, litMin: 300, gapStart: 150, gapShrink: 6, gapMin: 90, pauseMs: 600, leadMs: 300, maxMistakes: 3,
} as const;

/**
 * Burrow Bop: 6 holes. A seeded schedule of pop-ups, each up for upMs (shrinking linearly from upStart to upEnd across
 * the game). The gap to the next pop-up shrinks from gapStart to gapEnd (ms, each jittered by up to 20%). At most
 * maxUp are up at once and never two in one hole; when two are up the next waits for the first to go down. From
 * beeFrom ms, each pop-up is a bee with beeChance. Bopping a mole scores molePoints and it ducks; a bee costs
 * beePenalty (score floors at 0). An empty bop costs emptyPenalty (floored at 0) and locks that hole for emptyLockMs:
 * a mole popping up in it can be seen but not bopped until the lock ends. The lock alone didn't stop a masher cycling
 * the six holes (each hole is only hit every 600-750 ms), so the penalty is there too; mashing then scores 0-2. A
 * mole that is not bopped ducks by itself. A game has
 * about 40 pop-ups, so roughly 36 moles; tiers are 16 and 27 (45% and 75% of 36). Bopping every mole 250 ms after it
 * pops reaches tier 2 (see bop.test.ts).
 */
export const BOP_RULES = {
  holes: 6, firstAt: 800, gapStart: 900, gapEnd: 450, upStart: 1100, upEnd: 600, maxUp: 2, beeFrom: 8000, beeChance: 0.2,
  molePoints: 1, beePenalty: 2, emptyLockMs: 400, emptyPenalty: 1,
} as const;

/**
 * Rock Stack: a field fieldW px wide; the base is baseW wide, each rock rockH tall. A rock swings between 0 and
 * fieldW - its width at speedStart px/s, plus speedStep per rock landed, capped at speedMax. Where it starts (side and
 * position) is seeded per rock. Dropping lands it on the top: the overlap is the new width and the overhang falls
 * away; an overlap under 1 px is a miss and ends the game. A landed rock's x and width are whole pixels (both edges
 * rounded), so it is never 0 wide. A landing whose left edge is within perfectPx of the top's snaps to
 * the top's full width and scores perfectBonus extra. Each rock landed is +1. topY is where the camera keeps the top of
 * the stack. Tiers are 10 and 20 in score (a perfect drop is worth 2): sweeping a full-width rock takes about 1.4 s, so 20 points
 * (ten perfect drops, or twenty plain ones) fit in 45 s (see stack.test.ts).
 */
export const STACK_RULES = {
  fieldW: 120, fieldH: 96, baseW: 48, rockH: 8, speedStart: 50, speedStep: 4, speedMax: 120,
  perfectPx: 2, perfectBonus: 1, topY: 40,
} as const;

/**
 * Berry Patch (Kitchen): 6 bushes. One berry at a time grows on a seeded schedule: it shows unripe (green) for growMs,
 * then ripe (red) for ripeMs, then is gone. The ripe window shrinks linearly from ripeStart to ripeEnd across the round,
 * and the gap before the next berry grows from gapStart to gapEnd (ms, each jittered by up to 20%). The next berry is
 * never in the same bush as the last. Tapping a ripe berry scores ripePoints. Tapping an unripe berry or an empty bush
 * costs missPenalty (floored at 0) and locks that bush for lockMs, so a locked bush ignores taps (even if its berry
 * ripens meanwhile). The Kitchen is the cozy way to earn Energy, so the pace is slow: a berry looks ripe (red) and is
 * tappable for the whole ripeMs, 2.4 s at the start down to 1.6 s at the end (growMs comes before it, green, as a
 * heads-up, and never eats into it). A round has 13 berries, so a masher cycling the six bushes finds a ripe one now and
 * then but loses a point on most taps: mashing scores 0 on 30 seeds. Tiers (in KITCHEN_TUNING) are 4 and 10, about 31% and
 * 77% of the berries, set from the scripted players in berryPatch.test.ts: tapping every berry 250 ms after it ripens
 * scores 13 (tier 2), a player who gets about 60% of them with a stray tap on every fourth scores 5, and a relaxed one
 * who taps 3 berries in 4 a full 1.2 s after they ripen scores 6 (both tier 1).
 */
export const BERRY_RULES = {
  bushes: 6, firstAt: 700, growMs: 500, ripeStart: 2400, ripeEnd: 1600, gapStart: 500, gapEnd: 250,
  ripePoints: 1, missPenalty: 1, lockMs: 500,
} as const;

/**
 * Pond (Kitchen): a marker (a bobber) sweeps back and forth along a bar of length 1. Cast lands it. While a fish is
 * biting, a bite zone of width `width` (a fraction of the bar) sits at a seeded spot: landing the marker inside it
 * catches the fish and scores catchPoints, and the fish then needs reelMs before the next one bites (casts in that
 * time do nothing). Landing outside the zone is a miss: it costs missPenalty (floored at 0) and locks Cast for lockMs.
 * Across the round the marker speeds up from speedStart to speedEnd (bar lengths a second) and the zone narrows from
 * widthStart to widthEnd. The pace is cozy: the marker crosses the bar in 1.7 s at the start and 1 s at the end, and the
 * zone is 30% of the bar at the start and 18% at the end. The lockout and the penalty are what stop mashing: a blind
 * masher lands in the zone about one cast in four, and loses a point and a second on the rest, so mashing scores 0-3 on
 * 30 seeds. Tiers (in KITCHEN_TUNING) are 5 and 25, set from the scripted players in pond.test.ts: casting dead centre
 * every time lands 27-34 fish, a player who misses one cast in eight lands 8-23 across 30 seeds (tier 1, not 2), and a
 * miss costs about three seconds of fishing in all.
 */
export const POND_RULES = {
  speedStart: 0.6, speedEnd: 1.0, widthStart: 0.30, widthEnd: 0.18,
  catchPoints: 1, missPenalty: 1, lockMs: 1000, reelMs: 600, firstBiteMs: 600,
} as const;

/**
 * Forage (Kitchen): a 3×3 grid of grass tufts. Mushrooms, crunch beetles and thorns peek out of tufts on a seeded
 * schedule, several at a time on different tufts (a tuft rests restMs between peeks, and two in a row never share one).
 * A new peek starts every gap, which shortens from gapStart to gapEnd (ms, jittered by up to 20%); thornShare of
 * them are thorns, beetleShare beetles and the rest mushrooms. A mushroom stays out for stay ms, a beetle for the
 * shorter beetle ms (both shrink linearly from the Start to the End value across the round). Tapping a mushroom scores
 * mushroomPoints, a beetle beetlePoints; a thorn costs thornPenalty and an empty tuft missPenalty (both floored at 0),
 * and either locks that tuft for lockMs. The pace is cozy: a mushroom stays out 2.8 s at the start and 2 s at the end,
 * a beetle 1.8 s and 1.3 s, and a new peek comes about every 0.9 s, then 0.7 s. A round has about 47 peeks (about 37
 * worth tapping), so mashing the nine tufts in turn finds one now and then but loses a point on most taps: mashing
 * scores 0-1 on 30 seeds. Tiers (in KITCHEN_TUNING) are 16 and 39, set from the scripted players in forage.test.ts:
 * tapping every mushroom and beetle 200 ms after it peeks out scores 40-55 across 30 seeds (tier 2), and a player who
 * catches two in three and walks into a thorn one time in four scores 19-38 (tier 1, not 2) whether they react in
 * 350-650 ms or a relaxed 700-1300 ms.
 */
export const FORAGE_RULES = {
  tufts: 9, firstAt: 700, gapStart: 900, gapEnd: 700, restMs: 300,
  stayStart: 2800, stayEnd: 2000, beetleStart: 1800, beetleEnd: 1300,
  thornShare: 0.2, beetleShare: 0.25,
  mushroomPoints: 1, beetlePoints: 2, thornPenalty: 2, missPenalty: 1, lockMs: 600,
} as const;

/**
 * Stir (Kitchen): a seeded sequence of arrows, one at a time, quickening from gapStart to gapEnd (ms between strokes);
 * the first lands at firstAt and the last lastBeforeEnd before the end, so every round has the same number of strokes.
 * The right arrow within greatMs of a stroke's time scores greatPoints, within goodMs goodPoints; an earlier press
 * (up to reachMs ahead) uses the stroke up as a miss. A wrong arrow, or a press with no stroke in reach, locks all four
 * arrows for strayLockMs (presses while locked are ignored and don't extend it), which is what stops mashing: cycling the
 * arrows at 3-15 presses a second stays below tier 1 on 30 seeds. ringMs is how long before its time a stroke's ring
 * starts closing in (view only). The pace is cozy: a stroke every 1.4 s at the start and every 1 s at the end, good
 * within 300 ms either side and great within 150 ms, with the ring closing over a full second. The round (24 s in
 * KITCHEN_TUNING) has 19 strokes, so the best score is 38. Tiers (in KITCHEN_TUNING) are 17 and 30, set from the scripted
 * players in stir.test.ts: a perfect player scores 38, a good one (great on two strokes in three, good on the rest) 32,
 * a relaxed one (up to 280 ms off but never missing) 29, an average one (alternating great and good, one stroke in six
 * missed) 20, and a blind masher or single-arrow spammer at most 14.
 */
export const STIR_RULES = {
  firstAt: 1200, lastBeforeEnd: 1200, gapStart: 1400, gapEnd: 1000, ringMs: 1000,
  greatMs: 150, goodMs: 300, reachMs: 600, strayLockMs: 900, greatPoints: 2, goodPoints: 1,
} as const;

/**
 * Live spar tell (League and Sparring partner fights played a round at a time). Before each round you see a tell
 * of the opponent's move: it shows the real move with probability clamp(base + (myWits - theirWits) * perWit, min, max),
 * otherwise one of the other two. Sim v1 never reads this table, so retuning it cannot change any fight's outcome.
 * The read (sharp / fair / shaky) is the same chance shown as a word: sharp from sharpFrom, fair from fairFrom.
 */
export const TELL_TUNING = { base: 0.6, perWit: 0.005, min: 0.4, max: 0.85, sharpFrom: 0.7, fairFrom: 0.55 } as const;
