# Critter Coop v0.17.0 "Seasons": design

Status: draft, 2026-12-24. Roadmap week 7 (docs/superpowers/roadmap.md, item #12). The owner delegated every open question ("keep going"). The rulings are in `.superpowers/roadmap/week7-rulings.md`, and the calls are listed at the end.

## Why

The coop yard looks the same in July and in December. Seasons make the game feel like it lives alongside the player: blossom in spring, orange tufts in autumn, snow in winter, all worked out from the phone's date alone, so it works with no signal. Each season brings one special food (and a dish to cook from it), and a new trip spot, the Old Orchard, whose finds change with the season. That gives players a reason to come back across the year, not just across the week.

## Goals

1. **The yard follows the season.** The coop yard (Coop screen, pet page, sitter screen and yard postcards) is drawn in one of four looks, picked from the phone's local month. Northern is the default. Settings offers Northern, Southern (six months shifted) and Off (always today's summer look).
2. **Seasonal foods.** Four new foods, one per season, found only in their season: as a small extra find on any trip, and as an extra in the daily snack. Once owned they keep forever and can be eaten, cooked or gifted any time. The Kitchen gets one new dish per season made from that season's food.
3. **The Old Orchard.** One new trip spot, open all year, with its own icon, encounters and story. Its food table favours the current season's food, its opening story line changes with the season, and it holds four seasonal trinkets, each found there only in its own season.
4. **Diary and titles.** A pet at home when the season turns writes "The first snow!" (or the blossom, summer or autumn line). Two titles are added, Four Seasons and Orchard Keeper, each paying a new hat.
5. Offline only, and no change to any frozen format. Festivals and seasons stack: the festival decoration draws on top of the seasonal yard.

## Non-goals

- Seasons that change spar sim v1, game scoring, Kitchen gathering drops, goal rewards, spar rewards, Best-pet gifts, prices or any existing trip's draws.
- Seasonal looks for the mini-games, the spar arena, the Meadow screen or the trip-spot postcards. Only the coop yard changes.
- A seasonal look for the Old Orchard's own postcard backdrop (one scene all year).
- Guessing the hemisphere from the time zone. The player picks Southern.
- Pets that love or hate a seasonal food. The gene pools stay as they are.
- The Old Orchard as a runaway hideout.
- Weather, day and night, or holiday events.

## Anti-goals (a failure even if it works)

- Two phones with the same date, time zone and setting showing different seasons.
- Any trip at Mossy Woods, Crystal Caves, Cloud Peaks or Sunken Shore planning or deciding differently, draw for draw, from v0.16.0 (the seasonal find comes from its own stream at settlement).
- A new pet's genes, a new coop's starter stash, the daily snack's first food, a goal reward or bonus, a spar reward, a Best-pet gift or a festival bonus treat changing because foods or dishes were appended.
- The summer look (or Off) drawing even one pixel differently from v0.16.0's yard.
- A festival decoration hidden behind seasonal scenery.
- A season-change diary line written twice for one change, written for a pet away or run away, or written because the player switched hemisphere.
- A trip that crosses a season boundary paying the new season's food or trinket instead of the one it set out in.
- A backup v0.1.0 can't restore because of a seasons field.
- The Kitchen, or any new copy, saying "recipe".

## Constraints (from the roadmap's rules that never change)

- These never change: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table, existing content rows (FOODS 0 to 10, DISHES 1 to 7, PLACES 1 to 4 and their ENCOUNTERS, ENCOUNTER_PROMPTS 1 to 24, TRINKETS and TRINKET_PERKS 1 to 16, HATS 1 to 20, ACHIEVEMENTS 1 to 23, FESTIVALS), `species.ts`, transfer format v1, diary kinds 1 to 17, `HIDEOUT_PLACE_IDS`, and the `tally` key names.
- New save fields are optional and validated in `migrate`. A backup that v0.1.0 can't read safely says schema 2 (`readableByV010` in `src/store/backup.ts`).
- The release adds the frozen `tests/fixtures/save.m17.json` (built from the frozen `save.m16.json` on disk) and `tests/fixtures/backup.m17.json`.
- `navigate()`, never `location.hash`. `scripts/check-dist.mjs` must still pass. The version is 0.17.0.
- Releasing needs the owner's go-ahead for this change. A launch kit (`marketing/v0.17.0/`) follows.

