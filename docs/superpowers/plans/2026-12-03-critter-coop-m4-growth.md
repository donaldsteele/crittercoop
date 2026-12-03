# Critter Coop: Milestone 4 (Growth to Adult and Trait Drift) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Babies grow into Adults after 3 days of Coop time, with new 24×24 adult art for all 12 species. Adults' traits drift with how they're treated: steady neglect can make a pet Aloof, steady pampering can make it Clingy, and two copies of one shared pet slowly grow apart. Live v0.1.0 pets, saves and codes must keep working unchanged.

**Architecture:**
- Growth and drift are pure functions in `src/core/growth.ts` and `src/core/drift.ts`. `tick` calls them after every pet has been advanced, and they report new `CoopEvent`s (`grew`, `drifted`). Nothing runs on a timer: both read stored data (`pet.coopAgeMs`, `pet.stage`, `life.drift`).
- Care history for drift is a new optional `PetLife.drift` record. Neglect is the time any need sat at 0, added up inside `decay`. Pampering counts care given when the need was already high, inside `applyCare`. Records exist only for Adults.
- Drift rolls use `createRng(hash32('drift', petId, coopId, windowIndex))`. That is deterministic from stored data, so a `runOp` retry or a second tab gives the same result. Because the coop ID is mixed in, two copies of one pet in different coops roll differently even with the same care.
- Adult art is a second sprite sheet per species: `art/sprites/adult/<key>.txt` builds to `public/sprites/<key>-adult.png`. That's 9 frames of 24×24: the 6 usual frames, then 3 pattern-mask frames. The pipeline, the role-colour recolouring and the procedural habits are unchanged. Screens size pets with one helper, `spriteSize`, and canvas sizes live in one table, `PET_CANVASES`.

**Tech Stack:** unchanged from M3. TypeScript (strict), Vite, Preact + `@preact/signals`, Vitest + Testing Library + fake-indexeddb, Playwright (with `page.clock`), the `pngjs` sprite pipeline. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-design.md`: §5.2 (Egg → Baby → Adult, about 3 days of Coop time), §5.4 layer 6 (drift: Aloof, Clingy, copies grow apart), §5.6 (care history feeds drift), §6.1 (time from stored timestamps; Meadow excluded), §7.1 (a copy carries its current, drifted traits), §9 (16×16 Babies, 24×24 Adults, Cozy 16-colour, original art), §11 (growth tests, compatibility fixtures). Also `docs/superpowers/specs/2026-12-02-critter-coop-sparring-design.md` (the sim reads only the pets passed in) and the M1, M2 and M3 plans, whose Global Constraints still bind.

**Scope of this plan (M4):**
- **In:**
  - growth to Adult, with its event, toast, stat bump and stage label;
  - adult art for 12 species, and adult sizing on every screen;
  - the drift record, rules, events and toast;
  - Aloof and Clingy effects in play, expeditions and speech;
  - save validation, M4 fixtures, and v0.1.0 compat checks for adults and drifted traits;
  - an offline e2e test of a pet growing up.
- **Out:** combining (M5, which needs Adults), the Journal and Bag (M6), and hybrid species and their art (M5). No new content-table rows: traits 21 `aloof` and 22 `clingy` already exist.
- **Release cadence (owner, 2026-12-03):** M2 to M6 are built first and released once, after M6. M4 is built on the branch `m4-growth`, which the controller creates from `next`, and it ends by merging into `next` through a PR. M4 does **not** merge to `main`, deploy, tag or bump `package.json` (it stays `0.1.0`).

## Calls made in this plan

The spec leaves these open as "(call)" or as "left to the builder". Every number lives in `src/data/tuning.ts` (`TUNING`, `DRIFT_TRAITS`, `PLAY_TRAIT_EFFECTS`, `EXP_TRAIT_EFFECTS`), so the owner can override it.

| Call | Value |
|---|---|
| What "Coop time" is | The existing `pet.coopAgeMs`. It already grows in `decay` while the pet is home **or away on a trip**, and stands still in the Meadow and after a runaway. M4 doesn't change how it's counted. Away time counts because the pet still belongs to the Coop and its needs still drain. |
| When a pet grows up | `stage === 'baby' && coopAgeMs ≥ babyToAdultMs (259_200_000, i.e. 72 h)`. This is checked in `tick` after every pet is advanced, whatever its place or status. A copy adopted from a v0.1.0 friend that already has 72 h of Coop time grows on its first tick, even in the Meadow, because its Coop time was already spent. |
| Live v0.1.0 pets | v0.1.0 never sets `stage: 'adult'`, but `coopAgeMs` has been counting all along. On the first M4 tick, every pet past 72 h grows at once. The toast names each one. This is intended: "your pets grew up while you waited for the update". |
| Growth bonus | +2 to each of the four stats, through `trainStat`, so no stat goes above 50 or goes down. It doesn't use the daily training allowance. A one-off: `stage` becomes `'adult'` in the same step, so a repeat can't happen. |
| Growth event and toast | `{ type: 'grew', petId }`. Toast: "<name> grew up!" with the new sfx `grow`, a 4-note rising arpeggio. |
| Stage in the UI | The pet header shows "<Species> · <Size> · Baby" or "· Adult". A Baby that is home or away (not in the Meadow, not run away) shows "Grows up in about <n> days." when 24 h or more is left, otherwise "Grows up in about <n> hours." (`n` = ceiling, minimum 1; "1 day" and "1 hour" are singular). The preview card for a code shows "<Species> · Adult" for adults. |
| Adult art | Hand-drawn 24×24 frames (spec §9), with the same 6 frame keys and the same 8 roles, so every colour form and rare form recolours them unchanged. Three mask frames, `pattern1`–`pattern3`, mark where each species' patterns sit on the adult body (role `7` only). It's the same species grown up, with a smaller head-to-body ratio, longer limbs and a fuller signature feature. Drawn in three tasks of four species each. |
| Adult on screen | `spriteSize(pet, base) = (adult ? 24 : 16) × sizeScale(size, base)`. Canvases are made tall enough for a chonky Adult (see Task 8). Overlays (heart, zzz, sparkle spots) are offset ×1.5 for Adults. If an adult sheet is missing, the Baby frame is drawn. |
| Who drifts | Adults only. Babies keep their rolled traits, and the record starts when the pet grows up, or on its first tick for an adopted Adult. Meadow pets don't drift, because their Coop time is frozen. |
| Care history | `PetLife.drift`, which tracks the current **Coop day** (window), a `driftWindowMs` = 24 h of `coopAgeMs`, plus two streaks. **careScore isn't used:** `decay` takes `Math.floor` of the zero-hours on every call, and the open app ticks every 15 s, so careScore almost never drops while the app is open. It stays exactly as it is, because it's a frozen share-code field. |
| Neglect | Time with **any** need at 0 while awake, and only Hunger at 0 while asleep (the `zero` hours `decay` already works out, kept to the millisecond), while home or away (PF6). A Coop day is **neglected** when it has at least `driftNeglectMs` = 12 h of it. A pet checked about once a day, even a Greedy one, stays under 12 h. |
| Pampering | A care action (feed with `yum` or `love`, a counting pat, ball, or a finished game) that serves Hunger or Fun when that need was **already ≥ 80**. One counts at most every `driftPamperGapMs` = 30 min. A Coop day is **pampered** when it has at least `driftPampersPerDay` = 8 and no neglect at all (under 1 ms, which is float dust: PF5). Rest never counts. A pamper given before the tick that closes its Coop day counts toward that old day (PF17). |
| When drift can happen | At the end of each Coop day. Once the neglected (or pampered) streak reaches `driftStreakDays` = 2, roll `driftChance` = 0.5. A pet already holding the target trait doesn't roll. After a drift both streaks reset, and there's no other drift for `driftCooldownMs` = 72 h of Coop time. |
| What drift replaces | Aloof goes into the first slot holding, in priority order, `clingy, cuddly, cheerful, gentle, chatty, playful`. Clingy goes into the first slot holding `aloof, shy, grumpy, proud, sneaky, brave`. If neither slot matches, the slot is `rng.int(2)`. So neglecting a Clingy pet makes it Aloof, pampering an Aloof pet makes it Clingy, and a pet never holds both. Drifted traits are never passed to eggs, because eggs roll a fresh personality from rollable traits only (`rollChild`, unchanged). |
| Long gaps | A gap that closes several Coop days at once hands out its neglect one day at a time (at most 24 h per day, in order). By design the neglect is front-loaded: it is attributed to the earliest closed day first, so 30 h of neglect over 2 closed days counts as 24 h then 6 h, not 15 h each. Pampering counts only in the first closed day. At most `driftMaxWindows` = 7 days are judged per settle; any beyond that just move the window start forward. That allows at most one drift per settle, because of the cooldown. |
| Copies grow apart | Each copy keeps its own `life.drift` (it isn't in the share code), gets its own care, and rolls with its own coop ID. A copy arrives with no record, which starts fresh. |
| Drift event and toast | `{ type: 'drifted', petId, from, to }` (trait IDs). Toast: Aloof "<name> seems a little aloof lately." · Clingy "<name> has grown clingy." with sfx `tap`. |
| Aloof and Clingy effects | `needsMul` is already frozen in `TRAITS` (Aloof Fun ×0.8, Clingy Fun ×1.3). New: `PLAY_TRAIT_EFFECTS` aloof `{ giveUpChance: 0.2, funBonus: -5 }`, clingy `{ funBonus: 10 }`. `EXP_TRAIT_EFFECTS` aloof `{ statBonus: { stat: 'charm', amount: -10 } }`, clingy `{ fewerEncounters: true }`. One expedition aside each. Idle and greet speech lines. **Spars: none.** `SPAR_TRAIT_EFFECTS` and `SPAR_LEANS` are unchanged, so a v0.1.0 phone and an M4 phone fight drifted pets identically. |
| Trait card | Aloof and Clingy chips get the class `chip drift` (a dashed border) and the label "<Trait>, shaped by care". |

## Global Constraints

- Every M1, M2 and M3 Global Constraint binds. These carry over verbatim:
  - The address is `https://crittercoop.com/`; hash routing only.
  - No runtime network requests except the app's own static files.
  - 16-colour palette, with plum outlines and never black.
  - `src/core` and `src/data` must not import from `src/ui`, `src/render` or `src/store`, and must not touch `window` or `document`. All time and randomness come through `Env` or are derived from stored data (drift: `hash32` of stored IDs). Core never reads a clock.
  - All art, names and copy are original.
  - License: PolyForm Noncommercial 1.0.0.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Frozen since v0.1.0 (live):**
  - share code v1, including spar kind 2. The stage bit (`sizeStage` bit 2) and trait IDs 21 and 22 are already part of v1;
  - spar sim v1 (`src/core/spar.ts` is not edited; `SPAR_TRAIT_EFFECTS` and `SPAR_LEANS` are not edited);
  - save schema 1 (`SAVE_SCHEMA` stays `1`);
  - `tests/fixtures/sharecodes.v1.json`, `save.v1.json` and `spar.v1.json` stay **byte-identical** to tag `v0.1.0`;
  - `tests/fixtures/content-ids.v1.json` is append-only, and M4 appends nothing. `TRAITS` rows 21 and 22 (including their `needsMul` and `rollable: false`) are not edited.
