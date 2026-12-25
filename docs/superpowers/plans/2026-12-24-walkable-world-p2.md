# Gathering in the world (v0.20.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementers are held to `.superpowers/roadmap/implementer-contract.md`.

**Goal:** Food gathering and play move into the Yard:
- **Garden:** three garden beds you plant, water and pick.
- **Pond:** cast, wait for the bobber to dip, and reel in.
- **Bushes:** search them for food; each grows back.
- **Ball toss:** the pet really runs for the ball and brings it back.
- **Cooking pot:** cook a dish right there.
- **Toy box:** opens the mini-games.

Each spot also offers its scored Kitchen game, and leaving that game brings you back to the yard. This is phase 2 of the walkable world spec.

**Architecture:**
- **Pure core** (`src/core/worldGather.ts`): ops for the garden, bushes and pond, over two new optional save fields, `garden` and `forage`. Each op draws from the frozen `GATHER_DROPS` on its own hash stream and logs a `'gather'` event.
- **Pure world** (`src/world/fetch.ts`): the ball toss's flight and the pet's run, as a function of time. It is drawing only and never saved.
- **Yard map** (`src/world/yard.ts`): gains the pond (water tiles), three beds, the pot and the toy box. The five bushes become forage spots.
- **UI:** the world walks to and opens the new panels (`src/ui/world/GatherPanels.tsx`). It draws bed and bush states, the bobber and the fetch. The scored games return to the world through `src/ui/kitchenReturn.ts`.

**Tech Stack:** TypeScript, Preact + @preact/signals, Vite, vitest, Playwright (production build on port 4173), pngjs for sprite sheets.

**Spec:** `docs/superpowers/specs/2026-12-24-critter-coop-walkable-world-design.md`, phase 2 only ("Phasing", item 2, and "Gathering in the world"). Out of phase 2: the Meadow and Orchard areas, gates, fruit trees, Meadow forage spots and Meadow ball visits, the festival stall, decor placing in the world, and retiring the Kitchen, Meadow and Decorate screens.

## Calls made

