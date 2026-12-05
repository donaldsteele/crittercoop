# Critter Coop: Go anywhere (v0.11.0)

Owner request, 2026-12-05: week 1 of the weekly roadmap, "start week 1, build and release". Features #5 (pet sitter
mode) and #6 (move my coop to a new phone, offline). The owner picked the features; every detail below is the
designer's call.

## Why

Many players (military, travel) go days or weeks with no time to play and no signal. Today their pets go hungry, lose
care score and run away while they are gone. They also change phones with no internet, and moving a coop needs a
backup file they have no easy way to carry across.

## Goals

- A player can leave their pets with a pet sitter for any length of time and come back to them exactly as they left them.
- A player can move their whole coop to another phone by pointing one phone's camera at the other, with no internet,
  no account and no file.

## Non-goals

- No notifications, no scheduled sitter (it starts when you press it and ends when you press "I'm back").
- No two-way sync between phones. Moving copies the coop; it does not delete it from the old phone.
- No change to share codes or spar codes.

## Anti-goals (failure even if it works)

- A pet changing in any way while the sitter has it (needs, care score, age, trait drift, running away).
- Any network use. The move must work in airplane mode.
- A move that silently loses or corrupts part of a coop: a moved coop is either exactly the old one or refused.
- Any change to a frozen format: share code v1, spar sim v1, SAVE_SCHEMA 1, existing fixtures, existing table rows.

## Constraints

- The stored save stays schema 1; the new field is optional and validated in `migrate`. A backup says schema 2 while
  the sitter is on (`readableByV010` false): v0.1.0 would ignore the sitter and let the pets starve.
- New frozen fixture `tests/fixtures/save.m11.json` (built from the frozen `save.m9.json` through `migrate` and real ops)
  and a frozen transfer fixture (the frames of a known save), so later versions keep reading moves made by v0.11.0.
- Copy: plain words.

## Approaches considered

**Pet sitter.** (1) A vacation timer the player sets in advance: rejected, a fixed length either ends too early (pets
suffer) or makes the player wait. (2) Slow decay while away instead of none: rejected, any decay over weeks still
empties needs. (3) Freeze pets the way the Meadow already does, until "I'm back" (chosen): the Meadow already freezes
needs, age and care score and runaways already skip Meadow pets, so the rule is known to be safe.

**Moving.** (1) A file sent by Bluetooth or a cable: rejected, phones differ and many players can't find the file.
(2) One QR code: rejected, a coop is 2 to 15 KB compressed and one readable QR holds well under 1 KB. (3) A loop of QR
codes the new phone scans in any order until it has them all (chosen): uses the camera scanner the app already has,
works in airplane mode, and any missed frame comes round again.

## Design

### Pet sitter (#5)

- New field `CoopState.sitter?: { since: number }`.
- `startSitter(coop, env)`: brings every pet up to now (`advance`), then sets `sitter: { since: now }`. Error
  `already-on`.
- While the sitter is on, `tick` freezes every pet that is not away on a trip, the way the Meadow does: only
  `updatedAt` moves (no needs, age, care score, drift or neglect). `checkRunaways` runs away nobody.
- Trips already under way keep going and come home on time with their loot; from then on the pet is frozen too.
  Encounters that close while the player is away are decided the way an unanswered one is today.
- Eggs keep hatching; a pet that hatches is frozen like the others.
- `endSitter(coop, env)`: every pet in the Coop that is not away or run away counts as just cared for
  (`lastCareAt = now`, as bringing a pet into the Coop already does); every frozen pet's `updatedAt` becomes now; the
  field is removed. Returns how many whole days the sitter had them. Error `not-on`.
- Settings: a "Going away?" section explains it ("Your pets won't get hungry, bored or tired, won't grow up and won't
  run away. You can't play with them until you're back.") with a "Leave pets with the sitter" button and a confirm.
- While the sitter is on, every screen except Settings shows the Pet sitter screen: the Coop scene with the pets, "The
  pet sitter has your pets since <date>.", an "I'm back" button and a "Settings" link (to back up or move phones).
  Adopt and spar links wait behind it and open after "I'm back".
- "I'm back" shows "Welcome back! Your pets were looked after for N days." (or "today" for under a day) and opens the
  Coop screen.

### Move to a new phone (#6)

- Transfer format v1, one QR frame each: `CCM1:<z>:<sid>:<i>:<n>:<hash>:<data>`, all in the QR alphanumeric character
  set so the codes stay small. `z` is `D` (deflate-raw) or `N` (none, where the browser has no `CompressionStream`);
  `sid` 4 characters, the same for every frame of one move; `i` 1..`n`; `hash` 8 uppercase hex characters, `hash32` of
  the backup text; `data` up to 600 characters of the Base45 encoding of the (compressed) backup text, split in order.
- The backup text is exactly what "Back up" exports (`exportBackup`), so a moved coop goes through the same checks as a
  restored backup (`parseBackup`, `restoredCoop`).
- Old phone, Settings → "Move to a new phone": a QR code that changes every 600 ms, looping through every frame, with
  "Code 3 of 8" under it, a Pause button, and: "On the new phone, open Critter Coop and choose Move a coop here. Hold the
  phones close until it says done."
- New phone: on the first screen "Moving from another phone? Move a coop here", and in Settings "Move a coop here".
  The camera stays on and collects frames in any order, showing "Got 5 of 8". A frame from a different move (another
  `sid`) starts over. When every frame is in, the coop is rebuilt, its hash checked and `parseBackup` run. It then
  shows the coop's name and pet count with "Use this coop" (and, where a coop already exists, "This replaces the coop
  on this phone."). Any failure says "That didn't come through right. Try again." and starts over.
- No camera or permission refused: "Can't use the camera here. Use a backup file instead." with a link to Restore.
- The old phone keeps its coop. After a move both phones have it; the old phone's move screen says "Both phones now
  have this coop. Keep playing on the new one."

## Left to the builder

- Layout and CSS, following the existing Settings and Onboarding screens.
- How the scanner is kept running between frames (the current `QrScanner` stops after one result).
