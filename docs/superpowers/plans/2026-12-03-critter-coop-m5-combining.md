# Critter Coop: Milestone 5 (Combining, Secret Recipes and Hybrids) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two Adult Coop pets can be combined to lay an egg. Eight secret species pairs hatch one of 8 new hybrid species, each with its own Baby and Adult art. Any other pair hatches a baby of one parent's species that blends both parents. Live v0.1.0 pets, saves and codes must keep working unchanged, and a hybrid sent to a friend still on v0.1.0 must be refused with "needs a newer Critter Coop", never misread.

**Architecture:**
- Hybrids are **ordinary species rows** appended to `SPECIES` (IDs 13–20, `kind: 'hybrid'`), with forms, patterns and sprite sheets like every other species. So the share code, save, renderer, sprite pipeline, spar and expeditions need no new code paths. A v0.1.0 decoder already answers `unknown-content` for any species it doesn't know, which M2 proved in CI for species 7–12.
- Recipes are a new append-only content table, `RECIPES` (`src/data/recipes.ts`): an unordered pair of base species and the hybrid it makes.
- Combining is one pure op, `combinePets` in `src/core/combine.ts`. It checks both parents, spends the cost, starts each parent's cooldown (`PetLife.combinedAt`), decides the egg's species at lay time, records a found recipe in `CoopState.recipes`, and adds a two-parent `Egg`. Hatching is unchanged in `tick`. `rollChild` sends two-parent eggs to the new `rollBlend`, and the one-parent and no-parent paths are untouched.
- The UI is a new route `#/combine/<id>` reached from a **Combine** button on an Adult's pet page: pick a partner, confirm, see the result.

**Tech Stack:** unchanged from M4. TypeScript (strict), Vite, Preact + `@preact/signals`, Vitest + Testing Library + fake-indexeddb, Playwright (with `page.clock`), the `pngjs` sprite pipeline. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-design.md`: §2 (8–10 hybrids with Egg/Baby/Adult art; no part fusion), §5.1 (only Coop pets combine), §5.2 (eggs come from combining), §5.4 (rare 1 in 64), §5.9 (combining and secret recipes, all of it), §5.10 (Journal: only the discovery record it will read), §6.3 (backward clock never punishes), §7.1 (single-parent eggs don't pass rarity), §7.2 (append-only tables, two-parent lineage), §7.3 (unknown species → "Update Critter Coop"), §9 (Cozy 16-colour, role recolouring, 16×16 / 24×24), §11 (recipe lookup and blending tests, compat fixtures). The M1–M4 plans, whose Global Constraints still bind.

**Scope of this plan (M5):**
- **In:**
  - the hybrid species rows and the recipe table;
  - two-parent inheritance;
  - the combine op, cost, cooldown and egg cap;
  - the recipe discovery record that M6 reads;
  - save validation, M5 fixtures and the v0.1.0 compat checks;
  - Baby and Adult art for the 8 hybrids;
  - the Combine screen, toasts and sound;
  - an offline e2e test of combining a secret recipe.
- **Out:** the Journal, silhouettes, recipe list and family trees (M6). Recipe hints. Combining across devices.
- **Release cadence (owner, 2026-12-03):** M2 to M6 are built first and released once, after M6. M5 is built on the branch `m5-combining`, which the controller creates from `next`, and it ends by merging into `next` through a PR. M5 does **not** merge to `main`, deploy, tag or bump `package.json` (it stays `0.1.0`).

## Calls made in this plan

The spec leaves these open as "(call)" or "left to the builder". Every number lives in `src/data/tuning.ts` (`TUNING`), so the owner can override it.

| Call | Value |
|---|---|
| Who can combine | Two **different** pets, both `stage: 'adult'`, both in the Coop (`place: 'coop'`), home (not away, not run away), awake, with Energy ≥ `combineMinEnergy` = 30, and both off cooldown. The checks reuse `readiness` (`in-meadow`, `ran-away`, `away`, `asleep`, `tired`), then add `baby` and `cooldown`. |
| Friends | **Same coop only.** Spec §5.9 says "friends' copied pets count as parents", and a copy adopted from a friend is a normal pet in your coop, so it combines like any other. **No new share-code kind**: a cross-device combine would need a new kind that v0.1.0 calls `newer-version`, and the copy flow already gives friends a way to mix lines. |
| Cost | Each parent spends `combineEnergy` = 15 Energy and gains `combineFun` = 10 Fun (capped at 100). It counts as care: `lastCareAt = now`. No food, items or currency (spec §5.5). |
| Cooldown | `combineCooldownMs` = 86 400 000 (24 h, wall clock, spec §5.9), per pet, in `PetLife.combinedAt` (the time of the last combine). Ready when `now ≥ combinedAt + 24 h`, **or `now < combinedAt`**: a clock moved backwards counts as ready (spec §6.3, no anti-cheat). A copy arrives with no `combinedAt`, so it's ready. Meadow time counts toward the cooldown, because it's wall-clock time. |
| Egg cap | Refused with `basket-full` when `coop.eggs.length ≥ TUNING.expEggCap` (8), the cap expeditions already use. Nothing is spent on a refusal. The egg goes into the incubator if a slot is free (`incubatorSlots` = 2), otherwise into the basket, exactly as an adopted egg does. |
| What it lays | One `Egg`: `id = newEggId(env)`, `hatchSeed = env.randomU32() >>> 0`, `parents = [a, b]` (genes plus `ParentRef`; `a` is the pet whose page the player started from), `origin = { coopId, coopName, how: 'hatched' }`. **`how` stays `'hatched'`**, because v0.1.0's save validator rejects any other value. The two parents are in `lineage` instead. Both parents stay (spec §5.9). |
| The egg's species | Decided when the egg is laid, so the result card can say "secret recipe": `combineSpecies(a, b, rng)` with `rng = createRng(hash32('combine', hexToBytes(eggId)))`. If both are **base** species (not `kind: 'hybrid'`) and `findRecipe(a, b)` matches, the hybrid's ID. Otherwise `a` or `b` with 50% each, which gives that species when they're the same. |
| Hybrids as parents | Spec §5.9: a hybrid never triggers a recipe. Hybrid + anything gives a blended baby of one parent's species, which may be the hybrid. A hybrid's egg code (Send an egg) works like any species: a one-parent egg of that hybrid. |
| Hybrids elsewhere | `starter: false`, and in no place's egg pool, so combining is the only way to make one (and adopting a friend's). They train, explore, play and spar like any pet. Spar sim v1 never reads species. |
| Two-parent inheritance (`rollBlend`) | The child's species `S = egg.speciesId`. For each "pick a parent" draw, `rng.int(2)` chooses parent 0 or 1. **Rare:** `chance(rareChance × (same ? 2 : 1))`, where `same` = both parents have species `S`; a rare result picks a rare form of `S`. Rare parents never pass rarity on (spec §7.1). **Form:** pick a parent; with 75% take its `formId` if `S` has that ID as a **normal** form, otherwise a random normal form of `S`. Forms 1–3 are normal in every species, so a cross-species or hybrid child echoes a parent's colourway slot. **Pattern:** pick a parent; with 60% take its `patternId` if `S` has it, otherwise `rollPattern`. **Size:** 40% parent 0, 40% parent 1, 20% fresh. **Traits:** pool = both parents' *rollable* traits, deduplicated. Each slot takes a random pool trait (not already chosen) with 60%, otherwise a fresh rollable trait; the two stay distinct. So Aloof and Clingy (M4 drift) are never inherited. **Quirk:** 40% parent 0, 40% parent 1, 20% fresh. **Stats** and the other genes (foods, game, fear, habit, speech) roll fresh, as every newborn does. `lineage` = both parent refs. |
| One-parent and no-parent eggs | `rollChild` is unchanged for them, so every egg already in a save or a code hatches exactly as it would have in M4. |
| Hybrid list | 8 hybrids, IDs 13–20, one per spec placeholder pair, so every base species is in one or two recipes. Names are original (table in Task 1). |
| Recipes | `RECIPES`, IDs 1–8, `{ id, key, a, b, hybrid }` with `a < b` (species IDs), `key = '<keyA>-<keyB>'`. Lookup is unordered. Appended to `CONTENT_TABLES` and `content-ids.v1.json`. |
| Discovery | A recipe is **found** when combining lays its egg: `coop.recipes[recipeId] = now`, first time only. The result card says it's new. The hybrid's name is revealed at hatch. **M6 interface:** `coop.recipes` (recipe ID → found time) plus `foundRecipeIds(coop)`. Species seen are already in `coop.registry` (every pet owned or seen in a code, with its species), so M5 adds no species record. |
| Hints | None in M5. The Combine screen shows "Secret recipes found: <n> of 8". Recipes stay secret until tried (spec §5.9). |
| Hybrid art | **Hand-drawn, one sheet per form, in the existing pipeline**: `art/sprites/<key>.txt` (16×16, 6 frames) and `art/sprites/adult/<key>.txt` (24×24, 9 frames with 3 pattern masks). The 8 roles mean every form and rare form recolours them, as for base species. **Not composed from parent parts:** spec §2 makes part fusion a non-goal, the base sprites aren't drawn in swappable parts, and a composed sprite would never fit the outline rules or the frame poses. Each hybrid is drawn as one creature that reads as both parents (Task 5 art direction). Two hybrids per task (2 Baby + 2 Adult sheets), which matches an M4 art task. **Eggs** use the shared egg sprite recoloured with the hybrid's form 1, as every species does. |
| v0.1.0 friends | Hybrid copy, egg and spar codes, and any code whose pet has a hybrid **parent**, decode as `unknown-content` on v0.1.0 ("This pet needs a newer Critter Coop" with the Update button). A blended child of two species-1–6 parents decodes there exactly, because a 2-parent lineage is part of v1. Proved in CI by `scripts/compat-v010.sh` (Task 4). |
| Toasts | Hatching a hybrid: "<name> hatched! It's a brand-new <Species>." (plus the existing Meadow sentence if the Coop is full). Combining shows its own result card, not a toast. |
| Sound | sfx `combine`: two square-wave notes rising to a third, about 100 ms each (E5 G5 C6). |

## Global Constraints

- Every M1–M4 Global Constraint binds. These carry over verbatim:
  - The address is `https://crittercoop.com/`; hash routing only.
  - No runtime network requests except the app's own static files.
  - 16-colour palette, with plum outlines and never black.
  - `src/core` and `src/data` must not import from `src/ui`, `src/render` or `src/store`, and must not touch `window` or `document`. All time and randomness come through `Env` or are derived from stored data. Core never reads a clock.
  - All art, names and copy are original.
  - License: PolyForm Noncommercial 1.0.0.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Frozen since v0.1.0 (live):**
  - share code v1, including spar kind 2. `src/core/sharecode.ts` encode and decode bodies are not edited. Hybrids use the existing species byte, and two-parent lineage is already in v1;
  - spar sim v1 (`src/core/spar.ts`, `SPAR_TRAIT_EFFECTS` and `SPAR_LEANS` are not edited);
  - save schema 1 (`SAVE_SCHEMA` stays `1`). `Origin.how` stays `'hatched' | 'copy' | 'egg'` and `Place` stays `'coop' | 'meadow'`;
  - `tests/fixtures/sharecodes.v1.json`, `save.v1.json` and `spar.v1.json` stay **byte-identical** to tag `v0.1.0`;
  - `tests/fixtures/content-ids.v1.json` is append-only: every existing row stays, in order. M5 appends the hybrid species, forms, patterns and recipe rows.
