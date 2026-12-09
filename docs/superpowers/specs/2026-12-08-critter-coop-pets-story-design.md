# Critter Coop v0.13.0 "Your pet's story": design

Status: draft for the owner's approval, 2026-12-08. Roadmap week 3 (docs/superpowers/roadmap.md, items #14 and #13). Target release: around 2026-12-14.

## Why

Players get attached to their pets, but the game forgets almost everything a pet has done. Trip reports are trimmed to the last 20, and nothing records when a pet grew up, made a friend or won a medal. "Your pet's story" gives each pet a memory (a diary in its own voice) and gives players something to keep and show (a postcard picture of their pet). Both work fully offline, like everything else in the game (the first audience is military players, often without signal).

## Decided with the owner

- **The family tree is dropped from this week.** It was a mistake on the roadmap: the Journal has had family trees since v0.2.0. Week 3 is postcards and the diary.
- **The diary records moments as they happen (approach A).** It's a small new optional save field per pet. Each entry stores only numbers, and the words are written when the diary is shown, so the wording can improve later without touching saves.

## Goals

1. A diary on each pet's page: dated entries in the pet's voice for the moments that matter.
2. Postcards: a picture of one pet in a scene with a caption, saved to the phone or shared through the phone's share sheet.
3. Offline only, no network calls, and no change to any frozen format.

## Non-goals

- Family tree changes.
- Sending a diary or a postcard as a code, or reading a friend's pet's diary. A postcard is an ordinary picture file.
- Entries for every small action (each feeding, pat or game). The diary is for moments, not a log.
- Rebuilding a full history for pets that existed before v0.13.0.
- Free-form diary writing by the player.

## Anti-goals (a failure even if it works)

- Anything leaving the phone without the player choosing to share a picture.
- A diary that floods with near-identical lines ("I won a spar." ×30) and pushes out the milestones.
- A diary that reads like a system log. It's the pet talking, cozy and short.
- A save that an older version misreads, or any change to a frozen format.

## Constraints (from the roadmap's rules that never change)

- Share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every file in `tests/fixtures/`, the league table, existing content rows and `species.ts` never change. New save fields are optional and validated in `migrate`, like `gameNight`. A backup that holds the new field says schema 2 (`src/store/backup.ts`, the same check as `gameNight` and `wearing`). The release adds a frozen `save.m13.json` fixture built from the frozen file on disk.
- `navigate()`, never `location.hash`.
- `scripts/check-dist.mjs` must still pass: no external origins.
- Releasing needs the owner's go-ahead for this change. A launch kit (`marketing/v0.13.0/`) follows the release.

## Approaches considered (diary)

- **A. Record moments as they happen. Picked by the owner.** This adds a new optional `PetLife.diary`, and the diary is complete from v0.13.0 on. The cost is a new frozen field and a frozen list of entry kinds that can only be added to.
- **B. Build it only from data the game already keeps.** No new field. Ruled out because it's thin: trip reports are trimmed, there are no dates for growing up, bond steps or medals, and it would mostly repeat what the pet page already shows.
- **C. One entry per day summing up the day.** Ruled out: it needs daily counters for everything, which means more state and more bugs, and quiet days would all read the same.

Postcards could only sensibly be built one way: draw the card on a canvas with the game's own renderers, then share or save it as a PNG.

## The design

### The diary

**Where it's stored:** a new optional field `PetLife.diary?: DiaryEntry[]`, oldest first.

```ts
interface DiaryEntry {
  at: number;   // ms timestamp of the moment (the first one, if several were merged)
  k: number;    // entry kind, from the frozen DIARY_KINDS table (append-only ids)
  a?: number;   // the kind's detail (a place id, a trait id, a placing…), when it has one
  b?: number;   // a second detail, when the kind has one
  n?: number;   // how many times it happened that day, when entries of this kind merge (≥2; absent means 1)
}
```

Numbers only: no names or free text are stored, so entries stay small and the wording can change later.

**Entry kinds.** These are frozen once released. Ids are only ever added, never reused or renumbered.