- **Stats stay integers in 0..100, and training and growth never take one above 50.** The training cap of 50 (`statTrainCap`) also binds the growth bonus.
- **New save fields are optional.** `PetLife.drift` stays absent until the pet is an Adult in the Coop. Present but malformed → `SaveError('invalid')`. `migrate` adds no default. v0.1.0's `isLife` ignores unknown keys (pinned by the compat check in Task 4).
- **Append-only content.** No rows are added to or changed in any table with IDs. New data (`DRIFT_TRAITS`, effect entries, asides, speech lines) goes in keyed maps.
- **Offline.** New PNGs sit in `public/sprites/`, which the Workbox glob `**/*.png` precaches. `npm run build` (including `check-dist`) must pass.

## Review Focus

1. **A long absence that closes several Coop days at once.** For example, the app is closed for 2.5 days with empty bowls. The neglect must be shared out day by day, at most one drift may happen, and the loop must stay bounded. Tested in Task 2 (`a 60 h gap with empty needs closes 2 neglected days and can drift once`, `at most 7 days are judged per settle`).
2. **First load of M4 on a live v0.1.0 coop.** Several pets past 72 h grow at once, each exactly once. The stat bonus stops at 50, and the toast names them all. Tested in Task 1 (`a v0.1.0 pet with 100 h of Coop time grows on the first tick`, `growing twice is impossible`, `the bonus stops at 50`) and Task 9 (the CoopScreen toast for two pets).
3. **The same tick applied twice.** The `runOp` stale-write retry re-runs the op on a reloaded coop, or two tabs tick together. Growth and drift must come out the same, with no second bonus and no different trait. Tested in Task 2 (`settleDrift is deterministic for the same stored data`) and Task 1 (`tick twice at the same now grows once`).
4. **A chonky Adult on a small canvas** (Coop scene, pet page, Meadow, preview card, spar fight and result). The sprite must never be clipped. Tested in Task 8 (`a chonky adult fits every pet canvas`) and checked in the Task 8 screenshots.
5. **An Adult or drifted pet sent to a friend still on v0.1.0.** It must decode with its stage and traits intact, restore from a backup, and spar with the same result on both phones. Tested in Task 4 (compat: `v0.1.0 decodes M4 codes exactly`, `v0.1.0 replays M4 spars identically`, `v0.1.0 restores an M4 save`).

---

### Task 1: Growth to Adult (core)

**Files:**
- Create: `src/core/growth.ts`, `src/core/growth.test.ts`
- Modify: `src/data/tuning.ts` (growth numbers; drop the "unused in M1" comment), `src/core/coop.ts` (`CoopEvent` gains `grew`; `tick` grows pets), `src/core/coop.test.ts`