- **Stats stay integers in 0..100, and training and growth never take one above 50** (`statTrainCap`). Combining never changes a stat. Newborns roll 10..40.
- **Adult sizing:** every pet canvas uses `PET_CANVASES` and `spriteSize` (M4). Hybrids are 16×16 Babies and 24×24 Adults, with feet on row 15 (Baby) and row 22 or 23 (Adult), so the M4 fit test covers them unchanged.
- **Coop lanes:** 4 Coop slots (`coopSlots`), 2 incubator slots, 8 eggs in all (`expEggCap`). The Meadow is unlimited and time-frozen. A hatchling goes to the Coop if there's room, otherwise the Meadow (unchanged `tick`).
- **New save fields are optional and deeply validated.** `PetLife.combinedAt` stays absent until the pet first combines. `CoopState.recipes` is filled with `{}` by `migrate` when absent, like `trinkets`. Present but malformed → `SaveError('invalid')`. v0.1.0's validator ignores unknown keys (pinned by the compat check in Task 4).
- **Append-only content.** Hybrids are appended to `SPECIES`, and recipes go in the new `RECIPES` table. Every existing row, including forms, patterns and pattern pixels of species 1–12, stays unchanged.
- **Offline.** New PNGs sit in `public/sprites/`, which the Workbox glob `**/*.png` precaches. `npm run build` (including `check-dist`) must pass.

## Review Focus

