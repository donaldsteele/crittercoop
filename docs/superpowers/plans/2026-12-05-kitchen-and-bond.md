# Kitchen (v0.6.0) and Bond (v0.7.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Kitchen (gather → cook → treats that restore Energy with fading returns) as v0.6.0, then Bond with
interactive expeditions, tuck-in and Meadow visits as v0.7.0.

**Architecture:** Pure core logic in `src/core/` (ops take `CoopState` + `Env` and return `OpResult`), data tables in
`src/data/`, Preact screens in `src/ui/`. New save fields are optional, so the save stays schema 1 and is filled in by
`migrate`. Kitchen games copy the pet-game pattern: a fixed-step core plus a view. They run in a pet-less
`KitchenShell`.

**Tech Stack:** TypeScript, Preact + signals, Vite PWA, Vitest, Playwright.

**Specs:** `docs/superpowers/specs/2026-12-05-critter-coop-kitchen-design.md` (Tasks 1–9) and
`docs/superpowers/specs/2026-12-05-critter-coop-bond-design.md` (Tasks 10–17). Read the spec for your task's part.
The plan only adds names, files and tests.

## Global Constraints

- Frozen and never edited: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, `tests/fixtures/*`, the league table, the
  `GAMES`/`EXTRA_GAMES`/`FOODS`/`ENCOUNTERS` rows, and `species.ts` data. Content tables are append-only.
- New tables start at id 1 and are registered in `CONTENT_TABLES` (`src/data/index.ts`), so they get pinned.
- Offline only: no network calls. `dist/` must keep "no external origins".
- Every game is playable by keyboard and touch, announces only what matters in a polite live region, respects reduced
  motion, and has mash-resistance tests: blind mashing stays below tier 1.
- New art uses 2× cells (`ART_SCALE` 2). Appending cells to `art/sprites/games.txt` means bumping `--cells` in
  `theme.css`, which a test guards. Run `npm run sprites` after art changes.
- Kitchen code and copy never say "recipe". The Kitchen's list is the **Cookbook** and its entries are **dishes**.
- Interacting only ever helps: an unanswered encounter keeps today's odds (Bond can only add).
- Navigation uses the existing `navigate()` in `src/ui/router.ts`. Never set `location.hash` directly (Android
  freeze fix).
- Branches: Kitchen on `feat/kitchen`, cut from `origin/next`. Bond on `feat/bond`, cut from `next` after v0.6.0
  merges.
