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
/** Spar League progress for one pet: tier is 1-8, beaten holds opponent indexes 0-23. */
export interface LeagueProgress { tier: number; beaten: number[]; champion?: true }
export interface PetLife {
  needs: Needs; place: Place; updatedAt: number; lastCareAt: number;
  sleeping: boolean; lastPatAt?: number; ranAwayAt?: number; // set only by checkRunaways (M2)
  /** Spar record; absent until the first spar. `ribbons` counts friend and rival wins plus first league wins. */
  spar?: { w: number; l: number; ribbons: number };
  /** The trip this pet is on, if any (M2). */
  away?: Expedition;
  /** Training use for one UTC day (M3); absent until first used. */
  train?: TrainRecord;
  /** Care history for trait drift (M4); absent for babies. */
  drift?: DriftRecord;
  /** Wall-clock time of this pet's last combine (M5); absent until then. */
  combinedAt?: number;
  /** Spar League progress; absent means tier 1 with nothing beaten. */
  league?: LeagueProgress;
  /** Treats this pet ate on one UTC day (M6); absent until the first. */
  treats?: { day: number; count: number };
  /** Bond with the keeper (v0.7.0): 0-100, with how much of today's cap (`day`) is used; absent until first gained. */
  bond?: { value: number; day: number; gained: number; tucked?: boolean; visits?: number; giftDay?: number };
  /** Best score per play game id (v0.8.0); absent until a game is finished with a score above 0. */
  best?: Record<number, number>;
  /** Trinket id this pet wears (v0.9.0); absent when it wears nothing. */
  wearing?: number;
  /** Hat id (data/hats.ts) this pet wears (v0.15.0); absent when bare. An unknown id draws nothing. */
  hat?: number;
  /** Hat ids this pet has worn (v0.15.0), unique, first-worn order; absent until it first wears one. */
  hatsTried?: number[];
  /** Game night record (v0.12.0); absent until the first night is recorded. */
  gameNight?: GameNightRecord;
  /** The pet's story (v0.13.0), oldest first; absent until the first tick backfills it. */
  diary?: DiaryEntry[];
}
/** One diary line: `k` is a frozen kind id (data/diaryKinds.ts); `a`, `b`, `n` are kind-specific numbers (`n` is a repeat count). */
export interface DiaryEntry { at: number; k: number; a?: number; b?: number; n?: number }
/**
 * What a pet keeps from Game nights: nights recorded, championships won, the best placing (1 champion to 4
 * quarter-final), and the newest 50 night ids (newest last) so a trophy code is recorded once per pet.
 */
export interface GameNightRecord { played: number; trophies: number; best: number; nights: number[] }
/** Named steps of a Bond value. */
export type BondStep = 'friendly' | 'close' | 'trusted' | 'best';
/** Care history for trait drift (M4). Present only for Adults. Coop-time fields are pet.coopAgeMs values. */
export interface DriftRecord {
  /** coopAgeMs where the current Coop day began. */
  windowStart: number;
  /** ms with any need at 0 since windowStart (may exceed a day after a long gap). */
  neglectMs: number;
  /** Counted pampers in the current Coop day. */
  pampers: number;
  /** Wall-clock time of the last counted pamper. */
  lastPamperAt?: number;
  /** Consecutive neglected Coop days. */
  neglectDays: number;
  /** Consecutive pampered Coop days. */
  pamperDays: number;
  /** coopAgeMs at the end of the Coop day that drifted. */
  lastDriftAt?: number;
}
/** `day` = UTC day index; `points` = stat points gained that day; `charm` = Charm gained that day; `last` = the last finished game session id. */
export interface TrainRecord { day: number; points: number; charm: number; last?: string }
export type ExpeditionKind = 'explore' | 'search';
export type StepKind = 'encounter' | 'aside' | 'fear' | 'find' | 'home' | 'search' | 'win' | 'lose';
/** `at` = ms after startedAt, 0 < at <= endsAt - startedAt. */
export interface ExpeditionStep { at: number; kind: StepKind; text: string }
export interface Loot {
  foods: Record<number, number>; eggSpeciesId?: number; trinketId?: number;
  /** A DECOR id found at settlement (v0.18.0). */
  decorId?: number;
}
/** What the player did at an encounter (v0.7.0). `dishId` is the Kitchen dish tossed as a treat. */
export type Choice = { kind: 'stat'; stat: StatKey } | { kind: 'treat'; dishId: number } | { kind: 'comfort' };
/**
 * One encounter of an interactive trip (v0.7.0), planned at the start and decided later. `encId` is the ENCOUNTERS key.
 * `options[0]` is the encounter's stat and `options[1]` another one (the UI shuffles them). `fear` means it is the pet's
 * fear and the pet isn't immune. `statScore` is the pet's stat plus trait bonus for `stat` when the trip started, so a
 * pet that grows, drifts or trains meanwhile scores the same. `at` and `closesAt` are ms after startedAt, like
 * ExpeditionStep.at: the window is [at, closesAt); a fear's window closes no later than its scared return. `result` is set once decided; `comforted` is reserved and never set (a comforted fear is decided
 * as an ordinary win or lose, with `chosen` saying it was comforted).
 */