**Interfaces:**
- Consumes: `trainStat` (`src/core/training.ts`), `advance`, `PetEntry`, `TUNING.babyToAdultMs`.
- Produces:

```ts
// data/tuning.ts: TUNING additions
growStatBonus: 2,
// core/growth.ts
export function isGrownUp(pet: Pet): boolean;                       // stage === 'adult'
export function growsUpInMs(pet: Pet): number | null;               // null for an adult, else max(0, babyToAdultMs − coopAgeMs)
export function growUp(entry: PetEntry): { entry: PetEntry; grew: boolean };
  // baby with coopAgeMs ≥ babyToAdultMs → stage 'adult', each stat via trainStat(+growStatBonus); otherwise unchanged
// core/coop.ts
export type CoopEvent = … | { type: 'grew'; petId: PetId };
```

**`tick` order:** settle returns → runaways → advance every pet → **grow every pet (any place or status), pushing `grew` events in pet-ID order** → hatch → incubate → treat. Task 2 adds drift straight after growth.

- [ ] **Step 1: Write the failing tests** in `growth.test.ts`:
  - `a baby grows at exactly 72 h of Coop time`: `coopAgeMs = 259_199_999` → `grew: false`; `259_200_000` → `grew: true`, `stage: 'adult'`.
  - `growth adds 2 to every stat`: stats 10/20/30/40 → 12/22/32/42.
  - `the bonus stops at 50`: stats 49/50/80 (the 80 set by hand) → 50/50/80.
  - `growing twice is impossible`: `growUp(growUp(e).entry)` has `grew: false` and the same stats.
  - `growsUpInMs`: `null` for an adult; `72 h − coopAgeMs` for a baby; `0` past the threshold.
- [ ] **Step 2: Write the failing tests** in `coop.test.ts`:
  - `a hatched pet grows after 72 h at home, with a grew event`. Advance in 12 h steps with a feed each time, so it doesn't run away. Expect exactly one `grew` event, on the tick where `coopAgeMs` passes 72 h.
  - `Meadow time does not count`: 48 h in the Coop, then 48 h in the Meadow → still a baby. Then back in the Coop for 24 h → grows.
  - `trip time counts`: send the pet on trips that take up part of the 72 h. It grows at the same Coop age.
  - `a v0.1.0 pet with 100 h of Coop time grows on the first tick`: load `save.v1.json` through `migrate`, set the clock to `savedAt`, and tick. Every baby with `coopAgeMs ≥ 72 h` has a `grew` event; the others don't. If the fixture holds no such pet, first set one pet's `coopAgeMs` to 100 h in the test.
  - `a copy adopted into the Meadow with 80 h of Coop time grows on the next tick`.
  - `tick twice at the same now grows once`.
- [ ] **Step 3:** Run `npx vitest run src/core/growth src/core/coop`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS, including every v1 fixture test.
- [ ] **Step 6:** Commit: `feat(core): babies grow into adults after 3 days of Coop time`

---

### Task 2: Trait drift (core)

**Files:**
- Create: `src/core/drift.ts`, `src/core/drift.test.ts`
- Modify: `src/core/types.ts` (`DriftRecord`, `PetLife.drift?`), `src/data/tuning.ts` (drift numbers, `DRIFT_TRAITS`), `src/core/needs.ts` (`decay` adds neglect), `src/core/needs.test.ts`, `src/core/care.ts` (`applyCare` counts pampering), `src/core/care.test.ts`, `src/core/coop.ts` (`drifted` event; `tick` settles drift), `src/core/coop.test.ts`

**Interfaces:**
- Consumes: Task 1 (`growUp`, the `tick` order); `createRng`, `hash32`, `hexToBytes`; `TRAITS`.
- Produces:

```ts
// types.ts
/** Care history for trait drift (M4). Present only for Adults. Coop-time fields are pet.coopAgeMs values. */
export interface DriftRecord {
  windowStart: number;    // coopAgeMs where the current Coop day began
  neglectMs: number;      // ms with any need at 0 since windowStart (may exceed a day after a long gap)
  pampers: number;        // counted pampers in the current Coop day
  lastPamperAt?: number;  // wall-clock time of the last counted pamper
  neglectDays: number;    // consecutive neglected Coop days
  pamperDays: number;     // consecutive pampered Coop days
  lastDriftAt?: number;   // coopAgeMs at the end of the Coop day that drifted
}
// PetLife gains: drift?: DriftRecord
// data/tuning.ts: TUNING additions
driftWindowMs: 86_400_000, driftNeglectMs: 43_200_000, driftPamperAt: 80, driftPamperGapMs: 1_800_000,
driftPampersPerDay: 8, driftStreakDays: 2, driftChance: 0.5, driftCooldownMs: 259_200_000, driftMaxWindows: 7,
export type DriftKind = 'aloof' | 'clingy';
export const DRIFT_TRAITS: Record<DriftKind, { id: number; replaces: readonly string[] }>;
  // aloof:  { id: 21, replaces: ['clingy', 'cuddly', 'cheerful', 'gentle', 'chatty', 'playful'] }
  // clingy: { id: 22, replaces: ['aloof', 'shy', 'grumpy', 'proud', 'sneaky', 'brave'] }
// core/drift.ts
export function freshDrift(coopAgeMs: number): DriftRecord;                         // all counters 0, windowStart = coopAgeMs
export function noteNeglect(life: PetLife, ms: number): PetLife;                    // no-op without a record or for ms ≤ 0
export function notePamper(life: PetLife, servedBefore: number, now: number): PetLife;
  // no-op without a record, below driftPamperAt, or within driftPamperGapMs of lastPamperAt
export function driftSlot(traits: readonly [number, number], kind: DriftKind, rng: Rng): 0 | 1;
export interface DriftChange { petId: PetId; from: number; to: number }
export function settleDrift(entry: PetEntry, coopId: CoopId): { entry: PetEntry; change: DriftChange | null };
// core/coop.ts
export type CoopEvent = … | { type: 'drifted'; petId: PetId; from: number; to: number };
```

**`settleDrift` (pinned, because two copies must agree on the rules):**
1. If the pet is a baby, return it unchanged. If it's an adult without `life.drift`, set `freshDrift(pet.coopAgeMs)` and return with no change.
2. `closed = floor((coopAgeMs − windowStart) / driftWindowMs)`. If it's 0, return unchanged.
3. For `i` in `0 .. min(closed, driftMaxWindows) − 1`:
   - `idx = floor(windowStart / driftWindowMs)`.
   - `n = min(neglectMs, driftWindowMs)`, then `neglectMs −= n`. `p = i === 0 ? pampers : 0`.
   - The day is **neglected** if `n ≥ driftNeglectMs`, **pampered** if `n === 0 && p ≥ driftPampersPerDay`, and steady otherwise. Neglected: `neglectDays += 1` and `pamperDays = 0`. Pampered: the reverse. Steady: both 0.
   - `end = windowStart + driftWindowMs`. The pet is cooled down if `lastDriftAt === undefined || end − lastDriftAt ≥ driftCooldownMs`.
   - Take `kind = 'aloof'` when `neglectDays ≥ driftStreakDays`, or `'clingy'` when `pamperDays ≥ driftStreakDays`. If cooled down, and the pet doesn't already hold `DRIFT_TRAITS[kind].id`:
     - `rng = createRng(hash32('drift', hexToBytes(pet.id), hexToBytes(coopId), idx))`;
     - if `rng.chance(driftChance)`, put the trait in `driftSlot(traits, kind, rng)`, set `lastDriftAt = end`, set both streaks to 0, and record the change.
   - `windowStart = end`, `pampers = 0`.
