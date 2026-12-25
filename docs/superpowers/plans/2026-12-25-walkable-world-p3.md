# Out of the yard (v0.21.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementers are held to `.superpowers/roadmap/implementer-contract.md`.

**Goal:** You walk out of the Yard through a gate into the Meadow, and on through another gate into the Old Orchard.
- **Meadow:** your resting pets roam it. Walk up to one for today's visits (Pat, Brush, Toss a ball) or to bring it home. The meadow has bushes to search and a festival stall.
- **Orchard:** fruit trees to shake. Pets on an Orchard trip wander there, with a "!" when a choice waits.
- **Decor:** placed right in the yard, by tapping a spot.
- **Old screens retire:** the Kitchen, Meadow, Decorate and Festival screens fold into the world, and their routes open the world at the matching place.

This is phase 3 of the walkable world spec.

**Architecture:**
- **Pure world** (`src/world/`): an `Area` model. Each area has its rows, legend, things, grid, size, roam tiles, gates and arrival tiles. `yard.ts` becomes one area, and `meadow.ts` and `orchard.ts` join it.
- **Core** (`src/core/worldGather.ts`): gains the orchard trees, over a new optional save field `orchard`, and three Meadow bushes, as forage slots 5 to 7.
- **UI:** `WorldScreen` draws the current area, from a module signal, and switches areas when the keeper steps onto a gate. New panels: the Meadow pet, the Orchard trip pet, the tree, the festival stall, the decor spot and the decorate list.
- **Routes:** `#/meadow`, `#/kitchen`, `#/decorate` and `#/festival` open the world at their place. The four screens are deleted after their tests are ported.

**Tech Stack:** TypeScript, Preact + @preact/signals, Vite, vitest, Playwright (production build on port 4173), pngjs for sprite sheets.

**Spec:** `docs/superpowers/specs/2026-12-24-critter-coop-walkable-world-design.md`, phase 3 ("Phasing", item 3), together with "The world", "Pets in the world" (Meadow and Orchard), "Gathering in the world" (forage in the Meadow, fruit trees, Meadow ball), "Mini-games, decor, festivals", "The backpack" (old routes) and "Accessibility".

## Calls made

1. **Three areas, each 24 × 18 tiles,** joined by two-tile gates.
   - The Yard's right fence opens at rows 9–10 into the Meadow's left edge.
   - The Meadow's right edge opens into the Orchard's left edge.
   - Stepping onto a gate tile (by walking or by arrow keys) moves the keeper to the matching arrival tile in the next area, facing away from the gate. The camera snaps.
   - The current area is module state and is never saved. Opening the app lands in the Yard.
