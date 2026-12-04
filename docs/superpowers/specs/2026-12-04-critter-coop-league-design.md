# Critter Coop: the Spar League (computer opponents) — design

Status: draft for owner approval, 2026-12-04.
Builds on: `2026-12-02-critter-coop-sparring-design.md` (the sparring spec). Everything there still holds unless this
document says otherwise.

## 1. Why

Today a pet can only spar against a friend's pet (code swap), another of your own pets (Practice), or a friend's pet
you met before (Rival). A player with one pet and no friends nearby, such as a new player or someone offline for
months, can't spar at all. The owner wants computer-made opponents that:

- are always there,
- pay ribbons and food,
- get tougher as you win,
- form a ladder to climb.

The owner picked the "fixed league" approach (section 4).

## 2. Goals, non-goals, anti-goals

**Goals**
- A **League** of 8 tiers × 3 opponents, the same for every player, climbed per pet.
- A **Sparring partner**: an always-available opponent near your pet's strength.
- League wins earn ribbons. Every computer fight counts toward the existing food reward cap.
- Training matters: the top tiers need a trained pet.
- Works fully offline, with no network calls (a hard requirement, see the offline use case).

**Non-goals**
- A daily tournament or cup. It could come later on top of this.
- Smarter computer plans that read your pet. Opponents pick plans the way Practice and Rival opponents do now.
- Online leaderboards.
- New art. Opponents use existing species, forms and patterns.

**Anti-goals** (failure even if it technically works)
- Changing how a friend fight resolves. Sim v1, the spar code, the share code and `SAVE_SCHEMA = 1` are frozen.
- Ribbon farming: beating the same easy opponent over and over must not pile up ribbons.
- A league that differs between phones or app versions. Tier 3, slot 2 is the same pet for everyone, forever.

## 3. Constraints (from the existing project)

- **Fights:** `simulateSpar` (sim v1) runs unchanged. Each computer opponent is a normal `SparPayload` and goes through
  `normalised()`, so stats are clamped to 0–100 like any code.
- **Opponent identity:** `applySpar` rejects an opponent whose `senderCoopId` equals yours. Computer opponents use one
  fixed reserved coop id, `LEAGUE_COOP_ID`, which can never equal a real coop's id. The builder checks how coop ids are
  made and picks a value outside that space, or one with a vanishing collision chance plus an explicit guard.
- **Save:** changes are append-only and optional (`PetLife.league?`). An old save loads with no league progress. Backups
  carry the new field like any other `PetLife` field.
- **Stats:** fresh pets roll 10–40 per stat. Training caps a stat at 50 (`statTrainCap`). Trait effects in a spar add
  bonuses on top.

## 4. Approaches considered

- **A. Opponents scale to your pet.** Always a close fight, but training barely matters and there's no real ladder.
- **B. Fixed league (chosen).** Fixed, seeded opponents in tiers. Training gets a purpose and the ladder means
  something. The cost is that the tier strengths need tuning.
- **C. Daily tournament.** A fresh daily bracket from the date, but no long climb and one try a day. Left for later.

The owner chose **B**, with a Sparring partner (the good part of A) as the always-there opponent.

## 5. The League

### 5.1 Tiers

There are 8 tiers, each with 3 opponents (slots 1–3). Working names, the builder's call to polish:

1 Sprout · 2 Pebble · 3 Clover · 4 Acorn · 5 Brook · 6 Thistle · 7 Summit · 8 Champion

- A pet starts at tier 1.
- Beating all 3 opponents of its current tier, in any order, moves it up a tier.
- Beating tier 8 makes the pet a **League Champion**. That's permanent, and tier 8 stays open for rematches.
- A pet can rematch any opponent in its current or earlier tiers. Later tiers are locked.
- Losing costs nothing beyond the normal spar energy.

### 5.2 Opponents: generated once, then frozen

- **Generated once:** the 24 opponents are produced by a script (`scripts/make-league.ts`, like the fixtures script)
  from a fixed seed. The script writes a committed data table, `src/data/league.ts`.
- **Frozen:** the table can only be appended to. Tests pin it, the way fixtures are pinned, so content changes or
  generator changes never alter an existing opponent.
- **Each opponent holds** a full `Pet` snapshot (id, name, species, form, pattern, size, traits, fear, stats, stage
  `adult`), plus a trainer name shown as its coop name (for example "Coach Bramble"). Names come from the existing
  name generator.
