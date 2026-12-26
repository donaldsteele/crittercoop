# Soft Art Phase 1 (the world) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redraw everything the walkable world shows except pets, eggs and hats (ground, objects, decor, keeper, light, ambient motion) in the soft style of the approved mock-up, with no change in behaviour.

**Architecture:** Each picture is a canvas drawing function in `src/render/soft/`, taking its colours from one `SoftLook` per season. Drawings are painted once into off-screen pictures at the screen's density (cap 2) and blitted each frame; an area's ground is one picture per area and season. The existing entry points (`drawWorldFrame`, `thingSprites`, `drawThing`, `drawKeeper`, `drawDecor`) keep their signatures and switch to the soft drawings, so no screen has to change how it calls them.

**Tech Stack:** TypeScript, Preact, canvas 2D, vitest (jsdom, stub contexts), Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-25-critter-coop-soft-art-design.md`. Reference picture and its drawing code: `docs/superpowers/specs/assets/soft-art-yard-mockup.png` and `soft-art-yard-mockup.html`. Read both before any art task; the mock-up code is the starting point for shapes and colours, not a file to import.

**Branch:** work on `art/soft-p1-world`, cut from `art/soft` (itself cut from `next`). The phase ends in a PR into `art/soft`. Nothing merges to `next` in this phase.

## Global Constraints

- No new gameplay, no map changes, no copy changes, no new save fields. Maps, the walk grid, tap boxes, where the keeper stands, draw order by feet, and all screen-reader text stay as they are.
- Frozen formats and fixtures are not touched. No file under `tests/fixtures/` changes.
- No game engine or drawing library; no AI-generated images; no network calls; nothing fetched at run time.
- Style: soft, rounded shapes; no black outlines (edges are a darker shade of the shape's own colour); a light side, a dark side and a highlight on every object; a soft ground shadow; one light source from the top left.
- All designs are our own: no creature, character, building, pattern or screen from any existing game is copied.
- Drawings are deterministic: scatter comes from a fixed seed (`rng(seed)`), never `Math.random()`.
- Positions snap to device pixels (multiples of `1 / density`).
- Density cap: `SOFT_DENSITY_MAX = 2`.
- A cached picture is never scaled when drawn: it is painted at the pixel size it will be blitted at. Callers that draw at another size or on a canvas of another density (decor icons, the keeper creator, the older side-on scene) get their own cached picture for that size.
- Reduced motion (the setting or the system preference): ambient motion is off and the scene is still.
- Colour is never the only signal: the "!" mark, a ripe bed, a bare tree and a ready bush differ in shape as well as colour.
- Speed is a hard gate: mean and 95th-percentile frame work at 4x CPU throttle must be no worse than the baseline recorded in Task 1.
- Size: the finished project may not grow the offline download by more than 10% over the Task 1 baseline. Record the size at the end of this phase.
- Tests of behaviour are not edited. A test that pins the old art (sheet sizes, key lists, exact `drawImage` calls of a sprite sheet) may be replaced by its soft-art equivalent, and each such edit is listed in the task report. Before touching any test under `tests/compat/` or any save/share-code test, stop and report: none should depend on drawn pixels.
- Pets, eggs and hats stay pixel art in this phase. They must still draw crisp: any pixel-art draw inside a smooth canvas sets `imageSmoothingEnabled = false` for itself and restores it.
- Python is unavailable; use node. Commits end with the attribution lines in the implementer contract.

## Review Focus

1. **A phone whose screen is taller or wider than an area.** The view reaches past the map; the player expects grass out there, not a blank band or a hard edge where the ground picture ends. (Task 2 test.)
2. **Seasons off, and each of the four seasons, in each of the three areas.** Every one must paint; winter has no flowers; "off" equals summer. (Task 2 and Task 3 tests.)
3. **A save with an out-of-range keeper option or decor id** (older or hand-edited saves). The keeper draws as option 0 and an unknown decor id draws nothing, as today, without throwing. (Task 4 and Task 5 tests.)
4. **A browser that gives no 2D context for an off-screen canvas, or drops it** (memory pressure on old phones). The world must still draw by painting directly, never throw. (Task 1 test.)
5. **Reduced motion turned on while the world is open.** Motion stops on the next frame and nothing is left half-drifted across the screen. (Task 6 test.)

---

### Task 1: Foundations, baselines and the smooth canvas

**Files:**
- Create: `src/render/soft/softKit.ts`, `src/render/soft/softKit.test.ts`
- Create: `src/render/soft/softCache.ts`, `src/render/soft/softCache.test.ts`
- Create: `src/test/recordingCtx.ts` (test helper)
- Create: `scripts/perf-world.mjs`, `scripts/size-report.mjs`
- Create: `docs/superpowers/specs/assets/soft-art-measures.md`
- Modify: `src/ui/components/PixelCanvas.tsx`, its test, `src/ui/theme.css`
- Modify: `package.json` (scripts `perf:world`, `size`)

**Interfaces:**
- Produces:
  - `rng(seed: number): () => number` (mulberry32; same seed, same sequence).
  - `shade(hex: string, amount: number): string` (`amount` from -1 to 1: toward black below 0, toward white above; returns `#rrggbb`).
  - `interface SoftLook { grass: readonly [string, string, string]; blade: readonly [string, string]; path: readonly [string, string, string]; cliff: readonly [string, string, string]; bankTop: readonly [string, string]; water: readonly [string, string, string]; shore: string; fence: readonly [string, string]; wood: readonly [string, string, string]; leaf: readonly [string, string, string, string]; flowers: readonly string[]; shadow: string; glow: string; touch: 'none' | 'blossom' | 'leaves' | 'snow' }` (tuples run dark to light except `grass`, which runs top-left to bottom-right).
  - `softLook(season?: SeasonKey): SoftLook` (undefined is summer). Summer's values come from the mock-up. Winter's `flowers` is empty.
  - `SOFT_DENSITY_MAX = 2`; `softDensity(): number` (clamp of `devicePixelRatio || 1` to 1..2).
  - `picture(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, density?: number): HTMLCanvasElement | undefined` (`w`, `h` in world px; `g` arrives scaled by density with smoothing on; cached by `key` and density; `undefined` when no 2D context is available).
  - `drawPicture(ctx: CanvasRenderingContext2D, key: string, w: number, h: number, x: number, y: number, paint: (g: CanvasRenderingContext2D) => void): void` (blits the cached picture at `(x, y)` snapped to `1 / density`; with no picture, translates and calls `paint(ctx)` directly).
  - `clearPictures(prefix?: string): void`, `pictureCount(): number`. The cache is bounded; the bound and eviction order are the implementer's choice.
  - `setCanvasFactory(make: ((w: number, h: number) => HTMLCanvasElement | undefined) | undefined): void` (tests only).
  - `recordingCtx(): { ctx: CanvasRenderingContext2D; ops: unknown[][]; bounds(): { x0: number; y0: number; x1: number; y1: number } | null }` in `src/test/recordingCtx.ts`: records every call, tracks the current transform through `translate`/`scale`/`save`/`restore`/`setTransform`, and reports the bounding box of every filled or stroked path, `fillRect` and `drawImage` in the outermost coordinates. Gradients return stub objects.
  - `PixelCanvas` props `density?: number` (default `CANVAS_DENSITY`) and `smooth?: boolean` (default false). With `smooth`, the canvas gets the class `soft-canvas` (CSS `image-rendering: auto`) and each paint starts with `imageSmoothingEnabled = true`. `onTap`/`onPointer` points stay in canvas pixels whatever the density.

