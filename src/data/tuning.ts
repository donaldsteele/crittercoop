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
