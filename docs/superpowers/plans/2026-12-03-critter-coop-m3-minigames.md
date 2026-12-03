# Critter Coop: Milestone 3 (Mini-games and Stat Training) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Play button opens a game picker with three mini-games: Snack Catch (trains Speed), Hop (trains Brawn) and Match (trains Wits). Petting and friend or rival spars train Charm. Personality shows in play, and training has caps and daily limits. Live v0.1.0 pets, saves and codes must keep working unchanged.

**Architecture:**
- Each game's rules live in a pure module under `src/core/games/`. The whole spawn schedule (or the card deal) is generated from a seed when the game starts, so `step` functions are pure: `(state, dtMs, input) → state`. They have no rng inside, no canvas, no DOM and no clock.
- `src/core/playOps.ts` turns a finished game into one coop operation, `finishGame`. It applies Fun, Energy and Hunger, the stat gain within the caps, and the favourite and personality bonuses. A per-session id makes a repeated finish a no-op. `src/core/training.ts` holds the shared stat and allowance helpers, which pat and spar also use for Charm.
- `src/ui/games/` is a thin layer. It holds a shared `GameShell` (start, pause, quit, HUD, result card, loop), plus one component per game that maps keys and pointer input onto the core `step`. Snack Catch and Hop draw to a `PixelCanvas`. Match is a grid of real `<button>`s, so it works with keyboard and screen readers.
- No game state is saved. Only the result of a finished game reaches the coop, through `runOp(finishGame)`.

**Tech Stack:** unchanged from M2. TypeScript (strict), Vite, Preact + `@preact/signals`, Vitest + Testing Library + fake-indexeddb, Playwright (with `page.clock`), the `pngjs` sprite pipeline. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-design.md`: §5.8 (mini-games), §5.4 layers 2 and 4 (stats, favourite mini-game), §5.5 (Play), §5.1 (no play in the Meadow), §9 (reduced motion, tap targets). Also `docs/superpowers/specs/2026-12-02-critter-coop-sparring-design.md` (the sim reads only the pets passed in) and the M1 and M2 plans, whose Global Constraints still bind.

**Scope of this plan (M3):**
- **In:** the three games, the picker, stat training and its caps, Charm from pat and social spars, personality in play, keyboard, touch and mouse controls, reduced motion, pause and quit, and an offline e2e test.
- **Out:** growth and drift (M4), combining (M5), and the Journal and Bag (M6). No new foods, trinkets or content-table rows.
- **Release cadence (owner, 2026-12-03):** M2 to M6 are built first and released once, after M6. M3 is built on the branch `m3-minigames`, which the controller creates from `next`, and it ends by merging into `next` through a PR. M3 does **not** merge to `main`, deploy, tag or bump `package.json` (it stays `0.1.0`).

## Calls made in this plan

The spec leaves these open as "(call)" or as "left to the builder". Every number lives in `src/data/tuning.ts` (`TUNING`, `GAME_TUNING`, `SNACK_RULES`, `HOP_RULES`, `MATCH_RULES`, `PLAY_TRAIT_EFFECTS`), so the owner can override it.

| Call | Value |
|---|---|
| Game IDs | They reuse the frozen `GAMES` rows exactly: 1 `snack-catch` Snack Catch → Speed · 2 `hop` Hop → Brawn · 3 `match` Match → Wits. No rows are added. `genes.favGame` already points at these IDs. |
| The old ball | Stays as **"Toss the ball"** on the picker: a quick, skill-free option with the same effect as today (`carePet('ball')`). It trains nothing. |
| Who can play | `canPlay` = `readiness(entry, now, playMinEnergy = 15)`, giving the refusals `no-pet`, `in-meadow`, `ran-away`, `away`, `asleep` and `tired`. It's checked when a game starts. At the finish, `finishGame` re-checks only the place and status (minEnergy 0), so a pet that tires mid-game still gets its result. |
| Lengths | Snack Catch 30 s · Hop 40 s, or until 3 bumps · Match 90 s, or until all 6 pairs are found. |
| Score tiers | `[tier1, tier2]`: Snack Catch `[12, 22]` · Hop `[10, 20]` · Match `[60, 64]` (all pairs found, and with at most 8 misses). |
| Effect of one finished game | Fun +`20 + 5×tier` · Energy −12 · Hunger −6. It counts as care (`lastCareAt`, and `careScore` +1 if Fun was below 50). |
| Favourite game | +15 Fun more, a "Favourite" badge on the picker, a line on the result card, and a "Fave game" row on the trait card. |
| Stat gain | Score 0 → 0 points. Otherwise `1 + tier` (1–3) points to the game's stat. |
| Anti-grind | At most **6** game stat points per pet per day, shared across the three games. At most **2** Charm per pet per day, from pats and social spars. Training never raises a stat above **75**. It never lowers a stat, so rolled stats are untouched and none starts above 40. A day is `dayIndex(now)` (UTC). A backward clock never grants a fresh allowance. |
| Charm | +1 when a pat counts (outside the 10-minute pat cooldown, and Fun changed). +1 for each applied **friend or rival** spar. Practice spars and replays give nothing. |
| Personality in play | Lazy has a 0.5 chance, and Sleepy 0.3, to give up at a seeded point 50–80% of the way through; the result keeps the score so far. Playful +10 Fun. Grumpy −10 Fun. Energetic halves the Energy cost. Two traits combine: the highest give-up chance, summed Fun bonuses, and multiplied Energy costs. |
| Quit | Quitting mid-game applies **nothing**: no Fun, no cost, no training. |
| Frame gaps | Core steps clamp `dtMs` to 0..100 and sub-step in slices of 20 ms or less, so results don't depend on the frame rate. A hidden tab pauses the game. |
| Accessibility | All three games play with the keyboard alone. Match is a grid of DOM buttons whose labels name the face once it's turned over. With `prefers-reduced-motion`: no shake, sparkles, card-flip animation or pet bob. The rules stay the same. Every game waits for **Start** and has **Pause** and **Quit**. |
| Game state | Never saved. Leaving the screen mid-game is the same as Quit. |

## Global Constraints

- Every M1 and M2 Global Constraint binds. These carry over verbatim:
  - The address is `https://crittercoop.com/`; hash routing only.
  - No runtime network requests except the app's own static files.
  - 16-colour palette, with plum outlines and never black.
  - `src/core` and `src/data` must not import from `src/ui`, `src/render` or `src/store`, and must not touch `window` or `document`. All time and randomness come through `Env`. Game rules take a `seed` and `dtMs` and never read a clock.
  - All art, names and copy are original.
  - License: PolyForm Noncommercial 1.0.0.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Frozen since v0.1.0 (live):**
  - share code v1, including spar kind 2 and its byte layout;
  - spar sim v1 (`simulateSpar` is not edited; Charm training happens in `applySpar`, after the sim);
  - save schema 1 (`SAVE_SCHEMA` stays `1`);
  - `tests/fixtures/sharecodes.v1.json`, `save.v1.json` and `spar.v1.json` stay **byte-identical** to tag `v0.1.0`;
  - `tests/fixtures/content-ids.v1.json` is append-only, and M3 appends nothing.
