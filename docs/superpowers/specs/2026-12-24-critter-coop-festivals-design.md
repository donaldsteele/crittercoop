# Critter Coop v0.16.0 "Festivals": design

Status: draft, 2026-12-24. Roadmap week 6 (docs/superpowers/roadmap.md, items #11 and #15). The owner delegated every open question ("keep going"). The rulings are in `.superpowers/roadmap/week6-rulings.md`, and the calls are listed at the end.

## Why

Daily goals give each day a small reason to come back, but every week feels the same. Festivals give each week a theme, a short task, a hat to win and a bit of colour in the coop yard, all worked out from the date alone, so phones with no signal agree on what is on. Comfort settings make the game easier to read and play for people who need bigger text, stronger contrast or more time, without making two different games.

## Goals

1. **Festivals.** Every week (Monday 00:00 to Sunday 24:00, phone time) has one of 8 festivals, picked only from the week number. Each festival has a name, a one-line blurb, a 3-step task counted from things the player already does, and a festival hat. A card on the Coop screen says "This week: Kitchen Fair · 1/3", and a small Festival screen shows the steps. The coop yard puts up bunting (or lanterns) in the festival's colours. Finishing the task pays the hat once, ever. After that it pays one cooked treat. The diary says "We had the Kitchen Fair at the coop!".
2. **Comfort.** Settings gets a Comfort section with three toggles: Big text, High contrast and Slower games. Before the player touches them, High contrast follows the phone's `prefers-contrast: more` and Slower games follows `prefers-reduced-motion: reduce`. The choices are kept in the save, so they move with the coop.
3. Offline only, and no change to any frozen format.

## Non-goals

- Festivals tied to real holidays, religions or seasons (seasons are week 7).
- Festivals that change spar sim v1, trip odds, prices, goal rewards or game scoring.
- Festival hats in codes, as gifts, or from anything but a festival.
- Catching up on a missed festival, or doing last week's.
- A per-device comfort setting that is not in the save, or more comfort options (colour-blind palettes, a dark theme, a text-size slider).
- Easier medal or score thresholds when Slower games is on.

## Anti-goals (a failure even if it works)

- Two phones with the same date and time zone showing different festivals.
- A festival that pays its hat twice, or a finished festival announced twice (stale write, reload, second tab).
- A step that counts something the daily goals would not count, or a festival that makes an op succeed or fail differently.
- Big text that makes any main screen scroll sideways at 360 px.
- Any text in High contrast below WCAG AA (4.5:1, or 3:1 for large text).
- Slower games changing a spar's result for the same picks, or a medal for the same score.
- A backup v0.1.0 can't restore because of a festival or comfort field.
- The Kitchen, or any new copy, saying "recipe".

## Constraints (from the roadmap's rules that never change)

- These never change: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table, existing content rows (HATS 1 to 12, ACHIEVEMENTS 1 to 22 included), `species.ts`, transfer format v1, diary kinds 1 to 16, and the `tally` key names.
- New save fields are optional and validated in `migrate`. A backup that v0.1.0 can't read safely says schema 2 (`readableByV010` in `src/store/backup.ts`).
- The release adds the frozen `tests/fixtures/save.m16.json` (built from the frozen `save.m15.json` on disk) and `tests/fixtures/backup.m16.json`.
- `navigate()`, never `location.hash`. `scripts/check-dist.mjs` must still pass. The version is 0.16.0.
- Releasing needs the owner's go-ahead for this change. A launch kit (`marketing/v0.16.0/`) follows.

## The design

### The festival week

**The week.** Festivals use the phone's local time. In `src/core/day.ts`:
- `localDay(now, offsetMin)` is `floor((now - offsetMin * 60000) / DAY_MS)`. `offsetMin` is `new Date(now).getTimezoneOffset()` by default, so summer time is handled.
- `festivalWeek(now, offsetMin)` is `floor((localDay + 3) / 7)`. Day 0, 1970-01-01, was a Thursday, so each week starts on a Monday. Week 2973 is Monday 2026-12-21 to Sunday 2026-12-27.
- `weekday(now, offsetMin)` is `(localDay + 3) mod 7`, with Monday as 0.
- `daysLeft` is `6 - weekday`, so it is 0 on Sunday.

This is the first local-time rule in the core. `dayIndex` (UTC) and the daily goals don't change.

**Which festival.** `FESTIVAL_EPOCH_WEEK = 2973` and `FESTIVAL_CYCLE = [5, 1, 4, 2, 7, 3, 6, 8]` (festival ids, a fixed shuffle). Week `w` gets `FESTIVAL_CYCLE[mod(w - 2973, 8)]`, and weeks before the epoch cycle the same way. The release week is the Snuggle Festival. Both constants freeze at release. A later release that adds festivals adds a new cycle starting at a stated future week, and weeks before that keep this cycle, so phones on different versions agree.

**The clock.** The festival follows the phone's clock and time zone. Changing either can change the festival, which is accepted (offline game, no anti-cheat). Progress is kept for one week only (below), so moving the clock to another week and back loses that week's progress.

### The festivals

**The table.** `FESTIVALS` in a new `src/data/festivals.ts`, append-only and registered in `CONTENT_TABLES`. A row is `{ id, key, name, blurb, steps, hat }`. Each of the three `steps` is `{ event: GoalEvent, need, text }`. Names are written to read after "the" ("We had the Spar Cup at the coop!").

| id | key | name | blurb | steps (event × need: text) | hat |
|---|---|---|---|---|---|
| 1 | `kitchen-fair` | Kitchen Fair | Aprons on! The coop is cooking up a storm this week. | `gather` × 4: Gather in the Kitchen 4 times · `cook` × 2: Cook 2 dishes · `treat` × 3: Give your pets 3 treats | 13 Cherry Clip |
| 2 | `trail-parade` | Trail Parade | Maps out and boots on: it's a week for exploring. | `trip` × 3: Send pets exploring 3 times · `choice` × 3: Help your pets 3 times on trips · `feed` × 5: Feed your pets 5 times | 14 Acorn Cap |
| 3 | `spar-cup` | Spar Cup | Friendly spars all week, with a rosette for the keenest. | `spar` × 4: Finish 4 spars · `spar-win` × 2: Win 2 spars · `pat` × 5: Pat your pets 5 times | 15 Rosette |
| 4 | `games-gala` | Games Gala | Games on every table. Who will take home a medal? | `game` × 6: Play 6 games · `game-medal` × 2: Get a medal score 2 times · `ball` × 3: Play ball 3 times | 16 Propeller Cap |
| 5 | `snuggle-festival` | Snuggle Festival | A slow, cozy week of cuddles, snacks and early nights. | `feed` × 8: Feed your pets 8 times · `pat` × 10: Pat your pets 10 times · `tuck` × 2: Tuck in a sleeping pet 2 times | 17 Flower Crown |
| 6 | `friendship-feast` | Friendship Feast | Share a treat, spar a friend and give out pats. | `treat` × 2: Give your pets 2 treats · `spar` × 3: Finish 3 spars · `pat` × 6: Pat your pets 6 times | 18 Heart Locket |
| 7 | `meadow-picnic` | Meadow Picnic | Blankets on the grass, snacks in the basket and a ball to chase. | `feed` × 5: Feed your pets 5 times · `gather` × 3: Gather in the Kitchen 3 times · `ball` × 4: Play ball 4 times | 19 Sun Hat |
| 8 | `starry-night` | Starry Night | Lanterns up! Late games under the stars, then off to bed. | `game` × 4: Play 4 games · `choice` × 2: Help your pets 2 times on trips · `tuck` × 3: Tuck in a sleeping pet 3 times | 20 Moon Clip |

Ids, keys, names, blurbs, steps (event, need and text, in order) and hats freeze at release. The yard decoration (below) is art data, not part of the row.

**Counting.** A step counts the same events, in the same way, as the daily goals. Every event already goes through `noteEvents` (`src/core/tally.ts`), so festival counting is added there: `noteEvents` becomes `noteGoal(addTally(noteFestival(coop, events, now), events), events, now)`. `noteGoal`, `addTally` and every op are unchanged. Steps count in any order, each capped at its need. Nothing counts while the pet sitter has the pets, because no op makes events then.

**Progress.** `CoopState.festival = { week, steps: [n, n, n], done?: true }` holds this week's counts.
- `festivalNow(coop, now)` returns the stored value when its `week` is this week. Otherwise it returns a fresh `{ week, steps: [0, 0, 0] }`, without writing.
- `noteFestival` writes the field only when a step moves. A new week resets it at the first counted event, so nothing is written on a week with no matching event.
- A clock moved back to an earlier week resets it the same way (unlike goals, which re-date). Last week's progress is gone either way.

**Finishing.** The event that makes all three steps reach their need also:
1. sets `done: true` (a finished festival counts nothing more that week)
2. pays the festival hat: if `CoopState.hats` doesn't hold it yet (festival hats are never starters), it is added (sorted, unique). Otherwise the coop gets one cooked treat, `festivalBonus(coopId, week).dishId`, seeded like `goalBonus`.
3. adds 1 to `tally.festival`, the lifetime count of finished festivals
4. writes diary kind 17, `{ at: now, k: 17, a: festivalId }`, to every pet that is in the coop, home, and hasn't run away (`place === 'coop'`, no `away`, no `ranAwayAt`)

All of this happens in the same op, so it is saved in the same write.

**The hat comes once, ever.** Owning the hat is the test, so a festival that comes round again 8 weeks later pays a treat. A hat can't be lost, because `hats` only grows.

### Festival hats

Eight rows are appended to `HATS`, ids 13 to 20, drawn with week 5's pipeline: `art/sprites/hats.txt` (16 × 16) and `art/sprites/hats-adult.txt` (24 × 24) get one cell each in id order, `npm run sprites` rebuilds the sheets, and `HAT_ANCHORS` is unchanged. They use only the 8 `HAT_COLORS` (the grid parser allows chars 1 to 8).

| id | key | name | spot | colours (role chars) |
|---|---|---|---|---|
| 13 | `cherry-clip` | Cherry Clip | head | two rose cherries, a teal stem |
| 14 | `acorn-cap` | Acorn Cap | head | sand cap with a dusk cross-hatch, a dusk stalk |
| 15 | `rosette` | Rosette | neck | gold rosette, rose ribbon tails |
| 16 | `propeller-cap` | Propeller Cap | head | teal and rose segments, gold propeller |
| 17 | `flower-crown` | Flower Crown | head | cream and rose flowers, teal leaves |
| 18 | `locket` | Heart Locket | neck | gold chain, rose heart |
| 19 | `sun-hat` | Sun Hat | head | sand brim, rose band |
| 20 | `moon-clip` | Moon Clip | head | gold crescent, lavender star |

Ids, keys, names and spots freeze at release.

**Within the existing reach.** Every week 5 limit still holds: anchors, eyes uncovered, at most `HAT_RISE` = 1 layout px above the frame. But `HAT_SIDE` (2 layout px) is wider than the adult right-side reach the canvases leave. So hats 13 to 20 must stay **inside the frame's own columns** (no reach past either side) for every species, stage, frame and flip. A new art test pins it. That keeps `reach()` and every canvas as they are. Wide shapes (the Sun Hat's brim, the Propeller Cap) must be drawn to fit: baby head hats at most 12 px wide and adult head hats at most 18.

