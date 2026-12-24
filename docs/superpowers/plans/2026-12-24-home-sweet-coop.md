# Home sweet coop (v0.18.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players decorate the coop yard with cosmetic pieces. There are 20 pieces in 2x pixel art: 3 starters every coop has, and 17 found on trips, with the daily snack in their season, or paid by eight new titles. The pieces go in 10 fixed spots (2 hilltop, 8 yard), edited on a new Decorate screen. The Coop scene, the sitter scene and yard postcards draw them in the ruled order. Pieces can be given away as a new gift item type, byte 3. The first placement of a piece writes a merged diary line. This is the last roadmap week.

**Architecture:**
- **Content (frozen at release):**
  - `DECOR` and the spot kinds `YARD_SLOTS` (`src/data/decor.ts`).
  - ACHIEVEMENTS 26 to 33, each with a new optional `decor` prize, and the metric `decorPlaced`.
  - Diary kind 19, and gift item type 3.
- **Core:**
  - `src/core/decor.ts` (pure): ownership, spare copies, and `yardPlacements`, the validated layout every screen draws.
  - `src/core/decorOps.ts`: `placeDecor` (with the kind 19 line).
  - `settleAchievements` pays `decor`.
  - Trips gain `decorFind` at settlement from their own `'decor'` stream. The daily snack may bring the season's piece, decided by a `'season-decor'` hash.
  - Gifts accept `'decor'`.
- **Render:**
  - `src/render/decorArt.ts`: the sheet, `DECOR_SLOTS` geometry, `drawDecor`, `drawBackDecor` and `groundDecor`.
  - `drawBackdrop` draws back decor between the festival decoration and the hills. `Scene` draws the yard back row, then eggs, notes and the signpost, then the front row and pets by feet y. `Scene` also has an edit mode.
  - `drawPostcard` takes the layout for the yard.
- **UI:** the "Decorate" button in the Coop body, `DecorateScreen` (`#/decorate`), decor prizes on the titles wall and in the title toast, the snack toast, report loot, gift rows and link, the Festival screen's second prize line, and diary kind 19 text.

**Tech Stack:** TypeScript, Preact + signals, Vite, vitest, Playwright (production build on port 4173), pngjs for sprite sheets.

**Spec:** `docs/superpowers/specs/2026-12-24-critter-coop-home-sweet-coop-design.md`. Its tables are the source of truth for every id, key, name, number and line.

## Global Constraints

- **Frozen formats.** These never change:
  - share code v1 (every kind), spar sim v1, transfer format v1
  - `SAVE_SCHEMA = 1`
  - every existing file in `tests/fixtures/`
  - the league table, `species.ts`
  - existing content rows: FOODS 0 to 14, DISHES 1 to 11, PLACES 1 to 5 and their ENCOUNTERS, ENCOUNTER_PROMPTS 1 to 30, TRINKETS and TRINKET_PERKS 1 to 20, HATS 1 to 22, ACHIEVEMENTS 1 to 25, GOALS, FESTIVALS and the festival cycle, SEASONS
  - `HIDEOUT_PLACE_IDS`, `CLASSIC_FOOD_IDS`, `CLASSIC_DISH_IDS`
  - diary kinds 1 to 18, gift item types 0 to 2
  - the existing `tally` key names
  - the festival payout (`noteFestival` and `festivalBonus` are not edited)
- **New formats freeze at release:**
  - DECOR rows 1 to 20 (every column, including `spot` and `from`)
  - `YARD_SLOTS` (indexes 0 to 9: 0 and 1 `back`, 2 to 9 `ground`)
  - ACHIEVEMENTS 26 to 33 and the metric name `decorPlaced`
  - diary kind 19 and its place in `DIARY_MERGES` and `DIARY_MERGE_ANY_A`
  - gift item type 3 = `'decor'`
  - the save fields `CoopState.decor`, `CoopState.yard`, `CoopState.decorUsed` and `Loot.decorId`
  - the hash labels `'decor'` (trip stream) and `'season-decor'`
- **Art data, not frozen:** `DECOR_SLOTS` positions, `DECOR_COLORS`, the drawings themselves before release, `TUNING.decorFindChance` (0.08) and `TUNING.seasonDecorChance` (0.1).
- **New save fields are optional and validated:**
  - `decor`: entries with key `/^(0|[1-9]\d*)$/` and id ≤ 255, and an `isCount` value. Unknown ids are kept, and a non-object drops the field.
  - `yard`: entries with key 0 to 9 whose value is a known DECOR id with `spot === YARD_SLOTS[key]`. Others are dropped, and a non-object drops the field.
  - `decorUsed`: `isId8` items, unique and sorted. A non-array drops it.
  - `Loot.decorId`: absent or `isId8`, checked in `isLoot`. A bad one fails the save like a bad `trinketId`.
  - `migrate` leaves absent fields absent, so `migrate(m17)` still equals m17. No decor field makes a backup say schema 2.
- **Nothing else moves:**
  - Every trip plans and decides draw for draw as v0.17.0. Every existing `expeditionPlan.test.ts` and `expeditionOps.test.ts` test passes unedited.
  - `newCoop`, the daily snack's food, `seasonTreat`, goal rewards, spar rewards, `collectGift` and the festival prize give v0.17.0's results.
  - `drawBackdrop` and `Scene` with no decor (or an empty list), the sitter scene, and every postcard with no decor paint exactly as before.
  - Every existing sheet in `public/sprites/` stays byte-identical. Only `decor.png` is new.
  - `simulateSpar`, `sparLive.ts`, every game core, `GATHER_DROPS`, `GAME_TUNING`, `KITCHEN_TUNING`, `noteFestival` and `festivalBonus` are not edited.
- **Import rules:**
  - `src/data/decor.ts` imports nothing at runtime (`import type` only), because `scripts/build-sprites.mjs` imports it.
  - `src/core/decor.ts` imports only `src/data` and types. `achievements.ts`, `coop.ts`, `giftOps.ts` and `save.ts` may import it.
  - `src/core/decorOps.ts` may import `coop.ts` (`withEntry`), `diary.ts` and `decor.ts`.
  - `expeditionPlan.ts` reads decor only through `src/data`.
