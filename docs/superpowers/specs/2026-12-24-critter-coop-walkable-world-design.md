# Critter Coop: a walkable world — design

Date: 2026-12-24. Status: draft for the owner's approval.

## Intent and the why

Critter Coop today is about 30 screens behind a bottom tab bar. The owner wants it to stop feeling like
"a series of web pages" and feel like one place you live in, in the cozy life-sim genre: you walk your own
character around the yard to check on your pets, and the things you do to get food become things you do
*in the world* (tending a garden, fishing, tossing a ball) instead of separate game screens.

What the owner said, in their words or close to them:

- First minute: "walking my character around the yard to check on my pets".
- Gathering should be "interactive and part of the world, like gardening and tossing the ball".
- You can walk out of the yard to the Meadow and the Old Orchard.
- The Orchard: both a place you walk (pick fruit) and where pets on an Orchard trip show up while away.
- Your character: "choose how they look, keep it simple".
- "Slower and cosier is fine, keep a quick feed option."
- Build approach: A (our own world layer on one canvas).

## Goals

1. Opening the app puts you, as your keeper, in the yard, with your pets roaming it.
2. You walk by tapping where to go; tapping a thing walks you to it and then uses it.
3. Pet care happens beside the pet: walk up, its needs and care buttons appear over the world.
4. Gathering happens at places in the world: a garden bed, a pond, forage spots, Orchard trees.
5. Tossing a ball is an in-world way to play with a pet.
6. Three walkable areas joined by gates: Yard, Meadow, Old Orchard.
7. A one-tap "Feed all" stays for quick check-ins.
8. A simple keeper creator: skin, hairstyle, hair colour, shirt colour.

## Non-goals

- No new walkable areas beyond the three. Mossy Woods, Crystal Caves, Cloud Peaks and Sunken Shore stay
  trip-only places you never walk to.
- No change to how trips, spars, Game night, gifts, codes, moving phones, the diary or postcards work.
- No multiplayer world, no visiting other players' yards.
- No new currency, shop, or economy.
- No sim v2, no change to spar results.

## Anti-goals (a failure even if it works)

- Looking or reading like a copy of any existing game: its characters, names, art, map layout, UI chrome or
  music. The genre is the inspiration; every tile, sprite and word is Critter Coop's own.
- Losing anything a player has: pets, foods, dishes, decor and its spots, titles, goals, saves, backups,
  codes. An existing save must open into the world with everything in place.
- A quick check-in becoming impossible: "Feed all" must work in one tap from the moment the world appears.
- Breaking offline play, or adding any network call or large download.
- Leaving Big text / High contrast / Slower games players worse off. Panels keep their comfort styling;
  everything the world does can also be reached without precise tapping (see Accessibility).
- A medal or title becoming unearnable because the screen it lived on went away.

## Constraints (binding)

- Frozen and append-only, as today: share code v1, spar sim v1, SAVE_SCHEMA=1, every tests/fixtures file,
  the league table, all existing content rows (FOODS, DISHES, PLACES, TRINKETS, HATS, ACHIEVEMENTS, GOALS,
  FESTIVALS, SEASONS, DECOR, YARD_SLOTS indexes and kinds, KITCHEN_GAMES, GATHER_DROPS), species.ts,
  transfer v1, released diary kinds.
- New save fields are optional and validated; old saves load with them absent. A backup v0.1.0 can't read
  says schema 2 (as now).
- Every existing random outcome stays bit-identical: new rolls use their own named hash streams, and the
  digest pins (expeditionPlan V0160, decorPins) pass unchanged. "Any food/dish" draws read CLASSIC_FOOD_IDS
  and CLASSIC_DISH_IDS.
- Navigation uses `navigate()`, never `location.hash`. Existing hash routes keep working, including every
  incoming code link (adopt, spar, gift, team, join, trophy).
- No network calls. Works installed and offline on a 360 px wide phone.
- Art at ART_SCALE 2, drawn at 2x cell size, in the existing pixel style and palette.
- The Kitchen never says "recipe".
- Public copy speaks as "Critter Coop"; only claims in `marketing/accounts/claims.md`.

## Approaches considered

- **A. Our own world layer on one canvas (chosen by the owner).** A small tile-map engine in the existing
  code: tile map, camera following the keeper, tap-to-walk with grid pathfinding, depth sorting by y.
  Reuses the pixel renderer, pet sprites, recolouring and decor art; Preact panels over the canvas.
  Costs writing camera, collision and pathfinding ourselves; buys no new dependency, one renderer, small
  and offline, deterministic and testable.
- **B. A game engine (Phaser or PixiJS) for the world.** Ready tile maps, camera, input. Costs hundreds of
  KB of download, a second drawing path and moving pet art into it. Only worth it for a much larger world.