export interface PendingEncounter {
  encId: string; stat: StatKey; statScore: number; roll: number; options: [StatKey, StatKey]; fear: boolean;
  at: number; closesAt: number; chosen?: Choice; result?: 'win' | 'lose' | 'comforted' | 'scared';
}
export interface Expedition {
  id: string; kind: ExpeditionKind; placeId: number; startedAt: number; endsAt: number; seed: number;
  steps: ExpeditionStep[]; loot: Loot; fearHit: boolean;
  /**
   * Interactive trips (v0.7.0) only; absent on trips planned by v0.6.0 and on searches. After a scare the encounters
   * after it are removed, since they never happen.
   */
  encounters?: PendingEncounter[];
  /** Interactive trips only: the pet's Bond value when the trip started. Encounters use it, never live Bond. */
  bondAtStart?: number;
  /** Interactive trips only: the place's difficulty when the trip started. Encounters use it, never live TUNING. */
  difficultyAtStart?: number;
  /**
   * Interactive trips only: what deciding needs from the pet, as it was when the trip started. `fear` is the fear key,
   * `extraFood` whether a win brings two foods. Decisions read this, never the live pet, so deciding late equals
   * deciding on time even across a rename, growth or drift.
   */
  petAtStart?: { name: string; fear: string; fearName: string; extraFood: boolean };
  /** Team trips (v0.14.0) only: the friend's pet that went along, as it was when the trip started. */
  friend?: FriendOnTrip;
  /** Season id when the trip was planned (v0.17.0); seasonal draws read it, never the clock. */
  seasonAtStart?: number;
}
/**
 * The friend's pet on a team trip (v0.14.0), snapshotted from the team code at the start. Only planning reads
 * `stats`; the rest names the friend in the report.
 */