- **Navigation.** Use `navigate()`, never `location.hash`.
- **No network calls.** `npm run build` (which runs `scripts/check-dist.mjs`) must pass.
- **Kitchen wording.** No copy says "recipe".
- **Exact copy:** as listed in the spec's last call. Season names are lower case inside sentences, and every piece name takes "a" or "an" through the existing `withArticle`.
- **Existing tests that may be edited**, and only as listed:
  - `src/ui/screens/JournalScreen.test.tsx`: "2 of 25 titles earned" becomes "2 of 33", and `toHaveLength(25)` becomes 33 (Task 1)
  - `src/core/sharecode.friends.test.ts` line 67: `GIFT_ITEM_TYPES` gains `'decor'` (Task 4)
  - `e2e/dressup.spec.ts`: "of 25 titles earned" becomes "of 33" (Task 6)
  - If any other existing test fails (most likely a `tick` test that compares a whole coop or event list, or a giftable list), stop and report rather than edit it.

## Review Focus

1. **Nothing old moves.** Trip outcomes and `tick` snack outcomes match digests captured on the v0.17.0 code. `decorFind` and the snack piece only add, from their own streams. Pinned in Task 4.
2. **Empty is identical.** No decor, or an empty layout, makes the same canvas calls as v0.17.0 in `drawBackdrop`, `Scene` and `drawPostcard`. Existing sprite sheets are byte-identical. Pinned in Task 2.
3. **Counts are honest.** A piece can't be placed more times than owned. Starters and placed copies can't be given. `yardPlacements` trims damaged layouts. Pinned in Tasks 3 and 4.
4. **Draw order and taps.** Back decor is drawn after the festival decoration and before the hills. The front row is sorted with pets by feet y. Normal-mode taps never hit decor, and edit-mode taps never hit pets. Pinned in Task 2.
5. **Older readers.** A v0.17.0-style reader says "newer version" for a type 3 gift, and v0.1.0 restores `backup.m18.json`. The m2 to m17 fixtures load unedited. Pinned in Tasks 4 and 6.
6. **The diary line.** It is written once per piece id ever, to home pets only, and merged per UTC day. Pinned in Task 3.

---

### Task 1: Decor content and the new titles

**Files:**
- Create: `src/data/decor.ts`. Its header comment is like `hats.ts` (frozen, append-only; "decor ids and spot indexes are stored in saves"; "pictures are art/sprites/decor.txt, one cell per row in this order").
- Modify: `src/data/achievements.ts`:
  - `AchievementDef` gains `decor?: number`, documented as "a DECOR id this title pays (v0.18.0)"
  - `AchievementMetric` gains `'decorPlaced'`
  - rows 26 to 33
  - the header comment adds "decor"
- Modify: `src/data/tuning.ts` (`decorFindChance: 0.08`, `seasonDecorChance: 0.1`, each with a doc comment)
- Modify: `src/data/stories.ts` (`export const DECOR_FIND_LINE = '{name} found {decor} for the coop!'`; `StoryVar` gains `'decor'`; `export const withArticle`, moved unchanged from the private const in `src/ui/questText.ts`, which now imports it)
- Modify: `src/ui/questText.ts` (import `withArticle` from `src/data`; nothing else)
- Modify: `src/data/index.ts` (exports; `CONTENT_TABLES.decor`)
- Modify: `src/data/content.test.ts` (new tests only), `src/ui/screens/JournalScreen.test.tsx` (the listed edit only)

**Interfaces:**
- `src/data/decor.ts`:
  - `export type DecorSpot = 'ground' | 'back'`
  - `export type DecorSource = { kind: 'starter' } | { kind: 'trip'; place: number } | { kind: 'season'; season: number } | { kind: 'title'; title: number }`
  - `export interface DecorDef { id: number; key: string; name: string; spot: DecorSpot; from: DecorSource }`
  - `export const DECOR: readonly DecorDef[]`: the 20 rows of the spec, exactly.
  - `export const YARD_SLOTS: readonly DecorSpot[] = ['back', 'back', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground', 'ground']`
  - `export interface DecorPlacement { slot: number; decorId: number }`
  - `export const getDecor = (id: number): DecorDef | undefined`
  - `export const decorOfPlace = (placeId: number): DecorDef | undefined`
  - `export const decorOfSeason = (seasonId: number): DecorDef | undefined`
  - `export const isStarterDecor = (d: DecorDef): boolean`
- ACHIEVEMENTS 26 to 33 exactly as the spec table, each with `decor` and no `hat`. For example: `{ id: 26, key: 'picnic-chef', group: 'kitchen', title: 'Picnic Chef', how: 'Cook 25 dishes', metric: 'tally.cook', need: 25, decor: 13 }`.

- [ ] **Step 1: Write the failing tests**

```ts
// content.test.ts
it('registers DECOR.slice(0, 20) exactly as the spec table: ids, keys, names, spots and sources', () => {});
it('every DECOR source points at a real place, season or achievement; at most one trip piece per place and exactly one season piece per season', () => {});
it('YARD_SLOTS is two back spots then eight ground spots', () => {});
it('appends ACHIEVEMENTS.slice(25, 33) exactly as the spec table; each decor 13-20 is the prize of exactly one title, and that title is its DECOR source', () => {});
it('no title has both a hat and a decor, and achievements 1-25 have no decor', () => {});
it('every tally metric in the new titles matches TALLY_KEY', () => {});
it('no DECOR name or new title text says "recipe"; DECOR_FIND_LINE fills every placeholder', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/data` and expect it to FAIL.
- [ ] **Step 3: Implement.** Make the listed `JournalScreen.test.tsx` edit.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. The titles wall shows the eight new rows with no prize line yet. That's fine until Task 5.
- [ ] **Step 5: Commit** `feat(data): decor table and the decorating titles`

