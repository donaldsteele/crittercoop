# Soft art phase 3: everything else — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nothing in the game is pixel art any more: the icons, mini-game art, spar arena, side-on scenes, menus, font and app icon are all in the soft style, and the last sprite sheets and the pixel font are gone.

**Architecture:** The remaining sheet-drawn sprites (`overlays.png`, `spar.png`, `arena.png`, `expedition.png`, `games.png`) become drawing functions in `src/render/soft/`, cached with `picture()` like the things, pets and hats of phases 1 and 2. The existing draw functions (`drawOverlay`, `drawSparIcon`, `drawArena`, `drawExpeditionIcon`, `drawGameSprite`, the `scenery.ts` functions, `drawFestivalDeco`) keep their signatures and forward to soft drawings, so callers and their coordinates do not move. The menus are restyled in `theme.css` only. The font is one bundled, subset, open-licence rounded font.

**Tech Stack:** TypeScript, Preact + signals, Canvas 2D, Vite, vitest (jsdom, stub contexts, `src/test/recordingCtx.ts`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-critter-coop-soft-art-design.md` ("Phase 3: everything else", and "How we know it is right").

**Branch:** `art/soft-p3-rest`, cut from `art/soft` after phase 2 is merged. Ends in a PR into `art/soft`. Nothing goes to `next`.

## Global Constraints

1. Style: the phase 1 and 2 rules. Soft rounded shapes; no black outlines (edges are a darker shade of the shape's own colour, `shade()`); a light side, a dark side and a highlight; light from the top left; bright, friendly, slightly pastel colours. The references are `docs/superpowers/specs/assets/soft-art-yard-mockup.png`, the world (`softThings.ts`, `softGround.ts`), the pets (`softPet.ts`) and the hats (`softHats.ts`). Read two of them before drawing.
2. All designs are our own. No character, icon, building, pattern or screen from any existing game is copied.
3. Redrawn by hand, not traced: no code reads the old sheets' pixels to make the new art. Look at the old sprite (zoomed) before drawing its replacement, so it still says the same thing (a berry is a berry; Pounce, Guard and Trick stay distinct).
4. Colour is never the only signal: the six Match faces, the three spar moves, hit and crit, a green and a ripe berry, and a full and an empty heart differ by shape as well as colour.
5. No new gameplay, no map changes, no copy changes, no new save fields. Sizes, positions, hit boxes, tap boxes, timings, game rules, screen-reader text, roles and labels do not change. Every existing draw function keeps its signature and every caller keeps its coordinates. A sprite keeps its box (8 or 16 layout px × scale); its art stays inside the box.
6. A cached picture is never scaled when drawn: it is painted at (drawn size × the context's current scale × the canvas density), in whole device pixels, and blitted at its own size, as `drawSoftThing` and `drawSoftPet` do. Canvases that draw soft art are `soft` PixelCanvases.
7. Deterministic: no `Math.random`; scatter uses `rng(seed)`.
8. The picture cache's budget (`SOFT_CACHE_BYTES`) and count cap hold.
9. Reduced motion: with the setting on, scenes are still, exactly as now.
10. Seasons, festivals and "seasons off" keep showing wherever they show now (the sitter's Scene, postcards).
11. Offline first: no network calls; no font or image fetched at run time; everything ships in the app.
12. Frozen: `tests/fixtures/`, `tests/compat/`, saves, backups, share, spar and transfer codes, `content-ids.v1.json`, and `src/data` ids and keys are untouched.
13. Tests of behaviour are not edited. A test that pins a sheet, a pixel, a `drawImage` source rectangle, the old font's name or a notched corner may be replaced by a soft-art test of the same behaviour, or retired with what it describes; every such change is listed in the task report.
14. Speed gate: `npm run perf:world` (DPR 1 and 2) no worse than the baseline in `docs/superpowers/specs/assets/soft-art-measures.md`, `longFrames` 0, `enterMaxMs` under 50; `npm run perf:pets` shows no long task over 50 ms. A mini-game, a spar or the sitter's Scene must not show a long frame when its art first appears.
15. Size: record `npm run size` (raw and gzip) after every task. The project's limit is the spec's: the finished download may be at most 10% over the original 845,588 bytes, that is **930,146 bytes raw**. It stood at 879,116 at the end of phase 2.
16. Text sizes do not change: every `font-size` in `theme.css` keeps its value, and the Big text setting (`--text-scale`) keeps working.
17. CSS class names are not renamed (`pixel-btn`, `pixel-input`, `notch` and so on stay as names, whatever they look like), so no screen's markup or test selectors churn.
18. Every task shoots stills of what it changed at DPR 2 and 3 into `.superpowers/art-stills/phase-3/task-N/`, **reads each one zoomed, edges included**, and lists every defect it saw in its report. "None" is only written after looking.

## Review Focus

1. **Big text at a narrow width** (Big text on, 320 CSS px wide): with the new font no button label, tab, chip or heading is cut off or overlaps. Test: the existing `e2e/comfort.spec.ts` checks pass at 320 px with Big text on, extended to the Journal tabs, the nav bar and the pet page actions if they are not covered (Tasks 4 and 5).
2. **A name or note with characters outside the font's subset** (an emoji, an accented or non-Latin pet or coop name, typed by a player or arriving in a share code): it shows in the fallback font, never as boxes for the whole line, and never triggers a network fetch. Test: Task 4.
3. **First launch offline and an update from v0.21.0**: the font, icons and every picture are there with no network; the service worker drops the old sheets and font files. Test: `e2e/offline.spec.ts` updated for the new font (Task 4); the update check in Task 7.
4. **A sprite drawn under a transform or alpha** (the Scene's `scale(2)`, postcards, SparFight's mirror and shake, Hop's hit flash): crisp, placed where the old one was, mirrored correctly. Test: a recording context with a scale gets a blit whose destination size equals the picture's backing size ÷ density ÷ scale (Tasks 1 and 2).
5. **Every season × festival on the side-on scenes** (4 seasons and seasons off × 8 festivals and none; reduced motion on and off): each draws, differs from its neighbours, and holds still with reduced motion. Test: Task 3.

---

### Task 1: Small soft icons (overlays, spar icons, trip and place icons)

**Files:**
- Create: `src/render/soft/softIcons.ts`, `src/render/soft/softIcons.test.ts`
- Modify: `src/render/overlays.ts`, `src/render/sparArt.ts` (icons only; the arena is Task 3), `src/render/expeditionArt.ts`, `src/ui/state.ts` (preloads), every canvas that draws these (`PetScreen.tsx`, `JournalScreen.tsx`, `QuestScreen.tsx`, `NoteScreen.tsx`, `ReportCard.tsx`, `SparFight.tsx`, `sparParts.tsx`, `SparResultCard.tsx`, `Scene.tsx`, `petRenderer.ts`, `postcard.ts`), `scripts/build-sprites.mjs`, `src/ui/dev/SpriteGallery.tsx`
- Delete: `public/sprites/overlays.png`, `public/sprites/spar.png`, `public/sprites/expedition.png`; move `art/sprites/overlays.txt`, `spar.txt`, `expedition.txt` to `art/old/` (dev gallery only, as in phase 2)

**Interfaces:**
- Produces: `type SoftIcon = OverlayKey | SparIcon | ExpeditionIcon-prefixed keys` (the implementer picks collision-free key names; `note` exists in two sets); `paintSoftIcon(g, key, size)`; `drawSoftIcon(ctx, key, x, y, size, density?)`, which paints a `size`-square picture once and blits it unscaled with its top-left at (x, y). Task 2 adds its sprites to the same module's pattern in its own file and uses `drawSoftIcon`'s caching helper, so export the helper that does "cached square picture at the landed size" as `drawSquarePicture(ctx, cacheKey, x, y, size, paint, density?)`.
- `drawOverlay(ctx, key, x, y, scale)`, `drawSparIcon(ctx, icon, x, y, scale)` and `drawExpeditionIcon(ctx, icon, x, y, scale)` keep their signatures and forward (box 8 × scale, 8 × scale and 16 × scale). `preloadOverlays`, `preloadExpeditionArt` and the icon half of `preloadSparArt` go, with their callers.

- [ ] **Step 1: Failing tests** in `softIcons.test.ts`: every key paints something; stays inside its box (fill-stub context bounds); any two keys of a set give different pictures; `drawSoftIcon` under `scale(2)` blits at backing ÷ density ÷ 2 (Review Focus 4); an unknown key draws nothing and does not throw; heart, zzz, sparkle and note differ by outline, not only colour (compare their painted masks).
- [ ] **Step 2:** Run them; they fail (module missing).
- [ ] **Step 3:** Draw the 4 overlays, 8 spar icons (`pounce, guard, trick, flinch, hit, crit, ribbon, shield`) and 7 trip icons (`mossy-woods, crystal-caves, cloud-peaks, sunken-shore, note, signpost, old-orchard`). They are read at 8 to 16 layout px: bold single shapes, one highlight, no fine detail.
- [ ] **Step 4:** Forward the three draw functions; make their canvases soft; remove the three sheets, their preloads and their rows in `build-sprites.mjs`; keep the old grids viewable in the dev gallery beside the new icons.
- [ ] **Step 4b: Carried from the phase 2 final review** (small, same commit or one before it):
  - `softCache.ts`: the 256-picture count limit evicts oldest first, even pictures the current frame is using, and each canvas's animation-frame callback counts as its own frame. Phase 3 adds many small pictures. Protect pictures used in the current browser frame from the count limit (or raise the limit so that a screen of 300 stills plus the world does not repaint every frame), with a test: 300 distinct small pictures drawn in one frame are each painted once across three frames. Record `pictureCount()` in `scripts/perf-pets.mjs`'s output.
  - A test that an unknown form id and an unknown pattern id through `drawPet` and `drawPetStill` draw the fallback and do not throw.
  - Fold duplicates into the kit: `fillPath` (`softHats.ts`, `softPet.ts`); mossling's `chevron` and thistlehog's `fleck`; the repeated `BASE = 97.5` in slime and sunjelly (the default of `squashed`). Pet pictures must be pixel-identical before and after.
  - Stale comments about pixel hats: `worldScene.ts` ~113, `postcard.ts` ~14, `softHats.ts` ~15 (`HAT_COLORS`).
- [ ] **Step 5:** `npx tsc --noEmit && npx vitest run && npm run build && npx playwright test`; `npm run size`.
- [ ] **Step 6:** Stills (pet page with heart and zzz, a spar round with each move and a crit, the trip picker, a note, the report card) at DPR 2 and 3; read them; commit `feat(art): soft overlays, spar icons and trip icons`.

### Task 2: Mini-game art

**Files:**
- Create: `src/render/soft/softGameArt.ts`, `src/render/soft/softGameArt.test.ts`
- Modify: `src/render/gameArt.ts`, `src/ui/games/HopGame.tsx`, `SnackCatchGame.tsx`, `DanceGame.tsx`, `VisitorsGame.tsx`, `StackGame.tsx`, `CopyGame.tsx`, `MatchGame.tsx`, `BopGame.tsx`, `BerryPatchGame.tsx`, `ForageGame.tsx`, `PondGame.tsx`, `StirGame.tsx`, the Duo views, `src/ui/screens/PlayScreen.tsx`, `src/ui/state.ts`, `scripts/build-sprites.mjs`, `src/ui/dev/SpriteGallery.tsx`
- Delete: `public/sprites/games.png`; move `art/sprites/games.txt` to `art/old/`

**Interfaces:**
- Consumes: `drawSquarePicture` from Task 1.
- Produces: `paintSoftGameSprite(g, key: GameSprite, size)`; `drawGameSprite(ctx, key, x, y, scale)` keeps its signature (16 × scale box) and forwards; `faceSprite` unchanged; `preloadGameArt` goes with its callers. `drawGameField(ctx, kind: 'hop' | 'snack' | 'dance' | 'visitors' | 'stack' | 'copy', w, h, tMs, reducedMotion)` paints a game's backdrop (sky, ground, floor) in the soft style, cached per kind and size.

- [ ] **Step 1: Failing tests:** all 25 `GAME_SPRITES` paint, stay in their box and differ pairwise; the six Match faces differ by outline; `berry` and `berryGreen` differ by outline; transform test as in Task 1; each `drawGameField` kind paints the whole canvas, is deterministic, and is identical at two `tMs` values with reduced motion.
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Draw the 25 sprites (`berry, fish, honey, beetle, cake, puff, pebble, star, log, rock, card, heart, note, visitor, mole, bee, hole, bush, berryGreen, bobber, tuft, mushroom, thorn, stirPot, stirArrow`). Hop's log, the hearts and the Dance Off notes are the ones that clash most beside soft pets today: start there.
- [ ] **Step 4:** Replace each game's hand-painted backdrop (`fillRect` blocks in `HopGame`, `SnackCatchGame`, `DanceGame`, `VisitorsGame`, `StackGame`, `CopyGame`) with `drawGameField`, and any blocky shapes the games paint themselves (Stack's rocks, Copy's pads, Visitors' doors and so on) with rounded, shaded ones of the same size and position. Game logic files (`src/core/**`, `hop.ts`, `snackCatch.ts` and the like) are untouched.
- [ ] **Step 5:** Full checks as in Task 1 Step 5, plus a first-show measure of each canvas game at 4x throttle (no long frame over 50 ms; extend `scripts/perf-pets.mjs` with a `games` mode).
- [ ] **Step 6:** Stills of all 12 games mid-play, the Play screen and a Duo view at DPR 2 and 3; read them; commit `feat(art): soft mini-game art`.

### Task 3: Side-on scenes, festival decoration and the spar arena

**Files:**
- Create: `src/render/soft/softScene.ts`, `src/render/soft/softScene.test.ts`
- Modify: `src/render/scenery.ts`, `src/render/festivalArt.ts`, `src/render/sparArt.ts` (`drawArena` and props), `src/ui/components/Scene.tsx`, `src/render/postcard.ts`, `src/ui/layout.ts` (only for the edge-room item below), `scripts/build-sprites.mjs`, `src/ui/dev/SpriteGallery.tsx`
- Delete: `public/sprites/arena.png` (and the now empty `public/sprites/`); move `art/sprites/arena.txt` to `art/old/`

**Interfaces:**
- `drawSky`, `drawSun`, `drawClouds`, `drawHills`, `drawGround`, `drawSeasonSky`, `drawSeasonHills`, `yardLook`, `SEASON_LOOKS`, `drawFestivalDeco`, `FESTIVAL_LOOKS`, `DECO_FLOOR` and `drawArena` keep their signatures. Their `p` (block size) argument now only sets scale: nothing is drawn as blocks.
- Produces: `softBackdrop(w, h, groundY, look, density)`: the still part of a scene (sky gradient, sun, far hills, ground with mottling, tufts and flowers from a fixed seed) as one cached picture per size, season and density, so a frame is one blit plus the moving bits (clouds, season drift, festival sway, arena prop motion).

- [ ] **Step 1: Failing tests:** for 4 seasons and none × 8 festivals and none: the scene paints the full canvas, differs between any two seasons and any two festival looks, nothing of the decoration paints below `groundY - DECO_FLOOR`, and two frames are identical with reduced motion (Review Focus 5). The arena: each of the 6 props (`thunder, the-dark, water, loud-noises, bugs, ghosts`) and none paints, differs, and holds still with reduced motion. The static backdrop is painted once across 10 frames (count `picture` paints).
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Draw the scene in the phase 1 ground's palette (`softLook(season)`), the bunting and lanterns as cloth and paper shapes on a sagging line, and the arena: a soft mat, two rounded posts with sagging ropes, and the six props as soft drawings with the same motion kinds (`bob`, `shake`, `scuttle`, `drift`) and timings.
- [ ] **Step 4:** Edge room in the sitter's Scene (carried from phase 2): with a full coop an adult in an outer lane can paint its 2 px of reach onto the canvas edge. Give the outer lanes that room by insetting where the pets are drawn (lane art inset), without changing lane count, tap boxes or which pet is where; extend `StillCanvas.test.tsx`'s kind of check to the Scene with a full coop of chonky adults.
- [ ] **Step 5:** Full checks as in Task 1 Step 5; the Scene and a spar's first frame show no long frame at 4x throttle.
- [ ] **Step 6:** Stills: the sitter's Scene in each season with and without a festival, one and four pets; a postcard in each season; the arena with each prop; at DPR 2 and 3. Read them; commit `feat(art): soft side-on scenes, festival decoration and spar arena`.

### Task 4: The font

**Files:**
- Create: `src/assets/fonts/` (the subset `.woff2` files and the font's licence text), `scripts/build-font.mjs`, `src/ui/font.test.ts`
- Modify: `package.json` (drop `@fontsource/pixelify-sans`; the new font's package and a subsetter as dev dependencies), `src/main.tsx`, `src/ui/theme.css` (`font-family` and `@font-face` only), `src/render/postcard.ts`, `src/ui/screens/PostcardScreen.tsx`, `e2e/offline.spec.ts`, `docs/superpowers/specs/assets/soft-art-measures.md`

**Decisions:**
- The font is **Fredoka** (SIL Open Font License 1.1), weights 400 and 700 (if the family has no 700, use its heaviest, 600 or 700, and map `font-weight: 700` to it). If its licence or files cannot be obtained offline from npm (`@fontsource/fredoka` or `@fontsource-variable/fredoka`), use **Nunito** (OFL) the same way. Record which in the report.
- Shipped as `.woff2` only, declared by our own `@font-face` (with `font-display: block` so text never flashes in a fallback), subset by `scripts/build-font.mjs` to: Basic Latin (U+0020–007E), and every other character that appears in the game's own text (`src/**` strings, found by the script and listed in a committed `src/assets/fonts/charset.txt`). The subset files are committed; the script only regenerates them.
- Fallback stack after it: `ui-rounded, system-ui, sans-serif`.
- Canvas text (postcards) uses the same family and waits for it to load, as now.

- [ ] **Step 1: Failing tests** in `font.test.ts`: every character used in the game's copy (`src/data/**` strings and the UI's literal text, collected the way the script does) is in `charset.txt`; `theme.css` names the new family first and no longer names Pixelify Sans anywhere in `src/`; the two font files exist and together are under 60 KB. Update `e2e/offline.spec.ts` to check the new family is loaded offline, and add: a pet named with an emoji and a non-Latin name renders (non-zero width, no request leaves the page) (Review Focus 2).
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Add the font, the script, the `@font-face`, and switch the family; remove the old font package and imports.
- [ ] **Step 4:** Walk every screen at 320, 360 and 412 CSS px wide with Big text off and on; fix overflow by layout (wrapping, gaps, `min-width: 0`), never by shrinking a font size (Constraint 16). Rules that existed only to tame the pixel font (`letter-spacing: 1px` on uppercase labels, `font-variant-ligatures: none`) may be retuned.
- [ ] **Step 5:** Full checks as in Task 1 Step 5 (`e2e/comfort.spec.ts` at 320 px with Big text on included: Review Focus 1); `npm run size`.
- [ ] **Step 6:** Stills of the Yard bar, pet page, Journal, Play, a spar, Settings and a postcard at 320 and 412 px, Big text off and on. Read them; commit `feat(ui): bundled rounded font`.

### Task 5: Menus: buttons, panels and the bar

**Files:**
- Modify: `src/ui/theme.css` (and component CSS if any lives elsewhere), `src/ui/components/BondHearts.tsx` only if its `♥` glyph is missing from the font (then draw it with the soft heart icon), `vite.config.ts` (`theme_color` and `background_color` only if the palette's background changes), `e2e/comfort.spec.ts` and `e2e/comfort-checks.ts` (extended, not loosened)
- Test: `src/ui/theme.test.ts` (create)

**Decisions:**
- `.notch` becomes a rounded corner (`border-radius`, no `clip-path`), so focus rings and shadows are no longer clipped. Buttons: rounded, a lighter top and a darker bottom edge of their own colour, a soft drop shadow, pressed state moves down 2 px and loses the shadow. Panels, cards, banners, toasts, inputs, chips, badges, meters (needs bars, bond, stats) and the bottom bar follow the same language. The palette variables keep their names and stay the game's 16 colours; soft tints may be added.
- The world's top bar and the in-world buttons match the rest.
- Focus stays visible: every focusable control shows a ring with at least 3:1 contrast against its surround. Tap targets stay at least 44 CSS px.
- `image-rendering: pixelated` stays only on the QR code.
- The spar result card: the winner's canvas hangs up to 16 CSS px past its box (room for the art's reach) and must not be cut by the panel's padding or corner. Check a chonky adult griffin and fox there.

- [ ] **Step 1: Failing tests** in `theme.test.ts` (reads the CSS text): no `clip-path: polygon` remains; `image-rendering: pixelated` appears only in the `.qr` rule; every `font-size` value present before the task is still present (compare against a list captured from the file at the task's start, committed in the test); `.pixel-btn` has a `border-radius` and a `:focus-visible` rule. Extend the comfort checks to the Journal tabs, nav bar and pet page actions at 320 px with Big text on (Review Focus 1).
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Restyle. Keep every class name and every element's size box (min-heights, paddings that tests or layout depend on); change only the look.
- [ ] **Step 4:** Full checks as in Task 1 Step 5.
- [ ] **Step 5:** Stills of every screen family (Onboarding, Yard with bar and a panel open, pet page, food and hat pickers, Play, a game result, Kitchen, Journal tabs, spar setup, fight and result, game night, share, move, Settings, a toast, a banner, a disabled button, a focused button) at 360 px, DPR 2 and 3. Read them for clipped rings, cramped text and leftover square corners; commit `feat(ui): soft menus, buttons, panels and bar`.

### Task 6: App icon, marketing helpers and the end of the pixel tools

**Files:**
- Create: `scripts/build-icons.mjs` (Playwright: renders the soft fox on the cream ground at 192, 512, maskable 512 with safe-zone padding, and 180, and writes `public/icons/*.png`)
- Modify: `public/icons/*.png` (regenerated and committed), `index.html` and `vite.config.ts` only if icon paths change (they should not), `marketing/shared.ts` and `marketing/README.md` (local files, not committed: see below), `package.json` (`sprites` script and `pngjs`, `@types/pngjs` removed if nothing else uses them), `src/render/sprites.ts`, `src/ui/components/PixelCanvas.tsx`, `src/render/soft/softCache.ts`
- Delete: `scripts/build-sprites.mjs`; move `art/sprites/icon.txt` to `art/old/` and remove the empty `art/sprites/`

**Decisions:**
- The icon is the red fox (adult, `idle0`, form 1) drawn by `drawSoftPet` at icon size on a soft cream-to-butter ground, centred, inside the maskable safe zone (the middle 80%). The icon files are build outputs committed to the repo; `npm run icons` regenerates them.
- `marketing/` is git-ignored except its images. `marketing/shared.ts` is updated in place so future cards use the soft art and the new font (`whenReady` no longer preloads sheets or the pixel font; `setupCanvas` backs the canvas for soft art), old release folders are left alone, and `marketing/v0.21.0/promo.ts` must still compile (`npx tsc --noEmit -p .` covers what the repo's tsconfig includes; say in the report whether marketing is in it). After editing, run `rsync -a marketing/ ~/crittercoop-marketing-backup/`.
- With no sheet left, `ART_SCALE`'s remaining uses are reviewed: a non-soft `PixelCanvas` path that nothing uses any more is removed; if the QR code or anything else still needs crisp pixels, it stays and the report says what uses it.

- [ ] **Step 1: Failing tests:** `public/sprites` does not exist in the build (`scripts/check-dist.mjs` gains the check: no `sprites/` directory and no `pixelify` file in `dist`); a unit test that no file under `src/` outside `src/ui/dev/` sets `imageSmoothingEnabled = false` or imports from `art/`.
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Write the icon script, regenerate the icons, look at each at its real size and in a round and a squircle mask.
- [ ] **Step 4:** Update the marketing helper; retire the sprite build script and what only it used.
- [ ] **Step 5:** Full checks as in Task 1 Step 5; the installed-app manifest check in `e2e/offline.spec.ts` (or wherever the manifest is asserted) still passes.
- [ ] **Step 6:** Stills of the four icons and a masked preview; commit `feat(art): soft app icon; retire the sprite tools`.

### Task 7: Gallery, whole-game sweep and final measures

**Files:**
- Modify: `src/ui/dev/SpriteGallery.tsx` (a "Phase 3" section: every icon, game sprite, game field, scene per season and festival, arena prop, old beside new where the old grid is kept), `docs/superpowers/specs/assets/soft-art-measures.md` ("End of phase 3"), `scripts/soft-stills.mjs` (a `tour` mode that visits every route and state below)
- Test: `e2e/no-pixel-art.spec.ts` (create)

- [ ] **Step 1: The sweep test** `e2e/no-pixel-art.spec.ts`: visits every route in the app's router with a seeded save that has pets, hats, a festival week and progress, and asserts on each: no `<canvas>` has computed `image-rendering: pixelated` or `crisp-edges` except inside `.qr`; no request for `/sprites/` or a `pixelify` file is made; the computed `font-family` of `body` starts with the new family.
- [ ] **Step 2: The tour:** stills of every route and its main states (list the routes from the router; include each mini-game mid-play, each Kitchen game, a trip out and back, a note, festival details, combine, family tree, game night host and join, a duo game, a bracket, live spar, share and adopt, gift, move send and receive, the sitter, postcards, settings, the update prompt, error boundary and the newer-save screen) at 360 px, DPR 2, into `.superpowers/art-stills/phase-3/tour/`. **Read every still** and list, per screen, anything still drawn as pixel art, any blocky hand-painted shape, any square notched corner, any clipped art, any text overflow. Fix what is found in the file that owns it; re-shoot.
- [ ] **Step 3: Measures,** recorded under "End of phase 3": `npm run size` raw and gzip against the 930,146 limit; `npm run perf:world` at DPR 1 and 2; `npm run perf:pets`; the games first-show measure; cache memory after the tour; the list of files the service worker stores, and that an install of v0.21.0 updated to this build drops the old sheets and font and opens offline.
- [ ] **Step 4: Everything in full:** `npx tsc --noEmit`, `npx vitest run`, `npm run build`, `npx playwright test`, `scripts/compat-v010.sh`.
- [ ] **Step 5:** Commit `feat(art): phase 3 gallery, whole-game sweep and final measures`.