- Commit trailer:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`
- Gate before each release: `npx vitest run`, `npx playwright test` and `npm run build`, all clean.

## Review Focus

1. **A treat fed while the pet is mid-sleep, or with Energy at 94 or 95.** The pet wakes and the gain clamps to 100;
   at 95 it refuses with no slot used. Pinned in Task 2.
2. **Stir quit, or app closed, mid-round.** No ingredients are lost. Pinned in Task 6 (core) and Task 7 (shell: quit
   calls no op).
3. **The day rolling over between treats.** The fading count resets on a new `dayIndex`. Pinned in Task 2.
4. **The app closed across an encounter window.** On reopen, the encounter is decided exactly as if at close: same
   result for the same seed whenever settled. Pinned in Task 12.
5. **A trip planned by v0.6.0 (no `encounters`) settling under v0.7.0.** It is identical to today's
   `resolveExpedition` result. Pinned in Task 12.

---

## Part A — Kitchen (v0.6.0)

### Task 1: Kitchen data, save fields and backup flag

**Files:**
- Create: `src/data/dishes.ts`, `src/data/kitchen.ts`
- Modify: `src/data/tuning.ts`, `src/data/index.ts`, `src/core/types.ts`, `src/store/save.ts`, `src/store/backup.ts`
- Test: `src/data/kitchen.test.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts`

**Interfaces:**
- Produces:
  - `DishDef { id: number; key: string; name: string; ingredients: Readonly<Record<number, number>>; hearty: boolean }`
    and `DISHES`. The rows are exactly the spec §5.4 table, with ingredient food ids from spec §5.2: Berry Tart
    `{1:2,3:1}`; Fish Crisp `{2:2,8:1}`; Mushroom Pie `{9:2,4:1}`; Sea Salad `{8:1,9:1,1:1}`; Starfruit Jelly
    `{10:1,3:1,1:1}`; Ember Stew `{6:1,2:1,9:1}` hearty; Cloud Cake `{7:1,5:1,3:1}` hearty. Keys are kebab-case names.
  - `getDish(id): DishDef | undefined`.
  - `KITCHEN_GAMES`, with rows `{ id, key, name }`:
    - 1 `berry-patch` "Berry Patch";
    - 2 `pond` "Pond";
    - 3 `forage` "Forage";
    - 4 `stir` "Stir".
  - `type KitchenGameKey`, `type GatherKey = Exclude<KitchenGameKey, 'stir'>`.
  - `KITCHEN_TUNING: Record<KitchenGameKey, { durationMs: number; tiers: readonly [number, number] }>`. The builder sets
    durations of 30–45 s for gathering and about 20 s for Stir. The tiers come from each game's task.
  - `GATHER_DROPS: Record<GatherKey, readonly (readonly [foodId: number, weight: number])[]>`:
    - berry-patch: `[[1,5],[3,4],[10,1]]`;
    - pond: `[[2,1],[8,1]]`;
    - forage: `[[9,1],[4,1]]`.
  - TUNING gains `treatEnergy: [40, 30, 20, 15]`, `treatEnergyFloor: 10`, `treatHeartyBonus: 10` and `treatFun: 5`.
  - `CONTENT_TABLES` gains `dishes` and `kitchenGames`.
  - Types: `CoopState.treats?: Record<number, number>` and `PetLife.treats?: { day: number; count: number }`.
  - `migrate` fills `treats: {}`. `isLife` accepts an absent `treats`, or a valid `{day,count}` of counts.
  - `readableByV010` returns false if any `coop.treats` count is above 0 or any pet has `life.treats`.

- [ ] **Step 1: Write failing tests**
  - `kitchen.test.ts`:
    - `DISHES` ids are 1..7 and match the spec rows.
    - Every ingredient id is a non-basic `FOODS` id.
    - The hearty dishes are exactly 6 and 7, and each contains one of the foods 5, 6 or 7.
    - `GATHER_DROPS` never includes 5, 6 or 7.
    - `KITCHEN_GAMES` ids are 1..4.
  - `save.test.ts`: a schema-1 save without `treats` migrates to `treats: {}`; a life with `treats: {day: 3, count: 2}`
    is valid; `treats: {day: -1}` is invalid.
  - `backup.test.ts`:
    - `backupSchema` is 2 with `treats: {1: 1}`, and 1 with `treats: {1: 0}` or `{}`;
    - it is 2 when a pet has `life.treats`.
- [ ] **Step 2:** Run `npx vitest run src/data/kitchen.test.ts src/store`. Expect FAIL.
- [ ] **Step 3:** Implement the tables, the types, `migrate`, `isLife` and `readableByV010`. Update the content pin
  test (`src/data/content.test.ts`) for the two new tables, the way earlier tables were pinned.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(kitchen): dishes, kitchen games and treat save fields`.

### Task 2: Kitchen core ops (gather, cook, treats)

**Files:**
- Create: `src/core/kitchen.ts`
- Modify: `src/core/care.ts` (the `Reaction` union)
- Test: `src/core/kitchen.test.ts`