- [ ] **Step 1: Write `scripts/perf-world.mjs` and `scripts/size-report.mjs`, and record the baseline before changing any app code.**
  - `perf-world.mjs`: builds nothing itself; expects `npm run preview` on port 4173 (start it as the e2e config does). With Playwright chromium at 360×740: onboard, restore `tests/fixtures/backup.m21.json` from Settings (as `e2e/areas.spec.ts` does), open `#/`, set `Emulation.setCPUThrottlingRate` to 4 over CDP, and for 10 s measure the time spent inside each `requestAnimationFrame` callback using a wrapper installed with `page.addInitScript` (no app code involved). Print JSON `{ frames, meanMs, p95Ms }` for each of the Yard, the Meadow and the Orchard (switch with Places, Go to).
  - `size-report.mjs`: after `npm run build`, sums the bytes of every file under `dist/` matching the service worker's `globPatterns` in `vite.config.ts` (`**/*.{js,css,html,png,woff2,svg}`), and the gzip total of the same files. Prints JSON `{ bytes, gzipBytes, files }`.
  - Run both on the untouched branch and write the numbers to `docs/superpowers/specs/assets/soft-art-measures.md` under a "Baseline (pixel art, v0.21.0)" heading, with the commit hash and the machine's CPU model.
- [ ] **Step 2: Write failing tests** in `softKit.test.ts` and `softCache.test.ts`:
  - `rng(7)` called five times twice gives the same five numbers, all in [0, 1); `rng(8)` differs.
  - `shade('#808080', 0)` is `'#808080'`; `shade('#808080', 1)` is `'#ffffff'`; `shade('#808080', -1)` is `'#000000'`.
  - `softLook(undefined)` deep-equals `softLook('summer')`; the four seasons give four different `grass` tuples; `softLook('winter').flowers` has length 0 and `touch` is `'snow'`; `softLook('spring').touch` is `'blossom'`; `softLook('autumn').touch` is `'leaves'`.
  - `picture('a', 10, 10, paint)` with a stub factory calls `paint` once; a second call with the same key calls it zero more times and returns the same canvas; at density 2 the canvas is 20×20.
  - With `setCanvasFactory(() => undefined)`, `picture` returns `undefined`, and `drawPicture` calls `paint` with the caller's context (Review Focus 4).
  - `drawPicture` at density 2 and `x = 10.3` blits at `10.5`.
  - Filling the cache far past its bound keeps `pictureCount()` at or under the bound and still returns pictures.
  - `PixelCanvas` with `density={1.5}` and `width={100}` has a backing width of 150, and with `smooth` has class `soft-canvas`; without either prop, behaviour is unchanged (existing tests untouched).
