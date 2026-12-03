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
  // Runaway
  runawayEnabled: false,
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
  // Food supply and arrivals
  starterFoodEach: 2,
  adoptedNeeds: 80,
  backupNudgeMs: 1_209_600_000,
  // Sparring
  sparMinEnergy: 20,
  sparFun: 15,
  sparEnergy: 10,
  sparRewardsPerDay: 3,
  rivalsMax: 12,
  sparSeenMax: 50,
  // M4 (unused in M1)
  babyToAdultMs: 259_200_000,
} as const;

export interface PlaceTuning {
  durationMs: number; encounters: number; difficulty: number; eggChance: number; trinketChance: number;
  /** [species id, weight] */
  eggs: readonly (readonly [number, number])[];
  /** [food id, weight] */
  foods: readonly (readonly [number, number])[];
}

export const PLACE_TUNING: Record<PlaceKey, PlaceTuning> = {
  'mossy-woods': { durationMs: 900_000, encounters: 2, difficulty: 35, eggChance: 0.12, trinketChance: 0.25, eggs: [[1, 1], [8, 1], [6, 1], [7, 1]], foods: [[1, 3], [9, 3], [5, 2], [4, 2], [3, 1]] },
  'crystal-caves': { durationMs: 5_400_000, encounters: 3, difficulty: 50, eggChance: 0.22, trinketChance: 0.35, eggs: [[4, 1], [5, 1], [3, 1], [10, 1]], foods: [[1, 2], [4, 2], [6, 3], [9, 2], [10, 1]] },
  'cloud-peaks': { durationMs: 10_800_000, encounters: 4, difficulty: 55, eggChance: 0.3, trinketChance: 0.4, eggs: [[2, 1], [12, 1], [11, 1]], foods: [[7, 3], [3, 2], [10, 2], [6, 1]] },
  'sunken-shore': { durationMs: 2_700_000, encounters: 3, difficulty: 45, eggChance: 0.18, trinketChance: 0.3, eggs: [[9, 1], [3, 1], [5, 1]], foods: [[2, 3], [8, 3], [7, 1], [10, 1]] },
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
};