1. **The same combine applied twice.** A `runOp` stale-write retry re-runs the op on a reloaded coop, or two tabs combine the same pair. Exactly one egg is laid, and the second attempt is refused with `cooldown`. Tested in Task 3 (`combining the same pair again is refused with cooldown`, `a refused combine changes nothing`).
2. **A full basket, or a busy partner.** With 8 eggs, or a partner asleep, tired, away or in the Meadow, the combine is refused with a clear reason, nothing is spent and no cooldown starts. The partner list shows why each pet can't combine. Tested in Task 3 (`basket-full spends nothing`, the refusal table) and Task 9 (`the partner list explains each refusal`).
3. **A drifted or rare parent.** An Aloof or Clingy parent never passes that trait on, a child's traits are always distinct and rollable, and a rare parent doesn't make rare babies more likely. Tested in Task 2 (`drift traits are never inherited`, `rare parents do not pass rarity on`).
4. **A hybrid, or a hybrid's child, sent to a friend still on v0.1.0.** It must say "needs a newer Critter Coop", never crash or misread. A blended child of two old-species parents must still decode exactly and spar identically. Tested in Task 4 (`v010-reads-m5.compat.ts`).
5. **The device clock moved backwards after a combine.** The cooldown must not lock the pet for longer than 24 h. Tested in Task 3 (`a clock before combinedAt counts as ready`).

---

### Task 1: Hybrid species and the recipe table

**Files:**
- Create: `src/data/recipes.ts`, `src/data/recipes.test.ts`
- Modify: `src/data/species.ts` (append IDs 13–20; `kind` gains `'hybrid'`), `src/data/index.ts` (export `RECIPES`, `findRecipe`, `isHybrid`; `CONTENT_TABLES.recipes`), `tests/fixtures/content-ids.v1.json` (append rows only), `src/data/content.test.ts`, `src/render/petRenderer.ts` (a missing Baby sheet no longer fails `preloadSprites`), `src/render/art.test.ts` (`ART_PENDING`), `src/core/sharecode.test.ts`

**Interfaces:**
- Consumes: `SPECIES`, `form`, `patterns`, `box` helpers in `species.ts`.
- Produces:

```ts
// species.ts
export interface SpeciesDef { …; kind: 'real' | 'fantasy' | 'hybrid'; … }
// recipes.ts
export interface RecipeDef { id: number; key: string; a: number; b: number; hybrid: number }  // a < b, both base species
export const RECIPES: readonly RecipeDef[];
export function findRecipe(a: number, b: number): RecipeDef | undefined;   // unordered; undefined if either is a hybrid or a === b
export function isHybrid(speciesId: number): boolean;                    // getSpecies(id)?.kind === 'hybrid'
```

**Hybrids and recipes (pinned IDs and keys; content-IDs freeze them):**

| Species ID | key | name | recipe ID | recipe key (a + b) | forms 1, 2, 3 (normal), 4 (rare) | patterns 1, 2, 3 |
|---|---|---|---|---|---|---|
| 13 | `emberfox` | Emberfox | 1 | `fox-phoenix` | cinder, ashen, dawnfire, supernova | flame-tail, blaze, ember-dots |
| 14 | `wyrmlotl` | Wyrmlotl | 2 | `axolotl-dragon` | coral, lagoon, stormgill, abyssal | gill-frills, belly-bands, freckles |
| 15 | `thistlehog` | Thistlehog | 3 | `mossling-hedgehog` | thistle, briar, burr, bloomspine | flower-tips, belly, lichen |
| 16 | `hootalope` | Hootalope | 4 | `owl-jackalope` | hazel, snowdrift, twilight, starhorn | antler-tips, speckles, mask |
| 17 | `puddleguin` | Puddleguin | 5 | `slime-penguin` | slushy, minty, berry, glacier | bib, bubbles, flipper-tips |
| 18 | `rustgriff` | Rustgriff | 6 | `red-panda-griffin` | rust, cocoa, storm, sunwing | ringtail, mane, wing-bars |
| 19 | `sunjelly` | Sunjelly | 7 | `slime-phoenix` | flare, dawn, honey, corona | core, ember-dots, swirl |
| 20 | `bogalotl` | Bogalotl | 8 | `axolotl-mossling` | bog, fern, peach, glowcap | clover, gill-tips, sprouts |

- Every hybrid has `kind: 'hybrid'` and `starter: false`. Form names are title case of the key, for example `'Dawnfire'`. Pattern 0 is `none`.
- **Form colours:** pick palette indices 0..15 so that each normal form mixes its two parents' matching forms. For example, Emberfox cinder = fox red's main with phoenix flame's accent and extra. Outline is 0 or 1. The rare form uses lavender (13) or frost (15) for its main colour, like the base rares.
- **Pattern pixels:** `[]` for now. Each art task fills them in from its `idle0`. The content-ID fixture freezes only IDs and keys, not pixels.

- [ ] **Step 1: Write the failing tests:**
  - `recipes.test.ts`:
    - `findRecipe is unordered`: `findRecipe(1, 10)` and `findRecipe(10, 1)` are both recipe 1 with `hybrid: 13`;
    - `no recipe for a same-species pair, an unlisted pair, or a hybrid`: `(1, 1)`, `(1, 2)`, `(13, 10)` → `undefined`;
    - `every recipe joins two base species into a hybrid`: `a < b`, both `kind !== 'hybrid'`, `hybrid` is `kind === 'hybrid'`;
    - `each hybrid has exactly one recipe, and every base species is in one or two`;
    - `isHybrid`: 13 → true, 1 → false, 200 → false.
  - `content.test.ts`: the existing tests now cover `recipes` and the 8 hybrids (forms, patterns, palette). Add `hybrids are not starters and in no place's egg pool` (read `PLACE_TUNING[*].eggs`).
  - `sharecode.test.ts`: `hybrid round-trip`: for IDs 13–20, roll with `rollPet`, then encode and decode as copy and as egg; deep-equal after minute rounding. Extend `species 200 is unknown-content` to also check species 21.
  - `art.test.ts`: add `const ART_PENDING = new Set(['emberfox', 'wyrmlotl', 'thistlehog', 'hootalope', 'puddleguin', 'rustgriff', 'sunjelly', 'bogalotl'])`. The Baby sheet, pixel, pattern and adult tests skip species in it. Tasks 5–8 remove keys, and Task 8 deletes it.
- [ ] **Step 2:** Run `npx vitest run src/data src/core/sharecode src/render/art`. Expected: FAIL.
- [ ] **Step 3:** Implement. Append the hybrid rows to `SPECIES` after griffin. Append to `content-ids.v1.json`, before the closing `]`: `species` 13–20, then for each hybrid its `forms.<key>` rows and its `patterns.<key>` rows (with `0 none`), then `recipes` 1–8. In `preloadSprites`, catch a failed Baby sheet load per species, as the adult load already does.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Then run `git diff v0.1.0 -- tests/fixtures/content-ids.v1.json | grep '^-[^-]'`. Expected: PASS, and no output apart from the one line that gained a trailing comma.
- [ ] **Step 5:** Commit: `feat(data): eight hybrid species and the secret recipe table`

---

### Task 2: Two-parent inheritance

**Files:**
- Modify: `src/core/generate.ts`, `src/core/generate.test.ts`, `src/data/tuning.ts`

