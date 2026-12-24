# Critter Coop v0.18.0 "Home sweet coop": design

Status: draft, 2026-12-24. Roadmap week 8, the last week (docs/superpowers/roadmap.md, item #7). The owner delegated every open question ("keep going"). The rulings are in `.superpowers/roadmap/week8-rulings.md`, and the calls are listed at the end.

## Why

The coop yard is where players spend most of their time, and it is the one place they can't make their own. Decorating gives every earlier system something lasting to hand out: a mushroom stool from the woods, a snowman in winter, a trophy stand for Game night wins, a pennant string for festival regulars. The pieces are only for looks. They never change how pets feel, trips, spars, games or prices. They make the yard tell the story of what a coop has done.

## Goals

1. **Decorations.** A DECOR table of 20 pieces in 2x pixel art. Every coop starts with 3 of them. The other 17 come from trips, the season, and new titles in the Kitchen, Game night, festival, care, spar and decorating systems. Pieces can be given away in gift codes.
2. **A yard with spots.** The Coop scene has 10 fixed spots: 2 hilltop spots behind the hills and 8 yard spots on the grass, in two rows. Pets walk in front of or behind pieces by depth. A piece never blocks a tap on a pet.
3. **Decorate.** A "Decorate" button in the Coop page body opens the Decorate screen. Tap a spot (on the picture or in the list of spot buttons), then pick a piece or take one away. Each copy you own can go in one spot. The screen works by touch at 360 px and by keyboard.
4. **The yard shows it.** The Coop scene, the sitter screen's scene and yard postcards draw the placed pieces. With nothing placed, every one of them draws exactly as in v0.17.0.
5. **Diary and titles.** The first time a piece is placed, every pet at home writes "We made the coop extra cosy!" (one line a day however many pieces). Eight titles are added, each paying a piece. One of them is for decorating 6 spots.
6. Offline only, and no change to any frozen format. Festival bunting and season looks stack with decorations.

## Non-goals

- Decorations that change needs, trips, spars, games, Bond, prices, goals or festival steps. Spar sim v1 is untouched.
- Free placement by dragging, rotating or resizing pieces, or more than 10 spots.
- Decorations in share, spar, team or Game night codes, or on the pet page backdrop, the spar arena, the mini-games, the Meadow or trip-spot postcards.
- Buying pieces, or a shop.
- A change to the festival payout. Week 6's frozen hat or bonus treat stays exactly as it is.
- Decor in the Journal. The Decorate screen lists what you have and what is still to find.

## Anti-goals (a failure even if it works)

- Any existing trip planning or deciding differently, draw for draw, from v0.17.0. That includes trips already planned when the player updates. The decor find comes from its own stream at settlement.
- A new coop, the daily snack's food or seasonal extra, a goal reward, a spar reward, a Best-pet gift or a festival prize changing because of decor.
- The yard, the sitter scene or a yard postcard with nothing placed drawing even one pixel differently from v0.17.0.
- A piece hiding a pet from a tap, or a tap in normal mode landing on a piece.
- A piece placed more times than the coop owns it, or a starter piece given away.
- A damaged or unknown decor entry making a save fail to load.
- A v0.17.0 app taking a decor gift as something else. It must say "This gift needs a newer Critter Coop."
- A backup v0.1.0 can't restore because of a decor field.
- The Kitchen, or any new copy, saying "recipe".

## Constraints (from the roadmap's rules that never change)

- These never change: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table, existing content rows (FOODS 0 to 14, DISHES 1 to 11, PLACES 1 to 5 and their ENCOUNTERS, ENCOUNTER_PROMPTS 1 to 30, TRINKETS and TRINKET_PERKS 1 to 20, HATS 1 to 22, ACHIEVEMENTS 1 to 25, FESTIVALS and the cycle, SEASONS), `species.ts`, transfer format v1, diary kinds 1 to 18, gift item types 0 to 2, `HIDEOUT_PLACE_IDS`, `CLASSIC_FOOD_IDS`, `CLASSIC_DISH_IDS`, and the `tally` key names.
- New save fields are optional and validated in `migrate`. A backup that v0.1.0 can't read safely says schema 2 (`readableByV010` in `src/store/backup.ts`).
- The release adds the frozen `tests/fixtures/save.m18.json` (built from the frozen `save.m17.json` on disk) and `tests/fixtures/backup.m18.json`.
- `navigate()`, never `location.hash`. `scripts/check-dist.mjs` must still pass. The version is 0.18.0.
- Releasing needs the owner's go-ahead for this change. A launch kit (`marketing/v0.18.0/`) follows.

## The design

### The decor table

`DECOR` in a new `src/data/decor.ts`, append-only and registered in `CONTENT_TABLES.decor`. It imports nothing at runtime (`import type` only), because `scripts/build-sprites.mjs` reads it, as it reads `hats.ts`. A row is `{ id, key, name, spot, from }`:
- `spot` is `'ground'` (a yard spot) or `'back'` (a hilltop spot).
- `from` says where the piece comes from: `{ kind: 'starter' }`, `{ kind: 'trip', place }` (a PLACES id), `{ kind: 'season', season }` (a SEASONS id) or `{ kind: 'title', title }` (an ACHIEVEMENTS id).

| id | key | name | spot | from | look (suggested) |
|---|---|---|---|---|---|
| 1 | `flower-pot` | Flower Pot | ground | starter | orange clay pot, rose and gold flowers |
| 2 | `little-fence` | Little Fence | ground | starter | three cream pickets on a dusk rail |
| 3 | `hay-bale` | Hay Bale | ground | starter | gold bale, dusk twine |
| 4 | `mushroom-stool` | Mushroom Stool | ground | trip 1 Mossy Woods | rose cap with cream spots, cream stalk |
| 5 | `lantern-post` | Lantern Post | ground | trip 2 Crystal Caves | dusk post, gold glowing lantern |
| 6 | `kite` | Kite | back | trip 3 Cloud Peaks | rose and gold diamond kite, teal tail, cream string down to the hill |
| 7 | `pond-rock` | Pond Rock | ground | trip 4 Sunken Shore | a teal puddle with a dusk rock and a leaf sprig |
| 8 | `birdbath` | Birdbath | ground | trip 5 Old Orchard | cream bowl on a stem, teal water |
| 9 | `tulip-patch` | Tulip Patch | ground | season 1 spring | rose and gold tulips, leaf stems |
| 10 | `paddling-pool` | Paddling Pool | ground | season 2 summer | teal water in a rose ring |
| 11 | `pumpkin` | Pumpkin | ground | season 3 autumn | orange pumpkin, leaf stalk |
| 12 | `snowman` | Snowman | ground | season 4 winter | cream snowman, orange nose, rose scarf |
| 13 | `picnic-rug` | Picnic Rug | ground | title 26 Picnic Chef | rose and cream check rug, flat |
| 14 | `trophy-stand` | Trophy Stand | ground | title 27 Trophy Keeper | gold cup on a dusk stand |
| 15 | `pennant-string` | Pennant String | back | title 28 Party Planner | a dusk pole with rose, gold and teal pennants |
| 16 | `star-lamp` | Star Lamp | back | title 29 Home Sweet Coop | a tall dusk pole with a gold star on top |
| 17 | `cosy-cushion` | Cosy Cushion | ground | title 30 Snuggle Expert | a plump teal cushion with a cream button |
| 18 | `toy-balls` | Toy Ball Pile | ground | title 31 Ball Champ | three balls, rose, teal and gold |
| 19 | `garden-bench` | Garden Bench | ground | title 32 Best Buddies | dusk wooden bench |
| 20 | `bunny-bush` | Bunny-ear Bush | ground | title 33 Spar Star | a round leaf bush with two tall ears |

Every column freezes at release. The `look` column is art guidance, not data.
- Each place has at most one trip piece, and each season exactly one season piece. A test checks this, so the trip and snack draws never need to pick among pieces.
- No piece is a real brand, character or garden gnome.
- `getDecor(id)`, `decorOfPlace(placeId)` and `decorOfSeason(seasonId)` are lookups in the same file.

### Owning pieces

**Counts.** `CoopState.decor?: Record<number, number>` holds the copies the coop has found (decor id → count). Starters are owned implicitly, like starter hats: the coop owns `(starter ? 1 : 0) + (decor[id] ?? 0)` copies. So no new coop and no existing save changes, and `migrate(m17)` still equals m17.

**Spare copies.** A copy is spare when it isn't placed. Only found copies can be given away. The gift spare count is `min(decor[id] ?? 0, owned − placed)`, so a starter's own copy never leaves the coop.

These live in a new `src/core/decor.ts` (pure, data and types only): `decorOwned(coop, id)`, `decorPlaced(coop, id)`, `decorSpare(coop, id)`, `addDecor(coop, id, n)` and `yardPlacements(coop)`.

### Where pieces come from

Each source is small, fair and listed in the table. A daily player can get every piece except the out-of-season ones within a few weeks.

1. **Starters (1 to 3).** Every coop has them.
2. **Trips (4 to 8), one per place.** At settlement, `finishExpedition` becomes `decorFind(seasonFind(consolation(exp)))`. `decorFind`:
   - applies only when the trip has `encounters`, wasn't cut short by a scare, and its place has a trip piece;
   - draws from a new stream, `createRng(hash32('decor', exp.seed))`;
   - on `rng.chance(TUNING.decorFindChance)` (0.08), sets `loot.decorId` and adds a `find` step just before the home step: "{name} found {decor} for the coop!", with the article ("a Kite").

   No existing stream is touched, so every trip, including one planned on v0.17.0 and settled on v0.18.0, decides exactly as before. A decor find is only ever added. `settleReturns` in `expeditionOps.ts` adds `loot.decorId` to `coop.decor`. Team trips work the same way. At 0.08 a trip, a player who goes to one place three times a day finds its piece in about four days on average.
3. **The season (9 to 12).** The daily snack in `tick` also brings the current season's piece (by `seasonNow`, the stored hemisphere, so Off players get it too) when `hash32('season-decor', hexToBytes(coopId), day) / 2^32 < TUNING.seasonDecorChance` (0.1). This draws nothing from `env`, so the snack's food and its seasonal extra are unchanged. The `treat` event gains an optional `decor: decorId`. Duplicates are allowed: a second Snowman can go in a second spot or be given away. At 0.1 a day, a daily player has a 94% chance of the season's piece within four weeks.
4. **Titles (13 to 20).** ACHIEVEMENTS 26 to 33 are appended (below). `AchievementDef` gains an optional `decor?: number`. `settleAchievements` adds 1 of `def.decor` to `coop.decor` when it earns a title, as it adds `def.hat` to `hats`. Older rows are not touched. These titles cover the Kitchen (Picnic Chef), Game night (Trophy Keeper), festivals (Party Planner), decorating (Home Sweet Coop), care (Snuggle Expert, Ball Champ, Best Buddies) and spars (Spar Star).
5. **Gift codes.** A friend can send any found piece (see "Gift codes").

**Festivals.** The festival payout is week 6's and is not changed: the week's hat, or the bonus treat when the hat is already owned. The festival piece comes from the new Party Planner title ("Finish 5 festivals"), which counts the existing `tally.festival`. The Festival screen shows it as a second prize line under the hat prize, "Finish 5 festivals to win the Pennant String: 3 / 5", until it is earned. Nothing in `noteFestival` changes.

### Titles

**ACHIEVEMENTS 26 to 33** (appended, frozen at release). `AchievementMetric` gains `decorPlaced`. Every `tally.` metric uses an existing key (`cook`, `tuck`, `ball`) that matches `TALLY_KEY`.

| id | key | group | title | how-to | metric | need | decor |
|---|---|---|---|---|---|---|---|
| 26 | `picnic-chef` | kitchen | Picnic Chef | Cook 25 dishes | `tally.cook` | 25 | 13 |
| 27 | `trophy-keeper` | spar | Trophy Keeper | Win 2 Game nights | `trophies` | 2 | 14 |
| 28 | `party-planner` | play | Party Planner | Finish 5 festivals | `festivals` | 5 | 15 |
| 29 | `home-sweet-coop` | care | Home Sweet Coop | Decorate 6 spots in the yard | `decorPlaced` | 6 | 16 |
| 30 | `snuggle-expert` | care | Snuggle Expert | Tuck in a sleeping pet 30 times | `tally.tuck` | 30 | 17 |
| 31 | `ball-champ` | care | Ball Champ | Play ball 40 times | `tally.ball` | 40 | 18 |
| 32 | `best-buddies` | care | Best Buddies | Become Best Friends with 2 pets | `bondBest` | 2 | 19 |
| 33 | `spar-star` | spar | Spar Star | Win 25 spars | `sparWins` | 25 | 20 |

- `metricValue(coop, 'decorPlaced')` is `yardPlacements(coop).length`, the spots filled now. An earned title is kept if pieces are taken away later.
- No row has a `hat`. Each decor id 13 to 20 is the prize of exactly one title, and its DECOR `from` names that title. A test checks both directions.
- The Titles count goes to 33.

### The yard spots

Ten spots, fixed in the 288 × 200 Coop canvas (ground line 156, block 4). The spot index is stored in saves, so **indexes and their kind freeze**. The positions are art data in `src/render/decorArt.ts` (`DECOR_SLOTS`, retunable, not frozen).

| index | name | kind | x centre (fraction of width) | feet (blocks from the ground line) | feet on the Scene |
|---|---|---|---|---|---|
| 0, 1 | Hilltop 1, 2 | back | 4.5/12, 10.5/12 | −2.5 (on the tall part of the ridge, which hides their foot) | 146 |
| 2 to 5 | Yard 1 to 4 | ground, on the lane seams | 3/12, 6/12, 9/12, 11/12 | +3, +5, +7, +9 | 168, 176, 184, 192 |
| 6 to 9 | Yard 5 to 8 | ground, front row | 1/12, 4.5/12, 7.5/12, 10/12 | +10 | 196 |

(Fix wave, final review #1: the first positions hid 6 of the 10 spots behind the pets of a full coop. `src/ui/yardLayout.test.ts` pins the geometry against the usual 4-pet layout.)

A back piece goes only in a hilltop spot and a ground piece only in a yard spot.

**The art.** Each piece is one 24 × 24 cell (2x art: 12 × 12 blocks) in a new fixed-colour sheet, `art/sprites/decor.txt` → `public/sprites/decor.png` (480 × 24). The cells are in DECOR id order, and each piece sits at the bottom centre of its cell. The colours are `DECOR_COLORS` in `build-sprites.mjs`: 1 plum, 2 rose, 3 gold, 4 leaf, 5 teal, 6 cream, 7 orange, 8 dusk. A ground piece is drawn at half a block per art pixel, so it is 48 × 48 canvas px in the yard. A hilltop piece is drawn at 1.5× (three quarters of a block per art pixel, 72 × 72 canvas px; 3 canvas px per art pixel on the Scene and 9 on the postcard), so the Kite, the Pennant String and the Star Lamp read above the pets' heads. Every existing sheet in `public/sprites/` stays byte for byte the same. Later weeks append cells only, and a test pins the 20 cells by digest.

**Draw order** (the ruling's: sky, season, festival bunting, back decor, hills, ground decor and pets by depth):
1. `drawBackdrop`: sky, sun, clouds, `drawSeasonSky`, `drawFestivalDeco`, **`drawBackDecor`** (spots 0 and 1), hills, `drawSeasonHills`, ground.
2. `Scene`: eggs, nests, the signpost and notes as today, then **every ground piece (spots 2 to 9) and the pets, sorted by feet y**, a piece first on a tie.

In a full coop the pets' feet are 164, 172, 180 and 188 (72 px adults, one per 72 px lane). Yard 1 to 4 stand on the lane seams, each just in front of the farther pet (Yard 1 in front of row 0 and behind row 1, and so on; Yard 4 in front of row 3), so each keeps at least 40% of its box in view. Yard 5 to 8 stand in front of every pet. A piece in front of a pet always has its feet below the pet's, so every pet's head (its top 24 px) stays clear and each pet keeps at least 40% of its box in view with every spot filled. A lone pet (feet 164) walks behind most ground pieces, with its head clear. A ground piece can partly cover an egg or note behind it. The note still taps, because pieces are never in the tap test, and the Coop page still lists it as a chip.

**Empty draws as before.** `drawBackdrop` with no decor argument, or with an empty list, makes exactly v0.17.0's canvas calls. So does `Scene` with no `decor` prop or an empty one.

**Taps.** In normal mode the Scene's tap test is unchanged: pets first, then notes. Decor is never hit. In edit mode (the Decorate screen), a tap picks the spot whose box holds the point, checking the spots nearest first (greater feet first, so the hilltop last; `editOrder` derives the order from `DECOR_SLOTS`). Pets and notes are ignored there.

### The layout

`CoopState.yard?: Record<number, number>`: spot index → decor id. It is absent until the first placement, and an emptied spot is deleted, not stored as 0.

`yardPlacements(coop): { slot: number; decorId: number }[]` is what every screen draws. It goes through the spots in index order and keeps a spot only when:
- its id is a known DECOR id;
- the piece's `spot` matches the spot's kind;
- that id hasn't already been placed as many times as the coop owns it (the first spots win).

So a damaged layout draws less, never fails.

**`placeDecor(coop, slot, decorId | null, now): OpResult`** in a new `src/core/decorOps.ts`:
- Refusals: `'bad-slot'` (not 0 to 9), `'no-decor'` (unknown id, or no copy left once this spot's own piece is counted back in) and `'wrong-spot'`.
- `null` empties the spot, which is a no-op when it's already empty. Placing into a filled spot swaps: the old piece goes back to the collection.
- Placing the piece already there returns `coop` itself.
- When `decorId` isn't yet in `CoopState.decorUsed?: number[]` (ids ever placed, ascending and unique), it is added. Every pet home in the coop (`place === 'coop'`, no `away`, no `ranAwayAt`) then gets a diary entry `{ at: now, k: DK.decor, a: decorId }`.
- It never advances a pet, and never touches needs, Bond, `updatedAt`, `tally`, goals or festival steps. It needs no sitter check (the App keeps every screen but Settings behind the sitter, so the Decorate screen is out of reach then anyway).

### Diary

**Kind 19** (`DK.decor`). Its text is "We made the coop extra cosy!". It is appended to `DIARY_MERGES` and `DIARY_MERGE_ANY_A`, so the pieces first placed in one UTC day fold into one entry (the first `a` is kept, and `n` counts). It isn't in `DIARY_KEEP`.

### Gift codes

**Item type 3 = decor** (appended; type bytes 0 to 2 are unchanged). `GiftItemType` gains `'decor'` and `GIFT_ITEM_TYPES` becomes `['food', 'dish', 'trinket', 'decor']`. The code layout is unchanged: item id u8 and count 1 to 5.
- **Older apps.** v0.14.0 to v0.17.0 read type 3 as `type >= GIFT_ITEM_TYPES.length` and throw Newer, so they say "This gift needs a newer Critter Coop.", as they do today for any new type.
- **This app.** It reads a type it doesn't know (4 and up) the same way. It reads a decor id it doesn't know as `'unknown-content'` (`knowsGift`), as it does for food, dish and trinket ids.
- **giftOps.** `FIELD.decor = 'decor'`. `known` checks DECOR. The spare count for decor is `decorSpare`, so starters and placed copies can't be given. `giftable` lists decor after trinkets. `takeGift` adds to `coop.decor`.
- **Copy.** `giftWhat` reads one piece as "a Kite" or "an …", like a trinket. Plurals use the existing rule, plus "man" → "men" ("2 Snowmen"). The gift link's "where to" for decor is "Decorate the coop" (`#/decorate`).

Decor never travels in share, spar, team or Game night codes, which are frozen. Transfer v1 carries the whole save, decor included, as usual.

### Postcards

A yard postcard draws the coop's `yardPlacements` in picture coordinates through the same `DECOR_SLOTS` fractions, at the postcard's block size. Back pieces go between the season sky bits and the hills, and ground pieces after the ground. The pet is drawn after every piece, so it is always in front. The scene is still (tMs 0). Trip-spot postcards draw no decor. A yard postcard with no decor paints exactly as before.

### Save and backups

- `decor`: kept as its entries with an id key (`/^(0|[1-9]\d*)$/`, up to 255) and a count value. Unknown ids are kept, as trinket counts are. A non-object drops the field.
- `yard`: kept as its entries whose key is 0 to 9 and whose value is a known DECOR id that fits that spot. Others are dropped, and a non-object drops the field. Over-count is trimmed only when drawing (`yardPlacements`).
- `decorUsed`: a list of id8s, made unique and sorted. A non-array drops it.
- `Loot.decorId`: absent, or an id8. A bad one fails the save, like a bad `trinketId`.
- Absent stays absent everywhere, so the m2 to m17 fixtures still migrate to themselves.
- **Backups.** No decor field makes a backup say schema 2. v0.1.0 ignores coop fields it doesn't know and has no trips, so restoring there loses the decorations and nothing else, as with hats and titles. A diary entry still makes it schema 2, by the existing rule.

### Decor in the UI

- **Coop screen.** A "Decorate" button (`PixelButton variant="plain"`) sits in the page body, just under the scene panel, never in the header (the header already wraps at 360 px). It calls `navigate('#/decorate')`. The Scene gets `decor={yardPlacements(c)}`.
- **Decorate screen** (`#/decorate`, route `{ name: 'decorate' }`, `src/ui/screens/DecorateScreen.tsx`). From top to bottom:
  - the heading "Decorate the coop", and the hint "Tap a spot, then pick a piece. Decorations are just for looks."
  - the Scene in edit mode: spot outlines, with the chosen spot in gold
  - ten spot buttons (`aria-pressed` for the chosen one), labelled "Hilltop 1: Kite" or "Yard 3: empty"
  - the picker for the chosen spot: "Pick a piece for Yard 3", one button per owned piece that fits ("Hay Bale (1 left)"; disabled at 0 left, except for the piece already there), and "Take it away" when the spot is filled. With nothing to pick, it says "No pieces for this spot yet."
  - "Still to find": each unowned piece with where it comes from ("Found on trips to Cloud Peaks", "Comes with the daily snack in winter", "Earn the Spar Star title")
  - a "Done" button (`navigate('#/')`)

  Every button sends one `placeDecor` through `runOp` and plays `sfx.play('tap')`. A refusal plays `'error'` and shows nothing new. The layout wraps at 360 px.
- **Sitter screen.** Its Scene gets `decor` too, drawn read-only.
- **Titles wall.** A decor prize row shows the piece's icon and "Unlocks the {decor}". The new-title toast adds "You got the {decor} too!".
- **Toasts.** A snack that brings a piece adds "{A Snowman} came too, for the yard!" after the snack sentence.
- **Trip report.** `lootText` adds the piece with its article ("a Kite").
- **Festival screen.** The second prize line, as above.
- **Diary.** Kind 19 text.

## Testing

- **Content:**
  - `DECOR.slice(0, 20)` exactly as the table, with every `from` pointing at a real place, season or title
  - at most one trip piece per place and exactly one season piece per season
  - `ACHIEVEMENTS.slice(25, 33)` exactly as the table; each decor 13 to 20 is the prize of exactly one title, and that title is its `from`
  - every new `tally.` metric matches `TALLY_KEY`
  - no new text says "recipe"
- **Old outcomes pinned:**
  - A digest of `finishExpedition` over 5 places × 40 seeds, captured on the v0.17.0 code, equals the new result once `loot.decorId` and its find step are removed.
  - A digest of 30 days of `tick` snack events and inventories, captured on v0.17.0, equals the new result once `decor` and `coop.decor` are removed.
  - `newCoop` gives the same coop as v0.17.0.
- **Core:**
  - `decorOwned` and `decorSpare` with starters and placed copies
  - `yardPlacements` drops unknown ids, wrong-spot pieces and over-count, first spots winning
  - `placeDecor` place, swap, empty and the three refusals
  - the first placement writes kind 19 to home pets only, and two first placements in one day merge into one entry
  - `decorPlaced` and the decor payout on settle
  - `decorFind` on its own stream: skipped when scared, at a place with no piece, or on a v0.6.0 trip
  - the snack decor uses no `env` draw
- **Gift:**
  - a decor gift encodes as type 3 and round-trips
  - a code with type byte 4 says `'newer-version'`, and an unknown decor id says `'unknown-content'`
  - starters and placed copies can't be given; `takeGift` adds to `decor`
  - the frozen sharecode fixtures still decode
- **Save:** `decor`, `yard`, `decorUsed` and `Loot.decorId` round-trip. Junk is dropped as specified, never fatal (except a bad `decorId`). Absent stays absent (m17 still migrates to itself). Each field alone keeps a backup at schema 1. A transfer round-trip keeps them.
- **Render:**
  - `drawBackdrop` and `Scene` with no decor or an empty list make exactly v0.17.0's calls
  - back decor is drawn after `drawFestivalDeco` and before the hills
  - every ground piece is drawn between pets by feet y, and `yardLayout.test.ts` pins the spots against the 4-pet layout
  - the decor sheet has 20 cells in DECOR order, in `DECOR_COLORS` only, with each cell pinned by digest; every other sheet is unchanged
  - a yard postcard with decor draws it before the pet, and a spot postcard draws none
- **UI:**
  - the Coop "Decorate" button is in the body, not the header
  - the Decorate screen: choose a spot by button and by canvas tap, place, swap, take away, the left counts, a disabled piece at 0, the "Still to find" source lines, and keyboard use
  - the titles wall decor prize and the title toast
  - the snack toast, the report loot, the gift rows and link, the festival second prize line, and diary kind 19
- **e2e (360 px, offline, `timezoneId: 'UTC'`):**
  - **Decorate.** A fresh coop: Decorate → "Yard 1: empty" → "Flower Pot (1 left)" → "Yard 1: Flower Pot". Reload: still placed. The onboarded pet's diary shows "We made the coop extra cosy!" once.
  - **Gift.** A restored m18 coop sends a Mushroom Stool. A second fresh context takes it and sees it on the Decorate screen.
- **Compat:** v0.1.0 restores `backup.m18.json`.

## Left to the builder

- The 20 drawings, checked by eye in `#/dev/sprites` (a Decor strip over the yard in each season, with a festival on top).
- The edit-mode spot outlines.
- The exact spot geometry within the table above, if a piece looks wrong at a spot.
- The layout of the Decorate screen.

## Calls made

The owner's rulings (`.superpowers/roadmap/week8-rulings.md`), followed as given:

- Decorations are cosmetic pieces in the Coop screen's yard. They never change needs, trips, spars, games or prices, and spar sim v1 is untouched.
- A DECOR table of about 20 pieces at 2x in the existing style, append-only, with no real brands, characters or gnomes. Three starter pieces every coop has.
- Pieces come from every earlier system: rare trip finds from a separate seeded stream that never changes an existing draw; title rewards on new ACHIEVEMENTS rows only; Kitchen, Game night and festival milestones; one seasonal piece per season; and gift codes as a new item type byte 3, which older apps read as a newer version.
- Week 6's frozen festival payout is unchanged. The festival piece is a second prize from new behaviour (a new title) shown on the Festival screen.
- A fixed grid of spots (8 yard and 2 back), so the layout works at every width. Pets go in front of or behind pieces by depth, and pieces never block a tap on a pet.
- A "Decorate" button on the Coop screen opens an edit mode: tap a spot, then pick a piece or take it away. Each copy can be placed once. It is touch-friendly at 360 px and keyboard accessible.
- Optional, validated save fields for owned counts and the layout. Unknown ids are dropped from the layout and are never fatal. Schema 2 impact decided per the rule.
- Yard postcards show decorations. Decor is not in share codes, except as a gift. Transfer v1 carries the save as usual.
- A diary kind "We made the coop extra cosy!" when a piece is first placed, merged by day. A title for placing N pieces.
- Draw order: sky, season, festival bunting, back decor, hills, then ground decor and pets by depth.
- The fixture is `save.m18.json`, built from m17 on disk. The version is 0.18.0. This is the last week, so the roadmap table gets week 8's status and a closing note.

My calls (each with its cost if wrong):

- **20 pieces: 3 starters, 5 trip pieces (one per place), 4 season pieces, 8 title pieces.** Cost: frozen. A later week adds pieces only by appending, and a place or season that gets a second piece needs a new rule for the pick.
- **`spot` is a frozen column (`ground` or `back`), and only 3 pieces are back pieces** (Kite, Pennant String, Star Lamp). Cost: a new player's hilltop spots stay empty until a Cloud Peaks find or a title. A back piece can never sit on the grass.
- **Spot indexes 0 to 9 and their kinds freeze. The positions are art data.** Cost: more spots later must be appended as new indexes, and 10 spots is the most a v0.18.0 save knows.
- **Ground spots staggered by depth (feet 168 to 196), sorted with the pets.** That gives the depth the ruling asks for, and keeps every piece in view beside a full coop. Cost: a ground piece can partly cover an egg or a note, which still taps and still has its chip, and a lone pet walks behind most pieces.
- **24 × 24 cells drawn at 48 px in a 288 px yard.** Neighbouring front and back pieces overlap a little at different depths. Cost: small pieces have little detail.
- **Starters are implicit, like starter hats.** No save or `newCoop` change, and m17 migrates to itself. Cost: a starter's own copy can never be given away, and the count logic has two parts.
- **A piece's count is `found + starter`, and only found, unplaced copies are spare for gifts.** Cost: to give a placed piece, you take it out of the yard first.
- **The trip find is rolled at settlement for every trip with encounters, including trips planned on v0.17.0.** It only ever adds, from its own `'decor'` stream. Cost: a trip in flight at the update can bring a piece, which no earlier app would have given. No existing draw moves.
- **Trip find chance 0.08 and snack season-piece chance 0.1 a day.** About one place piece every 12 trips there, and one season piece about every 10 days. Cost: tuning only (not frozen).
- **Season pieces come with the daily snack, decided by a hash and not `env`.** They follow `seasonNow` (the stored hemisphere), so Off players get them too. Cost: an out-of-season piece waits for its season, up to nine months, unless a friend sends one. Duplicates arrive and can be placed twice or given away.
- **Every non-trip, non-season piece is paid by a new title (26 to 33), through the existing `settleAchievements`.** That gives one payout path, and the titles wall shows how to earn each one. Cost: the Titles count goes to 33, three tests that hard-code 25 are edited, and four new care titles make that group long.
- **Game night's piece needs 2 wins (Trophy Keeper).** Title 18 already covers 1 win and can't be given a prize. Cost: a solo player has to host two Game nights.
- **The festival piece is Party Planner, "Finish 5 festivals", on the existing `tally.festival`.** The payout code is untouched. Cost: it takes a new player five weeks, two more than "a few". Existing players who have finished 4 or more festivals already are one away.
- **Home Sweet Coop counts the spots filled now (`decorPlaced`), need 6.** That is 3 starters plus 3 found pieces. Cost: it measures the yard as it is, so a player can fill and empty spots to earn it. An earned title is kept.
- **Picnic Chef 25 dishes, Snuggle Expert 30 tucks, Ball Champ 40 balls, Best Buddies 2 Best Friends, Spar Star 25 spar wins.** Each is a step past an existing title. Cost: tuning that freezes with the rows.
- **Diary kind 19 is written only on each piece id's first placement (`decorUsed`), to every pet at home, merged per UTC day whatever the id.** Cost: one more optional list. Swapping pieces around later writes nothing.
- **`placeDecor` touches no pet state and has no sitter check.** The App already keeps the Decorate screen behind the sitter, as it does every screen but Settings. Cost: none. The sitter screen shows the yard read-only.
- **The Decorate screen is its own route (`#/decorate`), with spot buttons as well as canvas taps.** Back works, the keyboard works, and the Coop scene's tap logic stays as it is outside edit mode. Cost: one more route.
- **"Still to find" on the Decorate screen, not a Journal tab.** Cost: decor isn't in the Journal.
- **Layout validation in `migrate` is shape, known id and spot kind. Over-count is trimmed when drawing.** Cost: a damaged save can keep an over-counted layout that draws fewer pieces, until the player edits it.
- **Unknown ids in `decor` counts are kept, and unknown ids in `yard` are dropped, as ruled.** Cost: a v0.19.0 save opened on v0.18.0 loses the newer pieces' spots (their counts survive).
- **No decor field makes a backup schema 2.** Cost: a v0.1.0 restore drops the decorations, as it drops hats and titles.
- **Gift type 3 reuses the item id u8 and count 1 to 5.** Cost: decor ids stop at 255, like every gift item.
- **"Snowman" plurals as "Snowmen"**: one rule added to the gift plural. Cost: none.
- **The pet page backdrop, spot postcards, arena and games show no decor.** Cost: the pet page yard looks bare next to the Coop.
- **Copy:** "Decorate", "Decorate the coop", "Tap a spot, then pick a piece. Decorations are just for looks.", "Hilltop {n}", "Yard {n}", "{spot}: {piece}", "{spot}: empty", "Pick a piece for {spot}", "{piece} ({n} left)", "Take it away", "No pieces for this spot yet.", "Still to find", "Every coop has one", "Found on trips to {place}", "Comes with the daily snack in {season}", "Earn the {title} title", "Done", "{name} found {a piece} for the coop!", "{A piece} came too, for the yard!", "We made the coop extra cosy!", "You got the {piece} too!", "Unlocks the {piece}", "Decorate the coop" (gift link), "Finish 5 festivals to win the Pennant String: {n} / 5", plus every row above. Cost: wording only, but the rows freeze.