**Interfaces:**
- Consumes: Task 1 tables, `dayIndex`, `advance`, `withEntry`, `createRng`, `hash32`, `carable` in coop.ts (export it
  if it isn't already).
- Produces:
  - `Reaction` gains `'perky'` (treat restored Energy) and `'not-tired'`.
  - `interface KitchenResult { sessionId: string; game: KitchenGameKey; score: number }`.
  - `kitchenTier(game: KitchenGameKey, score: number): Tier`.
  - `gatherYield(game: GatherKey, tier: Tier, seed: number): Record<number, number>`:
    - the count is 2 at tier 0, 3 or 4 (seeded) at tier 1, and 5 at tier 2;
    - each item is drawn by weight from `GATHER_DROPS`, with `createRng(hash32('gather', seed))`.
  - `finishGather(coop, result: KitchenResult, seed: number): OpResult<{ found: Record<number, number> }>`. It adds the
    yield to `inventory`. Errors: `'bad-result'` for a non-gather game or a non-finite or negative score.
  - `missingFor(coop, dishId): Record<number, number>`: food id → count still needed. Empty means it can cook.
  - `finishCook(coop, dishId, result: KitchenResult): OpResult<{ made: 1 | 2 }>`. It removes the ingredients and adds
    `made` to `treats[dishId]`. `made` is 2 at tier 2, else 1. Errors: `'no-dish'`, `'missing'`, `'bad-result'`.
  - `treatGain(entry: PetEntry, dishId: number, now: number): { gain: number } | { refusal: 'yuck' | 'not-tired' }`:
    - nominal energy is `treatEnergy[count]`, or `treatEnergyFloor` from the 5th treat on, where `count` is today's
      count (0 on a new day);
    - hearty adds `treatHeartyBonus`;
    - the gain is clamped to `100 - energy`;
    - `'yuck'` if an ingredient is the pet's `hatedFood`;
    - `'not-tired'` if Energy ≥ `fullAt`.
  - `feedTreat(coop, petId, dishId, env): OpResult<{ reaction: Reaction; gain: number }>`. In order:
    - check the pet (`carable`, but a sleeping pet is allowed: it is woken first);
    - fail `'no-treat'` if `treats[dishId]` is not above 0;
    - a refusal returns `ok` with that reaction, gain 0, and nothing changed;
    - otherwise add Energy +gain and Fun +`treatFun` (+`favFoodFunBonus` if an ingredient is `favFood`), mark care
      (`lastCareAt`, `careScore`, as `feed` does), increment `life.treats` (resetting on a new day), and take 1 from
      `treats[dishId]`. The reaction is `'perky'`.

- [ ] **Step 1: Write failing tests** in `kitchen.test.ts`. Each uses a fixed `Env`:
  - `treatGain`, with Energy 0: 1st 40, 2nd 30, 3rd 20, 4th 15, 5th 10, 9th 10.
  - Hearty 5th: 20.
  - Energy 94: gain 6. Energy 95: `{refusal:'not-tired'}`.
  - Hated ingredient: `{refusal:'yuck'}`.
  - The count resets when `dayIndex(now)` is later than `life.treats.day`.
  - `feedTreat`:
    - wakes a sleeping pet (`sleeping` false after);
    - a refusal leaves `treats`, `life.treats` and needs untouched;
    - `'no-treat'` when the stock is 0;
    - a favFood ingredient adds Fun 5 + 15;
    - stock goes 2 → 1.
  - `gatherYield`: tier 0 sums to 2 and tier 2 to 5. The same seed gives the same result. Berry Patch over 1000 seeds
    gives some Starfruit, and fewer than Glowberry.
  - `finishCook`:
    - Berry Tart with inventory `{1:2,3:1}` gives `{1:0,3:0}` and `treats {1:1}` at tier 1, and `treats {1:2}` at
      tier 2;
    - with `{1:1,3:1}` it fails `'missing'` and changes nothing;
    - `missingFor` returns `{1:1}`.
- [ ] **Step 2:** Run `npx vitest run src/core/kitchen.test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement `src/core/kitchen.ts`.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS. Existing `Reaction` switches must stay exhaustive: add the copy
  in `careSounds.ts` and the reaction text.
- [ ] **Step 5:** Commit: `feat(kitchen): gather, cook and treat ops with fading returns`.

### Tasks 3–6: The four Kitchen games

Each game is one task, with the same shape. Gathering games are tasks 3–5 and Stir is task 6.

**Files per game `<g>`:**
- Create: `src/core/games/<g>.ts`, `src/core/games/<g>.test.ts`, `src/ui/games/<G>Game.tsx`,
  `src/ui/games/<G>Game.test.tsx`
- Modify: `src/data/tuning.ts` (`<G>_RULES` with a doc comment explaining the tiers, like the existing `*_RULES`),
  `src/data/kitchen.ts` (tiers), `art/sprites/games.txt` (new 32×32 cells), `src/render/gameArt.ts` (cell indices),
  `src/ui/theme.css` (`--cells`)

**Interfaces:**
- Consumes: `slices`, `endState`, `lerp` and `clampDt` from `core/games/common.ts`; `useGameLoop`; `keys.ts`.
- Produces:
  - Core: `new<G>(seed: number): <G>State`, `step<G>(s, dtMs): <G>State` and `<g>Input(s, input): <G>State`, with
    `state.score`, `state.done` and an `events` array for announcements. No give-up: there is no pet.
  - View: `<G>Game(props: KitchenViewProps)`. `KitchenViewProps` is defined in Task 7 as
    `{ seed; running; reducedMotion; onScore(score, secondsLeft); onEnd(score) }`.
    - Tasks 3–6 define that type in `src/ui/games/KitchenShell.tsx` as a type-only export first. Task 7 fills in the
      shell.

| Task | Game | Rules (spec §5.3/§5.4) | Controls |
|---|---|---|---|
| 3 | `berryPatch` | Grid of 6 bushes, one berry ripening at a time on a seeded schedule. Tapping a ripe (red) berry scores. Tapping unripe or empty costs a point (floored at 0) and locks that bush briefly. | Q W E / A S D, 1–6, tap |
| 4 | `pond` | A marker sweeps a bar, and Cast lands it. In the bite zone it scores; the zone narrows over time; a miss costs a short lockout. | Space / Enter, tap |
| 5 | `forage` | A 3×3 grid of tufts. Mushrooms and beetles peek out on a seeded schedule; tap one before it hides. Thorn tufts cost points. | 1–9 / Q–C grid, tap |
| 6 | `stir` | A seeded arrow sequence, each with a hit window. A press inside the window is good; inside a tighter one is great. A wrong arrow or stray press locks briefly. Tier 1 = good, tier 2 = great. | ← ↑ → ↓ / WASD, tap |

- [ ] **Step 1: Write failing core tests:**
  - Seeded determinism: the same seed gives the same schedule.
  - A scripted perfect player reaches tier 2 within the duration.
  - A scripted average player reaches tier 1.
  - **Mash resistance:** pressing every control in rotation at 3–15 presses a second stays below tier 1 on 30 seeds.
  - `done` becomes true at `durationMs`.
  - A dt of NaN or −5 changes nothing.
- [ ] **Step 2:** Run `npx vitest run src/core/games/<g>.test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement the core and the `<G>_RULES` constants. Set the tiers from what the tests show is reachable.
- [ ] **Step 4: Write the view and its test.** The keyboard drives a game to `onEnd`, and the live region announces
  the key events (for example "Ripe berry, bush 3"). Draw the art at 2× in `games.txt`. Bump `--cells` and run
  `npm run sprites`.
- [ ] **Step 5:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 6:** Commit: `feat(kitchen): <Game name> game`.

### Task 7: KitchenShell, Kitchen screen, route and Coop button

**Files:**
- Create: `src/ui/games/KitchenShell.tsx`, `src/ui/screens/KitchenScreen.tsx`, `src/ui/kitchenText.ts` (+ tests),
  `src/ui/screens/KitchenScreen.test.tsx`
- Modify: `src/ui/router.ts`, `src/ui/router.test.ts`, `src/ui/App.tsx`, `src/ui/screens/CoopScreen.tsx`,
  `src/ui/playText.ts`, `src/ui/sparText.ts`, `src/ui/combineText.ts`, `src/ui/questText.ts`, `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 2 ops; Task 3–6 views.
- Produces:
  - Routes: `{ name: 'kitchen' }` for `#/kitchen`; `{ name: 'kitchenGame'; game: GatherKey }` for
    `#/kitchen/<gather key>`; `{ name: 'cook'; dishId: number }` for `#/kitchen/cook/<dishId>`.
  - `KitchenShell(p: { c; title: string; durationMs: number; view(v: KitchenViewProps): JSX.Element;
    onFinish(score: number, seed: number): Promise<string[]>; onExit(): void })`:
    - it is GameShell's ready → playing (pause) → result flow, with no pet and no give-up;
    - quitting or leaving before the end calls nothing;
    - `onFinish` returns the result-card lines.
  - Kitchen screen:
    - a stash row (counts of foods 1–10, using the food names);
    - three gather buttons;
    - the Cookbook (each dish: ingredients, missing ones, a Cook button disabled with the reason);
    - the treats on hand.
  - Copy in `kitchenText.ts`:
    - `foundText(found)`, for example "You gathered 2 Glowberry and 1 Honeycomb.";
    - `cookedText(name, made)`, for example "Berry Tart ×2 is ready!";
    - `missingText(missing)`.
  - The Coop header gets a **Kitchen** button next to Journal.
  - The tired pointer: every `'tired'` refusal text gets " Cook a treat in the Kitchen?" plus a link-button to
    `#/kitchen` where the refusal is rendered. The play, spar, combine and quest refusals all route through one helper,
    `tiredHint(name)`, in `kitchenText.ts`.

- [ ] **Step 1: Write failing tests:**
  - `router.test.ts` parses `#/kitchen`, `#/kitchen/pond` and `#/kitchen/cook/3`. `#/kitchen/stir` and
    `#/kitchen/cook/x` parse as home.
  - `KitchenScreen.test.tsx`:
    - with `inventory {1:2,3:1}`, Berry Tart's Cook button is enabled;
    - Fish Crisp's is disabled, with the text "Need 2 Sunfish, 1 Sea Kelp";
    - treats on hand are listed with counts.
  - `kitchenText.test.ts` covers the strings above.
  - A shell test: quitting mid-game calls no `onFinish`.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement. Finishing a gather runs `finishGather` through `runOp`. Finishing Stir runs `finishCook`.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(kitchen): Kitchen screen, shell and route`.

### Task 8: Treats in the food picker

**Files:**
- Modify: `src/ui/components/FoodPicker.tsx`, `src/ui/screens/PetScreen.tsx`, `src/ui/careSounds.ts`, the reaction copy
  file (wherever the `'yum'` text lives)
- Test: `src/ui/screens/PetScreen.test.tsx` (or a new `FoodPicker.test.tsx`)

**Interfaces:**
- Consumes: `treatGain`, `feedTreat`.
- Produces: `FoodPicker` props gain `treats: Record<number, number>`, `entry: PetEntry`, `now: number` and
  `onTreat(dishId)`.
  - A "Treats" section lists each treat in stock as "{name} ×{n} · +{gain} Energy", using `treatGain`.
  - A refusal shows "{name} won't eat this" (yuck) or "{name} isn't tired" (not-tired), and that button is disabled.
  - The empty-state hint changes to: "No treats yet. Cook some in the Kitchen."

- [ ] **Step 1: Write failing tests:**
  - With `treats {1:1}` and a pet at Energy 50 with no treats today, the picker shows "Berry Tart ×1 · +40 Energy".
  - With a hated ingredient, the button is disabled and reads "won't eat this".
  - Picking a treat calls `feedTreat`, and the Energy bar rises.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(kitchen): feed treats from the food picker`.

### Task 9: Kitchen e2e and v0.6.0 release

**Files:**
- Create: `e2e/kitchen.spec.ts`
- Modify: `package.json` + lock (version `0.6.0`)

- [ ] **Step 1:** Write `kitchen.spec.ts`, running offline (as `offline.spec.ts` does):
  - adopt, then open the Kitchen;
  - play Pond by keyboard to the end;
  - see "You gathered";
  - with stash seeded through a test hook if needed, cook a dish and finish Stir;
  - feed the treat to a tired pet;
  - assert the Energy went up.
- [ ] **Step 2:** Run the gate: `npx vitest run && npx playwright test && npm run build`. Expect all PASS.
- [ ] **Step 3:** Run `npm version 0.6.0 --no-git-tag-version`, then commit.
- [ ] **Step 4:** Release:
  - push `feat/kitchen` and open a PR → `next`; merge once CI is green;
  - open a PR `next` → `main`; merge once CI is green;
  - wait for the deploy run on main's merge sha, then grep the live `assets/index-*.js` for `0.6.0`;
  - run `gh release create v0.6.0`.

---

## Part B — Bond and busy pets (v0.7.0)

### Task 10: Bond core, data and save fields

**Files:**
- Create: `src/core/bond.ts`, `src/core/bond.test.ts`, `src/data/bondLines.ts`
- Modify: `src/data/tuning.ts`, `src/data/index.ts`, `src/core/types.ts`, `src/store/save.ts`, `src/store/backup.ts`
  (+ tests)

**Interfaces:**
- Produces:
  - TUNING gains:
    - Bond gains: `bondPerDay: 10`, `bondChoice: 3`, `bondTreatChoice: 5`, `bondComfort: 3`, `bondTuck: 2`,
      `bondVisit: 2`, `bondCare: 1`.
    - Bond effects: `bondRunawayGraceMaxMs: 172_800_000`, `bondExpBonusMax: 5`.
    - Choice bonuses: `choiceMatchBonus: 10`, `choiceOtherBonus: 3`, `choiceTreatBonus: 15`.
    - Comfort: `comfortBase: 0.5`.
    - Sleep: `wellRestedFun: 10`.
  - Types:
    - `PetLife.bond?: { value: number; day: number; gained: number; tucked?: boolean; visits?: number }`;
    - `type BondStep = 'friendly' | 'close' | 'trusted' | 'best'`.
  - `bond.ts`:
    - `bondValue(entry): number` (0 when absent);
    - `bondStep(value): BondStep`, with thresholds 25, 50 and 80;
    - `addBond(entry, amount, now): { entry: PetEntry; added: number; stepUp?: BondStep }`. It respects the daily cap,
      resets `gained` on a new `dayIndex`, and caps value at 100;
    - `bondRollBonus(value) = min(bondExpBonusMax, floor(value / 20))`;
    - `runawayGraceMs(value) = round(bondRunawayGraceMaxMs * value / 100)`.
  - `BOND_LINES` is an append-only table of `{ id, key, text }` with `fillStory` placeholders, about 8 lines (near,
    looked back, brought you something). It is registered in `CONTENT_TABLES`.
  - `isLife` accepts an absent or valid `bond`. `readableByV010` returns false when any `bond.value > 0`.

- [ ] **Step 1: Write failing tests:**
  - `addBond` with `gained` 9 and +3 adds 1 and leaves `gained` at 10.
  - On the next day, `gained` resets.
  - Value 99 + 3 gives 100.
  - 24 → 25 gives `stepUp: 'close'`.
  - `bondRollBonus`: 0→0, 19→0, 20→1, 100→5.
  - `runawayGraceMs(50)` is 86,400,000.
  - Save: an absent `bond` is valid; `bond.value: 101` is invalid.
  - Backup: schema 2 when value > 0.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): bond core, tuning and save fields`.

### Task 11: Bond from care, and runaway grace

**Files:**
- Modify: `src/core/coop.ts` (`feedPet`, `carePet`), `src/core/kitchen.ts` (`feedTreat`),
  `src/core/expeditionOps.ts` (`checkRunaways`)
- Test: `src/core/coop.test.ts`, `src/core/kitchen.test.ts`, `src/core/expeditionOps.test.ts`

**Interfaces:**
- Consumes: `addBond`, `runawayGraceMs`.
- Produces:
  - A successful feed, a pat that moved Fun, a ball, or a treat (reaction `'perky'`) each add `bondCare`.
  - Results gain an optional `bondStepUp?: BondStep`, for the toast in Task 16.
  - `checkRunaways` adds `runawayGraceMs(bondValue(e))` to `runAt`.

- [ ] **Step 1: Write failing tests:**
  - A feed adds 1 Bond.
  - A refused feed (`'full'`) adds 0.
  - A pet with Bond 100 left uncared for 72 h + 1 min doesn't run away; at 120 h + 1 min it does.
  - A pet with Bond 0 runs away at 72 h + 1 min, as today.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): bond from care and a longer runaway grace`.