- **Stats stay integers in 0..100.** v0.1.0's validator requires `0 ≤ stat ≤ 100`, and share and spar codes pack each stat as a `u8` and reject anything above 100. The training cap of 75 keeps both safe.
- **New save fields are optional.** `PetLife.train` stays absent until it's first used. Present but malformed → `SaveError('invalid')`. v0.1.0's `isLife` ignores unknown keys, so M3 saves stay restorable there (pinned by the compat check in Task 6).
- **Append-only content.** `GAMES` is not changed. Game metadata goes in a new `GAME_INFO` map keyed by the existing keys.
- **Offline.** New PNGs are precached by the existing Workbox glob. `npm run build` (including `check-dist`) must pass.

## Review Focus

1. **The pet changes while a game is running.** For example, another tab sends it on a trip, moves it to the Meadow or puts it to sleep. `finishGame` must refuse with that reason and apply nothing, and the result card must say "<name> isn't here any more." or the matching refusal. Tested in Task 5 (`finishGame refuses an away, meadow or asleep pet`) and Task 8 (the PlayScreen test for an away pet).
2. **The same game finishing twice.** A double click on Done, or the `runOp` stale-write retry re-applying to a reloaded coop, must count the game exactly once. Tested in Task 5 (`the same session twice applies once`, plus a retry onto a coop that already has the session).
3. **A backgrounded tab or a long frame.** Coming back after 10 s must not end the game, teleport snacks or register bumps. Tested in Tasks 2–4 (`a 10 s frame advances at most 100 ms`, `frame-rate independent`) and Task 9 (hidden-tab auto-pause).
4. **Stat bounds over weeks of play.** Stats must never pass 75 through training, never pass 100, never drop, and must stay integers. Trained pets must still encode, spar and restore in v0.1.0. Tested in Task 5 (the cap and allowance tests, and the share and spar round trip of a stat-75 pet) and Task 6 (v0.1.0's `migrate` accepts `save.m3.json`).
5. **The clock moving across midnight, or backwards.** The allowance resets on a new UTC day, and a backward clock never refills it. Tested in Task 5 (`allowance resets next day`, `a backward clock keeps today's use`).

---

### Task 1: Play data, tuning and shared game helpers

**Files:**
- Modify: `src/data/games.ts`, `src/data/index.ts` (exports), `src/data/tuning.ts`
- Create: `src/core/games/common.ts`, `src/core/games/common.test.ts`, `src/data/play.test.ts`

**Interfaces:**
- Consumes: `GAMES`, `TRAITS`, `StatKey` (`src/data/stories.ts`), `createRng`, `hash32`, `newEggId`, `Env`, `Pet`.
- Produces:

```ts
// data/games.ts (GAMES unchanged)
export type GameKey = 'snack-catch' | 'hop' | 'match';
export interface GameInfo { id: number; stat: StatKey; blurb: string }
export const GAME_INFO: Record<GameKey, GameInfo>;
export function gameKeyOf(id: number): GameKey | undefined;
export const SNACK_FACES: readonly string[];   // ['Berry','Fish','Honey','Beetle','Cake','Puff'], face index 0..5
// data/tuning.ts additions
TUNING: playMinEnergy: 15, gameFun: 20, gameTierFun: 5, gameEnergy: 12, gameHunger: 6, favGameFunBonus: 15,
        trainPointsPerDay: 6, charmPerDay: 2, statTrainCap: 75, giveUpFrom: 0.5, giveUpTo: 0.8, gameMaxDtMs: 100, gameSliceMs: 20
export interface GameTuning { durationMs: number; tiers: readonly [number, number] }
export const GAME_TUNING: Record<GameKey, GameTuning>;
export const SNACK_RULES, HOP_RULES, MATCH_RULES;   // values below, `as const`
export interface PlayTraitEffect { giveUpChance?: number; funBonus?: number; energyMul?: number }
export const PLAY_TRAIT_EFFECTS: Record<string, PlayTraitEffect>;   // keyed by trait key
// core/games/common.ts
export type Tier = 0 | 1 | 2;
export interface GameResult { sessionId: string; gameId: number; score: number; gaveUp: boolean }
export function gameTier(gameId: number, score: number): Tier;                    // throws on unknown game
export function giveUpAt(pet: Pet, seed: number, durationMs: number): number | null;
export function playEffects(pet: Pet): Required<PlayTraitEffect>;                 // merged: max chance, summed fun, multiplied energy
export function newSession(env: Env): { sessionId: string; seed: number };        // sessionId = newEggId(env), seed = randomU32 >>> 0
export function clampDt(dtMs: number): number;                                    // NaN or negative → 0, else min(dtMs, gameMaxDtMs)
export function slices(dtMs: number): number[];                                   // clampDt, then split into parts ≤ gameSliceMs summing to it
```

**Pinned values:**
- **`GAME_INFO`:**
  - `snack-catch`: `{ id: 1, stat: 'speed', blurb: 'Catch the falling snacks. Dodge the pebbles.' }`
  - `hop`: `{ id: 2, stat: 'brawn', blurb: 'Hop over logs and rocks.' }`
  - `match`: `{ id: 3, stat: 'wits', blurb: 'Turn over cards and find the pairs.' }`
- **`GAME_TUNING`:** `snack-catch { 30_000, [12, 22] }`, `hop { 40_000, [10, 20] }`, `match { 90_000, [60, 64] }`.
- **`SNACK_RULES`:**
  - `fieldW: 120, fieldH: 96, catchY: 80, petSpeed: 90, catchRadius: 10, minX: 8, maxX: 112`
  - `firstAt: 600, gapStart: 900, gapEnd: 450, fallStart: 40, fallEnd: 70, lastSpawnBeforeEnd: 1500`
  - `pebbleChance: 0.15, pebbleFromMs: 10_000, starChance: 0.05, starPoints: 3, pebblePenalty: 1`
- **`HOP_RULES`:**
  - `fieldW: 120, groundY: 80, petX: 20, petW: 12, petH: 12, gravity: 450, jumpV: 160, jumpBufferMs: 120`
  - `speedStart: 50, speedEnd: 90, firstAt: 1500, gapStart: [1300, 2000], gapEnd: [800, 1300]`
  - `log: { w: 10, h: 8 }, rock: { w: 8, h: 12 }, hearts: 3, invulnMs: 1000`
- **`MATCH_RULES`:** `pairs: 6, cols: 4, rows: 3, missShowMs: 800, pairPoints: 10, perfectBonus: 20, missCost: 2`.
- **`PLAY_TRAIT_EFFECTS`:** `lazy { giveUpChance: 0.5 }`, `sleepy { giveUpChance: 0.3 }`, `playful { funBonus: 10 }`, `grumpy { funBonus: -10 }`, `energetic { energyMul: 0.5 }`.
- **`giveUpAt`:**
  1. `rng = createRng(hash32('give-up', seed))`.
  2. Return `null` unless `rng.chance(playEffects(pet).giveUpChance)`.
  3. Otherwise return `Math.round(durationMs × (giveUpFrom + rng.next() × (giveUpTo − giveUpFrom)))`.

- [ ] **Step 1: Write the failing tests** in `src/data/play.test.ts`:
  - `GAME_INFO matches the frozen GAMES rows`: for each key, `GAMES.find(g => g.id === info.id)?.key === key`, and the stats are speed, brawn and wits.
  - `GAMES and the content-ids fixture are unchanged`: `GAMES` deep-equals the three v0.1.0 rows.
  - `every PLAY_TRAIT_EFFECTS key is a trait key`, and `every game has tuning with tier1 < tier2`.
  - `SNACK_FACES has 6 names`.
- [ ] **Step 2: Write the failing tests** in `src/core/games/common.test.ts`:
  - `gameTier`: `(1, 11) → 0`, `(1, 12) → 1`, `(1, 22) → 2`, `(3, 63) → 1`, `(3, 64) → 2`. Unknown ID 9 throws.
  - `giveUpAt is null for a pet without lazy or sleepy`, over 200 seeds.
  - `a lazy pet gives up in about half of games, between 50% and 80% of the way through`: over 2,000 seeds, the rate is 0.45–0.55 and every value is in `[15_000, 24_000]` for 30 s.
  - `giveUpAt is deterministic for the seed`.
  - `playEffects merges two traits`: lazy+sleepy → chance 0.5; playful+grumpy → funBonus 0; energetic alone → energyMul 0.5; no effects → `{ giveUpChance: 0, funBonus: 0, energyMul: 1 }`.
  - `clampDt`: `-5 → 0`, `NaN → 0`, `16 → 16`, `10_000 → 100`. `slices(100)` sums to 100 with every part ≤ 20.
  - `newSession` gives a 12-hex ID and a u32 seed; two calls differ.
- [ ] **Step 3:** Run `npx vitest run src/data src/core/games`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS, and `content-ids.v1.json` is untouched (`git diff --exit-code -- tests/fixtures/content-ids.v1.json`).
- [ ] **Step 6:** Commit: `feat(data): mini-game info, tuning and shared game helpers`

---

### Task 2: Snack Catch rules (pure)

**Files:**
- Create: `src/core/games/snackCatch.ts`, `src/core/games/snackCatch.test.ts`

**Interfaces:**
- Consumes: `SNACK_RULES`, `GAME_TUNING['snack-catch']`, `createRng`, `slices` (Task 1).
- Produces:

```ts
export type SnackKind = 'snack' | 'star' | 'pebble';
export interface SnackSpawn { at: number; x: number; kind: SnackKind; face: number; speed: number } // face 0..5 for 'snack', 0 otherwise; speed px/s
export interface FallingSnack extends SnackSpawn { y: number }
export interface SnackInput { dir: -1 | 0 | 1; targetX: number | null }  // targetX (pointer) wins over dir
export type SnackEvent = { type: 'catch' | 'star' | 'pebble' | 'miss'; x: number };
export interface SnackState {
  t: number; endAt: number; petX: number; schedule: readonly SnackSpawn[]; next: number; falling: FallingSnack[];
  score: number; caught: number; done: boolean; gaveUp: boolean; events: SnackEvent[];  // events: from the last step only
}
export function snackSchedule(seed: number): SnackSpawn[];
export function newSnackCatch(seed: number, giveUp: number | null): SnackState;  // endAt = min(durationMs, giveUp ?? ∞); petX = fieldW / 2
export function stepSnack(s: SnackState, dtMs: number, input: SnackInput): SnackState;
```

**Rules:**
- **Schedule:** `rng = createRng(seed)`, and the first spawn is at `firstAt`. After each spawn, `at += round(lerp(gapStart, gapEnd, at / durationMs))`. Stop when `at > durationMs − lastSpawnBeforeEnd`.
  - Kind: if `at ≥ pebbleFromMs && rng.chance(pebbleChance)` it's a `pebble`; otherwise `rng.chance(starChance)` gives a `star`; otherwise a `snack` with `face = rng.int(6)`.
  - `x = rng.range(minX, maxX)`. `speed = round(lerp(fallStart, fallEnd, at / durationMs))`.
- **Step:** for each slice of `slices(dtMs)`, while not done:
  1. Move the pet: with `targetX`, move toward it by at most `petSpeed × slice / 1000` without overshooting. Otherwise move by `dir × petSpeed × slice / 1000`. Clamp to `[minX, maxX]`.
  2. Spawn every schedule entry with `at ≤ t` at `y = 0`.
  3. Advance each `y` by `speed × slice / 1000`. A snack that crosses `catchY` in this slice (`prevY < catchY ≤ y`) with `|x − petX| ≤ catchRadius` is caught and removed:
     - snack: +1;
     - star: +`starPoints`;
     - pebble: −`pebblePenalty`, with the score never below 0.
  4. Remove any item with `y > fieldH`. A missed snack or star emits `miss`.
  5. `t += slice`. When `t ≥ endAt`, set `done` and `gaveUp = endAt < durationMs`.
- A done state is returned unchanged, apart from `events: []`.

- [ ] **Step 1: Write the failing tests:**
  - `the schedule is deterministic, ordered and inside the game`: every `at` is in `[600, 28_500]`, ascending; `x` is in `[8, 112]`; there are no pebbles before 10 s.
  - `the schedule gets faster`: the mean gap in the last 10 s is less than in the first 10 s, and the last speed is above the first.
  - `an idle pet scores little`: `dir 0` for 30 s in 16 ms steps, over 20 seeds, gives tier 0 every time (`gameTier(1, score) === 0`).
  - `a good player reaches tier 2`: a bot that sets `targetX` to the x of the lowest non-pebble falling item, over 20 seeds, gives `gameTier === 2` every time.
  - `catching a pebble costs a point but never goes below 0`.
  - `the pet stays in bounds, and targetX does not overshoot`.
  - `the game ends at 30 s, and a give-up ends it early with gaveUp`: `newSnackCatch(seed, 20_000)` is done at t = 20 000 with `gaveUp: true`.
  - `frame-rate independent`: the same bot gives the same score stepping 10 ms and 50 ms.
  - `a 10 s frame advances at most 100 ms`: `stepSnack(s, 10_000, idle).t − s.t === 100`.
  - `a done game does not change`.
- [ ] **Step 2:** Run `npx vitest run src/core/games/snackCatch`. Expected: FAIL.
- [ ] **Step 3:** Implement. If the tier tests can't both hold, tune `SNACK_RULES` (not the thresholds) and note it in the commit.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): Snack Catch rules`

---

### Task 3: Hop rules (pure)

**Files:**
- Create: `src/core/games/hop.ts`, `src/core/games/hop.test.ts`

**Interfaces:**
- Consumes: `HOP_RULES`, `GAME_TUNING.hop`, `createRng`, `slices`.
- Produces:

```ts
export type ObstacleKind = 'log' | 'rock';
export interface Obstacle { at: number; kind: ObstacleKind; speed: number }   // enters at x = fieldW at time `at`
export type HopEvent = { type: 'jump' | 'land' | 'pass' | 'bump' };
export interface HopState {
  t: number; endAt: number; y: number; vy: number;            // y = height above the ground, ≥ 0
  bufferedUntil: number | null; schedule: readonly Obstacle[]; resolved: readonly boolean[];  // passed or bumped
  hearts: number; invulnUntil: number; score: number; done: boolean; gaveUp: boolean; events: HopEvent[];
}
export function hopSchedule(seed: number): Obstacle[];
export function obstacleX(o: Obstacle, t: number): number;    // fieldW − o.speed × (t − o.at) / 1000
export function newHop(seed: number, giveUp: number | null): HopState;
export function stepHop(s: HopState, dtMs: number, pressed: boolean): HopState;   // pressed: a new press since the last step
```

**Rules:**
- **Schedule:** `rng = createRng(seed)`, with the first obstacle at `firstAt`.
  - `kind = rng.chance(0.5) ? 'log' : 'rock'`, and `speed = round(lerp(speedStart, speedEnd, at / durationMs))`.
  - The next `at` adds `rng.range(lerp(gapStart[0], gapEnd[0], f), lerp(gapStart[1], gapEnd[1], f))`, rounded, with `f = at / durationMs`. Stop when `at ≥ durationMs`.
- **Jump:** a press sets `bufferedUntil = t + jumpBufferMs`. On a slice where `y === 0` and `bufferedUntil ≥ t`, set `vy = jumpV`, clear the buffer and emit `jump`. In the air, `vy −= gravity × slice / 1000` and `y = max(0, y + vy × slice / 1000)`. Touching down emits `land`.
- **Collision:**
  - The pet box is `[petX − petW/2, petX + petW/2] × [y, y + petH]`. An obstacle box is `[x, x + w] × [0, h]`.
  - Overlap while `t ≥ invulnUntil` and the obstacle is unresolved: `hearts −1`, `invulnUntil = t + invulnMs`, mark it resolved and emit `bump`.
  - An unresolved obstacle whose right edge is left of the pet box: score +1, mark it resolved and emit `pass`.
- **End:** `done` when `hearts === 0` or `t ≥ endAt`. `gaveUp = t ≥ endAt && endAt < durationMs`.

- [ ] **Step 1: Write the failing tests:**
  - `the schedule is deterministic and ascending, and speeds rise`.
  - `a jump peaks above the tallest obstacle and lands`: a single press gives a max `y` of at least 24 and a return to 0 within 800 ms.
  - `a press just before landing is buffered`: press 100 ms before touch-down, and a new jump starts on landing.
  - `standing still loses 3 hearts and ends early, with tier 0`, over 20 seeds.
  - `a good player reaches tier 2`: a bot that presses when the next unresolved obstacle's `obstacleX − (petX + petW/2)` is in `[6, 14]` gets `gameTier(2, score) === 2` over 20 seeds.
  - `a bump gives invulnerability`: two overlapping obstacles within 1 s cost only 1 heart.
  - `give-up ends early with gaveUp`, `frame-rate independent` (10 ms vs 50 ms), `a 10 s frame advances at most 100 ms`, and `a done game does not change`.
- [ ] **Step 2:** Run `npx vitest run src/core/games/hop`. Expected: FAIL.
- [ ] **Step 3:** Implement. Tune `HOP_RULES`, not the thresholds, if a tier test fails.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): Hop rules`

---

### Task 4: Match rules (pure)

**Files:**
- Create: `src/core/games/match.ts`, `src/core/games/match.test.ts`

**Interfaces:**
- Consumes: `MATCH_RULES`, `GAME_TUNING.match`, `createRng`, `clampDt`.
- Produces:

```ts
export interface MatchState {
  t: number; endAt: number; faces: readonly number[]; matched: readonly boolean[]; up: readonly number[];
  hideAt: number | null; misses: number; pairs: number; done: boolean; gaveUp: boolean;
}
export type FlipEvent = 'flip' | 'match' | 'miss' | 'ignored';
export function deal(seed: number): number[];                       // 12 entries, faces 0..5 twice each, Fisher–Yates with createRng(seed)
export function newMatch(seed: number, giveUp: number | null): MatchState;
export function flipCard(s: MatchState, i: number): { state: MatchState; event: FlipEvent };
export function stepMatch(s: MatchState, dtMs: number): MatchState;
export function matchScore(s: MatchState): number;                 // pairs × 10 + (pairs === 6 ? max(0, 20 − 2 × misses) : 0)
```

**Rules:**
- **`flipCard`:**
  - It's `ignored` when the game is done, `i` is out of range, the card is matched, or the card is already up.
  - If two mismatched cards are showing (`hideAt !== null`), they turn down first, straight away, and then `i` turns up. Fast players never wait.
  - The second card up of a pair:
    - **Same face:** mark both matched, `pairs +1`, `up = []` and emit `match`. When `pairs === 6`, set `done` (not `gaveUp`).
    - **Different faces:** `misses +1`, `hideAt = t + missShowMs` and emit `miss`.
- **`stepMatch`:** `t += clampDt(dtMs)`. When `hideAt ≤ t`, set `up = []` and `hideAt = null`. When `t ≥ endAt`, set `done`, with `gaveUp = endAt < durationMs`.

- [ ] **Step 1: Write the failing tests:**
  - `deal is deterministic, and holds each face exactly twice`.
  - `matching a pair keeps it up, and a miss shows for 800 ms then hides`.
  - `a third flip during a miss hides the two at once`.
  - `flipping a matched card, an up card or an out-of-range index is ignored`.
  - `finding all 6 pairs ends the game at once`.
  - `score and tier`: 6 pairs with 0 misses → 80 (tier 2); 8 misses → 64 (tier 2); 9 misses → 62 (tier 1); 5 pairs at the time limit → 50 (tier 0).
  - `a perfect-memory bot reaches tier 2 in at least 80% of 50 seeds`. It flips unknown cards in order, remembers faces, and completes a known pair as soon as it can.
  - `the game ends at 90 s, or at give-up with gaveUp`. `a 10 s step advances at most 100 ms`.
- [ ] **Step 2:** Run `npx vitest run src/core/games/match`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): Match rules`