1. **Garden: 3 beds.** Each bed goes through four states:
   - **Empty:** "Plant berries" is free. No seeds or currency (the spec's non-goal).
   - **Planted:** it needs "Water".
   - **Growing:** it ripens `GARDEN_RIPEN_MS` = 60 min after watering.
   - **Ripe:** "Pick" gives `GARDEN_YIELD` = 3 items from Berry Patch drops, then the bed is empty again.
2. **Forage: the 5 existing bushes.** "Search" gives `FORAGE_YIELD` = 2 items from Forage drops. The bush is bare until `FORAGE_REGROW_MS` = 90 min later.
3. **Pond: one fish per catch, no limit.** The rate is about the scored Pond game's: up to 5 in 40 s.
   - After "Cast", the bobber dips at `castAt` plus a delay of 2000–5000 ms, drawn from `hash32('pond-dip', castAt)`.
   - "Reel in" catches the fish if pressed from the dip until `POND_WINDOW_MS` = 1500 ms after it. With Slower games on, the window is 3000 ms.
   - Pressed earlier: "Too soon". Pressed later, or not at all: "It got away".
   - A catch is 1 item from Pond drops.
   - The op is pure: it is given `castAt`, `reelAt` and `slow`, so tests are exact.
4. **Hash streams:**
   - Garden pick: `hash32('garden-pick', slot, plantedAt)`
   - Bush search: `hash32('forage-spot', slot, now)`
   - Pond catch: `hash32('pond-catch', castAt)`
   - Pond dip: `hash32('pond-dip', castAt)`

   `gatherYield` and every existing roll are untouched. Every in-world gather logs one `'gather'` event, so goals, festival needs and tallies count it.
5. **Slot indexes freeze at release; the map does not.**
   - Bed slots 0 to 2 and bush slots 0 to 4 are save keys. They are append-only, like `YARD_SLOTS`.
   - Which tile each slot sits on is art data. Bush slot i is `bush-(i+1)` in `YARD_THINGS`.
6. **Ball toss is a new "Toss a ball" button in the pet panel.**
   - It runs `carePet(…, 'ball', env)`, unchanged: the same cooldown, Bond, tally and `'ball'` event, so "Ball Champ" counts the same.
   - The throw and fetch animate only when the reaction is not `'too-tired'` and motion is not reduced.
   - The pet's roaming stays `roamAt`. The fetch only overrides where it is drawn, for at most `FETCH_MS` = 6000 ms, and ends where `roamAt` puts it at that time.
   - The Play screen's own "Toss the ball" stays.
7. **The cooking pot panel is the Kitchen's pantry:** Stash, Cookbook and Treats on hand. Cook opens today's `#/kitchen/cook/<id>`.
8. **Scored games from a spot return to the yard.** `src/ui/kitchenReturn.ts` holds `kitchenExit`, a signal of `'#/' | '#/kitchen'`, `'#/kitchen'` by default.
   - World spots set it to `'#/'` before they navigate.
   - `KitchenScreen` sets it back to `'#/kitchen'` when it mounts.
   - `GatherScreen` and `CookScreen` leave to `kitchenExit.peek()`.
   - The `panel` signal is module state, so the spot's panel is still open when you come back.
9. **The toy box panel lists the home, awake pets** as chips that open `#/play/<id>`. The Play screen gives its own refusals as today.
10. **Places list order:** Nest, Noticeboard, Garden, Pond, Bushes, Cooking pot, Toy box.
    - "Garden" jumps to bed 0, or to the first ripe bed if there is one.
    - "Bushes" jumps to the first bush that is ready, or bush 0 if none is.
11. **Long waits read as `waitText(ms)`:**
    - "{h} h {m} min" from an hour up
    - "{m} min" from a minute up
    - "under a minute" below that

    `countdown` (m:ss) stays for eggs.
12. **No news-strip item for a ripe bed.** The ripe art shows it, and the strip is for things that need you.

## Global Constraints

- **Frozen formats.** These never change:
  - share code v1 (every kind), spar sim v1, transfer format v1
  - `SAVE_SCHEMA = 1`
  - every existing file in `tests/fixtures/`, including m19
  - the league table, `species.ts`
  - existing content rows: FOODS, DISHES, PLACES, TRINKETS, HATS, ACHIEVEMENTS, GOALS, FESTIVALS, SEASONS, DECOR, `YARD_SLOTS` indexes and kinds, KITCHEN_GAMES, `KITCHEN_TUNING`, GATHER_DROPS, KEEPER_* rows
  - released diary kinds, the existing `tally` key names, the `keeper`, `keeperAsked` save fields and `#/backpack`
- **New formats freeze at release:**
  - the save fields `CoopState.garden` and `CoopState.forage`
  - `GARDEN_BEDS = 3` and `FORAGE_SPOTS = 5` slot numbering, append-only
  - the hash labels `'garden-pick'`, `'forage-spot'`, `'pond-catch'` and `'pond-dip'`
- **Art data, not frozen:** the Yard map and `YARD_THINGS` placements, `YARD_DECOR_TILES`, every timing and yield in `src/data/world.ts` except the slot counts, and all new drawings.
- **New save fields are optional and validated:**
  - `garden`: an object keyed `"0"`…`"2"`. Each value is `{ planted: <finite number ≥ 0>, watered?: <finite number ≥ planted> }`.
  - `forage`: an object keyed `"0"`…`"4"`. Each value is a finite number ≥ 0 (when that bush was searched).
  - A bad entry, or a key outside its slot range, drops only that entry. An object left empty drops the field.
  - A missing entry means "ready": an empty bed, or a bush with food.
  - `migrate` leaves absent fields absent, so `migrate(m19)` still equals m19.
  - Neither field makes a backup say schema 2: v0.1.0 ignores both, and every food they add is one v0.1.0 knows.
- **Nothing old moves.** No random outcome changes. These pass unedited:
  - `expeditionPlan.test.ts`, `decorPins.test.ts`, `kitchen.test.ts`, and every `sim`/`spar` test.
  - `gatherYield`, `finishGather` and `finishCook` are not edited.
  - Pet roaming keeps its hash labels and is never saved.
- **Sheets.** Pet, hat, decor, egg, games and keeper sheets in `public/sprites/` stay byte-identical. `tiles.png` and `world.png` may only gain frames at the end; existing frames' pixels are unchanged.
- **Import rules:**
  - `src/world/*` imports only `src/core/hash.ts`, `src/data` and types. It has no DOM, canvas or signals.
  - `src/data/world.ts` imports nothing at runtime.
  - `src/render/*` may import `src/world` types and constants.
- **Navigation.** Use `navigate()`, never `location.hash`. Every existing hash route and incoming code link keeps working.
- **Offline and phone.** No network calls. `npm run build` (with `scripts/check-dist.mjs`) passes. Everything works at 360 px wide with no sideways scroll.
- **Art.** `ART_SCALE` 2, the existing pixel style and `PALETTE` (16 entries, unchanged). Nothing imitates any existing game's art, names, map layout or UI.
- **Comfort.**
  - Panels are DOM, use `WorldPanelFrame` (`panel notch`), and every new `font-size` goes through `var(--text-scale)`. High contrast applies.
  - Results are announced in a `role="status"` line.
  - Slower games doubles the pond window and does not slow walking.
  - Reduced motion (`worldReduced`) means no bobber bob and no fetch animation; the action still happens.
- **Copy.** The Kitchen never says "recipe". New copy is in `src/ui/worldText.ts`, verbatim as listed in Task 5, and not edited.
- **Tooling.** Python is unavailable, so use node scripts.
- **Commits** end with:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`
- **Existing tests may be edited only as follows:**
  - `src/ui/world/WorldScreen.test.tsx`: the Places-list cases, to expect the longer list (Task 5).
  - `src/world/yard.test.ts`: a roam-tile count, or a fixed position the new things move (Task 4). Say each one in the report.
  - Nothing else. If another existing test breaks, stop and report.

## Review Focus

1. **A save restored on another phone with a bed watered "in the future"** (a clock set back). The bed stays growing, never ripe early, and the wait never goes below 0 or shows NaN. Pinned in Task 1 (`bedState` with `now < watered`).
2. **Leaving a scored game from a spot by every exit** (Done, Back before start, a refusal's Back, the phone's Back). Each lands in the yard with the spot's panel open, never on the Kitchen screen. Opening the Kitchen from the backpack afterwards still exits to `#/kitchen`. Pinned in Task 5.
3. **"Reel in" pressed twice, or Cast pressed again mid-wait.** The second press never catches a second fish. Cast again restarts the wait with a new `castAt`. Pinned in Task 6.
4. **Closing the pet panel, or the pet being tucked in or sent on a trip, mid-fetch.** The animation ends cleanly (the pet is drawn at its roam pose once it is not home) and never throws. Pinned in Task 6.
5. **Big text at 360 px with the pet panel's six care buttons, and with the pot panel's Cookbook.** No sideways scroll. The pet stays visible above the panel (the existing height cap). Pinned in Task 7's e2e and Task 7 step 4.

---

### Task 1: Garden, bushes and pond (core and save)

**Files:**
- Create: `src/data/world.ts`, exported from `src/data/index.ts`
- Create: `src/core/worldGather.ts`, `src/core/worldGather.test.ts`
- Modify: `src/core/types.ts` (the `CoopState` fields)
- Modify: `src/store/save.ts` (validation)
- Modify: `src/store/save.test.ts`, `src/store/backup.test.ts` (new tests only)

**Interfaces:**
- Produces, in `src/data/world.ts`:
  - `GARDEN_BEDS = 3`, `FORAGE_SPOTS = 5`
  - `GARDEN_RIPEN_MS = 3_600_000`, `GARDEN_YIELD = 3`
  - `FORAGE_REGROW_MS = 5_400_000`, `FORAGE_YIELD = 2`
  - `POND_DIP_MS = [2000, 5000] as const`, `POND_WINDOW_MS = 1500`, `POND_WINDOW_SLOW_MS = 3000`
- Produces, in `src/core/types.ts`:
  - `interface GardenBed { planted: number; watered?: number }`
  - `CoopState.garden?: Record<number, GardenBed>`, `CoopState.forage?: Record<number, number>`
- Produces, in `src/core/worldGather.ts`:
  - `type BedState = { kind: 'empty' } | { kind: 'dry' } | { kind: 'growing'; ripeAt: number } | { kind: 'ripe' }`
  - `bedState(c: CoopState, slot: number, now: number): BedState`
  - `plantBed(c, slot, now): OpResult<{}>`. Refuses `'bad-slot'` or `'not-empty'`.
  - `waterBed(c, slot, now): OpResult<{ ripeAt: number }>`. Refuses `'bad-slot'` or `'not-dry'`.
  - `pickBed(c, slot, now): OpResult<{ found: Record<number, number> }>`. Refuses `'bad-slot'` or `'not-ripe'`.
  - `spotReadyAt(c, slot): number`. 0 when ready now or never searched; otherwise searched + `FORAGE_REGROW_MS`.
  - `searchSpot(c, slot, now): OpResult<{ found: Record<number, number> }>`. Refuses `'bad-slot'` or `'not-ready'`.
  - `pondDipAt(castAt: number): number`. castAt plus `POND_DIP_MS[0] + int(POND_DIP_MS[1] − POND_DIP_MS[0] + 1)` from `createRng(hash32('pond-dip', castAt))`.
  - `type ReelOutcome = 'caught' | 'early' | 'late'`
  - `reelOutcome(castAt: number, reelAt: number, slow: boolean): ReelOutcome`
  - `reelIn(c, castAt, reelAt, slow, now): OpResult<{ outcome: ReelOutcome; found: Record<number, number> }>`. Only `'caught'` adds a fish and logs `'gather'`. The others return the coop unchanged, with `found` = `{}`.
- Each successful pick, search or catch adds its finds to `inventory` and runs `noteEvents(next, ['gather'], now)`. Yields are drawn with `rng.weighted(GATHER_DROPS[...])` on the Call 4 streams.

- [ ] **Step 1: Write the failing tests** in `src/core/worldGather.test.ts`:
  - `'a bed goes empty → dry → growing → ripe → empty'`: plant, water at t, and `bedState` at `t + GARDEN_RIPEN_MS − 1` is growing with ripeAt `t + GARDEN_RIPEN_MS`. At ripeAt it is ripe. Pick yields 3 items, each food in `[1, 3, 10]`, adds them to the inventory, logs one gather (the tally's gather count +1), and the bed is empty again with the `garden` field dropped when no bed is left.
  - `'pick is deterministic per slot and plantedAt'`: the same inputs give the same `found` twice; slot 0 and slot 1 planted at the same time may differ.
  - `'a bed watered after now (clock set back) stays growing'`: `watered = now + 10_000`, `bedState(now)` is growing with ripeAt `watered + GARDEN_RIPEN_MS`, and `pickBed` refuses `'not-ripe'`.
  - `'plant, water and pick refuse the wrong state and slots −1, 3 and 1.5'`
  - `'a bush searched is not ready until FORAGE_REGROW_MS'`: search at t gives 2 items, each in `[9, 4]`. Searching again at `t + FORAGE_REGROW_MS − 1` refuses `'not-ready'`; at `t + FORAGE_REGROW_MS` it succeeds. `spotReadyAt` matches.
  - `'pondDipAt is within 2000–5000 ms and deterministic'`: over 50 castAts.
  - `'reelOutcome early, caught at the dip and at dip+1499, late at dip+1500; slow catches at dip+2999'`
  - `'reelIn caught adds one fish from [2, 8] and one gather; early and late change nothing'`: `toBe` the same coop object.
- [ ] **Step 2: Write the failing save tests:**
  - `'garden and forage survive a round-trip'`
  - `'a bad garden or forage entry drops only that entry'`: `garden: { 0: {planted: 5}, 1: {planted: -1}, 7: {planted: 5}, 2: {planted: 9, watered: 3} }` keeps only `0`. `forage: { 0: 100, 5: 1, 2: 'x' }` keeps only `0`.
  - `'an empty or non-object garden or forage is dropped'`
  - `'migrate leaves m19 unchanged'` (already covered by the every-fixture test; just confirm it still passes)
  - In `backup.test.ts`: `'garden and forage alone keep a v0.1.0-readable backup at schema 1'`
- [ ] **Step 3: Run** `npx vitest run src/core/worldGather.test.ts src/store`. Expected: FAIL (module not found).
- [ ] **Step 4: Implement** `src/data/world.ts`, the types, `src/core/worldGather.ts` and the `save.ts` validation. Validation goes next to the keeper fields; follow that code's destructure-and-respread pattern.
- [ ] **Step 5: Run** `npx vitest run src/core src/store && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(core): garden beds, bushes and the pond, with the garden and forage save fields`

---

### Task 2: The ball toss and fetch (pure world)

**Files:**
- Create: `src/world/fetch.ts`, `src/world/fetch.test.ts`

**Interfaces:**
- Consumes: `findPath`, `findPathNear` (`src/world/path.ts`), `roamAt`, `RoamPose` (`src/world/roam.ts`), `TILE`, `Tile`, `Pt`, `WalkGrid`, `isOpen`, `tileAt`, `Facing` (`src/world/grid.ts`)
- Produces:
  - `FETCH_MS = 6000`, `THROW_MS = 500`, `PAUSE_MS = 400`, `RUN_PX_PER_S = 96`
  - `interface Fetch { petId: string; startAt: number; from: Pt; ball: Pt; out: readonly Pt[]; back: readonly Pt[] }`
  - `ballTile(grid: WalkGrid, roam: readonly Tile[], keeperAt: Tile): Tile`. The first roam tile among: 3 tiles up, 3 left, 3 right, 3 down. Failing those, the nearest roam tile to the keeper.
  - `planFetch(grid, roam, petId, petSeed: number, petPose: RoamPose, keeperPos: Pt, keeperAt: Tile, startAt: number, sleeping: boolean): Fetch`
    - `out` is the pet's path, as tile-centre points, from its pose to the ball's tile.
    - `back` is the path from the ball's tile to the tile of `roamAt(petSeed, startAt + FETCH_MS, sleeping, grid, roam).pos`, plus that exact pos as the last point.
  - `fetchPose(f: Fetch, t: number): RoamPose | null`
    - Until `startAt + THROW_MS` it returns the pet's start pose (it watches the throw).
    - Then it runs along `out` at `RUN_PX_PER_S`, pauses `PAUSE_MS`, runs along `back`, and waits at the end.
    - Null at or after `startAt + FETCH_MS`.
    - It faces left or right by its x direction of travel.
  - `ballPos(f: Fetch, t: number): { pos: Pt; lift: number } | null`
    - During `THROW_MS` it flies from `from` to `ball`, with lift = `24 × sin(π × progress)`.
    - It then lies on the ground until the pet reaches it, then rides at the pet's pos (lift 12).
    - Null once the pet reaches the end of `back`, or at `startAt + FETCH_MS`.

- [ ] **Step 1: Write the failing tests:**
  - `'ballTile prefers 3 up, then left, right, down'`: on `testGrid` with blocked tiles.
  - `'fetchPose starts at the pet, reaches the ball, and ends at the roam pose at startAt + FETCH_MS'`: compare positions within 0.5 px. Null at FETCH_MS.
  - `'ballPos flies, lands at the ball tile centre, then rides with the pet'`
  - `'a fetch longer than FETCH_MS still ends at FETCH_MS'`: a far ball on a long grid. Null at FETCH_MS, with no throw.
  - `'every pose stays on open tiles'`: sample every 50 ms on the real `YARD_GRID` from 5 pet positions.
- [ ] **Step 2: Run** `npx vitest run src/world/fetch.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `src/world/fetch.ts`. Walk the polylines by cumulative length.
- [ ] **Step 4: Run** `npx vitest run src/world && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(world): the ball toss flight and the pet's fetch run`

---

### Task 3: Art for the new spots

**Files:**
- Modify: `art/sprites/tiles.txt`: append frames `water` and `water-edge`, in role key colours, so they are recoloured per season like the other tiles.
- Modify: `art/sprites/world.txt`: append frames, in fixed `WORLD_COLORS`:
  - `bed-empty`, `bed-dry`, `bed-growing`, `bed-ripe`
  - `bush-bare`, `pot`, `toybox`, `bobber`, `ball`
- Modify: `scripts/build-sprites.mjs` (the frame lists)
- Modify: `src/render/worldArt.ts` (`TileArt`, `TILE_ART`, `ThingArt` and `THING_ART`, appended)
- Regenerate: `public/sprites/tiles.png`, `public/sprites/world.png`
- Test: `src/render/worldArt.test.ts` (new cases)

**Interfaces:**
- Produces: `TileArt` gains `'water' | 'water-edge'`. `ThingArt` gains the 9 keys above, in that order.
- Size and placement:
  - A bed is one tile of soil (32 px wide), drawn near the bottom of its 64 px cell.
  - The pot and toy box fit one tile's width.
  - `bobber` and `ball` are small (at most 12 px), centred at the bottom of the cell.
  - `water-edge` is the bank row along the pond's top edge.
- Look:
  - `bed-dry` is dry, pale soil with sprouts.
  - `bed-growing` is dark, wet soil with leafy plants.
  - `bed-ripe` has berries showing.
  - `bush-bare` is the bush with no berries.

- [ ] **Step 1: Write the failing tests:** `'tiles.png and world.png hold every TILE_ART and THING_ART frame'` (the sheet decodes to that many frames), and `'the first 8 tile frames and first 6 world frames are unchanged'`. For that check, decode the PNG from `git show HEAD:public/sprites/…` in a test helper, or pin a digest of each old frame's pixels taken before the change.
- [ ] **Step 2: Draw the frames** and run `npm run sprites` (or the build-sprites script named in `package.json`).
- [ ] **Step 3: Run** `npx vitest run src/render`. Expected: PASS. View `/dev/sprites` (the `devSprites` route) in `npm run dev` and check every new frame reads at 360 px.
- [ ] **Step 4: Commit** `art: pond tiles, garden beds, bare bush, pot, toy box, bobber and ball`

---

### Task 4: The Yard map gains the pond, garden, pot and toy box

**Files:**
- Modify: `src/world/yard.ts`, `src/world/yard.test.ts`
- Modify: `src/render/worldScene.ts` (draw each thing from its state; skip art for the pond)
- Test: `src/render/worldScene.test.ts` (new cases)

**Interfaces:**
- Consumes: Task 1's `bedState` and `spotReadyAt`, and Task 3's art keys.
- Produces:
  - `WorldThing.kind` adds `'bed' | 'pond' | 'pot' | 'toybox'`.
  - `WorldThing.use` becomes `'nest' | 'board' | 'bed' | 'pond' | 'pot' | 'toybox' | 'forage'`.
  - New `WorldThing.slot?: number`, for beds (0 to 2) and bushes (0 to 4).
  - `YARD_LEGEND` gains `'~'` (water, closed) and `'w'` (water-edge, closed).
  - `BED_THINGS`, `BUSH_THINGS` (indexed by slot), and `POND_THING`, `POT_THING`, `TOYBOX_THING`: the `WorldThing`s, exported from `yard.ts`.
  - `thingSprites(things, cam, eggs, tMs, state: { bed(slot): BedState['kind']; bushReady(slot): boolean })`. The added parameter picks `bed-*` and `bush`/`bush-bare`. The pond draws no thing sprite; its tiles show it.
- Placement:
  - **Pond:** a 4 × 2 water area in the lower left. The pond thing's footprint covers it, and its use tile is open below it.
  - **Garden:** three beds side by side in the lower right.
  - **Pot:** beside the house on the open ground. **Toy box:** on the other side.
  - Move the trees, bushes or decor tiles only as far as needed.
  - The yard stays 24 × 18. The middle stays open for the pets.

- [ ] **Step 1: Write the failing tests** in `yard.test.ts`:
  - `'every use tile is open and reachable from KEEPER_START'`: for every thing with a `use`.
  - `'no thing covers a YARD_DECOR_TILES or NOTE_TILES tile'`
  - `'BED_THINGS has slots 0–2 and BUSH_THINGS slots 0–4, in order'`
  - `'ROAM_TILES still holds at least 120 tiles'`. Report today's count; adjust the floor to 80% of it if 120 is wrong.
  - In `worldScene.test.ts`: `'a ripe bed draws bed-ripe, a searched bush draws bush-bare'`, using a spy on `drawThing`.
- [ ] **Step 2: Run** `npx vitest run src/world src/render`. Expected: FAIL.
- [ ] **Step 3: Edit** `YARD_ROWS`, `YARD_THINGS` and `thingSprites`. Keep `WorldScreen` compiling: pass `{ bed: () => 'empty', bushReady: () => true }` there until Task 5 wires the real state.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS, with only the allowed `yard.test.ts` edits.
- [ ] **Step 5: Commit** `feat(world): the yard's pond, garden beds, cooking pot and toy box`

---

### Task 5: Walking to the new spots and their panels

**Files:**
- Create: `src/ui/world/GatherPanels.tsx`, `src/ui/world/GatherPanels.test.tsx`
- Create: `src/ui/kitchenReturn.ts`
- Modify:
  - `src/ui/world/WorldScreen.tsx`: generalize `USE_THINGS`, `Goal`, `arrive`, `tap` and `labelOf` to every `use`. Draw the real bed and bush state.
  - `src/ui/world/worldState.ts`: the `WorldPanel` kinds.
  - `src/ui/world/WorldPanels.tsx`: the Places list, per Call 10.
  - `src/ui/worldText.ts`: the copy below, plus `waitText`. `WHERE` grows.
  - `src/ui/screens/KitchenScreen.tsx`: `KitchenScreen` resets `kitchenExit`; `GatherScreen` and `CookScreen` leave to `kitchenExit.peek()`.
  - `src/ui/components/Pantry.tsx`: `Cookbook` takes an optional `exitTo?: '#/'`, set on `kitchenExit` before it navigates.
  - `src/ui/world/WorldScreen.test.tsx`: the Places-list cases only.

**Interfaces:**
- Consumes: Task 1's ops and Task 4's things.
- Produces:
  - `WorldPanel` adds `{ kind: 'bed'; slot: number }`, `{ kind: 'forage'; slot: number }`, `{ kind: 'pond' }`, `{ kind: 'pot' }` and `{ kind: 'toybox' }`.
  - Tapping a thing walks to `useTileOf(thing)`, then opens the panel for its use, with `slot` for beds and bushes.
  - `kitchenExit` (Call 8).
  - `waitText(ms: number): string` (Call 11).
- Exact copy, in `worldText.ts`:
  - **Places:** `GARDEN = 'Garden'`, `POND = 'Pond'`, `BUSHES = 'Bushes'`, `POT = 'Cooking pot'`, `TOY_BOX = 'Toy box'`
  - **Where:** `WHERE` adds `bed: 'the garden'`, `pond: 'the pond'`, `forage: 'a bush'`, `pot: 'the cooking pot'`, `toybox: 'the toy box'`
  - **Bed:** title `'Garden bed'`. Lines and buttons by state:
    - empty: `'This bed is empty.'` + `'Plant berries'`
    - dry: `'Seeds are in. They need water.'` + `'Water'`
    - growing: `` `Growing. Ripe in ${waitText(ms)}.` ``
    - ripe: `'Ripe berries!'` + `'Pick'`
    - always: `'Play Berry Patch'`
  - **Bush:** title `'Bush'`.
    - ready: `'Something might be hiding in here.'` + `'Search'`
    - bare: `` `Nothing left. It grows back in ${waitText(ms)}.` ``
    - always: `'Play Forage'`
  - **Pond** (used in Task 6): title `'Pond'`.
    - idle: `'Cast your line and wait for a bite.'` + `'Cast'`
    - waiting: `'Waiting for a bite…'` + `'Reel in'`
    - bite: `'A bite! Reel in now!'`
    - results: `'Too soon. The fish swam off.'` and `'It got away.'`
    - always: `'Play Pond'`
  - **Pot:** title `'Cooking pot'`, holding `KitchenStash`, `Cookbook exitTo="#/"` and `TreatsOnHand`.
  - **Toy box:** title `'Toy box'`, hint `'Who wants to play?'`, then a chip per home, awake pet, labelled with its name, opening `#/play/<id>`. With none: `NO_PETS`.
  - **Results:** a pick or search says `foundText(found)` from `kitchenText.ts` in the panel's `role="status"` line, and plays `sfx` `'win'`. A refusal plays `'error'`.
  - **Toss** (Task 6): `TOSS = 'Toss a ball'`.
- `'Play Berry Patch'`, `'Play Forage'` and `'Play Pond'` set `kitchenExit` to `'#/'`, then `navigate('#/kitchen/<key>')`.

- [ ] **Step 1: Write the failing tests** in `GatherPanels.test.tsx`, rendering with a seeded coop as `WorldScreen.test.tsx` does:
  - `'an empty bed plants, then waters, then shows the wait'`: the stored save gets `garden[0].planted`, then `.watered`, and the line reads `'Growing. Ripe in 1 h 0 min.'`
  - `'a ripe bed picks and says what was found'`: the status line matches `/^You gathered /`, and the inventory grows by 3.
  - `'a bare bush shows when it grows back'`
  - `'the pot lists the Cookbook, and Cook exits back to the world'`: press Cook on a cookable dish. `kitchenExit.peek()` is `'#/'`, and the route is `#/kitchen/cook/<id>`.
  - `'Play Berry Patch from the bed returns to the yard with the bed panel open'`: render `GatherScreen`, press its exit (Back before start), and expect `navigate('#/')` and `panel.value` to be `{kind:'bed', slot:0}`.
  - `'opening the Kitchen screen resets the exit to #/kitchen'`
  - `'the toy box lists awake home pets only and opens #/play/<id>'`
  - `'waitText: 3_600_000 → "1 h 0 min", 5_400_000 → "1 h 30 min", 120_000 → "2 min", 30_000 → "under a minute", −5 → "under a minute"'`
  - In `WorldScreen.test.tsx`:
    - `'tapping a bed walks the keeper to its use tile and opens its panel'`
    - `'Places lists Nest, Noticeboard, Garden, Pond, Bushes, Cooking pot, Toy box'`
    - `'the canvas label says "You are by the garden" beside a bed'`
- [ ] **Step 2: Run** `npx vitest run src/ui`. Expected: the new cases FAIL.
- [ ] **Step 3: Implement.** Each panel uses `WorldPanelFrame`. Results go through one `role="status"` line inside the panel. Panels re-read state from `c` on each render, using `useClock(next ripeAt or readyAt)`, so the wait counts down and a bed turns ripe while open.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): the garden, bushes, cooking pot and toy box in the yard; spot games return to the yard`

---

### Task 6: Fishing at the pond and the ball toss, in the world

**Files:**
- Modify: `src/ui/world/GatherPanels.tsx` (`PondPanel`), `src/ui/world/PetPanel.tsx` ("Toss a ball")
- Modify: `src/ui/world/worldState.ts`:
  - `fishing = signal<{ castAt: number } | null>(null)`
  - `fetching = signal<Fetch | null>(null)`
- Modify: `src/ui/world/WorldScreen.tsx`:
  - Draw the bobber at the pond's centre while `fishing` is set. It bobs 2 px on a 1 s cycle unless reduced, and sits 4 px lower from `pondDipAt` until the window ends.
  - Draw the fetch: a pet with a live fetch draws at `fetchPose`, and the ball at `ballPos`.
- Modify: `src/ui/petCare.ts`: `CareAction` adds `'ball'`.
- Test: `GatherPanels.test.tsx`, `src/ui/world/WorldScreen.test.tsx` (new cases only)

**Interfaces:**
- Consumes: `pondDipAt`, `reelIn` (Task 1), `planFetch`, `fetchPose`, `ballPos`, `ballTile`, `FETCH_MS` (Task 2), `petPose`, `worldReduced`, `ROAM_TILES`, `YARD_GRID`.
- **Pond:**
  - Cast sets `fishing` to `{ castAt: now() }` and sounds `'tap'`.
  - Reel in calls `reelIn(…, castAt, now(), comfortOf(settings).slow, …)`, clears `fishing`, says the outcome's line or `foundText`, and sounds `'win'` or `'error'`.
  - While waiting, the panel uses a timer to the dip time, then to the window's end, to switch lines.
  - With no reel by the window's end, it says `'It got away.'` and clears `fishing`.
  - Closing the pond panel clears `fishing`.
- **Toss:**
  - The button is disabled while asleep, like Play.
  - `runCare(id, 'ball')`, then `speak(reaction)`.
  - If the reaction is not `'too-tired'` and the world is not reduced, set `fetching` to `planFetch(…, startAt: now())`.
  - One fetch at a time: a toss during a fetch still runs the op, with no new animation.
  - The fetch clears itself once `now() ≥ startAt + FETCH_MS`, or when its pet is no longer a home yard pet.

- [ ] **Step 1: Write the failing tests:**
  - `'Cast then Reel in at the dip catches a fish'`: mock `now()`. Cast at T, reel at `pondDipAt(T)`. Status `/^You gathered 1 /`, inventory +1, `fishing` cleared.
  - `'Reel in before the dip says Too soon, and a second press does nothing'`: the inventory is unchanged, and the second press finds no Reel in button (it shows Cast).
  - `'Cast again mid-wait restarts with a new castAt'`
  - `'no reel by the end of the window says It got away'`: fake timers.
  - `'closing the pond panel stops fishing'`
  - `'Toss a ball logs one ball event and starts a fetch'`: the tally's ball count +1, and `fetching.value?.petId` is the pet's.
  - `'Toss a ball with reduced motion logs the event and starts no fetch'`
  - `'a too-tired pet says so and starts no fetch'`
  - `'a fetch whose pet is tucked in or leaves the yard clears without throwing'`: run `draw` on a stub canvas context, as the existing draw tests do.
- [ ] **Step 2: Run** `npx vitest run src/ui/world`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): fishing at the pond and tossing a ball the pet fetches`

---

### Task 7: Frozen fixtures, compat, e2e and release prep

**Files:**
- Create: `tests/fixtures/save.m20.json`
  - Build it by hand with a one-off node snippet (not committed), from the frozen `save.m19.json` read from disk.
  - Add `garden: { 0: { planted: savedAt − 7_200_000, watered: savedAt − 7_000_000 }, 1: { planted: savedAt − 60_000 } }` and `forage: { 2: savedAt − 600_000 }`.
  - It must satisfy `migrate(raw)` toEqual `raw`.
- Modify: `scripts/make-fixtures.ts`
  - Add `backupM20()`: `migrate` the frozen `save.v1.json`, add `garden: { 0: { planted: 1000, watered: 2000 } }` and `forage: { 0: 3000 }`, check schema 1 and that it parses back, then `writeFrozen('tests/fixtures/backup.m20.json', …)`.
  - Extend the header's frozen list.
- Create: `tests/compat/v010-reads-m20-backup.compat.ts`, modelled on the m19 one (it asserts `raw.coop.garden` is defined).
- Modify: `scripts/compat-v010.sh` (copy `backup.m20.json`; add an M20 line)
- Modify: `src/store/save.test.ts`, `src/store/backup.test.ts` (new tests only)
- Create: `e2e/gather.spec.ts`
- Modify: `e2e/helpers.ts`. `openPlace` takes the new place names.
- Modify: `package.json`, `package-lock.json` top-level version `0.20.0`

- [ ] **Step 1: Write the fixture tests:**
  - `'save.m20.json loads with bed 0 ripe, bed 1 dry and bush 2 bare at savedAt'`
  - `'backup.m20.json says schema 1 and restores to the same save'`
  - `'every earlier save fixture still migrates to itself'`

  Run `npm run fixtures` (it logs `kept` for each earlier file) and `npx vitest run src/store`. Expected: PASS.
- [ ] **Step 2: Write `e2e/gather.spec.ts`** on the production build, at 360 × 740, with `timezoneId: 'UTC'`, offline as in `decorate.spec.ts`, and `exact: true` on every button. Restore `save.m20.json` with the sitter removed, and the clock installed at `savedAt + 60_000`.
  - **Garden.** Places → Garden opens bed 0 (ripe). Pick: the status says "You gathered …", and the stored inventory grows by 3. Bed 1 reads "Seeds are in. They need water."; Water it, then `page.clock.fastForward('01:00:00')`, and it reads "Ripe berries!".
  - **Bushes.** Places → Bushes opens a ready bush. Search gathers. The same bush now reads "Nothing left. It grows back in 1 h 30 min."
  - **Pond.** Places → Pond. Cast. Read `castAt` from the panel's `data-cast` attribute. Fast-forward to `pondDipAt(castAt)`, computed in the test from the same function imported from the source, then Reel in: "You gathered 1 …".
  - **Spot game returns.** At the bed, Play Berry Patch, press Back before starting, and the yard shows with "Garden bed" open. Backpack → Kitchen → Berry Patch → Back lands on the Kitchen screen.
  - **Ball.** Open a pet (Pets → chip). Toss a ball. The stored tally's ball count +1.
  - **Big text.** Turn Big text on and open the pet panel and the pot. No sideways scroll.
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/gather.spec.ts`. Expected: PASS. Then run the full `npm test`, `npm run e2e` and `scripts/compat-v010.sh`. Expected: all PASS.
- [ ] **Step 4: Check in a browser** with `npm run dev` at 360 px. Each check gets a screenshot, saved under `.playwright-mcp/`:
  - each bed state and bare bush in every season
  - the pond in winter
  - the bobber, with Slower games and without
  - a fetch toward each direction, and from behind a tree
  - every new panel with Big text and High contrast
- [ ] **Step 5: Commit** `test(e2e): gathering in the yard, fishing and the ball toss; v0.20.0`

---

## Self-review

- **Spec coverage (phase 2):**
  - garden bed (plant, water, wait, pick) → Tasks 1, 4, 5
  - pond (cast, bobber dip, tap in time) → Tasks 1, 6
  - yard forage spots that regrow → Tasks 1, 4, 5
  - ball toss animation over the unchanged ball action → Tasks 2, 6
  - cooking pot → Task 5
  - toy box → Task 5
  - scored games from their spots → Task 5
  - `'gather'` counted → Task 1
  - optional validated regrowth state, missing = ready → Task 1
  - Places list for access without walking → Task 5
  - canvas label → Task 5
  - fixture, e2e and version → Task 7
  - Out on purpose: Meadow forage and Meadow ball visits, fruit trees and the Orchard table (all phase 3).
- **Anti-goals checked:**
  - Nothing a player has changes: the fields are new, and `migrate(m19)` is unchanged.
  - Feed all is untouched.
  - No network.
  - Comfort: the window doubles with Slower games, reduced motion has no animation, and the panels are DOM.
  - Medals and Kitchen Star stay earnable through the spot games and the Kitchen screen.
- **Consistency:** the names used across tasks are `GARDEN_BEDS`, `FORAGE_SPOTS`, `GARDEN_RIPEN_MS`, `FORAGE_REGROW_MS`, `POND_WINDOW_MS`, `bedState`, `plantBed`, `waterBed`, `pickBed`, `spotReadyAt`, `searchSpot`, `pondDipAt`, `reelOutcome`, `reelIn`, `Fetch`, `planFetch`, `fetchPose`, `ballPos`, `ballTile`, `FETCH_MS`, `BED_THINGS`, `BUSH_THINGS`, `POND_THING`, `POT_THING`, `TOYBOX_THING`, `kitchenExit`, `waitText`, `fishing` and `fetching`.
