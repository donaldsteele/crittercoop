# Critter Coop v0.12.0 "Game night": design

Status: ready for the owner's approval, 2026-12-06. Roadmap week 2 (docs/superpowers/roadmap.md, items #1 and #4). Target release: around 2026-12-12.

## Why

Game night is for a group of friends in the same room, each with Critter Coop on their own phone and their own pets. Today friends can only spar one-on-one by swapping codes. Game night turns that into an evening: a bracket of everyone's pets played live on one phone, a trophy each player takes home, and three mini-games two people play together on one phone. It must work with no internet at all, as everything in the game does (the first audience is military players, often with no signal).

## Decided with the owner

- **Who plays:** everyone brings their own phone with their own pets. One phone hosts.
- **Joining:** a new "Join game night" button on each friend's phone picks a pet and shows a QR code; the host scans it (option 1 of three; the friend spar code and the adoption code were ruled out as confusing and risky).
- **Trophy to take home:** the champion screen shows one QR code that every player scans with their own phone, so the night leaves a trace on each phone.
- **Two-player games:** Match, Copy Me and Burrow Bop.
- **No hints** in tournament spars.

## Goals

1. A tournament for 2 to 8 pets, hosted on one phone, played as live spars passed between the two players.
2. A trophy code that records each pet's result on its owner's phone.
3. Two-player versions of Match, Copy Me and Burrow Bop on one phone.
4. All of it offline, with no network calls.

## Non-goals

- Playing across two phones live, or online play of any kind.
- Two-player versions of the other nine games (later weeks can add more).
- Tournament results changing stats, the spar record, ribbons, League progress, medals or daily goals.
- A spectator or TV mode.

## Anti-goals (a failure even if it works)

- A friend's pet changing on their phone without them scanning anything.
- Anything leaving the phone.
- Any change to frozen formats or to how friend spars and the League play.
- Fast, stressful pacing outside Burrow Bop. The game is cozy; Match and Copy Me stay calm.

## Constraints (from the roadmap's never-changing rules)

- Share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table and existing content rows never change. New code kinds and new save fields are added, never changed. New save fields are optional and validated, and the release adds a frozen `save.m12.json` fixture built from the frozen file on disk.
- Older versions that meet a new code kind must say it needs a newer version (the existing `'newer-version'` path for unknown kinds), never crash or misread it.
- `navigate()` for navigation, never `location.hash`.
- `scripts/check-dist.mjs` must still pass: no external origins.
- Release needs the owner's per-change go-ahead; a launch kit (`marketing/v0.12.0/`) follows.

## Approaches considered

**How a friend joins (owner picked 1):**
1. A new "Join game night" button that shows an entry code. One tap, one code. Friends need v0.12.0, which they need for the trophy anyway; the PWA updates itself on next open.
2. The existing friend spar code. Works with older versions, but makes friends pick three moves the tournament ignores.
3. The adoption code. Ruled out: it is the code for giving a pet away, and confusing the two risks an unwanted adoption.

**How two humans spar (one sensible way):** reuse sim v1 unchanged through the prefix property that today's live spars rely on (`src/core/sparLive.ts`: the beats of round k depend only on moves up to round k, so a fight simulated with the real picks so far, padded with `'guard'`, shows the same rounds 1..k as the finished fight). For two humans both sides are padded. A new sim was ruled out: it would change how spars play and break the frozen sim.

## The design

### Entry point

A "Game night" entry on the Play screen opens a small hub with three choices: **Host a tournament**, **Join game night**, **Two-player games**. (Placement within the Play screen is the builder's call.)

### Joining (friend's phone)

- "Join game night" lists the coop's pets; the player picks one and a QR code appears, with the pet drawn above it and "Show this to the host".
- Which pets can join uses the existing readiness rules except tiredness: a pet on a trip, in the Meadow, ran away, or with the pet sitter can't join, with the usual reason shown. Tiredness doesn't matter because the tournament costs nothing.
- The **entry code** is a new share-code kind (kind 3) carrying the same pet snapshot body as a friend spar code (pet, coop id, coop name) plus a random u32 nonce. It has no plan. It can also be shown as a link (`#/join/<code>`), but scanning in the host's tournament screen is the main path.

### Hosting

- **Setup:** the host taps "Host a tournament", then adds entrants: **Scan a friend's pet** (camera, same scanner as friend spars) or **Add one of mine** (the host's own pets, same readiness rules). 2 to 8 entrants. The same pet (same coop id and pet id) can't be added twice; one coop can enter several pets.
- Codes that aren't entry codes are refused with a clear message ("That's a spar code. Ask your friend to tap Join game night."). A code from a newer version says so.
- **Bracket:** the host taps Start. Entrants are shuffled into a single-elimination bracket. With a count that isn't a power of two, byes go to random entrants in round one. The bracket is shown with names and pets.
- **Saving:** the tournament in progress is stored in its own localStorage key, outside the main save, so a locked screen or a closed app resumes where it left off. Ending the night clears it. A tournament older than 24 hours is offered as "Resume or start over".

### A match