2. **Meadow pets** are those with `life.place === 'meadow'`. They roam the Meadow with `roamAt` over the Meadow grid (drawing only; their time stays frozen, as today). At most 12 are drawn.
   - Walking up to one opens a panel with:
     - its name and species
     - today's visits from `meadowVisit`: "Pat", "Brush" and "Toss a ball", each "· done today" once used, with the same line on each as today
     - "Bring to Coop" via `movePet` (disabled while the coop is full, with today's "Your coop is full (4/4)" line)
   - Toss a ball in the Meadow runs `meadowVisit(…, 'ball')` and plays the fetch from `src/world/fetch.ts` on the Meadow grid.
3. **Orchard trip pets** are coop pets with `life.away?.placeId === 5`. They roam the Orchard.
   - Walking up to one opens a panel with today's `AwayPanel` (on a trip, back in…) and More. There is no care and no early return.
   - A pet whose trip choice is waiting draws a "!" over it. Its panel shows the same "needs you" link the news strip uses.
4. **Fruit trees:** 5 Orchard trees, tree slots 0 to 4, in a new save field `orchard?: Record<number, number>` (when each tree was shaken).
   - "Shake" gives `TREE_YIELD` = 2 items from `ORCHARD_DROPS`, drawn on `hash32('orchard-shake', slot, now)`.
   - The tree is bare for `TREE_REGROW_MS` = 7_200_000.
   - `ORCHARD_DROPS` = `[[10, 3], [1, 2], [3, 1]]` (Starfruit, Glowberry, Honeycomb). While seasons are on, the current season's food (`seasonNow(settings, now).food`) joins with weight 3.
   - Each shake logs one `'gather'`.
5. **Meadow bushes are forage slots 5, 6 and 7.** `FORAGE_SPOTS` becomes 8; slots are append-only, and 0 to 4 are untouched. The bush panel, regrowth and yield are Yard bushes'.
6. **The festival stall** stands in the Meadow every week (a festival always runs). Its panel is today's festival screen body, moved into a shared `FestivalDetails` component.
7. **Decor in the world:**
   - Each of the ten `YARD_DECOR_TILES` is tappable.
   - An empty spot draws a small ring of pebbles (`decor-spot` art).
   - Tapping a spot walks to it and opens a decor spot panel: the pieces that fit that spot (Place), Remove when one is there, and "Still to find". This is `DecorateScreen`'s per-spot content, moved into a shared component.
   - Places → "Decorate" opens a list of the ten spots, by their `slotLabel`. Each one jumps the keeper to that spot and opens its panel.
8. **Old routes:**
   - `#/meadow` → the world, Meadow area, keeper on the Meadow's Yard-gate arrival tile.
   - `#/kitchen` → the world, Yard, keeper at the cooking pot with its panel open.
   - `#/decorate` → the world, Yard, the decorate list open.
   - `#/festival` → the world, Meadow, keeper at the stall with its panel open.
   - Each goes through one router mapping to `{ name: 'home' }` plus a one-shot `worldIntent` signal. `#/pet/<id>`, `#/kitchen/<game>` and `#/kitchen/cook/<id>` keep their screens.
   - The backpack's Kitchen, Meadow and Decorate links become those same jumps. Its Pantry stays.
9. **`#/pet/<id>` stays today's full pet card.** It is paperwork (traits, hats, diary, trips, sharing) and the target of the adopt, hatch and share flows. Moving it into a panel is a separate job. *(Flag for the owner.)*
10. **Places list per area,** each list starting with its own places:
    - **Yard:** Nest, Noticeboard, Garden, Pond, Bushes, Cooking pot, Toy box, Decorate.
    - **Meadow:** Bushes, Festival stall.
    - **Orchard:** Fruit trees.
    - **Every list ends with the other two areas' "Go to …" buttons:** "Go to the Yard", "Go to the Meadow", "Go to the Orchard". Each puts the keeper on that area's arrival tile from the nearest gate.
    - **Pets list:** gains a "Resting in the Meadow" group. Each chip jumps the keeper to the Meadow beside that pet and opens its panel.
11. **Canvas label:** `worldLabel` names the area ("The meadow." / "The orchard."), as it names the yard today.
12. **Deleted after their tests are ported:** `KitchenScreen` (its `GatherScreen` and `CookScreen` stay, in `src/ui/screens/KitchenGames.tsx`), `MeadowScreen`, `DecorateScreen` and `FestivalScreen`. `kitchenExit` keeps working: `'#/kitchen'` now lands at the pot panel.

## Global Constraints

- **Frozen formats.** These never change:
  - share code v1, spar sim v1, transfer v1
  - `SAVE_SCHEMA = 1`
  - every existing file in `tests/fixtures/` (m2 to m20)
  - the league table, `species.ts`
  - existing content rows: FOODS, DISHES, PLACES, TRINKETS, HATS, ACHIEVEMENTS, GOALS, FESTIVALS, SEASONS, DECOR, `YARD_SLOTS` indexes and kinds, KITCHEN_GAMES, GATHER_DROPS, KEEPER_*
  - released diary kinds, tally keys
  - the save fields `keeper`, `keeperAsked`, `garden` and `forage` (forage slots 0 to 4 keep their meaning)
  - the hash labels from v0.20.0
  - `#/backpack`
- **New formats freeze at release:**
  - the save field `CoopState.orchard` (tree slots 0 to 4)
  - forage slots 5 to 7
  - `ORCHARD_DROPS`
  - the hash label `'orchard-shake'`
- **Art data, not frozen:** the three maps, gates, things, decor-spot tiles, and every timing in `src/data/world.ts` except slot counts.
- **New save fields are optional and validated:**
  - `orchard`: keys `"0"`…`"4"`, each a finite number ≥ 0. A bad entry drops only itself, and an empty object drops the field.
  - `forage` now accepts keys `"0"`…`"7"`.
  - `migrate(m20)` equals m20.
  - `orchard` alone keeps a backup at schema 1. A coop holding a seasonal food is already schema 2 by its inventory, as today.
- **Nothing old moves.** No existing random outcome changes. These pass unedited:
  - `expeditionPlan.test.ts`, `decorPins.test.ts`, `kitchen.test.ts`, `worldGather.test.ts`'s existing cases, every sim/spar test
  - `meadowVisit`, `movePet`, `placeDecor` and the festival core, which are not edited
- **Sheets.** Only `tiles.png` and `world.png` change, and only by gaining frames at the end.
- **Import rules:** `src/world/*` imports only `src/core/hash.ts`, `src/data` and types. `src/data/world.ts` imports nothing at runtime.
- **Navigation.** Use `navigate()`, never `location.hash`. Every incoming code link still works: adopt, spar, gift, team, join, trophy. Old routes keep resolving (Call 8).
- **Offline and phone.** No network calls. `npm run build` passes. 360 px wide with no sideways scroll.
- **Art.** `ART_SCALE` 2, the house style, the 16-colour `PALETTE`. Nothing imitates any existing game.
- **Comfort.** Panels use `WorldPanelFrame`. `font-size` goes through `var(--text-scale)`. High contrast applies. Results go in `role="status"`. Reduced motion (`worldReduced`) keeps pets still, makes the camera snap, and gives no fetch animation.
- **Copy.** Reuse today's screen copy verbatim where a screen moves into a panel. New copy is listed in the tasks and used verbatim. The Kitchen never says "recipe".
- **Tooling.** No Python; use node.
- **Commits** end with:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`
- **Existing tests may be edited only as follows:**
  - The tests of the four retired screens are ported case by case into the new panels' tests (Task 7 holds the mapping), then deleted.
  - Route-only edits (how an element is reached, not what it does) in `e2e/decorate.spec.ts`, `kitchen.spec.ts`, `festivals.spec.ts`, `bond.spec.ts`, `seasons.spec.ts`, `nav.spec.ts`, `world.spec.ts`, `gather.spec.ts`, `src/ui/router.test.ts` (the four routes), `src/ui/world/WorldScreen.test.tsx` (Places-list cases), `src/ui/backpackText.test.ts` and `Backpack` tests (the three links). Each one is named in the report.
  - Anything else that breaks: stop and report.

## Review Focus

1. **Crossing a gate mid-walk toward a tapped pet or thing.** The walk stops at the gate, and the goal clears. The keeper never re-paths into the other area's coordinates on the old grid. Pinned in Task 4.
2. **A Meadow pet brought home, or an Orchard pet back from its trip, while its panel is open.** The panel closes cleanly, and the pet moves area on the next frame. Pinned in Task 5.
3. **An old bookmark or code flow landing on `#/meadow`, `#/kitchen`, `#/decorate` or `#/festival`, cold.** It opens the right area and panel once. It does not reopen on every later visit to `#/`, and it does not loop on Back. Pinned in Task 7.
4. **Many Meadow pets (12+), or none.** Drawing caps at 12. Every Meadow pet is still reachable from the Pets list. An empty Meadow reads as the old screen's empty line in the canvas label. Pinned in Tasks 4 and 5.
5. **Placing decor on a hilltop (bank) spot.** The keeper walks to the nearest open tile below it. The piece is drawn on the bank, and walking is never blocked by a placed piece. Pinned in Task 6.

---

### Task 1: Areas, the Meadow and Orchard maps, and gates (pure world)

**Files:**
- Create: `src/world/area.ts`, `src/world/meadow.ts`, `src/world/orchard.ts`, `src/world/area.test.ts`
- Modify: `src/world/yard.ts` (the gate gap in the right fence; export `YARD_AREA`), `src/world/yard.test.ts` (new cases only, plus the allowed count edits)

**Interfaces:**
- Produces:
  - `type AreaKey = 'yard' | 'meadow' | 'orchard'`
  - `interface Gate { tiles: readonly Tile[]; to: AreaKey; arrive: Tile }`
  - `interface Area { key: AreaKey; rows: readonly string[]; legend: Record<string, { art: TileArt; open: boolean }>; things: readonly WorldThing[]; grid: WalkGrid; px: View; roam: readonly Tile[]; gates: readonly Gate[]; decorTiles: readonly Tile[] }`. `decorTiles` is empty outside the Yard.
  - `AREAS: Readonly<Record<AreaKey, Area>>`
  - `gateAt(area: Area, t: Tile): Gate | undefined`
  - `arrivalFrom(to: AreaKey, from: AreaKey): Tile`: the arrival tile in `to` for the gate that leads back to `from`.
  - `WorldThing.kind` adds `'stall' | 'fruit-tree' | 'gate'`. `use` adds `'stall' | 'tree'`.
  - `MEADOW_BUSHES` (forage slots 5 to 7), `STALL_THING`, `TREE_THINGS` (tree slots 0 to 4).
- Layout:
  - **Meadow:** open grass with tufts and flowers, a few trees, 3 bushes, the stall near the middle top. Yard gate at the left edge, rows 9–10. Orchard gate at the right edge, rows 9–10.
  - **Orchard:** rows of 5 fruit trees with open lanes between them. Meadow gate at the left edge, rows 9–10.
  - Gate tiles are open (legend `'>'` and `'<'`, art `'gate'`). The tile beyond a gate is never walkable.

- [ ] **Step 1: Write the failing tests** in `area.test.ts`:
  - `'every area is 24 × 18 and its rows match its grid'`
  - `'every gate tile is open and reachable from the area's arrival tiles'`
  - `'arrivalFrom pairs each gate with the gate that leads back'`: yard→meadow and back lands beside the yard gate.
  - `'every use tile in every area is open and reachable'`
  - `'MEADOW_BUSHES are slots 5–7, TREE_THINGS slots 0–4'`
  - `'each area keeps at least 120 roam tiles'`. Report the counts.
  - `'no area's things cover a gate or arrival tile'`
- [ ] **Step 2: Run** `npx vitest run src/world`. Expected: FAIL.
- [ ] **Step 3: Implement.** `yard.ts` keeps every existing export, and its right fence gains the gate gap. `area.ts` assembles `AREAS` and imports the three maps.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(world): the Meadow and Old Orchard maps, and gates between the areas`

---

### Task 2: Fruit trees and Meadow bushes (core and save)

**Files:**
- Modify: `src/data/world.ts`:
  - `FORAGE_SPOTS = 8`
  - `ORCHARD_TREES = 5`, `TREE_YIELD = 2`, `TREE_REGROW_MS = 7_200_000`
  - `ORCHARD_DROPS`
- Modify: `src/core/types.ts` (`CoopState.orchard?: Record<number, number>`), `src/core/worldGather.ts`, `src/store/save.ts`
- Test: `src/core/worldGather.test.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts` (new cases only)

**Interfaces:**
- Produces:
  - `treeReadyAt(c, slot): number`. 0 when ready.
  - `orchardDrops(c: CoopState, now: number): readonly (readonly [number, number])[]`. `ORCHARD_DROPS`, plus `[seasonNow(c.settings, now).food, 3]` unless seasons are `'off'`.
  - `shakeTree(c, slot, now): OpResult<{ found: Record<number, number> }>`. Refuses `'bad-slot'` or `'not-ready'`.
  - `searchSpot` now accepts slots 0 to 7.

- [ ] **Step 1: Write the failing tests:**
  - `'shake gives 2 from the orchard table and is bare for TREE_REGROW_MS'`
  - `'in spring the strawberry (11) can drop; with seasons off it never does'`: 200 seeds each.
  - `'meadow bush slots 5–7 search and regrow like yard bushes; slot 8 refuses'`
  - `'orchard validation keeps 0–4 finite ≥ 0 entries only; forage keeps 0–7'`
  - `'orchard alone keeps a backup at schema 1'`
  - `'every earlier fixture still migrates to itself'`
- [ ] **Step 2: Run** `npx vitest run src/core src/store`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing the existing `draw` and `withFinds` helpers in `worldGather.ts`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): Old Orchard fruit trees and Meadow bushes, with the orchard save field`

---

### Task 3: Art for gates, fruit trees, the stall and decor spots

**Files:**
- Modify: `art/sprites/tiles.txt` (append `gate`), `art/sprites/world.txt` (append `fruit-tree`, `fruit-tree-bare`, `stall`, `decor-spot`, `alert`), `scripts/build-sprites.mjs`, `src/render/worldArt.ts`, `src/render/worldArt.test.ts`, and `src/render/art.test.ts` (the sheet-shape test's key lists and sizes only)
- Regenerate: `public/sprites/tiles.png`, `public/sprites/world.png`

**Interfaces:**
- Produces: `TileArt` gains `'gate'`. `ThingArt` gains the 5 keys above, in that order.
- What each piece looks like:
  - **`gate`:** a fence gap with a wooden arch post on each side. It reads as "a way through".
  - **`fruit-tree`:** a full canopy with fruit. It differs from today's `tree`.
  - **`fruit-tree-bare`:** the same tree without fruit.
  - **`stall`:** a striped awning over a small counter, two tiles wide.
  - **`decor-spot`:** a ring of pebbles, at most 24 px.
  - **`alert`:** a "!" speech mark, at most 16 px, drawn over a pet.

- [ ] **Step 1: Write the failing tests:**
  - `'tiles.png and world.png hold every frame'`
  - `'old frames' digests are unchanged'`: pin each digest before editing, as in v0.20.0.
  - `'fruit-tree has rose/orange fruit pixels and fruit-tree-bare has none'`
- [ ] **Step 2: Draw the frames, then run** `npm run sprites` **and** `npx vitest run src/render`. Expected: PASS.
- [ ] **Step 3: Write a 4x preview PNG to the scratchpad and read it back** to check every frame reads.
- [ ] **Step 4: Commit** `art: gates, fruit trees, the festival stall, decor spots and the alert mark`

---

### Task 4: Walking between areas

**Files:**
- Modify: `src/ui/world/worldState.ts` (`area = signal<AreaKey>('yard')`, `goToArea(to: AreaKey, from?: AreaKey)`, and the `jumpTo`/`jumpBeside` area argument)
- Modify: `src/ui/world/WorldScreen.tsx`: every `YARD_*` use becomes the current area's. The things drawn, tapped and labelled are the area's. Pets per area: Yard, the home pets (as today); Meadow, the meadow pets (Call 2); Orchard, the Orchard trip pets (Call 3). Stepping onto a gate calls `goToArea`. The camera snaps on a change.
- Modify: `src/ui/worldText.ts` (`worldLabel` takes the area; copy: `'The meadow.'`, `'The orchard.'`, and `'Nobody is resting in the Meadow.'` when the Meadow is empty), `src/ui/world/WorldPanels.tsx` (Places per area and the "Go to …" buttons, Call 10; the Pets list's `'Resting in the Meadow'` group)
- Test: `src/ui/world/WorldScreen.test.tsx`, `src/ui/worldText.test.ts` (new cases, plus the allowed Places edits)

**Interfaces:**
- Consumes: `AREAS`, `gateAt`, `arrivalFrom` (Task 1).
- Produces: `area`, `goToArea`. `WorldPanel` adds `{ kind: 'meadow-pet'; id }`, `{ kind: 'trip-pet'; id }`, `{ kind: 'tree'; slot }`, `{ kind: 'stall' }`, `{ kind: 'decor'; slot }` and `{ kind: 'decorate' }`. Their panel components arrive in Tasks 5 and 6; until then they render nothing.
- Copy: `GO_YARD = 'Go to the Yard'`, `GO_MEADOW = 'Go to the Meadow'`, `GO_ORCHARD = 'Go to the Orchard'`, `RESTING = 'Resting in the Meadow'`, `TREES = 'Fruit trees'`, `STALL = 'Festival stall'`, `DECORATE = 'Decorate'`

- [ ] **Step 1: Write the failing tests:**
  - `'walking onto the yard gate moves the keeper to the meadow arrival tile'`: `data-area` on the canvas reads `meadow`.
  - `'a tap goal in the yard is cleared by crossing a gate'` (Review Focus 1)
  - `'arrow keys through a gate change area'`
  - `'the meadow draws its resting pets, at most 12'`
  - `'the orchard draws pets on an Orchard trip only'`
  - `'Places in the meadow lists Bushes, Festival stall, Go to the Yard, Go to the Orchard'`
  - `'the Pets list has a Resting in the Meadow group, and a chip jumps to the meadow beside that pet'`
  - `'the canvas label says "The meadow." and the empty-meadow line'`
- [ ] **Step 2: Run** `npx vitest run src/ui`. Expected: FAIL.
- [ ] **Step 3: Implement.** The canvas carries `data-area`. Every place that used `YARD_GRID` now reads `AREAS[area.value]`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): walk out of the yard into the Meadow and the Old Orchard`

---

### Task 5: Meadow and Orchard panels

**Files:**
- Create: `src/ui/world/AreaPanels.tsx`, `src/ui/world/AreaPanels.test.tsx`
- Create: `src/ui/components/FestivalDetails.tsx`, with `FestivalScreen`'s body moved in verbatim. `FestivalScreen` renders it until Task 7.
- Modify: `src/ui/world/WorldScreen.tsx` (render the panels; draw the "!" over Orchard pets with a waiting choice; draw the fetch in the Meadow)
- Modify: `src/ui/world/GatherPanels.tsx` (the bush panel works for slots 5 to 7)

**Interfaces:**
- Consumes: `meadowVisit`, `visitsToday`, `VISIT_BITS` (`src/core/bondOps.ts`); `movePet`, `coopCount` (`src/core/coop.ts`); `shakeTree`, `treeReadyAt` (Task 2); `planFetch` and friends (`src/world/fetch.ts`); `AwayPanel`; the news strip's choice link (`src/ui/newsItems.ts`).
- **MeadowPetPanel:**
  - Title: the pet's name. Sub line: its species.
  - Buttons: `'Pat'`, `'Brush'`, `'Toss a ball'`, each `'{label} · done today'` once used. Each says its line verbatim from `MeadowScreen`: `'{name} leans into the pat.'`, `'{name} shines like new.'`, `'{name} chases the ball.'`.
  - Then `'Bring to Coop'`. When the coop is full it is disabled, with the hint `` `Your coop is full (${TUNING.coopSlots}/${TUNING.coopSlots})` ``.
  - A refusal says `"That didn't work. Try again."`.
  - Bring to Coop closes the panel, and the pet moves to the Yard.
- **TripPetPanel:**
  - Title: the name. Body: `AwayPanel` and `'More'`.
  - With a choice waiting, it also shows the news strip's `'{name} needs you!'` link, going where the strip goes.
- **TreePanel:**
  - Title `'Fruit tree'`.
  - Ready: `'Ripe fruit hangs from the branches.'` + `'Shake'`.
  - Bare: `` `Nothing left. It grows back in ${waitText(ms)}.` ``.
  - Results use `foundText`, as the other spots do.
- **StallPanel:** title is the festival's name; body is `FestivalDetails`.

- [ ] **Step 1: Write the failing tests:**
  - `'a meadow pet's Pat counts today's visit, and the button then says done today'`
  - `'Toss a ball in the meadow is the meadow ball visit and starts a fetch'`
  - `'Bring to Coop moves the pet home and closes the panel; disabled when the coop is full'` (Review Focus 2)
  - `'a trip pet shows its trip and no care; a waiting choice shows the needs-you link'`
  - `'a trip pet back home while its panel is open closes it'`
  - `'a tree shakes once, then is bare with its wait'`
  - `'the stall shows this week's festival steps'`
  - `'a meadow bush (slot 5) searches'`
- [ ] **Step 2: Run** `npx vitest run src/ui`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): Meadow visits, Orchard trip pets, fruit trees and the festival stall in the world`

---

### Task 6: Decor in the world

**Files:**
- Create: `src/ui/components/DecorSpotPicker.tsx`, with `DecorateScreen`'s per-spot content (the pieces that fit, Place, Remove, refusals, "Still to find") moved in with its copy verbatim. `DecorateScreen` renders it until Task 7.
- Modify:
  - `src/ui/world/WorldScreen.tsx`: decor spots are tappable; an empty spot draws `decor-spot`.
  - `src/ui/world/AreaPanels.tsx`: `DecorPanel` and `DecorateList`.
  - `src/render/worldScene.ts`: the `decor-spot` sprites.
- Test: `src/ui/world/AreaPanels.test.tsx`

**Interfaces:**
- Consumes: `placeDecor`, `yardPlacements`, `ownedDecor`, `YARD_SLOTS`, `slotLabel` and the `decorText` copy.
- `DecorPanel` is titled `slotLabel(slot)` and holds `DecorSpotPicker`.
- `DecorateList` is titled `'Decorate'`, shows `DECORATE_HINT`, then one button per spot labelled `slotLabel(slot)`. Each jumps the keeper to that spot and opens its `DecorPanel`.
- Tapping a placed piece opens its spot's panel.

- [ ] **Step 1: Write the failing tests:**
  - `'tapping an empty spot walks there and opens its picker'`
  - `'placing a piece shows it at its spot and never blocks walking'`
  - `'a hilltop spot walks to the open tile below it'` (Review Focus 5)
  - `'Remove takes the piece away'`
  - `'Decorate list opens each spot'`
  - `'still to find lists unowned pieces'`
- [ ] **Step 2: Run** `npx vitest run src/ui`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): place decor right in the yard`

---

### Task 7: Old routes open the world; the four screens retire

**Files:**
- Modify:
  - `src/ui/router.ts`: `#/meadow`, `#/kitchen`, `#/decorate` and `#/festival` parse to `{ name: 'home'; intent: 'meadow' | 'kitchen' | 'decorate' | 'festival' }`.
  - `src/ui/App.tsx`
  - `src/ui/world/worldState.ts`: `applyIntent(intent)` sets the area, the keeper's spot and the panel, once.
  - `src/ui/backpackText.ts`: the three links' targets stay as hashes, which now resolve to the world.
  - `src/ui/screens/KitchenScreen.tsx` → rename to `KitchenGames.tsx`, keeping only `GatherScreen` and `CookScreen`.
- Delete: `MeadowScreen.tsx`, `DecorateScreen.tsx`, `FestivalScreen.tsx` and their tests, plus `KitchenScreen`'s screen cases, after porting.
- Test: `src/ui/router.test.ts` (the four routes), the ported cases in `AreaPanels.test.tsx`, `GatherPanels.test.tsx` and `WorldScreen.test.tsx`, and the e2e route edits listed in Global Constraints.

**Interfaces:**
- Produces: `applyIntent`. The intent applies on the route's first render and is then forgotten, so a later `#/` never reapplies it (Review Focus 3).
- **Porting map:** list every `it(...)` in the four test files in the report, each with its new home or the reason it is retired. The default homes:
  - `KitchenScreen` cases → the pot panel and the backpack Pantry
  - `MeadowScreen` cases → `MeadowPetPanel`
  - `DecorateScreen` cases → `DecorPanel` and `DecorateList`
  - `FestivalScreen` cases → `StallPanel` and `FestivalDetails`

- [ ] **Step 1: Write the failing tests:**
  - `'#/meadow opens the world in the meadow at the yard-gate arrival'`
  - `'#/kitchen opens the yard at the pot with its panel'`
  - `'#/decorate opens the decorate list'`
  - `'#/festival opens the stall'`
  - `'the intent applies once: a later #/ opens the yard as left'`
  - `'Back after an intent route does not reapply it'`
  - `'backpack Kitchen, Meadow, Decorate jump into the world'`
- [ ] **Step 2: Port every case**, following the map, then delete the screens.
- [ ] **Step 3: Run** `npx vitest run && npx tsc --noEmit && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(ui): the Kitchen, Meadow, Decorate and Festival screens fold into the world`

---

### Task 8: Frozen fixtures, compat, e2e and release prep

**Files:**
- Create: `tests/fixtures/save.m21.json`
  - Build it by hand from the frozen `save.m20.json` read from disk.
  - Add `orchard: { 0: savedAt − 600_000 }` and `forage: { ...m20.forage, 5: savedAt − 60_000 }`.
  - Move one pet to `place: 'meadow'` if m20 has none in the Meadow.
  - It must satisfy `migrate(raw)` toEqual `raw`.
- Modify: `scripts/make-fixtures.ts` (`backupM21()`: `save.v1.json` migrated, plus `orchard: { 0: 1000 }`, checked for schema 1; extend the header list), `tests/compat/v010-reads-m21-backup.compat.ts`, `scripts/compat-v010.sh`
- Create: `e2e/areas.spec.ts`
- Modify: `package.json`, `package-lock.json` version `0.21.0`

- [ ] **Step 1: Write the fixture tests** (`save.m21.json` loads with tree 0 bare and bush 5 bare; `backup.m21.json` is schema 1; every earlier fixture migrates to itself). Run `npm run fixtures` and `npx vitest run src/store`. Expected: PASS.
- [ ] **Step 2: Write `e2e/areas.spec.ts`** at 360 × 740, UTC, offline, restoring m21. Steps:
  - **Walk through the yard gate** (Places → Go to the Meadow): `data-area` is meadow.
  - **Visit a Meadow pet:** Pat it, toss a ball and bring it to the coop.
  - **Search Meadow bush 5:** it is bare.
  - **Visit the stall:** it shows the festival.
  - **Go to the Orchard:** shake tree 1, and the inventory grows by 2.
  - **Go back to the Yard and Decorate:** place a piece at a spot, and the save holds it.
  - **Old routes:** `/#/meadow`, `/#/kitchen`, `/#/decorate` and `/#/festival` open their places.
  - **Big text on:** no sideways scroll in any new panel.
- [ ] **Step 3: Run** `npm run build && npx playwright test`, then `npx vitest run` and `scripts/compat-v010.sh`. Expected: all PASS.
- [ ] **Step 4: Commit** `test(e2e): the Meadow, the Old Orchard, decor in the yard and old routes; v0.21.0`

---

## Self-review

- **Spec coverage (phase 3):**
  - three areas with gates → Tasks 1 and 4
  - Meadow pets and visits, including the Meadow ball → Tasks 4 and 5
  - Orchard trip pets with "!" → Tasks 4 and 5
  - fruit trees with a seasonal table → Tasks 2 and 5
  - Meadow forage → Tasks 2 and 5
  - festival stall → Task 5
  - decor placing in the world → Task 6
  - old routes and retiring screens → Task 7
  - accessibility (Places per area, Go to, the Pets list's Meadow group, the Decorate list, the canvas label) → Tasks 4 and 6
  - seasons recolour every area → Task 1 (the shared legend art)
  - fixtures, e2e and version → Task 8
  - Deferred on purpose: `#/pet/<id>` as a panel (Call 9).
- **Anti-goals:**
  - Nothing a player has moves: Meadow pets keep their place, and decor keeps its slots.
  - Feed all is untouched (Yard pets only).
  - No medal or title becomes unearnable: the scored games stay, and festival steps count the same.
  - No network.
- **Consistency:** the names used across tasks are `AreaKey`, `Area`, `Gate`, `AREAS`, `gateAt`, `arrivalFrom`, `MEADOW_BUSHES`, `STALL_THING`, `TREE_THINGS`, `area`, `goToArea`, `applyIntent`, `treeReadyAt`, `shakeTree`, `orchardDrops`, `ORCHARD_DROPS`, `FestivalDetails`, `DecorSpotPicker`, `MeadowPetPanel`, `TripPetPanel`, `TreePanel`, `StallPanel`, `DecorPanel` and `DecorateList`.