## The design

### Which season

**The month.** Seasons use the phone's local month. In `src/core/day.ts`, `localMonth(now, offsetMin = tzOffset(now))` is `new Date(now - offsetMin * 60000).getUTCMonth()` (0 is January), the same offset rule as `localDay`.

**The rule.** Northern: March to May is spring, June to August summer, September to November autumn, December to February winter. Southern adds six months to the month first, so December is summer. The rule freezes at release. The boundary is midnight local time on the first of the month.

**The setting.** `settings.seasons?: { south?: boolean; off?: boolean }`, following the `settings.comfort` pattern. The mode is `off` when `off` is true, else `south` when `south` is true, else `north`. Settings gets a **Seasons** panel with three `aria-pressed` buttons: Northern, Southern and Off.
- Northern stores `{ south: false, off: false }`, Southern `{ south: true, off: false }`, and Off sets `off: true` and keeps `south` as it was.
- **Off turns off the look only.** The yard keeps today's summer look and no season-change diary lines are written. Seasonal foods, dishes and Orchard trinkets still follow the calendar of the stored hemisphere, so an Off player can still collect everything.

`seasonNow(settings, now)` gives the season of the stored hemisphere (whatever the mode). `seasonLook(settings, now)` gives the season key, or `undefined` when Off. Both live in a new `src/core/season.ts`.

**The clock.** As with festivals, changing the phone's clock or time zone can change the season. That is accepted (offline game, no anti-cheat).

### The seasons table

`SEASONS` in a new `src/data/seasons.ts`, append-only and registered in `CONTENT_TABLES`. A row is `{ id, key, name, food, dish, trinket, diary, orchard }`. `diary` is the season-change diary line. `orchard` is the Old Orchard's opening line (a story template).

| id | key | name | food | dish | trinket | diary | orchard |
|---|---|---|---|---|---|---|---|
| 1 | `spring` | Spring | 11 Strawberry | 8 Strawberry Jam | 17 Blossom Sprig | The blossoms are out! | {name} danced under the apple blossom. |
| 2 | `summer` | Summer | 12 Watermelon | 9 Melon Cooler | 18 Firefly Jar | Summer is here! | {name} napped in the shade of the apple trees. |
| 3 | `autumn` | Autumn | 13 Apple | 10 Apple Crumble | 19 Golden Leaf | The leaves are turning! | {name} crunched through a pile of red leaves. |
| 4 | `winter` | Winter | 14 Chestnut | 11 Honey Chestnuts | 20 Tiny Mitten | The first snow! | {name} left tiny tracks in the snow between the bare trees. |

Every column freezes at release. A food, dish or trinket appears in at most one row.

### Seasonal foods and dishes

**FOODS** (appended, frozen at release):

| id | key | name | basic | hunger | fun |
|---|---|---|---|---|---|
| 11 | `strawberry` | Strawberry | false | 48 | 14 |
| 12 | `watermelon` | Watermelon | false | 52 | 13 |
| 13 | `apple` | Apple | false | 50 | 12 |
| 14 | `chestnut` | Chestnut | false | 58 | 9 |

**DISHES** (appended, frozen at release). None is hearty, since none uses an expedition-only food (5, 6 or 7):

| id | key | name | ingredients | hearty |
|---|---|---|---|---|
| 8 | `strawberry-jam` | Strawberry Jam | 2 Strawberry, 1 Glowberry | false |
| 9 | `melon-cooler` | Melon Cooler | 2 Watermelon, 1 Starfruit | false |
| 10 | `apple-crumble` | Apple Crumble | 2 Apple, 1 Crunch Beetle | false |
| 11 | `honey-chestnuts` | Honey Chestnuts | 2 Chestnut, 1 Honeycomb | false |

**The classic pools.** Every place that draws from "all special foods" or "all dishes" today would draw differently once rows are appended. Two frozen id lists stop that:
- `CLASSIC_FOOD_IDS = [1, 2, …, 10]` in `src/data/foods.ts`, with `CLASSIC_FOODS`.
- `CLASSIC_DISH_IDS = [1, 2, …, 7]` in `src/data/dishes.ts`, with `CLASSIC_DISHES`.