### Task 12: Interactive expedition planner and settling

**Files:**
- Create: `src/core/expeditionPlan.ts`, `src/core/expeditionPlan.test.ts`
- Modify: `src/core/types.ts`, `src/core/expeditionOps.ts` (`startExpedition` uses the new planner; `settleReturns`
  calls `decideDue` first), `src/core/expedition.ts` (`revealedSteps` and `timeLeft` read the possibly-shortened
  `endsAt`; `resolveExpedition` is unchanged), `src/store/save.ts` (validate `encounters` when present)

**Interfaces:**
- Consumes: `resolveExpedition`'s data and helpers (export what's needed, without changing their behaviour),
  `bondRollBonus`.
- Produces:
  - `type Choice = { kind: 'stat'; stat: StatKey } | { kind: 'treat'; dishId: number } | { kind: 'comfort' }`.
  - `interface PendingEncounter { encId: string; stat: StatKey; roll: number; options: [StatKey, StatKey]; fear:
    boolean; at: number; closesAt: number; chosen?: Choice; result?: 'win' | 'lose' | 'comforted' | 'scared' }`.
    - `options[0]` is the encounter's stat and `options[1]` another stat, shown in shuffled order.
    - `encId` is the `ENCOUNTERS` key, used for the win and lose text.
  - `Expedition.encounters?: PendingEncounter[]`.
  - `planExpedition(input: ExpeditionInput): Expedition` plans all `n` encounters, with no truncation at a fear.
    - Each encounter's `roll` comes from `createRng(hash32('enc', seed, i))`.
    - Asides and finds (egg, trinket) are planned up front from the plan stream.
    - Encounter steps are scheduled with placeholder text. `endsAt` is the full duration.
  - `decideEncounter(exp, i, pet, choice: Choice | undefined): Expedition`. It works out the result.
    - The score is stat + trait bonus + `bondRollBonus` + the choice bonus (match 10, other 3, treat 15, comfort 0)
      + roll, against difficulty.
    - A win's food comes from that encounter's rng.
    - At a fear encounter: if comforted, success is rolled from that rng with chance `comfortBase + value/200`. On
      success, the encounter is then decided as an ordinary one with no bonus. On failure, or with no comfort, the
      result is `'scared'`.
    - `'scared'` sets `endsAt` to `at + round(expFearReturnFrac * (endsAt - at))`, drops later steps and the planned
      finds, and adds the early home line.
    - It rewrites the step text, including a "You cheered:"-style prefix when a choice was made.
  - `openEncounter(exp, now): number | undefined`: the index whose window holds `now` and that has no result.
  - `decideDue(exp, pet, now): Expedition` decides every encounter with `closesAt ≤ now` and no result, in order,
    with no choice.
  - At settlement, the consolation food is added when no encounter won.

