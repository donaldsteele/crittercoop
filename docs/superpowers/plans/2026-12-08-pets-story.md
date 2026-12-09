# Your pet's story (v0.13.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each pet keeps a diary of its moments, written in its own voice, and any pet can be made into a postcard picture that the player shares or saves.

**Architecture:**
- A pure core module `src/core/diary.ts` owns the entry list: append, merge, cap and backfill. The existing ops that already know about a moment call `addDiary`, and the UI never writes entries.
- The words for each entry are made at display time in `src/ui/diaryText.ts`.
- Postcards are drawn on a canvas by `src/render/postcard.ts`. The choice of backdrop and caption is worked out by a pure `src/core/postcard.ts`. Postcards store nothing.

**Tech Stack:** TypeScript, Preact + signals, Vite, vitest, Playwright (production build on port 4173).

**Spec:** `docs/superpowers/specs/2026-12-08-critter-coop-pets-story-design.md`

## Global Constraints

- **Frozen formats.** These never change: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every existing file in `tests/fixtures/`, the league table, existing content rows, `species.ts` and transfer format v1.
- **The new save field** `PetLife.diary` is optional and validated in `migrate`. A backup with any diary says schema 2.
- **New fixture.** Add a frozen `tests/fixtures/save.m13.json` built by hand from the frozen `save.m12.json` on disk.
- **Diary kind ids** 1 to 14 (spec table) are frozen once released. Ids are only ever added, never reused or renumbered.
- **What entries store.** Only numbers (`at`, `k`, `a`, `b`, `n`), never names or text.
- **Merging** uses the UTC day (`dayIndex(at)` from `src/core/day.ts`). Core stays timezone-free (plan ruling; dates are shown in local time).
- **Cap.** At most `DIARY_MAX = 60` entries per pet. Kinds 1, 2 and 14 are never dropped.
- **Navigation.** Use `navigate()`, never `location.hash`.
- **No network calls.** `npm run build` (which runs `scripts/check-dist.mjs`) must pass.
- **Kitchen wording** never says "recipe".
- **Exact copy:** "Diary", "Read the whole diary", "Make a postcard", "Postcard", "Share", "Save picture", "I started a diary today!"

## Review Focus

1. **A save from v0.12.0 with no diaries opens in v0.13.0.** Every pet gets the backfill exactly once. A second tick, or a reload, adds nothing. Pinned in Task 1 (`backfill runs once`).
2. **A damaged or hand-edited diary** (not an array, 200 entries, `k: "x"`) must not lock the player out. The diary is dropped and the rest of the save loads. Pinned in Task 1 (`bad diary is dropped, save still loads`).
3. **A diary from a newer version, with unknown kinds such as `k: 40`,** loads and keeps those entries, and the diary screen skips them without crashing. Pinned in Task 1 and Task 3 (`unknown kind not shown`).
4. **A long run of spars or trips** must not push out the pet's beginnings. After 100 spar days the pet still has its Arrived entry and the list is 60 long. Pinned in Task 1 (`cap keeps protected kinds`).
5. **A long pet name or caption, an emoji, or a phone without file sharing.** The caption is cut to 40 characters. The postcard draws without throwing. Where `navigator.canShare` is missing or returns false, the button says "Save picture" and downloads instead. Pinned in Task 4.

---

### Task 1: Diary core, save field and backfill

**Files:**
- Create: `src/data/diaryKinds.ts`. The frozen kind ids, with a header comment saying they are append-only.
- Create: `src/core/diary.ts`, `src/core/diary.test.ts`
- Modify: `src/core/types.ts` (`DiaryEntry`, `PetLife.diary`)
- Modify: `src/store/save.ts` (validate `diary`; a bad one is dropped, not fatal)
- Modify: `src/store/backup.ts` (any pet with `diary` makes the backup schema 2; same pattern as `gameNight` at line 62)
- Modify: `src/core/coop.ts` (`tick` runs the backfill)
- Test: `src/store/save.test.ts`, `src/store/backup.test.ts`, `src/core/coop.test.ts`