- [ ] **Step 3: Run them and see them fail.** `npx vitest run src/render/soft src/ui/components/PixelCanvas` — FAIL, modules not found.
- [ ] **Step 4: Implement** the modules, the helper and the `PixelCanvas` props.
- [ ] **Step 5: Run** `npx tsc --noEmit && npx vitest run` — all pass.
- [ ] **Step 6: Commit** `feat(render): soft art kit, picture cache, smooth canvas, and speed and size baselines`.

---

### Task 2: The ground, the light, and the speed gate

**Files:**
- Create: `src/render/soft/softGround.ts`, `src/render/soft/softGround.test.ts`
- Create: `src/render/soft/softLight.ts`, `src/render/soft/softLight.test.ts`
- Create: `scripts/soft-stills.mjs`
- Modify: `src/render/worldScene.ts` (`drawWorldFrame`, `drawYardTiles`), `src/render/worldScene.test.ts`
- Modify: `src/ui/world/WorldScreen.tsx` (canvas `density`, `smooth`, camera snap, light)
- Modify: `docs/superpowers/specs/assets/soft-art-measures.md`

**Interfaces:**
- Consumes: Task 1's `softLook`, `rng`, `shade`, `picture`, `drawPicture`, `softDensity`, `recordingCtx`.
- Produces:
  - `pathBlobs(area: Area): Pt[][]` — one closed polygon per connected run of path tiles (legend art `'path'`), smoothed so no tile corner shows.
  - `waterBlobs(area: Area): Pt[][]` — one closed polygon per connected group of `'water'` and `'water-edge'` tiles, with an organic outline.
  - `inPolygon(p: Pt, poly: readonly Pt[]): boolean`.
  - `paintGround(g: CanvasRenderingContext2D, area: Area, look: SoftLook): void` — the whole area at world scale, origin at the area's top-left: grass with mottling and blades; tufts and flower patches at their tiles (no flowers when `look.flowers` is empty); the path; the terrace over `'bank'` rows with a cliff along the `'bank-edge'` row and a shadow at its foot; ponds with shore, depth, highlights, lily pads and reeds; picket fences along `'fence-h'` and `'fence-v'` tiles; and at each `'gate'` run, two posts and an open gate leaf with the gap left clear.
  - `drawGround(ctx: CanvasRenderingContext2D, cam: Pt, view: View, season: SeasonKey | undefined, area: Area): void` — fills whatever part of the view lies outside the area with the season's grass (a repeating seamless grass patch, itself a cached picture), then blits the area's cached ground picture (key includes the area key and the season).
  - `drawLight(ctx: CanvasRenderingContext2D, view: View, season: SeasonKey | undefined): void` — the warm glow and soft vignette, in screen space, from one cached picture per view size and season.
  - `drawWorldFrame(ctx, cam, view, season, sprites, area)` keeps its signature: `drawGround`, then the sprites by feet, then `drawLight`. `drawYardTiles` is removed.
  - The world canvas passes `density={softDensity()}` and `smooth`, and the camera it draws with is snapped to `1 / softDensity()`.
  - `scripts/soft-stills.mjs <out-dir>`: starts `vite` on a free port, opens the dev gallery (`#/dev/sprites`) and the world, and saves PNG stills named by area and season into `<out-dir>`. In this task it saves the three areas in the four seasons plus seasons off, ground only is acceptable where things are not yet soft. Later tasks add to it.

