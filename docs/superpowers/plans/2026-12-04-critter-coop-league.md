# Spar League Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Computer opponents for sparring: an 8-tier × 3-opponent League climbed per pet, plus an always-there Sparring partner.

**Architecture:**
- A script generates 24 frozen opponent snapshots into `src/data/league.ts`.
- `src/core/league.ts` holds the league rules: tiers, progress, the partner generator, and payload builders.
- `applySpar` gains two modes, `'league'` and `'partner'`, that reuse the existing fight, needs, food-cap and repeat
  logic.
- The Spar screen gets League and Sparring-partner opponent panels.

**Tech Stack:** TypeScript, Preact + signals, Vitest, Playwright, vite-node scripts.

**Spec:** `docs/superpowers/specs/2026-12-04-critter-coop-league-design.md` (builds on
`docs/superpowers/specs/2026-12-02-critter-coop-sparring-design.md`).

## Global Constraints

- Sim v1 (`simulateSpar`), the spar and share code formats, `SAVE_SCHEMA = 1` and every file under `tests/fixtures/`
  are frozen. Never edit them.
- `LEAGUE_COOP_ID = 'ffffffff'`: 8 lowercase hex, because spar codes store the coop id as 4 bytes. League and partner
  modes validate the opponent themselves and never rely on the own-code check.
- Each opponent is a normal `SparPayload` built through the existing round-trip normalisation. Stats are clamped
  0–100.
- Rewards:
  - Ribbon only for the first win against each league opponent (at most 24 per pet).
  - Every computer fight counts toward the shared `TUNING.sparRewardsPerDay` (3) food cap.
  - Fun +15, energy −10.
  - League fights train Charm; partner fights don't.
  - Computer opponents are never added to `rivals`.
- Save: `PetLife.league?: { tier: number; beaten: number[]; champion?: true }`. Optional; absent means tier 1 with
  nothing beaten.
  - `tier` is 1..8; `beaten` holds unique opponent indexes 0..23.
  - The validator accepts only that shape when the field is present.