- **Species:** spread across the base species, so the ladder shows variety. No tier repeats a species.
- **Stats rise by tier**, so a trained pet is needed near the top. Targets, checked by a test that plays many fights
  (Monte Carlo over fresh nonces, using the real `simulateSpar` and `pickPlan` on both sides):
  - A fresh pet with all stats 25 wins **at least 60%** of fights against each tier-1 opponent, and **at most 35%**
    against each tier-3 opponent.
  - A pet with all stats 50 (fully trained) wins **40–60%** against each tier-8 opponent.
  - Each tier's average opponent strength is strictly above the tier below it.
  - The builder sets the stat bands and traits to meet these, and records the bands in the script.
- **Plans:** each fight, the opponent's plan comes from `pickPlan` seeded by a fresh nonce, exactly as for Rival
  opponents (sparring spec §4.5).

### 5.3 Rewards

- **Ribbon:** only for the **first win against each league opponent**, so at most 24 per pet. A rematch win gives no
  ribbon.
- **Food:** every computer fight, win or lose, counts toward the existing shared `sparRewardsPerDay` (3) cap, the same
  as other spars.
- **Needs:** fun +15 and energy −10 for your pet, the same as other spars. Computer opponents have no state.
- **Charm:** a league fight trains Charm like a Rival fight. A Sparring-partner fight doesn't, like Practice.
- **Record:** `w`/`l` count all fights, as now. Computer opponents are never added to the Rivals list.
- **Repeats:** a fight already in `sparSeen` replays and changes nothing, as now.

### 5.4 Saved progress

`PetLife.league?: { tier: number; beaten: number[]; champion?: true }`
- `tier` is 1–8.
- `beaten` holds the opponent indexes (0–23) this pet has beaten at least once. This drives first-win ribbons and the
  tier unlock.
- `champion` is set when all three tier-8 opponents have been beaten.
- Absent means tier 1 with nothing beaten.

## 6. The Sparring partner

- **Always available**, and made fresh for each fight from your pet:
  - species, form and pattern chosen at random from the base species;
  - each stat is your pet's stat ±5, from a fresh nonce, clamped to 0–100;
  - two random rollable traits, and a generated name.
- Its coop name is "Sparring partner", with the same reserved `LEAGUE_COOP_ID`.
- **No ribbon** and no Charm training, but it does count toward the food cap, fun, energy and `w`/`l`, like Practice.
- **Rematch** keeps the same partner snapshot. Leaving and coming back makes a new one.

## 7. Screens

The **Spar screen** gains two new opponent choices next to Friend nearby, Practice and Rival:

```
Choose an opponent
[ Friend nearby ] [ Practice ] [ Rivals ]
[ League ]        [ Sparring partner ]
```

**League** shows the pet's ladder:

```
League · Tier 3 Clover        Ribbons 7
  ✓ Mossy (Coach Fern)         Bunny · beaten
    Tock (Coach Ash)           Newt
    Bramble (Coach Wren)       Fox
  Tiers: 1 ✓ 2 ✓ 3 ● 4 🔒 … 8 🔒
```

- Pick an opponent to see its card (species, stats, traits), then plan, then fight.
- Earlier tiers can be opened for rematches.
- The flow is the same as Rival: plan choice, then playback, then the result.

**Result** adds two lines where they apply: "First win against Tock: +1 ribbon" and "Tier 4 Acorn unlocked!" or
"Pip is a League Champion!".

**Pet card / pet screen:** a small league line, "League: Tier 3 Clover" or "League Champion".

**Journal:** no change needed, but the builder may add a Champion mark next to champion pets if it's cheap.

Copy, layout and accessibility follow the existing spar screens: real buttons, labels, the focus ring, and reduced motion.

## 8. Testing

- **Unit tests:**
  - the league table is pinned (snapshot or hash);
  - the tier unlock and champion rules;
  - ribbons on first win only;
  - the shared food cap;
  - the Charm rule;
  - no rival entry for computer opponents;
  - a repeated fight changes nothing;
  - an old save with no `league` field loads at tier 1;
  - the partner's stats stay within ±5 and are clamped;
  - the `LEAGUE_COOP_ID` guard.
- **Balance test:** the Monte Carlo targets in §5.2.
- **e2e:** offline, a fresh pet fights the Sparring partner, then beats a tier-1 opponent (with the fake clock) and sees
  the ribbon line. The fight must be deterministic in the test: pick a strong test pet or a seeded env.
- **Unchanged:** existing friend, practice and rival tests and the fixtures.

## 9. Left to the builder

Tier names and copy polish, the exact stat bands and traits (to meet §5.2), trainer names, the reserved coop id value,
the layout details of the League panel, and whether the Journal shows a Champion mark.
