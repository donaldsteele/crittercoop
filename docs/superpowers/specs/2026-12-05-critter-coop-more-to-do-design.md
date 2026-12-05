# Critter Coop: more to do (medals, goals, trinket perks, Bond unlocks, play-along spars)

Owner request, 2026-12-05: after a review of the game, "do 1, 2 and 3, build and release", then "lets do #4 and #5 as well".
The owner picked the five features; every detail below is the designer's call unless marked otherwise.

## Why

The review found that skill and effort go unrecorded, players are given no reason to do one thing over another, trip
rewards (trinkets) and Bond hearts pay nothing back, and the most exciting content (spars) is watched, not played.

## Releases

| Release | Part | Features |
|---|---|---|
| v0.8.0 | A | Best scores and medals; daily goals |
| v0.9.0 | B | Trinket perks; Bond unlocks |
| v0.10.0 | C | Play-along spars |

## Goals

- Every finished game can beat a remembered best.
- Opening the app shows three small things worth doing today.
- Trinkets and Bond hearts change how a pet plays.
- League and Sparring partner fights are decided by the player's picks, round by round.

## Non-goals

- No streaks, no rewards lost for missing a day, no timers that punish (players are often offline for long stretches).
- No new art beyond small icons and CSS animation.
- No change to friend, rival or practice spars.

## Anti-goals (failure even if it works)

- Any change to a frozen format: share code v1, spar sim v1, SAVE_SCHEMA 1, existing fixtures, existing table rows.
- A pet wearing nothing, with Bond below 25, must behave exactly as in v0.7.0 (same trips from the same seed, same
  game rewards, same needs).
- Anything that needs the network.

## Constraints

- The stored save stays schema 1. Every new field is optional and validated in `migrate`.
- A backup says schema 2 when the coop holds any new field (`readableByV010` false), as treats and Bond do.
- New tables are append-only and registered in `CONTENT_TABLES` where they have `{ id, key }` rows.
- Days are UTC day indexes (`dayIndex`), like training and Bond.
- Parts A and B each freeze a new save fixture (`tests/fixtures/save.m8.json`, `save.m9.json`) made by `scripts/make-fixtures.ts`. Part C adds no save field.
- Copy: plain words, no "recipe" in the Kitchen.

## Approaches considered

1. **One big release.** Rejected: five features at once is hard to review and a bad release blocks all of them.
2. **Five releases.** Rejected: medals alone and trinket perks alone are thin, and each release costs a full review.
3. **Three releases, grouped by what they touch (chosen).** A touches game results and the Coop screen; B touches
   pet perks (needs, trips, training); C touches only the Spar screen. Each can ship without the next.

---

## Part A (v0.8.0)

### A1. Best scores and medals

- Each pet remembers its best score in each of the 8 play games: `PetLife.best?: Record<number, number>` (game id →
  score). The coop remembers its best in each of the 4 Kitchen games: `CoopState.kitchenBest?: Record<string, number>`
  (Kitchen game key → score). A score of 0 is never stored.
- Medals come from the existing two score thresholds of each game: **Silver** at the first, **Gold** at the second.
  The medal shown is the medal of the best score.
- `finishGame`, `finishGather` and `finishCook` report `best: { score, isNew, medal, medalUp }`. A repeated finish
  (`repeat`) reports `isNew: false`.
- A run the pet gave up on still counts.
- Play screen: each game card shows the pet's medal and "Best 23"; a line above shows "Medals 5 of 8". The result
  panel shows "New best!" and "Silver medal!" or "Gold medal!" when earned.
- Kitchen screen: the same on its four cards and results.

### A2. Daily goals

- New table `GOALS` (`src/data/goals.ts`), append-only: `{ id, key, group, event, need, text }`.

| id | key | group | event | need | text |
|---|---|---|---|---|---|
| 1 | play-2 | play | game | 2 | Play 2 games |
| 2 | medal-run | play | game-medal | 1 | Get a medal score in a game |
| 3 | feed-3 | care | feed | 3 | Feed your pets 3 times |
| 4 | pat-2 | care | pat | 2 | Pat a pet 2 times |
| 5 | ball-2 | care | ball | 2 | Play ball 2 times |
| 6 | trip | trip | trip | 1 | Send a pet exploring |
| 7 | help | trip | choice | 1 | Help a pet on a trip |
| 8 | gather-2 | kitchen | gather | 2 | Gather in the Kitchen 2 times |
| 9 | cook | kitchen | cook | 1 | Cook a dish |
| 10 | treat | kitchen | treat | 1 | Give a pet a treat |
| 11 | spar | spar | spar | 1 | Finish a spar |
| 12 | spar-win | spar | spar-win | 1 | Win a spar |
| 13 | tuck | care | tuck | 1 | Tuck in a sleeping pet |

- Each UTC day has three goals from three different groups, picked by a stream seeded from the coop id and the day.
  They are stored once rolled: `CoopState.goals?: { day: number; items: { id: number; n: number; done?: true }[] }`.
- An event counts only when the action really happened: a feed that was eaten, a pat off cooldown, a ball that was
  played, a game or spar that is not a repeat, a treat that was eaten. `game-medal` is a play game finished at tier 1
  or 2. One action can advance more than one goal.
- A goal that reaches its `need` is done and pays at once: 2 of one special food, picked by a stream seeded from the
  coop id, day and goal id. When the third goal is done the coop also gets one cooked treat (a seeded dish).
  Nothing has to be collected and nothing is lost at midnight.