- [ ] **Step 1: Write failing tests:**
  - Planning is deterministic, and `planExpedition` never truncates.
  - **Settling late equals settling on time:** `decideDue` at `closesAt` and at `closesAt + 3 days` give
    deep-equal trips.
  - A match choice beats the same roll unanswered whenever the unanswered score is within 10 of the difficulty.
  - The treat bonus is 15.
  - Bond 100 adds 5.
  - Scared at a fear: `endsAt` shrinks, there are no finds, and the last step is `home`.
  - With Bond 100, comfort always succeeds.
  - **A v0.6.0 trip with no `encounters`** settles exactly as `resolveExpedition` would (deep-equal report).
  - **Odds unchanged:** over 2000 seeds, the unanswered win rate is within 2 points of `resolveExpedition`'s.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement. `resolveSearch` and the existing `resolveExpedition` tests must not change.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): interactive expedition planner`.

### Task 13: Choose op (with treat toss and Bond)

**Files:**
- Modify: `src/core/expeditionOps.ts`
- Test: `src/core/expeditionOps.test.ts`

**Interfaces:**
- Produces: `chooseEncounter(coop, petId, index: number, choice: Choice, env): OpResult<{ result: PendingEncounter['result']; bondStepUp?: BondStep }>`.
  - Errors:
    - `'no-pet'`, `'not-away'`;
    - `'closed'` when the index isn't `openEncounter` at `env.now()`;
    - `'bad-choice'` when the stat isn't one of the options, comfort is chosen on a non-fear encounter, or a stat or
      treat is chosen on a fear encounter;
    - `'no-treat'`.
  - A treat choice takes one from `treats[dishId]` and doesn't touch `life.treats`.
  - Bond: `bondTreatChoice` for a treat, `bondComfort` for comfort, otherwise `bondChoice`.

