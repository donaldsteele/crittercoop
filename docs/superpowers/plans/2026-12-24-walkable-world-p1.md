# The world and your keeper (v0.19.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementers are held to `.superpowers/roadmap/implementer-contract.md`.

**Goal:** Opening the app puts you, as your own keeper, in a walkable top-down Yard with your pets roaming it. You tap the ground to walk and tap a pet, the nest or the noticeboard to walk there and open its panel. A one-tap "Feed all" is always on screen. A backpack replaces the bottom tab bar. Everything the Coop screen showed gets a home in the world. New players make their keeper in onboarding, existing players are asked once, and the look can be changed in Settings. This is phase 1 of the walkable world spec. Kitchen, Meadow and Decorate stay screens, reached from the backpack.

**Architecture:**
- **Pure world logic** (`src/world/`, no DOM, no canvas): the tile grid, pathfinding, camera, the keeper walker, the Yard map, 2D pet roaming and tap hit-testing.
- **Core and save:** `src/core/keeper.ts` (look validation and the creator prompt rule), `src/core/feedAll.ts`, and two optional save fields, `keeper` and `keeperAsked`.
- **Render:** `src/render/worldArt.ts` (season-recoloured tiles and fixed-colour world things), `src/render/keeperArt.ts` (the keeper recoloured with `paintFrame`), and `src/render/worldScene.ts` (one frame: visible tiles, then every sprite sorted by feet y). `drawPet` gains an optional `mirror`.
- **UI:** `WorldScreen` renders the routes `#/` and `#/backpack` on one full-screen canvas, with DOM over it: the news strip, the world bar (Feed all, Pets, Places, Backpack) and panels (pet care, nest, noticeboard, report, Pets list, Places list, backpack, keeper creator). `CoopScreen` is retired. `NavBar` becomes a two-link bar (Yard, Backpack) on every other screen.

**Tech Stack:** TypeScript, Preact + @preact/signals, Vite, vitest, Playwright (production build on port 4173), pngjs for sprite sheets.

**Spec:** `docs/superpowers/specs/2026-12-24-critter-coop-walkable-world-design.md`, phase 1 only ("Phasing", item 1). Its other sections apply only as far as phase 1 reaches: no garden, pond, forage, ball toss, pot, toy box, gates, Meadow area, Orchard or in-world decor placing.

## Calls made

1. **`#/pet/<id>` stays today's full pet card in phase 1.** It is the target of the pet panel's "More" button. `#/meadow`, `#/kitchen`, `#/decorate` and `#/festival` also keep their screens. Mapping old routes into the world waits for phase 3, when those screens retire.
2. **`CoopScreen.tsx` is deleted, and every one of its tests is ported**, case by case, to its new home (mapping in Task 7). `Scene` stays, because the Sitter and Decorate screens still draw it. `useClock` moves to `src/ui/useClock.ts`.
3. **The backpack is a route, `#/backpack`,** drawn by the same `WorldScreen` instance. `NavBar` keeps its name and its in-memory `showTab` switching (the v0.2.4 Android freeze fix), with two links: "Yard" (`#/`) and "Backpack" (`#/backpack`).
4. **The world bar holds Feed all, Pets, Places and Backpack.** It is always visible, above every panel, so Feed all is one tap even while the keeper creator is open. The Pets and Places lists are in the bar, not only in the backpack.
5. **Panels are non-modal** and cover only the canvas. Opening another panel or the backpack while the creator is open counts as "Later".
6. **The world keeps a visually hidden `<h2>` with the coop name**, as the page heading for screen readers. The backpack header shows the name as text.
7. **News strip order is by urgency:** a trip choice waiting, an unseen report, a runaway note (one per pet), the soonest egg countdown ("Egg hatches in m:ss", which is what "an egg ready to hatch" means here), and last the backup nudge. Today the backup banner comes first. It moves last because it waits for days.
8. **Feed all feeds a pet exactly when one tap of Chow would count.** That means: home in the coop, not away or run away, awake after `advance`, `hunger < TUNING.fullAt` (95), and Chow is not its hated food. It folds `feedPet(…, BASIC_FOOD_ID, env)` over those pets in coop order.
9. **The keeper step in onboarding comes after the greeting**, and only when no adopt or spar code is pending. With a pending code, onboarding goes straight to the link, and the world asks the next time it opens. "Later" stores `keeperAsked` (the local day), so the world asks at most once a day.
10. **The yard shows no festival bunting in phase 1.** A top-down yard has no sky to hang it in. The festival lives on the noticeboard card, phase 3 adds the stall, and the Decorate and Sitter scenes keep their bunting.
11. **Decor never blocks walking.** Placed pieces are drawn at `YARD_DECOR_TILES[slot]` and depth-sorted with everything else.
12. **Postcards keep their existing look.** `drawPostcard` paints its own side-view picture and is not edited.
13. **World scale:** 1 canvas px = 1 CSS px. A tile is 32 px (16 blocks at `WORLD_P = 2`). Pets draw at base 2 (babies 32 px, adults 48 px) and the keeper is 48 px.
14. **Skin tones are natural human tones (controller ruling)**, light to deep brown, kept in their own hex table `SKIN_HEX` in `keeperArt.ts`. `PALETTE` stays 16 entries (an existing test pins it, and genes index it).

## Global Constraints

- **Frozen formats.** These never change:
  - share code v1 (every kind), spar sim v1, transfer format v1
  - `SAVE_SCHEMA = 1`
  - every existing file in `tests/fixtures/`
  - the league table, `species.ts`
  - existing content rows: FOODS, DISHES, PLACES, TRINKETS, HATS, ACHIEVEMENTS, GOALS, FESTIVALS, SEASONS, DECOR, `YARD_SLOTS` indexes and kinds, KITCHEN_GAMES, GATHER_DROPS
  - released diary kinds, the existing `tally` key names
- **New formats freeze at release:**
  - `src/data/keeper.ts` option rows (`KEEPER_SKINS` 0 to 3, `KEEPER_HAIRSTYLES` 0 to 3, `KEEPER_HAIR_COLORS` 0 to 5, `KEEPER_SHIRTS` 0 to 5): their order and keys, append-only
  - the save fields `CoopState.keeper` and `CoopState.keeperAsked`
  - the route `#/backpack`
- **Art data, not frozen:** the Yard map, `YARD_THINGS`, `YARD_DECOR_TILES`, `KEEPER_START`, the roam, camera and walk tunings, the colours each keeper option paints, and all new drawings before release.
- **New save fields are optional and validated:**
  - `keeper`: an object whose `skin`, `hair`, `hairColor` and `shirt` are integers inside their table's length. Anything else drops the field (the default keeper is drawn and the creator is due). Only the four keys are kept.
  - `keeperAsked`: an `isCount`. Anything else drops it.
  - `migrate` leaves absent fields absent, so `migrate(m18)` still equals m18. Neither field makes a backup say schema 2.
- **Nothing old moves.** No random outcome changes: no trip, tick, snack, spar, gift or gather code is edited. `expeditionPlan.test.ts`, `decorPins.test.ts` (V0160 and decor digests) and every `sim`/`spar` test pass unedited.
  - Pet roaming uses its own hash labels (`'roam-home'`, `'roam'`, `'roam-phase'`, `'roam-rest'`) and is drawing only, never saved.
  - Every existing sheet in `public/sprites/` stays byte-identical.
  - `Scene`, `drawBackdrop`, `drawPostcard`, `SitterScreen` and `DecorateScreen` are not edited.
- **Import rules:**
  - `src/world/*` imports only `src/core/hash.ts`, `src/data` and types. It has no DOM, canvas or signals.
  - `src/data/keeper.ts` imports nothing at runtime, because `scripts/build-sprites.mjs` imports it.
  - `src/render/*` may import `src/world` types and constants.