**Interfaces:**
- Consumes: `findRecipe`, `isHybrid` (Task 1); `createRng`, `Rng`; the private helpers in `generate.ts` (`rollNormalForm`, `rollRareForm`, `rollPattern`, `rollStats`, `rollPersonality`, `SIZES`, `ROLLABLE_TRAITS`).
- Produces:

```ts
// data/tuning.ts: TUNING additions
sameSpeciesRareMul: 2,
blendFormInherit: 0.75, blendPatternInherit: 0.6, blendTraitInherit: 0.6,
// core/generate.ts
export function combineSpecies(a: number, b: number, rng: Rng): { speciesId: number; recipeId?: number };
  // recipe (both base) → { speciesId: hybrid, recipeId }; else a or b via rng.int(2)
export function rollBlend(a: { id: PetId; egg: Egg; now: number }): Pet;  // egg.parents.length === 2; throws otherwise
// rollChild: parents.length === 2 → rollBlend; 0 and 1 unchanged
```

`rollBlend` follows the "Two-parent inheritance" row of the Calls table, drawing from `createRng(egg.hatchSeed)` in this order: rare, form, pattern, size, trait 1, trait 2, quirk, stats, the remaining personality genes, name. The order is free (the result is stored), but pin it so the tests are repeatable.

- [ ] **Step 1: Write the failing tests** in `generate.test.ts`. Build two-parent eggs by hand from `rollPet` parents.
  - `rollChild with one parent is unchanged`: a 50-seed snapshot of `rollChild` taken **before** the change, committed inline as expected values (species, form, pattern, size, traits).
  - `combineSpecies finds the recipe either way round`: `(1, 10)` and `(10, 1)` → `{ speciesId: 13, recipeId: 1 }` for every seed.
  - `a non-recipe pair gives either parent's species about equally`: `(1, 2)` over 2,000 seeds, fox 45–55%.
  - `a hybrid parent never makes a recipe`: `(13, 10)` → 13 or 10, never `recipeId`.
  - `the child resembles both parents`: fox red/socks × fox arctic/blaze over 4,000 seeds. Form is red or arctic in at least 70% of non-rare children, and each appears at least 30%. Pattern is socks or blaze in at least 55%.
  - `a cross-species child takes a parent's colourway slot`: fox form 2 × owl form 3, child species fox, over 2,000 seeds. Form 2 or 3 in at least 65% of non-rare children.
  - `same-species parents have twice the rare chance`: 64,000 seeds. Same species: 1,500–2,500 rare. Mixed species: 700–1,300.
  - `rare parents do not pass rarity on`: two rare foxes over 5,000 seeds, under 5% rare (the doubled base rate is about 3.1%).
  - `drift traits are never inherited`: parents `[aloof, brave]` × `[clingy, shy]` over 2,000 seeds. Traits are never 21 or 22, always distinct and rollable, and brave or shy appears in at least 60%.
  - `a hybrid egg hatches the hybrid`: an egg with `speciesId: 13` and fox + phoenix parents gives `genes.speciesId === 13` and a form that exists on Emberfox.
  - `lineage holds both parents and origin comes from the egg`.
  - `invariants hold over 2,000 blended seeds`: the same checks as the M1 invariant test (stats 10..40, foods distinct and non-basic, name in the charset).
- [ ] **Step 2:** Run `npx vitest run src/core/generate`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS, including every fixture test.
- [ ] **Step 5:** Commit: `feat(core): two-parent eggs blend both parents`

---

### Task 3: The combine op, cooldown and discovery record

**Files:**
- Create: `src/core/combine.ts`, `src/core/combine.test.ts`
- Modify: `src/core/types.ts` (`PetLife.combinedAt?`, `CoopState.recipes?`), `src/data/tuning.ts`, `src/core/coop.ts` (export the private helpers `combine.ts` needs: `refOf`, `registerPet`, `incubatingCount`; no behaviour change)

**Interfaces:**
- Consumes: Task 2 (`combineSpecies`); `readiness`, `advance` (`needs.ts`); `newEggId`, `Env`; `hash32`, `hexToBytes`, `createRng`; `withEntry`.
- Produces:

```ts
// types.ts
// PetLife gains:  /** Wall-clock time of this pet's last combine (M5); absent until then. */ combinedAt?: number;
// CoopState gains: /** Secret recipes found (M5): recipe id → time first found. Filled with {} by migrate. */ recipes?: Record<number, number>;
// data/tuning.ts: TUNING additions
combineMinEnergy: 30, combineEnergy: 15, combineFun: 10, combineCooldownMs: 86_400_000,
// core/combine.ts
export type CombineRefusal = ActivityRefusal | 'baby' | 'cooldown';
export function cooldownLeftMs(entry: PetEntry, now: number): number;
  // 0 if no combinedAt, or now < combinedAt, or now ≥ combinedAt + cooldown; else combinedAt + cooldown − now
export function canCombine(entry: PetEntry | undefined, now: number): { ok: true } | { ok: false; reason: CombineRefusal };
  // readiness(entry, now, combineMinEnergy) first, then 'baby', then 'cooldown'
export interface CombineResult { eggId: EggId; speciesId: number; recipeId?: number; firstFind: boolean; placed: 'incubator' | 'basket' }
export function combinePets(coop: CoopState, aId: PetId, bId: PetId, env: Env): OpResult<CombineResult>;
export function foundRecipeIds(coop: CoopState): number[];   // ascending, only IDs in RECIPES
```

**`combinePets` (pinned):**
1. `aId === bId` → `same-pet`. Then `canCombine(a)`, then `canCombine(b)`. The first refusal is the error. Then `coop.eggs.length ≥ expEggCap` → `basket-full`. A refusal returns `{ ok: false }` and changes nothing.
2. Advance both to `now`. Each parent: Energy `− combineEnergy` (min 0), Fun `+ combineFun` (max 100), `lastCareAt = now`, `combinedAt = now`.
3. `eggId = newEggId(env)`. `{ speciesId, recipeId } = combineSpecies(a.genes.speciesId, b.genes.speciesId, createRng(hash32('combine', hexToBytes(eggId))))`.
4. Build the egg as in the Calls table. It's incubating with `hatchAt = now + hatchMs` if `incubatingCount < incubatorSlots`, otherwise in the basket.
5. If `recipeId` is set and `coop.recipes?.[recipeId]` is undefined: set it to `now`, and `firstFind = true`.
6. Register both parents in the registry (`registerPet`).

