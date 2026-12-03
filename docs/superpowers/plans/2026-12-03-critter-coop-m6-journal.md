# Critter Coop: Milestone 6 (Coop Journal and Release Prep) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Coop Journal shows every species and hybrid found (silhouettes for the rest), the secret recipes found, the trinkets collected and each pet's family tree. M6 also finishes the release prep for the single v0.2.0 release: backups a v0.1.0 friend can't misread, frozen M2+ fixtures, focus rings that aren't clipped, and a ruling on tabs left open on mixed versions.

**Architecture:**
- **No new save data.** The Journal is a pure view over data the save already holds:
  - `coop.registry`, kept since v0.1.0;
  - `coop.pets` and `coop.rivals`;
  - `coop.recipes` (M5);
  - `coop.trinkets` (M2).

  So nothing is added to the save, nothing needs backfilling, and nothing in a frozen format changes.
- Journal logic is pure, in `src/core/journal.ts`: discovered species, recipe rows, trinket groups and a two-generation family tree.
- Drawing:
  - The renderer gains still species art in form 1 (egg, baby, adult).
  - Silhouettes are painted from the existing baby `idle0` frame and the shared egg. **No new art.**
- The UI is one new screen, `#/journal[/<tab>]`, with four tabs. It's reached from a fifth NavBar link.
- **Release prep:**
  - `exportBackup` writes `schema: 2` when the coop holds content v0.1.0 can't read, and `parseBackup` reads 1 or 2 as schema 1. The stored IndexedDB save stays schema 1.
  - All M2+ fixtures move to `writeFrozen`.
  - One `.notch:focus-visible` rule draws every notched ring inside.
  - A tab whose code has been replaced under it stops writing.

**Tech Stack:** unchanged from M5. TypeScript (strict), Vite, Preact + `@preact/signals`, Vitest + Testing Library + fake-indexeddb, Playwright (with `page.clock`), `vite-plugin-pwa` / `workbox-window`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-design.md`. The parts M6 uses:
- §5.10, the Journal, all of it;
- §5.9, recipes hidden until discovered;
- §5.7, trinkets for the Journal;
- §7.2, the local registry, trees deeper on each device, and "?" silhouettes for ancestors never seen;
- §7.3, an older app must never misread;
- §8, backup and the schema version;
- §9, the Journal screen, the Cozy look, tap targets and contrast;
- §10, offline PWA and the update prompt;
- §11, compatibility fixtures.

The M1–M5 plans' Global Constraints still bind.

**Scope of this plan (M6):**
- **In:**
  - the Journal (Species, Recipes, Trinkets and Family tabs), its route, and the NavBar link;
  - silhouettes;
  - backup schema 2 with v0.1.0 compat proof;
  - frozen M2+ fixtures;
  - app-wide focus rings;
  - the mixed-version ruling, its compat proof, and the outdated-tab freeze;
  - an offline Journal e2e test;
  - the merge into `next`.
- **Out:**
  - a Bag screen;
  - a foods section, since every special food is known from the first day (starter food);
  - a colour-form collection, which would need a new record because the registry keeps no form;
  - trinket art;
  - recipe hints;
  - "new in the Journal" badges;
  - choose-your-path adventures.
- **Release cadence (owner, 2026-12-03):**
  - M6 is built on `m6-journal`, which the controller creates from `next`. It ends by merging into `next` through a PR.
  - M6 does **not** merge to `main`, deploy, tag or bump `package.json` (it stays `0.1.0`). The release (`next` → `main`, deploy, tag v0.2.0, GitHub release) is the controller's job, after M6.

## Calls made in this plan

| Call | Value |
|---|---|
| Journal sections | Four tabs, in this order: **Species**, **Recipes**, **Trinkets**, **Family**. Routes: `#/journal` (Species), `#/journal/recipes`, `#/journal/trinkets`, `#/journal/family` and `#/journal/family/<shortId>`. Any other `#/journal/...` goes home, like every unknown route. |
| A species counts as discovered when… | Its ID is any `coop.registry` entry's `speciesId`, any pet's `genes.speciesId`, or any `coop.rivals[].speciesId`. In short: you owned it, adopted it, received it as an egg parent, saw it as a parent in a pet's lineage, or sparred it. IDs this version doesn't know (from a newer app) are ignored. An egg doesn't discover its species until it hatches, so a hybrid is revealed at hatch, as in M5. |
| Undiscovered species | A **silhouette**: the species' baby `idle0` frame with every opaque pixel painted dusk (`PALETTE[14]`, `#6a5a7a`), on a cream tile, with the label "???". Silhouettes don't animate and can't be tapped. Hybrids show silhouettes too (spec §5.10), so their outlines hint at their parents. |
| Species tab | "Species found: <n> of 20". A grid of the 12 base species ("Critters", by ID), then the 8 hybrids ("Hybrids", by ID), 4 columns. A found tile shows the species' baby in form 1 and its name. Tapping it opens a detail panel under the grid: the name, its kind ("Real", "Fantasy" or "Hybrid"), "Met so far: <n>" (registry entries of that species), Egg, Baby and Adult art in form 1, and for a hybrid "Recipe: <A> + <B>" if that recipe is found, otherwise "Recipe: still secret". |
| Recipes tab | `recipeCountText(found, 8)`, reused from M5 ("Secret recipes found: 1 of 8"). One row per `RECIPES` entry, in ID order. **Found** = `coop.recipes[id]` is set, only by combining it yourself, as in M5. A found recipe shows "<A> + <B> = <Hybrid>" and "Found <date>". The hybrid's name and sprite show only if the hybrid is discovered; otherwise its silhouette and "???". A recipe that isn't found shows "??? + ??? = ???", or "??? + ??? = <Hybrid>" with the hybrid's sprite if you met the hybrid some other way. |
| Trinkets tab | "Trinkets found: <n> of 16". One group per place in `PLACES` order, headed by the place's expedition icon and name. In each group, that place's trinkets in `place.trinkets` order. A collected trinket shows its name, plus " (<count>)" when the count is over 1. One not yet found shows "???". Text only: there's no trinket art. |
| Family tab | "Your pets": every pet in the coop (Coop first, then Meadow, then by name), each a button with its still sprite, name and species. Choosing one opens its tree at `#/journal/family/<shortId>`. |
| Family tree | Two generations above the root: **Parents**, then **Grandparents**. Tapping any ancestor that has a registry entry re-roots the tree on it, so you can walk back as far as your registry goes (spec §7.2, "deeper on each device"). A node's parents come from: (1) the pet's own `lineage` if it is one of your pets, and an empty lineage means "Hatched from a wild egg."; otherwise (2) its registry entry's `parents` if that's non-empty; otherwise (3) **unknown**, drawn as a single "?" egg silhouette labelled "Unknown". A parent ID with no registry entry, or a species this version doesn't know, is also a "?" node. Your own pets are drawn with their real look (`drawPetStill`). Others are drawn as their species' baby in form 1. |
| New data / backfill | **None.** v0.1.0 has kept the registry since M1, so a live player's Journal fills in at once from every pet they have owned or met. `trinkets` and `recipes` have existed since M2 and M5, neither of which was ever released, so no live save lacks them. No migrate change, no new fixture save. |
| NavBar | Five links: **Coop · Meadow · Journal · Adopt · Settings**. Grid `repeat(5, minmax(0, 1fr))`, gap 4px, link font 15px. At a 320 px wide viewport each link must fit its label without overflow, wrapping or abbreviation, and be at least 44 px tall. If 15px overflows, step down to 14px, then 13px. |
| Backup schema | `exportBackup` writes `schema: 2` when `readableByV010(coop)` is false, otherwise `1`. v0.1.0's `parseBackup` answers `'newer'` for schema 2 ("This backup is from a newer Critter Coop"). `parseBackup` reads `schema` 1 or 2 as 1, and anything above 2 is `'newer'`. The stored IndexedDB save is always schema 1 (`SAVE_SCHEMA` stays 1). **A future stored-schema bump must use backup schema 3 or higher.** |
| "Content v0.1.0 can't read" | Any ID that isn't in v0.1.0's own tables, as listed in the frozen `src/store/v010-content.json` (species 1–6, their forms 1–4 and patterns 0–3, traits 1–22, foods 0–10, games 1–3, fears 1–8, habits 1–8, speech styles 1–6, quirks 1–8). It is checked in: every pet's genes and lineage refs; every egg's `speciesId`, and its parents' genes and refs; every registry entry; every rival's `speciesId`; and every inventory food key. The compat script proves the JSON equals v0.1.0's tables. Places, trinkets, reports, recipes and life records aren't content IDs that v0.1.0 reads, so they don't count. |
| Raw save rescue | `downloadRawSave` (used when the save is corrupt or the app crashed) applies the same rule when the raw save passes `migrate`. Otherwise it keeps the raw object as it is. |
| Frozen fixtures | Every `writeFixture` call for `*.m2.json` through `*.m5.json` becomes `writeFrozen`, and so does the new `backups.m6.json`. All of them ship with v0.2.0. |
| Focus rings | One rule after every other focus rule: `.notch:focus-visible { outline: 3px solid var(--deep-plum); outline-offset: -3px; box-shadow: inset 0 0 0 6px var(--gold); }`. That's a deep-plum ring with gold inside it, drawn inside the clip-path, readable on plum and on cream. Per-class rules for notched elements that set `outline-offset: 2px` are deleted. Non-notched elements keep their own rings. |
| Mixed versions (ruling) | Settings: `registerType: 'prompt'`, `injectRegister: false`, no `skipWaiting` or `clientsClaim` in the generated SW. A new SW waits until the player taps **Update**, which sends `messageSkipWaiting`. Any other open tab is then taken over by the new SW, but it keeps running its old JavaScript and shows "updated in another tab" (`updatedElsewhere`, which v0.1.0 has too). **An old tab can't write a save the new app can't read:** both write schema 1, and v0.1.0 spreads every coop and life object, so it keeps fields it doesn't know (pinned by a new compat test). **The new app's saves stay readable by v0.1.0:** this is already pinned by the M3–M5 compat tests. What remains is **meaning, not format**, for the length of one v0.1.0 tab left open across the release update. That tab may hatch a ready two-parent egg of species 1–6 from its first parent only, or drain an away pet's needs. A ready hybrid egg makes it throw before writing. Accepted as known limits. **From v0.2.0 on**, a tab whose `updatedElsewhere` turns true stops its loops and refuses every write (`storage: 'outdated'`) until it is reloaded. One dynamic chunk is fetched in production: the QR scanner (`qr-scanner`, loaded on Adopt scan; the sprite gallery is dev only). In an outdated tab its hashed file may be gone from the new SW's cache and 404; the import failure is caught and calls `onUnavailable`, so scanning is unavailable there until a reload (accepted, PF8). |

