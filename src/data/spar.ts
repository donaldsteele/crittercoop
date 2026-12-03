// Spar (offline fight) content and tuning. Spar sim v1 is frozen from the first public deploy:
// once released, never change a number here that the v1 simulation reads. Retuning means a new
// simulation version (selected by the code's simVersion byte) with its own table.
// src/core/spar.test.ts ("sim v1 frozen tables") pins every value the v1 sim reads.

type SparMove = 'pounce' | 'guard' | 'trick';

export interface SparEventDef { id: number; key: string; fearKey: string; text: string }

/** Arena events, in spec §4.3 order. IDs are append-only; the sim draws an index into this list. */
export const SPAR_EVENTS: readonly SparEventDef[] = [
  { id: 1, key: 'thunderclap', fearKey: 'thunder', text: 'A thunderclap!' },
  { id: 2, key: 'lights-flicker', fearKey: 'the-dark', text: 'The lights flicker…' },
  { id: 3, key: 'splash', fearKey: 'water', text: 'Splash!' },
  { id: 4, key: 'crowd-roars', fearKey: 'loud-noises', text: 'The crowd roars!' },
  { id: 5, key: 'beetle', fearKey: 'bugs', text: 'A beetle wanders in.' },
  { id: 6, key: 'spooky-mist', fearKey: 'ghosts', text: 'Spooky mist rolls in…' },
];

/**
 * What a trait does in a spar (spec §4.3). Stat bonuses apply in every round where their condition
 * holds and never draw from the RNG; chance moments fire at most once per fight.
 */
export interface SparTraitEffect {
  /** Never flinches at the arena event. */
  fearImmune?: true;
  /** Bonus to the stat backing this move, whenever the pet plays it. */
  moveBonus?: { move: SparMove; amount: number };
  /** Bonus to every stat in round 1. */
  round1Bonus?: number;
  /** Bonus to Brawn in the round right after a round it lost. */
  afterLossBrawn?: number;
  /** A Pounce may trip into a Flinch (SPAR_TUNING.tripChance). */
  trips?: true;
  /** May doze off in round 3 (SPAR_TUNING.dozeChance). */
  dozes?: true;
  /** Each round lost adds SPAR_TUNING.dramaticBonus to its finale roll. */
  dramatic?: true;
}

/** Keyed by trait key. Traits not listed are flavour only. Effects of a pet's two traits add up. */
export const SPAR_TRAIT_EFFECTS: Readonly<Record<string, SparTraitEffect>> = {
  brave: { fearImmune: true, moveBonus: { move: 'pounce', amount: 10 } },
  sneaky: { moveBonus: { move: 'trick', amount: 15 } },
  proud: { moveBonus: { move: 'guard', amount: 15 } },
  energetic: { round1Bonus: 10 },
  playful: { round1Bonus: 10 },
  grumpy: { afterLossBrawn: 10 },
  clumsy: { trips: true },
  sleepy: { dozes: true },
  dreamy: { dozes: true },
  dramatic: { dramatic: true },
};

/** Which move each trait leans towards when the pet picks its own plan (spec §4.5). */
export const SPAR_PLAN_LEANS: Readonly<Record<SparMove, readonly string[]>> = {
  pounce: ['brave', 'grumpy', 'energetic', 'playful'],
  guard: ['gentle', 'shy', 'proud', 'lazy'],
  trick: ['sneaky', 'mischievous', 'curious', 'clumsy'],
};

export const SPAR_TUNING = {
  /** Stat gap for a Critical (2 points) or, the other way round, a stand-off. */
  critGap: 30,
  /** Same-move luck roll is 0..sameMoveLuck inclusive. */
  sameMoveLuck: 50,
  /** Finale luck roll is 0..finaleLuck inclusive. */
  finaleLuck: 60,
  dramaticBonus: 10,
  tripChance: 0.25,
  dozeChance: 0.25,
} as const;