### Festival title

One row is appended to `ACHIEVEMENTS`, and a new metric is added to `AchievementMetric`:

| id | key | group | title | how-to | metric | need | hat |
|---|---|---|---|---|---|---|---|
| 23 | `festival-fan` | play | Festival Fan | Finish 4 festivals | `festivals` | 4 | |

`metricValue(coop, 'festivals')` is `tally.festival` (0 when absent). The key `festival` matches `TALLY_KEY`. It is reserved: no `GoalEvent` may ever be named `festival`. The title is earned through the usual `settleAchievements` run in `applyOp`, so it toasts like any other title. It pays no hat, since festivals already pay theirs. Every column freezes at release.

### Festivals in the UI

**Coop card.** A `FestivalCard` sits in the Coop screen body, between the pet chips and the daily goals card, not in the header (which already wraps to three rows at 360 px). It shows:
- "This week: {name} · {n}/3", or "This week: {name} · Done!"
- the blurb
- a "See the festival" link to `#/festival`

`n` is the number of steps at their need.

**Festival screen** (`#/festival`, route `festival`, NavBar on Home):
- the name, then "This week's festival" and "Ends in {n} days" ("Ends tomorrow", "Ends tonight")
- the blurb
- the three steps, each "{text}" with "{n} / {need}" or "Done"
- the reward: the hat's picture (`drawHatIcon`) and "Prize: the {hat}". When the hat is owned: "You have the {hat}. This time the prize is a cooked treat."
- When done: "You finished the {name}!"
- "Next week: {next name}"
- "Festivals finished: {n}" (from `tally.festival`)