## Global Constraints

- Every M1–M5 Global Constraint binds. These carry over verbatim:
  - The address is `https://crittercoop.com/`; hash routing only.
  - No runtime network requests except the app's own static files.
  - 16-colour palette, with plum outlines and never black.
  - `src/core` and `src/data` must not import from `src/ui`, `src/render` or `src/store`, and must not touch `window` or `document`. All time and randomness come through `Env` or are derived from stored data. Core never reads a clock.
  - All art, names and copy are original.
  - License: PolyForm Noncommercial 1.0.0.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Frozen since v0.1.0 (live):**
  - share code v1, including spar kind 2. The encode and decode bodies in `src/core/sharecode.ts` are not edited;
  - spar sim v1 (`src/core/spar.ts`, `SPAR_TRAIT_EFFECTS` and `SPAR_LEANS` are not edited);
  - save schema 1 for the **stored** save (`SAVE_SCHEMA` stays `1`, `SaveFile.schema` stays `1`). `Origin.how` stays `'hatched' | 'copy' | 'egg'` and `Place` stays `'coop' | 'meadow'`. Only the backup **file** may say `schema: 2`;
  - `tests/fixtures/sharecodes.v1.json`, `save.v1.json` and `spar.v1.json` stay **byte-identical** to tag `v0.1.0`;
  - `tests/fixtures/content-ids.v1.json` is append-only. M6 adds no content, so it is **unchanged** in M6.
- **Frozen at v0.2.0 (this release):** `tests/fixtures/*.m2.json` through `*.m5.json` stay byte-identical to `origin/next` from Task 5 on. `backups.m6.json` is created once.
- **Append-only content.** M6 adds no table rows. `src/data/` changes only if a test helper needs an export.
- **New save fields are optional, filled by `migrate`, and deeply validated.** M6 adds none. If an implementer finds they need one, stop and report back; don't add it.
- **Offline.** The Journal draws only already-precached sprites (`public/sprites/*.png`, `expedition.png`). `npm run build` (including `check-dist`) must pass.
- **Usability (spec §9):** tap targets are at least 44 px (`MIN_TAP_CSS`). Nothing clips at 320 px or 390 px wide. Silhouette tiles keep readable contrast for the "???" label (plum on cream). Reduced motion: Journal canvases are still images.

## Review Focus

