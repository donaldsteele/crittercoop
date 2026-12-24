# Critter Coop v0.14.0 "Friends, further": design

Status: draft, 2026-12-23. Roadmap week 4 (docs/superpowers/roadmap.md, items #2 and #3). The owner delegated every open question ("keep going"); the calls are listed at the end.

## Why

Friends can already swap pets, eggs, spar codes and Game night entries, but nothing they own can travel between coops, and a friend's pet can only ever fight yours. "Friends, further" adds two gentle ways to share: a gift code that moves food, a dish or a trinket from one coop to another, and a team trip where a friend's pet goes exploring alongside yours. Both are codes and links like the ones players already know, and both work fully offline (the first audience is military players, often without signal).

## Goals

1. **Gift codes.** Send a friend up to 5 of one food, dish or trinket as a one-time code. The item leaves your coop when the code is made, and each phone can take a gift once.
2. **Team trips.** Share a team code for one of your pets. A friend picks one of their own pets and a place, and your pet goes along and helps at encounters.
3. Offline only, no network calls, and no change to any frozen format. The new code kinds are additions.

## Non-goals

- A server, accounts or any check that a gift was taken only once across all phones.
- Taking back a gift (it would duplicate the item).
- Gifting pets, eggs, basic Chow or more than one kind of item in one code.
- Team spars or team Game night. Spar sim v1 is untouched.
- Drawing the friend's pet on the trip screen (the trip keeps only a small snapshot; see Calls).
- The sender's pet learning anything from the trip: loot, Bond and diary lines go to the receiving coop only.

## Anti-goals (a failure even if it works)

- An item that is lost because a screen closed before the code was shared.
- An item duplicated by a reload, a second tab or a retried save.
- A friend's pet that makes a trip harder or scarier than going alone.
- A save, backup or code that an older version misreads, or any change to a frozen format.
- The Kitchen saying "recipe".

## Constraints (from the roadmap's rules that never change)

- Share code v1 kinds 0 to 4, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table, existing content rows, `species.ts` and transfer format v1 never change.
- New save fields are optional and validated in `migrate`. A backup that v0.1.0 can't read safely says schema 2 (`readableByV010` in `src/store/backup.ts`).
- The release adds frozen fixtures: `tests/fixtures/sharecodes.m14.json` (gift and team codes) and `tests/fixtures/save.m14.json`, built from the frozen `save.m13.json` on disk.
- `navigate()`, never `location.hash`. `scripts/check-dist.mjs` must still pass.
- Releasing needs the owner's go-ahead for this change. A launch kit (`marketing/v0.14.0/`) follows.

## The design

### Two new code kinds

Both use the share code v1 framing in `src/core/sharecode.ts`: version byte 1 first, then the kind byte, a reserved u16 of 0 and a CRC-16 last, base64url. The layouts freeze at release and can only be extended through the reserved u16.

**Kind 5, gift:** version u8, kind u8 = 5, nonce u32, sender coop id (4 bytes), sender coop name (the packed name used by every code), item type u8 (0 food, 1 dish, 2 trinket), item id u8, count u8 (1 to 5), reserved u16, CRC-16.

**Kind 6, team:** the copy body (exactly as kind 0 writes it, with kind byte 6), then nonce u32, then reserved u16 and CRC-16. This is the Game night entry layout (kind 3) with a different kind byte.

**Who reads what.**
- `decodeShareCode` and `decodeAnyCode` answer `'gift'` for kind 5 and `'team'` for kind 6 (as they answer `'game-night'` for kinds 3 and 4), so Adopt and Spar can point to the right screen.
- A new `decodeGiftOrTeam` reads only kinds 5 and 6 and answers `'not-gift-or-team'` for kinds 0 to 4.
- `decodeGameNightCode` answers `'not-game-night'` for 5 and 6.
- Kind 7 and above stay `'newer-version'` everywhere.
- A gift with item type 3 or above is `'newer-version'`. A count of 0 or above 5, or basic Chow (food 0), is `'corrupt'`. An item id this version doesn't know is `'unknown-content'`, shown with the newer-version wording.

**Older apps (verified, not changed).** Every release from v0.1.0 to v0.11.x throws "newer" for any kind above 2 it doesn't read, and v0.12.0 to v0.13.x for any kind above 4. So a pasted bare gift or team code says "needs a newer Critter Coop" in every older app. A full `#/gift/…` or `#/team/…` link is a route older apps don't know: tapped, it opens their home screen, and pasted into Adopt it reads as broken. The code itself still works once they update, and nothing is lost (see Calls). A v0.1.0 compat test pins the bare-code answer.

**Links.** `https://crittercoop.com/#/gift/<code>` and `https://crittercoop.com/#/team/<code>`. `extractLink` learns both routes, so Scan and Paste on the Adopt screen open them.

### Gift codes

**Making one** (`#/gift`, from a "Send a gift" button on the Coop screen next to Game night):
- Pick one item from what the coop has: special foods from `inventory`, dishes from `treats`, trinkets from `trinkets`.
- Trinkets a pet is wearing don't count as spare: a pet must take one off first.
- Pick a count from 1 to `min(5, spare)`, then tap "Make gift code".
- The copy says it plainly before the tap: "It leaves your coop as soon as you make the code."
- The op removes the items, draws a fresh nonce and returns the code in one saved step. The screen then shows the QR code, the link, Copy and Share, and "The code works once on each phone."
- A dish is a "dish" or "treat" in every word. Never "recipe".

**Codes you made.** The coop keeps the newest 10 gift codes it made (`giftsMade`), listed under "Gifts you made" on the gift screen with "Show code". A closed screen or a reload never loses a code. Nobody can see whether a code was taken: there's no server.

**Taking one** (`#/gift/<code>`). This works like the adopt link screen:
- A preview says "{Coop} sent you 2 Glowberries", then a "Take it" button.
- Taking adds the items to the coop and remembers the gift as `g:<coopId>:<nonce>`.
- Refusals:
  - your own coop's gift: "That's your own gift!"
  - a gift already taken: "You've already taken this gift."
  - unknown content: "This gift needs a newer Critter Coop." with the Update button
  - corrupt: "This code looks broken. Ask your friend to send it again."
- With no coop yet, the screen asks the player to start their coop and open the link again.

A gift code sent to several friends works once on each of their phones. That cost is accepted: it's a cozy game with no server.

### Team trips

**Sharing a team code.** The pet's Share screen gets a third choice, "Send a team trip code" ("Your friend's pet takes {name} along on a trip"). It encodes the pet as it is now, plus a fresh nonce. The pet stays home and nothing is stored.

**Starting one** (`#/team/<code>`):
- A preview of the friend's pet ("from {Coop}").
- "Who goes with {friend}?": your pets, each enabled only when it passes the normal trip check (`canExplore`). Others show the usual refusal line.
- The four place cards from the trip screen.
- Tapping a place starts the trip, and the screen goes to your pet's page as a normal trip does.
- Refusals: your own coop's code ("That's your own pet!"), a code this coop already used ("You've already been on a trip with this code."), unknown content (newer wording), corrupt.
- The code is remembered as `t:<coopId>:<nonce>` when the trip starts, not when it's opened.

**How the friend helps.**
- At planning, each encounter's `statScore` is the better of your pet's score (stat + trait bonus + worn-trinket perk, as today) and the friend's score (the friend's stat + its trait bonus) for that encounter's stat.
- Only your pet's fear and your pet's trait effects (fear immunity, extra or fewer encounters, extra food) count.
- Bond is yours only.
- Everything is fixed when the trip starts: decisions read the stored trip, never the code or any live state.
- A friend can make a trip easier but never harder or scarier.

