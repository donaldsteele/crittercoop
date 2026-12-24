# Critter Coop v0.15.0 "Dress up": design

Status: draft, 2026-12-24. Roadmap week 5 (docs/superpowers/roadmap.md, items #10 and #8). The owner delegated every open question ("keep going"); the rulings are in `.superpowers/roadmap/week5-rulings.md` and the calls are listed at the end.

## Why

Pets can wear a trinket, but a trinket is a perk, not a look: nothing changes on the pet. And the game keeps a lot of history (medals, Bond, trips, spars, Game nights, gifts) without ever saying "look how far you've come". "Dress up" adds hats a pet visibly wears everywhere it is drawn, and a wall of lifetime titles that turns that history into goals. Titles pay out hats, so the two features feed each other, and next week's festivals get a reward table to add to.

## Goals

1. **Hats.** Any pet can wear one hat (or neck accessory) the coop has unlocked. The hat is drawn on the pet on the pet page, in the coop yard, in the Meadow, on postcards and in every game and spar view that draws your own pet. Three starter hats from the first load; nine more from titles.
2. **Titles wall.** A Journal tab lists 22 lifetime achievements, each with its title, a one-line how-to and progress ("7 / 10"). Earning one unlocks its title (and for nine of them, a hat). The player picks one earned title to show under the coop name.
3. Offline only, purely cosmetic, and no change to any frozen format.

## Non-goals

- Gifting hats (it needs a new gift item type byte; a later idea, appended to kind 5's type list).
- Hats or titles in share, spar, team, Game night or transfer codes. Friends see your pet without its hat.
- More than one hat slot, hat colours per pet, or hats that change stats, needs, trips, spars, Bond or games.
- Achievements that pay food, dishes or trinkets.
- Re-fitting canvases for hats: no pet is drawn smaller to make room for a hat.

## Anti-goals (a failure even if it works)

- A hat that covers a pet's eyes, floats off its head, or is clipped by a canvas edge on the pet page or in the coop yard.
- A hat that sits right on idle but wrong when the pet sleeps, eats, is sad or happy.
- An existing player flooded with one toast per title on update.
- A title lost or re-announced because a write went stale or a tab reloaded.
- A save, backup or code an older version misreads, or a change to a frozen format.
- The Kitchen, or any new copy, saying "recipe".

## Constraints (from the roadmap's rules that never change)

- Share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table, existing content rows, `species.ts`, transfer format v1 and diary kinds 1 to 15 never change.
- New save fields are optional and validated in `migrate`. A backup that v0.1.0 can't read safely says schema 2 (`readableByV010` in `src/store/backup.ts`).
- The release adds the frozen `tests/fixtures/save.m15.json` (built from the frozen `save.m14.json` on disk) and `tests/fixtures/backup.m15.json`.
- `navigate()`, never `location.hash`. `scripts/check-dist.mjs` must still pass.
- Releasing needs the owner's go-ahead for this change. A launch kit (`marketing/v0.15.0/`) follows.

## The design

### Hats

**The table.** `HATS` in a new `src/data/hats.ts`, append-only and registered in `CONTENT_TABLES`. A row is `{ id, key, name, spot, starter? }`. `spot` is `'head'` (sits on top of the head) or `'neck'` (a scarf, bandana or bow tie under the chin). Hats and accessories share the one slot.

| id | key | name | spot | how you get it |
|---|---|---|---|---|
| 1 | `party-hat` | Party Hat | head | starter |
| 2 | `daisy` | Daisy Clip | head | starter |
| 3 | `bandana` | Bandana | neck | starter |
| 4 | `top-hat` | Top Hat | head | title 21 Naturalist |
| 5 | `nightcap` | Nightcap | head | title 5 Sandman |
| 6 | `crown` | Little Crown | head | title 17 League Champion |
| 7 | `chef-hat` | Chef's Hat | head | title 12 Head Chef |
| 8 | `explorer-hat` | Explorer's Hat | head | title 8 Explorer |
| 9 | `big-bow` | Big Bow | head | title 4 Gentle Paws |
| 10 | `scarf` | Snug Scarf | neck | title 6 Best Friend |
| 11 | `bow-tie` | Bow Tie | neck | title 19 Social Butterfly |
| 12 | `star-hat` | Star Hat | head | title 3 Gold Star |

Ids, keys, names and spots freeze at release.

**Owned hats.** The coop owns the starter hats always (derived, never stored) plus every id in `CoopState.hats`. Earning a title with a hat appends it to `hats`. Any pet can wear any owned hat, as many pets as like the same one. There are no counts.

**Wearing.** `PetLife.hat` holds the worn hat id. The Pet screen gets a Hat row under the Wearing (trinket) row: "Hat: Party Hat" with "Choose a hat" / "Change hat", a picker of owned hats (each with its small picture), and "Take it off". A pet away on a trip or one that ran away can't change hats. In the Meadow or asleep it can. Hats never touch needs, stats, Bond, trips, spars or games: `wearHat` doesn't even advance the pet.

**Diary.** The first time a pet wears a given hat, its diary gets kind 16, `{ k: 16, a: hatId }`: "I tried on my new Daisy Clip!". Several new hats on one UTC day merge into one entry: "I tried on 3 new hats today!". Kind 16 merges by day alone, not by `a` (`DIARY_MERGE_ANY_A`). To know "first time" after a merge, the pet keeps `PetLife.hatsTried`, the hat ids it has worn.

**Codes.** Hats don't travel. A copy, egg, spar or team code carries no hat, so a friend sees the pet bare. The Share screen says "Hats stay at home." under the pet when it wears one.

### Drawing hats

**Art.** Two fixed-colour sheets built by `scripts/build-sprites.mjs` from text grids, like `overlays.png`:
- `art/sprites/hats.txt` → `public/sprites/hats.png`: one 16 × 16 art px cell per hat (8 layout px), drawn over baby art.
- `art/sprites/hats-adult.txt` → `public/sprites/hats-adult.png`: one 24 × 24 cell per hat (12 layout px), drawn over adult art.

Cells follow `HATS` order (the script reads the keys from `src/data/hats.ts`). Both sheets use `HAT_COLORS`: role chars 1 to 8 map to plum, rose, gold, teal, cream, lavender, dusk and sand. They are drawn as they are, never recoloured, so a hat looks the same on every pet. Each hat is drawn twice, at baby and adult size, in the game's 2x pixel style: a 1 px plum outline, two tones per colour, no anti-aliasing. Every hat sits at the bottom centre of its cell. Its lowest row is the brim (or a neck item's lowest edge).

**Anchors.** A new data table, `HAT_ANCHORS` in `src/data/hatAnchors.ts` (`species.ts` is frozen). Per species key and stage (`baby`, `adult`) and per spot (`head`, `neck`), it holds an `[x, y]` point in that stage's frame art px for `idle` (used for `idle0` and `idle1`). It may hold more points for `eat`, `sleep`, `happy` and `sad` where the head moves (a missing frame uses `idle`).
- `x` is the head's centre line, as the column boundary the hat is centred on.
- `y` is the art row the hat's bottom row covers.

`HAT_ANCHORS` is art data, not content: it is not in `CONTENT_TABLES`, no save refers to it, and it can be retuned in any release.

**Placement.** Hat cell `c` art px on a frame of `F` art px, anchor `[ax, ay]`. The cell's top-left in frame art px is `(ax - c/2, ay + 1 - c)`, mirrored to `F - ax` when the pose is flipped (the hat flips too). It is drawn at the pet's own art density (`s / ART_SCALE` canvas units per art px), so hat pixels line up with pet pixels. It moves with the pose's hop, peek and sway, and is drawn after the pet and before its overlay.

**Limits, pinned by tests over every species, stage, frame, spot and hat:**
- the anchor pixel is part of the pet
- a head hat's bottom row is above the frame's first eye row; a neck item's top row is below the last eye row (frames without eye pixels skip this check)
- no hat rises more than `HAT_RISE` = 1 layout px (2 art px) above the frame's top row
- no hat reaches more than `HAT_SIDE` = 2 layout px past either side of the frame

Those limits sit inside the reach every moving canvas already leaves for hops and overlays, so `reach` changes form (`HOP_RISE + HAT_RISE`) but not value, and no pet is drawn smaller.

**Where.** `drawPet` and `drawPetStill` draw `entry.life.hat` when it is a known hat. That covers:
- the pet page, the coop yard (Scene), the Meadow
- postcards (`drawPostcard` uses `drawPetStill`)
- Combine, the mini-games, and your own pet in spar views

Friends' pets (`displayEntry`, decoded codes) have no `hat` and draw bare. The family tree's small portraits pass `{ hat: false }`, since their canvas is exactly sprite-sized. No screen draws a pet on a trip, so there is no trip art to change.

**Making the art.** A `node scripts/hat-preview.mjs` contact sheet draws every species, both stages and five frames with a chosen hat (or every hat at idle). The implementer looks at it as a PNG. Its `--suggest` mode prints starting anchors from the art: `x` = the centre between the eye pixels, `y` = the first opaque row at that column, and for the neck, 2 rows under the last eye row. These are then tuned by eye. The dev sprite gallery (`#/dev/sprites`) gets the same view in the browser.

### Titles (the achievements wall)

**The table.** `ACHIEVEMENTS` in a new `src/data/achievements.ts`, append-only and registered in `CONTENT_TABLES`. A row is `{ id, key, group, title, how, metric, need, hat? }`. The title is the achievement's name. `metric` names a number the core measures from the save (below), and the title is earned when that number reaches `need`.

| id | key | group | title | how-to | metric | need | hat |
|---|---|---|---|---|---|---|---|
| 1 | `first-medal` | play | Medal Winner | Win a medal in any game | `medals` | 1 | |
| 2 | `game-fan` | play | Game Fan | Play 25 games | `tally.game` | 25 | |
| 3 | `gold-star` | play | Gold Star | Win 5 gold medals in games | `golds` | 5 | 12 Star Hat |
| 4 | `gentle-paws` | care | Gentle Paws | Pat your pets 50 times | `tally.pat` | 50 | 9 Big Bow |
| 5 | `sandman` | care | Sandman | Tuck in a sleeping pet 10 times | `tally.tuck` | 10 | 5 Nightcap |
| 6 | `best-friend` | care | Best Friend | Become Best Friends with a pet | `bondBest` | 1 | 10 Snug Scarf |
| 7 | `proud-keeper` | care | Proud Keeper | Raise 3 pets to adults | `adults` | 3 | |
| 8 | `explorer` | trip | Explorer | Send pets exploring 10 times | `tally.trip` | 10 | 8 Explorer's Hat |
| 9 | `trusty-guide` | trip | Trusty Guide | Help your pets 25 times on trips | `tally.choice` | 25 | |
| 10 | `collector` | trip | Collector | Find 6 different trinkets | `trinkets` | 6 | |
| 11 | `team-player` | trip | Team Player | Go on a team trip with a friend's pet | `teamTrips` | 1 | |
| 12 | `head-chef` | kitchen | Head Chef | Cook 10 dishes | `tally.cook` | 10 | 7 Chef's Hat |
| 13 | `treat-fairy` | kitchen | Treat Fairy | Give your pets 15 treats | `tally.treat` | 15 | |
| 14 | `kitchen-star` | kitchen | Kitchen Star | Win a gold medal in a Kitchen game | `kitchenGolds` | 1 | |
| 15 | `scrapper` | spar | Scrapper | Win 10 spars | `sparWins` | 10 | |
| 16 | `climber` | spar | Climber | Reach the Acorn tier of the Spar League | `leagueTier` | 4 | |
| 17 | `league-champion` | spar | League Champion | Become a Spar League champion | `champions` | 1 | 6 Little Crown |
| 18 | `game-night-hero` | spar | Game Night Hero | Win a Game night | `trophies` | 1 | |
| 19 | `social-butterfly` | friends | Social Butterfly | Spar 5 different friends' pets | `rivals` | 5 | 11 Bow Tie |
| 20 | `generous-heart` | friends | Generous Heart | Send 3 gifts | `giftsMade` | 3 | |
| 21 | `naturalist` | friends | Naturalist | Meet 12 different species | `species` | 12 | 4 Top Hat |
| 22 | `matchmaker` | friends | Matchmaker | Find 3 secret hybrids | `secrets` | 3 | |

Ids, keys, groups, titles, how-to lines, metrics, needs and hats freeze at release. A later row may add a new metric.

**Metrics.** All of these are read from the save as it is, over every pet in `coop.pets`:
- `medals`: silver or gold play-game medals, summed over pets (`petMedalCount`).
- `golds`: gold play-game medals, summed over pets.
- `kitchenGolds`: Kitchen games at gold (`kitchenMedal`).
- `bondBest`: pets at the Best step.
- `adults`: adult pets.
- `trinkets`: different trinkets found (`trinketsFound`).
- `teamTrips`: `t:` keys in `takenCodes`.
- `sparWins`: `life.spar.w`, summed.
- `leagueTier`: the highest `life.league.tier` (1 with none).
- `champions`: pets with `league.champion`.
- `trophies`: `life.gameNight.trophies`, summed.
- `rivals`: `rivals.length`.
- `giftsMade`: `giftsMade.length`, which is exact up to its cap of 10.
- `species`: `discoveredSpeciesIds(coop).length`.
- `secrets`: known `RECIPES` ids in `coop.recipes`.

**Counted from now on.** Seven metrics need a lifetime count the save never kept: games played, pats, tuck-ins, trips, trip choices, dishes cooked and treats given. A new `CoopState.tally` counts every daily-goal event (`GoalEvent`) from now on. The one place events are announced, `noteGoal`, gets a wrapper `noteEvents` that adds to `tally` and then calls `noteGoal`. Every caller moves to it. `noteGoal` itself is unchanged. The UI never says counting started at v0.15.0. Those titles just start at 0.

**Earning.** `settleAchievements(coop, now)` records `achievements[id] = now` for every known title whose metric has reached `need`, and appends its hat to `hats`. It returns the same coop when nothing is new. An earned title stays earned even if its metric later drops (a rival rolls off, a pet runs away). The UI runs it after every op, including the tick, inside the same op, so the unlock is saved in the same write and re-applied on a stale retry. A tick that earns a title is saved even when it has no other event.

**Existing players.** A coop with no `achievements` field has never been settled. The first settle writes the field, even as `{}`, and everything already met unlocks at once. The toast then says "You've earned 6 titles! See them in the Journal." ("You've earned a title! See it in the Journal." for one), with no toast per title. After that, each new title toasts "New title: Explorer! You got the Explorer's Hat too!" (the second sentence only when it has a hat). Several in one op share one toast. A brand-new coop is settled on its first tick with nothing met, so its first title gets its own toast.

**The wall.** A fifth Journal tab, "Titles" (`#/journal/titles`), since the Coop header already wraps to three rows at 360 px:
- A count: "6 of 22 titles earned".
- "Your title: Explorer" (or "none"), with "No title".
- Six groups (Play, Care, Trips, Kitchen, Spars, Friends) of rows. Each row shows the title, its how-to, and either progress "7 / 10" or "Earned Mar 14". A row with a hat shows the hat's picture and "Unlocks the Top Hat". An earned row has "Use this title", pressed while it is the coop's title.

The five Journal tabs share one row at 360 px.

**The title on the Coop.** `CoopState.title` holds an achievement id. The Coop screen shows that title's name under the coop name, above "3/4 pets", while it is a known, earned title. Titles don't travel in codes.

### The save

New optional fields. `migrate` leaves each one absent when it is absent, so `migrate(m14)` still equals m14.
- `PetLife.hat?: number`: a hat id. It is checked like `wearing` (an id 0 to 255, else the save is invalid). An unknown id is kept and draws nothing.
- `PetLife.hatsTried?: number[]`: hat ids, unique. A bad list is dropped like a bad diary, which costs at most one repeated diary line.
- `CoopState.hats?: number[]`: unlocked non-starter hat ids. It is filtered to unique ids 0 to 255, and a non-array is dropped.
- `CoopState.achievements?: Record<number, number>`: id → earned time. Entries with a non-numeric key or a bad time are dropped, and a non-object drops the field (the next settle re-earns what is still met).
- `CoopState.title?: number`: an id 0 to 255, else dropped.
- `CoopState.tally?: Record<string, number>`: event → count. Bad entries are dropped. Unknown event names from a later version are kept.

**Backups.** None of these makes a backup say schema 2. v0.1.0 ignores every one, and restoring there only takes hats off and forgets titles. The next settle re-earns every title whose metric the save still holds. Diary kind 16 lives in the diary, which already says schema 2. A frozen `backup.m15.json`, a v0.1.0 save with every new field and no diary, is restored by v0.1.0 in the compat run.

## Testing

- **Art:**
  - Both hat sheets have the right size and only fixed colours, and every hat's bottom row is opaque.
  - For every species, stage, frame, spot and hat, the anchor limits above hold.
  - `HAT_ANCHORS` covers every species.
  - Placement maths, flipping, and draw order (after the pet, before the overlay) are covered.
  - A pet with no hat draws exactly as before, and every existing renderer and layout test passes unedited.
- **Hats core:** owned hats, `wearHat` and its refusals, the first-wear diary line, the same-day merge across hats, `hatsTried`, no advance and no stat change.
- **Titles core:**
  - each metric on a hand-built coop
  - `noteEvents` counts every event and still pays goals exactly as `noteGoal` did
  - settle records and appends the hat once, stays put when nothing is new, and makes earned titles sticky
  - the first settle is a summary
  - `chooseTitle` refuses an unearned title
- **Save and backup:** round-trips, damaged input for every field, schema 1 for every new field alone. The frozen m15 loads, and every earlier fixture still loads unedited.
- **UI:** the hat row and picker, postcard redraw on a hat change, the Share line, the diary text, the Titles tab, the coop title, the toasts (summary once, single, batched), and a stale write never re-announcing.
- **e2e:** put a hat on and see it survive a reload. Restore an old save and get one summary toast, then pick a title and see it on the Coop. Restore a coop one pat short of Gentle Paws, pat, get "New title: Gentle Paws! You got the Big Bow too!" and wear the Big Bow. All offline at 360 px, with the five Journal tabs on one row.
- **Compat:** v0.1.0 restores `backup.m15.json`.

## Left to the builder

- The 24 hat drawings and the anchor numbers, within the limits above and by eye in the preview.
- The layout of the Hat row, the picker and the Titles tab.
- The exact second diary variant, if any.

## Calls made

The owner's rulings (`.superpowers/roadmap/week5-rulings.md`), followed as given:

- One slot per pet (`PetLife.hat`). Hats and accessories share the table and the slot, and differ by anchor.
- Hats are owned by the coop, never counted. Any pet wears any unlocked hat.
- Purely cosmetic. Spar sim v1 is untouched.
- Drawn wherever your pet is drawn. Art is at 2x, built by `build-sprites.mjs`. Anchors live in a new table, per species, for baby and adult.
- Hats don't travel in codes ("Hats stay at home").
- `HATS` is append-only, with 12 to start. Three starters; the rest come from titles.
- No hat gifting this week.
- Diary kind 16, merged on the same day.
- A titles wall with title, how-to and progress, derived from the save where it can be, plus one optional counter object for the rest.
- Unlock times are kept in an optional field. `ACHIEVEMENTS` is append-only, with 22 spread over six groups.
- Existing players unlock silently, with one summary toast.
- The player picks one title for the coop (`CoopState.title`), shown under the coop name. Titles don't travel.
- Each title unlocks; some also unlock a hat. A new unlock toasts the title and hat.
- Schema 2 is decided per field (none of the new fields needs it).
- The wall goes in the Journal (a fifth tab), not in the Coop header, which already wraps to three rows at 360 px.
- The fixture is `save.m15.json`, built from m14 on disk. The version is 0.15.0.

My calls (each with its cost if wrong):

- **Two hat sizes (16 px baby cells, 24 px adult cells), not one hat scaled.** A 1.5x scale would smear pixels, and one size looks tiny on adults. Cost: 24 drawings, not 12. Dropping to one size later is only an art change.
- **One anchor convention for both spots: the cell's bottom centre lands on the anchor.** Neck items are drawn bottom-aligned in their cell like hats. Cost: none to players. The art adapts.
- **Per-frame anchors, falling back to idle.** The analysis of the sheets shows heads drop 2 to 5 rows when sleeping or sad, and two species (emberfox, red panda) lie down. Cost: more anchor numbers, and tests cover them all.
- **Hat limits fit inside today's reach, so no pet shrinks.** A hat may rise only 1 layout px above the frame. Cost: hats are lower and flatter than they might be. Top Hat and Star Hat must be squat. Loosening it later means re-fitting canvases.
- **The family tree draws pets bare.** Its canvas is exactly sprite-sized. Cost: a little charm in one place.
- **Starter hats are derived, not stored.** Every coop has them on first load with no write. Cost: none. A starter can't be "lost".
- **Owned hats are `starters ∪ hats`. Settling appends title hats to `hats` rather than deriving them from `achievements`,** so festival hats next week use the same field. Cost: a hand-edited save could hold a title without its hat.
- **Lifetime counts ride the daily-goal events, through a `noteEvents` wrapper.** `noteGoal` and its tests stay as they are. Cost: tally-based titles start at 0 for existing players (as ruled), and only events goals already see are counted.
- **Gifts and team trips are measured from `giftsMade` and `takenCodes`, not counted.** Both are exact for these thresholds (3 of 10 kept, 1 of 200). Cost: none now. A higher threshold later would need a tally key.
- **Settling runs in the UI's op runner after every op, not inside `tick` or each op.** Every op, including the tick, gets it in one place and in the same write. Cost: core tests of single ops don't see titles; they test `settleAchievements` directly.
- **An earned title is sticky.** It is never taken back when a metric drops. Cost: none expected.
- **The first-wear check uses `PetLife.hatsTried`, because kind 16 merges across hats.** A merged entry keeps only the first hat. Cost: one more optional list per pet.
- **Wearing is refused while the pet is away or has run away.** Cost: one tap later.
- **No new field makes a backup say schema 2.** Cost: a v0.1.0 round trip takes hats off, drops tally counts and re-earns only the derivable titles.
- **Hat and titles copy:** "Hat: {name}", "Choose a hat", "Change hat", "Take it off", "Earn titles for more hats.", "Hats stay at home.", "I tried on my new {hat}!", "I tried on {n} new hats today!", "{n} of {total} titles earned", "Your title: {title}", "No title", "Use this title", "Unlocks the {hat}", "Earned {date}", "{n} / {need}", "New title: {title}!", "You got the {hat} too!", "You've earned {n} titles! See them in the Journal." Cost: wording only.