- **C. A wide scrolling side-on scene per area.** Cheapest and closest to today's art, but stays "tap a
  thing, a panel opens" with scenery between, which is the feel the owner wants to leave.

## The design

### The world

- Three areas, each a tile map larger than the screen: **Yard** (the home area, with the coop house),
  **Meadow** (beyond the yard gate), **Old Orchard** (beyond the Meadow). Walking onto a gate tile moves
  you to the matching gate in the next area.
- Seen from slightly above (a three-quarter top-down view), so there is ground to walk on. Pets keep
  their existing side-view sprites, facing left or right as they move; that reads naturally in this view.
- One full-screen canvas. The camera follows the keeper and stops at the map edges. Things lower on the
  screen draw in front (depth sort by feet y), so the keeper walks behind trees and in front of pets.
- Seasons recolour the world tiles as they recolour the yard today (Northern, Southern, Off).
- The world pauses drawing when the app is hidden, and caps its frame rate on slow phones.

### Your keeper

- A new optional save field holds the keeper's look: skin tone (1 of 4), hairstyle (1 of 4), hair colour
  (1 of 6), shirt colour (1 of 6). Built with the existing recolour system.
- The keeper sprite walks in four directions with a short walk cycle.
- New players make their keeper in onboarding, right after adopting their first pet. Existing players see
  the keeper creator once, the first time they open this version into the world; until they finish, a
  default keeper is used. The look can be changed later in Settings.
- *(Call made.)* The creator never stands in front of an incoming code link (adopt, spar, gift, team, join,
  trophy): those open as today, and the creator waits for the next time the world opens. It has a "Later"
  button that keeps the default keeper and asks again on the next open, at most once a day.

### Walking and using things

- Tap the ground: the keeper walks there along a path around obstacles.
- Tap a thing (a pet, the pond, a garden bed, the pot, the toy box, a tree, a gate): the keeper walks next
  to it, then the thing's panel or action opens.