---

### Task 5: Training, Charm and the play operation

**Files:**
- Create: `src/core/day.ts`, `src/core/training.ts`, `src/core/training.test.ts`, `src/core/playOps.ts`, `src/core/playOps.test.ts`
- Modify: `src/core/types.ts`, `src/core/care.ts`, `src/core/care.test.ts`, `src/core/coop.ts` (re-export `dayIndex` from `./day`; pat trains Charm), `src/core/coop.test.ts`, `src/core/sparOps.ts` (import `dayIndex` from `./day`; social spar trains Charm), `src/core/sparOps.test.ts`, `src/core/needs.ts` (doc comment on `readiness` now says "explore, spar or play")

**Interfaces:**
- Consumes: Task 1 (`GAME_INFO`, `gameKeyOf`, `gameTier`, `playEffects`, `GameResult`); `readiness`, `advance`; `Env`; `OpResult`.
- Produces:

```ts
// types.ts additions
export interface TrainRecord { day: number; points: number; charm: number; last?: string }  // last = the last finished session id
// PetLife gains: train?: TrainRecord   (M3; absent until first used)
// day.ts (dayIndex moves here, so training.ts and coop.ts don't import each other)
export function dayIndex(now: number): number;   // coop.ts keeps `export { dayIndex } from './day'`
// training.ts
export function todayRecord(life: PetLife, now: number): TrainRecord;   // a fresh {day: today, points: 0, charm: 0, last} only when today > record.day
export function trainStat(pet: Pet, stat: StatKey, points: number): { pet: Pet; gained: number };  // integer, ≤ statTrainCap, never lowers
export function trainCharm(entry: PetEntry, now: number): { entry: PetEntry; gained: 0 | 1 };     // within charmPerDay and the cap
export function trainingLeft(entry: PetEntry, now: number): number;    // trainPointsPerDay − today's points, ≥ 0
// care.ts
export function playGame(entry: PetEntry, now: number, delta: { fun: number; energy: number; hunger: number }): CareResult;
  // advance, then applyCare served 'fun' with needs + delta (energy and hunger deltas are negative); reaction 'happy'
// playOps.ts
export type PlayRefusal = ActivityRefusal;
export function canPlay(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: PlayRefusal };
export interface PlayOutcome {
  stat: StatKey; points: number; gained: number; limit: 'none' | 'day' | 'cap';
  fun: number;            // actual Fun gained after the clamp
  favourite: boolean; gaveUp: boolean; repeat: boolean; trainingLeft: number;
}
export function finishGame(coop: CoopState, petId: PetId, result: GameResult, env: Env): OpResult<{ outcome: PlayOutcome }>;
  // errors: 'no-pet' | 'in-meadow' | 'ran-away' | 'away' | 'asleep' | 'no-game' | 'bad-result'
```

