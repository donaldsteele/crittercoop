# Critter Coop: the soft art style (design)

Date: 2026-12-25. Status: approved by the owner on 2026-12-25, with one change: all three phases ship as one release.

## Intent and why

The owner looked at the walkable world (v0.19.0 to v0.21.0) and said it looks "very 90s". They want a modern, polished
look with the feel of a cosy village-life game crossed with a creature-collecting game. A mock-up of the Yard in a
soft, rounded, shaded style was drawn and the owner approved it: "I like the new look."

The mock-up is the reference for this project. It is kept, uncommitted, at `marketing/spike-art/new.html` (the
drawing code) and `marketing/spike-art/new.png` (the picture), with `now.png` as the same yard today. A copy of the
picture is committed at `docs/superpowers/specs/assets/soft-art-yard-mockup.png`, and a copy of the drawing code at
`docs/superpowers/specs/assets/soft-art-yard-mockup.html`, so the reference survives.

## What the style is

- Soft, rounded shapes. No visible pixel grid, no black outlines: edges are a darker shade of the shape's own colour.
- Every object has shading (a light side, a dark side, a highlight) and a soft shadow on the ground.
- One light source, from the top left, and a faint warm glow over the whole scene.
- Ground that looks continuous, not tiled: mottled grass, a curved path with soft edges, a pond with an organic
  shoreline, a raised hill with an earth cliff.
- Characters are round and big-eyed, with cheek blush and a small highlight in each eye.
- Bright, friendly colours, a little pastel.
- Small ambient motion: grass and leaves sway, water shimmers, smoke rises, a butterfly drifts.

All designs are our own. The feel is a genre feel; no creature, character, building, pattern or screen from any
existing game is copied.

## Goals

1. Every picture in the game is redrawn in the soft style, in three phases (below).
2. The game stays as fast and as small as it is now, and still plays offline.
3. Every player's pet is still recognisably their pet: the same species features, colours, pattern and size.
4. Seasons, festivals, colour forms, patterns, hats, sizes and reduced motion keep working exactly as they do now.
5. The art is crisp on every screen, including high-density phone screens.

## Non-goals

- No 3D and no hand-painted illustration.
- No new gameplay, no map changes, no copy changes, no new save fields. Where things are, what can be walked on, what
  can be tapped and what each thing does all stay as they are.
- No game engine or drawing library. The game keeps using the browser's canvas.
- No AI-generated images. (The owner raised ArtCraft. Its Studio app needs an account and a person at the screen, and
  its pages state no terms for commercial use of what it makes. It may be used for one-off pieces in a later project.)

## Anti-goals (these make the project a failure even if it "works")

- The world feels slower or stutters on an older phone.
- The offline download grows noticeably.
- A player opens the game and does not recognise their own pet.
- Two art styles side by side anywhere in the released game.
- A season, festival look, colour form or pattern silently stops showing.

## Constraints

- Offline first: no network calls, no fonts or images fetched at run time. Everything ships in the app.
- Frozen formats do not change: saves, backups, share codes, spar codes, transfer codes and their fixtures are not
  touched. Share cards, postcards and other pictures the game makes will look different, but the data in them does not
  change, and old ones still read.
- The maps, the walk grid, tap boxes, where the keeper stands, draw order by feet, and all screen-reader text stay as
  they are. Art may spill past its tile (a round pond, a wide tree crown), but behaviour is still decided by the
  existing data.
- Reduced motion: with the setting on (or the system preference), ambient motion is off and the scene is still.
- Colour is never the only signal: the "!" over a pet, a ripe bed, a bare tree and a ready bush stay distinguishable by
  shape as well as colour.
- One release for the whole project, on the owner's go-ahead, as now.

## Approaches considered

**A. Drawn in code, cached (chosen by the owner).** Each tile region, object, pet and item is a small drawing
function using canvas shapes and gradients, as in the mock-up. The game draws each one once into an off-screen picture
at the screen's pixel density, then reuses that picture every frame. Seasons and pet colour forms are colour swaps
passed to the drawing function, as now. Crisp on every screen, small download. The risk is draw speed on old phones,
which the caching is there to handle.

**B. Big image files.** The same drawings saved as large sheets at build time; the game blits them as it does today.
Fastest at run time and the smallest code change. But sharp phones need large sheets, every season and every pet
colour form needs its own sheet (or run-time tinting, which looks flat), and the offline download grows several times.

**C. AI-generated images.** Art made in a generator, cleaned up and cut into sheets. Could look the richest. But one
creature has to match itself across six poses, three patterns and several colour forms, which generators do badly;
the licence terms are unknown; and it has the size and colour-form problems of B.

The owner picked A. It is the only one that keeps seasons, colour forms and patterns working the way they do now and
keeps the download small.

## How it gets built (decided)

- Canvas 2D drawing functions, one per thing, taking the colours they need (season look, pet form colours) as input.
- Each drawing is cached as an off-screen picture keyed by what it shows (thing, state, season, colours, pose, pixel
  density) and reused. The ground of an area is painted once per area and season, not per tile per frame.
- The world canvas draws at the screen's pixel density instead of one canvas pixel per world pixel. *(My call: cap the
  density at 2 unless measuring shows 3 is affordable.)*
- Drawings are deterministic: any scatter (grass blades, flowers, pebbles) comes from a fixed seed, so the yard looks
  the same every time and tests can compare pictures.
- Ambient motion is drawn on top of the cached pictures (a swaying layer, a shimmer, drifting sprites); it never
  forces the whole scene to be repainted each frame.
- Positions snap to device pixels, so cached pictures are never blurred by a half-pixel offset. *(My call.)*
- The old pixel renderers and sprite sheets stay in place for anything not yet redrawn, and are deleted phase by phase
  as their last user goes. *(My call.)*