- Fully offline: no network calls.
- Tier names: 1 Sprout · 2 Pebble · 3 Clover · 4 Acorn · 5 Brook · 6 Thistle · 7 Summit · 8 Champion.
- Opponent index = (tier − 1) × 3 + (slot − 1).
- UI copy is plain, short and friendly, like the existing spar screens. Use real buttons, labels and reduced-motion
  safety.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`.

## Review Focus

1. An old save, or a pet with no `league` field, opens the League at tier 1 without crashing.
2. A save with a malformed `league` field (tier 0, tier 9, duplicate or out-of-range `beaten`) is rejected the same way
   other damaged fields are. Test this in Task 2.
3. Rematching a beaten opponent, or reloading after a fight (a `sparSeen` repeat), never grants a second ribbon or a
   second unlock. Test this in Task 2.
4. A tired, sleeping, away or meadow pet can't start a league or partner fight, and the screen says why. Test this in
   Task 3.
5. A coop whose own id happens to be `ffffffff` can still fight league opponents. Test this in Task 2.

---

### Task 1: Frozen league table + league rules + balance

**Files:**
- Create: `scripts/make-league.ts`, `src/data/league.ts`, `src/core/league.ts`, `src/core/league.test.ts`
- Modify: `src/data/index.ts` (export the league table), `package.json` (script `"league": "vite-node scripts/make-league.ts"`)

**Interfaces:**
- Produces, in `src/data/league.ts`:
  - `export interface LeagueOpponent { index: number; tier: number; slot: 1 | 2 | 3; trainer: string; pet: Pet }`
  - `export const LEAGUE: readonly LeagueOpponent[]` (24 entries, index order)
  - `export const LEAGUE_TIER_NAMES: readonly string[]` (8 names)
- Produces, in `src/core/league.ts`:
  - `export const LEAGUE_COOP_ID = 'ffffffff'`, `export const LEAGUE_TIERS = 8`
  - `export interface LeagueProgress { tier: number; beaten: number[]; champion?: true }`
  - `export function progressOf(life: PetLife): LeagueProgress` returns `{ tier: 1, beaten: [] }` when absent.
  - `export function opponentsOfTier(tier: number): readonly LeagueOpponent[]`
  - `export function canChallenge(p: LeagueProgress, index: number): boolean` is true when the opponent's tier ≤
    `p.tier`.
  - `export function afterWin(p: LeagueProgress, index: number): { progress: LeagueProgress; firstWin: boolean; tierUp: number | null; champion: boolean }`
    - Adds the index to `beaten` once.
    - When all 3 of `p.tier`'s opponents are beaten and the tier is below 8, raises the tier by one and returns it as
      `tierUp`.
    - When all 3 of tier 8's opponents are beaten, sets `champion` (the returned `champion` is true only the first
      time).
  - `export function leaguePayload(index: number, env: Env): SparPayload` builds the opponent snapshot with
    `senderCoopId: LEAGUE_COOP_ID`, `senderCoopName: trainer`, and a `pickPlan` plan from a fresh nonce. It reuses the
    exact approach of `opponentPayload` in `src/core/sparOps.ts`, so export or share that helper rather than copying
    it.
  - `export function partnerPayload(mine: Pet, env: Env): SparPayload` builds a fresh pet:
    - species, form and pattern random from the base species;
    - each stat is mine ±5 (integer, uniform), clamped 0..100;
    - two random rollable traits, a generated name, stage `'adult'`;
    - a random 12-hex id that differs from `mine.id`;
    - `senderCoopId: LEAGUE_COOP_ID`, `senderCoopName: 'Sparring partner'`;
    - a `pickPlan` plan. All randomness comes from `env`.

- [ ] **Step 1:** Write `scripts/make-league.ts`.
  - It is deterministic, using a fixed seed, fixed ids derived from the seed, and fixed timestamps.
  - It builds 24 opponents with `rollPet`, then overrides the stage to `'adult'` and sets each tier's stats band and
    traits.
  - No species repeats within a tier, and only base species are used (no hybrids).
  - Trainer names are "Coach <Name>", from the name generator.
  - It writes `src/data/league.ts` as a literal table, with a header comment saying the table is frozen and
    append-only.
  - Record the chosen stat bands in the script.
- [ ] **Step 2:** Write `src/core/league.test.ts`.
  - The table is pinned: `hash32(JSON.stringify(LEAGUE))` equals the literal value, with a comment that it is frozen.
  - It has 24 entries with index/tier/slot consistent, and ids that are unique, 12-hex and adult.
  - Every species, form, pattern, trait and fear exists in the content tables.
  - Each encodes and decodes through `encodeSparCode` unchanged.
  - Average stat strictly rises tier by tier.
  - `afterWin`:
    - first-win only;
    - tier up after the third distinct win;
    - no tier up from rematches in earlier tiers;
    - champion exactly once.
  - `canChallenge` locks later tiers.
  - `partnerPayload`: stats are within ±5 of mine and clamped (test a pet with a stat of 98 and one of 2), the id
    differs, and it is deterministic for a given `testEnv` seed.
- [ ] **Step 3: Balance test.** In `src/core/league.test.ts`, add `describe('balance')`. It uses at least 400 fights
  per check, with fresh nonces from a seeded RNG and `pickPlan` for both sides. The challenger is a fixed adult pet
  with the given flat stats and two neutral traits.
  - All stats 25 wins **≥ 60%** against each tier-1 opponent and **≤ 35%** against each tier-3 opponent.
  - All stats 50 wins **40–60%** against each tier-8 opponent.
- [ ] **Step 4:** Tune the bands in the script and regenerate until Steps 2–3 pass. Then pin the hash. Run
  `npx vitest run src/core/league.test.ts` and expect PASS.
- [ ] **Step 5:** Commit with the message `feat: frozen spar league table and league rules`.

### Task 2: League and partner fights in applySpar + saved progress

**Files:**
- Modify: `src/core/sparOps.ts`, `src/core/types.ts` (`PetLife.league?`), `src/store/save.ts` (validator),
  `src/core/sparOps.test.ts`, `src/store/save.test.ts`

**Interfaces:**
- Consumes everything Task 1 produces.
- Produces:
  - `SparMode = 'friend' | 'practice' | 'rival' | 'league' | 'partner'`
  - `applySpar(coop, { mode: 'league', mine, theirs, leagueIndex }, env)` and
    `applySpar(coop, { mode: 'partner', mine, theirs }, env)`
  - The success result gains `league?: { firstWin: boolean; tierUp: number | null; champion: boolean }` (present for
    league mode only), and `ribbon` is true only on a first win.

- [ ] **Step 1: Write the failing tests** in `src/core/sparOps.test.ts`:
  - a league fight with `leagueIndex` 0 applies needs and the food cap;
  - a win marks it beaten and gives a ribbon; a rematch win gives no ribbon;
  - three distinct tier-1 wins move the pet to tier 2;
  - `leagueIndex` 3 (tier 2) on a tier-1 pet is refused with `'locked'`;
  - a `theirs` whose pet doesn't match `LEAGUE[leagueIndex]`, or whose senderCoopId isn't `LEAGUE_COOP_ID`, is refused
    with `'bad-opponent'`;
  - a coop with `coopId 'ffffffff'` can still fight league and partner opponents;
  - a partner fight gives no ribbon, no Charm and no league change, but counts toward the food cap;
  - a partner whose senderCoopId isn't `LEAGUE_COOP_ID`, or whose pet id is one of mine, is refused with
    `'bad-opponent'`;
  - neither mode touches `rivals`;
  - a `sparSeen` repeat changes nothing;
  - a league win trains Charm;
  - readiness refusals (`tired`, `asleep`, `in-meadow`) apply.

  To get a guaranteed win or loss, search nonces in the test with a seeded env, or use a strong challenger pet.
- [ ] **Step 2:** Run `npx vitest run src/core/sparOps.test.ts` and expect FAIL.
- [ ] **Step 3:** Implement in `applySpar`.
  - League and partner skip the own-code check and validate as above.
  - The ribbon rule is `mode === 'league' && won && firstWin`, or `(mode === 'friend' || mode === 'rival') && won` as
    today.
  - Charm trains for friend, rival and league.
  - Write `life.league` via `afterWin` on a league win. Leave it untouched on a loss.
- [ ] **Step 4:** Add the save validator for `PetLife.league`:
  - `tier` is an integer 1..8;
  - `beaten` is an array of unique integers 0..23;
  - `champion` is absent or `true`.

  In `src/store/save.test.ts`, test that a valid one loads, that absent loads, and that the malformed cases are
  rejected the way other damaged pet fields are (match the existing pattern in that test file).
- [ ] **Step 5:** Run `npx vitest run src/core src/store` and expect PASS. Run `npm test`: all tests pass, fixtures
  unchanged.
- [ ] **Step 6:** Commit with the message `feat: league and sparring-partner fights`.

### Task 3: Spar screen League + Sparring partner, result lines, pet screen line

**Files:**
- Modify: `src/ui/screens/SparScreen.tsx`, `src/ui/components/sparParts.tsx` (if shared pieces fit there),
  `src/ui/screens/PetScreen.tsx`, `src/ui/screens/SparScreen.test.tsx`, `src/ui/screens/PetScreen.test.tsx`, CSS in
  `src/ui/theme.css` only if needed

**Interfaces:**
- Consumes `LEAGUE`, `LEAGUE_TIER_NAMES`, `progressOf`, `opponentsOfTier`, `canChallenge`, `leaguePayload`,
  `partnerPayload`, and `applySpar` modes `'league'`/`'partner'` with the `league` result field.

- [ ] **Step 1: Write the failing tests** in `SparScreen.test.tsx`:
  - the opponent choices include buttons "League" and "Sparring partner";
  - League shows "Tier 1 Sprout" and the three tier-1 opponents by name with species, with locked tiers marked;
  - picking an opponent, then the plan, then fighting reaches a result;
  - a first win shows "+1 ribbon" text, and a win completing the tier shows "Tier 2 Pebble unlocked!";
  - Sparring partner fights reach a result with no ribbon line;
  - a tired pet sees the existing refusal text for both.

  In `PetScreen.test.tsx`: a pet with `league { tier: 3 }` shows "League: Tier 3 Clover", and a champion shows
  "League Champion".

  Follow the existing patterns in these test files for driving fights (Skip to result).
- [ ] **Step 2:** Run the two test files and expect FAIL.
- [ ] **Step 3:** Implement, following spec §7.
  - Reuse the existing opponent-choice, plan, playback and result flow (the Rival flow is the closest model).
  - The League panel shows the current tier, the ribbons count, the 3 opponents (a beaten mark, opening an
    opponent's card shows its stats and traits), and a tier strip where earlier tiers can be opened for rematches.
  - The result shows the first-win ribbon line and the tier-up or champion line.
  - Rematch keeps the same partner snapshot.
- [ ] **Step 4:** Run `npm test` (all pass) and `npm run build` (clean).
- [ ] **Step 5:** Commit with the message `feat: League and Sparring partner on the Spar screen`.

### Task 4: e2e, version, release

**Files:**
- Create: `e2e/league.spec.ts`
- Modify: `package.json` (version `0.3.0`)

- [ ] **Step 1:** Write `e2e/league.spec.ts`, offline, using the helpers `freshPage` and `onboard`:
  - fight the Sparring partner and reach a result;
  - open League and see Tier 1 Sprout with three opponents;
  - fight a tier-1 opponent and reach a result showing either a win with "+1 ribbon" or a loss line.

  Assert the screen doesn't crash and the record updates. Don't depend on who wins.
- [ ] **Step 2:** Run `npx playwright test` and expect all to pass.
- [ ] **Step 3:** Bump the version to 0.3.0. Commit with the message `test: league e2e; v0.3.0`.
- [ ] **Step 4 (controller):** Release:
  - open a PR into `next`, wait for CI, merge;
  - open a PR from `next` into `main`, wait for CI, merge;
  - watch the deploy, confirm the live bundle shows 0.3.0;
  - run `gh release create v0.3.0`.

  If CI hangs on the Playwright install, cancel the run and rerun it.