**`finishGame` rules (in order):**
1. `gameKeyOf(result.gameId)` is unknown → `no-game`. A score that isn't a non-negative integer, or a `sessionId` that isn't 12 lowercase hex → `bad-result`.
2. `entry.life.train?.last === result.sessionId` → `ok` with the coop unchanged and `outcome.repeat: true` (`gained: 0`, `fun: 0`).
3. `readiness(entry, now, 0)` fails → that reason.
4. Compute these values:
   - `tier = gameTier(...)` and `fx = playEffects(pet)`;
   - `fav = pet.genes.favGame === result.gameId`;
   - `funDelta = max(0, gameFun + tier × gameTierFun + (fav ? favGameFunBonus : 0) + fx.funBonus)`;
   - `energyDelta = −round(gameEnergy × fx.energyMul)`, and `hungerDelta = −gameHunger`.
5. `r = playGame(entry, now, {...})`.
6. `points = score === 0 ? 0 : 1 + tier`, and `allowed = min(points, trainingLeft)`. Apply `trainStat(pet, GAME_INFO[key].stat, allowed)`.
   - `limit` is `'day'` if `allowed < points`.
   - Otherwise it's `'cap'` if `gained < allowed`.
   - Otherwise it's `'none'`.
7. Set `life.train = { ...todayRecord(life, now), points: rec.points + gained, last: sessionId }`.