**Toast.** When an op finishes the festival, a `FestivalToast` (a copy of `GoalToast`) says "You finished the {name}! You got the {hat}!", or "You finished the {name}! You got a {dish}." when it paid a treat. `festivalDoneSince(before, after)` drives it inside `announce`, using the result `persist` returned, so a stale retry announces only what was saved and a reload announces nothing.

**Yard decoration.** The coop yard draws the week's festival decoration across the top of the sky: bunting (a row of small flags on a sagging line) for seven festivals, and hanging lanterns for Starry Night. It uses 3 palette colours per festival. The decoration:
- is drawn after the clouds and before the hills, eggs and pets
- never goes below `GROUND_Y - 24` canvas px
- has no tap target and does nothing
- holds still under reduced motion and gently sways otherwise

The look (`deco` kind and colours) lives in `FESTIVAL_LOOKS` in `src/render/festivalArt.ts`, keyed by festival key. Like `HAT_ANCHORS`, it is art data, not frozen and not in `CONTENT_TABLES`. An unknown key draws nothing. The decoration shows every week, finished or not. The Meadow, spar arena and postcards don't change.

**Diary.** Kind 17: "We had the {name} at the coop!". An unknown festival id says "We had a festival at the coop!". Kind 17 never merges and isn't in `DIARY_KEEP`.