- [ ] **Step 1: Write failing tests.**
  - For each of `AREAS.yard`, `AREAS.meadow`, `AREAS.orchard`: every `'path'` tile's centre is inside some `pathBlobs` polygon; every `'water'` and `'water-edge'` tile's centre is inside some `waterBlobs` polygon; no tile whose legend entry is `open: true` and whose art is not `'path'` has its centre inside a `waterBlobs` polygon; no gate tile's centre is inside a water polygon.
  - `paintGround` on a `recordingCtx` for each area and each of `[undefined, 'spring', 'summer', 'autumn', 'winter']` records at least one fill, and its `bounds()` lie within the area's pixel size grown by 16 px on each side (Review Focus 2).
  - `paintGround` twice with the same inputs records identical `ops` (deterministic).
  - With `softLook('winter')`, no recorded fill colour is one of `softLook('summer').flowers`.
  - `drawGround` with a 360×900 view at camera `{ x: 0, y: -100 }` on the Yard (576 px tall): the recorded draws cover the whole view rectangle, top band and bottom band included (Review Focus 1).
  - `drawWorldFrame` calls, in order: ground, each sprite sorted by `feet` (ties keep list order), light. Replace the old `drawYardTiles` tile-count tests in `worldScene.test.ts` with this one; keep every other test in that file passing unedited.
  - `drawLight` records nothing outside `0..view.w × 0..view.h`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Start from the mock-up's `ground`, `terrace`, `path`, `pond`, `fenceH`, `fenceV` and `gate` code, generalised from the Yard's fixed coordinates to any area's `rows` and `legend`, with colours from `SoftLook`. Seasons: spring adds blossom-coloured flowers, autumn warm grass and scattered leaves on the ground, winter snow-toned ground with a frozen sheen on the pond and no flowers.
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run` — all pass.
- [ ] **Step 5: Look at it.** Run `node scripts/soft-stills.mjs .superpowers/art-stills/task-2` and open every still. The summer Yard ground must match the mock-up's ground; no tile grid may be visible in any still; no seam where the area meets the grass beyond it. Fix what is wrong and re-run.
- [ ] **Step 6: The speed gate.** `npm run build`, start the preview, run `npm run perf:world`, and add the numbers to `soft-art-measures.md` under "Task 2 (soft ground and light)". If mean or p95 is worse than the baseline in any area, apply the fallbacks in order and re-measure after each: (1) bake the glow into the ground picture and make `drawLight` a plain `source-over` vignette; (2) drop `drawLight` to nothing; (3) lower `SOFT_DENSITY_MAX` to 1.5. Record which fallback, if any, was needed. If all three fail, stop and report BLOCKED with the numbers.
- [ ] **Step 7: Commit** `feat(world): soft ground and light for all three areas and seasons`.

---

### Task 3: The objects

**Files:**
- Create: `src/render/soft/softThings.ts`, `src/render/soft/softThings.test.ts`
- Modify: `src/render/worldArt.ts`, `src/render/worldArt.test.ts`
- Modify: `src/render/worldScene.ts` (`thingSprites`, `decorSpotSprites`), `src/render/worldScene.test.ts`
- Modify: `src/ui/world/WorldScreen.tsx` (note markers, the "!" mark, bobber, ball)
- Modify: `scripts/soft-stills.mjs`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:
  - `type SoftThing = 'house' | 'tree' | 'bush' | 'bush-bare' | 'nest' | 'board' | 'bed-empty' | 'bed-dry' | 'bed-growing' | 'bed-ripe' | 'pot' | 'toybox' | 'bobber' | 'ball' | 'fruit-tree' | 'fruit-tree-bare' | 'stall' | 'decor-spot' | 'alert' | 'note'`; `SOFT_THINGS: readonly SoftThing[]`.
  - `THING_BOX: Readonly<Record<SoftThing, { w: number; h: number; foot: number }>>` — the picture's size in world px and how far above its bottom edge the feet line sits (room for the ground shadow).
  - `drawSoftThing(ctx: CanvasRenderingContext2D, art: SoftThing, cx: number, feetY: number, season?: SeasonKey): void` — blits the cached picture with its feet-centre at `(cx, feetY)`.
  - `drawThing(ctx, art: ThingArt, x, y)` in `worldArt.ts` keeps its signature (a 64 px cell with top-left `(x, y)`) and forwards to `drawSoftThing` at `(x + 32, y + 64)`; `'house-l'` draws the whole house centred on the cell's right edge and `'house-r'` draws nothing. `preloadWorldArt()` stays, resolving at once. `drawTile` stays as a function that draws nothing (old marketing pages import it). `TILE_ART`, `THING_ART` and the two sheet loads are removed from the game's code path.
  - `thingSprites(things, cam, eggs, tMs, state)` keeps its signature and its feet values; it draws through `drawSoftThing`. Eggs in the nest keep their positions and stay pixel art, drawn crisp.
  - `WorldScreen` draws note markers with `drawSoftThing(..., 'note', ...)` and the "!" with `'alert'`, at the positions they have today.
- Size limits, so nothing covers what it should not: a one-tile thing's picture is at most 48 px wide; `tree` and `fruit-tree` crowns at most 72 px wide and 96 px tall; `house` at most 150 px wide; `bobber` and `ball` at most 12 px; `decor-spot` at most 24 px; `alert` at most 16 px; `note` at most 32 px.

- [ ] **Step 1: Write failing tests.**
  - Every `SoftThing`, in each of the five season inputs, paints at least one fill, and its recorded bounds lie inside its `THING_BOX` (Review Focus 2).
  - Each size limit above holds for `THING_BOX`.
  - Pairs that must differ by shape, not only colour, record different path geometry (compare ops with colours stripped): `bush` vs `bush-bare`; `fruit-tree` vs `fruit-tree-bare`; `bed-empty` vs `bed-dry` vs `bed-growing` vs `bed-ripe`.
  - `drawThing(ctx, 'tree', 100, 200)` blits the tree with feet-centre `(132, 264)`; `'house-r'` records nothing.
  - `thingSprites` for `YARD_THINGS`: the same `feet` values as before; the house is one draw; the pond's sprite draws nothing; a nest with 5 incubating eggs draws 4 eggs. Replace only the assertions that named `house-l`/`house-r` sheet draws.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Start from the mock-up's `tree`, `bush`, `house`, `nest`, `board`, `pot`, `toybox` and `bed` code. New from scratch in the same manner: the fruit tree (round fruit among the leaves; bare has leaves and no fruit, and a few leaves on the ground), the festival stall (striped awning, counter, bunting), the decor spot (a flat ring of pebbles), the "!" (a speech-bubble shape with the mark inside, so it reads without colour), the note marker (a folded letter), the bobber and the ball. Seasons: tree and bush leaves take `look.leaf`; spring crowns carry blossom; autumn crowns are warm; winter crowns and roofs carry snow.
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run` — all pass.
- [ ] **Step 5: Look at it.** Extend `soft-stills.mjs` to save each area with its things in every season, plus one sheet of every `SoftThing` on a plain background. Open every still. Check against the mock-up; check nothing hides a neighbouring thing or the path; check each state pair is distinguishable in a greyscale copy of the sheet.
- [ ] **Step 6: Re-run the speed measure** and add it to `soft-art-measures.md` under "Task 3". It must still pass the gate.
- [ ] **Step 7: Commit** `feat(world): soft objects for the Yard, the Meadow and the Orchard`.

