# Critter Coop: Milestone 2 (Expeditions, Six More Species, Runaways) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add expeditions (four places with loot, eggs, trinkets and story logs), the other six species, runaways after about 3 days without care, and the search expedition that wins a runaway back. Live v0.1.0 pets, saves and codes must keep working unchanged.

**Architecture:**
- `src/core/expedition.ts` is a pure resolver. It turns `(pet, place, seed, start time)` into a complete `Expedition`: timed steps, loot and early return. The game stores this **when the pet leaves**, so later retuning never changes a trip already under way, and the resolver isn't frozen the way spar sim v1 is.
- `src/core/expeditionOps.ts` holds the coop operations: starting a trip, starting a search, and settling returns and runaways inside `tick`.
- An away pet keeps `place: 'coop'` and its Coop slot, and carries the trip in a new optional `life.away`. A runaway keeps its slot and uses the reserved `life.ranAwayAt`.
- Choose-your-path stays open: an `Expedition` is a list of `steps` with a `kind`. A later milestone can add a `'choice'` step kind and an optional `choices?: number[]` field, and re-resolve from `(input, choices)` without changing any stored field.

**Tech Stack:** unchanged from M1. TypeScript (strict), Vite, Preact + `@preact/signals`, Vitest + Testing Library + fake-indexeddb, Playwright, `pngjs` sprite pipeline. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-design.md` (§5.3, §5.6, §5.7, §6). Also `docs/superpowers/specs/2026-12-02-critter-coop-sparring-design.md` (away and runaway pets can't spar) and the M1 plan `docs/superpowers/plans/2026-12-02-critter-coop-m1-playable-slice.md`. Its Global Constraints still bind.

**Scope of this plan (M2):**
- **In:**
  - §5.3: the other six species, as red panda, hedgehog, penguin, phoenix, jackalope and griffin. `src/data/species.ts` already ships fox, owl, axolotl, dragon, slime and mossling.
  - §5.6: runaways, the note and the search.
  - §5.7: expeditions.
  - §6: the time model for all of the above.
- **Out:** mini-games (M3), growth and drift (M4), combining (M5), and the Journal and Bag screens (M6). Trinkets are stored now and shown only on the trip report.
- **Release cadence (owner, 2026-12-03):** M2 to M6 are built first and released once, at the end of M6. M2 ends by merging into the long-lived integration branch `next`. It does **not** merge to `main`, deploy, tag or bump `package.json` (it stays `0.1.0`).

## Calls made in this plan

The spec leaves these open as "(call)". Each value lives in data (`src/data/tuning.ts`, unless the line says otherwise), so the owner can override it.

| Call | Value |
|---|---|
| New species IDs | 7 `red-panda`, 8 `hedgehog`, 9 `penguin`, 10 `phoenix`, 11 `jackalope`, 12 `griffin` |
| New species are not starters | `starter: false`. The first egg stays one of the original six (`newCoop` is unchanged), and the new six come from expeditions and friends. |
| Places | 1 `mossy-woods` Mossy Woods, 2 `crystal-caves` Crystal Caves, 3 `cloud-peaks` Cloud Peaks, 4 `sunken-shore` Sunken Shore. All four are open from the start. |
| Durations | Woods 15 min · Shore 45 min · Caves 1 h 30 min · Peaks 3 h · search 1 h |
| Egg pools (equal weights) | Woods: fox, hedgehog, mossling, red panda · Caves: dragon, slime, axolotl, phoenix · Peaks: owl, griffin, jackalope · Shore: penguin, axolotl, slime |
| Egg chance per trip | Woods 0.12 · Shore 0.18 · Caves 0.22 · Peaks 0.30. No egg if the coop already holds 8 eggs. |
| Trinket chance per trip | Woods 0.25 · Shore 0.30 · Caves 0.35 · Peaks 0.40. There are 4 trinkets per place. |
| Encounters per trip | Woods 2 · Shore 3 · Caves 3 · Peaks 4. Difficulty is 35 / 45 / 50 / 55 against `stat + rng(0..50)`. |
| Hazard fears per place | Woods: bugs, being-alone · Caves: the-dark, ghosts · Peaks: heights, thunder · Shore: water, loud-noises. Meeting its fear sends the pet home at half the duration, keeping only the food found so far. Brave pets are immune. |
| Needs while away | Drain at 0.5× the normal rates. On a normal return the pet gets +20 fun. |
| Leaving | Needs energy ≥ 30, not asleep, in the Coop, not away and not ran away. Leaving counts as care, and so does coming home: `lastCareAt` is set to `endsAt`. This is how the runaway clock pauses. |
| Runaway clock | `runawayEnabled: true`. A pet runs away at `max(lastCareAt, runawayArmedAt) + 72 h`. `runawayArmedAt` is set on the first M2 tick, so v0.1.0 pets that have been ignored for weeks get a fresh 3 days instead of all running away at once on update. |
| Meadow | Meadow pets can't go on trips, never run away, and are frozen as before. Away and ran-away pets can't be moved to the Meadow. Bringing a pet to the Coop counts as care (`lastCareAt = now`). |
| Slots | An away pet and a runaway each keep their Coop slot, so hatchlings go to the Meadow when the Coop is full. |
| Searching | It needs no other pet: "you" go looking. It **always** succeeds (pets are never lost). The pet comes home with all needs at 60. There's no loot. The search goes to the hideout named in the note. |
| The note | It isn't stored. It's generated from `(pet, ranAwayAt)` and voiced in the pet's speech style. |
| Allowed while away | Rename and Share are allowed. Feed, Play, Rest, pat, Spar, Quest and To Meadow are not. A runaway allows only rename and Search. |
| Reports | Every return writes a report, shown once as a card. The last 20 are kept for the M6 Journal. |
| No new foods in M2 | The daily treat and the spar reward index into `FOODS` (`SPECIAL_FOODS`), so adding foods would change which reward an existing spar key gives. The ten existing specials are enough for loot. |

## Global Constraints

- Every M1 Global Constraint binds. These carry over verbatim:
  - The address is `https://crittercoop.com/`; hash routing only.
  - No runtime network requests except the app's own static files.
  - 16-colour palette, with plum outlines and never black.
  - `src/core` and `src/data` must not import from `src/ui`, `src/render` or `src/store`, and must not touch `window` or `document`. All time and randomness come through `Env`.
  - All art, names and copy are original.
  - License: PolyForm Noncommercial 1.0.0.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Frozen since v0.1.0 (live):**
  - share code v1, including spar kind 2 and its byte layout;
  - spar sim v1;
  - save schema 1 (`SAVE_SCHEMA` stays `1`);
  - `tests/fixtures/sharecodes.v1.json`, `save.v1.json` and `spar.v1.json` stay **byte-identical** to tag `v0.1.0`;
  - `tests/fixtures/content-ids.v1.json` is append-only: v0.1.0's rows stay an exact prefix.
- **New save fields are optional.** `migrate` fills defaults for absent ones. Present but malformed fields throw `SaveError('invalid')`. `Place` stays `'coop' | 'meadow'`, because the v0.1.0 validator rejects anything else.
- **Append-only content.** New tables (`PLACES`, `TRINKETS`) join `CONTENT_TABLES` and the content-ids fixture. `FEARS`, `TRAITS`, `FOODS` and the `SPAR_*` tables are not changed.
- **Time.** Everything is computed from timestamps. A backward clock means elapsed time is 0. A trip's `endsAt` is fixed when it starts, and countdowns clamp at 0.
- **Offline.** No network at runtime. New PNGs are precached by the existing Workbox glob. `npm run build` (including `scripts/check-dist.mjs`) must pass.
- **Tunables.** Every expedition and runaway number lives in `src/data/tuning.ts` (`TUNING`, `PLACE_TUNING`, `EXP_TRAIT_EFFECTS`). Story copy lives in `src/data/stories.ts`.

## Review Focus