**Story.** A team trip gets one team aside, naming both pets, from its own stream (`hash32('team', seed)`). Its home line comes from a new append-only `TEAM_LINES` table (`{name}`, `{friend}` and `{place}`). A trip without a friend plans exactly as before, draw for draw.

**What the trip stores.** `Expedition.friend?: { petId, name, speciesId, coopId, coopName, stats }` is optional and validated. A pet away on a team trip, or a team report, makes a backup say schema 2.

**Coming home.**
- Loot goes to your coop only.
- The report says "with {friend} from {Coop}" and offers "Send {friend} a thank-you", which opens the gift maker titled "A thank-you for {friend}". It's an ordinary gift code, with no new format.
- Your pet's diary gets kind 15, Team trip (`a` = place id, `b` = the trip flags of kind 3), instead of kind 3. Same day and same place merge, like trips.
- Diary entries stay numbers only, so the line names the friend while the matching report is still kept ("I went to the Crystal Caves with Biscuit!"). After that it says "a friend".

### The remembered list and the save

- `CoopState.takenCodes?: string[]`: gift (`g:`) and team (`t:`) keys, newest last, keeping the newest 200. `migrate` keeps only well-formed keys and the newest 200. Absent stays absent.
- `CoopState.giftsMade?: { code: string; at: number }[]`: newest last, keeping 10. It's filtered the same way.
- `Expedition.friend` is validated with the trip, like `petAtStart`.
- `takenCodes` and `giftsMade` don't force schema 2: v0.1.0 ignores both, and losing them only lets a gift be taken again on that old phone.
- The diary kind list gains 15 (append-only). Kinds 1 to 14 are unchanged. A v0.13.0 tab keeps a kind-15 entry and doesn't show it.