- A clock moved backwards keeps the stored goals (re-dated to today), like training.
- Coop screen: a "Today's goals" card with three rows (done mark, text, "1/2"), and the bonus line "All 3: a treat".
- A goal toast ("Goal done: Play 2 games. +2 Honey") shows when a goal completes; it must not cover the Bond toast or
  the event toast.

---

## Part B (v0.9.0)

### B1. Trinket perks

- A pet can wear one trinket the coop has found: `PetLife.wearing?: number` (trinket id).
- Wearing does not use the trinket up. Two pets can wear the same trinket only if the coop has found it twice.
- `wearTrinket(coop, petId, trinketId | null, env)`: errors `no-pet`, `ran-away`, `no-trinket` (never found),
  `in-use` (every copy is worn by other pets). It advances the pet to now first, so the old perk covers the time before.
- A pet can change trinket any time, including asleep, away or in the Meadow. A trip keeps the perk it started with.
- New table `TRINKET_PERKS` (`src/data/trinketPerks.ts`), keyed by trinket id:

| id | Trinket | Perk text | Effect |
|---|---|---|---|
| 1 | Acorn Cap | Gets hungry slower | Hunger falls 20% slower |
| 2 | Clover Charm | Lucky on trips | +4 to every trip roll |
| 3 | Snail Shell | Tires slower | Energy falls 20% slower |
| 4 | Owl Feather | Sharper on trips | +8 Wits on trips |
| 5 | Glow Shard | Sleeps better | Sleep restores Energy 25% faster |
| 6 | Geode | Stronger on trips | +8 Brawn on trips |
| 7 | Echo Stone | Loves games | Games give +5 Fun |
| 8 | Old Lantern | Spots trinkets | +0.10 trinket chance on trips |
| 9 | Cloud Wisp | Light on its feet | Games cost 25% less Energy |
| 10 | Sky Feather | Faster on trips | +8 Speed on trips |
| 11 | Snow Crystal | Stays cheerful | Fun falls 20% slower |
| 12 | Kite String | Trains more | +2 training points a day |
| 13 | Sea Glass | Charming on trips | +8 Charm on trips |
| 14 | Spiral Shell | Brings more food | Trip wins bring 1 extra food |
| 15 | Pearl | Bonds faster | +3 Bond a day |
| 16 | Message Bottle | Spots eggs | +0.05 egg chance on trips |

- Trip perks go into the trip's existing snapshot when it is planned (`statScore`, `petAtStart.extraFood`, the egg and
  trinket rolls). The `Expedition` type gains no field.
- Trinkets never change a spar.
- Pet screen: a "Wearing" row with the trinket name and perk text, and a picker listing found trinkets with their
  perks; one worn by another pet says who wears it. Journal Trinkets tab: found trinkets show their perk text.

### B2. Bond unlocks

| Step | From | Unlock |
|---|---|---|
| Close | 25 | Learns a trick: a "Trick" button on the Pet screen plays a short animation and sound. Trusted and Best each add another trick; the button plays the next known one each press. |
| Trusted | 50 | Trains 2 more points a day. |
| Best | 80 | Brings a gift each day: a "Gift" button on the Pet screen, once per UTC day, gives 1 special food. |

- Tricks are visual only: no need or Bond changes.
- The gift: `collectGift(coop, petId, env)`, errors `no-pet`, `not-best`, `collected`, plus the usual not-home errors
  (the pet must be in the Coop, not away or run away). The day is stored as `bond.giftDay?: number`.
- The Bond hearts panel lists all three unlocks, each marked reached or not. The Bond step toast names the unlock.
- The daily training limit is `6 + 2 (Trusted or Best) + 2 (Kite String)`. Everything that shows or checks the limit
  uses one function.

---

## Part C (v0.10.0)

### C1. Play-along spars

- League and Sparring partner fights are played one round at a time. Friend, rival and practice fights are unchanged.
- At the start the opponent's plan and both nonces are fixed, exactly as today. The player then picks a move for round
  1, sees round 1 play out, picks round 2, and so on. After round 3 the full fight is applied once with `applySpar`,
  with the three picks as the plan. Spar sim v1 is not changed.
- This works because in sim v1 a round's result depends only on the moves up to that round. A test must prove it for
  every plan pair over many seeds: the beats of round k from a fight with only k real picks equal the beats of round k
  of the finished fight.
- Before each pick the player sees a **tell**: a line hinting at the opponent's move. The tell is true with chance
  `clamp(0.60 + (myWits − theirWits) × 0.005, 0.40, 0.85)`; otherwise it shows one of the other two moves. The tell
  and its truth come from a stream seeded by both nonces and the round, so they are fixed for the fight.
- The screen also says how good the read is: "Sharp read" from 0.70, "Fair read" from 0.55, else "Shaky read".
- Tell lines: Pounce "{name} crouches low."; Guard "{name} plants its feet."; Trick "{name} has a sly look."
- Leaving mid-fight asks first and applies nothing: no Energy, no record.
- Energy is checked at the start and again when the fight is applied, as today.

## Left to the builder

- Exact layout, icons and CSS of the new cards, rows and toasts, following the existing screens.
- Where the three toasts sit, as long as none covers another.
- Trick animations (three short CSS animations on the pet sprite) and which existing sounds they use.