4. If `closed > driftMaxWindows`, set `windowStart += (closed − driftMaxWindows) × driftWindowMs`. Finally, `neglectMs = min(neglectMs, coopAgeMs − windowStart)`.
5. Return at most one change. The cooldown makes a second change impossible inside a single settle, and a test pins that.

**`driftSlot`:** for each key in `DRIFT_TRAITS[kind].replaces`, in order, return the first slot whose trait has that key. If none does, return `rng.int(2)`.

**Hooks:**
- **`decay`:** after working out `zero`, set `life = noteNeglect(life, zero × 3_600_000)`. Leave careScore exactly as it is.
- **`applyCare`:** on the `changed` path, when `served` is `'hunger'` or `'fun'`, set `life = notePamper(life, before[served], now)`.
- **`tick`:** straight after growing each pet, run `settleDrift(entry, coop.coopId)` and push `drifted` events in pet-ID order.

- [ ] **Step 1: Write the failing tests** in `drift.test.ts`. Build entries by hand: an adult with traits `[brave, cuddly]` and a fixed id, and `coopId` `'c0ffee01'`.
  - `a baby gets no record`, and `an adult without a record gets a fresh one at its coopAgeMs, with no change`.
  - `noteNeglect adds ms, and does nothing without a record`.
  - `notePamper counts at 80 or above, at most every 30 min`: 79 → 0; 80 → 1; 80 again 29 min later → 1; 31 min later → 2.
  - `one neglected day starts a streak but never drifts`, over 200 coop IDs.
  - `two neglected days drift to aloof in about half of coops`: 1,000 coop IDs, rate 0.45–0.55. Every drift turns `cuddly` into `aloof` (slot 1) and sets `lastDriftAt`.
  - `two pampered days drift to clingy, replacing brave`. A day with 8 pampers and 1 ms of neglect is steady.
  - `driftSlot prefers the listed traits, else uses rng`: `[clingy, brave]` for aloof → 0; `[greedy, lazy]` → `rng.int(2)`.
  - `pampering an aloof pet makes it clingy, and neglecting a clingy pet makes it aloof; never both`. Over 500 random drift sequences, no pet ever holds 21 and 22 together.
  - `a pet already aloof does not roll for aloof`.
  - `the cooldown blocks a second drift for 72 h of Coop time`.
  - `a 60 h gap with empty needs closes 2 neglected days and can drift once`: `neglectMs = 60 h`, and `coopAgeMs` goes from `windowStart` to `+60 h`. Expect `neglectDays` 2 or 0 (0 if it drifted), `windowStart + 48 h`, `neglectMs ≤ 12 h`, and at most one change.
  - `at most 7 days are judged per settle`: a 30-day jump finishes and `windowStart` lands on the last full day.
  - `settleDrift is deterministic for the same stored data`: the same input twice gives deep-equal output.
  - `two copies with the same care grow apart`: the same pet and record in coops `'c0ffee01'` and `'0badf00d'`, through 10 pampered-then-neglected cycles. Over the first 20 pet IDs, at least one pair ends with different traits, and each run is repeatable.
- [ ] **Step 2: Write the failing tests** in the existing files:
  - `needs.test.ts`: `an adult with a record collects neglect ms exactly`. Hunger reaches 0 after 10 h; a 15 h advance gives `neglectMs` ≈ 5 h (±1 ms), even when split into 3,600 advances of 15 s. `careScore` behaves exactly as before.
  - `care.test.ts`: `feeding at hunger 85 counts a pamper; at 40 it doesn't`; `rest never counts`; `a baby gets no record`.
  - `coop.test.ts`: `days with empty bowls can make an adult aloof`. Take a grown adult and give it one pat every 24 h and nothing else. That's care, so it never runs away, but Fun is back at 0 within 2 h, so each later Coop day is neglected. Search coop seeds for one where it drifts, and assert the `drifted` event with `to: 21`. Also: `a Meadow adult never drifts`, and `growing up creates the record on the same tick`.
- [ ] **Step 3:** Run `npx vitest run src/core`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS, including `spar.v1.json`, `sharecodes.v1.json` and `save.v1.json`.
- [ ] **Step 6:** Commit: `feat(core): care history and trait drift to aloof or clingy`

---

### Task 3: Aloof and Clingy effects in play, expeditions and speech

**Files:**
- Modify: `src/data/tuning.ts` (`PLAY_TRAIT_EFFECTS`, `EXP_TRAIT_EFFECTS`), `src/data/stories.ts` (`ASIDES` gains two keys; the doc comment says "one line per trait"), `src/core/speech.ts` (`TRAIT_LINES`), `src/core/speech.test.ts`, `src/core/expedition.test.ts`, `src/core/games/common.test.ts`, `src/data/play.test.ts`

**Interfaces:**
- Consumes: `playEffects`, the trip resolution in `src/core/expedition.ts` (code unchanged; it reads `EXP_TRAIT_EFFECTS` and `ASIDES`), `say`.
- Produces:

```ts
PLAY_TRAIT_EFFECTS.aloof  = { giveUpChance: 0.2, funBonus: -5 };
PLAY_TRAIT_EFFECTS.clingy = { funBonus: 10 };
EXP_TRAIT_EFFECTS.aloof   = { statBonus: { stat: 'charm', amount: -10 } };
EXP_TRAIT_EFFECTS.clingy  = { fewerEncounters: true };
ASIDES.aloof  = '{name} wandered off alone and pretended not to care.';
ASIDES.clingy = '{name} kept looking back towards home the whole way.';
// speech.ts
const TRAIT_LINES: Record<string, readonly string[]>;
//   aloof:  ['Oh. You again.', 'I was fine on my own, thanks.', '{name} is busy. Being busy.']
//   clingy: ["Don't go anywhere, okay?", 'Stay a bit longer? Please?', '{name} missed you. So much.']
```

**`say` rule:** only for `greet` or `idle`, and only when the pet holds a trait in `TRAIT_LINES`. In that case draw `rng.chance(0.3)` first; on success, pick from that trait's lines (the first such trait in `genes.traits` order). Otherwise, fall through to the existing quirk and `LINES` logic. A pet without those traits makes exactly the same rng draws as before.