- [ ] **Step 1: Write failing tests:**
  - A choice in the window decides that encounter and adds 3 Bond.
  - A treat costs one treat and adds 5 Bond.
  - Choosing after `closesAt` fails `'closed'`.
  - Comfort on a non-fear encounter fails `'bad-choice'`.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): choose op for expedition encounters`.

### Task 14: Encounter choice UI and the Coop banner

**Files:**
- Modify: `src/ui/screens/QuestScreen.tsx`, `src/ui/components/AwayPanel.tsx`, `src/ui/components/ReportCard.tsx`,
  `src/ui/screens/CoopScreen.tsx`, `src/ui/questText.ts`, `src/ui/theme.css`
- Test: `src/ui/screens/QuestScreen.test.tsx`, `src/ui/screens/CoopScreen.test.tsx`, `src/ui/questText.test.ts`

**Interfaces:**
- Consumes: `openEncounter`, `chooseEncounter`.
- Produces:
  - Choice labels in `questText.ts`: `CHOICE_LABELS: Record<StatKey, string>` = speed "Dash for it", brawn "Put your
    back into it", wits "Think it through", charm "Cheer them on". Plus "Toss a treat" and "Comfort {name}".
  - `decidesInText(ms)`, for example "Pip decides in 4 min…".
  - The Quest screen shows the open encounter's text, the two stat buttons (in seeded order), Toss a treat (only when
    any treat is in stock: it opens a small treat list), Comfort (for a fear), and the countdown. The live region
    announces "{name} needs you" once.
  - The Coop screen shows a "{name} needs you!" banner (using `Banner`) linking to `#/quest/<petId>` while any pet has
    an open encounter.
  - The report shows chosen choices.