**Hat hint.** The Pet screen's hat picker hint becomes "Earn titles and finish festivals for more hats."

### Comfort settings

**The save.** `settings.comfort?: { big?: boolean; contrast?: boolean; slow?: boolean }`.
- A key is absent until the player first presses that toggle. After that it is the explicit choice, and it doesn't follow the phone any more.
- `setComfort(coop, key, on)` (`src/core/comfort.ts`) sets one key and never advances a pet.
- `migrate` keeps `comfort` when it is an object, keeping entries whose key matches `/^[a-z]{1,16}$/` and whose value is a boolean (unknown keys from a later version survive). A non-object drops the field. It is never fatal, and absent stays absent.

**What is on.** `comfortOf(settings, media)` (`src/ui/comfort.ts`) gives `{ big, contrast, slow }`:
- `big` is the stored value, else `false`
- `contrast` is the stored value, else `media.contrastMore`
- `slow` is the stored value, else `media.reduceMotion`

The App applies it with three classes on `<html>`: `big-text`, `high-contrast` and `slow-games`. It re-applies when the save's comfort changes or a media query changes. Before there is a coop (onboarding), the media defaults apply.

**Settings.** A "Comfort" panel after the Coop panel holds three `aria-pressed` buttons ("Big text: on" / "Big text: off", "High contrast: on" / "off", "Slower games: on" / "off"), shown from `comfortOf`, and the hint "Slower games gives you more time in games and spars. Medals need the same scores."

