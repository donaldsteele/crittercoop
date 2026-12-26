# Soft art phase 2: the pets — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every pet, egg and hat in the game is drawn in the soft style, everywhere it appears, and the pet, egg and hat sprite sheets are gone.

**Architecture:** Each species is one drawing function built from shared parts (`softPet.ts`), taking the form's colours, a stage, a pose and a pattern. `drawPet`, `drawEgg`, `drawPetStill`, `drawSpeciesStill`, `drawSpeciesEgg`, `drawSilhouette`, `drawHat` and `drawHatIcon` keep their signatures and forward to cached soft pictures. A picture is made at the size it lands on the screen (drawn size × the context's scale × the canvas density) and blitted unscaled. Pet canvases get a backing store matched to their on-screen size.

**Tech Stack:** TypeScript, Preact + signals, Canvas 2D, Vite, vitest (jsdom, stub contexts, `src/test/recordingCtx.ts`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-critter-coop-soft-art-design.md` ("Phase 2: the pets"). The counts in the spec are corrected by this plan: the game has **20 species** and **22 hats** (the spec said 25 and 23).

**Branch:** `art/soft-p2-pets`, cut from `art/soft` after phase 1 (PR #71) is merged. Ends in a PR into `art/soft`. Nothing goes to `next`.

## Global Constraints

1. Style: the phase 1 rules. Soft rounded shapes; no black outlines (edges are a darker shade of the shape's own colour, `shade()`); a light side, a dark side and a highlight; light from the top left; a soft ground shadow under a standing pet; big eyes with a highlight, cheek blush. The references are `docs/superpowers/specs/assets/soft-art-yard-mockup.png`, the keeper (`softKeeper.ts`) and the decor (`softDecor.ts`).
2. All designs are our own. No creature, character or pattern from any existing game is copied.
3. Recognisable: each species keeps the features that identify it today (ears, tail, horns, wings, frills, spines, antlers, beak and so on), its baby-to-adult proportions, and where each colour role sits (main body, light belly or face, accent, eye, shine, extra). The implementer looks at the old art of a species (zoomed) before drawing it and again beside the result.
4. Redrawn by hand, not traced: no code reads the old sheets' pixels to make the new art.
5. One creature in every pose: a species is one drawing; its six poses (`idle0`, `idle1`, `eat`, `sleep`, `happy`, `sad`) change posture and expression only. `idle1` differs from `idle0` by a blink (eyes closed), as now.
6. Colours come only from the form: `colorsFor(form)` gives the eight roles (`outline, main, light, accent, eye, shine, pattern, extra`). The `outline` role is not drawn as an outline; it is used as the darkest tone (pupils, mouth, deep creases). Two different forms of a species give different pictures. Patterns 1 to 3 are overlays in the `pattern` colour, inside the body, and two different patterns give different pictures.
7. Sizes and positions do not change: `spriteSize`, `sizeScale`, `petBase`, `fitBase`, `petScale`, `reach`, `tapBox`, the box a pet is drawn in (16 or 24 layout px × scale), feet on the bottom edge of the box, pose offsets, overlay positions, and every caller's coordinates. Game logic that uses sprite size (`hop.ts`, `snackCatch.ts`) is untouched. Art may reach at most 2 layout px outside the box at the top and sides (ears, tail), never below it.
8. A cached picture is never scaled when drawn. A picture is painted at (drawn size × the context's current scale × the canvas density), in whole device pixels, and blitted at its own size. Mirroring is a mirrored blit of the same picture.
9. Deterministic: no `Math.random`; any scatter uses `rng(seed)`.
10. The picture cache's budget (`SOFT_CACHE_BYTES`, 48 MiB at density 2) and count cap hold. Pet pictures are small; a screen of pets must not evict the world's ground.
11. Reduced motion and timing are unchanged: `poseFor`, `habitPose` and the 600 ms egg alternation decide frames exactly as now.
12. Offline first: no network calls, nothing fetched at run time.
13. Frozen: `tests/fixtures/`, `tests/compat/`, saves, backups, share, spar and transfer codes, `content-ids.v1.json`, and `src/data` ids and keys. No new save field. `HAT_ANCHORS` and `PatternDef.pixels` are render data, not formats, and may be retired.
14. Tests of behaviour are not edited. A test that pins a sheet, a pixel or a `drawImage` source rectangle of the old art may be replaced by a soft-art test of the same behaviour, or retired with the sheet; every such change is listed in the task report.
15. Speed gate: `npm run perf:world` (DPR 1 and 2, 4x throttle, median of 3) no worse than the pixel-art baseline in `docs/superpowers/specs/assets/soft-art-measures.md` (work mean / p95: Yard 1.46 / 2.0, Meadow 1.089 / 1.6, Orchard 1.095 / 1.6; `intervalP95Ms` within the baseline spread; `longFrames` 0; `enterMaxMs` under 50). Mini-games and spars must not show a long frame when a pet first appears.
16. Size: record `npm run size` (raw and gzip) after every task. The phase removes about 112 KB of sheets; the phase must end with the raw download no larger than at its start (902,025 bytes).
17. `marketing/` files are not edited and must still compile.
18. Phase 3 art (overlays, spar icons, game art, expedition icons, menus, font) is not redrawn here. On a canvas that becomes smooth, those are still drawn with smoothing off.

## Review Focus

1. **A pet drawn under a transform** (the coop Scene's `scale(2)`, postcards' `scale(2, 2)`, SparFight's mirror, Hop's shake and alpha): the picture must be made for the size it lands at, not blurred, and mirrored correctly. Test: a recording context with a scale and a flip gets a blit whose destination size equals the picture's backing size ÷ density ÷ scale.
2. **Many different pets at once** (game night bracket, family tree, Journal with 20 species × stills, a long session through every screen): the cache stays under its byte budget and the world's ground is not evicted. Test: 400 distinct pet pictures leave `pictureBytes()` under budget and a ground-sized picture stamped in the current frame alive.
3. **An unknown or future species, form, pattern, hat or frame** (a newer save or share code opened by this version, a hat id of 0 or 99): draws a sensible fallback or nothing, and never throws. Test per entry point.
4. **A canvas whose on-screen size is not known** (hidden, not laid out, jsdom, a `width: 100%` canvas before first layout, a zero-size panel): the pet still draws, at the default density, and sharpens when the size is known. Test: `clientWidth` 0, then a resize.
5. **A pet drawn where the picture cannot be made** (no 2D context, lost context): painted directly, never blank, never a throw (as phase 1's cache does).

---

### Task 1: The pet kit, the fox, and the soft pet path

**Files:**
- Create: `src/render/soft/softPet.ts`, `src/render/soft/softPet.test.ts`, `src/render/soft/pets/fox.ts`, `src/render/soft/pets/index.ts`
- Modify: `src/render/petRenderer.ts`, `src/render/petRenderer.test.ts`, `src/render/soft/softCache.ts` (only if the transform-aware blit needs a helper), `src/ui/dev/SpriteGallery.tsx`, `scripts/soft-stills.mjs`, `docs/superpowers/specs/assets/soft-art-measures.md`

**Interfaces:**
- Produces, in `softPet.ts`:
  - `type PetTones = { dark: string; main: string; light: string; accent: string; eye: string; shine: string; pattern: string; extra: string }` and `petTones(form: FormDef): PetTones` (from `colorsFor`; `dark` is the outline role).
  - `interface PetPaint { stage: Stage; frame: FrameKey; tones: PetTones; pattern: 0 | 1 | 2 | 3 }`.
  - `interface SoftSpecies { paint(g: CanvasRenderingContext2D, p: PetPaint): void; anchor(stage: Stage, frame: FrameKey, spot: 'head' | 'neck'): { x: number; y: number; w: number } }`. `paint` draws in a unit box 100 wide and 100 tall with the feet on y = 100 and the centre on x = 50; `anchor` returns, in the same units, the point a hat's bottom centre sits on and the head's (or neck's) width there.
  - Shared parts used by every species: at least `body`, `head`, `eyes` (open, closed, happy, sad, asleep), `cheeks`, `mouth`, `ear`, `limb`, `tail`, `groundShadow`, `clipToBody` for patterns. Their exact shapes are the implementer's.
  - `SOFT_SPECIES: Partial<Record<string, SoftSpecies>>` in `pets/index.ts`, keyed by species key.
  - `drawSoftPet(ctx, speciesKey: string, p: PetPaint, formId: number, x: number, y: number, size: number, flip = false, density?: number): boolean`: draws the pet in the square `size` at `(x, y)` in the context's units; returns false (and draws nothing) when the species has no soft art. The picture's device size is `size × scale × density`, where `scale` is read from `ctx.getTransform()` when the context has it (else 1) and `density` defaults to the density of the canvas being drawn on (see Task 2; until then `softDensity()` for the world canvas and `CANVAS_DENSITY` otherwise).
  - `softPetSilhouette(ctx, speciesKey, stage, x, y, size, colour, density?)`: the pet's shape filled with one colour.
- Changes: `drawPet`, `drawPetStill`, `drawSpeciesStill` and `drawSilhouette` in `petRenderer.ts` call the soft path first and fall back to the pixel path for a species without soft art. Their signatures, the hat and overlay calls, bounds, offsets and `data-art` behaviour do not change. With soft art an adult never falls back to baby art.

- [ ] **Step 1: Stills of the old art.** Extend `scripts/soft-stills.mjs` and the dev gallery with a surface that shows, for one species, the old sheet (both stages, six frames, three patterns, four forms) at 6x beside the soft art. Shoot the fox's old art to `.superpowers/art-stills/p2-task-1/` and Read it.
- [ ] **Step 2: Failing tests** in `softPet.test.ts` (recording context):
  - the fox paints something in every stage × frame × pattern, inside the box plus 2 layout px at the top and sides and nothing below y = 100;
  - `idle0` and `idle1` differ; each of the six frames differs from `idle0`;
  - two forms differ in the colours used; patterns 0, 1, 2, 3 give four different op lists; pattern ops stay inside the body's bounds;
  - no black fill or stroke unless the form's `outline` role is black, and no stroke wider than 2 units in the `dark` tone around the whole body;
  - `anchor('adult', 'idle0', 'head')` lies on the top of the head (within the painted bounds) and `neck` below the eyes;
  - `drawSoftPet` under `scale(2, 2)` blits a picture whose backing size is `size × 2 × density` at destination size `size`; with `flip` the blit is mirrored and lands in the same square; an unknown species returns false and draws nothing; 400 distinct pet pictures stay under `SOFT_CACHE_BYTES` and do not evict a picture stamped this frame (Review Focus 1, 2, 3, 5).
- [ ] **Step 3: Implement** the kit and the fox (baby and adult), then wire `petRenderer.ts`. Update `petRenderer.test.ts` only where it pins sheet calls for the fox.
- [ ] **Step 4: Stills.** The fox: every stage × frame; four forms; four patterns; small, normal and chonky; in the Yard at phone size beside the keeper and the house; on the pet card. Read them next to the old art. The fox must be recognisably the same fox.
- [ ] **Step 5: Measures.** `npm run perf:world` at DPR 1 and 2 and `npm run size`; add "Phase 2, task 1" to the measures doc.
- [ ] **Step 6: Commit** `feat(pets): soft pet kit and the fox`.

### Task 2: Pet canvases at screen sharpness

**Files:**
- Modify: `src/ui/components/PixelCanvas.tsx` and its test; every pet canvas: `PetScreen.tsx`, `Scene.tsx`, `PetStill.tsx`, `PetPreviewCard.tsx`, `CombineScreen.tsx`, `Onboarding.tsx`, `SparFight.tsx`, `SparResultCard.tsx`, `LiveSpar.tsx`, the six mini-games that draw a pet (SnackCatch, Hop, Dance, Copy, Visitors, Stack), `JournalScreen.tsx`, `FamilyTree.tsx`, `HatPicker.tsx`, `TitlesTab.tsx`, `FestivalDetails.tsx`; `src/render/postcard.ts`; `src/ui/theme.css`

**Interfaces:**
- Produces: `PixelCanvas` prop `soft?: boolean`. With `soft`, the backing store is `width × k` by `height × k`, where `k = (the canvas's laid-out CSS width ÷ width) × softDensity()`, rounded up to a whole backing size, re-measured on resize; drawing units stay `width × height`; smoothing is on; the class `soft-canvas` (no `image-rendering: pixelated`) is set. When the CSS width is 0 or unknown, `k = CANVAS_DENSITY`. The density in use is readable by draw code: `canvasDensity(ctx): number` (exported from `softCache.ts` or `softKit.ts`; set by `PixelCanvas` per canvas, default `CANVAS_DENSITY`), and `drawSoftPet`, `drawSoftKeeper`, `drawDecor` and `drawPicture` use it as their default density.
- Pixel art still drawn on a soft canvas (other species until Tasks 3 to 6, overlays, spar icons, game art, hats until Task 8) is drawn with `imageSmoothingEnabled = false` at whole canvas units, as now.

- [ ] **Step 1: Failing tests:** backing size for a 128-unit canvas laid out at 256 CSS px is 512 at DPR 2 and 256 at DPR 1; at CSS width 0 it is `128 × CANVAS_DENSITY`, and it changes after a resize (Review Focus 4); the transform keeps drawing units; `canvasDensity(ctx)` returns `k`; pointer and tap coordinates are unchanged in canvas units; a pixel-art `drawImage` on a soft canvas happens with smoothing off.
- [ ] **Step 2: Implement**, then set `soft` on every pet canvas listed. Remove fixed `image-rendering: pixelated` only from classes whose every canvas is now soft.
- [ ] **Step 3: Stills** at 360×740, DPR 2 and DPR 3: the pet card, the coop Scene (sitter screen), a spar fight and its result card, Hop, the Journal, the family tree, Combine, onboarding's hatch, a postcard. With a fox they must be sharp; other species (still pixel art) must look as they did.
- [ ] **Step 4: Run** tsc, vitest, and `npx playwright test`. Commit `feat(pets): pet canvases at screen sharpness`.

### Tasks 3 to 6: The species

One task per batch, same shape each. Files: `src/render/soft/pets/<key>.ts` for each species, `pets/index.ts`, `softPet.test.ts` (the Task 1 tests run for every key in `SOFT_SPECIES`), stills.

- **Task 3:** owl, axolotl, red-panda, hedgehog, penguin.
- **Task 4:** dragon, slime, mossling, phoenix, jackalope, griffin.
- **Task 5:** emberfox, wyrmlotl, thistlehog, hootalope.
- **Task 6:** puddleguin, rustgriff, sunjelly, bogalotl.

A hybrid must read as its two parents (`src/data/recipes.ts`) and as itself.

- [ ] **Step 1:** Shoot and Read each species' old art (Task 1's surface).
- [ ] **Step 2:** Add each key to the species test list; run red.
- [ ] **Step 3:** Draw each species, baby and adult, six poses, three patterns (the pattern keys in `species.ts` say what each is: socks, blaze, spots and so on), using the shared parts. A new shared part goes in `softPet.ts`.
- [ ] **Step 4:** Stills per species: every stage × frame, four forms, four patterns, and old beside new. Read every one. Then one still of the batch together at true size (base 2) on grass.
- [ ] **Step 5:** `npm run size`; tsc; vitest. Commit `feat(pets): soft <names>`.

### Task 7: Eggs and silhouettes

**Files:** Create `src/render/soft/softEgg.ts` and its test. Modify `petRenderer.ts`, `worldScene.ts` (nest eggs lose the smoothing-off special case), their tests.

**Interfaces:**
- Produces: `drawSoftEgg(ctx, kind: 'plain' | string /* hybrid species key */, frame: EggFrameKey, tones: PetTones, x, y, size, density?)`. The plain egg has three frames (`egg0`, `egg1` a small wobble or shine change, `crack`); each of the 8 hybrids has its own egg that hints at the species (colours from form 1 with `pattern` replaced by `extra`, as now) and differs from the plain egg in shape or marking, not only colour.
- `drawEgg`, `drawSpeciesEgg` and `drawSilhouette('egg')` keep their signatures. `drawSilhouette(speciesId)` uses `softPetSilhouette` (baby, `idle0`) in `SILHOUETTE_COLOR`.

- [ ] Tests: three frames differ; 8 hybrid eggs differ from the plain egg and from each other; inside the box; the `crack` rule (within 60 s of hatch) and the 600 ms alternation are unchanged; silhouettes use one colour only and have the pet's bounds.
- [ ] Stills: the egg sheet, the nest in the Yard with 1 and 4 eggs, onboarding's egg, Combine's egg, the Journal with silhouettes. Commit `feat(pets): soft eggs and silhouettes`.

### Task 8: Hats

**Files:** Create `src/render/soft/softHats.ts` and its test. Modify `src/render/hats.ts`, `hats.test.ts`, `petRenderer.ts`.

**Interfaces:**
- Produces: `paintSoftHat(g, hatId: number, w: number)`: the hat in a box `w` wide whose bottom centre is the origin; 22 hats (`src/data/hats.ts`), each the same subject and main colours as its old cell (`HAT_COLORS`); `'neck'` items are drawn to sit under the chin.
- `drawHat(ctx, hatId, speciesKey, stage, frame, x, y, s, flip)` keeps its signature and places the hat with `SOFT_SPECIES[key].anchor(stage, frame, spot)` scaled to the drawn pet, the hat's width following the anchor's `w`. `drawHatIcon` keeps its signature. An unknown hat id draws nothing.

- [ ] Tests: every hat paints, differs from every other, stays within a sane box; for every species × stage × frame × spot the hat's bottom centre lands on the anchor, mirrored when flipped; head hats do not cover the eyes (anchor above the eye line) in every species; unknown ids (0, 23, 99, NaN) draw nothing.
- [ ] Stills: the 22 icons at 24 CSS px and 3x; every hat on the fox (baby, adult, six frames); one head hat and one neck item on all 20 species, both stages; the hat picker in the app. Read every one: no hat floats, sinks into the head, or hides the face.
- [ ] Commit `feat(pets): soft hats`.

### Task 9: Remove the pixel path, the gallery, the phase checks

**Files:** Delete `public/sprites/<species>.png`, `<species>-adult.png`, `egg.png`, `<hybrid>-egg.png`, `hats.png`, `hats-adult.png`; their entries in `scripts/build-sprites.mjs`. Move the text sources under `art/sprites/` for pets, eggs and hats to `art/old/` (kept in the repo for the dev gallery's old-beside-new view, built at dev time only, never shipped). Modify `petRenderer.ts`, `sprites.ts`, `recolor.ts`, `hats.ts`, `src/data/hatAnchors.ts` (retire), `art.test.ts` and the other sheet tests, `SpriteGallery.tsx`, the measures doc.

- [ ] **Step 1:** Remove the pixel fallback, sheet loading, `paintFrame`, `maskPixels`, `ADULT_ART`, `EGG_ART`, `hasAdultArt` (keep an always-true export if `marketing/` or UI code needs the name), `preloadSprites`' pet, egg and hat loads (keep the function: phase 3 sheets still load through it).
- [ ] **Step 2:** The gallery gains "Soft art: the pets": every species × stage × frame; every form; every pattern; sizes; eggs; hats on every species; and old beside new for each species. Old art is loaded only in the dev build.
- [ ] **Step 3:** Confirm nothing loads the removed sheets (`grep`), and that the production build contains none of them and no code from `art/old/`.
- [ ] **Step 4:** Run everything: `npx tsc --noEmit && npx vitest run && npm run build && npx playwright test && bash scripts/compat-v010.sh`.
- [ ] **Step 5:** Final measures: `npm run perf:world` at DPR 1 and 2, `npm run size`; a new measure for a pet-heavy screen: the longest frame when a mini-game (Hop) and a spar fight first show their pets at 4x throttle (under 50 ms). Record under "End of phase 2".
- [ ] **Step 6:** Final stills to `.superpowers/art-stills/phase-2/`; Read every one.
- [ ] **Step 7:** Commit `feat(pets): remove the pet, egg and hat sheets; pets gallery`.

---

## Notes for whoever runs this plan

- After Task 1, send the owner the fox stills (old beside new, the Yard, the pet card) as a check-in, then carry on. After Task 4, send the twelve finished species together.
- The owner judges "recognisable" once, from the gallery, at the end; any species can be sent back.
- Art tasks go to the most capable model. Each species batch is reviewed with its stills, old beside new.
- Between Tasks 1 and 6 the game shows soft and pixel pets side by side. That is the working state on `art/soft`.
