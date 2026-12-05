# Critter Coop: Bond, and interacting with busy pets (expeditions, sleep, Meadow) — design

Status: draft for the owner's approval, 2026-12-05. A reviewer has checked it; the owner settled bonus strength ("middle").

## 1. Why

When a pet is busy, the player can't do anything with it. Busy means away on an expedition, asleep, or waiting in the
Meadow. Expeditions are watch-only: everything is decided the moment the trip starts, and the story is just revealed
over time.

The owner wants players to keep interacting with their pets while the pets do other things. That interaction should
build something lasting: "a luck multiplier or loyalty multiplier or something". The owner chose:
- **encounter choices** on expeditions;
- a lasting per-pet **Bond**;
- the same idea covering **sleeping** and **Meadow** pets.

This pairs with the Kitchen (`2026-12-05-critter-coop-kitchen-design.md`): both give players something to do when
their pets can't play.

## 2. Goals, non-goals, anti-goals

**Goals**
- On an expedition, the player can step in at each encounter and choose how the pet handles it. The choice changes
  the odds.
- Each pet has a Bond, from 0 to 100. Interacting during trips, sleep and Meadow stays builds it.
- A higher Bond gives lasting benefits: better expedition rolls, a longer wait before a neglected pet runs away, and
  warmer story lines.
- Sleeping and Meadow pets get small, cozy interactions that build Bond.
- **Interacting only ever helps, and staying away never hurts.** An unanswered encounter is handled by the pet with the
  same odds as today. This matters because many players are military and often offline, and can't always check in.

**Non-goals**
- Phone notifications or push. The app is offline. A waiting choice is shown when the player opens the app.
- Bond travelling with shared pets. The share code is frozen at v1, so Bond stays on the device. A pet received by
  share starts at Bond 0 on its new device.
- Changing the runaway search (`resolveSearch`), sparring, combining or pet games.
- Speeding up sleep. Rest keeps its rate, so the Kitchen stays the extra source of Energy.

**Anti-goals** (failure even if it works)
- A player who never interacts getting worse expedition results than today.
- Bond turning into a chore: it must not decay, and the daily cap must stop it rewarding hours of tapping.
- Any change to a frozen format: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, the fixtures, the league table, or the
  content-table rows. New tables and fields are append-only.
- Breaking an expedition already in flight when the player updates the app.

## 3. Constraints

- The stored save stays schema 1. New fields are optional in the type and filled in or tolerated by `migrate`.
- New state must go through `readableByV010`, so a backup with Bond data or interactive expeditions says schema 2.
- Expedition outcomes must stay deterministic and offline: the same seed and the same choices give the same trip, on
  any device and at any time the player answers.
- Copy follows the game's existing voice. Story lines use `fillStory` placeholders.
- Everything works by keyboard, touch and screen reader. A waiting choice is announced once in a polite live region.

## 4. Approaches considered

| Approach | What it is | Trade-off |
|---|---|---|
| **Encounter choices (chosen)** | At each encounter, the player picks how the pet handles it | Meaningful and story-like; needs encounters decided as they happen |
| Cheer meter | Tap Cheer or send a snack now and then to fill a luck meter | Cheap and covers any state, but shallow: soon just tapping a button |
| **Bond (chosen, alongside)** | A lasting per-pet loyalty that grows with interaction | Gives the interaction a lasting reward; stays on the device only |

The owner chose **encounter choices plus Bond**, and asked for sleep and the Meadow to be covered too.

## 5. Bond

- Stored per pet in `PetLife` as optional `bond?: { value: number; day: number; gained: number; tucked?: boolean;
  visits?: number }`:
  - `value` is 0–100;
  - `day` and `gained` track today's gain, with `day` as a `dayIndex`;
  - `tucked` records that the current sleep has been tucked in;
  - `visits` is a small bitmask of today's Meadow visit actions.
  The field is absent until the first gain.
- **Steps, shown as hearts on the pet page:** Friendly (0–24), Close (25–49), Trusted (50–79), Best Friends (80–100). A
  short toast appears when a pet reaches a new step.
- **Gains** (values go in `TUNING`; the builder may tune them):