---

### Task 4: The keeper

**Files:**
- Create: `src/render/soft/softKeeper.ts`, `src/render/soft/softKeeper.test.ts`
- Modify: `src/render/keeperArt.ts`, `src/render/keeperArt.test.ts`
- Modify: `src/ui/components/KeeperCreator.tsx` (canvas `smooth` only, if it needs it)
- Modify: `scripts/soft-stills.mjs`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `drawKeeper(ctx, look: KeeperLook, x, y, p, facing: Facing, frame: 0 | 1 | 2)` keeps its signature and its box (`KEEPER_BLOCKS · p` px square, top-left at `(x, y)`, feet on the box's bottom edge). `frame` 0 stands; 1 and 2 are the two steps. `'left'` is `'right'` mirrored. `preloadKeeperArt()` stays, resolving at once.
  - `SKIN_HEX`, `SKIN_SHADE_HEX`, `HAIR_COLORS`, `SHIRT_COLORS`, `KEEPER_BLOCKS` and `KEEPER_HEAD_DY` keep their names and values where other modules import them.
  - The keeper is drawn as in the mock-up: big round head, cheek blush, eye highlights, hair built from soft clumps, a ground shadow. The four hairstyles (`short`, `long`, `curly`, `tied`) are four distinct silhouettes from the front, back and side.

- [ ] **Step 1: Write failing tests.**
  - For every skin (4) × hairstyle (4) × hair colour × shirt (6) × facing (4) × frame (3): at least one fill, bounds inside the box.
  - The four hairstyles record different path geometry for the same facing.
  - `facing: 'left'` is the mirror of `'right'`: bounds reflect about the box's centre line.
  - `drawKeeper` with `look = { skin: 9, hair: 9, hairColor: 9, shirt: 9 }` records exactly what option 0 everywhere records, and does not throw (Review Focus 3).
  - Frames 1 and 2 differ from frame 0 and from each other.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run` — all pass. The existing `KeeperCreator` tests pass unedited.
- [ ] **Step 5: Look at it.** Extend `soft-stills.mjs` with a keeper sheet: every hairstyle and colour, every skin and shirt, three facings, three frames. Open it. Check the walk reads as walking when frames are flipped through, and the keeper creator at 360 px.
- [ ] **Step 6: Commit** `feat(world): soft keeper`.

---

### Task 5: The decor

**Files:**
- Create: `src/render/soft/softDecor.ts`, `src/render/soft/softDecor.test.ts`
- Modify: `src/render/decorArt.ts`, `src/render/decorArt.test.ts`
- Modify: `src/ui/theme.css` (`.decor-icon` loses `image-rendering: pixelated`), and the `PixelCanvas` uses in `TitlesTab.tsx`, `DecorSpotPicker.tsx`, `FestivalDetails.tsx` (`smooth`)
- Modify: `scripts/soft-stills.mjs`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `drawDecor(ctx, decorId: number, x, y, p, size = 12 * p)` keeps its signature: the piece fills a `size` square with top-left `(x, y)`, its base on the square's bottom edge. An id not in `DECOR` draws nothing. `preloadDecorArt()` stays, resolving at once. `drawBackDecor`, `groundDecor`, `slotFeet`, `slotSize`, `slotBox`, `DECOR_SLOTS` and `DECOR_CELL` keep their behaviour.
  - One drawing per piece in `DECOR` (ids 1 to 20: flower pot, little fence, hay bale, mushroom stool, lantern post, kite, pond rock, birdbath, tulip patch, paddling pool, pumpkin, snowman, picnic rug, trophy stand, pennant string, star lamp, cosy cushion, toy ball pile, garden bench, bunny-ear bush), each recognisable as the thing its name says at 24 CSS px.

- [ ] **Step 1: Write failing tests.**
  - Every id in `DECOR` paints at least one fill with bounds inside its square, at `p = 1` (12 px) and at `p = 2` with `size = 36`.
  - All 20 pieces record pairwise different path geometry.
  - `drawDecor(ctx, 999, 0, 0, 2)` records nothing and does not throw (Review Focus 3).
  - `decorSprites` for a placement at slot 0 (`'back'`) draws at size `18 · WORLD_P` and at slot 2 at `12 · WORLD_P`, with the feet values it has today (existing assertions, unedited).
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run` — all pass.
- [ ] **Step 5: Look at it.** Extend `soft-stills.mjs` with a decor sheet at 24 px and at 72 px, and a Yard still with all ten spots filled. Open them. Every piece must be nameable from its 24 px icon.
- [ ] **Step 6: Commit** `feat(world): soft decor`.

---

### Task 6: Ambient motion

**Files:**
- Create: `src/render/soft/softAmbient.ts`, `src/render/soft/softAmbient.test.ts`
- Modify: `src/render/worldScene.ts`, `src/ui/world/WorldScreen.tsx`

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces:
  - `ambientSprites(area: Area, cam: Pt, tMs: number, season: SeasonKey | undefined, moving: boolean): WorldSprite[]` — things that drift and sort by feet: butterflies (spring and summer), falling petals (`'blossom'`), falling leaves (`'leaves'`), snowflakes (`'snow'`), and smoke from the house chimney and the cooking pot where the area has them. With `moving` false it returns an empty list.
  - `drawGroundMotion(ctx: CanvasRenderingContext2D, area: Area, cam: Pt, tMs: number, season: SeasonKey | undefined, moving: boolean): void` — water shimmer over each pond and a gentle sway of the tufts, drawn after the ground and before the sprites. With `moving` false it draws nothing.
  - Tree and bush crowns sway by a small shear of their cached picture; `thingSprites` gains a last optional parameter `moving = false` for it.
  - `WorldScreen` passes `moving = !reduced`, where `reduced` is the value it already computes with `worldReduced(coop)`.
  - Motion is a pure function of `tMs`: no state is kept between frames, so turning it off leaves nothing behind.

- [ ] **Step 1: Write failing tests.**
  - `ambientSprites(AREAS.yard, cam, 5000, 'summer', false)` is `[]`, and `drawGroundMotion(..., false)` records nothing (Review Focus 5).
  - With `moving` true: summer has butterflies and no snow; winter has snowflakes and no butterflies; the Yard has smoke and the Orchard has none.
  - The same `tMs` gives identical ops twice; `tMs` 0 and 500 give different positions.
  - Every drifting sprite's bounds stay inside the area's pixel box grown by 32 px for `tMs` in `0, 1000, …, 60000`.
  - `thingSprites(..., moving = false)` records exactly what it recorded before this task.
  - No function in `softAmbient.ts` calls `picture` with a key that includes `tMs` (the cache must not grow with time): after drawing 200 different `tMs`, `pictureCount()` is unchanged from after the first.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Keep it gentle: sway of a pixel or two, a butterfly crossing the view in ten seconds or more.
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run` — all pass.
- [ ] **Step 5: Look at it.** Open the world in the dev server at 360×740 in each season and watch for 20 s: nothing jitters, nothing pops in or out. Turn on reduced motion in Settings and confirm the scene is still on the next frame.
- [ ] **Step 6: Re-run the speed measure** and add it to `soft-art-measures.md` under "Task 6". If it fails the gate, cut motion in this order until it passes: crown sway, tuft sway, drifting sprites down to half, water shimmer. Record what was cut.
- [ ] **Step 7: Commit** `feat(world): ambient motion, off under reduced motion`.

---

### Task 7: The gallery, the old sheets, and the phase checks

**Files:**
- Modify: `src/ui/dev/SpriteGallery.tsx`
- Delete: `public/sprites/tiles.png`, `world.png`, `keeper.png`, `keeper-hair.png`, `decor.png`; `art/sprites/tiles.txt`, `world.txt`, `keeper.txt`, `keeper-hair.txt`, `decor.txt`
- Modify: `scripts/build-sprites.mjs` (drop those five sheets and their colour tables), `src/render/art.test.ts` and any test that pins those sheets
- Modify: `e2e/*.spec.ts` only where a test reads a pixel or a sheet (list each edit)
- Modify: `docs/superpowers/specs/assets/soft-art-measures.md`

**Interfaces:**
- Consumes: everything above.
- Produces: a "Soft art: the world" section at the top of the dev gallery (`#/dev/sprites`) with: each area as a still in each season and with seasons off; every `SoftThing` in every season; the keeper sheet; the decor sheet at 24 px and 72 px; and a moving preview of each area. The pixel-art sections for pets, eggs, hats and the rest stay.

- [ ] **Step 1: Build the gallery section** and point `soft-stills.mjs` at it for its sheets.
- [ ] **Step 2: Remove the five sheets**, their text sources, their entries in `build-sprites.mjs` (`SPECIAL.tiles`, `SPECIAL.world`, `SPECIAL.keeper`, `SPECIAL['keeper-hair']`, `SPECIAL.decor`, `WORLD_COLORS`, `DECOR_COLORS` if nothing else uses them), and the tests that pin them. Run `npm run sprites` and confirm `git status` shows no other sheet changed.
- [ ] **Step 3: Confirm nothing loads them.** `grep -rn "tiles.png\|world.png\|keeper.png\|keeper-hair.png\|decor.png" src scripts e2e` returns nothing.
- [ ] **Step 4: Run everything.** `npx tsc --noEmit && npx vitest run && npm run build && npx playwright test && bash scripts/compat-v010.sh`. All pass. The files under `marketing/` are compiled by `tsc`; they must still compile (the kept `drawTile`, `drawThing` and `preload…` exports are for them).
- [ ] **Step 5: Final measures.** Run `npm run perf:world` and `npm run size`; add both to `soft-art-measures.md` under "End of phase 1", with the difference from the baseline in percent. The speed gate must pass.
- [ ] **Step 6: Final stills.** `node scripts/soft-stills.mjs .superpowers/art-stills/phase-1` and open every one.
- [ ] **Step 7: Commit** `feat(dev): soft art gallery; remove the world's pixel sheets`.

---

## Notes for whoever runs this plan

- After Task 3, send the owner the stills of the Meadow, the Orchard and the other seasons (the spec's one check-in), then carry on; fold any feedback into the remaining tasks.
- Pets, eggs and hats will look out of place in the world at the end of this phase. That is expected on `art/soft` and is phase 2's job.
- Old marketing pages (`marketing/v0.19.0` to `v0.21.0`) compile but no longer redraw their cards as they were; the cards themselves are committed PNGs.