1. **The clock moves while a pet is away.** A backward clock must not return the pet early or extend the trip. A huge forward jump returns the pet exactly once, at `endsAt`, and then applies the runaway rule from `endsAt`. Tested in Task 5 (`tick` backward-clock, idempotence and month-later tests).
2. **Live v0.1.0 coops opened by M2.** Pets that nobody has cared for in weeks must not all run away on the first load. Tested in Task 5 (the `runawayArmedAt` grace test on the v1 save fixture).
3. **Meadow round trips.** A pet that rested in the Meadow for a month and is brought back must not run away on the next tick. Tested in Task 5 (`movePet` resets the runaway clock).
4. **Two tabs.** Tab A sends a pet away while tab B tries to feed it. The `runOp` retry re-applies the feed to the reloaded coop, where the pet is away. The feed must fail with `away`, and loot must never be granted twice. Tested in Task 5 (`feedPet` on an away pet; `tick` twice gives one report).
5. **A new-species code reaches an offline v0.1.0 install.** It must show "This pet needs a newer Critter Coop", never crash and never misread the code. Spar codes behave the same. Tested in Task 2 (`scripts/compat-v010.sh`, which runs v0.1.0's own decoder against the M2 fixtures in CI).

---

### Task 1: Six new species (data and art)

**Files:**
- Modify: `src/data/species.ts` (append IDs 7–12), `tests/fixtures/content-ids.v1.json` (append rows only), `src/core/generate.test.ts`, `src/core/sharecode.test.ts`, `src/ui/dev/SpriteGallery.tsx` (no change expected; it iterates `SPECIES`)
- Create: `art/sprites/{red-panda,hedgehog,penguin,phoenix,jackalope,griffin}.txt`, `public/sprites/{red-panda,hedgehog,penguin,phoenix,jackalope,griffin}.png` (built)
- Test: `src/data/content.test.ts` and `src/render/art.test.ts`. Both are unchanged; they cover every entry in `SPECIES` automatically.

**Interfaces:**
- Consumes: `SpeciesDef`, `form()`, `patterns()`, `box()` in `src/data/species.ts`; the `build-sprites.mjs` grid format (`# frame: <key>`, 16 lines of 16 characters, `.` and `1`–`8`, frames `idle0, idle1, eat, sleep, happy, sad`).
- Produces: `SPECIES` with 12 entries. `getSpecies(7..12)` returns them. `public/sprites/<key>.png` is a 96×16 sheet for each new key.

**Pinned content (IDs and keys are permanent):**

| id | key | name | kind | forms (id key, 4 = rare) | patterns (1–3) |
|---|---|---|---|---|---|
| 7 | `red-panda` | Red Panda | real | 1 `rust`, 2 `cocoa`, 3 `snow`, 4 `sunset` | `mask`, `ringtail`, `socks` |
| 8 | `hedgehog` | Hedgehog | real | 1 `brown`, 2 `cream`, 3 `cinnamon`, 4 `frosted` | `tipped`, `belly`, `freckles` |
| 9 | `penguin` | Penguin | real | 1 `classic`, 2 `rockhopper`, 3 `fairy`, 4 `iceglow` | `crest`, `bib`, `flipper-tips` |
| 10 | `phoenix` | Phoenix | fantasy | 1 `flame`, 2 `dawn`, 3 `ash`, 4 `solar` | `crest`, `wing-bars`, `ember-dots` |
| 11 | `jackalope` | Jackalope | fantasy | 1 `hare`, 2 `snowshoe`, 3 `dusk`, 4 `moonlit` | `antler-tips`, `socks`, `spots` |
| 12 | `griffin` | Griffin | fantasy | 1 `golden`, 2 `storm`, 3 `sandstone`, 4 `celestial` | `wing-bars`, `mane`, `talons` |

- Every new species has `starter: false`.
- Form names are the title-cased keys. Colours are the designer's choice within the palette. Pattern `pixels` are filled from each sprite's `idle0` frame, as in M1 Task 11.
- **Art direction (as M1 Task 11):** front-facing and chunky, plum outlines, and a silhouette that is clearly different from all 11 other species. They must read at 4×.
  - Red panda: round ears and a striped tail curling to one side.
  - Hedgehog: a quill fringe.
  - Penguin: a tuxedo body and flippers.
  - Phoenix: a flame crest and tail.
  - Jackalope: long ears and small antlers.
  - Griffin: a beak, a feathered mane and lion paws.

- [ ] **Step 1: Write the failing tests:**
  - In `generate.test.ts`, change the `invariants hold over 2,000 seeds` loop to run for **every** `SPECIES` entry (2,000 seeds each), with the existing assertions.
  - In `generate.test.ts`, add `starters are still the original six`: `SPECIES.filter(s => s.starter).map(s => s.id)` equals `[1,2,3,4,5,6]`.
  - In `sharecode.test.ts`, add `new species round-trip`: for IDs 7–12, roll a pet with `rollPet`, then encode and decode as copy and as egg. Deep-equal after minute rounding.
  - In `sharecode.test.ts`, change `species 200 is unknown-content` so it also checks species 13.
- [ ] **Step 2:** Run `npx vitest run src/core/generate src/core/sharecode src/data src/render/art`. Expected: FAIL (no species 7–12, no sheets).
- [ ] **Step 3:** Append the six species to `SPECIES`. Draw the six grids and run `npm run sprites`. Fill in the pattern pixels. Append the new rows to `content-ids.v1.json`, in its existing `[table, id, key]` format. The order is: `species` 7–12, then for each new species its `forms.<key>` rows, then its `patterns.<key>` rows (including `0 none`). Insert them before the closing `]` and leave every existing row untouched.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Then run `git diff v0.1.0 -- tests/fixtures/content-ids.v1.json | grep '^-[^-]'`. Expected: no output, apart from the line that only gained a trailing comma, if the JSON formatting forces one. Note that line in the commit message.
- [ ] **Step 5: Visual check:** run `npm run dev`, open `#/dev/sprites`, and screenshot it at 390×844 to `.superpowers/shots/m2-species.png`. Read the screenshot and confirm that all 12 species are distinct, use the Cozy palette and have crisp pixels. Iterate on the art until they are.
- [ ] **Step 6:** Commit: `feat(species): red panda, hedgehog, penguin, phoenix, jackalope and griffin`

---

### Task 2: Compatibility guards for new content

**Files:**
- Modify: `scripts/make-fixtures.ts` (frozen-file guard and an M2 section), `src/core/spar.test.ts`, `.github/workflows/deploy.yml`
- Create: `tests/fixtures/sharecodes.m2.json`, `tests/fixtures/spar.m2.json` (generated), `tests/compat/v010-reads-m2.compat.ts`, `scripts/compat-v010.sh`

**Interfaces:**
- Consumes: `rollPet`, `encodeShareCode`, `encodeSparCode`, `decodeAnyCode`, `simulateSpar`, and the `writeFixture`, `FIXED_NOW` and `roll`/`spar` helpers inside `make-fixtures.ts`.
- Produces:
  - `sharecodes.m2.json`: `{ code: string; payload: SharePayload; newSpecies: boolean }[]`. It holds one copy and one egg for each species 7–12, plus an old-species pet whose lineage includes a species-8 parent, which counts as `newSpecies: true`.
  - `spar.m2.json`: the same shape as `spar.v1.json` (`{ name, codes, result }[]`), with 4 fights that include new-species pets.

- [ ] **Step 1: Write the failing tests** in `spar.test.ts`:
  - `spar.m2.json golden fixtures`: replay each fight and deep-equal it, the same way as the v1 block.
  - `the sim ignores species`: for each `spar.v1.json` fight, re-encode both payloads with `speciesId` 10, `formId` 1 and `patternId` 0 (and lineage unchanged). The `simulateSpar` result is then deep-equal to the fixture's, apart from the payload objects.
- [ ] **Step 2:** Run `npx vitest run src/core/spar`. Expected: FAIL (the m2 fixture is missing).
- [ ] **Step 3:** In `make-fixtures.ts`:
  - Replace the three v1 `writeFixture` calls with `writeFrozen(relPath, data)`. If the file exists, `writeFrozen` compares it with `JSON.stringify(data, null, 2) + '\n'`. When they're equal it logs `kept`. When they differ it logs `frozen, not rewritten: <path>` and leaves the file alone; it must never overwrite.
  - Add `shareCodesM2()` and `sparM2()`, using fixed IDs and seeds, and write them with `writeFixture`.
  - Run `npm run fixtures`, then `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json`. Expected: exit 0.
- [ ] **Step 4:** Write `tests/compat/v010-reads-m2.compat.ts`. Its `.compat.ts` name keeps it out of the normal Vitest run. It's a Vitest file meant to run **inside a v0.1.0 checkout**:
  - For every `sharecodes.m2.json` entry with `newSpecies: true`, `decodeShareCode(code)` equals `{ ok: false, error: 'unknown-content' }`.
  - Every other entry decodes `ok`.
  - Every `spar.m2.json` code that has a new-species pet gives `decodeAnyCode(code)` equal to `{ ok: false, error: 'unknown-content' }`.
  - No call throws.
- [ ] **Step 5:** Write `scripts/compat-v010.sh` (`set -euo pipefail`):
  1. `git worktree add --detach "$tmp" v0.1.0`, with a `trap` that runs `git worktree remove --force "$tmp"`.
  2. Copy `tests/fixtures/{sharecodes,spar}.m2.json` into `$tmp/tests/fixtures/`, and the compat file to `$tmp/src/compat.test.ts`.
  3. `cd "$tmp" && npm ci --no-audit --prefer-offline && npx vitest run src/compat.test.ts`.

  Run it locally. Expected: PASS.
- [ ] **Step 6:** In `deploy.yml`, set the `test` job's checkout to `fetch-depth: 0` (it needs the tag), and add `- run: bash scripts/compat-v010.sh` after `npm test`.
- [ ] **Step 7:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 8:** Commit: `test(compat): M2 code fixtures, species-blind spar check, v0.1.0 decoder check in CI`

---

### Task 3: Expedition content tables and tuning

**Files:**
- Create: `src/data/places.ts`, `src/data/trinkets.ts`, `src/data/stories.ts`, `src/data/expedition.test.ts`
- Modify: `src/data/tuning.ts`, `src/data/index.ts` (exports, and `places` and `trinkets` added to `CONTENT_TABLES`), `tests/fixtures/content-ids.v1.json` (append `places` 1–4 and `trinkets` 1–16)

**Interfaces:**
- Produces:

```ts
// places.ts
export type PlaceKey = 'mossy-woods' | 'crystal-caves' | 'cloud-peaks' | 'sunken-shore';
export interface PlaceDef { id: number; key: PlaceKey; name: string; hazards: readonly [string, string]; trinkets: readonly number[] } // hazards: fear keys
export const PLACES: readonly PlaceDef[];
export function getPlace(id: number): PlaceDef | undefined;
// trinkets.ts
export interface TrinketDef { id: number; key: string; name: string; placeId: number }
export const TRINKETS: readonly TrinketDef[];
// stories.ts — templates use {name} {place} {fear} {food} {trinket} {species} {trait}
export type StatKey = 'brawn' | 'speed' | 'wits' | 'charm';
export interface EncounterDef { key: string; stat: StatKey; fearKey?: string; win: string; lose: string }
export const ENCOUNTERS: Record<PlaceKey, readonly EncounterDef[]>;
export const ASIDES: Record<string, string>;           // rollable trait key → line
export const FEAR_LINES: Record<string, string>;       // fear key → "turned tail" line
export const FIND_LINES: { egg: readonly string[]; trinket: readonly string[]; consolation: readonly string[] };
export const HOME_LINES: { normal: readonly string[]; early: readonly string[] };
export const SEARCH_LINES: readonly string[]; export const FOUND_LINES: readonly string[];
export const NOTE_LINES: readonly string[];
export function fillStory(raw: string, vars: Partial<Record<'name'|'place'|'fear'|'food'|'trinket'|'species'|'trait', string>>): string;
// tuning.ts additions
TUNING: runawayEnabled: true, awayNeedsFactor: 0.5, expMinEnergy: 30, expReturnFun: 20, expEggCap: 8,
        expFearReturnFrac: 0.5, expAsideChance: 0.3, expStatRoll: 50, searchMs: 3_600_000,
        searchReturnNeeds: 60, reportsMax: 20
export interface PlaceTuning { durationMs: number; encounters: number; difficulty: number; eggChance: number;
  trinketChance: number; eggs: readonly (readonly [number, number])[]; foods: readonly (readonly [number, number])[] }
export const PLACE_TUNING: Record<PlaceKey, PlaceTuning>;
export interface ExpTraitEffect { fearImmune?: true; extraEncounter?: true; fewerEncounters?: true; extraFood?: true;
  statBonus?: { stat: StatKey | 'all'; amount: number } }
export const EXP_TRAIT_EFFECTS: Record<string, ExpTraitEffect>;   // keyed by trait key
```

**Pinned values:**
- **`PLACES`:**
  - 1 `mossy-woods` "Mossy Woods", hazards `['bugs','being-alone']`, trinkets 1–4.
  - 2 `crystal-caves` "Crystal Caves", hazards `['the-dark','ghosts']`, trinkets 5–8.
  - 3 `cloud-peaks` "Cloud Peaks", hazards `['heights','thunder']`, trinkets 9–12.
  - 4 `sunken-shore` "Sunken Shore", hazards `['water','loud-noises']`, trinkets 13–16.
- **`TRINKETS`:**
  - 1 acorn-cap, 2 clover-charm, 3 snail-shell, 4 owl-feather;
  - 5 glow-shard, 6 geode, 7 echo-stone, 8 old-lantern;
  - 9 cloud-wisp, 10 sky-feather, 11 snow-crystal, 12 kite-string;
  - 13 sea-glass, 14 spiral-shell, 15 pearl, 16 message-bottle.

  Names are the title-cased keys.
- **`PLACE_TUNING`:** food IDs are 1 glowberry, 2 sunfish, 3 honeycomb, 4 crunch-beetle, 5 moss-cake, 6 ember-pepper, 7 cloud-puff, 8 sea-kelp, 9 mushroom, 10 starfruit.
  - `mossy-woods`: `{ durationMs: 900_000, encounters: 2, difficulty: 35, eggChance: 0.12, trinketChance: 0.25, eggs: [[1,1],[8,1],[6,1],[7,1]], foods: [[1,3],[9,3],[5,2],[4,2],[3,1]] }`
  - `crystal-caves`: `{ 5_400_000, 3, 50, 0.22, 0.35, eggs: [[4,1],[5,1],[3,1],[10,1]], foods: [[1,2],[4,2],[6,3],[9,2],[10,1]] }`
  - `cloud-peaks`: `{ 10_800_000, 4, 55, 0.30, 0.40, eggs: [[2,1],[12,1],[11,1]], foods: [[7,3],[3,2],[10,2],[6,1]] }`
  - `sunken-shore`: `{ 2_700_000, 3, 45, 0.18, 0.30, eggs: [[9,1],[3,1],[5,1]], foods: [[2,3],[8,3],[7,1],[10,1]] }`
- **`EXP_TRAIT_EFFECTS`:**
  - brave `{fearImmune}`;
  - curious `{extraEncounter}`;
  - lazy `{fewerEncounters}`;
  - greedy `{extraFood}`;
  - clumsy `{statBonus:{stat:'all',amount:-10}}`;
  - sneaky `{statBonus:{stat:'wits',amount:10}}`;
  - energetic `{statBonus:{stat:'speed',amount:10}}`;
  - proud `{statBonus:{stat:'brawn',amount:10}}`;
  - cheerful `{statBonus:{stat:'charm',amount:10}}`;
  - gentle `{statBonus:{stat:'charm',amount:10}}`.
- **Stories:**
  - Exactly 6 encounters per place. At least 3 of them test the place's lead stat: Woods speed, Caves wits, Peaks brawn, Shore charm. Exactly 2 have a `fearKey`, one for each of the place's hazards.
  - One aside for each of the 20 rollable traits, one fear line for each of the 8 fears, at least 3 lines in each `FIND_LINES`/`HOME_LINES` list, at least 4 `SEARCH_LINES`, at least 3 `FOUND_LINES` and at least 6 `NOTE_LINES`.
  - All copy is original and third-person (notes are first-person).
  - Tone examples (exact):
    - Woods: `{ key: 'butterfly', stat: 'speed', win: '{name} chased a butterfly all the way to a berry bush.', lose: '{name} got distracted by a butterfly and forgot what they were doing.' }`
    - Note: `'Gone to the {place}. Nobody has played with me for ages. —{name}'`

- [ ] **Step 1: Write the failing tests** in `src/data/expedition.test.ts`:
  - `places and trinkets are in the content tables` (`CONTENT_TABLES.places` and `.trinkets` exist).
  - `every place has tuning, 6 encounters, 2 hazard encounters matching its hazards, and its 4 trinkets point back at it`.
  - `every hazard is a FEARS key, and all 8 fears are covered across places`.
  - `egg pools use known species, each species 1–12 appears in at least one pool, and food pools use non-basic foods`.
  - `every rollable trait has an aside, and every EXP_TRAIT_EFFECTS key is a trait key`.
  - `fillStory fills every placeholder`: for every template in `stories.ts`, filled with all seven vars, the result contains no `{` or `}`.
  - `durations are 15 min, 45 min, 90 min and 3 h`, so the calls are pinned.
- [ ] **Step 2:** Run `npx vitest run src/data`. Expected: FAIL.
- [ ] **Step 3:** Implement the tables as pinned, and write the copy. Append to `content-ids.v1.json`: `["places",1,"mossy-woods"]` through `["places",4,"sunken-shore"]`, then `["trinkets",1,"acorn-cap"]` through `["trinkets",16,"message-bottle"]`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. The M1 needs test `no runaways in M1` now fails because `runawayEnabled` is `true`. Task 5 replaces that test, so mark it `it.skip` here with a `// replaced in Task 5` comment.
- [ ] **Step 5:** Commit: `feat(data): places, trinkets, story templates and expedition tuning`

---

### Task 4: Expedition types and the pure resolver

**Files:**
- Modify: `src/core/types.ts`
- Create: `src/core/expedition.ts`, `src/core/expedition.test.ts`

**Interfaces:**
- Consumes: `createRng`/`Rng`, `hash32`, `voice` (`src/core/speech.ts`: `voice(pet: Pet, raw: string, rng: Rng): string`), `PLACES`, `PLACE_TUNING`, `EXP_TRAIT_EFFECTS`, `TRAITS`, `FEARS`, `FOODS`, `TRINKETS`, `getSpecies`, the story tables and `fillStory` (Task 3).
- Produces (`types.ts` additions; all new fields are optional):

```ts
export type ExpeditionKind = 'explore' | 'search';
export type StepKind = 'encounter' | 'aside' | 'fear' | 'find' | 'home' | 'search';
export interface ExpeditionStep { at: number; kind: StepKind; text: string }   // at = ms after startedAt, 0 < at ≤ endsAt-startedAt
export interface Loot { foods: Record<number, number>; eggSpeciesId?: number; trinketId?: number }
export interface Expedition {
  id: string;                 // 12 lowercase hex (newEggId)
  kind: ExpeditionKind; placeId: number; startedAt: number; endsAt: number; seed: number;
  steps: ExpeditionStep[]; loot: Loot; fearHit: boolean;
}
export interface ExpeditionReport extends Expedition { petId: PetId; petName: string; seen: boolean }
// PetLife gains: away?: Expedition
// Egg gains: foundIn?: number            (place id; expedition eggs only)
// CoopState gains: trinkets?: Record<number, number>; reports?: ExpeditionReport[]; runawayArmedAt?: number
```

- Produces (`expedition.ts`):

```ts
export interface ExpeditionInput { id: string; placeId: number; pet: Pet; startedAt: number; seed: number; canFindEgg: boolean }
export function resolveExpedition(input: ExpeditionInput): Expedition;                        // kind 'explore'; throws on unknown place
export function resolveSearch(input: Omit<ExpeditionInput, 'canFindEgg'>): Expedition;      // kind 'search'
export function hideoutOf(pet: Pet, ranAwayAt: number): number;                              // PLACES[hash32('hideout', pet.id, ranAwayAt) % PLACES.length].id
export function runawayNote(pet: Pet, ranAwayAt: number): { text: string; placeId: number }; // voiced NOTE_LINES pick, rng = createRng(hash32('note', pet.id, ranAwayAt))
export function revealedSteps(exp: Expedition, now: number): ExpeditionStep[];               // steps with at ≤ now - startedAt (none if now < startedAt)
export function timeLeft(exp: Expedition, now: number): number;                              // max(0, endsAt - now), never above endsAt - startedAt
```

**Resolver rules.** The draw order is free, because outcomes are stored at departure and never re-resolved. Do keep it deterministic for the input.
- `rng = createRng(seed)`. Look up the place and its tuning. `fearKey = FEARS[pet.genes.fear].key`.
- **Trait effects:** merge `EXP_TRAIT_EFFECTS` for both of the pet's traits.
- **Encounter count:** `n = encounters + (extraEncounter ? 1 : 0) - (fewerEncounters ? 1 : 0)`, with a minimum of 1.
- **Each encounter:** `enc = rng.pick(ENCOUNTERS[place.key])`.
  - **Fear:** if `enc.fearKey === fearKey` and the pet isn't `fearImmune`, add a `fear` step from `FEAR_LINES[fearKey]`, set `fearHit = true` and stop.
  - **Check:** `score = stats[enc.stat] + bonus(enc.stat) + rng.range(0, expStatRoll)`.
  - **Win:** if `score ≥ difficulty`, add a `win` step, plus 1 food from `rng.weighted(foods)` (2 with `extraFood`).
  - **Lose:** otherwise add a `lose` step.
  - **Aside:** then `rng.chance(expAsideChance)` adds an `aside` step for `rng.pick(pet.genes.traits)`.
- **If there was no fear hit:**
  - no food yet → 1 consolation food, with a `find` step;
  - `canFindEgg && rng.chance(eggChance)` → `eggSpeciesId = rng.weighted(eggs)`, with a `find` step;
  - `rng.chance(trinketChance)` → `trinketId = rng.pick(place.trinkets)`, with a `find` step.
- **Duration:** `durationMs × (fearHit ? expFearReturnFrac : 1)`, rounded to the nearest second. `endsAt = startedAt + duration`.
- **Step times:** step `i` of `k` non-home steps is at `round(duration × (i + 1) / (k + 1))`. The last step is `home` (normal or early) at exactly `duration`.
- **Text:** `fillStory` with `name`, `place`, `fear` (the fear's name), `food` (the food's name, pluralised with an `s` when the count is above 1), `trinket`, `species` and `trait` (the name of the trait an aside is about). The text is narration, not voiced.
- **`resolveSearch`:**
  - `duration = searchMs`;
  - 3 `search` steps from distinct `SEARCH_LINES` picks (filled with `name`, `place`, `fear` and the name of one of its traits), then a `home` step from `FOUND_LINES`;
  - `loot: { foods: {} }`, `fearHit: false`.

- [ ] **Step 1: Write the failing tests** (`expedition.test.ts`). Use a helper `pet(overrides)` built with `rollPet`, plus fixed stats, traits and fear.
  - `same input gives the same expedition` (deep equal), and `a different seed differs` in at least 1 of 20 seeds.
  - `ends after the place duration`: Woods `endsAt - startedAt === 900_000` when there's no fear hit.
  - `steps are ordered, inside the trip, and end with home at endsAt`.
  - `a pet meeting its fear comes home at half time with no egg or trinket`: fear `bugs`, not brave, Woods. Search seeds 0..2000 until `fearHit`, then assert `endsAt - startedAt === 450_000`, `loot.eggSpeciesId === undefined`, `loot.trinketId === undefined` and a `fear` step exists.
  - `brave pets never flee`: fear `bugs` with the brave trait gives no `fearHit` in 2,000 Woods seeds.
  - `stats matter`: over 2,000 seeds at Cloud Peaks, a pet with all stats 40 averages more total food than one with all stats 10.
  - `success bands`: a pet with all stats 25 and no trait effects wins 70–90% of Woods encounters and 30–55% of Peaks encounters (count win and lose steps).
  - `egg rates`: over 4,000 Peaks trips (with fear set to one that isn't a Peaks hazard), the egg rate is between 0.25 and 0.35. With `canFindEgg: false`, it's 0.
  - `eggs come from the place's pool`, and `trinkets come from the place's list`.
  - `every trip without a fear hit brings food`.
  - `logs use the pet`: no step text contains `{` or `}`, and at least one step in every trip contains `pet.name`.
  - `curious adds an encounter, and lazy removes one but never below 1`.
  - `resolveSearch`: lasts `searchMs`, has 4 steps with the last one `home`, and has no loot.
  - `runawayNote is deterministic, names a real place, contains the name, and uses the speech style`: with a shouty pet, `text === text.toUpperCase()`.
  - `revealedSteps and timeLeft clamp`: `now < startedAt` gives `[]` and a full duration; `now > endsAt` gives every step and 0.
- [ ] **Step 2:** Run `npx vitest run src/core/expedition`. Expected: FAIL.
- [ ] **Step 3:** Implement the types and `expedition.ts`.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): expedition types and deterministic resolver`

---

### Task 5: Expedition and runaway operations in the coop

**Files:**
- Create: `src/core/expeditionOps.ts`, `src/core/expeditionOps.test.ts`
- Modify: `src/core/needs.ts`, `src/core/needs.test.ts`, `src/core/coop.ts`, `src/core/coop.test.ts`, `src/core/sparOps.ts`, `src/core/sparOps.test.ts`

**Interfaces:**
- Consumes: Task 4; `advance`, `needRates`; `newEggId`, `Env`; `hash32`; `dayIndex`; `OpResult`.
- Produces:

```ts
// expeditionOps.ts
export type ExploreRefusal = 'no-pet' | 'in-meadow' | 'away' | 'ran-away' | 'asleep' | 'tired';
export type PetStatus = 'home' | 'away' | 'ran-away' | 'searching';
export function petStatus(entry: PetEntry): PetStatus;     // searching = ranAwayAt set and away.kind 'search'
export function canExplore(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: ExploreRefusal };
export function startExpedition(coop: CoopState, petId: PetId, placeId: number, env: Env): OpResult<{ expeditionId: string }>; // errors: ExploreRefusal | 'no-place'
export function startSearch(coop: CoopState, petId: PetId, env: Env): OpResult<{ expeditionId: string }>;                     // 'no-pet' | 'not-ran-away' | 'away'
export function settleReturns(coop: CoopState, now: number, env: Env): { coop: CoopState; events: CoopEvent[] };
export function checkRunaways(coop: CoopState, now: number): { coop: CoopState; events: CoopEvent[] };
export function markReportSeen(coop: CoopState, reportId: string): OpResult;                                                   // 'no-report'
export function unseenReports(coop: CoopState): ExpeditionReport[];                                                           // oldest first
// coop.ts
export type CoopEvent =
  | { type: 'hatched'; petId: PetId; place: Place } | { type: 'treat'; foodId: number }
  | { type: 'returned'; petId: PetId; reportId: string; kind: ExpeditionKind } | { type: 'ran-away'; petId: PetId };
// sparOps.ts
export type SparRefusal = 'no-pet' | 'in-meadow' | 'away' | 'ran-away' | 'asleep' | 'tired';
```

**Rules:**
- **`advance(entry, now)` changes in `needs.ts`:**
  - If `life.ranAwayAt !== undefined`, behave like the Meadow: only `updatedAt = now`, no needs, age or careScore change.
  - If `life.away` is set (and the pet hasn't run away), every decay rate is multiplied by `awayNeedsFactor`, and sleep is ignored (an away pet is always awake).
  - **Remove** the runaway branch from `advance`. Runaways are decided only in `checkRunaways`.
- **`canExplore` order:** `no-pet`, `in-meadow`, `ran-away`, `away`, then after `advance`: `asleep`, and `tired` if energy < `expMinEnergy`.
- **`startExpedition`:**
  - Advance to now and check `canExplore`.
  - `seed = env.randomU32() >>> 0`, `id = newEggId(env)`.
  - `resolveExpedition({ ..., canFindEgg: coop.eggs.length < expEggCap })`.
  - Set `life.away`, `life.lastCareAt = now` and `sleeping: false`.
- **`startSearch`:** the pet must have `ranAwayAt` (otherwise `not-ran-away`) and no `away` (otherwise `away`). Then `away = resolveSearch({ placeId: hideoutOf(pet, ranAwayAt), ... })`.
- **`settleReturns`:** for each pet with `away.endsAt ≤ now`, in `endsAt` order:
  1. `advance(entry, endsAt)` while still away.
  2. Remove `away` (delete the key; never set it to `undefined`) and set `lastCareAt = endsAt`.
  3. **Explore:** fun + `expReturnFun` (capped at 100). Add `loot.foods` to `inventory` and `trinketId` to `trinkets`. An `eggSpeciesId` becomes the egg `{ id: exp.id, speciesId, parents: [], hatchSeed: hash32('exp-egg', exp.seed), origin: { coopId, coopName, how: 'hatched' }, incubating: false, arrivedAt: exp.endsAt, foundIn: exp.placeId }`, appended to `eggs`.
  4. **Search:** remove `ranAwayAt` and set all needs to `searchReturnNeeds`.
  5. Push `{ ...exp, petId, petName: pet.name, seen: false }` to `reports`, keeping the last `reportsMax`.
  6. Emit `returned`.
- **`checkRunaways`:**
  - `armed = coop.runawayArmedAt ?? now`, and store it if it was absent.
  - For each pet with `place === 'coop'`, no `away` and no `ranAwayAt`: `runAt = max(lastCareAt, armed) + runawayAfterMs`. If `runawayEnabled && runAt ≤ now`, `advance(entry, runAt)`, set `ranAwayAt = runAt` and emit `ran-away`.
- **New `tick` order** (in `coop.ts`):
  1. `settleReturns`
  2. `checkRunaways`
  3. advance every pet to now
  4. hatch and start eggs (expedition eggs from step 1 join the incubator queue here)
  5. the daily treat
- **Guards:**
  - `carable` in `coop.ts` (used by `feedPet` and `carePet`) returns `'ran-away'` or `'away'` after its `in-meadow` check.
  - `movePet` returns `'away'` or `'ran-away'` for such pets in either direction. Moving into the Coop also sets `lastCareAt = now`.
  - `canSpar` adds `ran-away` then `away`, after `in-meadow`.
- **`newCoop`** also sets `trinkets: {}` and `reports: []`.

- [ ] **Step 1: Write the failing tests** in `expeditionOps.test.ts`. Use a helper for a coop with a hatched pet, built from `newCoop` and `tick` with `testEnv`.
  - `canExplore` returns each refusal reason. For example, energy 29 gives `tired`, and a sleeping pet gives `asleep`.
  - `startExpedition sets away and lastCareAt, and keeps the coop slot` (`coopCount` unchanged).
  - `an unknown place is no-place`.
  - `feed, care, spar and move refuse an away pet`: `feedPet` → `away`, `carePet` → `away`, `canSpar` → `{ ok: false, reason: 'away' }`, `movePet(…'meadow')` → `away`.
  - `rename and makeShare still work while away`.
  - `needs drain at half rate while away`: after 2 hours of a 3-hour trip, hunger is 100 − 6 (rate 6 × 0.5 × 2). Use a pet with no trait multipliers.
  - `the pet returns at endsAt with loot`:
    - After tick at `endsAt + 1 min`, `away` is gone and `lastCareAt === endsAt`.
    - `inventory` grew by exactly `loot.foods`, and there is one unseen report.
    - The event `returned` was emitted.
  - `tick twice gives one return`: a second `tick` at the same `now` adds nothing (same inventory, one report).
  - `a backward clock never returns early`: start at T, tick at T+10 min, then at T+5 min. The pet is still away and there are no reports. At T+16 min it has returned.
  - `an expedition egg lands in the basket when the incubator is full, and carries foundIn`.
  - `no egg is rolled when the coop already has 8 eggs` (`canFindEgg` false is passed through).
  - `reports keep the last 20`.
  - `markReportSeen` flips `seen`; an unknown ID is `no-report`.
- [ ] **Step 2: Write the failing runaway tests** (also in `expeditionOps.test.ts`):
  - `a pet runs away 72 h after its last care`:
    - At `lastCareAt + 72 h − 1 ms`, nothing happens.
    - At `+ 72 h + 1 min`, `ranAwayAt === lastCareAt + 72 h` and the event `ran-away` is emitted.
    - Needs are frozen from then on: they're unchanged 5 days later.
  - `care resets the clock`: a feed at +48 h means no runaway at +72 h, and a runaway at +120 h.
  - `the first M2 tick arms the clock` (v0.1.0 grace): load `tests/fixtures/save.v1.json` with `migrate`, then tick at `now = savedAt + 30 days`.
    - Result: no `ran-away` events and `runawayArmedAt === now`.
    - Ticking at `now + 72 h + 1 min` makes every Coop pet run away. Meadow pets never do.
  - `the runaway clock pauses while away`: start a 3-hour Peaks trip at +70 h. There's no runaway during the trip, and the next runaway is at `endsAt + 72 h`.
  - `a month later in one tick`: start a trip, then tick once at +30 days. The pet returned at `endsAt` and ran away at `endsAt + 72 h`; both events fire in that one tick, `returned` first.
  - `meadow pets never run away, and bringing one back counts as care`: 10 days in the Meadow, then `movePet` to the Coop → `lastCareAt === now`, and a tick 1 hour later leaves it home.
  - `a runaway keeps its slot and refuses everything except search and rename`: `feedPet` → `ran-away`, `movePet` → `ran-away`, `canExplore` → `ran-away`, `canSpar` → `ran-away`.
  - `startSearch` checks:
    - a pet that's at home → `not-ran-away`;
    - a runaway → `away.kind === 'search'`, `placeId === hideoutOf(pet, ranAwayAt)` and `petStatus === 'searching'`;
    - a second search → `away`.
  - `the search brings the pet home`: after `searchMs`, `ranAwayAt` is gone, needs are 60/60/60, `lastCareAt === endsAt`, and the report kind is `search`.
- [ ] **Step 3:** Update `needs.test.ts`: replace the skipped `no runaways in M1` with `advance never sets ranAwayAt` (5 days without care) and `a ran-away pet is frozen`. Update `sparOps.test.ts`: `canSpar` returns `away` and `ran-away`. Update `coop.test.ts`: `newCoop` has `trinkets: {}` and `reports: []`.
- [ ] **Step 4:** Run `npx vitest run src/core`. Expected: FAIL.
- [ ] **Step 5:** Implement.
- [ ] **Step 6:** Run `npm test && npm run typecheck`. Expected: PASS, including `spar.v1.json` and `sharecodes.v1.json`, which are unchanged.
- [ ] **Step 7:** Commit: `feat(core): expeditions, runaways and the search in the coop tick`

---

### Task 6: Save fields, deep validation and the M2 save fixture

**Files:**
- Modify: `src/store/save.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts` (one round-trip case), `scripts/make-fixtures.ts`
- Create: `tests/fixtures/save.m2.json` (generated)

**Interfaces:**
- Consumes: the Task 4 types; `startExpedition`, `tick`, `checkRunaways` (Task 5) for the fixture.
- Produces: `migrate(raw)`, which accepts and fills the M2 fields:
  - `coop.trinkets` defaults to `{}`;
  - `coop.reports` defaults to `[]`;
  - `coop.runawayArmedAt` stays absent when absent;
  - `life.away` and `egg.foundIn` stay absent when absent.

**Validation (present but malformed → `SaveError('invalid')`):**
- **`isExpedition(x)`:**
  - `isHex12(id)`;
  - `kind` is `'explore'` or `'search'`;
  - `isId8(placeId)`;
  - `isTime(startedAt)`, `isTime(endsAt)` and `endsAt ≥ startedAt`;
  - `isTime(seed)`;
  - `fearHit` is a boolean;
  - `steps` is an array of `{ at: isTime and 0 ≤ at ≤ endsAt−startedAt, kind ∈ StepKind, text: string }`;
  - `loot` has `foods` as an object of `isCount` values whose keys are digit strings, plus an optional `isId8` `eggSpeciesId` and an optional `isId8` `trinketId`.
- **`isReport(x)`:** `isExpedition(x)`, `isHex12(petId)`, `isPetName(petName)` and a boolean `seen`.
- **`isLife`** also accepts `away === undefined || isExpedition(away)`.
- **`isEgg`** also accepts `foundIn === undefined || isId8(foundIn)`.
- **`isValidCoop`** also accepts:
  - `trinkets === undefined`, or an object of `isCount`;
  - `reports === undefined`, or `isArrayOf(reports, isReport)`;
  - `runawayArmedAt === undefined`, or `isTime`.

- [ ] **Step 1: Write the failing tests** in `save.test.ts`:
  - Replace `the v1 save fixture loads unchanged` with `the v1 save fixture loads with only the M2 defaults added`: `migrate(fixture)` equals `{ ...fixture, coop: { ...fixture.coop, trinkets: {}, reports: [] } }`. The fixture file itself is not edited. Also check that `loadSave()` after `set('save', fixture)` gives that same value.
  - `the M2 save fixture loads unchanged`: `migrate(m2)` deep-equals `m2`.
  - `migrate keeps M2 data that is already there` (an away pet, a report, trinkets and `runawayArmedAt`).
  - Add rows to the `migrate validates every field` table, built from `save.m2.json`:
    - `away kind 'swim'`;
    - `away endsAt before startedAt`;
    - `away step text 5`;
    - `away step at beyond the trip`;
    - `loot food count -1`;
    - `loot food key 'x'`;
    - `trinkets value 'x'`;
    - `reports not an array`;
    - `report seen missing`;
    - `egg foundIn 300`;
    - `runawayArmedAt 'soon'`.

    Each one throws `SaveError` with code `invalid`.
  - In `backup.test.ts`: `an M2 backup round-trips` (`exportBackup` → `parseBackup` gives ok and deep-equal).
- [ ] **Step 2:** Run `npx vitest run src/store`. Expected: FAIL.
- [ ] **Step 3:** Implement the validators and defaults. In `make-fixtures.ts`, add `saveM2()`, using fixed `testEnv` seeds and times. It builds a coop with:
  - one pet away on a Caves trip;
  - one runaway that is being searched for;
  - one returned pet with a seen report and a trinket;
  - an expedition egg with `foundIn`;
  - `runawayArmedAt` set.

  Write it with `writeFixture('tests/fixtures/save.m2.json', …)`, run `npm run fixtures`, and confirm `git diff --exit-code v0.1.0 -- tests/fixtures/*.v1.json ':!tests/fixtures/content-ids.v1.json'` exits 0.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(store): validate and default expedition, report and trinket save fields`

---

### Task 7: Expedition art and sounds

**Files:**
- Create: `art/sprites/expedition.txt`, `public/sprites/expedition.png` (built), `src/render/expeditionArt.ts`
- Modify: `scripts/build-sprites.mjs` (a `SPECIAL.expedition` entry and `EXPEDITION_COLORS`), `src/render/petRenderer.ts` (`preloadSprites` also awaits `preloadExpeditionArt()`), `src/render/art.test.ts`, `src/ui/dev/SpriteGallery.tsx`, `src/audio/sfx.ts`, `src/audio/sfx.test.ts`

**Interfaces:**
- Produces:

```ts
export type ExpeditionIcon = 'mossy-woods' | 'crystal-caves' | 'cloud-peaks' | 'sunken-shore' | 'note' | 'signpost';
export function drawExpeditionIcon(ctx: CanvasRenderingContext2D, icon: ExpeditionIcon, x: number, y: number, scale: number): void;
export function preloadExpeditionArt(url?: string): Promise<void>;   // default '/sprites/expedition.png'
// sfx: SfxName gains 'depart' | 'return'
```

**Art:**
- `expedition.png` is 6 cells at 16×16, so 96×16, in `ExpeditionIcon` order. It uses fixed colours like `ARENA_COLORS`: `EXPEDITION_COLORS = {1: 0 plum, 2: 11 leaf, 3: 12 sprout, 4: 13 lavender, 5: 9 teal, 6: 2 cream, 7: 7 gold, 8: 14 dusk}`.
- The cells are a mossy tree and stump, a crystal cluster, a peak with a cloud, a wave and shell, a folded paper note with a paw print, and a wooden signpost.

- [ ] **Step 1:** Extend `art.test.ts` to check that `expedition.png` is 96×16, every pixel is a palette colour or transparent, and each cell is non-empty. Extend `sfx.test.ts` so `depart` and `return` play without throwing, muted or unmuted. Run `npx vitest run src/render/art src/audio`. Expected: FAIL.
- [ ] **Step 2:** Draw the grid and run `npm run sprites`. Implement `expeditionArt.ts` the same way as `overlays.ts`. Add the two sfx (short rising and falling blips, as the existing ones are).
- [ ] **Step 3:** Add an Expedition section to the dev gallery with every icon at 4×. Screenshot it at 390×844 to `.superpowers/shots/m2-expedition-art.png`, Read it, and iterate until the icons read clearly at 3–4×.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run build`. Expected: PASS, and `check-dist` reports no external origins.
- [ ] **Step 5:** Commit: `feat(art): place icons, runaway note, signpost and trip sounds`

---

### Task 8: Quest screen, the away state and trip reports

**Files:**
- Create: `src/ui/screens/QuestScreen.tsx`, `src/ui/screens/QuestScreen.test.tsx`, `src/ui/components/AwayPanel.tsx`, `src/ui/components/ReportCard.tsx`, `src/ui/questText.ts`, `src/ui/questText.test.ts`, `e2e/expedition.spec.ts`
- Modify: `src/ui/router.ts`, `src/ui/router.test.ts`, `src/ui/App.tsx`, `src/ui/screens/PetScreen.tsx`, `src/ui/screens/PetScreen.test.tsx`, `src/ui/screens/CoopScreen.tsx`, `src/ui/components/Scene.tsx`, `src/ui/sparText.ts` (`refusalText` for `away` and `ran-away`), `src/ui/components/sparParts.tsx` (the refusal list at line 42 includes the new reasons)

**Interfaces:**
- Consumes:
  - from Task 5: `canExplore`, `startExpedition`, `markReportSeen`, `unseenReports`, `petStatus`, `CoopEvent`;
  - from Task 4: `revealedSteps`, `timeLeft`;
  - from Task 3: `PLACES`, `PLACE_TUNING`, `getPlace`, `TRINKETS`, `FOODS`;
  - from Task 7: `drawExpeditionIcon`;
  - existing: `runOp`, `now()`, `navigate`, `countdown(ms)` (from `Onboarding.tsx`), `sfx`.
- Produces:
  - The route `{ name: 'quest'; id: string }` for `#/quest/<id>`.
  - `questText.ts`:

```ts
export function exploreRefusalText(name: string, reason: ExploreRefusal): string;
export function durationText(ms: number): string;   // 900_000 → '15 min', 5_400_000 → '1 h 30 min', 10_800_000 → '3 h'
export function lootText(loot: Loot): string;        // '2 Glowberries, 1 Mushroom, an egg and a Snail Shell'; empty → 'nothing this time'
export function placeName(id: number): string;       // unknown → 'somewhere'
```

**Copy (exact):**
- **Refusals** (`exploreRefusalText`, and `refusalText` for spar where it shares a reason):
  - asleep: "<name> is asleep"
  - tired: "<name> is too tired for a trip"
  - in-meadow: "<name> is resting in the Meadow"
  - away: "<name> is away exploring"
  - ran-away: "<name> ran away"
- **QuestScreen** (`#/quest/<id>`):
  - Heading: "Where should <name> go?"
  - One card per place:
    - the icon at 3×, the name and `durationText`;
    - "Eggs: <species names joined by ', '>";
    - "Watch out for: <hazard fear names>". When the pet's fear is one of them, append " (<name> is scared of <fear>!)".
    - A button labelled "Go to <place name>", disabled with the refusal text below it when `canExplore` fails.
  - **Go:** `runOp(startExpedition)` → `sfx.play('depart')` → `navigate('#/pet/<id>')`.
- **AwayPanel:**
  - The PetScreen shows it instead of the speech bubble while the pet is away on a trip.
  - It reads "<name> is exploring <place>." and "Back in <countdown(timeLeft)>".
  - It then lists `revealedSteps` as lines, newest last.
- **ReportCard:**
  - Heading: "<name> is back!", or "You found <name>!" for a search.
  - The place name, every step's text, and then "Found: <lootText>".
  - For a fear hit with no food, show "Came home early." instead of the Found line.
  - A button labelled "Nice!" runs `markReportSeen`.
- **Toasts** (in `CoopScreen.useToast`):
  - returned explore: "<name> is back from <place>!"
  - returned search: "You found <name>!"
  - ran-away: "<name> ran away and left a note."

  Sound: `return` for returns, `error` for ran-away.

**Screen changes:**
- **PetScreen:**
  - Add a **Quest** button in the actions row, next to Share. It goes to `#/quest/<id>` and is disabled with `exploreRefusalText` (except in the Meadow, which already has its line).
  - While the pet is away or ran away, Feed, Play, Rest, Spar, Quest, To Meadow and pat are disabled.
  - Share stays enabled while away and is hidden while ran away.
  - Show that pet's oldest unseen report as a `ReportCard` at the top.
  - For a ran-away pet (not searching), show "<name> ran away." with a link "Read the note" to `#/note/<id>`. Task 9 adds the screen.
- **CoopScreen:**
  - Show the oldest unseen report from `unseenReports(c)` as a `ReportCard` above the scene.
  - `Scene` gets only `home` pets.
  - Chips:
    - home pets as today;
    - away pets as "<name> · back in <countdown>";
    - ran-away pets as "<name>'s note", linking to `#/note/<id>`.
- **Scene** gets new props `notes: PetEntry[]`, `awayCount: number` and `onNote(id)`.
  - It draws the `signpost` at the left edge on the ground when `awayCount > 0`.
  - It draws a `note` at a fixed ground spot for each runaway, starting at x = 24 and stepping 40 px.
  - Tapping a note calls `onNote`.

- [ ] **Step 1: Write the failing unit tests:**
  - In `router.test.ts`: `'#/quest/abc'` gives `{ name: 'quest', id: 'abc' }`, and `'#/quest/'` gives `home`.
  - In `questText.test.ts`:
    - `durationText` gives 15 min, 45 min, 1 h 30 min and 3 h;
    - `lootText({ foods: { 1: 2, 9: 1 }, eggSpeciesId: 8, trinketId: 3 })` is `'2 Glowberries, 1 Mushroom, an egg and a Snail Shell'`;
    - `lootText({ foods: {} })` is `'nothing this time'`;
    - each refusal string matches the copy above.
  - In `QuestScreen.test.tsx`, booted through `App` with real state and fake-indexeddb, the way `SparScreen.test.tsx` boots `boot(testEnv(...))`:
    - all four places are listed with their durations;
    - the pet's fear note appears on the matching place;
    - **Go to Mossy Woods** leads to the pet page, which shows "is exploring Mossy Woods";
    - the saved coop has `life.away.placeId === 1`.
  - In `PetScreen.test.tsx`:
    - `while away, Feed, Play, Rest, Spar, Quest and To Meadow are disabled, Share is enabled, and the spar reason reads "<name> is away exploring"`;
    - `after endsAt the report card shows and Nice! hides it and re-enables Feed`. Advance the `testEnv` and call `runTick()`.
  - In `CoopScreen` (extend the existing tests):
    - an away pet is not in the scene label ("The coop, with …");
    - its chip shows "back in";
    - the toast reads "<name> is back from Mossy Woods!" after the return tick.
- [ ] **Step 2: Write the failing e2e test** `e2e/expedition.spec.ts`, test `an expedition works offline`:
  1. `freshPage`, then `onboard(page, 'Trail barn')`, and read the name with `petHeader`.
  2. Wait for `navigator.serviceWorker.ready` and a non-empty `caches.keys()`, then `context.setOffline(true)` and `page.reload()`.
  3. Open the pet chip, then click **Quest**. Expect the heading "Where should <name> go?".
  4. Click **Go to Mossy Woods**. Expect `/#\/pet\//` and the text `is exploring Mossy Woods`. Expect **Feed** to be disabled and the text `<name> is away exploring`.
  5. `page.clock.fastForward('16:00')`. Expect the heading `<name> is back!` and the text `Mossy Woods`.
  6. Click **Nice!**. Expect **Feed** to be enabled.
  7. Check that no request failed (`requestfailed` listener, as in `offline.spec.ts`).
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- expedition`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check** at 390×844. Screenshot the Quest screen, an away pet page, the Coop with the signpost, and a report card to `.superpowers/shots/m2-*.png`. Read them and iterate until they match the Cozy look of the Pet and Spar screens.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): quest screen, away pets and trip reports`

---

### Task 9: The runaway note and the search

**Files:**
- Create: `src/ui/screens/NoteScreen.tsx`, `src/ui/screens/NoteScreen.test.tsx`
- Modify: `src/ui/router.ts`, `src/ui/router.test.ts`, `src/ui/App.tsx`, `src/ui/screens/PetScreen.tsx` (the searching state), `src/ui/components/AwayPanel.tsx` (search copy), `e2e/expedition.spec.ts`

**Interfaces:**
- Consumes: from Task 4 `runawayNote`, `timeLeft` and `revealedSteps`; from Task 5 `startSearch` and `petStatus`; from Task 8 `placeName`, `AwayPanel`, `ReportCard` and the `note` icon; and `runOp`.
- Produces: the route `{ name: 'note'; id: string }` for `#/note/<id>`.

**NoteScreen copy (exact):**
- **Ran away:** a paper-style panel (cream, plum border, `.notch`) with the `note` icon at 4×, the note text, and a button labelled "Go looking in <place>". The button runs `runOp(startSearch)` → `sfx.play('depart')` → `navigate('#/')`.
- **Searching:** "You're searching <place> for <name>." and "Back in <countdown>", followed by the revealed steps. The PetScreen `AwayPanel` uses the same copy for a searching pet.
- **Not ran away:** "<name> is home." with a link to `#/pet/<id>`.
- **Unknown pet:** "That pet isn't here." with a link to the Coop, as PetScreen does.

- [ ] **Step 1: Write the failing unit tests:**
  - In `router.test.ts`: `'#/note/abc'` gives `{ name: 'note', id: 'abc' }`.
  - In `NoteScreen.test.tsx`, booted through `App` with `testEnv`:
    - after 72 h + 1 min with no care, the Coop shows a chip "<name>'s note";
    - the note page shows text containing the name;
    - **Go looking in …** returns to the Coop with the chip now "<name> · back in";
    - after `searchMs` and `runTick()`, the ReportCard reads "You found <name>!";
    - on the pet page, Feed is enabled, and the saved coop has the pet's needs at 60/60/60 with no `ranAwayAt`.
  - A not-ran-away pet's note page shows "<name> is home."
- [ ] **Step 2: Write the failing e2e test** in `e2e/expedition.spec.ts`, test `a runaway leaves a note and a search brings it home`:
  1. `freshPage`, then `onboard(page, 'Note barn')`, and read the name.
  2. `page.clock.fastForward('72:01:00')`, then `page.goto('/#/')`.
  3. Expect the toast `<name> ran away and left a note.` or the chip `<name>'s note`. Click the chip.
  4. Expect the note text to contain the name, then click the button matching `/^Go looking in /`.
  5. `fastForward('01:01:00')`. Expect `You found <name>!`, then click **Nice!**.
  6. Open the pet chip. Expect **Feed** to be enabled.
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- expedition`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check:** screenshot the note screen and a searching pet page at 390×844 to `.superpowers/shots/m2-note*.png`, Read them, and iterate until they match.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): runaway notes and the search expedition`

---

### Task 10: Merge M2 into `next`

No deploy, no tag and no version bump. Those are reserved for the single release at the end of M6.

**Files:** none (the branch and PR only).

**Interfaces:**
- Consumes: everything above.
- Produces: `m2-expeditions` merged into `origin/next` through a PR whose CI `test` job passed, including e2e and `scripts/compat-v010.sh`.

- [ ] **Step 1: Freeze check:**
  - `git diff --exit-code v0.1.0 -- tests/fixtures/sharecodes.v1.json tests/fixtures/save.v1.json tests/fixtures/spar.v1.json` must exit 0.
  - `git diff v0.1.0 -- tests/fixtures/content-ids.v1.json | grep '^-[^-]'` must show nothing but the one line that gained a comma.
  - `grep -n "SAVE_SCHEMA = 1" src/store/save.ts` must match.
  - `grep -n '"version": "0.1.0"' package.json` must match.
- [ ] **Step 2: Full local run:** `npm ci && npm run typecheck && npm test && bash scripts/compat-v010.sh && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 3: Push the branch:** `git push -u origin m2-expeditions`.
- [ ] **Step 4: Check that `next` exists:** run `git ls-remote --heads origin next`. If nothing is listed, stop and report back; the controller creates `next` from `main`. Don't create it yourself.
- [ ] **Step 5: Open the PR:**
  - Run `gh pr create --base next --head m2-expeditions --title "M2: expeditions, six more species, runaways and search"`.
  - Body:
    - a summary of each task;
    - the "Calls made in this plan" table;
    - the freeze-check output from Step 1;
    - the line "Not deployed: merges into `next`; the release is at the end of M6";
    - and the attribution line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6: Confirm CI:** run `gh pr checks --watch`. The `test` job must pass, including `npm run e2e` and the compat step. The `deploy` job must not run, because it is gated on a push to `main`. On failure, fix it on the branch, push, and watch again.
- [ ] **Step 7: Merge into `next`:** run `gh pr merge --merge` (a merge commit keeps the per-task history). Confirm with `git fetch origin && git log --oneline -1 origin/next`, which shows the merge commit.

---

## Self-review notes (for the executor)

- **Spec coverage:**
  - §5.3 → Task 1. §5.6 → Tasks 5 and 9. §5.7 → Tasks 3–8. §6.1 and §6.3 → Task 5's clock tests.
  - Spar exclusions → Task 5 (`canSpar`) and Task 8 (copy).
  - Old-install graceful failure → Task 2. Offline e2e → Tasks 8 and 9. Release cadence → Task 10.
- **Known limit (not fixable in M2):** if a v0.2+ **backup file** containing a new-species pet or egg is restored into a v0.1.0 install, v0.1.0's validator accepts it, because species is only checked as a byte. The pet then draws as nothing, and an egg would throw at hatch, inside v0.1.0's error boundary. It can't be fixed without changing v0.1.0 or bumping the save schema; both are out of scope here. It is raised for the M6 release plan.