- [ ] **Step 1: Write the failing tests:**
  - `play.test.ts`: `aloof and clingy have play effects`, and every key of `PLAY_TRAIT_EFFECTS` and `EXP_TRAIT_EFFECTS` is a trait key.
  - `common.test.ts`: `playEffects for aloof + lazy` → chance 0.5, funBonus −5; for `clingy + playful` → funBonus 20.
  - `expedition.test.ts`: `a clingy pet has one encounter fewer`; `an aloof pet's Charm checks are 10 lower`; `an aloof pet's aside uses the aloof line`. Expeditions of pets without those traits keep their existing expected outputs.
  - `speech.test.ts`: `an aloof pet sometimes greets with an aloof line, in its speech style`; `a pet without drift traits says exactly what it said before` (the existing tests are unchanged and pass, plus a 50-seed snapshot taken from `say` **before** the change, committed inline in the test as the expected strings).
- [ ] **Step 2:** Run `npx vitest run src/data src/core`. Expected: FAIL.
- [ ] **Step 3:** Implement. Don't touch `src/data/spar.ts` or `src/core/spar.ts`.
- [ ] **Step 4:** Run `npm test && npm run typecheck`, then `git diff --exit-code -- src/data/spar.ts src/core/spar.ts src/data/traits.ts`. Expected: PASS and exit 0.
- [ ] **Step 5:** Commit: `feat(data): aloof and clingy in play, expeditions and speech`

---

### Task 4: Save validation, M4 fixtures and v0.1.0 compat for adults and drifted traits

**Files:**
- Modify: `src/store/save.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts`, `src/core/spar.test.ts`, `src/core/sharecode.test.ts`, `scripts/make-fixtures.ts`, `scripts/compat-v010.sh`
- Create: `tests/fixtures/save.m4.json`, `tests/fixtures/sharecodes.m4.json`, `tests/fixtures/spar.m4.json` (all generated), `tests/compat/v010-reads-m4.compat.ts`

**Interfaces:**
- Consumes: `DriftRecord` (Task 2), `growUp` and `tick` (Task 1), `sparKit()` in `make-fixtures.ts`.
- Produces:
  - `migrate(raw)` accepts `life.drift` and leaves it absent when absent.
  - `sharecodes.m4.json`: `{ code: string; payload: SharePayload }[]`.
  - `spar.m4.json`: `SparFixture[]` (the same shape as `spar.v1.json`).
  - `save.m4.json`: a `SaveFile`.

**Validation:**
- `isNonNeg = (v) => isTime(v) && v >= 0`.
- `isDrift(x)` = `isObject(x) && isNonNeg(x.windowStart) && isNonNeg(x.neglectMs) && isCount(x.pampers) && isCount(x.neglectDays) && isCount(x.pamperDays) && isOptTime(x.lastPamperAt) && (x.lastDriftAt === undefined || isNonNeg(x.lastDriftAt))`.
- `isLife` adds `(l.drift === undefined || isDrift(l.drift))`.

**Fixtures (species 1–6 only, fixed `testEnv` seeds and times):**
- **`sharecodes.m4.json`:** at least 4 entries:
  - a copy of an adult fox with traits `[aloof, brave]`;
  - a copy of an adult owl with `[clingy, curious]` and stats at 50;
  - an egg code from an adult axolotl with `[aloof, greedy]`;
  - a copy of an adult slime with a lineage of 2.

  Each is encoded, then decoded back as in `shareCodesV1`.
- **`spar.m4.json`:** 3 fights:
  - aloof adult vs clingy adult;
  - an aloof adult vs a v1-style baby;
  - a clingy adult rematch with the same pets and a new nonce.

  Each uses `sparKit().fight`.
- **`save.m4.json`:** grown the real way, by `tick` with feeds every 12 h, until two pets are Adults.
  - Pet a: then set its traits to include aloof, with a `drift` record that has `lastDriftAt` set.
  - Pet b: Clingy, with a record whose `pamperDays: 1`.
  - Pet c: left a Baby with no record.

  Built and checked like `saveM3()`.

- [ ] **Step 1: Write the failing tests:**
  - `save.test.ts`:
    - `the M4 save fixture loads unchanged`: `migrate(m4)` deep-equals `m4`.
    - New rows in the `migrate validates every field` table, built from `save.m4.json`: `drift windowStart -1`, `drift neglectMs NaN`, `drift pampers 1.5`, `drift neglectDays 'x'`, `drift lastDriftAt -5`, `drift is an array`. Each throws `SaveError('invalid')`.
    - The v1, M2 and M3 fixture tests are unchanged and pass.
  - `backup.test.ts`: `an M4 backup round-trips`.
  - `sharecode.test.ts`: `sharecodes.m4.json decodes to its payloads`, and `an aloof adult round-trips`.
  - `spar.test.ts`:
    - `spar.m4.json replays identically`, in the same shape as the v1 golden test;
    - `stage never changes a v1 fight`: for every `spar.v1.json` fight, flipping both pets' `stage` (re-encoded) gives a deep-equal result apart from the `a`/`b` pet snapshots.
- [ ] **Step 2:** Run `npx vitest run src/store src/core/spar src/core/sharecode`. Expected: FAIL.
- [ ] **Step 3:** Implement `isDrift`. Add `shareCodesM4()`, `sparM4()` and `saveM4()` to `make-fixtures.ts`, written with `writeFixture`, then run `npm run fixtures`. Then check:
  - `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` exits 0;
  - `git diff --exit-code HEAD -- tests/fixtures/*.m2.json tests/fixtures/save.m3.json` exits 0. If the M2 or M3 generators now produce different files (for example because `tick` grows a pet), fix the generator input (fewer hours) rather than accept the diff.