- [ ] **Step 1: Write the failing tests** in `combine.test.ts`. Build a coop with `newCoop`, then hand-place adults made by `rollPet` with `stage: 'adult'` and full needs.
  - `two adults lay an egg with both parents`: the egg has 2 parents in order `[a, b]`, origin `how: 'hatched'` with this coop's ID and name, and it's incubating with `hatchAt = now + 10 min`.
  - `fox and phoenix find recipe 1`: `speciesId 13`, `recipeId 1`, `firstFind: true`, and `coop.recipes[1] === now`.
  - `finding the same recipe again is not a first find`: with a second fox and phoenix pair, `firstFind: false`, and `recipes[1]` keeps the first time.
  - `the parents pay the cost and start their cooldown`: Energy −15, Fun +10 (capped at 100), `lastCareAt` and `combinedAt` are `now`.
  - The refusal table: each row combines one prepared pet with a ready adult, and expects that error and an unchanged coop (`toBe` the same object):
    - `same-pet`;
    - `no-pet`;
    - a baby → `baby`;
    - in the Meadow → `in-meadow`;
    - away on a trip → `away`;
    - ran away → `ran-away`;
    - asleep → `asleep`;
    - Energy 29 → `tired`;
    - combined 23 h ago → `cooldown`.
  - `combining the same pair again is refused with cooldown`, and `a refused combine changes nothing`.
  - `the cooldown ends after 24 h`: at `combinedAt + 24 h − 1` → `cooldown`; at `+ 24 h` → ok.
  - `a clock before combinedAt counts as ready`: `cooldownLeftMs` is 0 when `now = combinedAt − 1 h`.
  - `basket-full spends nothing`: with 8 eggs, the error is `basket-full` and the parents have no `combinedAt`.
  - `a third egg waits in the basket`: with 2 incubating eggs, `placed: 'basket'` and no `hatchAt`. Then `tick` starts it once a slot frees, as for any egg.
  - `the egg hatches a blended baby through tick`: tick at `hatchAt` gives a `hatched` event, and the pet's lineage holds both parents' refs. The registry entry lists both as parents.
  - `foundRecipeIds ignores unknown IDs`: `recipes = { 1: t, 99: t }` → `[1]`.