**Interfaces:**
- Produces:
  - `src/core/types.ts`:
    - `export interface DiaryEntry { at: number; k: number; a?: number; b?: number; n?: number }`
    - `PetLife.diary?: DiaryEntry[]` (oldest first)
  - `src/data/diaryKinds.ts`:
    - `export const DK = { arrived: 1, grew: 2, trip: 3, ranAway: 4, cameBack: 5, trait: 6, bond: 7, medal: 8, spar: 9, league: 10, gameNight: 11, parent: 12, moved: 13, started: 14 } as const`
    - `export const DIARY_MERGES: readonly number[] = [DK.trip, DK.spar, DK.moved]`
    - `export const DIARY_KEEP: readonly number[] = [DK.arrived, DK.grew, DK.started]`
    - Trip flags: `export const TRIP_TRINKET = 1, TRIP_EGG = 2, TRIP_SCARED = 4`
    - Arrived `a` values: `export const ARRIVED_HATCHED = 1, ARRIVED_COPY = 2, ARRIVED_EGG = 3`
  - `src/core/diary.ts`:
    - `export const DIARY_MAX = 60`
    - `export function addDiary(life: PetLife, e: DiaryEntry): PetLife`. It returns a new life and never mutates.
    - `export function withDiary(entry: PetEntry, e: DiaryEntry): PetEntry`. A convenience wrapper.
    - `export function backfillDiary(entry: PetEntry, coopCreatedAt: number, now: number): PetEntry`. It returns the entry unchanged when `life.diary !== undefined`.
    - `export function isDiary(v: unknown): v is DiaryEntry[]`
    - `export function arrivedHow(how: Origin['how']): number`. It maps hatched, copy and egg to 1, 2 and 3.

**Merge rule** (in `addDiary`): if `e.k` is in `DIARY_MERGES`, find the newest existing entry with the same `k`. If its `a` equals `e.a` and `dayIndex(found.at) === dayIndex(e.at)`, replace it with `{ ...found, n: (found.n ?? 1) + 1, b: (found.b ?? 0) | (e.b ?? 0) || undefined }` and append nothing. Otherwise append. Absent fields are omitted, never written as `undefined`.

**Cap rule:** after appending, while the length is over `DIARY_MAX`, remove the oldest entry whose `k` is not in `DIARY_KEEP`.

**Backfill** (a pet without a diary), in order:
1. `{ at: max(pet.bornAt, coopCreatedAt), k: 1, a: arrivedHow(origin.how) }`
2. If `pet.stage === 'adult'`: `{ at: min(now, max(pet.bornAt, coopCreatedAt) + TUNING.babyToAdultMs), k: 2 }`. It's only a rough date: growing up runs on coop time, not the clock.
3. If `life.gameNight` is set: `{ at: now, k: 11, a: gameNight.best }`, with no `b`, because the entrant count isn't kept.
4. `{ at: now, k: 14 }`

**Validation (`isDiary`):** an array of length ≤ `DIARY_MAX`. Each item is a plain object with:
- `at`: a finite number ≥ 0
- `k`: an integer from 1 to 255
- `a` and `b`: absent, or integers from 0 to 2^31
- `n`: absent, or an integer ≥ 2

In `isLife`, `diary` is not part of the pass/fail check. Instead, `migrate` deletes an invalid `diary` from that pet's life before the life is validated. Unknown `k` values are kept.

- [ ] **Step 1: Write the failing tests**