- On a desktop, arrow keys or WASD also walk.
- Comfort: Slower games does not slow walking; reduced motion (the phone's setting or Slower games) makes
  the camera move without easing.

### Pets in the world

- Yard pets roam the Yard on their own, slowly, in a way that is deterministic from pet seed and time
  (like today's `wanderX`, extended to two dimensions and kept clear of obstacles).
- Walk up to a pet: a panel over the world shows its needs and care buttons (feed, play, clean and the
  rest of what the Coop and Pet screens offer today), plus its speech bubble. A "More" button opens the
  full pet card (traits, hats, diary, trips, sharing) as a panel, which is today's Pet screen content.
- Meadow pets (those beyond the coop's room) roam the Meadow. Walking up to one offers today's Meadow
  visits (Pat, Brush, Toss a ball) and "Bring to coop", with today's daily visit rules.
- A pet on a trip to the Old Orchard appears in the Orchard while it is away. Walking up to it shows that
  it is on a trip and when it is due back; it cannot be cared for or brought home early. Pets on trips to
  the other four places are simply not in the world.
- A pet on an Orchard trip with a choice waiting shows a "!" over it; walking up to it opens that choice,
  the same as today's "needs you" banner does.
- "Feed all" sits in a corner of the world screen, always visible. *(Call made.)* It gives Chow (free and
  unlimited) to every pet in the coop that is hungry and awake, uses up no stock, and gives no treats. It
  counts exactly as feeding each of those pets Chow one by one does today: each feed adds its Bond, logs a
  `'feed'` event and counts toward goals and tallies. Pets that are not hungry, asleep, away or ran away
  are skipped; if none can eat, it says so.

### Gathering in the world

Every in-world gathering action draws from the frozen `GATHER_DROPS` tables (or, for the Orchard, a new
appended table) on its own new hash stream, and counts as `'gather'` for daily goals and tallies.

- **Garden bed (Yard), from Berry Patch drops.** Plant, water, wait, pick. A planted bed ripens on the
  real clock; picking it gives food. Ripening time and how many beds are left to the builder to tune.
- **Pond (Yard), from Pond drops.** Cast, wait for the bobber to dip, tap in time to catch.
- **Forage spots (Yard and Meadow), from Forage drops.** Bushes and grass tufts you search; each spot
  regrows on the real clock after it is searched.
- **Fruit trees (Old Orchard).** Shake a tree for fruit. Their drops are a new appended table that can
  include seasonal foods when in season. Trees regrow on the real clock.
- **Ball toss (Yard and Meadow).** *(Call made.)* "Toss a ball" in a pet's panel: you throw, that pet runs
  for the ball and brings it back. It is today's ball action for that pet, with its cooldown, Bond, tally
  and `'ball'` event unchanged; in the Meadow it is today's Meadow ball visit with its daily rules. The
  throw and fetch are only an animation over that one action, so pets' roaming stays deterministic and
  "Ball Champ" counts the same.
- **Cooking pot (Yard).** Cooking a dish happens here: pick a dish, then stir. This is today's Kitchen
  cooking and Stir game, opened from the pot.
- **The scored Kitchen games stay.** Each gathering spot also offers its scored game (Berry Patch at the
  garden, Pond at the pond, Forage at a forage spot), so medals, the Kitchen Star title, gold-medal counts
  and the "Gather 2 times" goal all stay earnable. Their rules, timing and drops do not change.
- Regrowth and ripening state are new optional save fields, validated, with a missing value meaning
  "ready".

### Mini-games, decor, festivals

- **Toy box (Yard):** opens the mini-games (Hop, Snack Catch, Match and the rest) as today.
- **Decor:** the ten frozen yard spots become marked spots on the Yard map, keeping their indexes and kinds
  (ground or hilltop; hilltop spots sit on a raised bank at the back of the Yard). Placed decor appears at
  its spot. Tapping an empty spot while holding nothing opens the decor picker for that spot; the rules
  (one piece per spot, take a piece away before moving it) are today's.
- **Festival:** during a festival a stall stands in the Meadow; tapping it opens today's festival panel.

### Everything else today's screens show *(calls made)*

Nothing today's Coop, Kitchen or Decorate screens show is dropped. Each gets a home:

- **News strip** at the top of the world: one line at a time, tap to open. It carries what today's banners
  and cards announce: a trip choice waiting ("X needs you!"), an unseen trip report, a runaway pet's note,
  an egg ready to hatch, and the backup nudge. Several queue in today's order of urgency.
- **Nest by the coop house (Yard):** eggs incubating sit in it with their countdowns; the egg Basket is
  tapped here.
- **Noticeboard by the coop house (Yard):** today's goals and festival cards, as a panel.
- **Backpack header:** the coop name, its title and the "n/4 pets" count, the sound toggle and the install
  card.
- **Pantry (in the backpack):** the Kitchen's Stash, Treats on hand, best scores and Cookbook. The pot uses
  the same lists when you cook.
- **Decor picker:** shows "Still to find", as Decorate does today.

### The backpack (replaces the tab bar)

- The bottom tab bar goes away. A backpack button in a corner opens a menu of the things that are lists
  or paperwork, not places: Journal, Diary and Postcards, Gift and trip codes, Game night, Sparring,
  Adopt, Move to a new phone, Settings, and a Pets list.
- Each opens as today's screen. Closing it returns you to the world where you were.
- Old routes for places (`#/meadow`, `#/kitchen`, `#/decorate`, `#/festival`, `#/pet/<id>`) open the
  world at the matching area or thing instead of the old screen.

### Accessibility

- Everything you can do in the world is also reachable without walking: the backpack's Pets list opens
  any pet's panel, and a Places list jumps the keeper to the garden, pond, pot, toy box, gates and stall.
- Panels over the world are DOM, keep Big text and High contrast styling, and keep their `role="status"`
  messages.
- The world canvas has a text label describing where you are and who is near.

### Phasing (proposed releases)

1. **The world and your keeper.** World engine, camera, tap-to-walk, keeper creator, the Yard map with
   roaming pets, care panels, placed decor shown at its spots, Feed all, the news strip, nest and
   noticeboard, the backpack (with the Pantry) replacing the tab
   bar. The Kitchen, Meadow and Decorate screens stay reachable from the backpack for now.
2. **Gathering in the world.** Garden bed, pond, forage spots, ball toss, cooking pot, toy box; scored
   games reachable from their spots.
3. **Out of the yard.** Meadow and Old Orchard areas, gates, Meadow pets and visits, fruit trees, Orchard
   trip pets, the festival stall, decor placing in the world. The old Kitchen, Meadow and Decorate screens
   retire into the world.

Each release keeps everything working and ships with its frozen fixture, e2e tests and a version bump, as
every release has. *(Call made.)* The first plan covers phase 1 in full; phases 2 and 3 get their own plans
once phase 1 is live, so what phase 1 teaches can change them. Each phase is released on the owner's
go-ahead, as now.

## Left to the builder

- Map sizes and layouts, tile size, and all new tile and keeper art (in the house style, at ART_SCALE 2).
- The pathfinding method, collision shapes, camera easing, frame-rate cap.
- Ripening, regrowth and catch timings, and how many garden beds and forage spots there are.
- The Orchard drop table's contents within the constraints.
- Names of new save fields and their validation, within "optional and validated".
- Copy for new panels, within the copy rules.
