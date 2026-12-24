import type { StatKey } from './stories';
import type { NeedKey } from './traits';

/** What a worn trinket does. Each field is one perk; a trinket sets one. */
export interface TrinketEffect {
  /** Multiplies the fall rate of a need (below 1 is slower). */
  needsMul?: Partial<Record<NeedKey, number>>;
  /** Multiplies the Energy sleep restores per hour. */
  sleepMul?: number;
  /** Added to a stat (or every stat) for a trip's rolls. */
  tripStat?: { stat: StatKey | 'all'; amount: number };
  /** Extra Fun from a finished game. */
  gameFun?: number;
  /** Multiplies a game's Energy cost. */
  gameEnergyMul?: number;
  /** Extra training points a day. */
  trainPerDay?: number;
  /** A trip win brings 1 extra food. */
  extraFood?: true;
  /** Added to the egg chance on a trip. */
  eggChance?: number;
  /** Added to the trinket chance on a trip. */
  trinketChance?: number;
  /** Extra Bond a day. */
  bondPerDay?: number;
}

export interface TrinketPerkDef { trinketId: number; text: string; effect: TrinketEffect }

/** One row for each of TRINKETS, in the same order. Append-only. */
export const TRINKET_PERKS: readonly TrinketPerkDef[] = [
  { trinketId: 1, text: 'Gets hungry slower', effect: { needsMul: { hunger: 0.8 } } },
  { trinketId: 2, text: 'Lucky on trips', effect: { tripStat: { stat: 'all', amount: 4 } } },
  { trinketId: 3, text: 'Tires slower', effect: { needsMul: { energy: 0.8 } } },
  { trinketId: 4, text: 'Sharper on trips', effect: { tripStat: { stat: 'wits', amount: 8 } } },
  { trinketId: 5, text: 'Sleeps better', effect: { sleepMul: 1.25 } },
  { trinketId: 6, text: 'Stronger on trips', effect: { tripStat: { stat: 'brawn', amount: 8 } } },
  { trinketId: 7, text: 'Loves games', effect: { gameFun: 5 } },
  { trinketId: 8, text: 'Spots trinkets', effect: { trinketChance: 0.1 } },
  { trinketId: 9, text: 'Light on its feet', effect: { gameEnergyMul: 0.75 } },
  { trinketId: 10, text: 'Faster on trips', effect: { tripStat: { stat: 'speed', amount: 8 } } },
  { trinketId: 11, text: 'Stays cheerful', effect: { needsMul: { fun: 0.8 } } },
  { trinketId: 12, text: 'Trains more', effect: { trainPerDay: 2 } },
  { trinketId: 13, text: 'Charming on trips', effect: { tripStat: { stat: 'charm', amount: 8 } } },
  { trinketId: 14, text: 'Brings more food', effect: { extraFood: true } },
  { trinketId: 15, text: 'Bonds faster', effect: { bondPerDay: 3 } },
  { trinketId: 16, text: 'Spots eggs', effect: { eggChance: 0.05 } },
  { trinketId: 17, text: 'Spots eggs', effect: { eggChance: 0.05 } },
  { trinketId: 18, text: 'Sleeps better', effect: { sleepMul: 1.25 } },
  { trinketId: 19, text: 'Brings more food', effect: { extraFood: true } },
  { trinketId: 20, text: 'Tires slower', effect: { needsMul: { energy: 0.8 } } },
];

export function getTrinketPerk(trinketId: number): TrinketPerkDef | undefined {
  return TRINKET_PERKS.find((p) => p.trinketId === trinketId);
}