**Big text.** Every `font-size` in `theme.css` is in px today, so a root font size alone would change nothing. Every `font-size: Npx` becomes `font-size: calc(Npx * var(--text-scale))`. `:root` sets `--text-scale: 1`, and `html.big-text` sets `--text-scale: 1.25`. Spacing, canvases and pixel art don't scale. At 360 px with Big text on, no main screen may scroll sideways. These are checked:
- Coop, Pet, Meadow, Journal (all five tabs), Kitchen
- Play picker, Game night, Send a gift
- Settings, Festival

Where a row can't hold the bigger text, it wraps. The Journal tabs may use two rows under Big text (`html.big-text .journal-tabs`), and the one-row rule stays for normal text.

**High contrast.** `html.high-contrast` overrides the colour variables and a short list of rules:
- body text is deep plum on cream, sand, mint or frost
- no text is drawn with `opacity` below 1 (`.hint`, `.sub` and the other dimmed classes)
- pale text on mid-tone badges (cream on teal, lavender or dusk) moves to a plum background
- panels, buttons and inputs get a solid 2 px deep-plum border

Every piece of text must pass WCAG AA: 4.5:1, or 3:1 for text at 24 px and over, or bold at 18.66 px and over. An e2e check measures every visible text element's computed colour against its first opaque background, with opacity applied. Canvas art doesn't change.

**Slower games.** `SLOW_GAME_SPEED = 0.7`. `gameSpeed()` is 0.7 while `slow` is on, else 1.
- **Mini-games.** Every real-time mini-game (the play games, the Kitchen games, the duo games) runs through `useGameLoop`, which now passes `dt * gameSpeed()` to `step`. The whole game runs at 0.7× in game time: falling snacks, pop-up windows, the stir needle and the clock alike. Wall time is longer (a 30 s game takes about 43 s). Every score, tier and medal threshold is unchanged, and so is every game core.
- **Spars.** The spar play-along has no timed input: the pick waits for the player. So Slower games instead keeps each fight beat on screen longer: `beatDurations(log, speed)` divides each beat's ms and `ROUND_MAX_MS` by `speed`. `SparFight` passes `gameSpeed()`. Spar sim v1, `sparLive.ts` and every spar result are untouched, and the same picks give the same result either way.

**Backups.** None of `festival`, `settings.comfort`, the new hat ids or `tally.festival` makes a backup say schema 2:
- v0.1.0 checks only `settings.muted` and `lastBackupAt`, and ignores the rest.
- v0.15.0 keeps unknown hat ids (they draw nothing) and unknown achievement ids, and ignores `festival`.

Diary kind 17 lives in the diary, which already says schema 2. A frozen `backup.m16.json` (a v0.1.0 save with every new field and no diary) is restored by v0.1.0 in the compat run.

## Testing

- **Week maths:**
  - `festivalWeek` at Monday 00:00 and Sunday 23:59 local, in UTC−10, UTC and UTC+14, and across a summer-time change
  - week 2973 is the Snuggle Festival, and `mod` handles weeks before the epoch
  - two offsets on the same local date agree
- **Content:**
  - the 8 rows exactly as the table above
  - every step event is a `GoalEvent`
  - `FESTIVAL_CYCLE` is a permutation of the ids
  - every festival hat is a HATS id at 13 to 20, the prize of exactly one festival and of no achievement
  - row 23 exactly as above
  - no text says "recipe"
- **Art:** the sheets grow to 20 cells. Every week 5 art test passes with the new hats, plus the new no-side-reach test for 13 to 20.
- **Core:**
  - `noteFestival` counts, caps and resets on a new week
  - it writes nothing on no match or when done
  - finishing pays the hat, or a treat when it is owned, once only
  - finishing adds `tally.festival` and writes the diary to home pets only
  - `noteEvents` still pays goals exactly as before
  - `festivalBonus` is stable
  - `metricValue('festivals')` works
  - `setComfort` sets one key