export interface FriendOnTrip { petId: PetId; name: string; speciesId: number; coopId: CoopId; coopName: string; stats: Stats }
export interface ExpeditionReport extends Expedition {
  petId: PetId; petName: string; seen: boolean;
  /** The trip found an egg but the basket was full, so it was left behind (M2). */
  eggSkipped?: boolean;
}
export interface PetEntry { pet: Pet; life: PetLife }
export interface EggParent { genes: Genes; ref: ParentRef }
export interface Egg {
  id: EggId; speciesId: number; parents: EggParent[]; hatchSeed: number;
  origin: Origin; incubating: boolean; hatchAt?: number; arrivedAt: number;
  /** Place id; expedition eggs only (M2). */
  foundIn?: number;
}
/** A comfort choice (v0.16.0). */
export type ComfortKey = 'big' | 'contrast' | 'slow';
/** A Seasons flag (v0.17.0). */
export type SeasonFlag = 'south' | 'off';
export interface RegistryEntry { shortId: string; name: string; speciesId: number; parents: string[] }
/** A friend's pet you have sparred; `code` is the last spar code received, kept for its pet snapshot. */
export interface Rival { code: string; petId: PetId; name: string; speciesId: number; coopName: string; lastAt: number; w: number; l: number }
export interface CoopState {
  coopId: CoopId; coopName: string; createdAt: number;
  pets: Record<PetId, PetEntry>; eggs: Egg[]; adoptedEggIds: EggId[];
  registry: Record<string, RegistryEntry>; inventory: Record<number, number>;
  lastTreatDay: number; settings: { muted: boolean; lastBackupAt?: number; comfort?: Partial<Record<ComfortKey, boolean>>; seasons?: Partial<Record<SeasonFlag, boolean>> };
  /** Spar fields: optional in the type, always filled in by `migrate`. */
  rivals?: Rival[]; sparSeen?: string[]; sparDay?: number; sparRewardsToday?: number;
  /** Expedition fields (M2): optional in the type. */
  trinkets?: Record<number, number>; reports?: ExpeditionReport[]; runawayArmedAt?: number;
  /** Secret recipes found (M5): recipe id → time first found. Filled with {} by migrate. */
  recipes?: Record<number, number>;
  /** Cooked treats on hand (M6): dish id → count. Filled with {} by migrate. */
  treats?: Record<number, number>;
  /** Best score per Kitchen game key (v0.8.0); absent until a game is finished with a score above 0. */
  kitchenBest?: Record<string, number>;
  /** Today's three daily goals (v0.8.0), stored once a goal moves; absent until then. */
  goals?: { day: number; items: { id: number; n: number; done?: true }[] };
  /** The pet sitter has the pets (v0.11.0): while set, pets that are home are frozen. Removed, never set to undefined. */
  sitter?: { since: number };
  /** Gift and team keys this coop has used (v0.14.0), newest last: each code works once. */
  takenCodes?: string[];
  /** Gift codes this coop made (v0.14.0), newest last. */
  giftsMade?: { code: string; at: number }[];
  /** Unlocked non-starter hat ids (v0.15.0), ascending and unique; absent until a title pays one out. */
  hats?: number[];
  /** Titles earned (v0.15.0): achievement id → time earned. Absent until the first settle, which writes it even as {}. */
  achievements?: Record<number, number>;
  /** The achievement id shown as the coop's title (v0.15.0); absent for none. Shown only while known and earned. */
  title?: number;
  /** Lifetime count per daily-goal event (v0.15.0), counted by `noteEvents`; absent until the first event. */
  tally?: Record<string, number>;
  /** This week's festival progress (v0.16.0), keyed by the local week; absent until a step first moves. A new week resets it. */
  festival?: { week: number; steps: number[]; done?: true };
  /** Season id (data/seasons.ts) the coop last noted (v0.17.0); absent until the first tick. */
  season?: number;
  /** Decor copies found (v0.18.0): decor id → count. Starters are owned on top of these. */
  decor?: Record<number, number>;
  /** The yard layout (v0.18.0): spot index (data/decor.ts YARD_SLOTS) → decor id. An empty spot has no key. */
  yard?: Record<number, number>;
  /** Decor ids ever placed (v0.18.0), ascending and unique. */
  decorUsed?: number[];
  /** How the player's keeper looks (v0.19.0): indexes into data/keeper.ts. Absent: the default keeper, and the creator is due. */
  keeper?: KeeperLook;
  /** The local day the keeper creator was last put off with Later (v0.19.0). */
  keeperAsked?: number;
  /** Garden beds (v0.20.0): bed slot (0 to GARDEN_BEDS - 1) → state. A missing bed is empty. */
  garden?: Record<number, GardenBed>;
  /** Bushes searched (v0.20.0): bush slot (0 to FORAGE_SPOTS - 1) → when it was searched. A missing bush has food. */
  forage?: Record<number, number>;
  /** Fruit trees shaken (v0.21.0): tree slot (0 to ORCHARD_TREES - 1) → when it was shaken. A missing tree has fruit. */
  orchard?: Record<number, number>;
}

/** A planted bed (v0.20.0): when it was planted, and when it was watered (absent: still dry). */
export interface GardenBed { planted: number; watered?: number }
/** The player's keeper: an option index into each table of data/keeper.ts. */
export interface KeeperLook { skin: number; hair: number; hairColor: number; shirt: number }
/** Why a pet can't explore, spar or play right now. All three share one check, in this order (see `readiness`). */
export type ActivityRefusal = 'no-pet' | 'in-meadow' | 'away' | 'ran-away' | 'asleep' | 'tired';
export type OpResult<T = {}> = ({ ok: true; coop: CoopState } & T) | { ok: false; error: string };