1. **A backup holding a hybrid or a species-7+ pet, egg, ancestor or rival, opened by a friend still on v0.1.0.** It must say "This backup is from a newer Critter Coop". It must never restore and then draw blank pets or freeze time on a hybrid egg. A backup of an all-v0.1.0 coop must still restore there. Tested in Task 6 (`v010-reads-m6.compat.ts`, and the single-field table in `backup.test.ts`).
2. **A registry that loops, names a missing parent, or names a species from a newer app.** This can come from a hand-edited backup, a short-ID collision, or a friend on a later version. The tree must still render, show "?" for what it can't name, and stop at two generations. Tested in Task 1 (`a registry cycle stops at two generations`, `a missing parent entry is unknown`, `an unknown species is an unknown node and not discovered`).
3. **A v0.1.0 tab left open while another tab updates to v0.2.0, still ticking and saving.** Its writes must load in v0.2.0 with every M2–M5 field intact. From v0.2.0 on, an outdated tab must stop writing. Tested in Task 7 (`v0.1.0's tick and care keep every newer field`, `an outdated tab neither ticks nor saves`).
4. **A keyboard or switch user tabbing through notched buttons, nav links, chips and Journal tiles.** The ring must be fully visible inside each element, never cut off by the notch. Tested in Task 8 (`e2e/focus.spec.ts`).
5. **A 320 px wide phone.** The five NavBar labels must fit, the 4-column Journal grid must not overflow, and every tile and tab must be at least 44 px. Tested in Task 3 (`e2e/journal.spec.ts`, `the navbar and journal fit a 320 px screen`).

---

### Task 1: Journal core: discovered species, recipe rows, trinket groups, family trees

**Files:**
- Create: `src/core/journal.ts`, `src/core/journal.test.ts`

**Interfaces:**
- Consumes: `SPECIES`, `getSpecies`, `RECIPES`, `RecipeDef`, `TRINKETS`, `TrinketDef`, `PLACES`, `PlaceDef` (`src/data`); `shortIdOf` (`generate.ts`); `CoopState`, `PetEntry`, `PetId`.
- Produces:

```ts
export function discoveredSpeciesIds(coop: CoopState): number[];   // ascending; registry ∪ pets ∪ rivals; only IDs getSpecies knows
export function metCount(coop: CoopState, speciesId: number): number; // registry entries with that speciesId
export interface RecipeRow { recipe: RecipeDef; foundAt?: number; hybridKnown: boolean }
export function recipeRows(coop: CoopState): RecipeRow[];            // RECIPES order; foundAt = coop.recipes?.[id]
export interface TrinketRow { trinket: TrinketDef; count: number }
export interface TrinketGroup { place: PlaceDef; rows: TrinketRow[] }
export function trinketGroups(coop: CoopState): TrinketGroup[];      // PLACES order; rows in place.trinkets order
export function trinketsFound(coop: CoopState): number;              // TRINKETS ids with count > 0
export function ownPetByShortId(coop: CoopState, shortId: string): PetEntry | undefined;
export type FamilyNode =
  | { kind: 'known'; shortId: string; name: string; speciesId: number; petId?: PetId; wild: boolean;
      parents: FamilyNode[] | null }                                 // null beyond the last generation
  | { kind: 'unknown' };
export function familyTree(coop: CoopState, rootShortId: string, generations?: number): FamilyNode | null; // default 2
```

**Family tree rules (pinned):**
- `familyTree` returns null when the root is neither one of your pets nor a registry entry.
- A known node is built like this:
  - **Name:** the own pet's current name if it's yours, otherwise the registry name.
  - **`speciesId`:** taken from the same source.
  - **`wild`:** true only for one of your pets with an empty lineage.
  - **`parents`** (for depth < `generations`):
    - your pet → one node per `lineage` ref, looked up by `shortId`;
    - otherwise → registry `parents` if non-empty;
    - otherwise → `[{ kind: 'unknown' }]`;
    - a wild pet → `[]`.
- A parent `shortId` with no registry entry and no own pet becomes `{ kind: 'unknown' }`.
- A known node whose `speciesId` isn't in `SPECIES` stays `known` (its name is shown), and the UI draws it as "?".

- [ ] **Step 1: Write the failing tests** in `journal.test.ts`. Build coops by hand from `newCoop` and `rollPet`, plus `tests/fixtures/save.m5.json`.
  - `discoveredSpeciesIds unions registry, pets and rivals`: registry `{fox}`, a pet owl, a rival with species 9 → `[1, 2, 9]`.
  - `an unknown species is an unknown node and not discovered`: a registry entry with species 200 is not in `discoveredSpeciesIds`. As a parent in a tree it stays `kind: 'known'` with `speciesId: 200`.
  - `the M5 save discovers 8 species, Wyrmlotl among them`: `discoveredSpeciesIds(saveM5.coop)` equals `[1, 2, 3, 4, 5, 6, 10, 14]`.
  - `metCount counts registry entries`: save.m5, owl (2) → 2.
  - `recipeRows`: 8 rows in ID order. Save.m5 recipe 2 has `foundAt` = the fixture's value and `hybridKnown: true`. Recipe 1 has no `foundAt` and `hybridKnown: false`.
  - `a hybrid met without its recipe`: a coop with a registry Emberfox and `recipes: {}` → recipe 1 has `hybridKnown: true` and no `foundAt`.
  - `trinketGroups and trinketsFound`: `trinkets = { 1: 3, 6: 1, 99: 2 }` → 4 groups in place order, Mossy Woods row 1 count 3, Crystal Caves row 6 count 1, `trinketsFound` 2. ID 99 is ignored.
  - `an own pet with no lineage is wild`: `parents: []`, `wild: true`.
  - `an own pet's parents come from its lineage, grandparents from the registry`: a pet with lineage [A, B], where A's registry parents are [C, D] and C has an entry, and B's registry parents are `[]`. Its parents are A and B. A's parents are C (known) and D (unknown, no entry). B's parents are `[{ kind: 'unknown' }]`. C's `parents` is `null` (beyond 2 generations).
  - `a missing parent entry is unknown`.
  - `a registry cycle stops at two generations`: A's parents are [B], and B's parents are [A]. `familyTree(A)` has depth 2 and the call returns.
  - `re-rooting on an ancestor shows its own parents`: `familyTree(coop, A.shortId)` with A not your own pet.
  - `an unknown root is null`.
- [ ] **Step 2:** Run `npx vitest run src/core/journal`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `src/core/journal.ts`.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): journal discovery, recipe, trinket and family-tree views`

---

### Task 2: Still species art and silhouettes

**Files:**
- Modify: `src/render/recolor.ts`, `src/render/petRenderer.ts`, `src/render/petRenderer.test.ts`

**Interfaces:**
- Consumes: the private `sheets`, `painted`, `cached` and `pick` in `petRenderer.ts`; `PALETTE`.
- Produces:

```ts
// recolor.ts
export function paintSilhouette(sprite: IndexedSprite, frame: number, color: string): HTMLCanvasElement; // every opaque pixel → color
// petRenderer.ts
export const SILHOUETTE_COLOR: string;  // PALETTE[14] (dusk)
export function drawSpeciesStill(ctx: CanvasRenderingContext2D, speciesId: number, stage: Stage, x: number, y: number, base: number): void;
  // idle0 in forms[0] with pattern 0; an adult without adult art falls back to the baby frame; unknown species draws nothing