```ts
// diary.test.ts
test('append adds at the end, oldest first', () => {});
test('spar wins on one UTC day merge into one entry with n 3; a loss the same day is its own entry', () => {});
test('trip to the same place the same day merges and ORs b flags (1 then 2 → 3); a different place does not merge', () => {});
test('kinds that do not merge (grew, medal) always append', () => {});
test('a merge across UTC midnight appends instead', () => {});
test('cap keeps protected kinds: arrived + 100 days of spars → length 60, entry[0].k === 1', () => {});
test('backfill: copy pet with bornAt before coop.createdAt is dated coop.createdAt, a 2', () => {});
test('backfill: adult gets k 2 at or before now; baby does not', () => {});
test('backfill: gameNight best 2 gives {k 11, a 2}; ends with k 14 at now', () => {});
test('backfill runs once: a pet with diary [] is returned unchanged', () => {});
test('isDiary rejects: not array, 61 items, k "x", k 0, n 1, at NaN; accepts unknown k 40', () => {});
// coop.test.ts
test('tick backfills every pet without a diary, and a second tick adds nothing', () => {});
// save.test.ts
test('bad diary is dropped, save still loads (other pets and fields intact)', () => {});
test('a valid diary with an unknown kind survives a save round-trip', () => {});
// backup.test.ts
test('a backup with any diary says schema 2; without one it keeps its current rule', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/diary.test.ts src/core/coop.test.ts src/store` and expect it to FAIL.
- [ ] **Step 3: Implement** the files above. In `tick`, run `backfillDiary(entry, coop.createdAt, now)` on every pet, before the grow-up loop.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS. Some existing tick snapshot tests will now see diaries: update them only by adding the expected `diary`, never by changing other expectations.
- [ ] **Step 5: Commit** `feat(core): pet diary entries, save field and backfill`

### Task 2: Diary hooks in the ops that know each moment

**Files:**
- Modify: `src/core/coop.ts` (`tick`: hatched, grew, drifted; `adopt` copy; `restoredCoop`)
- Modify: `src/core/expeditionOps.ts` (`settleReturns`, `checkRunaways`)
- Modify: `src/core/bond.ts` (`addBond`)
- Modify: `src/core/playOps.ts` (`finishGame`)
- Modify: `src/core/sparOps.ts` (`applySpar`)
- Modify: `src/core/gameNightOps.ts` (`recordGameNight`)
- Modify: `src/core/combine.ts` (`combinePets`)
- Modify: `src/ui/screens/MoveReceiveScreen.tsx` (pass the move time to `restoredCoop`)
- Test: the matching `*.test.ts` for each

**Interfaces:**
- Consumes: Task 1 `addDiary`, `withDiary`, `DK`, flag and arrived constants.
- Produces: `restoredCoop(c: CoopState, movedAt?: number): CoopState`. When `movedAt` is given, every pet gets `{ at: movedAt, k: DK.moved }`. `RestoreBackup.tsx` keeps calling it without the argument.

**Hooks.** Each moment adds exactly one entry, or one merge, at the time shown:

| Kind | Where | at | a / b |
|---|---|---|---|
| 1 arrived | `tick` hatch: the new pet's life starts with `diary: [entry]` | `now` | `a = egg.origin.how === 'egg' ? 3 : 1` |
| 1 arrived | `adopt` copy | `now` | `a = 2` |
| 2 grew | `tick` grow-up loop | `now` | none |
| 3 trip | `settleReturns`, `exp.kind === 'explore'` | `exp.endsAt` | `a = exp.placeId`, `b` = OR of `TRIP_TRINKET` if `loot.trinketId` set, `TRIP_EGG` if an egg was kept (not `eggSkipped`), `TRIP_SCARED` if `exp.fearHit`; omit `b` when 0 |
| 5 came back | `settleReturns`, `exp.kind === 'search'` | `exp.endsAt` | none |
| 4 ran away | `checkRunaways` | `runAt` | none |
| 6 trait | `tick` drift loop, when `r.change` | `now` | `a = change.from`, `b = change.to` |
| 7 bond | `addBond`, when `stepUp` is set | its `now` | `a` = 1 to 4 for `friendly`, `close`, `trusted`, `best` |
| 8 medal | `finishGame`, when `best.medalUp` and the medal is not `'none'` | `now` | `a = result.gameId`, `b` = 1 silver, 2 gold |
| 9 spar | `applySpar`, not on `repeat`, for each pet in `myIds` | `now` | `a = 1` for the winner side, `0` for the loser (practice: the two pets get opposite values) |
| 10 league | `applySpar` league mode, when `tierUp !== null` (`a = tierUp - 1`) or `champion` (`a = LEAGUE_TIERS, b = 1`) | `now` | as stated |
| 11 game night | `recordGameNight`, for each newly recorded pet | trophy date in ms (`TrophyPayload`'s date field converted the same way the trophy screen does) | `a = place`, `b = t.results.length` |
| 12 parent | `combinePets`, both parents | `now` | `a` = the egg's species id |
| 13 moved | `restoredCoop(c, movedAt)` | `movedAt` | none |

- [ ] **Step 1: Write the failing tests**, one per hook row:

```ts
test('hatching an egg from a friend gives the new pet diary [{k 1, a 3}]', () => {});
test('adopting a copy gives {k 1, a 2} at now', () => {});
test('growing up adds {k 2}', () => {});
test('trip return with trinket and fear adds {k 3, a placeId, b 5} at endsAt; a skipped egg sets no egg flag', () => {});
test('search return adds {k 5} and no k 3', () => {});
test('running away adds {k 4} at runAt', () => {});
test('drift adds {k 6, a from, b to}', () => {});
test('addBond across a step adds {k 7, a step}; within a step adds nothing', () => {});
test('finishGame with a medal up adds {k 8, a gameId, b tier}; a new best without a medal change adds nothing', () => {});
test('friend spar win adds {k 9, a 1}; a repeat adds nothing; practice gives one pet a 1 and the other a 0', () => {});
test('clearing a league tier adds {k 10, a tier}; champion adds {k 10, a LEAGUE_TIERS, b 1}', () => {});
test('recordGameNight adds {k 11, a place, b size} once; already-recorded adds nothing', () => {});
test('combinePets adds {k 12, a eggSpecies} to both parents', () => {});
test('restoredCoop(c, t) adds {k 13} to every pet; restoredCoop(c) adds nothing', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core` and expect it to FAIL.
- [ ] **Step 3: Implement** the hooks. Pets that are frozen by the sitter still record moments their ops produce.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS.
- [ ] **Step 5: Commit** `feat(core): record diary moments where they happen`

### Task 3: Diary words, the pet-page section and the diary screen

**Files:**
- Create: `src/ui/diaryText.ts`, `src/ui/diaryText.test.ts`
- Create: `src/ui/components/DiaryList.tsx`
- Create: `src/ui/screens/DiaryScreen.tsx`, `src/ui/screens/DiaryScreen.test.tsx`
- Modify: `src/ui/router.ts` (`#/pet/<id>/diary` → `{ name: 'diary'; id }`, `#/pet/<id>/postcard` → `{ name: 'postcard'; id; entry?: number }`, `#/pet/<id>/postcard/<index>` → `entry: index`), `src/ui/router.test.ts`
- Modify: `src/ui/App.tsx` (render both routes; the postcard route renders a placeholder until Task 4)
- Modify: `src/ui/screens/PetScreen.tsx` (Diary section and "Make a postcard" button), `src/ui/screens/PetScreen.test.tsx`
- Modify: `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 1 `DiaryEntry`, `DK`; `getPlace`, trait, game and species lookups from `src/data`.
- Produces:
  - `export function diaryLine(e: DiaryEntry, pet: Pet, coop: CoopState): string | null` (null for unknown `k`)
  - `export function diaryDate(at: number): string`. A local short date, "Dec 8", from `toLocaleDateString(undefined, { month: 'short', day: 'numeric' })`.
  - `export function visibleDiary(life: PetLife): { entry: DiaryEntry; index: number }[]`, newest first, unknown kinds removed. `index` is the position in `life.diary`, used by the postcard route.

**Voice:** first person, cozy, one short sentence (two at most). Each kind has 2 or 3 variants, picked by `hash32('diary', e.at, e.k) % variants`, so the pick is stable. Every kind must read well with its details. Use the spec table's example lines as the floor. Include:
- the place name for trips, adding "and found something shiny!" for a trinket and "and found an egg!" for an egg. A scared trip says so gently.
- counts for merged entries: "I won 3 spars today!"
- trait names for kind 6
- the game name and "silver" or "gold" for kind 8
- placings in the Game night wording (`gameNightText`) for kind 11
- the egg species name for kind 12
- origin wording for kind 1: hatched, "came to live at {coopName}'s coop" (copy, using `pet.origin.coopName`), "hatched from an egg {coopName} sent" (egg)
- kind 14 is exactly "I started a diary today!"

**Pet page:** a "Diary" section shows the newest 5 `visibleDiary` rows, each as date and line, then a "Read the whole diary" button that calls `navigate('#/pet/<id>/diary')`. When there are no rows yet, the section is hidden. A "Make a postcard" button goes to `#/pet/<id>/postcard`. It is shown for any pet that hasn't run away.

**Diary screen:** a heading "{name}'s diary", with every visible row grouped under month headings ("December 2026"). Each row has a small "Postcard" button that goes to `#/pet/<id>/postcard/<index>`. An unknown pet id shows the existing not-found pattern.

- [ ] **Step 1: Write the failing tests**

```ts
test('every DK kind gives a non-empty line; unknown k 40 gives null', () => {});
test('variant is stable for the same entry', () => {});
test('trip line names the place and mentions the trinket; merged spar says the count', () => {});
test('kind 14 is exactly "I started a diary today!"; no line contains "recipe"', () => {});
test('visibleDiary is newest first, keeps the original index, and drops unknown kinds', () => {});
test('router: #/pet/abc/diary, #/pet/abc/postcard, #/pet/abc/postcard/3', () => {});
test('pet page shows 5 newest diary lines and "Read the whole diary"; no section without entries', () => {});
test('diary screen groups by month, unknown kind not shown, Postcard button navigates with the index', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS.
- [ ] **Step 5: Commit** `feat(ui): pet diary on the pet page and its own screen`

### Task 4: Postcards

**Files:**
- Create: `src/core/postcard.ts`, `src/core/postcard.test.ts`
- Create: `src/render/postcard.ts`, `src/render/postcard.test.ts`
- Create: `src/ui/screens/PostcardScreen.tsx`, `src/ui/screens/PostcardScreen.test.tsx`
- Modify: `src/ui/download.ts` (`downloadFile` accepts `string | Blob`; add `sharePicture`), `src/ui/download.test.ts`
- Modify: `src/ui/App.tsx` (replace the Task 3 placeholder), `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 3 `diaryLine` and the router's `{ name: 'postcard'; id; entry?: number }`; `drawPetStill`; `drawSky`, `drawSun`, `drawClouds`, `drawHills`, `drawGround` from `src/render/scenery.ts`; `drawExpeditionIcon`; `getPlace`; `TRINKETS` names.
- Produces:
  - `export type Backdrop = { kind: 'yard' } | { kind: 'spot'; placeId: number }`
  - `export const CAPTION_MAX = 40`
  - `export function postcardBackdrops(entry: PetEntry, coop: CoopState): Backdrop[]`. It returns the yard first, then each place id found in the pet's diary kind 3 entries or in `coop.reports` for this pet, unique, in place-id order, known places only.
  - `export function captionSuggestions(entry: PetEntry, b: Backdrop): string[]`. Two or three items, for example "Greetings from {place}!", "{name} says hi!", "Wish you were here!", each cut to `CAPTION_MAX`.
  - `export function clampCaption(s: string): string`. It trims and cuts to `CAPTION_MAX` code points (`Array.from`), so an emoji is never split.
  - `src/render/postcard.ts`: `export const POSTCARD_W = 1200, POSTCARD_H = 800` and `export function drawPostcard(ctx: CanvasRenderingContext2D, o: { entry: PetEntry; coopName: string; backdrop: Backdrop; caption: string; date: number }): void`
  - `src/ui/download.ts`: `export async function sharePicture(blob: Blob, fileName: string): Promise<'shared' | 'saved' | 'cancelled' | 'failed'>`. It uses `navigator.share({ files: [new File([blob], fileName, { type: 'image/png' })] })` when `navigator.canShare?.({ files: [...] })` is true. An `AbortError` means `'cancelled'`. Otherwise it calls `downloadFile(blob, fileName)` and returns `'saved'`.
  - `export function canSharePictures(): boolean` (same test, used for the button label)

**The card** (`drawPostcard`):
- `imageSmoothingEnabled = false`, and everything is pixel art scaled by whole numbers.
- A cream border in the game's panel style.
- The backdrop: the yard is the existing scenery. For a spot, use the same helpers with a per-place colour set (`SPOT_SCENES: Record<number, { sky; hill; ground }>` in the render file, one row per place in `src/data/places.ts`), plus two or three of that place's expedition icons as props.
- The pet is drawn large with `drawPetStill`, standing on the ground.
- The caption sits along the top, in the game's pixel font (`Pixelify Sans`, already bundled; call `document.fonts.load` before drawing in the screen).
- The footer reads "{pet name} · {coop name} · {date} · Critter Coop". When `life.wearing` is set, it adds "wearing the {trinket name}".

**Screen** (`#/pet/<id>/postcard[/<index>]`):
- A heading "Postcard of {name}".
- The live preview canvas, scaled down by CSS to fit 360 px.
- The backdrop choices as small labelled buttons. The default is the yard, or the trip spot of the entry when `entry` points at a kind 3 entry.
- The caption input with `maxlength` handling through `clampCaption`, and suggestion chips. When opened from an entry, the caption starts as that entry's `diaryLine` clamped. Otherwise it starts as the first suggestion.
- One main button: "Share" when `canSharePictures()`, otherwise "Save picture". It calls `canvas.toBlob(..., 'image/png')`, then `sharePicture(blob, 'crittercoop-<name-slug>-<YYYY-MM-DD>.png')`. A short note shows "Saved!" or "Couldn't make the picture." for `'failed'`.
- An unknown pet or a ran-away pet shows the not-found pattern.

- [ ] **Step 1: Write the failing tests**

```ts
// core
test('postcardBackdrops: yard first, then unique visited places from diary and reports, unknown place ids skipped', () => {});
test('clampCaption keeps 40 code points and never splits an emoji; trims spaces', () => {});
test('captionSuggestions names the place for a spot and the pet for the yard, all ≤ 40', () => {});
// render (canvas mock as in petRenderer.test.ts)
test('drawPostcard draws yard and every place without throwing, with a 40-char caption and a 24-char pet name', () => {});
test('footer includes the trinket name when wearing', () => {});
// download
test('downloadFile accepts a Blob', () => {});
test('sharePicture shares when canShare is true, returns cancelled on AbortError, saves when canShare is missing', () => {});
// screen
test('button says "Save picture" without canShare and "Share" with it', () => {});
test('opened from a trip entry: that spot is selected and the caption is the diary line', () => {});
test('caption input never exceeds 40 code points', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/postcard.test.ts src/render/postcard.test.ts src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS.
- [ ] **Step 5: Commit** `feat: postcards of your pets`

### Task 5: Frozen fixture, e2e and release prep

**Files:**
- Create: `tests/fixtures/save.m13.json`. Copy the frozen `save.m12.json` and add by hand a `diary` to one pet. It must hold at least one of each of kinds 1, 3 (with `b`), 9 (with `n`), 11 and 14, plus one unknown `k: 99`.
- Modify: `src/store/save.test.ts` (m13 loads, diaries are kept, `k 99` is kept)
- Modify: `scripts/make-fixtures.ts`, only the header comment that lists frozen files (add save.m13.json since v0.13.0)
- Create: `e2e/story.spec.ts`
- Modify: `package.json` version `0.13.0` (and `package-lock.json`'s top-level version); the roadmap week 3 status, set to "Built, awaiting release"

- [ ] **Step 1: Write the m13 save test**, then run `npx vitest run src/store` and expect PASS.
- [ ] **Step 2: Write the e2e on the production build** (`e2e/helpers.ts` setup, offline as in `offline.spec.ts`):
  - Start a coop with one pet, then open the pet page. The Diary section shows the arrival line.
  - Play one mini-game well enough to get a medal (or seed a save as other specs do), then return. The pet page shows a medal line.
  - Open "Read the whole diary". The lines are there under a month heading.
  - Tap "Postcard" on a row. The postcard screen opens with that line as the caption.
  - With `canShare` absent (the default in Chromium headless), tap "Save picture" and assert a download whose name ends in `.png`.
  - Load a v0.12.0-shaped save (no diaries). The pet page shows "I started a diary today!" once, and after a reload it still shows once.
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/story.spec.ts` and expect PASS. Then run the full `npm test`, `npm run e2e` and the compat suite (`scripts/compat-v010.sh`), and expect all to PASS.
- [ ] **Step 4: Commit** `test(e2e): pet diary and postcards; v0.13.0`