- [ ] **Step 4:** Write `tests/compat/v010-reads-m4.compat.ts`:
  - `v0.1.0 decodes M4 codes exactly`: for each `sharecodes.m4.json` entry, `decodeShareCode(code)` is `{ ok: true, payload }` with the payload deep-equal to the fixture's. That includes `stage: 'adult'` and trait IDs 21 and 22.
  - `v0.1.0 replays M4 spars identically`: decode both codes with `decodeAnyCode` and run `simulateSpar`; without `a` and `b`, it deep-equals `result`.
  - `v0.1.0 restores an M4 save`: `migrate(saveM4)` doesn't throw, and every pet's `stage`, `genes.traits` and `stats` deep-equal the fixture's.

  In `scripts/compat-v010.sh`, also copy `sharecodes.m4.json`, `spar.m4.json` and `save.m4.json`, and update the header comment to mention adults and drifted traits. Run `bash scripts/compat-v010.sh`. Expected: PASS for all three compat files.
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(store): validate drift records; M4 fixtures readable by v0.1.0`

---

### Task 5: Adult sprite pipeline, renderer, and adult art for fox, owl, axolotl and baby dragon

**Files:**
- Create: `art/sprites/adult/fox.txt`, `owl.txt`, `axolotl.txt`, `dragon.txt`; `public/sprites/fox-adult.png`, `owl-adult.png`, `axolotl-adult.png`, `dragon-adult.png` (built)
- Modify: `scripts/build-sprites.mjs`, `src/render/sprites.ts`, `src/render/petRenderer.ts`, `src/render/art.test.ts`, `src/render/sprites.test.ts`, `src/ui/dev/SpriteGallery.tsx`

**Interfaces:**
- Consumes: `loadSpriteSheet`, `paintFrame`, `poseFor`, `OVERLAY_HOME`, `SPECIES`.
- Produces:

```ts
// sprites.ts
export const ADULT_SIZE = 24;
export type AdultMaskKey = 'pattern1' | 'pattern2' | 'pattern3';
export const ADULT_FRAME_ORDER: readonly (FrameKey | AdultMaskKey)[];   // [...FRAME_ORDER, 'pattern1', 'pattern2', 'pattern3']
export function maskPixels(sprite: IndexedSprite, frame: number): [number, number][];  // every non-transparent [x, y]
// petRenderer.ts
export const ADULT_OVERLAY_SCALE = 1.5;
export function spriteSize(pet: Pet, base: number): number;   // (stage adult ? 24 : 16) × sizeScale(size, base)
export function hasAdultArt(speciesKey: string): boolean;     // the adult sheet loaded
// drawPet / drawPetStill: unchanged signatures. An adult uses `<key>-adult` and the pattern mask frame for its patternId
// (patternId 0 → none); it falls back to the baby frame when hasAdultArt is false. Cache key: `${key}:${stage}:${frame}:${form}:${pattern}`.
// Overlay offsets for adults: Math.round(offset × ADULT_OVERLAY_SCALE) art pixels.
```

**Pipeline (`build-sprites.mjs`):**
- `ADULT_FRAMES = [...PET_FRAMES, 'pattern1', 'pattern2', 'pattern3']`, at size 24.
- `parseGrid` takes the art directory as a parameter. Every `art/sprites/adult/<key>.txt` is written to `public/sprites/<key>-adult.png` (216×24) in role key colours.
- Mask frames may contain only `.` and `7` (an error names the file and line).
- `preloadSprites` loads `/sprites/<key>-adult.png` at 24×24 for every species. A failed load is caught, and the species just has no adult art.

**Art direction (for every adult task):**
- **Each species:**
  - Same species, same 8 roles, read as the grown-up version of its Baby: a smaller head-to-body ratio, legs or limbs visible, and a fuller signature feature.
  - Plum outline (role 1) all round, never black.
  - Eyes (role 5) and shine (role 6) placed so the blink frame only changes the eyes.
  - Feet on row 23 or 22, centred.
- **Frames:**
  - Draw `idle0` first.
  - `idle1` is `idle0` with the eyes closed.
  - `eat` has the mouth open and the head down 1 px.
  - `sleep` is curled lower, with closed eyes.
  - `happy` has `^ ^` eyes and is raised 1 px.
  - `sad` has drooped ears or head and down-turned eyes.
- **Masks:** `patternN` marks the same body part as the Baby's pattern N (`species.ts`: fox socks on the feet, blaze on the face, tips and spots on the ears and flanks). Every mask pixel sits on an opaque `idle0` pixel.
- **This task:**
  - fox: a big brush tail and taller ears;
  - owl: ear tufts and folded wings with feather rows;
  - axolotl: longer frilled gills and a visible tail;
  - baby dragon (grown): open wings, two small horns and a belly plate.

- [ ] **Step 1: Write the failing tests:**
  - `art.test.ts`, with `const ADULT_DONE = ['fox', 'owl', 'axolotl', 'dragon']` (extended by Tasks 6 and 7):
    - `each finished adult sheet is 216×24 and uses only role key colours`;
    - `adult frames are non-empty and idle0 differs from the baby's idle0 scaled`. This is a sanity check that it's drawn, not upscaled: the adult `idle0` must not equal a nearest-neighbour 1.5× of the baby;
    - `each adult mask matches a pattern and sits on idle0`: for patterns 1..3, the mask is non-empty and every pixel lies on an opaque `idle0` pixel;
    - `masks hold only the pattern role`;
    - `the eyes change between idle0 and idle1, and nothing else does`.
  - `sprites.test.ts`: `spriteSize`: a baby normal at base 2 → 32; an adult normal at base 2 → 48; an adult chonky at base 3 → 96; an adult small at base 0 → 24. `maskPixels` on a hand-built 2×2 sprite.
- [ ] **Step 2:** Run `npx vitest run src/render`. Expected: FAIL.
- [ ] **Step 3:** Extend the pipeline and renderer, draw the four grids, and run `npm run sprites`.
- [ ] **Step 4:** Add an "Adults" section to the dev gallery. For every species with adult art, show each frame at 4× in every form, Baby and Adult side by side. Screenshot it at 390×844 to `.superpowers/shots/m4-adults-1.png` and Read it. Iterate until each adult is clearly the grown-up of its Baby, reads well at 2×, and every form looks right (rare forms included).
- [ ] **Step 5:** Run `npm test && npm run typecheck && npm run build`. Expected: PASS, and `check-dist` reports no external origins.
- [ ] **Step 6:** Commit: `feat(art): adult sprite pipeline and adult fox, owl, axolotl and dragon`

---

### Task 6: Adult art for slime, mossling, red panda and hedgehog

**Files:**
- Create: `art/sprites/adult/slime.txt`, `mossling.txt`, `red-panda.txt`, `hedgehog.txt` and their built PNGs
- Modify: `src/render/art.test.ts` (`ADULT_DONE` gains the four keys)

**Interfaces:**
- Consumes: Task 5's pipeline and art direction. No code changes.
- Produces: four `public/sprites/<key>-adult.png` sheets.

**This task:**
- slime: bigger and wobblier, with a drip crown and a visible core;
- mossling: an original moss creature grown taller, with a sapling sprout and a flower on its back;
- red panda: a ringed bushy tail, a face mask and an upright stance;
- hedgehog: a fuller spine coat, a snout and little feet.

- [ ] **Step 1:** Add the four keys to `ADULT_DONE`. Run `npx vitest run src/render/art`. Expected: FAIL (the sheets are missing).
- [ ] **Step 2:** Draw the grids and run `npm run sprites`.
- [ ] **Step 3:** Screenshot the gallery to `.superpowers/shots/m4-adults-2.png`, Read it, and iterate as in Task 5.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): adult slime, mossling, red panda and hedgehog`

---

### Task 7: Adult art for penguin, phoenix, jackalope and griffin

**Files:**
- Create: `art/sprites/adult/penguin.txt`, `phoenix.txt`, `jackalope.txt`, `griffin.txt` and their built PNGs
- Modify: `src/render/art.test.ts` (replace `ADULT_DONE` with `SPECIES.map(s => s.key)`, so every species must have adult art)

**Interfaces:**
- Consumes: Task 5's pipeline and art direction.
- Produces: all 12 adult sheets. `hasAdultArt` is true for every species.

**This task:**
- penguin: taller, with a crest, flippers and a bib;
- phoenix: long tail plumes and a flame crest;
- jackalope: full antlers and long ears;
- griffin: spread wings, a mane, and talons on its front feet.

- [ ] **Step 1:** Switch `ADULT_DONE` to every species. Run `npx vitest run src/render/art`. Expected: FAIL.
- [ ] **Step 2:** Draw the grids and run `npm run sprites`.
- [ ] **Step 3:** Screenshot the full Adults gallery (all 12 species) to `.superpowers/shots/m4-adults-3.png`, Read it, and check that the 12 adults look like one family of art in the Cozy palette.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): adult penguin, phoenix, jackalope and griffin`