export function drawSpeciesEgg(ctx: CanvasRenderingContext2D, speciesId: number, x: number, y: number, base: number): void;
  // egg0, coloured as drawEgg colours it (the hybrid's own egg sheet when loaded)
export function drawSilhouette(ctx: CanvasRenderingContext2D, of: number | 'egg', x: number, y: number, base: number): void;
  // number → that species' baby idle0; 'egg' (or an unknown species) → the shared egg's egg0; cached as `sil:<key>`
```

- [ ] **Step 1: Write the failing tests** in `petRenderer.test.ts`. Add `paintSilhouette` to the existing `./recolor` mock.
  - `drawSpeciesStill paints form 1 with no pattern`: for fox as a baby, `paintFrame` gets the fox sheet, frame 0, `forms[0]` and pattern ID 0.
  - `drawSpeciesStill uses the adult sheet, and falls back when it is missing`: owl adult → the `owl-adult` sheet. Dragon adult (whose sheet fails in this test) → the baby sheet.
  - `drawSilhouette paints the baby idle0 in dusk`: `paintSilhouette` gets the fox sheet, frame 0, and `SILHOUETTE_COLOR === PALETTE[14]`.
  - `drawSilhouette('egg') and an unknown species both use the shared egg`.
  - `drawSpeciesEgg uses a hybrid's own egg sheet`: Emberfox → `emberfox-egg`. A species with a failed egg load (Wyrmlotl in this test) → the shared `egg`.
  - `silhouettes are cached`: two draws, one paint.
- [ ] **Step 2:** Run `npx vitest run src/render/petRenderer`. Expected: FAIL.
- [ ] **Step 3:** Implement. `drawEgg` and `drawSpeciesEgg` share one private helper, so egg colouring has one source.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(render): still species art and silhouettes for the Journal`

---

### Task 3: The Journal screen (Species, Recipes, Trinkets), route and NavBar

**Files:**
- Create: `src/ui/journalText.ts`, `src/ui/journalText.test.ts`, `src/ui/screens/JournalScreen.tsx`, `src/ui/screens/JournalScreen.test.tsx`, `e2e/journal.spec.ts`
- Modify: `src/ui/router.ts`, `src/ui/router.test.ts`, `src/ui/App.tsx`, `src/ui/components/NavBar.tsx`, `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 1 (`discoveredSpeciesIds`, `metCount`, `recipeRows`, `trinketGroups`, `trinketsFound`); Task 2 (`drawSpeciesStill`, `drawSpeciesEgg`, `drawSilhouette`); `recipeCountText` (`combineText.ts`); `drawExpeditionIcon`; `PixelCanvas`; `SPECIES`, `getSpecies`, `RECIPES`, `TRINKETS`.
- Produces:

```ts
// router.ts
export type JournalTab = 'species' | 'recipes' | 'trinkets' | 'family';
// Route gains { name: 'journal'; tab: JournalTab; focus?: string }
//   '#/journal' → species; '#/journal/<tab>' for the other three; '#/journal/family/<shortId>' → { tab: 'family', focus }
// journalText.ts
export function speciesCountText(found: number, total: number): string;   // 'Species found: 8 of 20'
export function trinketCountText(found: number, total: number): string;   // 'Trinkets found: 2 of 16'
export function kindText(kind: 'real' | 'fantasy' | 'hybrid'): string;    // 'Real' | 'Fantasy' | 'Hybrid'
export function recipeRowText(row: RecipeRow): string;  // 'Axolotl + Dragon = Wyrmlotl' | '??? + ??? = ???' | 'Fox + Phoenix = ???' | '??? + ??? = Emberfox'
export function trinketText(row: TrinketRow): string;   // 'Acorn Cap' | 'Acorn Cap (3)' | '???'
export function foundOnText(at: number): string;        // 'Found ' + new Date(at).toLocaleDateString()
// JournalScreen.tsx
export function JournalScreen(props: { c: CoopState; tab: JournalTab; focus?: string }): JSX.Element;
```

**Copy and behaviour (exact):**
- The heading is "Journal". Under it is a tab row (`<nav aria-label="Journal sections">`) of four links: Species, Recipes, Trinkets, Family. The current tab has `aria-current="page"`. The links are `notch` and at least 44 px tall.
- **Species tab:**
  - `speciesCountText(discovered.length, SPECIES.length)`, then the sub-head "Critters" and the base grid, then "Hybrids" and the hybrid grid.
  - If no hybrid is discovered, a `<p class="hint">` under "Hybrids": "Hybrids hatch from secret recipes. Try combining two adults."
  - A found tile is a `<button>` with `aria-label="<Name>"`, a 16×16 canvas at base 3 (48 CSS px) and the name.
  - An undiscovered tile is a `<div role="img" aria-label="Undiscovered species">` with the silhouette and "???".
  - Tapping a found tile toggles the detail panel (`<section aria-label="<Name> details">`) under that grid:
    - the name as `h3`;
    - `kindText`;
    - "Met so far: <n>";
    - three canvases labelled "<Name> egg", "<Name> baby" and "<Name> adult";
    - for a hybrid, "Recipe: <A> + <B>" or "Recipe: still secret".
  - One panel is open at a time.
- **Recipes tab:**
  - `recipeCountText(found, RECIPES.length)`.
  - One `<li>` per row: the hybrid canvas (its baby if `hybridKnown`, else the silhouette), then `recipeRowText(row)`, then `foundOnText` when found.
- **Trinkets tab:**
  - `trinketCountText(trinketsFound(c), TRINKETS.length)`.
  - Per group, an `h3` with a 16×16 icon canvas and the place name, then a `<ul>` of `trinketText` items. Unfound items have the class `unfound`.
- **Family tab:** Task 4. Until then, it renders the heading and "Your pets" only.
- **NavBar:** the links are Coop, Meadow, Journal (`#/journal`, routes `['journal']`), Adopt, Settings. The doc comment becomes "Coop · Meadow · Journal · Adopt · Settings". The CSS is as in the Calls table.
- **Style:** tiles use the existing panel look (cream, `notch`, plum text). The grid is `repeat(4, minmax(0, 1fr))` with gap 6px, and each tile is at least 44 px. Canvases use `image-rendering: pixelated`.