These callers switch to them, with identical results:
- `src/core/generate.ts` `NON_BASIC_FOODS` (favourite and hated food)
- `src/core/coop.ts` `SPECIAL_FOODS` (the starter stash and the daily snack's food)
- `src/core/goals.ts` `goalReward` and `goalBonus`
- `src/core/sparOps.ts` spar reward food
- `src/core/bondOps.ts` `collectGift`
- `src/core/festival.ts` `festivalBonus`

A test pins each one's output for fixed seeds, as captured on the v0.16.0 code before the edit. Gift codes, the food picker, the stash and the Cookbook keep reading the full tables, so seasonal items can be eaten, cooked, shown and gifted like any other. Gift codes already carry food, dish and trinket ids, and an older app reading a new id says "newer version", as it does today.

**Where seasonal foods come from.** Only in their season (by `seasonNow`):
1. **Any trip** (all five places): a seasonal find at settlement. See "Trips" below.
2. **The Old Orchard's food table** adds the season's food (see below).
3. **The daily snack.** When `tick` gives the day's snack, it also gives one of the season's food when `hash32('season-treat', hexToBytes(coopId), day) / 2^32 < TUNING.seasonTreatChance` (0.25). This draws nothing from `env`, so the first snack is the same food as before. The `treat` event gains an optional `extra: foodId`, and the toast says "A snack arrived: Glowberry, and a Chestnut for winter!".

The Kitchen gathering games, goals, spars and Best-pet gifts never give seasonal foods.

**The Kitchen.** The Stash lists the ten classic foods as now, plus each seasonal food the coop holds or that is in season now. Under the Stash, a hint says "In season: Chestnut". The Cookbook lists all eleven dishes as it lists the seven today. A seasonal dish can be cooked in any season from foods already owned.

### The Old Orchard

**PLACES** row 5 (appended, frozen at release): `{ id: 5, key: 'old-orchard', name: 'Old Orchard', hazards: ['heights', 'bugs'], trinkets: [17, 18, 19, 20] }`. `PlaceKey` gains `'old-orchard'`. `HIDEOUT_PLACE_IDS` stays `[1, 2, 3, 4]`, so no existing runaway's hideout moves.

**PLACE_TUNING** (appended, tuning, not frozen): `'old-orchard': { durationMs: 1_800_000, encounters: 2, difficulty: 40, eggChance: 0.15, trinketChance: 0.3, eggs: [[8, 1], [7, 1], [11, 1]], foods: [[1, 2], [3, 2], [9, 1], [5, 1]], seasonWeight: 4 }`. That is a 30-minute trip with Hedgehog, Red Panda and Jackalope eggs. `PlaceTuning` gains an optional `seasonWeight?: number`, which marks a **seasonal place**.

**ENCOUNTERS** `'old-orchard'` (appended, frozen at release). Brawn leads, with two hazard encounters, like the other places:

| key | stat | fear | win | lose |
|---|---|---|---|---|
| `windfall` | brawn | | {name} rolled a giant windfall apple off the path with one big push. | {name} pushed the giant apple, and it rolled right back. |
| `stuck-cart` | brawn | | {name} heaved the wheelbarrow out of the mud. Squelch! | {name} tugged at the wheelbarrow and sat down in the mud. |
| `apple-shake` | brawn | | {name} shook the tree, and fruit came tumbling down. | {name} shook the tree, and only one leaf fell. On their nose. |
| `scarecrow` | charm | | {name} said hello to the old scarecrow, and a crow dropped them a gift. | {name} waved at the scarecrow, and its hat fell off. Oops. |
| `tall-ladder` | speed | heights | {name} scampered up the ladder and back down before looking. | {name} froze halfway up the ladder and came down one rung at a time. |
| `wasp-tree` | wits | bugs | {name} heard the buzzing early and took the long way round. | {name} wandered under the buzzing tree and ran off, swatting. |

**ENCOUNTER_PROMPTS** 25 to 30 (appended, frozen at release):

| id | key | text |
|---|---|---|
| 25 | `windfall` | A giant windfall apple blocks the path. It will take a good shove. |
| 26 | `stuck-cart` | A wheelbarrow is stuck fast in the mud! |
| 27 | `apple-shake` | The best fruit hangs high. Maybe a big shake of the trunk? |
| 28 | `scarecrow` | An old scarecrow leans over the path. {name} wonders if it is friendly. |
| 29 | `tall-ladder` | A tall ladder leans on a tree. Up and down quick, before looking down! |
| 30 | `wasp-tree` | One tree is buzzing loudly. {name} needs a clever way round. |

**TRINKETS** 17 to 20 (appended, place 5, frozen at release), each with a **TRINKET_PERKS** row using only perk kinds that already exist:

| id | key | name | season | perk text | effect |
|---|---|---|---|---|---|
| 17 | `blossom-sprig` | Blossom Sprig | spring | Spots eggs | `{ eggChance: 0.05 }` |
| 18 | `firefly-jar` | Firefly Jar | summer | Sleeps better | `{ sleepMul: 1.25 }` |
| 19 | `golden-leaf` | Golden Leaf | autumn | Brings more food | `{ extraFood: true }` |
| 20 | `tiny-mitten` | Tiny Mitten | winter | Tires slower | `{ needsMul: { energy: 0.8 } }` |

As with every trinket, these never affect spars.

**What changes with the season at a seasonal place** (season = the trip's `seasonAtStart`, below):
- **Food table.** `foodTable(placeKey, season)` is the place's `foods` plus `[season's food, seasonWeight]`. Encounter wins and the consolation find draw from it. At the Orchard, the season's food is 4 of 10 weight.
- **Trinkets.** `trinketPool(place, season)` is the place's trinkets whose season is this season: exactly one. The trinket roll is unchanged. On a hit, the pick is from that pool.
- **Opening line.** The trip's first step is an aside with the season's `orchard` line, added before any other step. It draws nothing.

For a place without `seasonWeight`, `foodTable` is its `foods` and `trinketPool` its `trinkets`, unchanged. So places 1 to 4 plan and decide draw for draw as before.

**Art.** The Old Orchard gets an icon cell appended to `art/sprites/expedition.txt` after `signpost` (cell 7), in the existing `EXPEDITION_COLORS` only. Suggested: a round leaf-and-sprout tree with gold fruit, a dusk trunk and a cream fence. `ExpeditionIcon` and `EXPEDITION_ICONS` append `'old-orchard'`, and `npm run sprites` rewrites `expedition.png` (224 × 32). It is used everywhere a place icon is used: the Quest card, the report, the Journal and postcard props. Postcards get `SPOT_SCENES[5]`, a sunny orchard scene (suggested: mint sky, frost haze, leaf hills, sprout ground; one look all year).

### Trips

**Snapshot.** `Expedition.seasonAtStart?: number` is the season id when the trip was planned. `sendOnTrip` passes `season: seasonNow(coop.settings, now).id` to `planExpedition`, which stores it. Every later draw reads the snapshot, so a trip that crosses the first of a month still pays the season it set out in. Trips planned by older versions have no `seasonAtStart` and get no seasonal anything.

**The seasonal find (every place).** At settlement, `finishExpedition` runs the consolation as today, then `seasonFind`:
- It applies only when the trip has `encounters`, wasn't cut short by a scare, and `seasonAtStart` is a known season.
- The draws come from a new stream `createRng(hash32('season', seed))`. With chance `TUNING.seasonFindChance` (0.1), the trip gains 1 of the season's food and a `find` step just before the home step: "{name} found {food}, fresh for {season}!", with the season name in lower case.

No existing stream is touched. Team trips work the same way.

### The look

**Scenery** (`src/render/scenery.ts`, art data, not frozen): `SEASON_LOOKS: Record<SeasonKey, YardLook>`, where `YardLook` is `SceneColors` plus the tuft colour, two petal colours, the flower heart and a `touch` (`'none' | 'blossom' | 'leaves' | 'snow'`). `yardLook(undefined)` and `yardLook('summer')` are exactly today's `YARD_COLORS` and flower colours. Suggested looks:
- **Spring:** today's colours, with pink blossom dots dithered over the hills and a few pink petals drifting in the sky.
- **Summer:** today's colours.
- **Autumn:** gold hills, orange tufts, orange and gold flowers like fallen leaves, and a few orange leaves drifting.
- **Winter:** a frost sky with a cream haze, frost hills with cream caps, a cream snow ground with dusk tufts, no flowers, and a few cream flakes drifting.

All of these come from the 16-colour palette. Drifting bits move like clouds and hold still under reduced motion.

**Draw order** in `drawBackdrop`:
1. sky
2. sun
3. clouds
4. `drawSeasonSky` (drifting petals, leaves or flakes)
5. `drawFestivalDeco`
6. hills
7. `drawSeasonHills` (blossom dots or snow caps)
8. ground

So the festival decoration is always on top of seasonal scenery. Seasonal sky bits stay above `groundY - DECO_FLOOR`, like the decoration.

**Where.** The Coop `Scene`, the sitter screen's `Scene`, the pet page backdrop and yard postcards pass `seasonLook(c.settings, now)`. The mini-games (`HopGame`, `SnackCatchGame`) and the spar arena pass nothing and look as they do today. On a postcard the yard is drawn still (tMs 0, reduced motion).

### Season-change diary line

**Kind 18** (`DK.season`). The entry is `{ at, k: 18, a: seasonId }`, and its text is that season's `diary` line. An unknown id says "The season changed!". It never merges and isn't in `DIARY_KEEP`.

**When.** `CoopState.season?: number` is the season the coop last noted. `noteSeason(coop, now)` runs at the end of `tick`:
- When the mode is Off, or the pet sitter is on, nothing happens.
- When `season` is absent (the first tick after updating, or a new coop), it is set silently.
- When it differs from `seasonNow(...).id`, it is updated and every pet that is home (`place === 'coop'`, no `away`, no `ranAwayAt`) gets a kind 18 entry at `now`.
- `setSeasons` sets `season` to the new current season (unless the new mode is Off), so switching hemisphere, or turning seasons back on, never writes a line.

One change writes one entry per home pet, once, because the marker moves in the same write.

### Titles and hats

**HATS** 21 and 22 (appended, frozen at release), drawn with week 5's pipeline (`art/sprites/hats.txt` and `hats-adult.txt`, one cell each in id order, `npm run sprites`). They use only the 8 `HAT_COLORS`, `HAT_ANCHORS` is unchanged, and like the festival hats they stay inside the frame's own columns (baby head hats at most 12 px wide, adult at most 18).

| id | key | name | spot | look |
|---|---|---|---|---|
| 21 | `bobble-hat` | Bobble Hat | head | teal knit with a cream band and a cream bobble |
| 22 | `apple-cap` | Apple Cap | head | a rose apple worn as a cap, teal leaf, dusk stalk |

**ACHIEVEMENTS** 24 and 25 (appended, frozen at release). `AchievementMetric` gains `seasonFoods` and `seasonTrinkets`:

| id | key | group | title | how-to | metric | need | hat |
|---|---|---|---|---|---|---|---|
| 24 | `four-seasons` | kitchen | Four Seasons | Have all four seasonal foods at once | `seasonFoods` | 4 | 21 |
| 25 | `orchard-keeper` | trip | Orchard Keeper | Find all four Old Orchard trinkets | `seasonTrinkets` | 4 | 22 |

- `metricValue(coop, 'seasonFoods')` is the number of `SEASONS` whose food the coop holds now (`inventory > 0`).
- `metricValue(coop, 'seasonTrinkets')` is the number whose trinket the coop holds now.

Both are earned through the usual settle in `applyOp` and toast like any title. No tally key is added. The Titles count goes to 25.

### Seasons in the UI

- **Settings.** A "Seasons" panel after the Comfort panel holds three buttons ("Northern", "Southern", "Off"), the line "It's {season} at the coop." (lower case) or, when Off, "Seasons are off: the coop keeps its summer look, but seasonal foods still come and go.", and the hint "Seasons follow your phone's date. Pick Southern if you live south of the equator."
- **Quest and Team trip cards.** A seasonal place's card adds "In season: {food}".
- **Kitchen.** "In season: {food}" under the Stash, as above.
- **Journal, Trinkets tab.** The Old Orchard group lists its four trinkets. An unfound seasonal trinket's row adds the hint "Found in {season}". The count reads "of 20".
- **Toast.** The daily snack toast, as above.

## Testing

- **Season maths:**
  - `localMonth` at 23:59 on the last day of a month and at 00:00 on the first, at offsets −840, 0 and 600
  - the month table north and south
  - Off keeps `seasonNow` but makes `seasonLook` undefined
  - two offsets on the same local date agree
- **Content:**
  - every new row exactly as above (FOODS 11 to 14, DISHES 8 to 11, SEASONS, PLACES 5, ENCOUNTERS, prompts 25 to 30, TRINKETS and perks 17 to 20, HATS 21 to 22, ACHIEVEMENTS 24 to 25)
  - each season's food, dish and trinket exist and appear in one row only, and each seasonal dish uses its season's food
  - `CLASSIC_FOOD_IDS` and `CLASSIC_DISH_IDS` as above
  - no new text says "recipe"
- **Pools:** each switched caller gives the v0.16.0 result for fixed seeds.
- **Trips:**
  - places 1 to 4 plan and decide identically with and without a season, apart from `seasonAtStart`
  - the Orchard's opening line, food table and trinket pool follow `seasonAtStart`
  - `seasonFind` uses its own stream, is skipped when scared or with no season, and adds one food and one step before home
  - a trip planned in winter and settled in spring pays a Chestnut
- **Core:**
  - `noteSeason` is silent on first sight, writes once per change to home pets only, and does nothing when Off or under the sitter
  - `setSeasons` for each mode sets the marker silently
  - the daily snack extra uses no `env` draw and adds the season's food
  - the metrics count held seasonal foods and trinkets
- **Save:** `settings.seasons`, `season` and `seasonAtStart` round-trip, damaged input is dropped (never fatal, except a non-integer `seasonAtStart`, which fails like a bad `difficultyAtStart`), and absent stays absent (m16 still migrates to itself). Each of these, hats 21 and 22, and titles 24 and 25 alone keep a backup at schema 1. A seasonal food in the stash makes it schema 2.
- **Render:**
  - `drawBackdrop` with no season and with `'summer'` makes exactly the same canvas calls as v0.16.0
  - each season paints only palette colours
  - seasonal sky bits stay above `groundY - DECO_FLOOR`
  - the festival decoration is drawn after the season's sky bits and before the hills
  - reduced motion holds the bits still
  - the expedition sheet has 7 cells
  - hats 21 and 22 pass every hat limit
- **UI:** the Seasons panel (default Northern, each press saves and shows its line), Kitchen "In season", the Quest card line, the Journal "Found in" hint and count, diary kind 18 text, the snack toast with an extra, and Scene and postcard receiving the season.
- **e2e (360 px, offline, `timezoneId: 'UTC'`):**
  - **Settings.** A fresh coop on Wed 2026-12-23 shows Northern and "It's winter at the coop.". The Kitchen shows "In season: Chestnut". Southern then shows summer and Watermelon, Off shows its line, and the choice survives a reload.
  - **The Orchard.** A restored m16 coop in March sends Rowan to the Old Orchard ("30 min", "In season: Strawberry"). After the trip the report shows "Rowan danced under the apple blossom.".
  - **The diary.** A restored m16 coop with `season: 4` opened in March shows "The blossoms are out!" in Rowan's diary.
- **Compat:** v0.1.0 restores `backup.m17.json`.

## Left to the builder

- The four yard looks and their touches, within the palette and the limits above, checked by eye in `#/dev/sprites`.
- The Old Orchard icon and its postcard scene colours.
- The two hat drawings, checked by eye in `scripts/hat-preview.mjs`.
- The layout of the Seasons panel and the "In season" lines.

## Calls made

The owner's rulings (`.superpowers/roadmap/week7-rulings.md`), followed as given:

- The season comes from the local date only, by month: northern spring is March to May, summer June to August, autumn September to November and winter December to February.
- A Settings choice of Northern (the default), Southern (six months shifted) or Off (always today's look), stored as an optional validated settings field like `settings.comfort`.
- Per-season yard colours and touches through the scenery's optional colours. Cosmetic only, and yard postcards follow the season.
- One new food per season, appended to FOODS, found only in its season: a small extra chance on any trip, and a chance with the daily snack. Owned foods keep forever and can be eaten or gifted any time.
- One new dish per season, using that season's food (in scope). The Kitchen never says "recipe".
- One new place, open all year, whose finds and one story line vary with the season, with its food table favouring the season's food, its own expedition art, and appended encounter, story and PLACE_TUNING rows. Four seasonal trinkets, each found there only in its season.
- A diary kind for the first day a pet is home in a new season, one per change.
- The "Four Seasons" title (have all four seasonal foods), plus seasonal hats from week 5's pipeline.
- Festivals and seasons stack, with the decoration drawn on top.
- The fixture is `save.m17.json`, built from m16 on disk. The version is 0.17.0.

My calls (each with its cost if wrong):

- **Frozen classic pools (`CLASSIC_FOOD_IDS`, `CLASSIC_DISH_IDS`) for every existing "any special food" or "any dish" draw.** Without them, appending would change new pets' genes, starter stashes, goal and festival treats, spar rewards and Best-pet gifts. Cost: seasonal foods are never a pet's favourite or a goal reward, and a later year-round food must decide whether to join a pool through a new list.
- **Off turns off the look and the diary line only. Finds still follow the stored hemisphere.** Cost: an Off player in December still finds Chestnuts under a summer sky. The alternative locks Off players out of four foods, four trinkets and two titles.
- **No hemisphere guess from the time zone.** Cost: southern players must find the setting. The hint on the panel says so.
- **Season ids 1 to 4 in table order, stored in saves (`season`, `seasonAtStart`, diary `a`).** Cost: frozen.
- **The trip snapshots its season (`seasonAtStart`).** It is consistent with trips deciding from snapshots. Cost: one more optional trip field.
- **The seasonal find for all places comes at settlement from a new `'season'` stream.** Nothing in the plan changes for places 1 to 4. Cost: the find is decided at the end and is lost when a pet is scared.
- **Find chance 0.1 per trip, snack extra 0.25 per day, Orchard weight 4 of 10.** About 15 to 25 seasonal foods a season for a daily player. Cost: tuning only (not frozen).
- **The snack extra is decided by a hash, not `env`.** It is added on top of the usual snack. Cost: some days give two foods. In exchange, the first food and every `env` draw are unchanged.
- **The Orchard is "Old Orchard", 30 minutes, brawn-led, with Heights and Bugs, and Hedgehog, Red Panda and Jackalope eggs.** Cost: it adds no new egg species, so it isn't the place to go for new pets.
- **The Orchard's trinket roll picks only the current season's trinket.** Cost: each trinket can take up to a year to find. That is the point of Orchard Keeper.
- **The Orchard's opening line is a fixed first aside that draws nothing.** Cost: every Orchard trip in a season opens the same way.
- **The Old Orchard is not a runaway hideout** (`HIDEOUT_PLACE_IDS` unchanged). Appending would move existing runaways' hideouts. Cost: none.
- **Seasonal trinket perks reuse existing kinds:** eggs for spring, sleep for summer, food for autumn, tiring slower for winter. Cost: no new perk ideas this week.
- **Dishes are not hearty, and the hearty rule (an expedition-only ingredient) holds.** Cost: none.
- **Coop-level `season` marker, silent on first sight and on a hemisphere switch.** Pets away when the season turns miss that line. Cost: one optional field, and a missed line now and then. Per-pet markers would cost a field on every pet.
- **No season lines under the pet sitter.** The marker waits, so the line comes on the first tick after the sitter leaves. Cost: none.
- **Four Seasons counts foods held at once, as ruled ("have").** Cost: it can take a year, or a southern friend's gift. Eating the last Strawberry delays it, but an earned title is kept.
- **Orchard Keeper (title 25) pays the Apple Cap. Four Seasons pays the Bobble Hat.** Both are head hats in the existing colours. Cost: the Titles count goes to 25, and three tests that hard-code 23 are updated.
- **Only the coop yard follows the season.** The mini-games, arena, Meadow screen and spot postcards stay as they are. Cost: less seasonal colour, but no game's readability changes.
- **Seasonal copy:** "Seasons", "Northern", "Southern", "Off", "It's {season} at the coop.", "Seasons are off: the coop keeps its summer look, but seasonal foods still come and go.", "Seasons follow your phone's date. Pick Southern if you live south of the equator.", "In season: {food}", "Found in {season}", "A snack arrived: {food}, and a {extra} for {season}!", "{name} found {food}, fresh for {season}!", "The season changed!", plus the SEASONS lines and every row above. Cost: wording only, but the rows freeze.