- **Save:** `festival` and `comfort` round-trip, damaged input for each is dropped and never fatal, and absent stays absent (m15 still migrates to itself). Each new field alone keeps a backup at schema 1.
- **UI:**
  - the card text (counting, done) and the Festival screen (steps, prize, owned prize, days left, next week)
  - the toast (hat, treat, stale write)
  - the yard decoration drawn by key and nothing for an unknown key
  - diary kind 17 text
  - the Comfort panel and its defaults from media
  - `useGameLoop` scaling dt, and `beatDurations` with speed
  - the theme test: every font size scaled, and the high-contrast colour pairs at AA
- **e2e (360 px, offline):**
  - **Festivals:** a fresh coop on a fixed Wednesday sees "This week: Snuggle Festival · 0/3" and the Festival screen. A restored coop one pat short of finishing pats, gets "You finished the Snuggle Festival! You got the Flower Crown!", and wears the Flower Crown. The diary shows "We had the Snuggle Festival at the coop!".
  - **Comfort:** with `prefers-contrast: more` and `prefers-reduced-motion: reduce` emulated, a fresh coop's Settings shows "High contrast: on" and "Slower games: on". Big text on leaves every listed screen without sideways scroll. High contrast on leaves no text under AA on Coop, Pet, Journal (Titles), Kitchen, Settings and Festival.
- **Compat:** v0.1.0 restores `backup.m16.json`.

## Left to the builder

- The 16 new hat drawings, within the limits above, checked by eye in `scripts/hat-preview.mjs`.
- The bunting and lantern drawing and `FESTIVAL_LOOKS` colours. Suggested: Kitchen Fair rose/cream/gold, Trail Parade sand/dusk/leaf, Spar Cup rose/gold/lavender, Games Gala teal/gold/rose, Snuggle Festival pink/lavender/cream, Friendship Feast rose/pink/cream, Meadow Picnic leaf/butter/rose, Starry Night gold/butter/dusk lanterns.
- The exact high-contrast variable values and border rules, as long as the AA check passes.
- The layout of the Festival card and screen.

## Calls made

The owner's rulings (`.superpowers/roadmap/week6-rulings.md`), followed as given:

- Every week has a festival, Monday 00:00 to Sunday 24:00 in local time. It is picked only from the week number, through a fixed epoch and a fixed shuffled cycle.
- `FESTIVALS` is append-only, with 8 rows, each tied to one part of the game. None is tied to a real holiday, religion or season.
- Each festival has a name, blurb, 3-step task from existing GoalEvents, and a festival hat appended to `HATS` with week 5's pipeline. The hat comes once, ever, and after that a small bonus.
- A banner card on the Coop screen, a festival section, and a cosmetic yard decoration in the festival's colours.
- Progress is one optional validated field keyed by the week index. A new week resets it. Changing the clock may change the festival.
- One title for finishing N festivals (N = 4) is appended to `ACHIEVEMENTS`.
- Festivals never change spar sim v1, trip odds or prices.
- Diary kind 17, "We had the {festival} at the coop!".
- Three Comfort toggles, stored in the save's settings as an optional validated sub-object. The defaults follow `prefers-contrast` and `prefers-reduced-motion`, and Big text starts off. Schema 2 is decided per field (none needs it), and v0.1.0 still restores the backup.
- Big text is about 1.25×, with every main screen checked at 360 px. High contrast is a variable override at WCAG AA. Slower games is about 0.7× with thresholds unchanged and sim v1 untouched. Comfort travels with moves and backups.
- The fixture is `save.m16.json`, built from m15 on disk. The version is 0.16.0.

My calls (each with its cost if wrong):