- [ ] **Step 1: Write failing tests:**
  - An open encounter renders its buttons, and clicking one calls the op and shows the result text.
  - Toss a treat is hidden when `treats` is empty.
  - The banner shows only while an encounter is open.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): encounter choices on the Quest screen`.

### Task 15: Tuck in and Meadow visits

**Files:**
- Modify: `src/core/coop.ts` (or a new `src/core/bondOps.ts`), `src/core/care.ts` (well rested on wake),
  `src/ui/screens/PetScreen.tsx`, `src/ui/screens/MeadowScreen.tsx`
- Test: the matching `*.test.ts(x)` files

**Interfaces:**
- Produces:
  - `tuckIn(coop, petId, env): OpResult<{ bondStepUp?: BondStep }>`.
    - Errors: `'not-asleep'`, `'already-tucked'`.
    - It sets `bond.tucked` and adds `bondTuck`.
  - On waking (manual `toggleRest`, or the auto wake in `advance` if one exists), a tucked pet gets +`wellRestedFun`
    Fun and `tucked` is cleared.
  - `meadowVisit(coop, petId, action: 'pat' | 'brush' | 'ball', env): OpResult<{ bondStepUp?: BondStep }>`.
    - Errors: `'not-in-meadow'`, `'visited'`.
    - The bitmask bits are pat 1, brush 2 and ball 4, reset daily with `bond.day`.
    - It adds `bondVisit`. Needs are unchanged.
  - UI:
    - **Tuck in** on a sleeping pet's page, hidden once tucked.
    - A **Visit** button on each Meadow card, opening Pat, Brush and Toss a ball with reactions from the existing
      overlays (heart, sparkle, note). A used action is disabled for the rest of the day.

- [ ] **Step 1: Write failing tests:**
  - Tuck in twice: the second fails `'already-tucked'`.
  - Waking a tucked pet adds 10 Fun and clears `tucked`.
  - A Meadow pat then a pat again fails `'visited'`.
  - The next day it works again.
  - Needs are unchanged by visits.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): tuck in and Meadow visits`.