## Testing

- **Codes:** round-trips, byte layouts, every refusal, who reads which kind, links, `extractLink`. Older fixtures decode exactly as before. A v0.1.0 compat test reads the m14 codes as newer-version.
- **Gift core:** making removes exactly the items and records the code. Worn trinkets aren't spare. Taking adds them once. Own gift, taken gift and the 200 cap are covered, and a retried save never duplicates.
- **Team core:** a trip with no friend is unchanged. Each encounter uses the better score, fear comes from your pet only, there's one team aside, the snapshot is stored, a late decision equals an on-time one, `startTeamTrip` refusals and remembering are covered, and diary kind 15 merges.
- **Save and backup:** new fields round-trip, bad keys are filtered, and schema 2 applies for a friend on a trip. The frozen `save.m14.json` loads, and every earlier fixture still loads.
- **UI:** gift maker, receiver, thank-you, team trip screen, Share choice, report line, Adopt and Spar pointing to the right screen.
- **e2e:** two browser contexts. A gift is made, taken once and refused a second time. A team code is shared and a team trip starts, returns and shows its report and diary line. All offline.
- Check in a browser at 360 px width before release.

## Left to the builder

- Exact team lines (at least 4 asides and 3 home lines), within the cozy voice.
- Layout of the gift screens and the team trip screen.
- Where the thank-you button sits on the report.
- Plural wording of item names ("2 Glowberries", "a Moon Pebble").

## Calls made

The owner delegated these rulings (`.superpowers/roadmap/week4-rulings.md`):

- Gift items leave the sender's coop when the code is made. The receiver remembers each gift's nonce and takes it once. A code sent to several friends works once on each phone.
- Gift is share kind 5 with the layout above. Kinds 0 to 4 stay frozen, and kind 5 freezes at release.
- One item type per gift, with a count from 1 to 5 capped by what the sender has.
- The receiver flow mirrors the adopt and spar link screens, with the refusals above.
- Remembered nonces are a new optional validated CoopState field that keeps the newest 200.
- There's no "take back". The copy tells the sender the item leaves now.
- Older apps already say "newer version" for unknown kinds. This is verified, not changed.
- A team code is share kind 6: the copy body plus a nonce, like kind 3.
- The receiver picks a ready pet and a place, and the friend's pet goes too.
- The better of the two scores counts, only your pet's fear counts, and everything is snapshotted at start.
- The story names both pets, using new content rows only.
- Loot goes to your coop. The thank-you opens the gift screen.
- A team code works once per coop.
- `Expedition.friend` is optional and validated, and makes a backup say schema 2.
- Diary kind 15 merges on the same day and place.
- Spar sim v1 is untouched, and trinkets never affect spars.
- The fixture is `save.m14.json`, built from m13 on disk. The version is 0.14.0.

My calls (each with its cost if wrong):

- **One shared list, `takenCodes`, with `g:`/`t:` prefixed keys including the sender coop id.** Cost if wrong: none to players. A second list later is an append.
- **"The better score" is folded into each encounter's `statScore` at planning, for the encounter's stat.** Today the stat score is always the encounter's own stat, and the choice only adds a bonus. Cost if wrong: if the owner meant the friend's score for the *chosen* stat, that needs new snapshot fields for trips planned from then on. Trips already planned keep their scores.
- **The friend gets its trait bonus but no trinket perk and no Bond.** The code carries neither. Cost: team trips are a little weaker than they could be.
- **`giftsMade` keeps the last 10 codes made, so a closed screen can't lose an item.** Cost: one more optional field.
- **Basic Chow can't be gifted, and a worn trinket isn't spare.** Cost: none expected. Chow is free.
- **Gift and team links get their own routes (`#/gift/`, `#/team/`), like `#/join/`.** Cost: in an app older than v0.14.0 a tapped link opens home, and a pasted full link reads as broken. Only a bare code says "needs a newer Critter Coop". Routing through `#/adopt/` would give old apps the update message, at the price of a confusing link and an Adopt detour.
- **A gift or team link opened with no coop asks the player to start a coop and reopen it.** There's no stash through onboarding. Cost: one extra tap for a brand-new player.
- **The trip stores only a small friend snapshot, so the friend's pet is named, not drawn.** Cost: less charm. Adding genes later is an append.
- **Diary kind 15 names the friend from the matching report while it's kept, else "a friend".** This keeps diary entries numbers-only. Cost: old lines lose the name once reports roll off (newest 20).
- **Taking a gift writes no diary line**, because it's a coop moment, not a pet's.
- **`takenCodes` and `giftsMade` don't make a backup schema 2.** Cost: on a v0.1.0 restore, a gift could be taken a second time.