## Phases

Three phases, built in this order, and released together as **one release** (the owner's decision: "I want the new
design to be 1 release"). Players never see pixel art and soft art mixed.

The work is kept off `next` until it is all done, so `next` stays releasable for unrelated fixes. *(My call: a
long-lived branch `art/soft`. Each phase ends in a PR into `art/soft`; `next` is merged into it regularly; when
phase 3 is done and the owner has reviewed the whole game, one PR takes `art/soft` into `next` and the owner gives
the release go-ahead.)* Within `art/soft`, the game may show mixed styles between phases; that is the working state,
not a release.

### Phase 1: the world

Phase 1 starts with a speed check before any bulk redrawing: the mock-up yard, cached as described, running in the
real world screen at density 2 on the throttled phone profile. The frame-time budget below is a hard gate. If the
check fails, the fallbacks are, in order: bake the lighting into the cached ground and drop the per-frame glow; cache
the whole static scene as one layer; lower the density cap. *(My call.)*

The mock-up shows only the summer Yard. Its palette, shading and lighting rules are the reference for everything it
does not show. Part-way through the phase the owner is shown stills of the Meadow, the Orchard and the other seasons
before the rest is finished. *(My call: one check-in, then the gallery review at the end.)*

Everything the walkable world draws, except pets, eggs and hats:

- Ground for the Yard, the Meadow and the Old Orchard: grass, tufts, flowers, paths, the hill and its cliff, water and
  shore, fences, gates. All four seasons and "seasons off".
- Every object: house, nest (its eggs stay pixel art until phase 2), noticeboard, trees, bushes (ready and bare),
  garden beds (empty, seeded dry, growing, ripe), pond details, cooking pot, toy box, bobber, ball, fruit trees (full
  and bare), festival stall, decor spots, the "!" mark, and the note markers.
- The 21 decor pieces, since they stand in the Yard. They also appear in lists and pickers; those show the new art too.
- The keeper: 4 skins, every hairstyle and hair colour, 6 shirts, facing down, up and to the side, with a walk cycle.
  The keeper creator shows the new art.
- Lighting (the warm glow and soft vignette) and ambient motion.
- A gate that reads as a gate: posts with an open leaf, as in the mock-up.
- An art gallery page for review, in the dev build only: every thing in every state and season on one page. The owner
  reviews the look there before the phase is called done.

### Phase 2: the pets

- All 25 species, baby and adult, in the six poses (two idle frames, eating, sleeping, happy, sad).
- Each species keeps the features that identify it today (ears, tail, horns, wings, frills and so on) and its
  proportions between baby and adult.
- Each species is redrawn by hand in the new style, not traced from its pixel art: tracing gives lumpy shapes. A
  species is one drawing built from shared parts (body, head, eyes, limbs), and its six poses are changes of posture
  and expression on that drawing, so a pet stays the same creature in every pose. *(My call.)*
- The owner judges "recognisable" from the gallery, once for the whole phase, and can send any species back. No
  species needs its own separate sign-off before the phase PR. *(My call.)*
- Colour forms use the form's eight colour roles, as now. The three patterns per species are redrawn as overlays in
  the pattern colour. Small, normal and big sizes scale as now.
- Eggs: the plain egg's three frames and each hybrid's egg.
- The 23 hats, in baby and adult fits, sitting where they sit now.
- Everywhere pets appear: the world, the pet card, the Pets list, spars, mini-games, trips, the journal, postcards,
  share cards, silhouettes of undiscovered species.
- The gallery page gains every species, stage, pose, form and pattern, so the owner can check every pet a player
  could own.

### Phase 3: everything else

- Mini-game art, spar icons and arena props, trip and place icons, the heart, zzz, sparkle and note overlays.
- The older side-on scenes (sky, sun, clouds, hills) wherever they are still shown.
- Menus: buttons, panels, the bar and the font. The pixel font is replaced by a rounded one that ships with the app.
  *(My call: a rounded, friendly sans-serif, bundled, with the same text sizes and the Big text setting kept.)*
- The app icon, and the marketing card helpers so future cards use the new art.

## How we know it is right

- **Looks right:** the owner approves each phase from the gallery page and from the game in a phone-sized window.
- **Recognisable pets:** for each species, the gallery shows old and new side by side.
- **Nothing lost:** tests show every thing, state, season, species, stage, pose, form, pattern and hat draws something,
  stays inside its box, and that two different forms or patterns give different pictures.
- **Still fast:** the world holds its frame rate on a throttled mid-range phone profile, measured before and after.
  *(My call: no worse than today's frame time at 4x CPU throttle; the builder records both numbers.)*
- **Still small:** the built app's total size is recorded before the project and after each phase. *(My call: the finished
  project may not grow the offline download by more than 10% over today's; removing the old sprite sheets counts toward that. The measure is the total bytes the service worker stores for
  offline play, as built; the compressed size is recorded beside it. The phase 3 font is under an open licence and cut
  down to the characters the game uses.)*
- **Behaviour unchanged:** the existing unit, end-to-end and v0.1.0 compatibility suites pass. Tests that pin sprite
  sheet sizes and key lists are retired with the sheets they describe; tests of behaviour are not edited. A test that
  compares drawn pixels only to pin the old art may be updated to the new art. The builder confirms first that no
  save, share-code or v0.1.0 compatibility test depends on drawn pixels; if one does, that is raised with the owner
  before it is touched.

## Left to the builder

- The exact shapes, proportions and colours of every drawing, within the style above and the mock-up.
- How drawing functions, caches and colour inputs are organised in code, and how caches are sized and emptied.
- The details of ambient motion and how it is layered.
- How the gallery page is built and whether picture-comparison tests are used.
- The order of work inside a phase.
- Which rounded font, within "bundled, offline, same sizes".