| id | Kind | Recorded when | a / b | Merges same day? | Example line (wording is the builder's, in this voice) |
|---|---|---|---|---|---|
| 1 | Arrived | A pet hatches in this coop, or is adopted by copy or egg | a = how (1 hatched, 2 copy, 3 egg from a friend) | no | "I hatched today! Everything is so big." / "I came to live at Moonbarn's coop." |
| 2 | Grew up | `growUp` returns `grew` | none | no | "I'm all grown up now!" |
| 3 | Trip | A trip (kind `explore`) report is created for the pet. Searches for a ran-away pet are not trips: they write kind 5 only | a = place id, b = flags (1 found a trinket, 2 found an egg, 4 got scared) | yes | "I explored the Crystal Caves and found something shiny!" |
| 4 | Ran away | `checkRunaways` marks the pet | none | no | "Nobody played with me, so I went off on my own for a bit." |
| 5 | Came back | A ran-away pet returns to the coop | none | no | "I came home. I missed everyone." |
| 6 | New trait | Drift changes a trait | a = from trait id, b = to trait id | no | "I don't feel so shy any more. I feel brave!" |
| 7 | Bond step | `addBond` returns a `stepUp` | a = step (1 friendly, 2 close, 3 trusted, 4 best) | no | "We're best friends now." |
| 8 | Medal | A play-game medal improves for this pet (`noteBest`'s `medalUp`). Kitchen medals belong to the coop and are not diary moments | a = play-game id, b = medal tier (1 silver, 2 gold: the index in `MEDALS`) | no | "I won a gold medal at Burrow Bop!" |
| 9 | Spar | Any spar the pet fights finishes in `applySpar`: friend, practice (both pets get an entry), League and partner, including duo and play-along spars built on them. Tournament spars are excluded (they never touch the pet) | a = 1 win, 0 loss | yes, per result | "I won 3 spars today!" |
| 10 | League | A League tier is beaten or the pet becomes champion | a = tier, b = 1 if champion | no | "I beat the Meadow Cup!" |
| 11 | Game night | A Game night result is recorded for the pet | a = placing (1–4), b = number of entrants | no | "I was Champion of Game night!" |
| 12 | Parent | The pet is combined and an egg is made | a = egg species id | no | "I'm going to be a parent!" |
| 13 | Moved | The coop arrives on a new phone by QR move. `restoredCoop` gets a parameter saying whether this is a move; a backup restore writes nothing | none | yes | "We moved to a new phone. Same coop, new view." |
| 14 | Started a diary | Added once when an existing pet first loads in v0.13.0 (see backfill) | none | no | "I started a diary today!" |

Hook points: these are the existing places that already return the moment: the `tick` events (`hatched`, `returned`, `ran-away`, `grew`, `drifted`), `addBond`'s `stepUp`, `noteBest`'s medal change, the spar and league ops, the Game night recording, the combine op, the transfer receive and `adopt`. The builder adds one shared pure helper, `addDiary(life, entry)`, and calls it from those ops. The UI never writes entries itself.

**Merging.** For kinds marked "merges", an entry for the same pet, same kind, same `a` (for Spar: same result; for Trip: same place) and the same local calendar day as the newest entry of that kind increases `n` and ORs in `b` flags instead of adding a row. This is how the diary stays readable.

**Cap.** At most 60 entries per pet. When full, the oldest entry that isn't kind 1 (Arrived), 2 (Grew up) or 14 (Started a diary) is dropped, so a pet's beginnings are never pushed out.

**Backfill for existing pets.** The first time a pet without `diary` is ticked in v0.13.0 (in `tick`, which has `now`; `migrate` has no clock), it gets:
- kind 1 (a from `origin.how`), dated `max(pet.bornAt, coop.createdAt)`: a copy keeps its sender's `bornAt`, which can be before this coop existed,
- kind 2 if the pet is an adult (dated "back then": the builder picks a rough timestamp; growing up runs on coop time, not the clock, so it's only an estimate, clamped to now),
- kind 11 for Game night only if `gameNight.best` exists (one entry for the best placing, dated at load), and
- kind 14 at load time.
New pets from v0.13.0 on start with just their kind 1 entry, dated when they actually hatch or arrive.

**Validation (`migrate`).** `diary` must be an array of at most 60 objects. `at` must be a finite number. `k` must be an integer id from 1 to 255. `a`, `b` and `n` must be absent or small non-negative integers. An invalid diary is dropped (set to undefined) rather than failing the whole save, so it can't lock anyone out. Unknown `k` values from a newer version are kept but not shown.

**The pet page.** A "Diary" section on the pet page shows the newest 5 entries, newest first, each with a short local date ("Dec 8") and its line, plus "Read the whole diary". That opens a diary screen (`#/pet/<id>/diary`, via `navigate()`) listing all entries newest first, grouped by month. Each line is in the first person in the pet's voice. Where wording can vary (for example, three ways to say a trip went well), the pick is seeded from the entry so it's stable across views. Diary text lives in a new `src/ui/diaryText.ts` (with tests), like the other `*Text.ts` files. Kitchen wording rules still apply: never say "recipe".

### Postcards

**Where:** a "Make a postcard" button on the pet page. Each diary entry on the diary screen also gets a small "Postcard" action that opens the maker with that entry's line as the caption (my call: cheap, and it ties the two features together).

**The maker** (a screen, `#/pet/<id>/postcard`):
- **Backdrop:** the coop yard (the existing sky, hills and ground scenery), or any trip spot this pet has visited (from its diary Trip entries and its current reports). It's a row of small choices, and the default is the coop yard, or the spot of the diary entry it was opened from. There's no separate Meadow backdrop: the Meadow has no scenery of its own today.
- **Caption:** a short text field (at most 40 characters), prefilled with a suggestion from a small list ("Greetings from the Crystal Caves!", "Mochi says hi!", or the diary line when opened from an entry). It's plain text that's drawn onto the picture, never stored.
- **Preview:** a live preview of the card.
- **Save / Share:** if the phone can share files (`navigator.canShare({ files })`), the button says "Share" and opens the share sheet with the PNG. Otherwise it says "Save picture" and downloads the PNG (`crittercoop-<petname>-<date>.png`). `downloadFile` takes text today: it gets a small change to accept a Blob.

**The card:** a landscape 3:2 PNG, 1200 × 800 px. It shows the backdrop, the pet drawn large with its real look (`drawPetStill`; worn trinkets have no art, so a worn trinket appears only as its name in the footer, "wearing the Moon Pebble"), a cream border in the stamp style of the game's panels, the caption in the game's pixel font, and a small footer with the pet's name, the coop name, the date and "Critter Coop". It's drawn with pixel art scaled up by whole numbers (no smoothing). There's no full-scene art for trip spots (expedition.png holds 32×32 icons only), so each spot's backdrop is composed from the scenery helpers in that spot's own colours, with its expedition icons as props.

**Postcards store nothing.** No save field, no count, no history.

## Testing

- **Core:** unit tests for `addDiary` (append, merge rules, flag OR, cap with protected kinds, unknown kinds kept), the backfill (runs once, deterministic) and each hook (the op that causes the moment adds exactly one entry or merges).
- **Save:** `migrate` validation (good diary kept; bad diary dropped without failing the save), the backup schema 2 when any pet has a diary, and the new frozen `save.m13.json` loading from disk. Earlier fixtures still load unchanged.
- **Text:** `diaryText` gives a line for every kind and a stable variant per entry.
- **UI:** the pet-page diary section, the diary screen, and the postcard maker (choices, caption limit, share vs save button). Canvas drawing gets a smoke test.
- **e2e:** play to a few diary moments (a trip, a medal), see them on the pet page and the diary screen, then make a postcard and check that a PNG download happens, offline.
- Check in a browser at 360 px width before release.

## Left to the builder

- Exact diary wording and variants, within the voice and examples above.
- Layout of the pet-page section, the diary screen and the postcard maker.
- The rough "grew up" date for old adults.
- How trip-spot backdrops are composed from existing art.
- The postcard footer layout and suggestion list.

## Calls I made (for the owner to check)

- The diary keeps at most 60 entries per pet, and beginnings are never dropped.
- Spars and trips merge per day into one line with a count.
- An invalid diary is dropped instead of failing the whole save.
- Postcards are 1200 × 800 landscape, with a 40-character caption, and share where the phone supports it, otherwise save.
- Diary entries can be turned into postcards.
- Every spar mode the pet fights in writes a spar line (practice spars give both pets one). Searches don't count as trips. Kitchen medals aren't diary moments.
- Only a real QR move writes "Moved". Restoring a backup writes nothing.
- An old pet's "Arrived" date is never earlier than the coop's own creation.
- Postcards have no Meadow backdrop, and a worn trinket shows by name only, because neither has art and drawing it would be the biggest job of the week.
- The roadmap row for week 3 is updated to drop #9.