---

### Task 8: Adults fit every screen

**Files:**
- Create: `src/ui/layout.ts`, `src/ui/layout.test.ts`
- Modify: `src/ui/components/Scene.tsx`, `src/ui/screens/PetScreen.tsx`, `src/ui/screens/MeadowScreen.tsx`, `src/ui/components/PetPreviewCard.tsx`, `src/ui/components/SparFight.tsx`, `src/ui/components/SparResultCard.tsx`, `src/ui/games/SnackCatchGame.tsx`, `src/ui/games/HopGame.tsx`, `src/ui/theme.css` (if any CSS aspect ratios are pinned)

**Interfaces:**
- Consumes: `spriteSize`, `sizeScale` (Task 5).
- Produces:

```ts
// layout.ts: the single source of each pet canvas's geometry
export interface PetCanvas { w: number; h: number; ground: number; base: number; fit: boolean }
export const PET_CANVASES: Record<'scene' | 'pet' | 'meadow' | 'preview' | 'sparFight' | 'sparResult', PetCanvas>;
export function fitBase(pet: Pet, base: number, maxPx: number): number;   // largest b ≤ base with spriteSize(pet, b) ≤ maxPx, min 0
```

**Pinned geometry:**
- `scene`: `{ w: 144, h: 100, ground: 78, base: 2, fit: false }`. Was h 84, ground 62. Eggs, notes and the signpost keep their offsets from `ground`.
- `pet`: `{ w: 120, h: 114, ground: 100, base: 3, fit: false }`. Was h 90, ground 76.
- `meadow`: `{ w: 72, h: 72, ground: 72, base: 2, fit: false }`. Was a 64 box at base 3.
- `preview`: `{ w: 96, h: 96, ground: 96, base: 3, fit: false }`. Was 64×64 at base 3. The pet is drawn bottom-centred.
- `sparFight`: `{ w: 144, h: 84, ground: 64, base: 2, fit: true }`. The arena art stays 84 high, so fighters are drawn at `fitBase(pet, 2, 64)`.
- `sparResult`: `{ w: 64, h: 64, ground: 64, base: SCALE, fit: true }`, where `SCALE` is the value now in `SparResultCard.tsx`. The ribbon formula uses `spriteSize` at the fitted base.
- Games keep `PET_BASE = 0` and their hitboxes. The drawn sprite is positioned with `spriteSize(entry.pet, PET_BASE)` (24 px for adults), centred on the hitbox and standing on the ground.
- Each screen replaces its local `W`, `H`, `GROUND`, `BASE` and `SPRITE * sizeScale(...)` with `PET_CANVASES[...]` and `spriteSize`. Tap hit-testing in `Scene` uses `spriteSize`.

- [ ] **Step 1: Write the failing tests** in `layout.test.ts`:
  - `a chonky adult fits every pet canvas`: for each entry, with `b = fit ? fitBase(pet, base, ground) : base`, check `spriteSize(chonkyAdult, b) ≤ ground` and `ground ≤ h`. In `scene`, also check that the 4th pet's baseline (`ground + 4 + 3×4`) minus the sprite stays ≥ 0 and ≤ `h`.
  - `fitBase`: a chonky adult with base 2 and max 64 → 1; a normal baby with base 2 and max 64 → 2; anything with max 0 → 0.
  - `babies look the same as before on the pet page`: `spriteSize(normalBaby, PET_CANVASES.pet.base) === 48`.
- [ ] **Step 2:** Run `npx vitest run src/ui/layout`. Expected: FAIL.
- [ ] **Step 3:** Implement, and update each screen. The existing screen tests must still pass. Where a test asserts canvas size, update it to the pinned value.
- [ ] **Step 4: Visual check** at 390×844. Use a dev coop with a chonky adult, a small adult and a baby (`?dev` seeding as the gallery does, or a fixture restore). Screenshot each of these to `.superpowers/shots/m4-fit-*.png`: the Coop scene with 4 pets, the pet page, the Meadow, a copy preview, a spar fight and a spar result. Read them and iterate until nothing is clipped, babies look as they did in M3, and tap targets are still at least 44 px.
- [ ] **Step 5:** Run `npm test && npm run typecheck && npm run e2e`. Expected: PASS. The existing e2e tests are unaffected by the taller canvases.
- [ ] **Step 6:** Commit: `feat(ui): pet canvases fit 24×24 adults`

---

### Task 9: Growth and drift in the UI, and the offline growth e2e test

**Files:**
- Create: `src/ui/growthText.ts`, `src/ui/growthText.test.ts`, `e2e/growth.spec.ts`
- Modify: `src/ui/screens/CoopScreen.tsx` (event text and sound), `src/ui/screens/CoopScreen.test.tsx`, `src/ui/screens/PetScreen.tsx` (header stage, grows-up hint), `src/ui/screens/PetScreen.test.tsx`, `src/ui/components/TraitCard.tsx` (drift chips), `src/ui/components/PetPreviewCard.tsx` (stage in the sub line), `src/ui/theme.css` (`.chip.drift`), `src/audio/sfx.ts` (`grow`), `src/audio/sfx.test.ts`

**Interfaces:**
- Consumes: Task 1 (`growsUpInMs`, the `grew` event), Task 2 (the `drifted` event, `DRIFT_TRAITS`), `advance`, `now()`, `lastEvents`.
- Produces:

```ts
// growthText.ts
export function stageName(pet: Pet): 'Baby' | 'Adult';
export function growsUpText(ms: number): string;      // 'Grows up in about 3 days.' | 'Grows up in about 1 day.' | 'Grows up in about 5 hours.' | 'Grows up in about 1 hour.'
export function driftText(name: string, to: number): string;  // 21 → '<name> seems a little aloof lately.'; 22 → '<name> has grown clingy.'
export function isDriftTrait(id: number): boolean;    // 21 or 22
// sfx: SfxName gains 'grow'
```

**Copy and behaviour (exact):**
- **`growsUpText(ms)`:** `ms ≥ 86_400_000` → days = `ceil(ms / 86_400_000)`. Otherwise hours = `max(1, ceil(ms / 3_600_000))`. Use the singular for 1.
- **Coop toast:**
  - `grew` → "<name> grew up!"
  - `drifted` → `driftText`
  - Sounds, in priority order: `hatched` → `hatch`, `grew` → `grow`, `ran-away` → `error`, `returned` → `return`, `drifted` → `tap`, otherwise `feed`.
  - `eventText` gets explicit branches for every event type, so nothing falls through to the hatch text.