- The screen names the two pets and whose turn it is: "Mochi's player, pick a move. Biscuit's player, look away."
- Each round: player one picks (pounce, guard or trick), taps Done, and the screen goes to "Pass the phone to Biscuit's player". Player two picks and taps Done. The round then plays out with both moves revealed, using the existing live spar beats and animation.
- Who picks first alternates each round.
- After three rounds the winner is shown, and the bracket advances. Draws follow sim v1's existing result (it always names a winner); if it can't, the builder adds a deterministic tiebreak recorded in the plan, never a change to sim v1.
- **Hints:** today's live spars show a hint ("your pet thinks they'll pounce") that reveals the computer's fixed move with a Wits-based chance. With two people there is no fixed move to reveal before both have picked. **Decided by the owner: no hints in tournament spars.** Reading the person across from you is the game, and picking order gives no advantage.
- **No costs:** tournament spars don't tire pets, don't change needs, don't count in the spar record, ribbons, League or daily goals.

### The champion screen and the trophy code

- The final ends on a champion screen: the champion pet, "Champion of Game night", the bracket, and a **trophy code** (QR) with "Everyone, scan this with your own phone".
- The **trophy code** is a new share-code kind (kind 4) carrying: a random u32 night id, the date (minutes since the code epoch), the number of entrants (2 to 8), the champion's name and coop name (for display), and for each entrant its coop id (4 bytes), pet id (6 bytes) and placing (1 champion, 2 runner-up, 3 semi-final, 4 quarter-final). About 100 bytes, well inside one QR code. It can also be a link (`#/trophy/<code>`), but the champion screen tells players to scan it from inside the app (Game night → "Scan a trophy"), because on iPhone a home-screen app keeps a separate save from Safari, so a link opened from the camera can land in the wrong save. The adopt and spar links have the same limit today.
- **Receiving:** scanning it on a friend's phone (from Game night → "Scan a trophy", or by opening the link) finds that coop's own pets in the list and records the result for each: "Mochi was Champion of Game night (6 pets)!" or "Biscuit made the semi-final at Game night (6 pets)." If none of the coop's pets played: "None of your pets played in this Game night."
- **Once per pet:** each pet keeps the night ids it has recorded; scanning the same code again says "Already recorded". This stops repeats and stops pets that didn't play from collecting. It is casual protection, not security: a determined person could forge a code, and that is acceptable for an offline game.
- The host's own entered pets get their results recorded automatically when the champion is crowned.
- The champion screen stays until the host taps "End night", so late scanners can still scan.

### What a pet keeps

A new optional field on `PetLife`: `gameNight?: { played: number; trophies: number; best: number; nights: number[] }`.
- `played` counts nights, `trophies` counts championships, `best` is the best placing (1 is best), `nights` holds the most recent 50 night ids for the once-per-pet check.
- The pet page shows it when present: a trophy icon with "Game night champion ×2" or "Played Game night ×3 · best: semi-final".
- Validated in `migrate` like other optional fields; added to a new frozen `save.m12.json`.
- Earlier I told the owner the result would appear "in the journal". The Journal screen today lists species, recipes and trinkets, not events, so the result shows on the pet page instead; week 3's pet diary can list each night.

### Two-player games

From Game night → Two-player games, then the game, then each player picks a pet as their player (from the host's coop; during a tournament, also from the night's entrants). Just for fun: no stat gains, no medals, no best scores, no daily goals, no tiredness.

| Game | How two play | Ends |
|---|---|---|
| **Match** | Take turns flipping two cards. A pair scores and you go again; a miss passes the turn. The current player's pet and name are shown. | All pairs found. Most pairs wins; equal pairs is a draw. |
| **Copy Me** | Take turns. Before each turn the game plays the whole pattern so far, as in single-player; the player repeats it, then taps one new pad to add it. | The first player to miss loses. |
| **Burrow Bop** | Head to head. The phone lies flat between the players; the screen splits in two, with the far half drawn upside down. Each player bops the moles on their own half and avoids the bees. Both halves get the same pattern of moles at the same times, so it's fair. Needs multi-touch. | When the timer ends. Higher score wins; equal is a draw. |

Each two-player game reuses its single-player game's art, sounds and pacing; the builder decides whether that means a mode inside the existing component or a sibling component. The result card shows the winner's pet and offers Rematch or Back.

## Left to the builder

- Exact screen layout, wording beyond what's quoted here, and where Game night sits on the Play screen.
- Component structure for the two-player games.
- Byte layout details of the two new code kinds within the share-code v1 framing (version byte, kind, body, reserved, CRC), as long as old decoders treat them as unknown kinds.
- The Burrow Bop timer length and mole rate (start from the single-player values).

## Testing

- Core: entry and trophy codes round-trip; old-kind decoding is unchanged (existing fixtures still pass); a version without the new kinds reports `'newer-version'`.
- A test proving the prefix property with **both** sides padded. If it doesn't hold, stop and bring it to the owner; the fallback is that each player locks all three moves up front, hidden, and the fight then plays out round by round.
- Bracket: sizes 2 to 8, byes, no pet twice, resume from storage.
- Trophy: records once per pet, refuses repeats, ignores pets of other coops, host pets recorded automatically.
- `save.m12.json` fixture, and migrate validation of `gameNight`.
- Two-player games: turn passing, scoring, draws, and Burrow Bop's same pattern on both halves.
- e2e on the production build: two browser contexts (host and friend) join by code, play a 2-pet tournament, and the friend scans the trophy.

## Calls made after the builder check

- **Copy Me plays the pattern back** before each turn (my call): it keeps the game calm and reuses the single-player playback. The first wrong tap ends it.
- **The trophy is scanned inside the app** (my call); the link is a convenience only, for the iPhone separate-save reason above.