### Task 16: Bond on the pet page, step toasts and Bond story lines

**Files:**
- Modify: `src/ui/screens/PetScreen.tsx`, `src/ui/components/TraitCard.tsx` or a new `BondHearts.tsx`,
  `src/ui/eventToast.ts`, `src/core/expeditionPlan.ts` (Bond lines in steps from Close and up)
- Test: the matching tests

**Interfaces:**
- Produces:
  - The pet page shows 4 hearts filled by step, plus the step name: "Friendly", "Close", "Trusted" or "Best Friends".
    The accessible label is "Bond: Close, 32 of 100".
  - A toast "{name} and you are now {Step}!" whenever an op returns `bondStepUp`.
  - The planner adds one Bond line, as an `aside`, when Bond is at Close or above (from the plan stream, so it stays
    deterministic).

- [ ] **Step 1: Write failing tests:**
  - Hearts render for Bond 0, 30, 60 and 90.
  - The toast fires on `bondStepUp`.
  - A planned trip for a Bond-60 pet contains one Bond line.
  - A Bond-0 pet's trip contains none.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(bond): bond hearts, toasts and story lines`.

### Task 17: Bond e2e and v0.7.0 release

**Files:**
- Create: `e2e/bond.spec.ts`
- Modify: `package.json` + lock (`0.7.0`)

- [ ] **Step 1:** Write `bond.spec.ts`, running offline with a controlled clock (as the existing quest e2e does):
  - send a pet on an expedition;
  - advance to the first encounter;
  - see the Coop banner;
  - choose on the Quest screen;
  - see the result and Bond rise on the pet page;
  - tuck in a sleeping pet.
- [ ] **Step 2:** Run the gate. Expect all PASS.
- [ ] **Step 3:** Run `npm version 0.7.0 --no-git-tag-version`, then commit.
- [ ] **Step 4:** Release the same way as Task 9, with `v0.7.0`.