- **Navigation.** Use `navigate()`, never `location.hash`. Backpack items and the NavBar switch screens with `showTab` (no hash change). Every existing hash route and every incoming code link keeps working: `#/adopt/<code>`, `#/spar/<code>`, `#/gift/<code>`, `#/team/<code>`, `#/join/<code>`, `#/trophy/<code>`.
- **Offline and phone.** No network calls. `npm run build` (which runs `scripts/check-dist.mjs`) must pass. Everything works on a 360 px wide phone with no sideways scroll.
- **Art.** `ART_SCALE` is 2, so art is drawn at 2x cell size, in the existing pixel style and `PALETTE`. Nothing imitates any existing game's art, names, map layout or UI.
- **Comfort.** `settings.comfort` keys `big`, `contrast` and `slow` keep working.
  - Panels are DOM, use `panel notch`, and every new `font-size` goes through `var(--text-scale)`. High contrast styles apply.
  - `role="status"` messages stay.
  - Slower games does not slow walking. Reduced motion (the phone's setting or Slower games, via `comfortOf(...).slow` or `prefersReducedMotion()`) makes the camera move without easing and keeps pets still.
- **Copy.** The Kitchen never says "recipe". New copy is listed in Tasks 5 to 8 and used verbatim.
- **Tooling.** Python is unavailable, so use node scripts.
- **Commits** end with these two lines:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`
- **Existing tests that may be edited**, and only as listed:
  - `src/ui/screens/CoopScreen.test.tsx`: retired in Task 7, after every case is ported by the mapping there
  - `src/ui/tabs.test.tsx`, line 91 of `src/ui/screens/SitterScreen.test.tsx`, and the two navbar/header cases in `src/ui/screens/JournalScreen.test.tsx` (Task 7)
  - the Continue cases in `src/ui/screens/Onboarding.test.tsx` (about line 89) and `src/ui/screens/AdoptLinkScreen.test.tsx` (about line 201) (Task 8)
  - the e2e files listed in Task 9
  - If any other existing test fails, stop and report rather than edit it.

## Review Focus

1. **An existing save opens into the world with everything in place.** Pets home in the coop roam the Yard. Incubating eggs sit in the nest, with their countdown in the news strip. Runaway notes lie by the house and are in the news strip. Placed decor stands at its frozen slot's tile. m2 to m18 load unedited. Pinned in Tasks 4, 7 and 9.
2. **Quick check-in.** Feed all works in one tap from the first frame, also while the keeper creator or any panel is open. It skips asleep, full, away, run-away and Meadow pets, and says so when nobody can eat. Each feed counts exactly like a Chow tap (Bond, `'feed'` event, goals, tallies, festival). Pinned in Tasks 2, 5 and 9.
3. **The Android freeze fix holds.** Backpack items, the NavBar's Yard/Backpack links and the world's Backpack button switch screens in memory with no hashchange, and Back returns to the screen the address names. Pinned in Tasks 7 and 9.
4. **The creator never stands in front of a code link.** An adopt or spar link opened before onboarding goes straight to the link after the greeting. Gift, team, join and trophy links render their own screens, and the creator only ever appears inside the world. Pinned in Tasks 8 and 9.
5. **Taps and motion behave.**
   - A tap on a pet standing over a thing picks the front-most (greatest feet y).
   - Tap targets are at least 44 px.
   - A tap on unreachable ground does nothing, and a closed tile walks you next to it.
   - Walking speed ignores Slower games. Reduced motion snaps the camera and stills the pets.
   - The world pauses drawing while the page is hidden.

   Pinned in Tasks 1, 4 and 5.

---

### Task 1: Grid, pathfinding, camera and the walker (pure)

**Files:**
- Create: `src/world/grid.ts`, `src/world/path.ts`, `src/world/camera.ts`, `src/world/walker.ts`
- Test: `src/world/path.test.ts`, `src/world/camera.test.ts`, `src/world/walker.test.ts`

**Interfaces:**
- Produces, in `src/world/grid.ts`:
  - `export const WORLD_P = 2` (canvas px per art block) and `export const TILE = 32` (canvas px per tile)
  - `export interface Tile { tx: number; ty: number }`, `export interface Pt { x: number; y: number }`, `export interface View { w: number; h: number }`, `export interface Box { x: number; y: number; w: number; h: number }`
  - `export type Facing = 'down' | 'up' | 'left' | 'right'`
  - `export interface WalkGrid { w: number; h: number; open: Uint8Array }` (row-major, 1 = walkable)
  - `export function makeGrid(w: number, h: number, isOpen: (tx: number, ty: number) => boolean): WalkGrid`
  - `export function isOpen(g: WalkGrid, t: Tile): boolean` (false off the map)
  - `export function tileAt(p: Pt): Tile` (`Math.floor(x / TILE)`)
  - `export function tileCentre(t: Tile): Pt` (`tx * TILE + 16`, `ty * TILE + 16`)
  - `export const chebyshev = (a: Tile, b: Tile): number`
- Produces, in `src/world/path.ts`:
  - `export function findPath(g: WalkGrid, from: Tile, to: Tile): Tile[] | null`. It returns the tiles after `from` up to and including `to`, `[]` when they are equal, and `null` when `to` is closed or unreachable.
  - `export function findPathNear(g: WalkGrid, from: Tile, goal: Tile, range = 1): Tile[] | null`. The candidates are the open tiles at Chebyshev distance 1 to `range` from `goal`, never `goal` itself. It returns the cheapest path to any candidate, `[]` if `from` is already one, and `null` if none is reachable.
- Produces, in `src/world/camera.ts`:
  - `export const CAMERA_EASE_MS = 150`
  - `export function cameraGoal(focus: Pt, view: View, world: View): Pt`. The camera's top-left puts `focus` at the view centre, clamped to `[0, world − view]` on each axis. An axis where the world is smaller than the view is centred (negative offset).
  - `export function easeCamera(cur: Pt, goal: Pt, dtMs: number, reduced: boolean): Pt`. With `reduced` it returns `goal`. Otherwise it returns `cur + (goal − cur) · (1 − e^(−dt/CAMERA_EASE_MS))`, rounded to whole px, snapping to `goal` within 1 px.
  - `export const toWorld = (screen: Pt, cam: Pt): Pt`
- Produces, in `src/world/walker.ts`:
  - `export const KEEPER_SPEED = 72` (canvas px per second; never scaled by Slower games)
  - `export interface Walker { pos: Pt; path: readonly Tile[]; facing: Facing; walked: number }`
  - `export function walkerAt(t: Tile, facing: Facing = 'down'): Walker`
  - `export function startWalk(w: Walker, path: readonly Tile[]): Walker`
  - `export function stepWalker(w: Walker, dtMs: number, speed = KEEPER_SPEED): Walker`. It clamps `dtMs` to 100 and moves toward `tileCentre(path[0])`, dropping a tile once reached and carrying the leftover distance on. `facing` comes from each segment: left/right when `|dx| ≥ |dy|`, else up/down. It adds the distance moved to `walked`. An idle walker is returned as itself.
  - `export function walkFrame(w: Walker): 0 | 1 | 2`. It is 0 while idle, else `1 + (Math.floor(w.walked / 12) % 2)`.
  - `export function stepKey(g: WalkGrid, w: Walker, dir: Facing): Walker`. It sets the path to the one open neighbour in `dir` (from the tile the walker is on or heading to), or only turns to face `dir` if that neighbour is closed.

The path algorithm is A* over 8 neighbours with costs 10 and 14 and an octile heuristic. A diagonal step is allowed only when both orthogonal tiles it passes are open (no corner cutting). Ties on f, then h, go to the earlier-discovered node, and neighbours are discovered in the order N, E, S, W, NE, SE, SW, NW, so paths are deterministic.

- [ ] **Step 1: Write the failing tests**

```ts
// path.test.ts (grids built from string rows: '.' open, '#' closed)
test('findPath on an open 5×5 grid from (0,0) to (4,4) is the 4-step diagonal', () => {});
test('findPath goes around a wall and never cuts a corner between two closed tiles', () => {});
test('findPath returns [] for from = to, and null for a closed or walled-off target', () => {});
test('findPath gives the same path every call (deterministic ties)', () => {});
test('findPathNear stops beside a closed goal, never on it; [] when already beside it; null when every side is closed', () => {});
test('findPathNear with range 2 picks the cheapest candidate', () => {});
// camera.test.ts
test('cameraGoal centres the focus and clamps at every edge of a 768×576 world in a 360×640 view (y centred: world shorter than view)', () => {});
test('easeCamera with reduced returns the goal; without, it moves part way, rounds, and snaps within 1 px', () => {});
// walker.test.ts
test('stepWalker moves 72 px per second along the path, carries leftover distance across tiles and empties the path on arrival', () => {});
test('stepWalker clamps a 5 s frame to 100 ms of movement', () => {});
test('facing follows the segment: right, then up; an idle walker is returned as itself', () => {});
test('walkFrame is 0 idle and alternates 1, 2 every 12 px walked', () => {});
test('stepKey steps one open tile in a direction and only turns when that tile is closed', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/world` and expect it to FAIL (modules missing).
- [ ] **Step 3: Implement** the four modules.
- [ ] **Step 4: Run** `npx vitest run src/world`, `npx vitest run` and `npx tsc --noEmit`, and expect all to PASS.
- [ ] **Step 5: Commit** `feat(world): tile grid, pathfinding, camera and the walker`

### Task 2: Keeper look, Feed all and the save fields (core)

**Files:**
- Create: `src/data/keeper.ts` (header comment like `hats.ts`: frozen, append-only, "option indexes are stored in saves"; runtime imports none)
- Modify: `src/data/index.ts` (exports)
- Modify: `src/core/types.ts`:
  - `export interface KeeperLook { skin: number; hair: number; hairColor: number; shirt: number }`
  - `CoopState.keeper?: KeeperLook` ("How the player's keeper looks (v0.19.0): indexes into data/keeper.ts. Absent: the default keeper, and the creator is due.")
  - `CoopState.keeperAsked?: number` ("The local day the keeper creator was last put off with Later (v0.19.0).")
- Create: `src/core/keeper.ts`, `src/core/keeper.test.ts`
- Create: `src/core/feedAll.ts`, `src/core/feedAll.test.ts`
- Modify: `src/store/save.ts` (`keeper`, `keeperAsked` in `migrate`), `src/store/save.test.ts`, `src/store/backup.test.ts`, `src/store/transfer.test.ts` (new tests only)
- Modify: `src/data/content.test.ts` (new tests only)

**Interfaces:**
- `src/data/keeper.ts` exports `KeeperOption { key: string; name: string }` and these tables:
  - `KEEPER_SKINS`: `light` Light, `warm` Warm, `tan` Tan, `deep` Deep
  - `KEEPER_HAIRSTYLES`: `short` Short, `long` Long, `curly` Curly, `tied` Tied up
  - `KEEPER_HAIR_COLORS`: `dark` Dark, `brown` Brown, `ginger` Ginger, `golden` Golden, `silver` Silver, `lilac` Lilac
  - `KEEPER_SHIRTS`: `rose` Rose, `teal` Teal, `gold` Gold, `leaf` Leaf, `lilac` Lilac, `orange` Orange
- `src/core/keeper.ts`:
  - `export const DEFAULT_KEEPER: KeeperLook = { skin: 1, hair: 0, hairColor: 1, shirt: 1 }`
  - `export function isKeeperLook(v: unknown): v is KeeperLook`
  - `export function keeperOf(c: CoopState): KeeperLook` (`c.keeper ?? DEFAULT_KEEPER`)
  - `export function keeperDue(c: CoopState, now: number): boolean` (`c.keeper === undefined && c.keeperAsked !== localDay(now)`)
  - `export function setKeeper(c: CoopState, look: KeeperLook): OpResult`. It refuses `'bad-look'`, stores only the four keys and deletes `keeperAsked`.
  - `export function snoozeKeeper(c: CoopState, now: number): OpResult`. It sets `keeperAsked: localDay(now)` and returns the coop itself when it is already that day.
- `src/core/feedAll.ts`:
  - `export function feedAllIds(c: CoopState, now: number): PetId[]`. It lists, in `Object.values(c.pets)` order, the pets where `carable(c, id)` is an entry, and `advance(entry, now)` is awake with `hunger < TUNING.fullAt`, and `genes.hatedFood !== BASIC_FOOD_ID`. Export `carable` from `coop.ts` if it is not already.
  - `export function feedAll(c: CoopState, env: Env): OpResult<{ fed: PetId[]; bondStepUp?: BondStep }>`. It folds `feedPet(next, id, BASIC_FOOD_ID, env)` over `feedAllIds(c, env.now())`, keeping the first `bondStepUp`. With none it returns `{ ok: true, coop: c, fed: [] }` with the same object.
- `migrate`: add `keeper: rawKeeper, keeperAsked: rawAsked` to the destructure, then:
  - `...(isKeeperLook(rawKeeper) ? { keeper: { skin, hair, hairColor, shirt } } : {})`
  - `...(isCount(rawAsked) ? { keeperAsked: rawAsked } : {})`

- [ ] **Step 1: Write the failing tests**

```ts
// content.test.ts
it('keeper option tables have 4, 4, 6 and 6 rows with unique keys, and none says "recipe"', () => {});
// keeper.test.ts
test('isKeeperLook accepts every in-range look and refuses 4 skins, -1, 1.5, strings, null and arrays', () => {});
test('keeperDue: absent keeper is due; Later today is not; tomorrow is again; a set keeper never is', () => {});
test('setKeeper stores only the four keys, clears keeperAsked, and refuses bad-look', () => {});
test('snoozeKeeper writes the local day and returns the coop itself the second time that day', () => {});
// feedAll.test.ts
test('feedAll equals feeding each eligible pet Chow one by one: same coop, same tally, goals and festival steps', () => {});
test('feedAll skips asleep, full (hunger 95), away, ran-away and Meadow pets, and a pet that hates Chow', () => {});
test('feedAll uses no stock, gives no treats, and each feed adds bondCare Bond and logs one feed event', () => {});
test('feedAll with nobody to feed returns ok, fed [], and the coop itself', () => {});
test('feedAll reports the first Bond step-up', () => {});
// save.test.ts
test('keeper and keeperAsked round-trip; absent stays absent (m18 still migrates to itself)', () => {});
test('a bad keeper (out of range, missing key, wrong type) drops the field; extra keys are cut; a bad keeperAsked drops; never fatal', () => {});
// backup.test.ts
test('keeper and keeperAsked alone keep a v0.1.0-readable backup at schema 1', () => {});
// transfer.test.ts
test('a transfer round-trip keeps keeper and keeperAsked', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/keeper.test.ts src/core/feedAll.test.ts src/store src/data` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. Every existing `coop`, `save`, `backup` and `transfer` test passes unedited.
- [ ] **Step 5: Commit** `feat(core): keeper look, Feed all and the keeper save fields`

### Task 3: Tile, world and keeper art (render)

**Files:**
- Create the art:
  - `art/sprites/tiles.txt`: frames `grass, tuft, flowers, path, bank, bank-edge, fence-h, fence-v`, 32 × 32 each, role chars. Roles: 2 ground, 3 tuft, 4 hill/bank, 5 petal A, 6 haze, 7 petal B, 8 flower heart.
  - `art/sprites/world.txt`: frames `house-l, house-r, tree, bush, nest, board`, 64 × 64 each, fixed colours.
  - `art/sprites/keeper.txt`: frames `down0, down1, down2, up0, up1, up2, side0, side1, side2`, 48 × 48 each, role chars. 1 outline, 2 shirt, 3 skin, 4 trousers, 5 eyes, 6 shine. `side*` faces right.
  - `art/sprites/keeper-hair.txt`: frames `<style>-down, <style>-up, <style>-side` for each `KEEPER_HAIRSTYLES` key in order, 48 × 48 each, role chars. 1 outline, 2 hair, 3 hair light.
- Modify: `scripts/build-sprites.mjs`:
  - `SPECIAL` entries `tiles` (size 32), `world` (64), `keeper` (48), `'keeper-hair'` (48, frames from `KEEPER_HAIRSTYLES` imported from `src/data/keeper.ts`)
  - `tiles`, `keeper` and `keeper-hair` written in role key colours, like `egg.png`
  - `WORLD_COLORS = { 1: 0 /* plum */, 2: 11 /* leaf */, 3: 12 /* sprout */, 4: 3 /* sand */, 5: 14 /* dusk */, 6: 2 /* cream */, 7: 5 /* rose */, 8: 4 /* orange */ }` and `fixedSheet('world', WORLD_COLORS)`
  - the header comment's sheet list
- Create: `public/sprites/tiles.png` (256 × 32), `world.png` (384 × 64), `keeper.png` (432 × 48), `keeper-hair.png` (576 × 48), all written by `npm run sprites`
- Create: `src/render/worldArt.ts`, `src/render/keeperArt.ts`, and tests `src/render/worldArt.test.ts`, `src/render/keeperArt.test.ts`
- Modify: `src/render/petRenderer.ts` (`drawPet` gains `mirror = false` as its 9th parameter; the preload list adds `preloadWorldArt()` and `preloadKeeperArt()`), `src/render/petRenderer.test.ts` and `src/render/art.test.ts` (new tests only)
- Modify: `src/ui/dev/SpriteGallery.tsx` (a "World" strip: every tile in each `SEASON_LOOKS` key, every thing, and every keeper option in all four facings and three frames)

**Interfaces:**
- Consumes: `Facing`, `TILE`, `WORLD_P` (Task 1); `KeeperLook`, `src/data/keeper.ts` (Task 2).
- `src/render/worldArt.ts` (header: "Art data, not content: retunable, not frozen, never in a save."):
  - `export type TileArt = 'grass' | 'tuft' | 'flowers' | 'path' | 'bank' | 'bank-edge' | 'fence-h' | 'fence-v'` and `export const TILE_ART: readonly TileArt[]` (sheet order)
  - `export type ThingArt = 'house-l' | 'house-r' | 'tree' | 'bush' | 'nest' | 'board'` and `export const THING_ART: readonly ThingArt[]`
  - `export function preloadWorldArt(): Promise<void>`, which never rejects
  - `export function tileColors(season?: SeasonKey): FormDef['colors']`. Each role is the `PALETTE` index of `yardLook(season)`'s colour: outline 0, main `ground`, light `tuft`, accent `hill`, eye `petals[0]`, shine `haze`, pattern `petals[1]`, extra `heart`.
  - `export function drawTile(ctx: CanvasRenderingContext2D, art: TileArt, x: number, y: number, season?: SeasonKey): void`. It draws 32 × 32 at (x, y), painted once per season and art through `paintFrame` with a synthetic `FormDef` and an empty pattern. It draws nothing before the sheet loads.
  - `export function drawThing(ctx: CanvasRenderingContext2D, art: ThingArt, x: number, y: number): void` (64 × 64 at top-left)
- `src/render/keeperArt.ts`:
  - `export const KEEPER_BLOCKS = 24`
  - `export const SKIN_HEX: readonly string[] = ['#f6d3b8', '#dfa77e', '#a8683f', '#5e3a24']` (light, warm, tan, deep: natural tones, not PALETTE entries). The skin role is painted with these hex colours; every other keeper role uses PALETTE indexes. Each skin also needs a shade one step darker for its shading pixels, derived in code or listed beside it. `PALETTE` is not edited.
  - `export const HAIR_COLORS: readonly (readonly [number, number])[] = [[1, 14], [14, 3], [4, 7], [7, 8], [15, 2], [13, 6]]` (main, light)
  - `export const SHIRT_COLORS: readonly number[] = [5, 9, 7, 11, 13, 4]`
  - `export const KEEPER_HEAD_DY: readonly number[] = [0, 1, 1]` (art px the head drops per walk frame; the hair layer follows)
  - `export function preloadKeeperArt(): Promise<void>`, which never rejects
  - `export function drawKeeper(ctx: CanvasRenderingContext2D, look: KeeperLook, x: number, y: number, p: number, facing: Facing, frame: 0 | 1 | 2): void`. Top-left, `KEEPER_BLOCKS · p` square. The body comes first, then the hair. `left` is the `side` frame mirrored. Painted canvases are cached per look and frame. An out-of-range index draws with option 0, and nothing is drawn before load.
- `drawPet`: the sprite flips when `pose.flip !== mirror`, and the hat is passed the same flip. With `mirror` false, the calls are exactly those of v0.18.0.

**Making the art:** follow week 5's "Making the art" steps (`docs/superpowers/plans/2026-12-24-dress-up.md`, Task 1):
- 1 px plum outlines.
- Tiles tile seamlessly edge to edge. The bank reads as a raised grassy ledge, and the bank edge as its front face.
- The keeper is a friendly round-headed person in Critter Coop's soft style, about 1.5x a baby pet's height. Hair layers sit on the head in every facing.
- Nothing may resemble a character, tile set or house from another game.
- Look at every cell in `#/dev/sprites` at 360 px, in each season.

- [ ] **Step 0: Record the sheets.** Run `sha256sum public/sprites/*.png > <scratch>/sprites-before.txt`.
- [ ] **Step 1: Write the failing tests**

```ts
// art.test.ts
it('tiles.png is 256×32 in role key colours, 8 frames in TILE_ART order; world.png is 384×64 in WORLD_COLORS only', () => {});
it('keeper.png is 432×48 and keeper-hair.png 576×48 (4 styles × 3 facings), role key colours only, every frame outlined', () => {});
// worldArt.test.ts (stub ctx)
it('tileColors maps every role to a PALETTE index for each season; winter ground is PALETTE[2]', () => {});
it('drawTile and drawThing draw nothing before load', () => {});
// keeperArt.test.ts
it('the option colour tables have one row per keeper option', () => {});
it('drawKeeper draws body then hair; left mirrors the side frame; an out-of-range look draws option 0; nothing before load', () => {});
// petRenderer.test.ts
it('drawPet with mirror false makes the same calls as without it; with mirror true the sprite and hat flip, and a flipping pose unflips', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/render` and expect it to FAIL.
- [ ] **Step 3: Implement**, following "Making the art" above.
- [ ] **Step 4: Run** `npm run sprites`. Then `sha256sum -c <scratch>/sprites-before.txt` must print OK for every existing sheet, and `git status --porcelain public/sprites` must list only the four new PNGs. Run `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS.
- [ ] **Step 5: Commit** `feat(render): yard tiles, world things and the keeper sprite`

### Task 4: The Yard map, pet roaming, hit-testing and the world frame

**Files:**
- Create: `src/world/yard.ts`, `src/world/roam.ts`, `src/world/hit.ts`, and tests `src/world/yard.test.ts`, `src/world/roam.test.ts`, `src/world/hit.test.ts`
- Create: `src/render/worldScene.ts`, `src/render/worldScene.test.ts`

**Interfaces:**
- Consumes: Task 1 (grid, path), Task 3 (`TileArt`, `ThingArt`, `drawTile`, `drawThing`, `drawDecor` from `decorArt.ts`).
- `src/world/yard.ts`:
  - `export const YARD_ROWS: readonly string[]`: 24 columns × 18 rows. The fence runs round the edge, the bank (`^` with `v` below it) runs along the back rows, and the path (`=`) leads to the house.
  - `export const YARD_LEGEND: Readonly<Record<string, { art: TileArt; open: boolean }>>`. The open tiles are `.` grass, `,` tuft, `*` flowers and `=` path. The closed ones are `^` bank, `v` bank-edge, `-` fence-h and `|` fence-v.
  - `export interface WorldThing { id: string; kind: 'house' | 'tree' | 'bush' | 'nest' | 'board'; tx: number; ty: number; w: number; h: number; use?: 'nest' | 'board' }`. The footprint is closed, and the art's bottom centre sits on the footprint's bottom centre (a feet y of `(ty + h) * TILE`). The house is `house-l` and `house-r` side by side.
  - `export const YARD_THINGS: readonly WorldThing[]`: one house, one nest (id `'nest'`) and one noticeboard (id `'board'`) beside the house, and at least 4 trees and 3 bushes.
  - `export const YARD_DECOR_TILES: readonly Tile[]`: one per `YARD_SLOTS` index. Slots 0 and 1 are on `^` tiles, and 2 to 9 on distinct open tiles outside every footprint.
  - `export const NOTE_TILES: readonly Tile[]` (4 open tiles by the house)
  - `export const KEEPER_START: Tile`
  - `export const YARD_GRID: WalkGrid` (the legend's open tiles less every footprint)
  - `export const YARD_PX: View` (`{ w: 768, h: 576 }`)
  - `export const ROAM_TILES: readonly Tile[]`: the open tiles whose 8 neighbours are all open, less `NOTE_TILES` and the tiles in front of the house door
  - `export function useTileOf(thing: WorldThing): Tile`: the open tile below the footprint's bottom centre, where the keeper stands to use it
- `src/world/roam.ts`:
  - `export const ROAM_WINDOW_MS = 20_000`, `ROAM_SPEED = 40` (px per second), `ROAM_PATCH = 4`
  - `export interface RoamPose { pos: Pt; facing: 'left' | 'right'; moving: boolean }`
  - `export function roamSpot(seed: number, k: number, tiles: readonly Tile[]): Tile`. The anchor is `tiles[hash32('roam-home', seed >>> 0) % n]`. The candidates are the tiles within Chebyshev `ROAM_PATCH` of the anchor, and the spot is `cand[hash32('roam', seed >>> 0, k) % cand.length]`.
  - `export function roamAt(seed: number, tMs: number, still: boolean, grid: WalkGrid, tiles: readonly Tile[]): RoamPose`
    - `phase = hash32('roam-phase', seed) % ROAM_WINDOW_MS`, and `k = Math.floor((tMs + phase) / ROAM_WINDOW_MS)`. Wrap epoch time first, as `wanderX` does.
    - Inside window k, the pet walks `findPath(grid, spot(k − 1), spot(k))` over `min(len · TILE / ROAM_SPEED s, ROAM_WINDOW_MS − 2000)`, then rests at `spot(k)`.
    - Facing comes from the current segment's dx (keeping the last while resting; `'right'` with no segment yet).
    - Paths are memoised (the cache is cleared at 256 entries).
    - With `still`, the pet stands at `roamSpot(seed, hash32('roam-rest', seed), tiles)`, facing right and not moving.
- `src/world/hit.ts`:
  - `export const MIN_WORLD_TAP = 44`
  - `export interface Hittable { id: string; box: Box; feet: number }`
  - `export function tapBox(box: Box): Box` (grown evenly about its centre to at least 44 × 44)
  - `export function hitAt(p: Pt, items: readonly Hittable[]): string | undefined`. It returns the item with the greatest `feet` whose `tapBox` holds `p`, the later one on a tie.
- `src/render/worldScene.ts`:
  - `export interface WorldSprite { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }`
  - `export function drawYardTiles(ctx, cam: Pt, view: View, season?: SeasonKey): void`. It draws only the tiles that meet the view, at `(tx · TILE − cam.x, ty · TILE − cam.y)`.
  - `export function thingSprites(things: readonly WorldThing[], cam: Pt, eggs: readonly Egg[], tMs: number): WorldSprite[]`. The nest draws up to 4 incubating eggs in it with `drawEgg` at base 2.
  - `export function decorSprites(placements: readonly DecorPlacement[] | undefined, cam: Pt): WorldSprite[]`. Each piece is drawn with `drawDecor` at `WORLD_P`, 12 blocks square (18 for `back` slots), bottom centre on the bottom centre of `YARD_DECOR_TILES[slot]`. `[]` for undefined or empty.
  - `export function drawWorldFrame(ctx, cam: Pt, view: View, season: SeasonKey | undefined, sprites: readonly WorldSprite[]): void`. It draws the tiles, then the sprites sorted by `feet` (stable).

- [ ] **Step 1: Write the failing tests**

```ts
// yard.test.ts
test('YARD_ROWS is 24×18, every char is in YARD_LEGEND, and the edge is fence', () => {});
test('every open tile of YARD_GRID is reachable from KEEPER_START (one component)', () => {});
test('the nest and board each have a reachable useTileOf, and no footprint overlaps another or leaves the map', () => {});
test('YARD_DECOR_TILES has one tile per YARD_SLOTS index: slots 0-1 on bank tiles, 2-9 distinct, open and outside every footprint', () => {});
test('ROAM_TILES holds at least 40 tiles, none closed, none a NOTE_TILE', () => {});
// roam.test.ts
test('roamAt is deterministic for a seed and time, and stays on open tiles along its whole walk', () => {});
test('within a window the pet walks then rests at roamSpot(k); facing follows dx', () => {});
test('roamAt works at epoch times like Date.UTC(2026, 11, 24) without losing precision', () => {});
test('still pets stand at their rest spot and do not move as time passes', () => {});
test('two seeds pick different home patches across 50 seeds (not all one anchor)', () => {});
// hit.test.ts
test('tapBox grows a 32 px pet box to 44 about its centre and keeps a bigger box', () => {});
test('hitAt returns the front-most (greatest feet) item under the point, the later one on a tie, undefined on empty ground', () => {});
// worldScene.test.ts (stub ctx recording drawImage and fillRect)
test('drawYardTiles draws only the tiles meeting a 360×640 view at camera (100, 0)', () => {});
test('drawWorldFrame draws tiles first, then sprites by feet y', () => {});
test('decorSprites puts slot 2 bottom-centre on its tile and slot 0 at 18 blocks; [] for undefined and []', () => {});
test('thingSprites draws one egg per incubating egg in the nest, at most 4', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/world src/render/worldScene.test.ts` and expect it to FAIL.
- [ ] **Step 3: Implement.** Lay the map out freshly for Critter Coop, not after any other game's farm layout.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS.
- [ ] **Step 5: Commit** `feat(world): the Yard map, roaming pets, hit-testing and the world frame`

### Task 5: The world screen: walking, the world bar, Feed all, and the Pets, Places, nest and noticeboard panels

**Files:**
- Create: `src/ui/useClock.ts` (`useClock` moved verbatim from `CoopScreen.tsx`). Modify `CoopScreen.tsx`, `QuestScreen.tsx` and `components/AwayPanel.tsx` to import it from there.
- Modify: `src/ui/components/PixelCanvas.tsx`:
  - optional `maxFps?: number`. When set, a frame draws only when at least `1000 / maxFps` ms have passed. The loop also stops on `visibilitychange` to hidden and restarts on visible.
  - optional `tabIndex?: number` and `onKeyDown?: (e: KeyboardEvent) => void`, passed to the canvas
  - Without them, the behaviour is exactly as before.
- Modify: `src/ui/components/PixelCanvas.test.tsx` (new tests only)
- Create: `src/ui/worldText.ts`, `src/ui/worldText.test.ts`
- Create: `src/ui/world/worldState.ts`, `src/ui/world/useViewSize.ts`, `src/ui/world/WorldBar.tsx`, `src/ui/world/WorldPanels.tsx`, `src/ui/world/WorldScreen.tsx`
- Create: `src/ui/world/WorldScreen.test.tsx`
- Modify: `src/ui/theme.css` (`.world`, `.world-canvas`, `.world-bar`, `.world-panel`, `.news-strip`; panels sit between the news strip and the bar and scroll inside, with `max-height: 60dvh`. The bar has the navbar's height and bottom offset, so the toast stack still clears it. Big-text and high-contrast rules for every new class.)

**Interfaces:**
- Consumes: Tasks 1 to 4, plus `feedAll` and `feedAllIds` (Task 2).
- `src/ui/worldText.ts`:
  - `FEED_ALL = 'Feed all'`, `PETS = 'Pets'`, `PLACES = 'Places'`, `BACKPACK = 'Backpack'`, `CLOSE = 'Close'`, `NEST = 'Nest'`, `NOTICEBOARD = 'Noticeboard'`
  - `FEED_NONE = 'No one is hungry and awake right now.'`
  - `feedAllText(n: number): string`: "Fed 1 pet some Chow." or "Fed 3 pets some Chow."
  - `worldLabel(where: string | undefined, near: readonly string[]): string`:
    - `"The yard. You are by the nest. Near you: Rowan and Hoot."`
    - `"The yard."` with nothing near
    - names joined "A, B and C"
  - `basketText(n: number): string`: "Basket: 1 egg" or "Basket: 2 eggs"
  - `NO_PETS = 'No pets in the coop right now. Bring some back from the Meadow.'`
- `src/ui/world/worldState.ts`:
  - `export type WorldPanel = { kind: 'pet'; id: string } | { kind: 'nest' } | { kind: 'board' } | { kind: 'pets' } | { kind: 'places' } | { kind: 'report'; id: string } | { kind: 'keeper' }`
  - `export const keeper = signal<Walker>(walkerAt(KEEPER_START))`. This is module state, so leaving to another screen and coming back keeps the keeper where it was.
  - `export const panel = signal<WorldPanel | null>(null)`
  - `export const worldStatus = signal('')`: the world's one status line, written by Feed all and the creator
  - `export function jumpBeside(target: Tile): void`. It puts the keeper, idle and without walking, on the first open tile at Chebyshev distance 1 from `target`, in the order S, E, W, N, SE, SW, NE, NW (S first, so the keeper stands in front), facing the target.
- `WorldScreen({ c, backpack }: { c: CoopState; backpack: boolean })` renders `<main class="world">` holding:
  - `<h2 class="visually-hidden">{c.coopName}</h2>`
  - the news strip slot (filled in Task 6)
  - the `PixelCanvas` (`class="world-canvas"`, `maxFps={30}`, `tabIndex={0}`, size from `useViewSize()`, which falls back to 360 × 640 when the window reports 0). The draw:
    - `cameraGoal(keeper.pos)` and `easeCamera(…, reduced)`, where `reduced = prefersReducedMotion() || comfortOf(c.settings, readMedia()).slow`
    - `drawWorldFrame` with `seasonLook(c.settings, t)` and these sprites:
      - `thingSprites(YARD_THINGS, cam, incubating eggs, t)`
      - `decorSprites(yardPlacements(c), cam)`
      - the ran-away notes (`drawExpeditionIcon('note')` at `NOTE_TILES[i]`, at most 4)
      - each home coop pet (up to `TUNING.coopSlots`) at `roamAt(pet.seed, t, reduced || sleeping, …)` via `drawPet(…, base 2, …, undefined, facing === 'left')`, its feet at the pose's y + 8
      - the keeper via `drawKeeper(keeperOf(c), …)`, feet at pos.y + 8
  - The canvas `label` is `worldLabel` (where: the nearest thing with a `use` within 2 tiles; near: pets within 3 tiles).
  - `data-keeper="tx,ty"` on the canvas (tests read it). Set it like PetScreen's `data-art`.
  - `<p class="visually-hidden" role="status" aria-live="polite">{worldStatus.value}</p>`, always rendered (use `hint` instead of `visually-hidden` while it holds text)
  - the panel slot: `panel.value` renders `PetsList`, `PlacesList`, `NestPanel` or `BoardPanel`. `pet`, `report` and `keeper` render their Task 6 and Task 8 components, and render nothing until those exist.
  - `<WorldBar>`
- **Tap:** convert the point with `toWorld` and run `hitAt` over pets (id `pet:<id>`), notes (`note:<id>`) and the things with a `use`.
  - A pet: walk with `findPathNear` beside the pet's current tile. On arrival, if the pet is within 2 tiles, set `panel` to `{ kind: 'pet', id }`. Otherwise re-path, at most 3 times, then open it anyway.
  - A note: `navigate('#/note/<id>')`.
  - The nest or board: walk to `useTileOf`, then open its panel.
  - Paths start from `tileAt(keeper.pos)`.
  - Ground: `findPath` to the tile, or `findPathNear` with range 1 if the tile is closed. `null` does nothing.
  - Every tap closes the open panel first and plays `sfx.play('tap')`.
- **Keys:** `onKeyDown` handles ArrowUp/Down/Left/Right and WASD with `stepKey(YARD_GRID, keeper, dir)` and `preventDefault`, ignored while a panel is open.
- `WorldBar()` renders `<nav class="world-bar navbar" aria-label="Yard">` with four `PixelButton`s:
  - "Feed all": `runOp((s, env) => feedAll(s, env))`. It writes `feedAllText(fed.length)` or `FEED_NONE` to `worldStatus`, and plays the yum sound or `'error'` for none.
  - "Pets" and "Places": set `panel` to `pets` or `places`.
  - "Backpack": `showTab('#/backpack')`.
- `WorldPanels.tsx`:
  - `WorldPanelFrame({ title, onClose, children })`: a `<section class="panel notch world-panel" aria-labelledby>` with an `<h3>` and a "Close" button. Focus moves to the heading on open and back to the opener on close.
  - `PetsList({ c })`: today's Coop chips, verbatim, in coop order.
    - A home pet is a `button.pet-chip`. It calls `jumpBeside` on its tile and opens its pet panel.
    - An away pet is `button.pet-chip.away` with "{name} · back in m:ss". It opens its pet panel without jumping.
    - A ran-away pet is `a.pet-chip.note-chip` "{name}'s note" linking `#/note/<id>`.
    - With no pets, `NO_PETS`.
  - `PlacesList()`: "Nest" and "Noticeboard" buttons. Each one jumps beside the thing and opens its panel.
  - `NestPanel({ c })`: "Egg hatches in m:ss" per incubating egg (with `useClock`), and the `basketText` badge when eggs wait.
  - `BoardPanel({ c })`: `<FestivalCard c now />` and `<GoalsCard c now />`.

- [ ] **Step 1: Write the failing tests**

```ts
// PixelCanvas.test.tsx
it('with maxFps 30, two frames 10 ms apart draw once; without it every frame draws', () => {});
it('with maxFps the loop stops while document.hidden and restarts on visible', () => {});
// worldText.test.ts
test('feedAllText, worldLabel joins and basketText read as listed; no world text says "recipe"', () => {});
// WorldScreen.test.tsx (render <WorldScreen c backpack={false} /> on a booted coop)
test('shows the coop name heading, a canvas labelled "The yard." and the Yard nav with Feed all, Pets, Places and Backpack', () => {});
test('Feed all feeds the two hungry awake pets (one in one tap) and says "Fed 2 pets some Chow."; a second tap says the none line; stored inventory unchanged', () => {});
test('Feed all is pressable while a panel is open', () => {});
test('Pets lists the chips as the Coop did: away "· back in", a ran-away note link to #/note/<id>, and the empty hint', () => {});
test('a Pets chip jumps the keeper beside the pet (data-keeper changes) and opens its pet panel', () => {});
test('Places → Nest jumps beside the nest and shows "Egg hatches in 10:00" and "Basket: 2 eggs"; the label says "by the nest"', () => {});
test('Places → Noticeboard shows the festival card and Today\'s goals', () => {});
test('a tap on open ground three tiles right walks there: after advancing 2 s of frames data-keeper is start + 3', () => {});
test('arrow keys on the focused canvas step the keeper; a closed tile only turns it; keys do nothing while a panel is open', () => {});
test('Slower games on: walking speed is unchanged; the camera snaps (no easing)', () => {});
test('Backpack switches to #/backpack without a hashchange', () => {});
test('the keeper position survives leaving to #/journal and coming back', () => {});
```

Drive frames with `vi.useFakeTimers()`, a stubbed `requestAnimationFrame`, and a stub 2D context that `getContext` returns.

- [ ] **Step 2: Run** `npx vitest run src/ui/world src/ui/worldText.test.ts src/ui/components/PixelCanvas.test.tsx` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` and `npx vitest run src/ui/theme.test.ts`, and expect all to PASS. `CoopScreen`, `QuestScreen` and `AwayPanel` tests pass unedited.
- [ ] **Step 5: Commit** `feat(ui): the walkable yard, Feed all and the Pets, Places, nest and noticeboard panels`

### Task 6: The pet care panel, the news strip and the report panel

**Files:**
- Create: `src/ui/petCare.ts`. Move `useSpeech` out of `PetScreen.tsx` unchanged and export it. Add `runCare` and `runTuck`. `PetScreen.tsx` uses all three, with no visible change.
- Create: `src/ui/world/PetPanel.tsx`, `src/ui/newsItems.ts`, `src/ui/newsItems.test.ts`, `src/ui/world/NewsStrip.tsx`
- Modify: `src/ui/world/WorldScreen.tsx` (render `NewsStrip`, `PetPanel` and the report panel), `src/ui/world/WorldScreen.test.tsx` (new tests)

**Interfaces:**
- `src/ui/petCare.ts`:
  - `export function useSpeech(entry: PetEntry): { line: …; speak: (r: SpeechContext) => void }` (as today)
  - `export async function runCare(id: PetId, action: 'pat' | 'rest' | number | { treat: number }): Promise<Reaction | null>`. It runs the same `runOp` branches as PetScreen's `care`, plays `'error'` and returns `null` on a refusal, and otherwise returns the reaction. The caller speaks and plays the reaction sound.
  - `export async function runTuck(id: PetId): Promise<boolean>`
- `PetPanel({ c, id, onClose }: …)` sits inside `WorldPanelFrame` titled with the pet's name. It holds:
  - `SpeechBubble`, `NeedsBars`, `BondHearts`
  - the buttons Feed (toggles `FoodPicker` exactly as PetScreen does), Pat (`Pat {name}`), Play (`navigate('#/play/<id>')`), Rest/Wake, Tuck in (as PetScreen shows it), and More (`navigate('#/pet/<id>')`)
  - the always-rendered `role="status"` tuck line
  - For an away pet: its `AwayPanel` and More only. A ran-away pet never opens a panel (its chip is the note link).
- `src/ui/newsItems.ts`:
  - `export type NewsOpen = { kind: 'link'; href: string } | { kind: 'report'; id: string } | { kind: 'nest' }`
  - `export interface NewsItem { key: string; text: string; more?: string; open: NewsOpen }`
  - `export function newsItems(c: CoopState, t: number): NewsItem[]`, in this order:
    1. the first needy pet: `"{name} needs you!"`, `more: "+{n} more"` when there are several, a link to `#/quest/<id>`
    2. the first unseen report: `"{name} is back! See the report"`, opening `report`
    3. each ran-away coop pet: `"{name} left a note"`, a link to `#/note/<id>`
    4. the soonest incubating egg: `"Egg hatches in m:ss"` (with `countdown`), opening the nest
    5. the backup nudge, on the CoopScreen rule (`needsBackup`): `"Time to back up your coop!"`, a link to `#/settings`
- `NewsStrip({ c, t })`:
  - It shows the first item only: a link (`<a href>`) for link items, else a button.
  - "Next news" (`aria-label`) cycles through the items when there is more than one, and the line shows "1 of 3".
  - It renders nothing for no items.
  - The visually hidden `role="status"` line announcing "{name} needs you" stays always rendered, as on the Coop screen today.
- The report panel is `WorldPanelFrame` titled "Trip report", holding `<ReportCard report />`. Its "Nice!" marks the report seen and closes the panel.
- `useEventToast(c)` toasts render in the world as on the Coop screen (`<EventToast role="status">`).

- [ ] **Step 1: Write the failing tests**

```ts
// newsItems.test.ts
test('order: needy, report, notes, soonest egg, backup; "+2 more" with three needy pets', () => {});
test('the egg line counts down from hatchAt and picks the soonest incubating egg; a basket egg adds none', () => {});
test('a coop with nothing to say has no items', () => {});
// WorldScreen.test.tsx
test('the news strip shows "Sorrel needs you!" as a link to #/quest/<id>, and Next news cycles "1 of 3"', () => {});
test('the report item opens the report panel; Nice! marks it seen and closes it', () => {});
test('the pet panel: Feed → Chow feeds and the bubble reacts; Pat is "Pat {name}"; More opens #/pet/<id>; Play opens #/play/<id>', () => {});
test('an asleep pet: Feed is off without treats, Wake shows, Tuck in writes the status line', () => {});
test('an away pet\'s panel shows its trip panel and More only', () => {});
test('a hatch shows the event toast with role status in the world', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui/newsItems.test.ts src/ui/world` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. `PetScreen.test.tsx` passes unedited.
- [ ] **Step 5: Commit** `feat(ui): pet care beside the pet, the news strip and the report panel`

### Task 7: The backpack, the Pantry, the two-link NavBar, and retiring the Coop screen

**Files:**
- Create: `src/ui/components/Pantry.tsx`, exporting `KitchenStash`, `KitchenBests`, `Cookbook` and `TreatsOnHand`, cut verbatim from `KitchenScreen` (same markup, ids, headings and copy). `KitchenScreen` renders them in today's order.
- Create: `src/ui/world/Backpack.tsx`, `src/ui/backpackText.ts`, `src/ui/backpackText.test.ts`
- Modify: `src/ui/router.ts` (`{ name: 'backpack' }` for `#/backpack`; doc comment), `src/ui/router.test.ts` (new test only)
- Modify: `src/ui/App.tsx`. `home` and `backpack` render `<WorldScreen c={c} backpack={route.name === 'backpack'} />` in the same position, so the instance is kept. Drop the `CoopScreen` import.
- Modify: `src/ui/components/NavBar.tsx`:
  - `LINKS` becomes `[{ label: 'Yard', hash: '#/' }, { label: 'Backpack', hash: '#/backpack' }]`
  - Yard is `aria-current="page"` for `current === 'home'`, and Backpack for every other route
  - export `tabTap(hash: string): (e: MouseEvent) => void`, the existing tap handler, for the backpack's links
- Delete: `src/ui/screens/CoopScreen.tsx`, `src/ui/screens/CoopScreen.test.tsx`
- Create: `src/ui/eventToast.test.ts` (the pure `eventText`/`eventSound` cases from `CoopScreen.test.tsx`, verbatim)
- Modify: `src/ui/world/WorldScreen.test.tsx` (the ported cases)
- Modify: `src/ui/tabs.test.tsx`, `src/ui/screens/SitterScreen.test.tsx` (line 91: link 'Coop' becomes 'Yard'), `src/ui/screens/JournalScreen.test.tsx` (listed below)
- Modify: `src/ui/theme.css` (`html.big-text .navbar` grid becomes 2 columns; `.backpack` lists wrap at 360 px; new font sizes via `var(--text-scale)`)

**Interfaces:**
- `src/ui/backpackText.ts`:
  - `BACKPACK_LINKS: readonly { label: string; hash: string }[]`, in this order:

    | Label | Hash |
    |---|---|
    | Journal | `#/journal` |
    | Kitchen | `#/kitchen` |
    | Meadow | `#/meadow` |
    | Decorate | `#/decorate` |
    | Game night | `#/gamenight` |
    | Send a gift | `#/gift` |
    | Adopt or paste a code | `#/adopt` |
    | Move to a new phone | `#/move/send` |
    | Settings | `#/settings` |

  - `PANTRY = 'Pantry'`, `DIARIES = 'Diary and postcards'`, `SPARRING = 'Sparring'`
  - `petsText(n: number, slots: number): string`: "2/4 pets"
- `Backpack({ c })` sits in `WorldPanelFrame` titled "Backpack". Closing it is `showTab('#/')`. It holds:
  - **Header:** `<p class="backpack-name">{c.coopName}</p>`, `<p class="coop-title">` (as the Coop showed it), `petsText(inCoop, TUNING.coopSlots)`, `<SoundToggle>` and `<InstallCard where="coop" now />`
  - **Buttons:** "Pets" and "Places", which open those world panels
  - **Links:** the `BACKPACK_LINKS` as `<a class="pixel-btn notch plain" href onClick={tabTap(hash)}>`, so they switch in memory
  - "Diary and postcards" and "Sparring", each a disclosure button (`aria-expanded`) listing the coop pets as links to `#/pet/<id>/diary` and `#/spar/pet/<id>` (via `tabTap`)
  - "Pantry", a disclosure showing `KitchenStash`, `TreatsOnHand`, `KitchenBests` and `Cookbook`
- **Port mapping for `CoopScreen.test.tsx`** (each case moves with its assertions; only the way to reach the element changes):
  - the title under the coop name, and the sound toggle → the backpack header
  - "Kitchen next to Journal" → the backpack lists Journal then Kitchen
  - a hatching egg, its toast, and the pet opening its page → news egg line, toast, then Pets → chip → panel → More → `#/pet/<id>`
  - the toast stack, and rolling fresh goals on day turnover → the world, and the noticeboard panel
  - waiting eggs in the basket badge → the nest panel
  - an away pet's chip countdown and return, and the ran-away note chip → the Pets list and the news strip
  - the encounter banner → the news strip
  - the festival card cases → the noticeboard panel
  - "Decorate in the body" → the backpack's Decorate link opens `#/decorate`
  - the eventToast text cases (grew up, two pets, mixed batch, drift, the three hybrid cases, the two snack cases) → `src/ui/eventToast.test.ts`
  - Retired, with a one-line comment in `WorldScreen.test.tsx` naming where the behaviour is still covered:
    - "passes the week's festival key to Scene" → `Scene.test.tsx`, plus Call 10
    - "passes seasonLook to Scene" → replaced by "the world draws tiles with `seasonLook`, and nothing when seasons are off"
    - "passes yardPlacements to Scene" → replaced by "the world draws `decorSprites(yardPlacements(c))`"
- **Listed edits to other tests:**
  - `tabs.test.tsx`: links 'Meadow'/'Adopt' become 'Backpack', and the shown route becomes `backpack`. Every other case is kept, with its hashes unchanged.
  - `JournalScreen.test.tsx`, "navbar marks Coop": it now expects `['Yard', 'Backpack']` with Backpack current.
  - `JournalScreen.test.tsx`, "the Coop header opens the Journal": it becomes "the backpack opens the Journal". Render at `#/backpack`, then click the Journal link.

- [ ] **Step 1: Write the failing tests**

```ts
// router.test.ts
test('#/backpack parses to backpack; #/backpack/x is home', () => {});
// backpackText.test.ts
test('BACKPACK_LINKS are the listed nine in order, petsText reads "2/4 pets", and no backpack text says "recipe"', () => {});
// WorldScreen.test.tsx
test('#/backpack shows the backpack header: name, title, "1/4 pets", sound toggle; Close returns to #/ without a hashchange', () => {});
test('every backpack link switches the screen without a hashchange, and Back returns to the yard', () => {});
test('Diary and postcards lists each pet\'s diary; Sparring lists each pet\'s spar page', () => {});
test('Pantry shows the Stash, Treats on hand, best scores and Cookbook exactly as the Kitchen does', () => {});
test('the NavBar on #/journal shows Yard and Backpack, Backpack current; Yard returns to the world in memory', () => {});
// + every ported CoopScreen case, by the mapping
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect the new tests to FAIL.
- [ ] **Step 3: Implement**, then make the listed test edits and the port. Check that `grep -rn "CoopScreen" src` finds nothing.
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` and `npx vitest run src/ui/theme.test.ts`, and expect all to PASS. `KitchenScreen.test.tsx`, `SitterScreen.test.tsx` (apart from line 91), `DecorateScreen.test.tsx` and `Scene.test.tsx` pass unedited.
- [ ] **Step 5: Commit** `feat(ui): the backpack and Pantry replace the tab bar; the Coop screen moves into the world`

### Task 8: The keeper creator: onboarding, the world prompt and Settings

**Files:**
- Create: `src/ui/keeperText.ts`, `src/ui/keeperText.test.ts`, `src/ui/components/KeeperCreator.tsx`, `src/ui/components/KeeperCreator.test.tsx`
- Modify: `src/ui/screens/Onboarding.tsx`. `GreetStep`'s finish runs as today when an adopt or spar code is pending. Otherwise it renames, then shows a `KeeperStep` (the creator with "Done" and "Later"). After that it navigates `#/pet/<id>` as today.
- Modify: `src/ui/world/WorldScreen.tsx`. On mount, if `keeperDue(c, now())` and no panel is open, open `{ kind: 'keeper' }` once per mount. Opening any other panel or the backpack while it shows runs `snoozeKeeper`.
- Modify: `src/ui/screens/SettingsScreen.tsx` (a "Your keeper" section before Comfort: a preview, and "Change how you look", which opens the creator inline with "Done" and "Cancel")
- Modify: `src/ui/screens/Onboarding.test.tsx` and `src/ui/screens/AdoptLinkScreen.test.tsx` (the listed Continue cases only: press "Done" before expecting `#/pet/<id>`), `src/ui/screens/SettingsScreen.test.tsx` and `src/ui/world/WorldScreen.test.tsx` (new tests)

**Interfaces:**
- Consumes: `setKeeper`, `snoozeKeeper`, `keeperDue`, `keeperOf` (Task 2); `drawKeeper` (Task 3).
- `src/ui/keeperText.ts`:
  - `KEEPER_HEAD = 'Make your keeper'`, `KEEPER_HINT = 'This is you in the yard. You can change it any time in Settings.'`
  - `SKIN = 'Skin'`, `HAIRSTYLE = 'Hair'`, `HAIR_COLOR = 'Hair colour'`, `SHIRT = 'Shirt'`
  - `DONE = 'Done'`, `LATER = 'Later'`, `CANCEL = 'Cancel'`
  - `SETTINGS_HEAD = 'Your keeper'`, `CHANGE = 'Change how you look'`, `SAVED = 'Your keeper is ready.'`
- `KeeperCreator({ start, onDone, onLater, laterLabel }: { start: KeeperLook; onDone: (l: KeeperLook) => void; onLater?: () => void; laterLabel?: string })`:
  - an `<h3>` with `KEEPER_HEAD`
  - a `PixelCanvas` preview drawing `drawKeeper` facing down, walking in place unless reduced motion (label "Your keeper")
  - four `role="radiogroup"` groups (Skin, Hair, Hair colour, Shirt), one `PixelButton` per option with `role="radio"` and `aria-checked`, named by the option's `name`, with arrow keys moving within a group
  - "Done" and, when `onLater` is given, the `laterLabel ?? LATER` button
  - `sfx.play('tap')` on every press
- In the world, the creator sits in `WorldPanelFrame`:
  - "Done" runs `setKeeper` and writes `SAVED` to `worldStatus`.
  - "Later" and "Close" run `snoozeKeeper`.
- `GiftLinkScreen`, `TeamLinkScreen`, `JoinLinkScreen`, `TrophyLinkScreen`, `AdoptLinkScreen`, `SparLinkScreen` and `MoveReceiveScreen` are not edited. They never show the creator.

- [ ] **Step 1: Write the failing tests**

```ts
// keeperText.test.ts
test('creator copy is as listed and never says "recipe"', () => {});
// KeeperCreator.test.tsx
test('four radio groups with 4, 4, 6 and 6 options; the start look is checked; arrows move within a group; Done returns the chosen look', () => {});
test('Later shows only when onLater is given', () => {});
// Onboarding tests (new)
test('after the greeting, a new player makes a keeper: Done stores it and opens #/pet/<id>', () => {});
test('Later in onboarding keeps no keeper, stores keeperAsked today, and opens #/pet/<id>', () => {});
test('with a pending adopt code the greeting goes straight to #/adopt/<code>, no creator', () => {});
// WorldScreen.test.tsx
test('an existing coop with no keeper sees the creator on opening the world; the default keeper is drawn meanwhile', () => {});
test('Later closes it and it does not return on remount the same day; it returns the next day', () => {});
test('opening Pets while the creator shows counts as Later; Feed all works while it shows', () => {});
test('a coop with a keeper never sees the creator', () => {});
test('#/gift/<code>, #/team/<code>, #/join/<code>, #/trophy/<code> and #/adopt/<code> render their own screens for a keeperless coop, with no creator', () => {});
// SettingsScreen.test.tsx
test('Your keeper: Change how you look opens the creator; Done saves; Cancel changes nothing', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect the new tests to FAIL.
- [ ] **Step 3: Implement.** Make the two listed Continue edits.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS.
- [ ] **Step 5: Commit** `feat(ui): make your keeper in onboarding, once in the world, and in Settings`

### Task 9: Frozen fixtures, compat, e2e and release prep

**Files:**
- Create: `tests/fixtures/save.m19.json`, by hand with a one-off node snippet (not committed), starting from the frozen `save.m18.json` read from disk (never regenerated). Add `keeper: { skin: 2, hair: 2, hairColor: 3, shirt: 4 }` and `keeperAsked: <dayIndex(savedAt)>`. It must satisfy `migrate(raw)` toEqual `raw`. The sitter stays on, as in m18.
- Modify: `scripts/make-fixtures.ts`:
  - add `backupM19()`: `migrate` the frozen `save.v1.json` from disk, add `keeper: { skin: 0, hair: 3, hairColor: 5, shirt: 0 }`, `exportBackup` it, check that it says schema 1 and parses back, then `writeFrozen('tests/fixtures/backup.m19.json', …)`
  - extend the header's frozen list with "save.m19.json (built from save.m18.json, not generated) and backup.m19.json since v0.19.0"
- Create: `tests/compat/v010-reads-m19-backup.compat.ts`, modelled on the m18 one (it asserts that `raw.coop.keeper` is defined)
- Modify: `scripts/compat-v010.sh` (copy `backup.m19.json`; add an "M19" header line)
- Modify: `src/store/save.test.ts`, `src/store/backup.test.ts` (new tests only)
- Modify: `e2e/helpers.ts`:
  - `onboard` presses "Done" on the keeper step after "Continue", then expects `#/pet/` as today
  - add `openBackpack(page)`, which presses the Yard bar's "Backpack"
  - add `openPets(page)`, which presses "Pets"
  - add `openPet(page, name)`: `openPets`, then the chip with that name, then "More", then expect `#/pet/`
- Create: `e2e/world.spec.ts`
- Modify these existing e2e files, as listed only (each change is a route to the same element; no expectation about game results changes):
  - `share.spec.ts`: after `nameCoopAndHatch` with a pending code, no keeper step. In step 4, `.pet-chip` goes through `openPets`, and "More" after the chip.
  - `story`, `festivals`, `dressup`, `goals`, `minigames`, `bond`, `kitchen`, `combine`, `growth`, `seasons`, `offline`, `expedition`: every `goto('/#/')` followed by a `.pet-chip` click becomes `openPet(page, name)`. Chip-only checks (expedition's "· back in", care-backup's visible chip) go through `openPets`.
  - `journal.spec.ts`: the header Journal link becomes the backpack's Journal link (still ≥ 44 px tall), and the navbar current becomes 'Backpack'. The PF1 step ("opens from the Coop header") becomes "opens from the backpack".
  - `kitchen.spec.ts` line 35 and `friends.spec.ts` line 32: open the backpack first.
  - `dressup.spec.ts` line 85: `.coop-title` is read in the backpack.
  - `festivals.spec.ts` lines 26 and 62, and `goals.spec.ts` line 12: open Places → Noticeboard first.
  - `story.spec.ts` line 109: "Nice!" is reached through the news strip's report item.
  - `nav.spec.ts`: rewritten for the two-link bar. From the pet page: Backpack, then Yard, then Backpack, with no navigations. Escape returns to the pet card.
  - `focus.spec.ts`: unchanged (the world has the canvas plus four bar buttons, at least 5).
  - If another spec breaks, scope its selector through these helpers and report it. Don't change copy.
- Modify: `package.json` and `package-lock.json` top-level version `0.19.0`

- [ ] **Step 1: Write the fixture tests:**
  - `'save.m19.json loads, keeps keeper and keeperAsked, and survives a save round-trip'`
  - `'backup.m19.json says schema 1 and restores to the same save'`
  - `'every earlier save fixture still migrates to itself'`

  Then run `npm run fixtures` (it logs `kept` for every earlier file) and `npx vitest run src/store`, and expect PASS.
- [ ] **Step 2: Write `e2e/world.spec.ts`** on the production build, with a 360 × 740 viewport and `timezoneId: 'UTC'` on every context, offline as in `decorate.spec.ts`. In every new spec, select buttons with `exact: true` ("Feed" is a substring of "Feed all").
  - **Walking.** Onboard, then go to `#/`.
    - The canvas label starts "The yard".
    - Click the canvas 96 px right of centre. `data-keeper` moves 3 tiles right.
    - Focus the canvas and press ArrowLeft twice. It moves 2 left.
    - Places → Nest: the label says "You are by the nest".
    - No sideways scroll.
  - **Keeper creator.** Go through onboarding by hand. After "Continue" the creator shows. Pick "Curly", "Ginger" and "Teal", then press Done. The pet page opens.
    - Reload Settings: "Your keeper" shows. Change the shirt to "Rose" and press Done.
    - The stored save holds `keeper.shirt === 0`.
  - **Feed all.** Restore a copy of `save.m19.json` with the sitter removed and `keeper` deleted, with the clock at `savedAt + 6 h`.
    - The creator shows.
    - Feed all, without closing it, says "Fed {n} pets some Chow." with the n the stored save predicts. Stored hunger rises and the inventory is unchanged.
    - A second press says "No one is hungry and awake right now."
    - The creator is still open (Feed all never snoozes it). Press Later and reload: it does not show again. Move the clock forward 1 day and reload: it shows again.
  - **Backpack.** Open it. It shows the coop name, "n/4 pets", and the nine links, Pets and Places.
    - Pantry shows "Stash".
    - Journal opens with no `framenavigated` event, and Escape returns to the yard.
    - Kitchen opens the Kitchen screen.
  - **A code link is not blocked.** On a keeperless restored coop:
    - Open an adopt link made by a second context's Share. The Adopt screen shows, with no creator.
    - Adopt, then go to `#/`: the creator shows.
    - Also go fresh to `#/adopt/<code>` before onboarding. After the greeting it opens the link with no keeper step.
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/world.spec.ts` and expect PASS. Then run the full `npm test`, `npm run e2e` and `scripts/compat-v010.sh`, and expect all to PASS.
- [ ] **Step 4: Check in a browser** with `npm run dev` at 360 px:
  - walking by tap and keys, the camera at every map edge, and pets in front of and behind trees, the house and decor
  - the yard in each season and with all ten decor spots filled
  - every panel with Big text and High contrast on
  - Slower games and reduced motion
  - the backpack's Back behaviour
  - the creator's look in all options
- [ ] **Step 5: Commit** `test(e2e): the walkable yard, keeper creator, Feed all and backpack; v0.19.0`

---

## Self-review

- **Spec coverage (phase 1):**
  - world engine, camera and tap-to-walk → Tasks 1, 4 and 5
  - keeper look and creator → Tasks 2, 3 and 8
  - the Yard map with roaming pets → Task 4
  - care panels → Task 6
  - placed decor at its spots → Tasks 4 and 5
  - Feed all → Tasks 2 and 5
  - news strip → Task 6
  - nest and noticeboard → Task 5
  - backpack with Pantry, replacing the tab bar → Task 7
  - Kitchen, Meadow and Decorate reachable from the backpack → Task 7
  - accessibility (Pets and Places lists, DOM panels, canvas label, keys) → Tasks 5 to 7
  - seasons recolour tiles → Task 3
  - pause when hidden and the frame cap → Task 5
  - fixture, e2e and version → Task 9
  - Out of phase 1, on purpose: gathering, ball toss, pot, toy box, gates, Meadow and Orchard areas, the festival stall, decor placing in the world, and the old-route mapping (Call 1).
- **Anti-goals checked:** nothing a player has is dropped (CoopScreen content mapped in Task 7, fixtures in Task 9). Feed all is one tap at all times (Call 4). No new network or large download (four small PNGs). Comfort is kept (Global Constraints). No medal or title moves: every screen that pays one still exists.
- **Consistency:** the names used across tasks are `TILE`, `WORLD_P`, `Tile`, `Pt`, `View`, `Box`, `Facing`, `WalkGrid`, `findPath`, `findPathNear`, `cameraGoal`, `easeCamera`, `toWorld`, `Walker`, `walkerAt`, `startWalk`, `stepWalker`, `walkFrame`, `stepKey`, `KeeperLook`, `DEFAULT_KEEPER`, `isKeeperLook`, `keeperOf`, `keeperDue`, `setKeeper`, `snoozeKeeper`, `feedAll`, `feedAllIds`, `drawTile`, `drawThing`, `drawKeeper`, `YARD_GRID`, `YARD_THINGS`, `YARD_DECOR_TILES`, `NOTE_TILES`, `KEEPER_START`, `ROAM_TILES`, `useTileOf`, `roamAt`, `roamSpot`, `hitAt`, `tapBox`, `drawWorldFrame`, `thingSprites`, `decorSprites`, `panel`, `keeper`, `jumpBeside`, `newsItems`, `runCare`, `runTuck` and `tabTap`.
- **Known risk:** `useSpeech` and the care handlers move out of `PetScreen.tsx`. `PetScreen.test.tsx` must pass unedited. If it doesn't, stop and report.
- **Known risk:** e2e specs that open the world on a restored save meet the creator panel. It is non-modal and leaves the news strip and bar usable, so only canvas taps are blocked. The listed helpers never tap the canvas.
- **Call 14 (ruling):** skin tones use `SKIN_HEX`, natural tones from light to deep brown, outside `PALETTE`, which stays 16 entries.