- [ ] **Step 1: Write the failing unit tests:**
  - `journalText.test.ts`: every function, every `recipeRowText` branch, and `trinketText` with counts 1 and 3.
  - `router.test.ts`:
    - `#/journal` → species;
    - `#/journal/recipes`, `/trinkets` and `/family` → their tabs;
    - `#/journal/family/ab12cd34` → `{ tab: 'family', focus: 'ab12cd34' }`;
    - `#/journal/nope` and `#/journal/recipes/x` → home.
  - `JournalScreen.test.tsx`, booted through `App` with `testEnv`, fake-indexeddb and save.m5 restored as the coop, as the existing screen tests do:
    - `the species tab counts 8 of 20 and silhouettes the rest`: 8 buttons and 12 elements labelled "Undiscovered species";
    - `a found species opens its details`: click Owl, then expect "Real", "Met so far: 2" and the three canvas labels;
    - `a hybrid's details show its recipe`: Wyrmlotl shows "Recipe: Axolotl + Dragon";
    - `the hybrid hint shows only when no hybrid is found`: a fresh coop shows it, and save.m5 doesn't;
    - `the recipes tab`: "Secret recipes found: 1 of 8", "Axolotl + Dragon = Wyrmlotl", and seven rows of "??? + ??? = ???";
    - `the trinkets tab`: with `trinkets = { 1: 3 }`, "Trinkets found: 1 of 16", "Acorn Cap (3)", four place headings and 15 "???";
    - `the navbar marks Journal current on every journal tab`.
- [ ] **Step 2: Write the failing e2e test** `e2e/journal.spec.ts`, test `the navbar and journal fit a 320 px screen`:
  - viewport 320×640; onboard; `page.goto('/#/journal')`;
  - for each `.navbar a`: `scrollWidth <= clientWidth` and `boundingBox().height >= 44`;
  - for each journal tab link and tile: height ≥ 44;
  - `document.documentElement.scrollWidth <= 320`.
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- journal`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check** at 390×844 and 320×640. Screenshot to `.superpowers/shots/m6-journal-*.png`: the Species tab with save.m5, an open detail (Wyrmlotl), the Recipes tab, the Trinkets tab, and the NavBar. Read them, and iterate until they match the Cozy look of the M5 screens, silhouettes read as shapes without detail, and nothing clips.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all PASS. The existing e2e tests click NavBar links by name, so check they still pass with five links.
- [ ] **Step 7:** Commit: `feat(ui): Journal with species, recipes and trinkets, and a Journal nav link`

---

### Task 4: Family trees, and the offline Journal e2e test

**Files:**
- Create: `src/ui/components/FamilyTree.tsx`
- Modify: `src/ui/screens/JournalScreen.tsx`, `src/ui/screens/JournalScreen.test.tsx`, `src/ui/journalText.ts`, `src/ui/journalText.test.ts`, `e2e/journal.spec.ts`, `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 1 (`familyTree`, `ownPetByShortId`, `FamilyNode`); Task 2 (`drawSpeciesStill`, `drawSilhouette`); `drawPetStill`, `fitBase`; `shortIdOf`; `navigate`.
- Produces:

```ts
// journalText.ts
export function familyHeading(name: string): string;  // "<name>'s family"
export const WILD_TEXT = 'Hatched from a wild egg.';
export const UNKNOWN_TEXT = 'Unknown';
export const NOT_IN_JOURNAL = "This pet isn't in your Journal.";
// FamilyTree.tsx
export function FamilyTree(props: { c: CoopState; root: FamilyNode & { kind: 'known' } }): JSX.Element;
```

**Copy and behaviour (exact):**
- **Family tab, no `focus`:**
  - The heading "Your pets", then a list of buttons, Coop first, then Meadow, then by name. Each button has a 48×48 still sprite, the name and the species name, and goes to `#/journal/family/<shortIdOf(pet.id)>`.
  - With no pets: "No pets yet."
- **With `focus`:**
  - `familyTree(c, focus)`. If it's null, show `NOT_IN_JOURNAL` and a link "All family trees" (`#/journal/family`).
  - Otherwise:
    - the `h3` `familyHeading(root.name)`;
    - the root card;
    - a "Parents" row, or `WILD_TEXT` instead of the row when `root.wild`;
    - a "Grandparents" row, holding each parent's parents grouped under that parent's name. The row is left out when every parent is wild or has no parents;
    - the link "All family trees".
- **A node card:**
  - a 48×48 canvas: your pet → `drawPetStill` at `fitBase`; a known species → its baby in form 1; unknown → `drawSilhouette('egg')`;
  - the name;
  - the species name, or "Unknown species" when the species isn't in `SPECIES`;
  - a "Yours" tag for your own pets.
  - A known node other than the root is a link to `#/journal/family/<shortId>` with `aria-label="<name>, <species>"`. Unknown nodes have the label `UNKNOWN_TEXT` and aren't links.

- [ ] **Step 1: Write the failing tests:**
  - `JournalScreen.test.tsx`:
    - `the family list shows every pet, Coop first`;
    - `a two-parent pet's tree shows both parents`: build a coop where a pet has lineage [owl, axolotl] with registry entries, then expect two parent links by name;
    - `a wild pet says so`;
    - `an ancestor with no known parents shows Unknown`;
    - `tapping a parent re-roots the tree` (the hash becomes `#/journal/family/<parent shortId>`, and the heading changes);
    - `an unknown focus shows the not-in-journal text`.
  - `journalText.test.ts`: `familyHeading`.
