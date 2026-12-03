import type { StatKey } from '../data/stories';
export type PetId = string;
export type CoopId = string;
export type EggId = string;
export type Stage = 'baby' | 'adult';
export type Size = 'small' | 'normal' | 'chonky';
export type Stats = Record<StatKey, number>; // 0..100
export interface Genes {
  speciesId: number; formId: number; patternId: number; size: Size;
  traits: [number, number]; favFood: number; hatedFood: number; favGame: number;
  fear: number; habit: number; speech: number; quirk: number;
}
/** shortId = first 8 hex of PetId */
export interface ParentRef { shortId: string; speciesId: number; name: string }
export interface Origin { coopId: CoopId; coopName: string; how: 'hatched' | 'copy' | 'egg' }
export interface Pet {
  id: PetId; name: string; seed: number; genes: Genes; stats: Stats; stage: Stage;
  bornAt: number; coopAgeMs: number; careScore: number; origin: Origin; lineage: ParentRef[];
}
export interface Needs { hunger: number; fun: number; energy: number }
export type Place = 'coop' | 'meadow';
export interface PetLife {
  needs: Needs; place: Place; updatedAt: number; lastCareAt: number;
  sleeping: boolean; lastPatAt?: number; ranAwayAt?: number; // ranAwayAt reserved for M2
  /** Spar record; absent until the first spar. `ribbons` counts friend and rival wins only. */
  spar?: { w: number; l: number; ribbons: number };
}
export interface PetEntry { pet: Pet; life: PetLife }
export interface EggParent { genes: Genes; ref: ParentRef }
export interface Egg {
  id: EggId; speciesId: number; parents: EggParent[]; hatchSeed: number;
  origin: Origin; incubating: boolean; hatchAt?: number; arrivedAt: number;
}
export interface RegistryEntry { shortId: string; name: string; speciesId: number; parents: string[] }
/** A friend's pet you have sparred; `code` is the last spar code received, kept for its pet snapshot. */
export interface Rival { code: string; petId: PetId; name: string; speciesId: number; coopName: string; lastAt: number; w: number; l: number }
export interface CoopState {
  coopId: CoopId; coopName: string; createdAt: number;
  pets: Record<PetId, PetEntry>; eggs: Egg[]; adoptedEggIds: EggId[];
  registry: Record<string, RegistryEntry>; inventory: Record<number, number>;
  lastTreatDay: number; settings: { muted: boolean; lastBackupAt?: number };
  /** Spar fields: optional in the type, always filled in by `migrate`. */
  rivals?: Rival[]; sparSeen?: string[]; sparDay?: number; sparRewardsToday?: number;
}
export type OpResult<T = {}> = ({ ok: true; coop: CoopState } & T) | { ok: false; error: string };