### Task 2: Decor art, the yard and postcards (render)

**Files:**
- Create: `art/sprites/decor.txt` (20 cells of 24 × 24, `# frame: <key>` in DECOR order, chars 1 to 8 only)
- Modify: `scripts/build-sprites.mjs`:
  - `SPECIAL.decor = { frames: DECOR.map((d) => d.key), size: 24 }`
  - `DECOR_COLORS = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 11 /* leaf */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 4 /* orange */, 8: 14 /* dusk */ }`
  - `fixedSheet('decor', DECOR_COLORS)`
  - the header comment's sheet list
- Create: `public/sprites/decor.png` (written by `npm run sprites`, 480 × 24)
- Create: `src/render/decorArt.ts`, `src/render/decorArt.test.ts`
- Modify: `src/render/petRenderer.ts` (the preload list adds `preloadDecorArt()`)
- Modify: `src/ui/components/Scene.tsx`:
  - `drawBackdrop(…, festival?, season?, back?: readonly DecorPlacement[])`
  - `Scene` props `decor?: readonly DecorPlacement[]` and `edit?: { selected?: number; onSlot: (slot: number) => void }`
- Modify: `src/ui/components/Scene.test.tsx` (new tests only)
- Modify: `src/render/postcard.ts` (`drawPostcard` options gain `decor?: readonly DecorPlacement[]`, used for the yard only), `src/render/postcard.test.ts` (new tests only)
- Modify: `src/render/art.test.ts` (new tests only)
- Modify: `src/ui/dev/SpriteGallery.tsx` (a "Decor" strip: every DECOR cell, plus a yard with all 10 spots filled in each `SEASON_LOOKS` key, one with a festival key on top)

**Interfaces:**
- `src/render/decorArt.ts`. Its header comment says "Art data, not content: retunable, not frozen, never in a save. Spot indexes and kinds are frozen in data/decor.ts."
  - `export function preloadDecorArt(url = '/sprites/decor.png'): Promise<void>`
  - `export interface DecorSlotPos { fx: number; dy: number }` (x centre as a fraction of width, and feet in blocks from the ground line)
  - `export const DECOR_SLOTS: readonly DecorSlotPos[]`: the 10 positions of the spec table, one per `YARD_SLOTS` index
  - `export const DECOR_CELL = 24`
  - `export function slotFeet(slot: number, w: number, groundY: number, p: number): { x: number; feet: number }`. The x centre is `Math.round(fx * w)` and the feet are `groundY + Math.round(dy * p)`.
  - `export function slotBox(slot: number, w: number, groundY: number, p: number): { x: number; y: number; w: number; h: number }`: `6p` either side of x, and `12p` up from the feet.
  - `export function drawDecor(ctx: CanvasRenderingContext2D, decorId: number, x: number, y: number, p: number): void`. It draws the cell at top-left (x, y), 12p square. Unknown ids, or no sheet yet, draw nothing.
  - `export function drawBackDecor(ctx, placements: readonly DecorPlacement[] | undefined, w: number, groundY: number, p: number): void`. It draws only slots whose `YARD_SLOTS` kind is `back`, and nothing for `undefined` or `[]`.
  - `export function groundDecor(placements: readonly DecorPlacement[] | undefined, w: number, groundY: number, p: number, row: 'back' | 'front'): { feet: number; draw: (ctx: CanvasRenderingContext2D) => void }[]`. The back row is slots 2 to 5 and the front row 6 to 9.
  - `export function drawSlotMarks(ctx, w: number, groundY: number, p: number, selected: number | undefined): void`. It outlines every slot box in half-block frost corners, and the selected one in gold.