**Charm:**
- **`carePet(…, 'pat', …)`:** when the pat `changed`, apply `trainCharm` to the result.
- **`applySpar`:** for a non-repeat fight in `friend` or `rival` mode, apply `trainCharm` to **my** pet (`myIds[0]`) after `withNeeds`. `practice` gives nothing. `simulateSpar` is untouched.
- **`trainCharm`:**
  - Uses `todayRecord`.
  - If `charm < charmPerDay` and `pet.stats.charm < statTrainCap`, then +1 Charm and `charm +1`.
  - Otherwise nothing changes, apart from writing the record when it was rolled to a new day.
  - It never touches `lastCareAt`.

- [ ] **Step 1: Write the failing tests** in `training.test.ts`:
  - `trainStat adds integer points up to 75 and never lowers`: stat 74 + 3 → 75, gained 1. Stat 80 (hand-set) + 2 → 80, gained 0. Stat 30 + 0 → 30.
  - `todayRecord resets only on a later day`. Day 10 record, `now` on day 11 → fresh, with `last` kept. `now` on day 9 → the day-10 record unchanged (`a backward clock keeps today's use`).
  - `trainCharm gives at most 2 a day`: three calls → +1, +1, +0, and the next day +1 again.
  - `trainingLeft is 6 for a pet without a record`.
- [ ] **Step 2: Write the failing tests** in `playOps.test.ts`, with a hatched-pet coop helper as in `expeditionOps.test.ts`. Fix the pet's traits to two without play effects (for example `brave` and `shy`) and set `favGame` explicitly.
  - `canPlay` returns `in-meadow`, `away`, `ran-away`, `asleep`, and `tired` at energy 14, and `ok` at 15.
  - `a tier-2 Match trains Wits by 3, adds Fun 30, costs 12 Energy and 6 Hunger, and counts as care`: check `stats.wits`, needs, `lastCareAt === now` and `train.points === 3`.
  - `score 0 trains nothing but still gives Fun 20`.
  - `the favourite game adds 15 Fun and sets favourite`.
  - `the daily allowance is 6 points`: three tier-2 games give gains of 3, 3 and 0. The third has `limit: 'day'` and still gives Fun. The next day (`env.advance(24 h)`) gains again (`allowance resets next day`).
  - `the stat cap`: wits 74, then tier 2 → 75 with `limit: 'cap'`.
  - `the same session twice applies once`: the second call has `repeat: true` and the coop deep-equals the first result. Also apply the same result to a **different** coop object that already carries that `train.last`; it is a repeat, so the `runOp` retry is safe.
  - `finishGame refuses an away, meadow or asleep pet, and changes nothing`.
  - `no-game for gameId 9, and bad-result for score -1, 2.5 or a bad sessionId`.
  - `a lazy pet's gave-up result still applies, with gaveUp in the outcome`.
  - `personality`: playful +10 Fun; grumpy −10 Fun; energetic costs 6 Energy.
  - `a stat-75 pet still round-trips share and spar codes`: `encodeShareCode` → `decodeShareCode` deep-equals; `makeSparPayload` doesn't throw.
- [ ] **Step 3: Update the existing tests:**
  - `coop.test.ts`: `a pat that counts gives +1 Charm, a pat in cooldown gives none, and the third pat-day Charm is capped`. Ball play changes no stat.
  - `sparOps.test.ts`: `a friend spar gives my pet +1 Charm`, `practice gives none`, and `a replay gives none`. The `spar.v1.json` golden tests are unchanged and pass.
  - `care.test.ts`: `playGame clamps needs and counts as care`.
- [ ] **Step 4:** Run `npx vitest run src/core`. Expected: FAIL.
- [ ] **Step 5:** Implement.
- [ ] **Step 6:** Run `npm test && npm run typecheck`. Expected: PASS, including the v1 share, spar and save fixtures.
- [ ] **Step 7:** Commit: `feat(core): stat training, Charm from pats and social spars, and finishGame`

---

### Task 6: Save validation, the M3 save fixture and the v0.1.0 restore check

**Files:**
- Modify: `src/store/save.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts`, `scripts/make-fixtures.ts`, `scripts/compat-v010.sh`
- Create: `tests/fixtures/save.m3.json` (generated), `tests/compat/v010-reads-m3-save.compat.ts`

**Interfaces:**
- Consumes: `TrainRecord`, `finishGame`, `carePet` (Task 5).
- Produces:
  - `migrate(raw)` accepts `life.train` and leaves it absent when absent. It adds no default.
  - `save.m3.json` is a `SaveFile`.
  - The compat script runs every `tests/compat/*.compat.ts` inside the v0.1.0 checkout.

**Validation:**
- `isTrain(x)` is `isObject(x) && isCount(x.day) && isCount(x.points) && isCount(x.charm) && (x.last === undefined || isHex12(x.last))`.
- `isLife` adds `(l.train === undefined || isTrain(l.train))`.
- `isStats` is unchanged: v0.1.0 already caps stats at 100.