- **Epoch week 2973 (Mon 2026-12-21) and cycle `[5, 1, 4, 2, 7, 3, 6, 8]`.** The release week is the cozy Snuggle Festival, and the m15 fixture's week (2933) maps to it too, which the e2e uses. Cost: the order is frozen. Reordering later would change the festival on old phones.
- **A later festival list gets a new cycle from a stated future week, not a longer modulus.** Cost: some schedule code later. It keeps old and new versions agreeing.
- **Local week from `getTimezoneOffset()`, passed in as a parameter with that as the default.** Core tests pass offsets. Op tests use mid-week noon UTC, so any machine time zone gives the same week. Cost: the core gets its first local-time rule.
- **Names that read after "the"** (Trail Parade, Games Gala, Snuggle Festival, Friendship Feast rather than "Trail Week" or "Care Week"), so the diary, toast and card share one template. Cost: wording only, but it freezes.
- **Festival counting rides `noteEvents`.** One place, the same events and the same rules as goals. Cost: only events goals already see can be festival steps. Gifts and team trips can't be steps yet.
- **Steps count in any order, capped at their need, and the card shows steps done (0 to 3).** Cost: none expected.
- **The bonus for an owned hat is one cooked treat, seeded per coop and week.** "A special food" in the ruling is an example. A treat is worth more than a goal's 2 snacks and is already a reward goals pay. Cost: none.
- **The diary line goes to every pet that is home in the coop.** Pets on a trip, in the Meadow or run away were not "at the coop". Cost: some pets miss a line.
- **A finished festival counts nothing more that week.** Cost: none.
- **A clock moved to a different week resets progress, even back to an earlier week.** This is simpler than goals' re-dating, and the ruling accepts clock changes. Cost: a player who fixes a wrong clock loses that week's steps.
- **Festival hats stay inside the frame's own columns** (stricter than `HAT_SIDE`), as week 5's review asked. Cost: narrower Sun Hat and Propeller Cap.
- **No new hat colours.** The grid parser allows chars 1 to 8, so the Trail Parade hat is an Acorn Cap rather than a green Leaf Cap. Cost: a slightly narrower look.
- **The festival section is its own small screen (`#/festival`), not a sixth Journal tab.** The five Journal tabs only just share a row at 360 px. Cost: one route.
- **The yard look is art data (`FESTIVAL_LOOKS`), not part of the frozen row.** Cost: two places to edit for a new festival.
- **Festival Fan is in the Play group, needs 4 and pays no hat.** Festivals already pay 8 hats. Cost: the Titles count goes to 23, and three tests that hard-code 22 are updated.
- **`tally.festival` counts finished festivals, under a new `festivals` metric.** The key is reserved, and no field is added. Cost: one reserved word in the tally namespace.
- **Comfort keys are stored only once touched, and there is no "follow my phone" reset.** Cost: a player who wants to go back to the phone's setting picks the value by hand.
- **Big text scales font sizes through a CSS variable, not the root font size,** because every size is in px. Cost: a mechanical edit of about 80 declarations.
- **Under Big text the Journal tabs may wrap to two rows.** Cost: one layout rule differs under Big text.
- **Slower games scales `dt` in `useGameLoop` for every game, the clock included,** rather than retuning each game's windows. Cost: games take about 43% longer in wall time.
- **For spars, Slower games lengthens beat playback,** since the play-along pick already waits for the player. Cost: none to sim v1, which is UI-only.
- **The hat hint changes to "Earn titles and finish festivals for more hats."** Cost: one test edit.
- **Festival and comfort copy:** "This week: {name} · {n}/3", "This week: {name} · Done!", "See the festival", "This week's festival", "Ends in {n} days", "Ends tomorrow", "Ends tonight", "{n} / {need}", "Done", "Prize: the {hat}", "You have the {hat}. This time the prize is a cooked treat.", "You finished the {name}!", "Next week: {name}", "Festivals finished: {n}", "You got the {hat}!", "You got a {dish}.", "We had the {name} at the coop!", "We had a festival at the coop!", "Comfort", "Big text: on/off", "High contrast: on/off", "Slower games: on/off", "Slower games gives you more time in games and spars. Medals need the same scores." Cost: wording only.