- `drawBackdrop`: `drawFestivalDeco` is followed by `drawBackDecor(ctx, back, w, groundY, p)`, then `drawHills`. Everything else is in its v0.17.0 order.
- `Scene` draw:
  - `drawBackdrop(…, festival, season, decor)`
  - then `groundDecor(decor, …, 'back')`, each drawn
  - then eggs, nests, the signpost and notes, unchanged
  - then the front-row items and placed pets merged and sorted by feet y (a pet's feet are `p.y + p.size`), a decor item first on ties
  - then, when `edit` is set, `drawSlotMarks`
- `Scene` tap:
  - Without `edit`, it is unchanged.
  - With `edit`, it calls `edit.onSlot(i)` for the first slot box holding the point, checking slots 6 to 9, then 2 to 5, then 0 and 1. It never calls `onPet` or `onNote`.
  - The label in edit mode is "The coop yard. Pick a spot with the buttons below."
- `drawPostcard`, yard only:
  - `drawBackDecor` runs after `drawSeasonSky` and before `drawHills`, at picture width, `GROUND_Y` and `P`.
  - After `drawGround`, both ground rows are drawn back row first.
  - The pet is drawn after every piece.
  - A spot backdrop ignores `decor`.

**Making the art:** follow week 5's "Making the art" steps (`docs/superpowers/plans/2026-12-24-dress-up.md`, Task 1):
- Each piece sits at the bottom centre of its cell, with a 1 px plum outline.
- Back pieces (Kite, Pennant String, Star Lamp) are tall and thin, with their foot at the cell's bottom row, since the hills hide it.
- Look at every cell, and at the yard with all 10 spots filled, in `#/dev/sprites` at 360 px.

- [ ] **Step 0: Record the sheets.** Run `sha256sum public/sprites/*.png > <scratch>/sprites-before.txt` before running `npm run sprites`.
- [ ] **Step 1: Write the failing tests**

```ts
// art.test.ts
it('decor.png is 480×24: one 24×24 cell per DECOR row in id order, every cell outlined, palette colours from DECOR_COLORS only', () => {});
it('decor cells 1-20 match their pinned sha256 digests (later weeks append cells only)', () => {}); // digests filled in at Step 4, once the art is final
// decorArt.test.ts (stub ctx recording drawImage, fillStyle and fillRect)
it('DECOR_SLOTS has one position per YARD_SLOTS index; at w 288, groundY 156, p 4 the back row feet are 162 and the front row 184, and every slot box is inside the canvas', () => {}); // fix wave: now hilltop 146, seams 168-192, front 196 (see the spec's spot table)
it('drawBackDecor draws only back slots, and nothing for undefined or []', () => {});
it('groundDecor splits slots 2-5 and 6-9 and gives each its feet', () => {});
it('drawDecor draws nothing for an unknown id or before the sheet loads', () => {});
// Scene.test.tsx
it('drawBackdrop with no back decor and with [] makes exactly the same calls as v0.17.0 (no tenth argument)', () => {});
it('drawBackdrop draws back decor after drawFestivalDeco and before the hills', () => {});
it('Scene with no decor prop and with [] makes the same calls as before', () => {});
it('Scene draws a front-row piece after a row-0 pet and before a row-3 pet; back-row pieces before eggs and notes', () => {});
it('a tap on a pet standing over a piece opens the pet; a tap on a piece alone does nothing', () => {});
it('in edit mode a tap picks the slot under it (front row first) and never opens a pet or a note', () => {}); // fix wave: nearest first, from editOrder
// postcard.test.ts
it('a yard postcard with no decor paints exactly as before; with decor it draws back pieces before the hills and every piece before the pet', () => {});
it('a spot postcard ignores decor', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/render src/ui/components` and expect it to FAIL.
- [ ] **Step 3: Implement**, following "Making the art" above.
- [ ] **Step 4: Run** `npm run sprites`. Then `sha256sum -c <scratch>/sprites-before.txt` must print OK for every existing sheet, and `git status --porcelain public/sprites` must list only `decor.png` as new. Compute the 20 cell digests (sha256 of each cell's RGBA bytes) and paste them into the pinned test. Run `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. Every existing `scenery`, `festivalArt`, `postcard`, `Scene` and `art` test passes unedited.
- [ ] **Step 5: Commit** `feat(render): decor sheet, yard spots and decor in the yard and postcards`

### Task 3: Owning and placing decor, the diary line, title prizes and save fields (core)

**Files:**
- Modify: `src/core/types.ts`:
  - `CoopState.decor?: Record<number, number>` ("Decor copies found (v0.18.0): decor id → count. Starters are owned on top of these.")
  - `CoopState.yard?: Record<number, number>` ("The yard layout (v0.18.0): spot index (data/decor.ts YARD_SLOTS) → decor id. An empty spot has no key.")
  - `CoopState.decorUsed?: number[]` ("Decor ids ever placed (v0.18.0), ascending and unique.")
- Create: `src/core/decor.ts`, `src/core/decor.test.ts`
- Create: `src/core/decorOps.ts`, `src/core/decorOps.test.ts`
- Modify: `src/core/festival.ts` (export the existing `homeInCoop`; no other change)
- Modify: `src/data/diaryKinds.ts` (`DK.decor: 19`; appended to `DIARY_MERGES` and `DIARY_MERGE_ANY_A`)
- Modify: `src/ui/diaryText.ts` (kind 19: "We made the coop extra cosy!"), `src/ui/diaryText.test.ts` (new test only)
- Modify: `src/core/achievements.ts` (`metricValue` case `'decorPlaced'`; `settleAchievements` pays `def.decor`), `src/core/achievements.test.ts` (new tests only)
- Modify: `src/store/save.ts` (`decor`, `yard` and `decorUsed` in `migrate`), `src/store/save.test.ts`, `src/store/backup.test.ts` (new tests only)

**Interfaces:**
- `src/core/decor.ts`:
  - `export function decorOwned(coop: CoopState, id: number): number`. It is `(starter ? 1 : 0) + (coop.decor?.[id] ?? 0)` for a known id, else 0.
  - `export function yardPlacements(coop: CoopState): DecorPlacement[]`. It goes through slots 0 to 9 in order and keeps a slot whose id is known, whose `spot` matches `YARD_SLOTS[slot]`, and whose id is placed fewer times so far than `decorOwned`.
  - `export function decorPlaced(coop: CoopState, id: number): number`. It counts in `yardPlacements`.
  - `export function decorSpare(coop: CoopState, id: number): number`. It is `Math.max(0, Math.min(coop.decor?.[id] ?? 0, decorOwned − decorPlaced))`.
  - `export function addDecor(coop: CoopState, id: number, n: number): CoopState`
  - `export function ownedDecor(coop: CoopState): { def: DecorDef; owned: number; left: number }[]`. It lists the owned pieces in DECOR order, where `left = owned − placed`.
- `src/core/decorOps.ts`:
  - `export type DecorRefusal = 'bad-slot' | 'no-decor' | 'wrong-spot'`
  - `export function placeDecor(coop: CoopState, slot: number, decorId: number | null, now: number): OpResult`, as the spec says.
    - When it has nothing to do (emptying an empty spot, or placing the piece already there), it returns `{ ok: true, coop }` with the same object.
    - It writes `yard` with the emptied key deleted, and drops `yard` entirely when it ends empty. Starting from absent, absent stays absent.
    - On a first placement it adds to `decorUsed` and writes `{ at: now, k: DK.decor, a: decorId }` to each `homeInCoop` pet through `withDiary`.
- `metricValue(coop, 'decorPlaced')` is `yardPlacements(coop).length`.
- `settleAchievements`: for each fresh def with `decor`, add 1 to `coop.decor`. It returns `coop` itself when nothing is new, as before. The `hats` handling is unchanged.
- `migrate` adds `decor: rawDecor`, `yard: rawYard` and `decorUsed: rawUsed` to the destructure, then:
  - `...(isObject(rawDecor) ? { decor: goodEntries(rawDecor, /^(0|[1-9]\d{0,2})$/, isCount) filtered to keys ≤ 255 } : {})`
  - `...(isObject(rawYard) ? { yard: <entries with key /^[0-9]$/ and getDecor(v)?.spot === YARD_SLOTS[key]> } : {})`
  - `...(Array.isArray(rawUsed) ? { decorUsed: [...new Set(rawUsed.filter(isId8))].sort((a, b) => a - b) } : {})`

- [ ] **Step 1: Write the failing tests**

```ts
// decor.test.ts
test('decorOwned counts the implicit starter copy plus found copies; unknown ids own 0', () => {});
test('yardPlacements keeps slot order and drops unknown ids, a ground piece in a hilltop spot and copies beyond those owned (first spots win)', () => {});
test('decorSpare never counts a starter copy or a placed copy', () => {});
test('ownedDecor lists starters for a new coop with left 1 each', () => {});
// decorOps.test.ts
test('placeDecor places, swaps (the old piece is free again), empties, and returns the coop itself for a no-op', () => {});
test('placeDecor refuses bad-slot (-1, 10, 1.5), no-decor (unknown, none left) and wrong-spot', () => {});
test('the first placement of an id writes k 19 to home coop pets only, not to pets away, in the meadow or run away; placing it again writes nothing', () => {});
test('two different first placements on one UTC day merge into one k 19 entry with n 2; the next day writes a new one', () => {});
test('placeDecor never changes needs, updatedAt, tally, goals or festival', () => {});
// diaryText.test.ts
test('diary kind 19 says "We made the coop extra cosy!" whatever a and n are', () => {});
// achievements.test.ts
test('decorPlaced counts the valid placements; filling 6 spots earns Home Sweet Coop and adds 1 Star Lamp to decor on settle', () => {});
test('a title with a decor prize adds it once; a coop with nothing new is returned as itself', () => {});
// save.test.ts
test('decor, yard and decorUsed round-trip; absent stays absent (m17 still migrates to itself)', () => {});
test('decor keeps unknown ids and drops bad counts; yard drops slot 10, unknown ids and wrong-spot pieces; decorUsed is cut to id8s; a non-object or non-array drops the field; never fatal', () => {});
// backup.test.ts
test('decor, yard and decorUsed alone keep a v0.1.0-readable backup at schema 1', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core src/store src/ui/diaryText.test.ts` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. Every existing `festival`, `achievements`, `diary` and `save` test passes unedited.
- [ ] **Step 5: Commit** `feat(core): owning and placing decor, the cosy diary line and decor title prizes`

### Task 4: Where decor comes from: trips, the seasonal snack and gift codes (core)

**Files:**
- Modify: `src/core/types.ts` (`Loot.decorId?: number`, "A DECOR id found at settlement (v0.18.0).")
- Modify: `src/core/expeditionPlan.ts`:
  - `decorFind`
  - `finishExpedition` is `decorFind(seasonFind(consolation(exp)))`
  - the header's stream list gains `createRng(hash32('decor', seed))` for the decor find at settlement (v0.18.0)
- Modify: `src/core/expeditionPlan.test.ts` (new tests only)
- Modify: `src/core/expeditionOps.ts` (`settleReturns` adds `loot.decorId` to `coop.decor` via `addDecor`), `src/core/expeditionOps.test.ts` (new tests only)
- Modify: `src/core/season.ts` (`seasonDecor`), `src/core/season.test.ts` (new tests only)
- Modify: `src/core/coop.ts`:
  - `CoopEvent` `treat` gains `decor?: number`
  - the treat block in `tick` adds the season piece
- Modify: `src/core/coop.test.ts` (new tests only)
- Modify: `src/core/sharecode.ts`:
  - `GiftItemType` gains `'decor'`, and `GIFT_ITEM_TYPES` appends it
  - `knowsGift` checks DECOR for decor
  - the kind 5 layout comment says "(0 food, 1 dish, 2 trinket, 3 decor)"
- Modify: `src/core/sharecode.friends.test.ts` (new tests, plus the listed edit)
- Modify: `src/core/giftOps.ts` (`FIELD.decor = 'decor'`; `known`, `spareOf` via `decorSpare`, `giftable` after trinkets; `takeGift` unchanged apart from the field), `src/core/giftOps.test.ts` (new tests only)
- Modify: `src/store/save.ts` (`isLoot` accepts `decorId === undefined || isId8(decorId)`), `src/store/save.test.ts`, `src/store/transfer.test.ts` (new tests only)
- Create: `src/core/decorPins.test.ts` (the digests from Step 0)

**Interfaces:**
- `export function decorFind(exp: Expedition): Expedition`. It returns `exp` itself unless the trip has `encounters`, `!fearHit`, and `decorOfPlace(exp.placeId)` exists.
  - Its rng is `createRng(hash32('decor', exp.seed))`.
  - On `rng.chance(TUNING.decorFindChance)` it sets `loot.decorId` and adds a `find` step at the home step's `at`, just before it. The text is `fillStory(DECOR_FIND_LINE, { name, decor: withArticle(def.name) })`, with `withArticle` from `src/data` (moved there in Task 1).
- `export function seasonDecor(coopId: string, day: number): boolean`. It is `hash32('season-decor', hexToBytes(coopId), day) < TUNING.seasonDecorChance * 2 ** 32`.
- `tick`, in the existing treat block after `extra`:
  - `const decor = seasonDecor(coop.coopId, today) ? decorOfSeason(seasonNow(coop.settings, now).id)?.id : undefined`
  - It adds 1 via `addDecor` and pushes `{ type: 'treat', foodId, ...(extra !== undefined ? { extra } : {}), ...(decor !== undefined ? { decor } : {}) }`.
  - Nothing else in `tick` changes.
- Gifts:
  - `GIFT_ITEM_TYPES = ['food', 'dish', 'trinket', 'decor']`, so type 3 is `'decor'`.
  - `readGift` is unchanged: `type >= GIFT_ITEM_TYPES.length` throws Newer, which is what v0.14.0 to v0.17.0 do for type 3.

- [ ] **Step 0: Capture the v0.17.0 outcomes** before editing anything. With a one-off `npx tsx` snippet (not committed), compute:
  - `JSON.stringify` of, for each place 1 to 5 and seeds 1 to 40, `planExpedition` (with season 1 to 4 cycling, a fixed pet snapshot), every encounter decided with `undefined`, then `finishExpedition`, then its sha256
  - the same for 30 consecutive `tick` days of one coop, with `testEnv(start, seed)` for seeds 1 to 3: the treat events and the inventory after each, then its sha256

  Paste both hex digests into `decorPins.test.ts` as literals, with the snippet's code as the test body.
- [ ] **Step 1: Write the failing tests**

```ts
// decorPins.test.ts (digests from Step 0)
test('finishExpedition over 5 places × 40 seeds, with loot.decorId and its find step removed, matches the v0.17.0 digest', () => {});
test('30 days of tick snack events and inventory, with decor removed from events and coop.decor ignored, match the v0.17.0 digest', () => {});
// expeditionPlan.test.ts
test('decorFind uses its own stream: seasonFind and consolation results are unchanged, and a hit adds decorId and one find step just before home', () => {});
test('decorFind does nothing for a scared trip, a v0.6.0 trip, or a trip with no encounters; over 400 seeds it hits about 8%', () => {});
test('the decor find line names the place piece with its article', () => {});
// expeditionOps.test.ts
test('settleReturns adds a found piece to coop.decor; a team trip finds the same way', () => {});
// season.test.ts
test('seasonDecor is stable for a coop and day and true on roughly a tenth of 600 days', () => {});
// coop.test.ts
test('on a seasonDecor day the snack keeps its food and extra, adds 1 of the season piece (south and Off follow the stored hemisphere) and sets decor on the event', () => {});
// sharecode.friends.test.ts
test('a decor gift encodes item type 3 and round-trips', () => {});
test('a gift with item type byte 4 says newer-version; a decor id DECOR does not have says unknown-content', () => {});
test('every frozen sharecodes fixture still decodes as before', () => {});
// giftOps.test.ts
test('giftable lists decor after trinkets with spare = found copies not placed; starters never appear', () => {});
test('makeGift refuses a placed or starter copy (not-enough); takeGift adds to decor', () => {});
// save.test.ts
test('Loot.decorId round-trips on a report; 1.5 or 300 fails the save like a bad trinketId', () => {});
// transfer.test.ts
test('a transfer round-trip keeps decor, yard, decorUsed and a report decorId', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core src/store` and expect the new tests to FAIL (`decorPins.test.ts` passes on the old code, which is the point).
- [ ] **Step 3: Implement.** Make the listed `sharecode.friends.test.ts` edit.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. Every existing `expedition*`, `coop`, `season`, `sharecode*` and `giftOps` test passes unedited, apart from the listed edit.
- [ ] **Step 5: Commit** `feat(core): decor from trips, the seasonal snack and gift codes`

### Task 5: The Decorate screen and decor across the UI

**Files:**
- Create: `src/ui/decorText.ts`, `src/ui/decorText.test.ts`
- Create: `src/ui/screens/DecorateScreen.tsx`, `src/ui/screens/DecorateScreen.test.tsx`
- Modify: `src/ui/router.ts` (`{ name: 'decorate' }` for `#/decorate`; add it to the doc comment), `src/ui/router.test.ts` (new test only), `src/ui/App.tsx` (render `DecorateScreen`)
- Modify: `src/ui/screens/CoopScreen.tsx` (a "Decorate" `PixelButton variant="plain"` right after the scene panel, never inside `header`; `decor={yardPlacements(c)}` on `Scene`), `src/ui/screens/CoopScreen.test.tsx` (new tests only)
- Modify: `src/ui/screens/SitterScreen.tsx` (`decor={yardPlacements(c)}`), `src/ui/screens/SitterScreen.test.tsx` (new test only)
- Modify: `src/ui/screens/PostcardScreen.tsx` (yard postcards pass `decor: yardPlacements(c)`, and the redraw key includes it), `src/ui/screens/PostcardScreen.test.tsx` (new test only)
- Modify: `src/ui/titleText.ts` (`newTitleToastText` adds "You got the {decor} too!" for a decor prize), `src/ui/titleText.test.ts`
- Modify: `src/ui/components/TitlesTab.tsx` (a decor prize row: a small `drawDecor` icon and `unlocksText(decor.name)`)
- Modify: `src/ui/eventToast.ts` (a treat with `decor` appends `decorSnackText(name)`), `src/ui/questText.ts` (`lootText` adds the piece with its article), `src/ui/questText.test.ts`
- Modify: `src/ui/giftText.ts` (`DEFS.decor = DECOR`; `giftWhat` reads one decor as "a …"/"an …"; `plural` turns a final "man" into "men"), `src/ui/giftText.test.ts`
- Modify: `src/ui/screens/GiftLinkScreen.tsx` (`whereTo` for decor: `{ href: '#/decorate', label: 'Decorate the coop' }`), `src/ui/screens/GiftLinkScreen.test.tsx`, `src/ui/screens/GiftScreen.test.tsx` (new tests only)
- Modify: `src/ui/screens/JournalScreen.test.tsx` (new test only)
- Modify: `src/ui/screens/FestivalScreen.tsx` (the second prize line while title 28 isn't earned), `src/ui/screens/FestivalScreen.test.tsx` (new tests only)
- Modify: `src/ui/theme.css` (`.decor-slots` and `.decor-pick` wrapping button rows only if needed; every new `font-size` goes through `var(--text-scale)`)

**Interfaces:**
- `src/ui/decorText.ts`:
  - `DECORATE = 'Decorate'`, `DECORATE_HEAD = 'Decorate the coop'`, `DECORATE_HINT`, `REMOVE = 'Take it away'`, `NONE_FITS = 'No pieces for this spot yet.'`, `STILL_TO_FIND = 'Still to find'`, `DONE = 'Done'`, `EDIT_LABEL`
  - `slotName(slot: number): string`. It gives "Hilltop 1", "Hilltop 2" or "Yard 1" to "Yard 8".
  - `slotLabel(slot: number, piece?: string): string`. It gives "Yard 3: Hay Bale" or "Yard 3: empty".
  - `pickHead(slot: number): string`. It gives "Pick a piece for Yard 3".
  - `leftText(name: string, n: number): string`. It gives "Hay Bale (1 left)".
  - `sourceText(def: DecorDef): string`. It gives "Every coop has one", "Found on trips to {place}", "Comes with the daily snack in {season}" or "Earn the {title} title".
  - `decorSnackText(name: string): string`. It gives "A Snowman came too, for the yard!".
  - `partyPrizeText(n: number, need: number, piece: string): string`. It gives "Finish 5 festivals to win the Pennant String: 3 / 5".
- `DecorateScreen({ c }: { c: CoopState })`:
  - local `selected` state (a slot or undefined)
  - `<Scene … decor={yardPlacements(c)} edit={{ selected, onSlot: setSelected }} />` with pets, eggs and notes as on the Coop screen
  - 10 `PixelButton variant="plain"` slot buttons with `aria-pressed`
  - for the chosen slot: the `ownedDecor` rows whose `spot` fits, each running `runOp((cur) => placeDecor(cur, slot, id, now()))`. A row is disabled at `left === 0` unless it is the slot's own piece.
  - "Take it away" (`placeDecor(…, null, …)`)
  - the "Still to find" list (DECOR rows with `decorOwned === 0`)
  - "Done" (`navigate('#/')`)
  - `sfx.play('tap')` on every press, `'error'` on a refusal
  - `NavBar current="home"`

- [ ] **Step 1: Write the failing tests**

```ts
// decorText.test.ts
test('slot names and labels, left counts, source lines for every DECOR row, the snack line with "a"/"an", and the party prize line', () => {});
test('no decor text contains "recipe"', () => {});
// router.test.ts
test('#/decorate parses to decorate; #/decorate/x is home', () => {});
// DecorateScreen.test.tsx
test('a new coop lists ten spots, all empty, and the three starters as pieces with 1 left once a yard spot is chosen', () => {});
test('choosing Yard 1 by button and by canvas tap, then Flower Pot, saves yard {2: 1} and shows "Yard 1: Flower Pot"; the Flower Pot shows 0 left and is disabled for other spots', () => {});
test('a hilltop spot offers only back pieces and says "No pieces for this spot yet." for a new coop', () => {});
test('"Take it away" empties the spot; placing over a filled spot swaps', () => {});
test('Still to find lists every unowned piece with its source line', () => {});
test('every control is a button reachable by Tab, and Done navigates home', () => {});
// CoopScreen.test.tsx
test('the Decorate button is in the page body, not in the header, and opens #/decorate', () => {});
test('Coop passes yardPlacements to Scene', () => {});
test('the snack toast with a decor piece says "A snack arrived: Glowberry! A Snowman came too, for the yard!"', () => {});
// SitterScreen.test.tsx, PostcardScreen.test.tsx
test('the sitter scene draws the layout', () => {});
test('a yard postcard is drawn with the layout; a spot postcard is not', () => {});
// titleText.test.ts
test('the title toast names a decor prize: "New title: Picnic Chef! You got the Picnic Rug too!"', () => {});
// JournalScreen.test.tsx (titles tab)
test('the titles wall shows "Unlocks the Picnic Rug" on Picnic Chef', () => {});
// questText.test.ts
test('lootText adds "a Kite" for a decor find', () => {});
// giftText.test.ts, GiftScreen.test.tsx, GiftLinkScreen.test.tsx
test('giftWhat: "a Kite", "2 Snowmen", "3 Tulip Patches"', () => {});
test('the gift screen lists a spare found piece and not a starter or placed one', () => {});
test('a taken decor gift links to "Decorate the coop"', () => {});
// FestivalScreen.test.tsx
test('the festival screen shows the Pennant String line with progress until Party Planner is earned, and the hat prize line unchanged', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` and `npx vitest run src/ui/theme.test.ts`, and expect all to PASS.
- [ ] **Step 5: Commit** `feat(ui): the Decorate screen, decor prizes, toasts, gifts and the festival second prize`

### Task 6: Frozen fixtures, compat, e2e and release prep

**Files:**
- Create: `tests/fixtures/save.m18.json`, by hand with a one-off node snippet (not committed), starting from the frozen `save.m17.json` read from disk (never regenerated). Add:
  - `decor: { 4: 1, 6: 1, 7: 2, 8: 1, 12: 1, 13: 1 }`
  - `yard: { 0: 6, 2: 1, 3: 12, 6: 7, 7: 7, 9: 13 }` (Kite on Hilltop 1; Flower Pot, Snowman, two Pond Rocks and the Picnic Rug in the yard)
  - `decorUsed: [1, 6, 7, 12, 13]`
  - Rowan (home, in the coop) gains `{ at: savedAt - 3600000, k: 19, a: 6, n: 2 }`, inserted in `at` order
  - `achievements` gains `"26": savedAt - 300000`, and `tally.cook` is raised to 25 if it is lower
  - `reports` appends a copy of the last report with `id: 'a18a18a18a18'`, `placeId: 5`, `loot.decorId: 8`, a find step "Rowan found a Birdbath for the coop!" just before home, and `seen: true`

  It must satisfy `migrate(raw)` toEqual `raw`. The sitter stays on, as in m17.
- Modify: `scripts/make-fixtures.ts`:
  - add `backupM18()`: `migrate` the frozen `save.v1.json` from disk; add `decor: { 4: 1 }`, `yard: { 2: 1, 6: 4 }`, `decorUsed: [1, 4]` and `achievements: { 26: <its savedAt> }` (no diary); `exportBackup`; `writeFrozen('tests/fixtures/backup.m18.json', …)`
  - extend the header's frozen list with "save.m18.json (built from save.m17.json, not generated) and backup.m18.json since v0.18.0"
- Create: `tests/compat/v010-reads-m18-backup.compat.ts`, modelled on `v010-reads-m17-backup.compat.ts`
- Modify: `scripts/compat-v010.sh` (copy `backup.m18.json`; add an "M18" line to the header comment)
- Modify: `src/store/save.test.ts`, `src/store/backup.test.ts`
- Create: `e2e/decorate.spec.ts`. Modify: `e2e/dressup.spec.ts` (the title count only)
- Modify: `package.json` and `package-lock.json` top-level version `0.18.0`.
- Modify: `docs/superpowers/roadmap.md`:
  - set week 8's status to "Built, awaiting release."
  - after the "Rules that never change" list, add a short `## Closing note`: all 8 weeks are built, with 14 of the 15 planned features (#9 was dropped in week 3); the frozen formats and fixtures now run to m18; any later work starts a new roadmap and keeps every rule above

- [ ] **Step 1: Write the fixture tests:**
  - `'save.m18.json loads, keeps decor, yard, decorUsed, the k 19 entry, title 26 and the report decorId, draws six placements, and survives a save round-trip'`
  - `'backup.m18.json says schema 1 and restores to the same save'`
  - `'a backup of save.m18 says schema 2 (by the existing diary, treat and sitter rules)'`
  - `'every earlier save fixture still migrates to itself'`

  Then run `npm run fixtures` (it logs `kept` for every earlier file) and `npx vitest run src/store`, and expect PASS.
- [ ] **Step 2: Write the e2e** on the production build at a 360 × 740 viewport, with `timezoneId: 'UTC'` on every new context, offline as in `offline.spec.ts`:
  - **`decorate.spec.ts`, place a piece.** `onboard(page, 'Cosy barn')`.
    - The Coop page shows a "Decorate" button below the scene, and the header holds no "Decorate".
    - Tap it. The Decorate screen shows "Yard 1: empty". Tap it, then "Flower Pot (1 left)", and see "Yard 1: Flower Pot".
    - Reload `#/decorate`. It still shows "Yard 1: Flower Pot".
    - The onboarded pet's diary (`#/pet/<id>/diary`) shows "We made the coop extra cosy!" exactly once.
    - Keyboard only: Tab to "Yard 2: empty", press Enter, Tab to "Little Fence (1 left)", press Enter, and see "Yard 2: Little Fence".
  - **`decorate.spec.ts`, a decor gift.** Follow `festivals.spec.ts`'s restore, with a copy of `save.m18.json` with `sitter` removed and the clock at `savedAt + 1 min`.
    - `#/gift` lists "Mushroom Stool" and doesn't list "Flower Pot" or "Kite". Make a code for 1 Mushroom Stool.
    - In a second fresh context, onboard and open the gift link. It says "sent you a Mushroom Stool". Take it, follow "Decorate the coop", choose "Yard 1", and see "Mushroom Stool (1 left)".
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/decorate.spec.ts` and expect PASS. Then run the full `npm test`, `npm run e2e` and `scripts/compat-v010.sh`, and expect all to PASS. If the snack toast or the Decorate button makes an older e2e selector ambiguous, scope that selector and don't change the copy.
- [ ] **Step 4: Check in a browser** with `npm run dev` at 360 px:
  - the yard with all 10 spots filled in each season, and a festival week's bunting with back decor
  - pets walking in front of and behind front-row pieces, and a tap on a pet over a piece
  - the Decorate screen by touch and keyboard
  - a yard postcard with decor
  - the titles wall decor prizes
  - the Coop header unchanged at 360 px
- [ ] **Step 5: Commit** `test(e2e): decorating; v0.18.0`

---

## Self-review

- **Spec coverage:**
  - DECOR rows, spots and sources → Tasks 1 and 2
  - ownership, placement, layout validation, diary kind 19 and title prizes → Task 3
  - trip find, season snack piece and gift type 3 → Task 4
  - Decorate screen, Coop button, sitter scene, postcards, toasts, report, gift copy and festival line → Task 5
  - fixtures, compat, e2e, version and roadmap close-out → Task 6
  - Every spec Testing bullet has a named test.
- **Rulings checked:** the festival payout is unedited (Global Constraints, Task 4 doesn't touch `festival.ts` beyond exporting `homeInCoop` in Task 3). The draw order is sky, season, bunting, back decor, hills, then ground decor and pets by y (Task 2). The Decorate entry is in the body (Tasks 5 and 6). Gift type 3 reads as newer on older apps (Task 4).
- **Lessons applied:** art through the pipeline, with existing sheets checked byte-identical and new cells pinned (Task 2). New rolls on their own streams, pinned by v0.17.0 digests (Task 4). Content tests use `slice`. Tally metrics are checked against `TALLY_KEY`. A repeating diary kind is in `DIARY_MERGES` (Task 3). `m18` is built from m17 on disk (Task 6). No settings field this week, so `cleanSettings` is not touched.
- **Consistency:** the names used across tasks are `yardPlacements`, `decorOwned`, `decorSpare`, `decorPlaced`, `addDecor`, `ownedDecor`, `placeDecor`, `decorFind`, `seasonDecor`, `DecorPlacement`, `YARD_SLOTS`, `DECOR_SLOTS`, `drawBackDecor`, `groundDecor`, `drawDecor` and `drawSlotMarks`. `DK.decor` is 19 everywhere. Title ids 26 to 33 match the DECOR `from` column and fixture title 26 pays decor 13, which the fixture holds.
- **Known risk:** `withArticle` was a private const in `src/ui/questText.ts`, and core can't import ui. Task 1 moves it, unchanged, to `src/data/stories.ts`, so core (`decorFind`) and ui (`lootText`, `decorText`) share one helper.
- **Known risk:** the `tick` digest in Task 4 compares whole event lists. If an existing `coop.test.ts` test compares a whole coop after a snack day that is now a `seasonDecor` day, it fails. Then stop and report, as the Global Constraints say.