- [ ] **Step 1: Write the failing tests** in `save.test.ts`:
  - `the M3 save fixture loads unchanged`: `migrate(m3)` deep-equals `m3`.
  - `the v1 and M2 fixtures still load as before`: the existing tests are unchanged and pass.
  - Add rows to the `migrate validates every field` table, built from `save.m3.json`:
    - `train day -1`;
    - `train points 'x'`;
    - `train charm 1.5`;
    - `train last 'zz'`;
    - `train is an array`.

    Each one throws `SaveError` with code `invalid`.
  - In `backup.test.ts`: `an M3 backup round-trips`.
- [ ] **Step 2:** Run `npx vitest run src/store`. Expected: FAIL.
- [ ] **Step 3:** Implement `isTrain`. In `make-fixtures.ts`, add `saveM3()` using fixed `testEnv` seeds and times, with **species 1–6 only**. It builds:
  - one pet with two finished games (`train` set, trained Speed and Wits);
  - one pet with Charm at 75 and a full charm day;
  - one pet with no `train`.

  Write it with `writeFixture('tests/fixtures/save.m3.json', …)` and run `npm run fixtures`. Then `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` must exit 0, and `git diff --exit-code HEAD -- tests/fixtures/*.m2.json` must exit 0.
- [ ] **Step 4:** Write `tests/compat/v010-reads-m3-save.compat.ts`, in the same style as the M2 one:
  - v0.1.0's `migrate(saveM3)` does not throw;
  - every pet's `stats` deep-equals the fixture's.

  Generalise `scripts/compat-v010.sh`:
  - copy `tests/fixtures/{sharecodes,spar}.m2.json` and `save.m3.json`;
  - loop over `tests/compat/*.compat.ts`, writing each to `$tmp/src/compat-<basename>.test.ts` with the existing two `sed` rules. They already map `'../../src/store/save'` to `'./store/save'` and `'../fixtures/'` to `'../tests/fixtures/'`. Replace the single `grep -q` guard with one that checks each written file contains `'./`;
  - run `npx vitest run src/compat-*.test.ts`.

  Run it locally. Expected: PASS.
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(store): validate training records; M3 save fixture restorable in v0.1.0`

---

### Task 7: Game art and sounds

**Files:**
- Create: `art/sprites/games.txt`, `public/sprites/games.png` (built), `src/render/gameArt.ts`
- Modify: `scripts/build-sprites.mjs` (a `SPECIAL.games` entry and `GAME_COLORS`), `src/render/petRenderer.ts` (`preloadSprites` also awaits `preloadGameArt()`), `src/render/art.test.ts`, `src/ui/dev/SpriteGallery.tsx`, `src/audio/sfx.ts`, `src/audio/sfx.test.ts`, `src/ui/theme.css` (a `.game-card-face` class using the sheet)

**Interfaces:**
- Produces:

```ts
export type GameSprite = 'berry' | 'fish' | 'honey' | 'beetle' | 'cake' | 'puff' | 'pebble' | 'star' | 'log' | 'rock' | 'card' | 'heart';
export const GAME_SPRITES: readonly GameSprite[];          // cell order of games.png (192×16); index 0..5 = SNACK_FACES order
export function preloadGameArt(url?: string): Promise<void>;   // default '/sprites/games.png'
export function drawGameSprite(ctx: CanvasRenderingContext2D, key: GameSprite, x: number, y: number, scale: number): void;
export function faceSprite(face: number): GameSprite;      // GAME_SPRITES[face] for 0..5
// sfx: SfxName gains 'catch' | 'jump' | 'bump' | 'flip' | 'win'
```

**Art:**
- 12 cells at 16×16 in `GameSprite` order, with fixed colours like `EXPEDITION_COLORS`: `GAME_COLORS = {1: 0 plum, 2: 5 rose, 3: 7 gold, 4: 11 leaf, 5: 9 teal, 6: 2 cream, 7: 4 orange, 8: 14 dusk}`.
- Six chunky snacks that read clearly apart at 2× (they're Match faces), a grey-dusk pebble, a gold star snack, a log, a rock, a card back (plum-bordered, with a paw motif) and a heart.
- `.game-card-face` uses `background-image: url(/sprites/games.png)`, `image-rendering: pixelated` and a `--cell` custom property for `background-position`.

- [ ] **Step 1:** Extend `art.test.ts`: `games.png` is 192×16, every pixel is a palette colour or transparent, and each cell is non-empty. The six face cells are pairwise different. Extend `sfx.test.ts`: the five new sounds play without throwing, muted or unmuted. Run `npx vitest run src/render/art src/audio`. Expected: FAIL.
- [ ] **Step 2:** Draw the grid, run `npm run sprites`, implement `gameArt.ts` as `expeditionArt.ts` is, and add the sfx:
  - `catch`: a short up-blip;
  - `jump`: a rising slide;
  - `bump`: a low thud;
  - `flip`: a tick;
  - `win`: a 5-note fanfare.
- [ ] **Step 3:** Add a Games section to the dev gallery with every sprite at 4× and the six faces at 2×. Screenshot it at 390×844 to `.superpowers/shots/m3-game-art.png`. Read it and iterate until the faces are distinct at 2× and the art matches the Cozy palette.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run build`. Expected: PASS, and `check-dist` reports no external origins.
- [ ] **Step 5:** Commit: `feat(art): snack, obstacle and card sprites and game sounds`

---

### Task 8: The game picker, the game shell, Match, and the offline e2e test

**Files:**
- Create: `src/ui/screens/PlayScreen.tsx`, `src/ui/screens/PlayScreen.test.tsx`, `src/ui/games/GameShell.tsx`, `src/ui/games/GameResultCard.tsx`, `src/ui/games/MatchGame.tsx`, `src/ui/games/useGameLoop.ts`, `src/ui/playText.ts`, `src/ui/playText.test.ts`, `e2e/minigames.spec.ts`
- Modify: `src/ui/router.ts`, `src/ui/router.test.ts`, `src/ui/App.tsx`, `src/ui/screens/PetScreen.tsx` (Play navigates to `#/play/<id>`), `src/ui/screens/PetScreen.test.tsx`, `src/ui/components/TraitCard.tsx` (a `['Fave game', nameIn(GAMES, genes.favGame)]` row), `src/ui/theme.css`

**Interfaces:**
- Consumes:
  - Task 1: `GAME_INFO`, `GAME_TUNING`, `GameKey`, `SNACK_FACES`, `newSession`, `giveUpAt`;
  - Task 4: `newMatch`, `flipCard`, `stepMatch`, `matchScore`;
  - Task 5: `canPlay`, `finishGame`, `trainingLeft`, `PlayOutcome`;
  - Task 7: `faceSprite`, `.game-card-face`, sfx;
  - existing: `runOp`, `gameEnv()`, `now()`, `navigate`, `carePet`, `prefersReducedMotion`, `PixelButton`, `NavBar`.
- Produces:
  - The route `{ name: 'play'; id: string }` for `#/play/<id>`.
  - Components and helpers:

```ts
// useGameLoop.ts: rAF loop that calls step(dtMs) only while running; dt from the rAF timestamp, clamped with clampDt
export function useGameLoop(step: (dtMs: number) => void, running: boolean): void;
// GameShell.tsx
export interface GameViewProps { entry: PetEntry; seed: number; giveUp: number | null; running: boolean; reducedMotion: boolean;
  onScore(score: number, secondsLeft: number): void; onEnd(r: { score: number; gaveUp: boolean }): void }
export function GameShell(p: { c: CoopState; entry: PetEntry; game: GameKey; view: (v: GameViewProps) => JSX.Element; onExit(): void }): JSX.Element;
// playText.ts
export function playRefusalText(name: string, reason: PlayRefusal): string;
export function outcomeLines(name: string, game: GameKey, o: PlayOutcome): string[];
export function statName(stat: StatKey): string;   // 'speed' → 'Speed'
```

