# Critter Coop: the Kitchen (gather, cook, treats for Energy) — design

Status: draft for the owner's approval, 2026-12-05. A reviewer has checked it.

## 1. Why

Players say play time is too short. What actually happens: they use up their pets' Energy, and then the game has
nothing for them to do until the pets rest, which takes hours.

- A full pet manages about 7 mini-games: each costs `gameEnergy` 12, and a pet needs `playMinEnergy` 15 to play.
- Sleep refills Energy at `sleepEnergyPerHour` 20, so a tired pet is out for about 4 hours.
- Every activity in the game needs a pet with Energy.

Many players are military and often offline ([offline use case]). They can have long stretches of free time.

The owner's idea: a series of actions or mini-games the player works through to earn Energy back. The Kitchen is that
idea. The player gathers ingredients in solo mini-games, cooks them into treats, and feeds a treat to a pet to restore
its Energy. A tired coop becomes a reason to keep playing instead of a reason to stop.

## 2. Goals, non-goals, anti-goals

**Goals**
- Something to do that never needs a pet: three gathering games and one cooking game, all played by the player alone.
- A "work towards it" loop: gather ingredients from more than one place, cook a recipe from the Cookbook, then feed the
  treat to a pet.
- Treats restore Energy with **fading returns** (owner's pick). Treats always work, but each one the same pet eats in a
  day restores less, down to a floor. There is no hard wall, but rest still matters.
- Works fully offline: no network calls, no timers, no waits.
- Every Kitchen game works by keyboard and touch, can be played with a screen reader, respects reduced motion and
  resists button-mashing, to the same standard as the existing games.

**Non-goals**
- Loosening the daily caps on training points (`trainPointsPerDay`), Charm (`charmPerDay`), spar rewards
  (`sparRewardsPerDay`) or the combine cooldown. These stay as they are. A long session will eventually reach them;
  §8 notes this for the owner.
- Speeding up sleep. Sleep keeps its current rate, so the Kitchen is the only extra source of Energy.
- New pet animations, high-score tables, or sounds beyond the existing `sfx` names.

**Anti-goals** (failure even if it works)
- Any change to a frozen format: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, the fixtures, the league table, the
  `GAMES` rows, or the `FOODS` rows. `FOODS` feeds pet generation (`NON_BASIC_FOODS` → `favFood`/`hatedFood`), share-code
  validation and `CONTENT_TABLES`, so appending treat rows to it would change newly generated pets and make old apps
  reject shared pets.
- Any part of the loop that needs a pet with Energy, or a real-time wait.
- Treats that make Energy free: the fading curve must keep the tenth treat of the day worth much less than the first.

## 3. Constraints

- The stored save stays schema 1. New coop and pet fields are optional in the type and filled in by `migrate`, the
  same way the spar and expedition fields were added.
- Backups: the new content must go through `readableByV010` in `src/store/backup.ts`. A backup holding treats or
  Kitchen state says schema 2, so v0.1.0 refuses it as "newer" instead of mangling it.
- New content tables are append-only from release on, with ids starting at 1.
- Mini-games follow the established pattern: `GameShell`, fixed-step core logic under `src/core/games/`,
  mash-resistance tests (blind mashing stays below tier 1), and keyboard, touch and screen-reader support.
- New art is drawn at 2× cell size (`ART_SCALE` 2): 32×32 for game objects, 16×16 for small icons.
- The Kitchen games are not pet games. They do not go in `GAMES` or `EXTRA_GAMES`, and they don't use `finishGame` or
  `PLAY_GAMES`.

## 4. Approaches considered

| Approach | What it is | Trade-off |
|---|---|---|
| Kitchen games | Solo mini-games, where each finished round earns a treat | Simplest, but just "play a game, get a treat" |
| **Gather, then cook (chosen)** | Ingredients from 2–3 gathering games, then cook a recipe in a cooking game | The "series of actions" feel the owner asked for; the most to build |
| Chores board | Rotating tasks that reuse existing games | Cheap, but some tasks need a pet, so the Energy wall comes back |

The owner chose **gather, then cook**. It matches "a series of actions they have to work towards", adds new things to
do instead of reusing worn-out ones, and needs no pet.

## 5. The design

### 5.1 Where it lives

- A **Kitchen** button on the Coop screen header, next to Journal. Route `#/kitchen`. A Kitchen game plays at
  `#/kitchen/<game key>` inside `GameShell`.
- When a pet can't play, spar, explore or combine because it is `tired`, its refusal message gains a pointer: "Biscuit
  is too tired. Cook a treat in the Kitchen?". The pointer links to `#/kitchen`.
- The Kitchen screen shows:
  - the stash (ingredient counts);
  - three gathering games;
  - the Cookbook, listing each treat with its ingredients, what's missing, and a Cook button;
  - the treats on hand.

```
┌ Kitchen ───────────────────┐
│ Stash: 🍓4  🍯1  🐟2  🍄0 … │
│ [Berry Patch] [Pond] [Forage]│
│ Cookbook                    │
│  Berry Tart  🍓🍓🍯  [Cook] │
│  Fish Crisp  🐟🐟🌿  (need 🌿)│
│ Treats: Berry Tart ×2       │
└────────────────────────────┘
```

**Naming:** the list is called the **Cookbook** and its entries are **dishes**. "Recipes" already means the Journal's
secret hybrid recipes (`RECIPES`, `coop.recipes`), so the Kitchen never uses that word in code or copy.

### 5.2 Ingredients are existing foods

The stash is the coop's existing `inventory` (food id → count). Ingredients are the existing special foods, so the
`FOODS` table is untouched:

| Source | Ingredients (food id) |
|---|---|
| Berry Patch | Glowberry (1), Honeycomb (3), Starfruit (10, rare) |
| Pond | Sunfish (2), Sea Kelp (8) |
| Forage | Mushroom (9), Crunch Beetle (4) |
| Expeditions only | Moss Cake (5), Ember Pepper (6), Cloud Puff (7) |

Expeditions already bring foods home, so a pet's trips also stock the Kitchen. Ingredients can still be fed to pets
as food, as now.

### 5.3 The gathering games

Each game is 30–45 seconds, solo, and set on a Kitchen-themed field. Each has two score tiers, as the pet games do.
The yield follows the tier: below tier 1 gives 2 ingredients, tier 1 gives 3–4, tier 2 gives 5. Ingredients are drawn
by weight from the game's list, with the rare one (Starfruit) at a low weight.

- **Berry Patch:** bushes in a grid ripen one berry at a time. Tap a berry while it's ripe (red). Tapping an unripe one
  (green) or an empty bush costs points and locks that bush briefly. Mashing doesn't pay.
- **Pond:** a timing game. A marker sweeps across a bar, and you cast when it's in the bite zone. The zone shrinks as
  the round goes on. A clean cast lands a fish or kelp, and a miss wastes time.
- **Forage:** a grid of grass tufts. Mushrooms and beetles peek out briefly in a seeded pattern, and you tap them
  before they hide. Some tufts hide thorns, which cost points.

The exact rules, timings, tiers and yield weights are left to the builder, under the same mash-resistance and
reachability tests as the pet games.

### 5.4 Cooking

Cooking a dish from the Cookbook uses up its ingredients and starts **Stir**, a short cooking game of about 20
seconds. Arrows appear in a seeded sequence, and you press each one in time (rhythm or prompt style). A good round
makes 1 treat and a great round makes 2. **Ingredients are only taken when the round finishes (my call).** Quitting, or the app closing mid-round, loses nothing, and no "cooking in progress" state is saved. The game can't be failed into giving
nothing: finishing always makes at least 1 treat.

The dishes are a new append-only table, `DISHES`, in `src/data/dishes.ts`, with ids from 1:

| id | Dish | Ingredients | Notes |
|---|---|---|---|
| 1 | Berry Tart | 2 Glowberry, 1 Honeycomb | |
| 2 | Fish Crisp | 2 Sunfish, 1 Sea Kelp | |
| 3 | Mushroom Pie | 2 Mushroom, 1 Crunch Beetle | |
| 4 | Sea Salad | Sea Kelp, Mushroom, Glowberry | |
| 5 | Starfruit Jelly | Starfruit, Honeycomb, Glowberry | |
| 6 | Ember Stew | Ember Pepper, Sunfish, Mushroom | hearty |
| 7 | Cloud Cake | Cloud Puff, Moss Cake, Honeycomb | hearty |

Hearty dishes need an expedition-only ingredient and restore +10 Energy on top of the fading amount, floor included, still capped at 100. The hearty bonus and the `favFood` Fun bonus are checked against the dish's own ingredients only.

### 5.5 Treats and fading returns

- Treats are kept in a new coop field, `treats` (dish id → count).
- Feeding a treat to a pet restores Energy by the pet's treat count today:

| Treat that day | 1st | 2nd | 3rd | 4th | 5th and later |
|---|---|---|---|---|---|
| Energy | 40 | 30 | 20 | 15 | 10 |

  These values go in `TUNING` as `treatEnergy: [40, 30, 20, 15]` and `treatEnergyFloor: 10`, plus
  `treatHeartyBonus: 10`.
- The count is per pet, per day (`dayIndex`), and stored in `PetLife` as optional `treats?: { day: number; count: number }`.
  It resets at the next day.
- A treat also adds a little Fun (`treatFun` 5). If one of the dish's ingredients is the pet's `favFood`, it adds
  `favFoodFunBonus` as well.
- A dish containing the pet's `hatedFood` is refused with the existing "yuck" reaction, and the treat is kept.
- Treats skip the "full" (Hunger) check: they restore Energy, not Hunger.
- **Energy ceiling (my call):** a pet with Energy at or above `fullAt` (95) refuses a treat with a "not tired" reaction.
  Otherwise the gain is clamped at 100. The hearty bonus is added before clamping.
- **Refusals never use up a slot:** a "yuck" (hated food) or "not tired" refusal keeps the treat and leaves the
  pet's daily count unchanged. The count only moves when Energy is restored.
- The picker labels each treat with the Energy it will actually restore now, after fading and clamping. Dishes with
  the pet's hated food are greyed out with "{name} won't eat this". Hated foods are already shown on the pet's
  trait card, so this reveals nothing new.
- Feeding a treat to a sleeping pet wakes it first, then applies the treat. The reason: tired pets are usually the
  sleeping ones, and making the player tap Rest first is friction.
- A treat counts as care (`lastCareAt`, `careScore`), the same as feeding.
- The pet screen's food picker gains a Treats section. Each treat is labelled with the Energy it will restore now,
  for example "+30 Energy".

### 5.6 Saves and backups

- New coop field `treats?: Record<number, number>`, filled with `{}` by `migrate`.
- New pet-life field `treats?: { day; count }`, absent until a pet first eats a treat.
- `readableByV010` returns false when `treats` holds any count above 0, or when any pet has `treats`. The backup then
  says schema 2. Otherwise a v0.1.0 restore would silently drop them.
- Ingredients are ordinary `inventory` entries, so they need no change.

### 5.7 The loop's balance (intended)

At the floor, a treat restores 10 Energy and a mini-game costs 12. One gathering round (30–45 seconds) plus one Stir
(about 20 seconds) makes 1–2 treats. So past the first few treats of the day, about a minute in the Kitchen buys
about one more game per pet. This is the owner's "fading returns, no hard wall": play never stops, but it gets slower
to fuel the longer someone plays. There is deliberately no daily cap on gathering or on treats in total.

## 6. What's left to the builder

- Each Kitchen game's exact rules, timings, tiers, yield weights and art (2× cells). The owner sees them in testing.
- The Stir game's style (rhythm or prompts) and its good/great thresholds.
- The Kitchen screen layout within the existing panel and notch style, and the Kitchen and treat icons.
- Copy for refusals, yields and treat reactions, in the game's existing voice.
- Whether Kitchen games share `GameShell` as is or through a small wrapper. They have no pet and no `finishGame`.

## 7. Release

My proposal: ship the Kitchen as **v0.6.0** on its own, before the expedition and Bond work (separate spec,
`2026-12-05-critter-coop-bond-design.md`). It fixes the complaint players are making now, and it stands alone. The owner can choose to ship both together instead.
The Kitchen lands first. The Bond work rebases onto it, adding to the same `PetLife`, `TUNING` and `readableByV010` code.

## 8. Notes for the owner

- Once Energy is no longer the wall, a long session reaches the daily caps: training points, Charm and spar rewards.
  After that, games still give Fun but no stat gains. That's left as is (non-goal), but it's the next thing players
  may notice.
- Gathering makes special foods plentiful. Pets' Hunger and Fun become easy to keep high, which is fine for a cozy game.