- [ ] **Step 2:** Run `npx vitest run src/core/combine`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): combine two adults into an egg, with cooldown and recipe discovery`

---

### Task 4: Save validation, M5 fixtures, and v0.1.0 compat for hybrids and two-parent pets

**Files:**
- Modify: `src/store/save.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts`, `src/core/sharecode.test.ts`, `src/core/spar.test.ts`, `scripts/make-fixtures.ts`, `scripts/compat-v010.sh`
- Create: `tests/fixtures/sharecodes.m5.json`, `tests/fixtures/spar.m5.json`, `tests/fixtures/save.m5.json` (all generated), `tests/compat/v010-reads-m5.compat.ts`

**Interfaces:**
- Consumes: `combinePets` (Task 3), `rollBlend` (Task 2), `sparKit()`, `writeFixture`, `refOf`, `FIXED_NOW` in `make-fixtures.ts`.
- Produces:
  - `migrate(raw)` accepts `life.combinedAt` and `coop.recipes`, and fills `recipes: {}` when absent.
  - `sharecodes.m5.json`: `{ code: string; payload: SharePayload; newSpecies: boolean }[]` (the M2 shape). `newSpecies` is true when the pet or a lineage parent has a species above 6.
  - `spar.m5.json`: `SparFixture[]`.
  - `save.m5.json`: a `SaveFile`. **Task 9's e2e test restores it**, so its shape is pinned below.

**Validation:**
- `isLife` adds `isOptTime(l.combinedAt)`.
- `isRecipes(v)` = `isObject(v) && Object.entries(v).every(([k, t]) => /^\d+$/.test(k) && isTime(t))`. Unknown recipe IDs are allowed, for a save from a later version. `isValidCoop` adds `(c.recipes === undefined || isRecipes(c.recipes))`.
- `migrate` adds `recipes: c.recipes ?? {}`.

**Fixtures (fixed `testEnv` seeds and times):**
- **`sharecodes.m5.json`:** at least these 5:
  - an Emberfox Baby copy (`newSpecies: true`);
  - an egg code from an adult Wyrmlotl (`true`);
  - a fox Baby blended from a fox and an owl, with a 2-parent lineage (`false`);
  - a fox Baby whose lineage is a fox and an Emberfox (`true`);
  - an adult Bogalotl copy with traits `[aloof, brave]` (`true`).
- **`spar.m5.json`:** 2 fights:
  - Emberfox adult vs fox adult;
  - the two-parent fox (species 1–6 only, in pet and lineage) vs an owl.
- **`save.m5.json`:** built with real ops (`tick`, `feedPet`, `combinePets`), and checked like `saveM4()`. `savedAt` = `FIXED_NOW` + the build time. It holds:
  - in the Coop, three adults: a fox (`pa`) and a phoenix (`pb`), both ready (no `combinedAt`, Energy ≥ 60), and an owl that combined with the axolotl 1 h before `savedAt`;
  - an adult axolotl in the Meadow, with that same `combinedAt`;
  - their two-parent egg, incubating, with `hatchAt` 9 min or less after `savedAt`;
  - `recipes = { 2: savedAt − 86_400_000 }`.
- After `npm run fixtures`: `git diff --exit-code v0.1.0 -- tests/fixtures/*.v1.json ':!tests/fixtures/content-ids.v1.json'` and `git diff --exit-code HEAD -- tests/fixtures/*.m2.json tests/fixtures/*.m3.json tests/fixtures/*.m4.json` both exit 0. If an older generator now writes a different file (for example because `rollChild`'s dispatch changed a draw), fix the code, not the fixture.

- [ ] **Step 1: Write the failing tests:**
  - `save.test.ts`:
    - `the M5 save fixture loads unchanged`;
    - `an M4 save gains recipes {}`;
    - new rows in the `migrate validates every field` table, built from `save.m5.json`: `combinedAt 'x'`, `combinedAt NaN`, `recipes is an array`, `recipes key 'a'`, `recipes value null`. Each throws `SaveError('invalid')`.
  - `backup.test.ts`: `an M5 backup round-trips`.
  - `sharecode.test.ts`: `sharecodes.m5.json decodes to its payloads`.
  - `spar.test.ts`: `spar.m5.json replays identically`, in the shape of the v1 golden test.
- [ ] **Step 2:** Run `npx vitest run src/store src/core/spar src/core/sharecode`. Expected: FAIL.
- [ ] **Step 3:** Implement the validation. Add `shareCodesM5()`, `sparM5()` and `saveM5()` to `make-fixtures.ts`, and run `npm run fixtures`. Then run the two `git diff --exit-code` checks above.
- [ ] **Step 4:** Write `tests/compat/v010-reads-m5.compat.ts`, in the style of `v010-reads-m2.compat.ts`:
  - `v0.1.0 refuses hybrid codes as unknown-content and decodes the rest exactly`: every `newSpecies: true` entry gives `{ ok: false, error: 'unknown-content' }`. Every `false` entry gives `{ ok: true, payload }` deep-equal to the fixture, including the 2-parent lineage.
  - `v0.1.0 refuses the hybrid spar and replays the two-parent spar identically`: fight 1's codes give `unknown-content` from `decodeAnyCode`. Fight 2 decodes, and `simulateSpar` without `a` and `b` deep-equals `result`.
  - `v0.1.0 restores an M5 save`: `migrate(saveM5)` doesn't throw, and keeps every pet's `genes`, `stage` and `lineage`.

  In `scripts/compat-v010.sh`, also copy `sharecodes.m5.json`, `spar.m5.json` and `save.m5.json`, and add hybrids and two-parent pets to the header comment. Run `bash scripts/compat-v010.sh`. Expected: PASS for all four compat files.
- [ ] **Step 5:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(store): validate combine fields; M5 fixtures checked against v0.1.0`

---

### Task 5: Hybrid art for Emberfox and Wyrmlotl

**Files:**
- Create: `art/sprites/emberfox.txt`, `art/sprites/wyrmlotl.txt`, `art/sprites/adult/emberfox.txt`, `art/sprites/adult/wyrmlotl.txt`, and their built PNGs in `public/sprites/`
- Modify: `src/data/species.ts` (pattern pixels for these two), `src/render/petRenderer.ts` (`ADULT_ART` gains the keys), `src/render/art.test.ts` (remove the keys from `ART_PENDING`)

**Interfaces:**
- Consumes: the M1 grid format and the M4 adult pipeline and art direction (`docs/superpowers/plans/2026-12-03-critter-coop-m4-growth.md`, Task 5). No pipeline or renderer code changes.
- Produces: Baby and Adult sheets for both. `hasAdultArt` is true for them.

**Art direction (for every hybrid task):**
- **Each hybrid:**
  - One creature that clearly reads as both parents. Take the body plan from one parent and **one or two** signature features from the other. Don't stack every feature.
  - Original, in the Cozy look: the same 8 roles, plum outline (role 1) all round, never black.
  - Baby and Adult follow the base species' rules: the Adult has a smaller head-to-body ratio and the fuller feature.
  - Eyes (role 5) and shine (role 6) placed so blink only changes the eyes.
  - Feet on row 15 (Baby), and row 22 or 23 (Adult), centred.
- **Frames:** the same 6 frame rules as M4, plus `pattern1`–`pattern3` masks on the Adult sheet.
- **Patterns:**
  - Baby pattern pixels in `species.ts` mark the body part the pattern key names, on opaque `idle0` pixels.
  - The Adult masks mark the same parts.
- **This task:**
  - Emberfox: a fox body with a phoenix flame tail (3 flame tongues) and a small flame crest between the ears;
  - Wyrmlotl: an axolotl body with frilled gills, small dragon wings and a belly plate.

- [ ] **Step 1:** Remove `emberfox` and `wyrmlotl` from `ART_PENDING`. Run `npx vitest run src/render/art`. Expected: FAIL (the sheets are missing, and the pattern pixels are empty).
- [ ] **Step 2:** Draw the four grids, fill in the pattern pixels, add the keys to `ADULT_ART`, and run `npm run sprites`.
- [ ] **Step 3:** In the dev gallery (`#/dev/sprites`, which already lists every species), screenshot both hybrids beside their parents, Baby and Adult in every form, at 390×844, to `.superpowers/shots/m5-hybrids-1.png`. Read it. Iterate until each hybrid reads as both parents at 2×, fits the family of the base art, and every form (rare included) looks right.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): Emberfox and Wyrmlotl`

---

### Task 6: Hybrid art for Thistlehog and Hootalope

**Files:**
- Create: `art/sprites/thistlehog.txt`, `art/sprites/hootalope.txt`, `art/sprites/adult/thistlehog.txt`, `art/sprites/adult/hootalope.txt`, and their built PNGs
- Modify: `src/data/species.ts` (pattern pixels), `src/render/petRenderer.ts` (`ADULT_ART`), `src/render/art.test.ts` (`ART_PENDING`)

**Interfaces:**
- Consumes: Task 5's art direction.
- Produces: two more hybrids' sheets.

**This task:**
- Thistlehog: a hedgehog body whose spines end in mossling sprouts and thistle flowers;
- Hootalope: an owl body with jackalope ears and small antlers.

- [ ] **Step 1:** Remove the two keys from `ART_PENDING`. Run `npx vitest run src/render/art`. Expected: FAIL.
- [ ] **Step 2:** Draw the grids, fill in the pattern pixels, update `ADULT_ART`, and run `npm run sprites`.
- [ ] **Step 3:** Screenshot to `.superpowers/shots/m5-hybrids-2.png`, Read it, and iterate as in Task 5.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): Thistlehog and Hootalope`

---

### Task 7: Hybrid art for Puddleguin and Rustgriff

**Files:**
- Create: `art/sprites/puddleguin.txt`, `art/sprites/rustgriff.txt`, `art/sprites/adult/puddleguin.txt`, `art/sprites/adult/rustgriff.txt`, and their built PNGs
- Modify: `src/data/species.ts` (pattern pixels), `src/render/petRenderer.ts` (`ADULT_ART`), `src/render/art.test.ts` (`ART_PENDING`)

**Interfaces:**
- Consumes: Task 5's art direction.
- Produces: two more hybrids' sheets.

**This task:**
- Puddleguin: a penguin shape made of glossy slime, with a drip at its base and a visible bib;
- Rustgriff: a red panda body with griffin wings, a ringed tail and talon front paws.

- [ ] **Step 1:** Remove the two keys from `ART_PENDING`. Run `npx vitest run src/render/art`. Expected: FAIL.
- [ ] **Step 2:** Draw the grids, fill in the pattern pixels, update `ADULT_ART`, and run `npm run sprites`.
- [ ] **Step 3:** Screenshot to `.superpowers/shots/m5-hybrids-3.png`, Read it, and iterate as in Task 5.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): Puddleguin and Rustgriff`

---

### Task 8: Hybrid art for Sunjelly and Bogalotl

**Files:**
- Create: `art/sprites/sunjelly.txt`, `art/sprites/bogalotl.txt`, `art/sprites/adult/sunjelly.txt`, `art/sprites/adult/bogalotl.txt`, and their built PNGs
- Modify: `src/data/species.ts` (pattern pixels), `src/render/petRenderer.ts` (`ADULT_ART` now equals `SPECIES.map(s => s.key)`), `src/render/art.test.ts` (delete `ART_PENDING`)

**Interfaces:**
- Consumes: Task 5's art direction.
- Produces: all 20 species have Baby and Adult art.

**This task:**
- Sunjelly: a round slime with a phoenix flame crest and ember specks floating inside;
- Bogalotl: an axolotl body with mossy gills, moss patches and a tiny toadstool.

- [ ] **Step 1:** Delete `ART_PENDING`, so every test covers every species. Run `npx vitest run src/render/art`. Expected: FAIL.
- [ ] **Step 2:** Draw the grids, fill in the pattern pixels, update `ADULT_ART`, and run `npm run sprites`.
- [ ] **Step 3:** Screenshot all 8 hybrids beside the 12 base species to `.superpowers/shots/m5-hybrids-4.png`. Read it, and check that they look like one family of art in the Cozy palette.
- [ ] **Step 4:** Run `npm test && npm run build`. Then check `layout.test.ts` (M4's `a chonky adult fits every pet canvas`) still passes. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): Sunjelly and Bogalotl; every species has Baby and Adult art`

---

### Task 9: The Combine screen, toasts and the offline e2e test

**Files:**
- Create: `src/ui/combineText.ts`, `src/ui/combineText.test.ts`, `src/ui/screens/CombineScreen.tsx`, `src/ui/screens/CombineScreen.test.tsx`, `e2e/combine.spec.ts`
- Modify: `src/ui/router.ts` (route `combine`), `src/ui/router.test.ts`, `src/ui/App.tsx` (render the route), `src/ui/screens/PetScreen.tsx` (Combine button), `src/ui/screens/PetScreen.test.tsx`, `src/ui/eventToast.ts` (hybrid hatch text), `src/ui/screens/CoopScreen.test.tsx`, `src/audio/sfx.ts` (`combine`), `src/audio/sfx.test.ts`, `src/ui/theme.css` (if needed)

**Interfaces:**
- Consumes: Task 3 (`combinePets`, `canCombine`, `cooldownLeftMs`, `foundRecipeIds`, `CombineResult`, `CombineRefusal`); `RECIPES`, `isHybrid`, `getSpecies`; `runOp`, `now()`, `navigate`; `refusalText` (`sparText.ts`) for its wording pattern; `PET_CANVASES`, `drawPetStill`, `spriteSize`.
- Produces:

```ts
// router.ts: Route gains { name: 'combine'; id: string }, parsed from `#/combine/<id>`
// combineText.ts
export function combineRefusalText(name: string, reason: CombineRefusal | string, leftMs?: number): string;
export function cooldownText(ms: number): string;        // 'Ready again in about 5 hours.' | 'Ready again in about 1 hour.' (ceil, min 1, singular)
export function recipeCountText(found: number, total: number): string;   // 'Secret recipes found: 2 of 8'
export function combineResultText(a: string, b: string, r: CombineResult): { title: string; lines: string[] };
export function hybridHatchText(name: string, speciesName: string): string;  // "<name> hatched! It's a brand-new <Species>."
// sfx: SfxName gains 'combine'
```

**Copy and behaviour (exact):**
- **Pet page:** a **Combine** button in the action row, shown for Adults only (not for Babies, and not after a runaway). It's disabled, with the reason as its `title` and a `<p class="hint">` under the buttons, when `canCombine` refuses:
  - `cooldown` → "<name> needs a rest. Ready again in about <n> hours."
  - otherwise `combineRefusalText`.

  Enabled, it navigates to `#/combine/<id>`.
- **`combineRefusalText`:**
  - `baby` → "<name> is still a Baby"
  - `cooldown` → "<name> needs a rest. " + `cooldownText(leftMs)`
  - `tired` → "<name> is too tired"
  - `asleep`, `in-meadow`, `away`, `ran-away` and `no-pet` → the `refusalText` strings
  - `basket-full` → "The egg basket is full"
  - `same-pet` → "Pick a different pet"
  - anything else → "Couldn't combine right now. Try again."
- **Combine screen** (`#/combine/<id>`):
  - Heading "Combine <name>".
  - Under it, `recipeCountText(foundRecipeIds(c).length, RECIPES.length)`.
  - Then "Pick a partner": every other pet, **Coop pets first, then Meadow**, each a button with its still sprite (`PET_CANVASES.preview`), name, species, and either "Ready" or its refusal text. Refused pets are `disabled`.
  - If no other pet can combine, the hint "No one is ready to combine with <name> yet."
  - Choosing a partner shows a confirm card: both sprites, "Combine <a> and <b>?", and the buttons **Combine** and **Back**. If the basket is full, **Combine** is disabled, with "The egg basket is full".
  - **Combine** runs `runOp((c, env) => combinePets(c, aId, bId, env))`. On success it plays `combine` and shows the result card. On failure it shows `combineRefusalText` with the `error` sound.
  - If the starting pet can't combine (an unknown ID, a Baby, or refused), the screen shows that reason and a link "Back to <name>" (or "Back to the coop" for an unknown ID).
- **`combineResultText(a, b, r)`:**
  - title: "<a> and <b> made an egg!"
  - lines, in order:
    - if `r.recipeId` and `r.firstFind`: "Secret recipe found! Something new is inside.";
    - if `r.recipeId` and not `r.firstFind`: "A secret recipe! You've found this one before.";
    - "It's warming in the incubator." for `placed: 'incubator'`, or "It's waiting in the basket." for `basket`.
  - Under the lines: the recipe count, and the buttons **Back to the coop** and **Back to <a>**.
- **Toast:** `eventText` for `hatched` uses `hybridHatchText` when `isHybrid(pet.genes.speciesId)`. The existing Meadow sentence is added when `place === 'meadow'`.
- **sfx `combine`:** E5, G5 then C6, square wave, about 100 ms each.

- [ ] **Step 1: Write the failing unit tests:**
  - `combineText.test.ts`:
    - every `combineRefusalText` branch;
    - `cooldownText` at 24 h → "24 hours", at 90 min → "2 hours", at 1 min → "1 hour";
    - `recipeCountText(0, 8)`;
    - all three `combineResultText` variants;
    - `hybridHatchText`.
  - `router.test.ts`: `#/combine/abc` → `{ name: 'combine', id: 'abc' }`; `#/combine/` → home.
  - `PetScreen.test.tsx`:
    - `an adult shows Combine`;
    - `a baby has no Combine button`;
    - `a cooling-down adult shows the rest hint and a disabled Combine`.
  - `CombineScreen.test.tsx`, booted through `App` with `testEnv` and fake-indexeddb as the existing screen tests are:
    - `the partner list explains each refusal`: one ready adult, one baby, one asleep adult and one Meadow adult. The ready one is enabled, and the others are disabled with their texts;
    - `combining fox and phoenix shows the secret recipe card` and updates the count to "1 of 8";
    - `a full basket disables Combine`;
    - `an unknown pet shows Back to the coop`.
  - `CoopScreen.test.tsx`: `a hybrid hatching shows the brand-new line` (seed an incubating Emberfox egg 1 minute from hatching, advance 2 minutes and tick).
  - `sfx.test.ts`: `combine` plays muted and unmuted without throwing.
- [ ] **Step 2: Write the failing e2e test** `e2e/combine.spec.ts`, test `two adults find a secret recipe offline`:
  1. Make a context and page, and run `page.clock.install({ time: savedAt + 30 * 60_000 })`, where `savedAt` is read from `tests/fixtures/save.m5.json`. Then `onboard(page, 'Temp barn')`.
  2. Restore `tests/fixtures/save.m5.json` through Settings (`input[type=file]`, **Continue**, "Backup restored."), as `care-backup.spec.ts` does.
  3. Wait for `navigator.serviceWorker.ready` and a non-empty `caches.keys()`. Add a `requestfailed` listener, then `context.setOffline(true)` and `page.reload()`.
  4. Open the owl's pet page from the Coop. Expect a disabled **Combine** and the text "Ready again in about 23 hours." (it combined 1 h before `savedAt`; 30 min have passed since, and the text rounds up).
  5. Open the fox's page and click **Combine**. Expect "Secret recipes found: 1 of 8". The phoenix button shows "Ready", and the owl's shows its rest text.
  6. Click the phoenix, then **Combine**. Expect "Secret recipe found! Something new is inside." and "Secret recipes found: 2 of 8".
  7. `page.goto('/#/')`, then `page.clock.fastForward('11:00')`. Expect a toast matching `/hatched! It's a brand-new Emberfox\./`.
  8. Expect `failed` to be `[]`.
- [ ] **Step 3:** Run `npx vitest run src/ui src/audio && npm run e2e -- combine`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check** at 390×844. Screenshot to `.superpowers/shots/m5-*.png`: the pet page with Combine, the partner list, the confirm card, the secret recipe result, the hybrid hatch toast, and an Emberfox Adult on its pet page. Read them and iterate until they match the Cozy look of the M4 screens, tap targets are at least 44 px, and nothing is clipped.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): Combine screen, secret recipe result and hybrid hatch toast`

---

### Task 10: Merge M5 into `next`

No deploy, no tag and no version bump. Those are reserved for the single release after M6.

**Files:** none (the branch and PR only).

**Interfaces:**
- Consumes: everything above.
- Produces: `m5-combining` merged into `origin/next` through a PR whose CI `test` job passed, including e2e (with `combine.spec.ts`) and `scripts/compat-v010.sh`.

- [ ] **Step 1: Branch check:**
  - `git branch --show-current` prints `m5-combining`.
  - `git fetch origin && git merge-base --is-ancestor origin/next HEAD` exits 0.
  - If the branch is missing or not based on `next`, stop and report back. The controller creates it from `next`; don't create it yourself.
- [ ] **Step 2: Freeze check:**
  - `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` must exit 0.
  - `git diff origin/next -- tests/fixtures/content-ids.v1.json | grep '^-[^-]'` must show nothing but the one line that gained a comma.
  - `git diff --exit-code origin/next -- src/core/sharecode.ts src/core/spar.ts src/data/spar.ts src/data/traits.ts` must exit 0.
  - `git diff --exit-code origin/next -- tests/fixtures/*.m2.json tests/fixtures/*.m3.json tests/fixtures/*.m4.json` must exit 0.
  - In `git diff origin/next -- src/data/species.ts`, only lines after the griffin row and the `kind` type line change.
  - `grep -n "SAVE_SCHEMA = 1" src/store/save.ts` and `grep -n '"version": "0.1.0"' package.json` must both match.
- [ ] **Step 3: Full local run:** `npm ci && npm run typecheck && npm test && bash scripts/compat-v010.sh && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 4: Push the branch:** `git push -u origin m5-combining`.
- [ ] **Step 5: Open the PR:**
  - Run `gh pr create --base next --head m5-combining --title "M5: combining, secret recipes and hybrids"`.
  - Body:
    - a summary of each task;
    - the "Calls made in this plan" table;
    - the freeze-check output from Step 2;
    - the note "Hybrid codes show 'needs a newer Critter Coop' on v0.1.0 (proved by compat-v010.sh)";
    - the line "Not deployed: merges into `next`; the release is after M6";
    - and the attribution line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6: Confirm CI:** run `gh pr checks --watch`. The `test` job must pass, including `npm run e2e` and the compat step. The `deploy` job must not run. On failure, fix it on the branch, push, and watch again.
- [ ] **Step 7: Merge into `next`:** run `gh pr merge --merge`. Confirm with `git fetch origin && git log --oneline -1 origin/next`, which shows the merge commit.

---

## Self-review notes (for the executor)

- **Spec coverage:**
  - §5.9 two Adult Coop pets, egg, both stay, cooldown → Task 3.
  - §5.9 friends' copies count → a copy is a normal coop pet; nothing extra (Calls).
  - §5.9 secret recipes, 8 hybrids with Egg/Baby/Adult art → Tasks 1 and 5–8.
  - §5.9 hidden until discovered → `coop.recipes` (Task 3), count only in M5, Journal in M6.
  - §5.9 any other pair blends forms, patterns, traits and quirks; same species gives a higher rare chance; hybrids make only blended babies → Task 2.
  - §2 / §9 hand-drawn, role-recoloured, no part fusion → Tasks 5–8.
  - §7.3 unknown species on an older app → Task 4 compat.
  - §11 recipe lookup and blending tests → Tasks 1 and 2. Compat fixtures → Task 4. Offline e2e → Task 9.
- **Frozen formats:** M5 adds no bytes or fields to any code. Hybrids use the species byte, and v0.1.0's `knowsContent` checks the pet's species and every lineage parent's species against its own table, so it answers `unknown-content` (verified at tag `v0.1.0`: `src/core/sharecode.ts`, `knowsContent`). Two-parent lineage has been part of v1 since the start.
- **Known limit, carried from M2 (raised for the M6 release plan):** if a **backup file** holding a hybrid pet or a hybrid egg is restored into a v0.1.0 install, v0.1.0 accepts it, because its validator checks species only as a byte. A hybrid pet draws blank. A ready hybrid egg (any species above 6) makes v0.1.0's `tick` throw on every `TICK_MS`, so the whole coop's time stops: no hatches, no daily treat and no saves until the app is updated. No data is lost, because nothing is written past the throw (pinned by `tests/compat/v010-reads-m5.compat.ts`). A two-parent egg of species 1–6 hatches there from its first parent only. Fixing this would need a change to v0.1.0 or a save-schema bump, and both are out of scope.
- **Known trade-off:** a friend on v0.1.0 can't receive any hybrid, or any pet with a hybrid parent, until they update. The app already shows the Update button for that case.