**GameShell states:** `ready` → `playing` ⇄ `paused` → `result`.
- **Ready:** "<Game name>", the blurb, the control hint, and a **Start** button that has focus. Space or Enter starts the game.
  - Starting creates `newSession(gameEnv())` and `giveUp = giveUpAt(pet, seed, durationMs)`.
  - If `canPlay` fails at Start, the shell shows the refusal instead.
- **Playing:**
  - The HUD is DOM, not canvas: "Score: N" and "Time: S".
  - **Pause** and **Quit** buttons. Escape or P pauses. `document.visibilitychange` to hidden pauses.
  - Paused shows "Paused" with **Resume** and **Quit**.
  - **Quit**, or unmounting the shell, applies nothing and returns to the picker.
- **End:**
  - If `gaveUp`, first show "<name> got bored and flopped down." for 1.5 s. Under reduced motion, show it on the result card instead.
  - Then `runOp((c, env) => finishGame(c, pet.id, { sessionId, gameId, score, gaveUp }, env))`, `sfx.play('win')` and the result card.
- Game state lives in refs, so the coop tick re-rendering the screen never resets a game.

**Copy (exact):**
- **Picker:**
  - Heading: "What should <name> play?"
  - One card per game, in ID order:
    - the sprite (`berry`, `log`, `card`) at 3×, the name, "Trains <Stat>" and the blurb;
    - a "Favourite" badge when it's `genes.favGame`;
    - a "Play <Game name>" button, disabled with `playRefusalText` below the list when `canPlay` fails.
  - "Training left today: <n>".
  - "Toss the ball", which runs `carePet('ball')`, plays its reaction sound and navigates to `#/pet/<id>`.
  - Back link: "Back to <name>".
- **Refusals:**
  - tired: "<name> is too tired to play"
  - asleep: "<name> is asleep"
  - in-meadow: "<name> is resting in the Meadow"
  - away: "<name> is away exploring"
  - ran-away: "<name> ran away"
  - no-pet: "That pet isn't here."
- **Control hints:**
  - Snack Catch: "Move with ← → or A D, or drag."
  - Hop: "Hop with Space or ↑, or tap."
  - Match: "Find the pairs. Arrow keys move, Enter turns a card."
- **Result card:**
  - Heading: "<Game name> over!"
  - Then `outcomeLines`, in this order:
    1. if `gaveUp`: "<name> got bored and flopped down."
    2. "Score: <score>"
    3. the stat line, which is one of:
       - `gained > 0`: "<Stat> +<gained>"
       - `limit 'day'` with `gained 0`: "<name> has trained enough for today."
       - `limit 'cap'`: "<name>'s <Stat> can't go higher by playing."
       - `points 0`: "No training this time."
    4. "Fun +<fun>"
    5. if favourite: "<name> loves <Game name>!"
  - On a `finishGame` error: "<name> isn't here any more." for away, ran-away and in-meadow, or the refusal text for others.
  - Buttons: **Play again** (back to Ready for the same game; Start re-checks `canPlay`) and **Done** (back to the picker).

**Match view (`MatchGame`):**
- A 4×3 grid of `<button>`s with roving tabindex. Arrow keys move focus, wrapping within the row and column. Enter or Space turns a card over. Clicks and taps work too.
- Labels:
  - face down: "Card <n>, face down";
  - up or matched: "Card <n>, <face name>", plus ", matched" when it's matched.
- Faces are drawn with `.game-card-face`. The flip is a 150 ms CSS transform, removed under `prefers-reduced-motion`.
- `flipCard` events play `flip`, with `win` on the last match. `stepMatch` runs in `useGameLoop`. `onEnd` fires once, when `state.done`.

- [ ] **Step 1: Write the failing unit tests:**
  - `router.test.ts`: `'#/play/abc'` gives `{ name: 'play', id: 'abc' }`, and `'#/play/'` gives `home`.
  - `playText.test.ts`:
    - every refusal string;
    - `outcomeLines` for gained 3 (`'Wits +3'`), for `limit 'day'`, for `'cap'` and for score 0;
    - the favourite line, and the gave-up line coming first.
  - `PlayScreen.test.tsx`, booted through `App` with `testEnv` and fake-indexeddb, as `QuestScreen.test.tsx` does:
    - `the picker lists the three games with their stats and marks the favourite`;
    - `Training left today: 6`;
    - `Toss the ball raises Fun and returns to the pet page`;
    - `a tired pet's games are disabled with "<name> is too tired to play"`;
    - `Match can be played to the end`: click **Play Match**, then **Start**. Turn cards by clicking, using the labels to remember faces; the third-flip rule means no waiting. Expect "Match over!" and a line matching `/^Wits \+\d$/`. The saved coop's pet has a higher `stats.wits` and `life.train.points > 0`;
    - `Quit applies nothing`: the saved coop is deep-equal before and after;
    - `a pet sent away mid-game gets "<name> isn't here any more."`: start Match, then `runOp(startExpedition)` and finish the game.
  - `PetScreen.test.tsx`: `Play opens the game picker` replaces the ball assertion. The disabled-state tests are unchanged.
  - `TraitCard` shows "Fave game".
- [ ] **Step 2: Write the failing e2e test** `e2e/minigames.spec.ts`, test `Match plays to the end offline with the keyboard`:
  1. `freshPage`, then `onboard(page, 'Game barn')`, and read the name with `petHeader`.
  2. Wait for `navigator.serviceWorker.ready` and a non-empty `caches.keys()`. Add a `requestfailed` listener, then `context.setOffline(true)` and `page.reload()`.
  3. Open the pet chip and click **Play**. Expect the heading "What should <name> play?". Click **Play Match**, then `page.keyboard.press('Enter')` to start.
  4. **Pass one:** for pairs (0,1), (2,3) … (10,11), skipping matched cards, focus each card with `.focus()`, press Enter and read its `aria-label`, then `page.clock.runFor(900)` after a miss.
  5. **Pass two:** for each face, focus its two unmatched cards and press Enter. Also assert once that ArrowRight moves focus to the next card.
  6. Expect "Match over!", a line matching `/^Wits \+[1-3]$/` and the text "Fun +".
  7. Click **Done**. Expect "Training left today:" with a number below 6. `failed` is `[]`.
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- minigames`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check** at 390×844: screenshot the picker, Match mid-game and the result card to `.superpowers/shots/m3-*.png`. Read them and iterate until they match the Cozy look of the Pet and Quest screens, with tap targets of at least 44 px.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): game picker, game shell, Match and training results`

---

### Task 9: Snack Catch and Hop on canvas

**Files:**
- Create: `src/ui/games/SnackCatchGame.tsx`, `src/ui/games/HopGame.tsx`, `src/ui/games/keys.ts`, `src/ui/games/keys.test.ts`
- Modify: `src/ui/components/PixelCanvas.tsx` (an optional `onPointer`), `src/ui/screens/PlayScreen.tsx` (wire the two games), `src/ui/screens/PlayScreen.test.tsx`, `src/ui/theme.css` (`.game-canvas { touch-action: none }`), `e2e/minigames.spec.ts`