- [ ] **Step 2: Write the failing e2e test** in `e2e/journal.spec.ts`, test `the journal works offline and shows a combined pet's parents`. Follow `e2e/combine.spec.ts` for the restore and offline steps:
  1. Install the clock at `savedAt + 30 * 60_000` (save.m5's `savedAt`). Onboard, then restore `tests/fixtures/save.m5.json` through Settings.
  2. Wait for the service worker and caches, add a `requestfailed` listener, then `setOffline(true)` and reload.
  3. Click **Journal** in the NavBar. Expect "Species found: 8 of 20". Click Wyrmlotl and expect "Recipe: Axolotl + Dragon".
  4. Recipes tab: expect "Secret recipes found: 1 of 8" and "Axolotl + Dragon = Wyrmlotl".
  5. The owl × axolotl egg is due at most 9 minutes after `savedAt`, so it has already hatched on the first tick after the restore. Expect its hatch toast, or skip that check if the toast was already shown.
  6. Click the Family tab. Click the hatchling (the pet that isn't in the fixture), and expect parent links named by the fixture egg's `parents[0].ref.name` and `parents[1].ref.name`. Click the first one and expect `familyHeading(<that name>)`.
  7. Expect `failed` to be `[]`.
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- journal`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check:** screenshot the family list and a two-generation tree with a "?" node, at 390×844 and 320×640, to `.superpowers/shots/m6-family-*.png`. Read them and iterate until a 4-grandparent row fits at 320 px (two per line is fine) and the cards keep 44 px targets.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): Journal family trees, walkable through the registry`

---

### Task 5: Freeze the M2–M5 fixtures

**Files:**
- Modify: `scripts/make-fixtures.ts` (the header comment and the `main` block)

**Interfaces:**
- Consumes: `writeFrozen`.
- Produces: every M2+ fixture is written with `writeFrozen`. Task 6 adds `backups.m6.json` the same way.

**Header comment (replace lines 1–4 with this, verbatim):**

```ts
// Writes the compatibility fixtures under tests/fixtures/. Run with `npm run fixtures`.
// Everything here is deterministic: fixed seeds, fixed IDs and fixed timestamps, never Date.now().
// Every file here has shipped and is frozen: the *.v1.json files since v0.1.0, and the *.m2.json to *.m6.json
// files since v0.2.0. writeFrozen only ever creates a file; it never rewrites one, and it logs `frozen, not
// rewritten` when a generator no longer reproduces its file (save.v1.json does this, which is known and harmless).
// Add new sections and new files below; never change an existing file.
```

- [ ] **Step 1:** In `main`, change each `writeFixture('tests/fixtures/…m2…m5….json', …)` call to `writeFrozen`. Replace the comment above the v1 lines with `// Every file is frozen: it is only ever created, never rewritten.`
- [ ] **Step 2:** Run `npm run fixtures`.
  - Expected: each of the 10 m2–m5 files logs `kept`. `save.v1.json` may log `frozen, not rewritten`.
  - Then `git status --porcelain tests/fixtures` prints nothing.
  - If an m2–m5 file logs `frozen, not rewritten`, a generator has drifted. Report it in the PR body and don't touch the file.
- [ ] **Step 3:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 4:** Commit: `chore(fixtures): freeze the M2–M5 fixtures for the v0.2.0 release`

---

### Task 6: Backup schema 2 for coops v0.1.0 can't read, with compat proof

**Files:**
- Create: `src/store/v010-content.json`, `tests/fixtures/backups.m6.json` (generated), `tests/compat/v010-reads-m6.compat.ts`
- Modify: `src/store/backup.ts`, `src/store/backup.test.ts`, `src/ui/download.ts`, `src/ui/screens/SettingsScreen.test.tsx`, `scripts/make-fixtures.ts`, `scripts/compat-v010.sh`, `tsconfig*.json` (only if `resolveJsonModule` needs `src/store/*.json`)

**Interfaces:**
- Consumes: `migrate`, `SaveError`, `SaveFile`; `writeFrozen`, `FIXED_NOW`.
- Produces:

```ts
// src/store/v010-content.json: frozen; the IDs in v0.1.0's tables (verified against tag v0.1.0 by the compat script)
{ "species": [1,2,3,4,5,6],
  "forms":    { "1": [1,2,3,4], "2": [1,2,3,4], "3": [1,2,3,4], "4": [1,2,3,4], "5": [1,2,3,4], "6": [1,2,3,4] },
  "patterns": { "1": [0,1,2,3], "2": [0,1,2,3], "3": [0,1,2,3], "4": [0,1,2,3], "5": [0,1,2,3], "6": [0,1,2,3] },
  "traits": [1..22], "foods": [0..10], "games": [1,2,3], "fears": [1..8], "habits": [1..8], "speech": [1..6], "quirks": [1..8] }
  // written out in full; ranges here are shorthand
// backup.ts
export const BACKUP_SCHEMA_MAX = 2;
export function readableByV010(coop: CoopState): boolean;
export function backupSchema(coop: CoopState): 1 | 2;          // readableByV010 ? 1 : 2
export function exportBackup(save: SaveFile): string;          // { app: 'crittercoop', ...save, schema: backupSchema(save.coop) }
export function parseBackup(text: string): { ok: true; save: SaveFile } | { ok: false; error: 'invalid' | 'newer' };
  // schema 1 or 2 → migrate({ ...rest, schema: 1 }); schema > 2 → 'newer'; else unchanged behaviour
// tests/fixtures/backups.m6.json
type BackupFixture = { name: string; schema: 1 | 2; text: string };  // text = exportBackup(...) output
```

**`readableByV010` checks (pinned):**
- `genesOk(g)`:
  - `speciesId` is in `species`;
  - `formId` is in `forms[speciesId]` and `patternId` is in `patterns[speciesId]`;
  - both traits are in `traits`;
  - `favFood` and `hatedFood` are in `foods`;
  - `favGame`, `fear`, `habit`, `speech` and `quirk` are in their lists.
- Every pet: `genesOk(pet.genes)`, and every `lineage[].speciesId` is in `species`.
- Every egg: `speciesId` is in `species`, and every parent has `genesOk(genes)` and `ref.speciesId` in `species`.
- Every `registry` entry's `speciesId`, and every `rivals[].speciesId`, is in `species`.
- Every `inventory` key is in `foods`.

**`backups.m6.json` (generated by `backupsM6()`, `writeFrozen`; the generator throws if any `schema` differs):**

| name | built from | schema |
|---|---|---|
| `v1 coop` | `save.v1.json` | 1 |
| `M3 coop` | `save.m3.json` | 1 |
| `M4 coop (adults, drift)` | `save.m4.json` | 1 |
| `M2 coop (species 7-12)` | `save.m2.json` | 2 |
| `M5 coop (phoenix, Wyrmlotl)` | `save.m5.json` | 2 |
| `only a registry entry is new` | M4 + registry entry `{ shortId: 'feedf00d', name: 'Umber', speciesId: 14, parents: [] }` | 2 |
| `only a basket egg is new` | M4 + an egg of species 8, no parents, not incubating | 2 |
| `only an egg parent's lineage is new` | M4 + an egg of species 1 whose one parent's ref is species 13 | 2 |
| `only a rival is new` | M4 + a rival with species 9 | 2 |

- [ ] **Step 1: Write the failing tests** in `backup.test.ts`:
  - `readableByV010 is true for the v1, M3 and M4 saves, and false for M2 and M5`.
  - The table `one new ID makes a coop unreadable to v0.1.0`. Start from save.m4, change one field per row, and expect `false`:
    - a pet with species 7;
    - a pet with trait 23;
    - a pet with fox form 5;
    - a pet with fox pattern 4;
    - a pet with favFood 11;
    - a pet with a lineage ref of species 13;
    - an egg with species 8;
    - an egg parent with genes of species 9;
    - an egg parent with a ref of species 13;
    - a registry entry with species 14;
    - a rival with species 9;
    - an inventory key of 11.
  - `exportBackup writes schema 2 only when needed`: M4 → `JSON.parse(text).schema === 1`; M5 → `2`.
  - `parseBackup reads schema 2 as schema 1`: `parseBackup(exportBackup(m5))` → `{ ok: true, save: m5 }`, with `save.schema === 1`.
  - `schema 3 is newer`.
  - `v010-content.json lists only IDs that still exist`: every listed ID is in the current table (forms and patterns per species).
  - `every backups.m6.json entry parses back`: each `text` → `ok: true`, and the stated `schema` equals `JSON.parse(text).schema`.
- [ ] **Step 2:** In `SettingsScreen.test.tsx`, add `restoring a schema-2 backup stores schema 1`: restore `exportBackup(m5)` through the UI, then read the raw IndexedDB save and expect `schema === 1`.
- [ ] **Step 3:** Run `npx vitest run src/store src/ui/screens/SettingsScreen`. Expected: FAIL.
- [ ] **Step 4:** Implement `backup.ts`. In `downloadRawSave`, when `migrate(raw)` succeeds, set `schema` to `backupSchema(migrated.coop)` in the downloaded object. Otherwise, download the raw object as it is.
- [ ] **Step 5:** Add `backupsM6()` to `make-fixtures.ts` (it reads the frozen JSON files from disk), with `writeFrozen('tests/fixtures/backups.m6.json', backupsM6())`. Run `npm run fixtures`. Expected: the new file is written, and every other file logs `kept` (save.v1 may log frozen).
- [ ] **Step 6:** Write `tests/compat/v010-reads-m6.compat.ts`, in the style of `v010-reads-m5.compat.ts`, importing `parseBackup` from v0.1.0's `src/store/backup` and its tables from `src/data`:
  - `v0.1.0 refuses every schema-2 backup as newer`: each `schema: 2` entry → `{ ok: false, error: 'newer' }`.
  - `v0.1.0 restores every schema-1 backup`: each `schema: 1` entry → `ok: true`, with every pet's `genes`, `stage` and `lineage` equal to the fixture's.
  - `v010-content.json is exactly v0.1.0's tables`:
    - the `SPECIES` ids, and each species' form and pattern ids;
    - the ids of `TRAITS`, `FOODS`, `GAMES`, `FEARS`, `HABITS`, `SPEECH_STYLES` and `QUIRKS`;
    - each equals the JSON's list.
  - Before writing, check `git show v0.1.0:src/store/backup.ts`, `git show v0.1.0:src/store/save.ts` and `git show v0.1.0:src/data/index.ts`. Confirm that v0.1.0's `migrate` throws `newer` for `schema > 1`, and that those names are exported. Adjust only the import names.

  In `scripts/compat-v010.sh`, also copy `tests/fixtures/backups.m6.json` and `src/store/v010-content.json` into `$tmp/tests/fixtures/`, rewriting the JSON's import path (`'../../src/store/v010-content.json'` → `'../tests/fixtures/v010-content.json'`). Do this with one more `sed -e` placed **before** the generic `'../../src/` rewrite, since sed applies expressions in order. Add M6 to the header comment: "M6: a backup of a coop v0.1.0 can't read says schema 2, which v0.1.0 refuses as newer; one it can read restores." Run `bash scripts/compat-v010.sh`. Expected: PASS for all five compat files.
- [ ] **Step 7:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 8:** Commit: `feat(store): backups of coops v0.1.0 can't read say schema 2; proved against v0.1.0`

---

### Task 7: Mixed versions: old-tab writes stay readable; an outdated tab stops writing

**Files:**
- Create: `tests/compat/v010-writes.compat.ts`
- Modify: `src/ui/state.ts`, `src/ui/state.test.ts`, `src/main.tsx`, `src/ui/components/UpdatePrompt.tsx`, `src/ui/components/UpdatePrompt.test.tsx`, `src/ui/App.tsx` (only if `storage`'s new value needs a branch), `scripts/compat-v010.sh` (header comment)

**Interfaces:**
- Consumes: `updatedElsewhere` (`platform/sw.ts`); `storage`, `applyOp`, `runTick`, `replaceCoop`, `stopLoops` in `state.ts`.
- Produces:

```ts
// state.ts
export const storage: Signal<'ok' | 'unavailable' | 'corrupt' | 'newer' | 'outdated'>;
export function freezeForUpdate(): void;  // stops the loops; storage = 'outdated'; idempotent
// applyOp, createCoop and replaceCoop return { ok: false, error: 'outdated' } without changing coop.value while outdated;
// runTick returns { ok: false, error: 'outdated' }; reload() already skips when storage !== 'ok'
// main.tsx
effect(() => { if (updatedElsewhere.value) freezeForUpdate(); });
// UpdatePrompt: updatedElsewhere text → 'Critter Coop was updated in another tab. Reload to keep playing.'
```

- [ ] **Step 1: Write the compat test** `tests/compat/v010-writes.compat.ts`, test `v0.1.0's tick and care keep every newer field`. For each of `save.m3.json`, `save.m4.json` and `save.m5.json`, which v0.1.0 can load:
  1. `const s = migrate(fixture)` with v0.1.0's `migrate`.
  2. `tick(s.coop, testEnv(s.savedAt + 1, 7))`. One millisecond on means no egg is due.
  3. `feedPet` with food 0 on the first pet that has `place: 'coop'`, no `away` and no `ranAwayAt`.
  4. Then check:
     - every pet still has every `life` key it had, and each key other than `needs`, `updatedAt`, `sleeping`, `lastCareAt` and `lastPatAt` deep-equals the input (`train`, `drift`, `combinedAt`, `spar`);
     - every pet's `pet` deep-equals the input, apart from `coopAgeMs` and `careScore`;
     - the coop keeps `trinkets`, `reports`, `recipes` and `runawayArmedAt` deep-equal;
     - the eggs deep-equal the input, apart from `incubating` and `hatchAt`.

  Copy the fixtures in `compat-v010.sh` (save.m3, m4 and m5 are already copied). Add to its header: "An old tab left open across an update keeps every newer field when it ticks and saves." Run `bash scripts/compat-v010.sh`. Expected: PASS. It runs against v0.1.0's existing code, so it passes at once, and it now pins that behaviour.
- [ ] **Step 2: Write the failing unit tests:**
  - `state.test.ts`, test `an outdated tab neither ticks nor saves`: boot with fake-indexeddb and a coop, note the stored revision, then call `freezeForUpdate()`. Then:
    - `runOp(feed)` → `{ ok: false, error: 'outdated' }`, and `coop.value` is unchanged;
    - `runTick()` → `ok: false`;
    - `replaceCoop(x)` → `ok: false`;
    - after advancing fake timers 60 s, the stored revision is unchanged.
  - `UpdatePrompt.test.tsx`: the new "Reload to keep playing." text.
- [ ] **Step 3:** Run `npx vitest run src/ui/state src/ui/components/UpdatePrompt`. Expected: FAIL.
- [ ] **Step 4:** Implement. Check every `storage.value` comparison in `src/ui` (`grep -rn "storage.value" src/ui`). The Settings restore and the `NewerSave` path must treat `'outdated'` as "don't write", and must not show the newer-save screen.
- [ ] **Step 5:** Run `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 6:** Commit: `fix(state): a tab outdated by an update stops writing; pin v0.1.0 keeping newer fields`

---

### Task 8: Focus rings inside notched elements, app-wide

**Files:**
- Create: `e2e/focus.spec.ts`
- Modify: `src/ui/theme.css`

**Interfaces:**
- Consumes: the `.notch` class used across screens (buttons, nav links, chips, choices, plan slots, spar modes, opponents, match cards, partners, Journal tabs and tiles).
- Produces: the `.notch:focus-visible` rule from the Calls table, placed after every other `:focus-visible` rule in `theme.css`.

- [ ] **Step 1: Write the failing e2e test** `e2e/focus.spec.ts`, test `every notched control draws its focus ring inside`:
  - Onboard, then visit `#/`, the pet page, `#/settings`, `#/journal` and `#/journal/family`.
  - On each page, press `Tab` up to 40 times. For each focused element where `getComputedStyle(el).clipPath !== 'none'`:
    - `outlineStyle === 'solid'`;
    - `parseFloat(outlineOffset) <= -parseFloat(outlineWidth)`.
  - Expect at least 5 notched elements checked per page.
- [ ] **Step 2:** Run `npm run e2e -- focus`. Expected: FAIL (`.pixel-btn` has offset 2px, and nav links have no rule).
- [ ] **Step 3:** Implement:
  - Add the rule.
  - Delete `outline-offset: 2px` and `outline: …` from the `:focus-visible` rules of notched classes: `.pixel-btn`, `.pixel-input`, `.pet-chip`, `.choice`, `.plan-slot`, `.spar-mode`, `.opponent`, `.match-card` and `.partner`. Delete a rule outright when nothing is left in it.
  - Keep the rules for non-notched `.name-btn`, `.pet-stage`, `.locked-watch` and `.file-input`.
  - Replace the `.partner` comment with one above the new rule: `/* Notched elements clip anything outside them (clip-path), so their focus ring is drawn inside. */`
- [ ] **Step 4: Visual check:** screenshot a focused plum `.pixel-btn`, a focused plain button, a focused nav link and a focused Journal tile to `.superpowers/shots/m6-focus.png`. Read it, and confirm each ring is unbroken at the corners and visible on both plum and cream.
- [ ] **Step 5:** Run `npm test && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 6:** Commit: `fix(ui): focus rings sit inside notched elements, app-wide`

---

### Task 9: Merge M6 into `next`

No deploy, no tag and no version bump. The controller does the release after this task.

**Files:** none (the branch and PR only).

**Interfaces:**
- Consumes: everything above.
- Produces: `m6-journal` merged into `origin/next` through a PR whose CI `test` job passed, including e2e (`journal.spec.ts`, `focus.spec.ts`) and `scripts/compat-v010.sh`.

- [ ] **Step 1: Branch check:**
  - `git branch --show-current` prints `m6-journal`.
  - `git fetch origin && git merge-base --is-ancestor origin/next HEAD` exits 0.
  - If the branch is missing or not based on `next`, stop and report back. The controller creates it from `next`; don't create it yourself.
- [ ] **Step 2: Freeze check:**
  - `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` exits 0.
  - `git diff --exit-code origin/next -- tests/fixtures/content-ids.v1.json 'tests/fixtures/*.m2.json' 'tests/fixtures/*.m3.json' 'tests/fixtures/*.m4.json' 'tests/fixtures/*.m5.json'` exits 0.
  - `git diff --exit-code origin/next -- src/core/sharecode.ts src/core/spar.ts src/data/` exits 0.
  - `grep -n "SAVE_SCHEMA = 1" src/store/save.ts`, `grep -n "schema: 1; revision" src/store/save.ts` and `grep -n '"version": "0.1.0"' package.json` all match.
  - `grep -c "writeFixture('tests/fixtures" scripts/make-fixtures.ts` prints `0`.
- [ ] **Step 3: Full local run:** `npm ci && npm run typecheck && npm test && bash scripts/compat-v010.sh && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 4: Push the branch:** `git push -u origin m6-journal`.
- [ ] **Step 5: Open the PR:**
  - Run `gh pr create --base next --head m6-journal --title "M6: Coop Journal and release prep"`.
  - Body:
    - a summary of each task;
    - the "Calls made in this plan" table;
    - the freeze-check output from Step 2;
    - the notes "Backups of coops v0.1.0 can't read say schema 2, which v0.1.0 refuses as newer (proved by compat-v010.sh)" and "Mixed versions: an old tab's writes keep every newer field (proved); from v0.2.0 an outdated tab stops writing";
    - the line "Not deployed: merges into `next`; the release (next → main, tag v0.2.0) follows";
    - the attribution line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6: Confirm CI:** run `gh pr checks --watch`. The `test` job must pass, including `npm run e2e` and the compat step. The `deploy` job must not run. On failure, fix it on the branch, push, and watch again.
- [ ] **Step 7: Merge into `next`:** run `gh pr merge --merge`. Confirm with `git fetch origin && git log --oneline -1 origin/next`, which shows the merge commit.

---

## Self-review notes (for the executor)

- **Spec coverage:**
  - §5.10 every species and hybrid discovered, with silhouettes → Tasks 1–3.
  - §5.10 recipes found → Tasks 1 and 3.
  - §5.10 trinkets collected → Tasks 1 and 3.
  - §5.10 each pet's family tree → Tasks 1 and 4.
  - §7.2 registry-drawn trees, deeper on each device, "?" for unseen ancestors → Task 1 rules, and Task 4's re-rooting.
  - §5.9 hidden until discovered → silhouettes and "???" (Task 3).
  - §9 Journal screen, tap targets, contrast → Tasks 3, 4 and 8.
  - §8 backup → Task 6. §7.3 and §2 anti-goal (an update must not break a friend's game) → Tasks 6 and 7.
  - §11 compat fixtures → Tasks 5 and 6.
- **Frozen formats:** no conflict. M6 adds no share-code bytes, no spar change, no stored-save field and no content rows. The only new number is the backup **file**'s `schema: 2`, which v0.1.0 already rejects as `newer` (verified at tag v0.1.0: `migrate` throws `SaveError('newer')` for `schema > SAVE_SCHEMA`, and `parseBackup` maps that to `'newer'`). It is never stored.
- **Resolved from M5's known limit:** a backup holding a hybrid, or any species above 6, is now refused by v0.1.0 instead of restoring a blank pet or a hybrid egg that stops time. What's left is a stored save shared between a v0.2.0 tab and a v0.1.0 tab left open during the update (the Mixed versions row). It is readable both ways. Its meaning can slip only while that old tab stays open.
- **Known trade-off:** a friend on v0.1.0 can't restore a backup from a coop that has met any new species until they update. The message already says to update.