| Action | Bond |
|---|---|
| Answer an expedition encounter | +3 |
| Answer with a treat | +5 |
| Comfort a pet facing its fear (§6.3) | +3 |
| Tuck in a sleeping pet (once per sleep) | +2 |
| Meadow visit: Pat, Brush or Toss a ball (each once per day per pet) | +2 each |
| Ordinary care: feed, pat, ball, feeding a Kitchen treat | +1 |

- **Daily cap:** `bondPerDay` 10 per pet. Every gain counts toward it, including ordinary care, and gains past the
  cap are dropped silently. Tossing a treat on a trip gives +5 only, not +5 plus +1.
- **Who has Bond:** Bond belongs to one pet on one device. A pet keeps its Bond when it grows up. Hatchlings, combine
  eggs and pets received by share all start at 0, and nothing is inherited.
- **No decay.** Bond never goes down, so the game stays cozy and missing days isn't punished.
- **Benefits:**
  - **Expeditions:** `floor(value / 20)` added to every encounter roll, up to +5 at Best Friends (owner chose "middle" strength).
  - **Runaways:** the neglect window grows by up to `bondRunawayGraceMaxMs` (48 hours) at Bond 100, scaled linearly.
    In `checkRunaways`, `runAt` becomes `max(lastCareAt, armed) + runawayAfterMs + grace(value)`.
  - **Story:** from Close and up, trip stories and the home line can use a Bond line ("{name} looked back, as if
    checking you were still there."). These live in a new append-only set of lines.

## 6. Expedition encounter choices

### 6.1 How an encounter works

- The trip is still planned when it starts: the place, the encounter list, each encounter's random roll, the asides,
  the trip's finds (egg and trinket) and the step times are all drawn from the seed, as now.
- What's no longer fixed at the start is **each encounter's outcome**. Each encounter step is stored as pending, with
  its roll, and is decided when it is answered or when its window closes.
- **The window:** from the encounter's `at` until the next step's `at`. For the last encounter, the window runs until
  the trip ends.
- **A closed window is decided as if at the moment it closed (my call),** even if the app wasn't open then. The
  result depends only on the seed and the choice, so working it out later gives the same answer. A choice can only be
  made, and its Bond earned, while its window is open.
- **The score:** pet stat + trait bonus + Bond bonus + choice bonus + the stored roll, against the place's difficulty.
  This is the same rule as today, plus the two new bonuses. An unanswered encounter gets choice bonus 0, so its odds
  equal today's (Bond can only add).
- A won encounter's food is drawn from a per-encounter rng: `hash32` of the trip seed and the encounter index. That
  way the result never depends on when the player answers.
- The consolation food ("found nothing, here's a snack") is decided at trip end, from the outcomes.
- Each encounter's result and the choice made are kept in the report, for example "You cheered: Pip pushed the log
  aside!".

### 6.2 The choices

Each encounter offers up to three options:

1. **The encounter's own stat:** a verb phrase that fits the situation. The match gives **+10**.
2. **One other stat, chosen at random from the seed:** gives **+3**.
3. **Toss a treat:** uses one Kitchen treat of any dish and gives **+15**. Shown only when the coop has a treat. It
   doesn't count toward the pet's daily treat count and restores no Energy. If the Kitchen hasn't shipped yet, this
   option is hidden.

The order is shuffled from the seed.

**Strength (owner's pick, "middle"):** the values go in `TUNING` as `choiceMatchBonus` 10, `choiceOtherBonus` 3,
`choiceTreatBonus` 15 and `bondExpBonusMax` 5. At the hardest place (Cloud Peaks), a typical pet's chance goes
from about 30% to about 50% with the right choice. A good choice clearly helps, and a well-trained pet still matters
most. The owner rejected "strong" (+15/+5/+25, Bond +10), which made treats near-sure wins, and "gentle"
(+6/+2/+10, Bond +3). The labels are action phrases, one set per stat:
- Speed: "Dash for it"
- Brawn: "Put your back into it"
- Wits: "Think it through"
- Charm: "Cheer them on"

Players read the situation and pick: the story text hints at the stat ("a heavy log", "beetles everywhere"). Choosing
gives Bond (§5).

```
┌ Pip · Mossy Woods ─────────┐
│ A heavy log blocks the     │
│ path!                      │
│ [Put your back into it]    │
│ [Cheer them on]            │
│ [🍪 Toss a treat]          │
│ Pip decides in 4 min…      │
└────────────────────────────┘
```

### 6.3 Fear

- **The plan (my call):** a new trip plans all of its encounters, including any that are the pet's fear, with no
  truncation. `endsAt` is set to the full length when the trip starts. It can later only get **shorter**, never longer.
- At a fear encounter (when the pet isn't immune), the player gets a **Comfort** choice. Comforting gives a chance that
  the pet keeps going: `50% + value / 2 %`, so 100% at Best Friends. The chance is rolled from the stored per-encounter
  rng. If comforted successfully, the encounter is decided as an ordinary one with no choice bonus, and the trip
  carries on.
- If nobody comforts the pet, or Comfort fails, the pet heads home. `endsAt` becomes the fear step's `at` plus
  `expFearReturnFrac` × (planned end − fear step's `at`). Later steps are dropped, along with the trip's planned
  finds (egg and trinket), as today. Pet status, the Quest screen and `settleReturns` read the shortened `endsAt`.
- Comforting gives Bond whether or not it works.

### 6.4 Seeing a waiting choice

- A **"Pip needs you!"** banner on the Coop screen while any trip has an open encounter. Tapping it opens that trip's
  Quest screen.
- The Quest screen shows the open encounter with its options and the time left.
- The coop pet sprite for an away pet isn't shown, because the pet is away. The banner is the cue.

### 6.5 Compatibility

- `Expedition` gains optional `encounters?: PendingEncounter[]` (roll, stat, the two stat options, `chosen?`,
  `result?`). A trip without `encounters` was planned by an older version and plays exactly as before.
- **Two planners (my call):** the existing `resolveExpedition` stays unchanged for trips without `encounters`, and its
  tests and fixtures stay exact. New trips use a new planner with its own rng layout: one stream for the plan, plus a
  per-encounter stream from `hash32(seed, index)`. "Same odds as today" for an unanswered encounter is statistical:
  the same score rule and roll range, not a seed-for-seed match with the old planner.
- `resolveSearch` (looking for a runaway) is unchanged and has no choices.
- `settleReturns` decides any encounter still pending, with no choice, before it settles the trip.

## 7. Sleeping pets

- A sleeping pet's page offers **Tuck in**, once per sleep. It sets `bond.tucked`, gives +2 Bond, and plays a small
  heart overlay.
- When a tucked-in pet wakes, it is **well rested**: +10 Fun (`wellRestedFun`), and `tucked` clears.
- Sleep speed doesn't change.

## 8. Meadow pets

- Time stands still in the Meadow: needs, age and careScore are frozen. That doesn't change.
- Each Meadow pet's card gains **Visit**, which opens Pat, Brush and Toss a ball. Each works once per day per pet,
  gives +2 Bond, and plays a reaction. None of them changes needs.
- This lets players with more than four pets grow close to the ones waiting in the Meadow.

## 9. Saves and backups

- New optional fields: `PetLife.bond` and `Expedition.encounters`. `migrate` tolerates both being absent and
  validates them when present.
- `readableByV010` returns false when any pet has `bond` with a value above 0, so a v0.1.0 restore can't silently drop it.
  `encounters` isn't checked: v0.1.0 has no expeditions, and trip fields are already ignored there, like every M2 field.
- The share code is unchanged. Bond isn't shared.

## 10. What's left to the builder

- Exact Bond gains, the cap and the grace, within the spirit of §5. The defaults are in `TUNING`.
- Bond line copy, the choice labels if better ones fit, toasts and the heart display.
- The simplest correct rule for a comforted or uncomforted fear's early return (§6.3).
- The Quest screen's layout for the choice, and the banner's look.
- Whether the Meadow visit actions get distinct animations or reuse existing overlays (heart, sparkle, note).

## 11. Release

My proposal: ship as **v0.7.0**, after the Kitchen's v0.6.0, so the treat option works from day one. If it ships
first, the treat option stays hidden until the Kitchen lands. The owner can choose one combined release instead.