**Interfaces:**
- Consumes: Task 2 (`newSnackCatch`, `stepSnack`); Task 3 (`newHop`, `stepHop`, `obstacleX`); Task 7 (`drawGameSprite`, `faceSprite`); Task 8 (`GameViewProps`, `useGameLoop`); `drawPet`, `drawPetStill`, `drawBackdrop`.
- Produces:

```ts
// PixelCanvas Props gains (onTap stays as is):
onPointer?: (kind: 'down' | 'move' | 'up', x: number, y: number) => void;   // pointer events with setPointerCapture, canvas pixels
// keys.ts
export function snackInput(held: ReadonlySet<string>, targetX: number | null): SnackInput;  // ArrowLeft/a/A → −1, ArrowRight/d/D → +1, both → 0
export function isHopKey(key: string): boolean;     // ' ', 'ArrowUp', 'w', 'W', 'Enter'
export function isPauseKey(key: string): boolean;   // 'Escape', 'p', 'P'
export const GAME_KEYS: ReadonlySet<string>;        // keys whose default (scrolling) the shell prevents while playing
```

**Views:**
- Both use a 120×96 `PixelCanvas` labelled "<Game name>, score <n>", with `drawBackdrop` as the floor.
- **Snack Catch:**
  - The pet is drawn at `petX` on the ground with `drawPet`; under reduced motion it uses `drawPetStill`. Items are `drawGameSprite` at 1×.
  - Pointer down or move sets `targetX`, and up clears it.
  - Sounds: `catch` for catch and star, `bump` for pebble.
  - A star catch shows a sparkle overlay for 300 ms, but not under reduced motion.
- **Hop:**
  - The pet is drawn at `HOP_RULES.petX` and lifted by `y`. Obstacles are drawn at `obstacleX`. The hearts are drawn top-left.
  - Pointer down counts as a press.
  - Sounds: `jump`, and `bump` with a 2 px shake for 200 ms (no shake under reduced motion).
  - Bumped frames blink the pet while invulnerable; under reduced motion it's drawn at 50% alpha instead.
- Key presses are collected between frames and passed to the next `step` (Hop: "pressed since the last step"). Held keys come from keydown and keyup, and `blur` clears them.

- [ ] **Step 1: Write the failing tests:**
  - `keys.test.ts`:
    - `snackInput` for left, right, both and none, and with `targetX` passed through;
    - `isHopKey` and `isPauseKey`;
    - `GAME_KEYS` contains Space and the arrow keys.
  - `PlayScreen.test.tsx`:
    - `Snack Catch and Hop show their control hints and start on Enter`;
    - `Escape pauses and Resume continues` (the HUD time doesn't change while paused);
    - `a hidden tab pauses the game` (dispatch `visibilitychange` with `document.hidden` stubbed to true).
- [ ] **Step 2: Write the failing e2e test** in `e2e/minigames.spec.ts`, test `Hop runs to the end with the keyboard`:
  1. `freshPage`, then `onboard(page, 'Hop barn')`.
  2. Open the pet, click **Play**, then **Play Hop**, then press Enter.
  3. Five times: `page.keyboard.press('Space')` and `page.clock.runFor(1500)`.
  4. `page.clock.runFor('00:45')`. Expect "Hop over!" and a line matching `/^(Brawn \+\d|No training this time\.)$/`.
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- minigames`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual and feel check:**
  - Run `npm run dev` and play each game at 390×844 with the mouse, the keyboard and touch emulation.
  - Screenshot both mid-game to `.superpowers/shots/m3-snack.png` and `m3-hop.png`, then Read them.
  - Iterate until the pet, snacks and obstacles are readable and the controls respond within a frame.
  - Repeat the screenshots with `prefers-reduced-motion` emulated, and confirm there is no shake or sparkle.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): Snack Catch and Hop with keyboard, touch and mouse`

---

### Task 10: Merge M3 into `next`

No deploy, no tag and no version bump. Those are reserved for the single release after M6.

**Files:** none (the branch and PR only).

**Interfaces:**
- Consumes: everything above.
- Produces: `m3-minigames` merged into `origin/next` through a PR whose CI `test` job passed, including e2e and `scripts/compat-v010.sh`.

- [ ] **Step 1: Branch check:**
  - `git branch --show-current` prints `m3-minigames`.
  - `git fetch origin && git merge-base --is-ancestor origin/next HEAD` exits 0.
  - If the branch is missing or not based on `next`, stop and report back. The controller creates it from `next`; don't create it yourself.
- [ ] **Step 2: Freeze check:**
  - `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` must exit 0.
  - `git diff --exit-code origin/next -- tests/fixtures/content-ids.v1.json` must exit 0, and `git diff origin/next -- src/data/games.ts` must show the `GAMES` array unchanged (only additions after it).
  - `git diff --exit-code origin/next -- tests/fixtures/*.m2.json src/core/spar.ts` must exit 0.
  - `grep -n "SAVE_SCHEMA = 1" src/store/save.ts` and `grep -n '"version": "0.1.0"' package.json` must both match.
- [ ] **Step 3: Full local run:** `npm ci && npm run typecheck && npm test && bash scripts/compat-v010.sh && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 4: Push the branch:** `git push -u origin m3-minigames`.
- [ ] **Step 5: Open the PR:**
  - Run `gh pr create --base next --head m3-minigames --title "M3: mini-games and stat training"`.
  - Body:
    - a summary of each task;
    - the "Calls made in this plan" table;
    - the freeze-check output from Step 2;
    - the line "Not deployed: merges into `next`; the release is after M6";
    - and the attribution line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6: Confirm CI:** run `gh pr checks --watch`. The `test` job must pass, including `npm run e2e` (with `minigames.spec.ts`) and the compat step. The `deploy` job must not run. On failure, fix it on the branch, push, and watch again.
- [ ] **Step 7: Merge into `next`:** run `gh pr merge --merge`. Confirm with `git fetch origin && git log --oneline -1 origin/next`, which shows the merge commit.

---

## Self-review notes (for the executor)

- **Spec coverage:**
  - §5.8: the three games → Tasks 2–4, 8 and 9. Charm → Task 5. Personality → Tasks 1 and 5 (give-up, Fun effects) and Task 8 (gave-up line). "Playing raises Fun and trains the stat" → Task 5. Touch, mouse and keyboard → Tasks 8 and 9.
  - §5.4 favourite game → Tasks 5 and 8 (bonus, badge, trait card row).
  - §5.5 Play opens the mini-games → Task 8.
  - §5.1 no play in the Meadow, and the M2 away and ran-away rules → `canPlay`/`finishGame` (Task 5).
  - §9 reduced motion and tap targets → Tasks 8 and 9.
  - Offline e2e → Tasks 8 and 9. Release cadence → Task 10.
- **Frozen formats:** M3 doesn't touch share code v1, spar sim v1, save schema 1, the v1 fixtures or the content tables. Trained stats stay inside v0.1.0's 0..100 range, and `PetLife.train` is an extra key that v0.1.0's validator ignores (proved by the Task 6 compat check).
- **Known trade-off:** `finishGame` trusts the score the client reports. The spec has no anti-cheat, and the daily allowance and the cap of 75 bound what a faked score can do.