- **Pet header sub line:** "<Species> · <Size> · <Baby|Adult>". The grows-up hint is a `<p class="hint">` under the needs bars. It shows only for a Baby that is `place: 'coop'` and not run away, and it's worked out from the entry advanced to `now()`.
- **TraitCard:** chips for 21 and 22 get `class="chip drift"` and `aria-label="<Trait>, shaped by care"`. `.chip.drift` has a 1 px dashed border in dusk.
- **PetPreviewCard:** sub line "<Species> · Adult" for adults; Babies keep the species only.
- **sfx `grow`:** 4 rising square-wave notes, about 90 ms each (C5 E5 G5 C6).

- [ ] **Step 1: Write the failing unit tests:**
  - `growthText.test.ts`:
    - `growsUpText` at 72 h → "3 days"; 24 h → "1 day"; 23 h 59 m → "24 hours"; 30 min → "1 hour"; 0 → "1 hour";
    - both `driftText` strings, `stageName`, and `isDriftTrait`.
  - `CoopScreen.test.tsx`, booted through `App` with `testEnv` and fake-indexeddb as the existing tests do:
    - `a pet growing up shows "<name> grew up!"`: seed a coop whose baby has `coopAgeMs` 1 minute short of 72 h, then advance 2 minutes and tick;
    - `two pets growing on one tick are both named`;
    - `a drift event shows the aloof line`: hand-seed a `drifted` event through `lastEvents`.
  - `PetScreen.test.tsx`:
    - `a baby shows "Baby" and "Grows up in about 3 days."`;
    - `an adult shows "Adult" and no hint`;
    - `a Meadow baby shows no hint`;
    - `an aloof chip is labelled "Aloof, shaped by care"`.
  - `sfx.test.ts`: `grow` plays muted and unmuted without throwing.
- [ ] **Step 2: Write the failing e2e test** `e2e/growth.spec.ts`, test `a pet grows up to an Adult offline`:
  1. `freshPage`, then `onboard(page, 'Grow barn')`, and read the name with `petHeader`.
  2. Wait for `navigator.serviceWorker.ready` and a non-empty `caches.keys()`. Add a `requestfailed` listener, then `context.setOffline(true)` and `page.reload()`.
  3. Expect `.pet-card .sub` to contain "Baby" and the text "Grows up in about 3 days.".
  4. `page.clock.fastForward('36:00:00')`. Click **Feed**, then `/^Chow/`, as `care-backup.spec.ts` does. This resets the runaway clock, which would otherwise fire at 72 h, the same moment the pet grows.
  5. Expect "Grows up in about 2 days.".
  6. Go to the Coop with `page.goto('/#/')`. `page.clock.fastForward('36:30:00')`. Expect the toast "<name> grew up!".
  7. Open the pet. Expect `.pet-card .sub` to contain "Adult", and expect no text matching `/Grows up in about/`.
  8. Expect `failed` to be `[]`.
- [ ] **Step 3:** Run `npx vitest run src/ui src/audio && npm run e2e -- growth`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check** at 390×844. Screenshot to `.superpowers/shots/m4-*.png`: the grow toast, a baby's pet page with the hint, an adult's pet page, and a trait card with an Aloof chip. Read them and iterate until they match the Cozy look of the M3 screens.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): growing up and drift toasts, stage label, grows-up hint`

---

### Task 10: Merge M4 into `next`

No deploy, no tag and no version bump. Those are reserved for the single release after M6.

**Files:** none (the branch and PR only).

**Interfaces:**
- Consumes: everything above.
- Produces: `m4-growth` merged into `origin/next` through a PR whose CI `test` job passed, including e2e (with `growth.spec.ts`) and `scripts/compat-v010.sh`.

- [ ] **Step 1: Branch check:**
  - `git branch --show-current` prints `m4-growth`.
  - `git fetch origin && git merge-base --is-ancestor origin/next HEAD` exits 0.
  - If the branch is missing or not based on `next`, stop and report back. The controller creates it from `next`; don't create it yourself.
- [ ] **Step 2: Freeze check:**
  - `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` must exit 0.
  - `git diff --exit-code origin/next -- tests/fixtures/content-ids.v1.json src/data/traits.ts src/data/spar.ts src/core/spar.ts` must exit 0.
  - `git diff --exit-code origin/next -- tests/fixtures/*.m2.json tests/fixtures/save.m3.json` must exit 0.
  - In `git diff origin/next -- src/core/sharecode.ts`, the encode and decode bodies must be unchanged. Expect no diff at all.
  - `grep -n "SAVE_SCHEMA = 1" src/store/save.ts` and `grep -n '"version": "0.1.0"' package.json` must both match.
- [ ] **Step 3: Full local run:** `npm ci && npm run typecheck && npm test && bash scripts/compat-v010.sh && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 4: Push the branch:** `git push -u origin m4-growth`.
- [ ] **Step 5: Open the PR:**
  - Run `gh pr create --base next --head m4-growth --title "M4: growth to Adult and trait drift"`.
  - Body:
    - a summary of each task;
    - the "Calls made in this plan" table;
    - the freeze-check output from Step 2;
    - the note "Live v0.1.0 pets past 72 h of Coop time grow up on first load";
    - the line "Not deployed: merges into `next`; the release is after M6";
    - and the attribution line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6: Confirm CI:** run `gh pr checks --watch`. The `test` job must pass, including `npm run e2e` and the compat step. The `deploy` job must not run. On failure, fix it on the branch, push, and watch again.
- [ ] **Step 7: Merge into `next`:** run `gh pr merge --merge`. Confirm with `git fetch origin && git log --oneline -1 origin/next`, which shows the merge commit.

---

## Self-review notes (for the executor)

- **Spec coverage:**
  - §5.2 Baby → Adult at about 3 days of Coop time, Meadow excluded → Task 1. "Everything rolled at hatch carries through": growth changes only `stage` and the bounded stat bonus.
  - §5.4 layer 6: Aloof from neglect and Clingy from pampering → Task 2; copies growing apart → Task 2 (the coop ID in the seed, local records); effects → Task 3.
  - §5.6 care history feeds drift → Task 2 (`PetLife.drift`).
  - §6.1 time from stored data → Tasks 1 and 2 (`coopAgeMs`, no timers).
  - §7.1 a copy carries its drifted traits → the share code already carries `genes.traits`, proved for v0.1.0 in Task 4.
  - §9 24×24 Adults in the Cozy palette → Tasks 5–8.
  - §11 growth tests and compat fixtures → Tasks 1, 2 and 4. Offline e2e → Task 9. Release cadence → Task 10.
- **Frozen formats:** M4 adds no bytes or fields to any code. The stage bit and trait IDs 21 and 22 exist in v1, and v0.1.0 accepts them: `knowsContent` checks `TRAITS`, which held 21 and 22 at v0.1.0, and `isPet` accepts `'adult'`. `spar.v1.json` already holds an adult fighter, and the v1 sim never reads `stage`. Task 4 proves all of this against the real v0.1.0 checkout.
- **Known trade-offs:**
  - A v0.1.0 app shows a received Adult with its Baby art, because v0.1.0 has no adult sheets. Its data is intact, and it shows correctly once that friend updates.
  - `careScore` keeps its per-call floor and is not used by drift (see the Calls table). Fixing it would need a carried remainder field, which isn't worth it while drift has its own record.
