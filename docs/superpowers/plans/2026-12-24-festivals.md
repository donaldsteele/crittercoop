# Festivals (v0.16.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every week has one of 8 date-seeded festivals, picked offline from the local week number. Each has a 3-step task counted from everyday play, a festival hat paid once (a cooked treat after that), a Coop card, a Festival screen, a yard decoration and a diary line. Comfort settings (Big text, High contrast, Slower games) are added to Settings, kept in the save, and default from the phone's accessibility preferences.

**Architecture:**
- Festivals are data plus one pure counter:
  - `FESTIVALS`, `FESTIVAL_CYCLE` and `FESTIVAL_EPOCH_WEEK` (content, frozen at release), plus a local-week rule in `src/core/day.ts`.
  - `noteFestival` in `src/core/festival.ts` is called from `noteEvents` (`src/core/tally.ts`), so every event that counts for goals also counts for the week's festival. It writes `CoopState.festival` and, on finishing, pays the hat (appended to `CoopState.hats`) or a treat, adds `tally.festival`, and writes diary kind 17.
  - Achievement 23 reads `tally.festival` through a new `festivals` metric and is settled by the existing `applyOp` settle.
- Festival hats are HATS rows 13 to 20 drawn with week 5's pipeline. The yard decoration is `src/render/festivalArt.ts` (art data, not frozen), drawn by `Scene`.
- UI: `FestivalCard` on the Coop screen body, a `#/festival` screen, and a `FestivalToast` announced from `state.ts` like the title toast.
- Comfort:
  - `settings.comfort` holds explicit choices, and `comfortOf` falls back to media queries.
  - The App toggles `big-text`, `high-contrast` and `slow-games` on `<html>`.
  - `useGameLoop` scales `dt` by `gameSpeed()`, and `beatDurations` takes a speed.
  - CSS font sizes go through `--text-scale`, and `html.high-contrast` overrides the colours.

**Tech Stack:** TypeScript, Preact + signals, Vite, vitest, Playwright (production build on port 4173), pngjs for sprite sheets.

**Spec:** `docs/superpowers/specs/2026-12-24-critter-coop-festivals-design.md`. Its FESTIVALS, HATS and ACHIEVEMENTS tables are the source of truth for every id, key, name, blurb, step, hat and title.

## Global Constraints

- **Frozen formats.** These never change:
  - share code v1 (every kind), spar sim v1 (`src/core/spar.ts`, and `sparLive.ts`'s results), transfer format v1
  - `SAVE_SCHEMA = 1`
  - every existing file in `tests/fixtures/`
  - the league table, `species.ts`, existing content rows (HATS 1 to 12, ACHIEVEMENTS 1 to 22, GOALS)
  - diary kinds 1 to 16
  - the existing `tally` key names
- **New formats freeze at release:**
  - FESTIVALS rows (every column)
  - `FESTIVAL_CYCLE = [5, 1, 4, 2, 7, 3, 6, 8]` and `FESTIVAL_EPOCH_WEEK = 2973`
  - the week rule (`floor((localDay + 3) / 7)`, Monday start)
  - HATS rows 13 to 20
  - ACHIEVEMENTS row 23 and the metric name `festivals`
  - diary kind 17
  - the tally key `festival`
  - the `CoopState.festival` shape
  - the `settings.comfort` keys `big`, `contrast` and `slow`
- **`FESTIVAL_LOOKS` and `HAT_ANCHORS` are art data.** They aren't frozen, aren't in `CONTENT_TABLES`, and no save refers to them.
- **New save fields are optional and validated:** `CoopState.festival` and `settings.comfort`.
  - `migrate` leaves absent fields absent, so `migrate(m15)` still equals m15.
  - Neither field makes a backup say schema 2, and `backup.ts` is unchanged.
- **No game rule changes:**
  - `noteGoal`, `addTally`, `simulateSpar`, `src/core/sparLive.ts`, every game core in `src/core/games/`, `GAME_TUNING`, trip odds and prices are not edited.
  - Every existing `goals.test.ts`, `tally.test.ts`, `spar*.test.ts` and `src/core/games/*.test.ts` test passes unedited.
- **No pet shrinks.** `reach()` values are unchanged, and every existing `src/render/*.test.ts` and `src/ui/layout.test.ts` test passes unedited.
- **Festivals never touch codes.** No encoder reads `festival` or `comfort`.
- **Navigation.** Use `navigate()`, never `location.hash`.
- **No network calls.** `npm run build` (which runs `scripts/check-dist.mjs`) must pass.
- **Kitchen wording.** No copy says "recipe".
- **`src/data/festivals.ts` imports nothing at runtime** (`import type` only), like `hats.ts`.
- **`src/core/festival.ts` must not import `hatOps.ts` or `coop.ts`** (`hatOps → coop → tally → festival` would cycle). Ownership of a festival hat is `(coop.hats ?? []).includes(def.hat)`, since festival hats are never starters. Pets are replaced in `coop.pets` directly.
- **Exact copy** (from the spec's last call):
  - Coop card: "This week: {name} · {n}/3", "This week: {name} · Done!", "See the festival"
  - Festival screen: "This week's festival", "Ends in {n} days", "Ends tomorrow", "Ends tonight", "{n} / {need}", "Done", "Prize: the {hat}", "You have the {hat}. This time the prize is a cooked treat.", "You finished the {name}!", "Next week: {name}", "Festivals finished: {n}"
  - Toast: "You finished the {name}! You got the {hat}!", "You finished the {name}! You got a {dish}."
  - Diary: "We had the {name} at the coop!", "We had a festival at the coop!"
  - Pet page hint: "Earn titles and finish festivals for more hats."
  - Settings: "Comfort", "Big text: on", "Big text: off", "High contrast: on", "High contrast: off", "Slower games: on", "Slower games: off", "Slower games gives you more time in games and spars. Medals need the same scores."
- **Existing tests that may be edited**, and only as listed:
  - The three hard-coded title counts: `src/ui/screens/JournalScreen.test.tsx` (22 rows and "2 of 22"), and `e2e/dressup.spec.ts` ("of 22 titles earned"). These become 23. The dressup loop `id <= 22` stays: title 23 is unmet in that save.
  - `src/ui/screens/PetScreen.test.tsx` (the hat hint text).
  - If an op test compares a whole coop that now carries `festival`, stop and report rather than edit it.

## Review Focus

1. **Same festival everywhere.** `festivalWeek` is right at week edges in far time zones and across summer time. Week 2973 is the Snuggle Festival. The festival depends on nothing but the date, the offset and the frozen constants. Pinned in Task 2 (`day.test.ts`, `festival.test.ts`).
2. **Paid once, announced once.** The hat is paid only when not owned, and the treat otherwise. `done` stops more counting. A stale write announces only what was saved, and a reload never re-announces. Pinned in Tasks 2 and 3 (`festival.test.ts`, `state.test.ts`).
3. **Nothing else moves.** `noteEvents` still pays goals and tallies exactly as before. Spar results are identical with Slower games on and off, and no game core or threshold changed. Pinned in Tasks 2 and 4.
4. **Comfort is real.** No main screen scrolls sideways at 360 px under Big text. No text is under AA under High contrast. The media defaults apply until a toggle is pressed. Pinned in Tasks 5 and 6 (e2e).
5. **Older readers and damaged input.** Junk `festival` or `comfort` loads without crashing. Each field alone stays schema 1. v0.1.0 restores `backup.m16.json`. The m2 to m15 fixtures load unedited. Pinned in Tasks 2, 4 and 6.
6. **Hats fit.** Hats 13 to 20 pass every week 5 art limit and stay inside the frame's own columns, and someone has looked at the `hat-preview` sheets. Pinned in Task 1.

---

### Task 1: Festival hats and the yard decoration art

**Files:**
- Modify: `src/data/hats.ts` (append rows 13 to 20 exactly as the spec table; the doc comment says festivals pay 13 to 20), `src/data/content.test.ts` (new test only)
- Modify: `art/sprites/hats.txt` and `art/sprites/hats-adult.txt` (8 new cells each, in id order, using chars `.` and 1 to 8 only)
- Create: `public/sprites/hats.png`, `public/sprites/hats-adult.png` (rewritten by `npm run sprites`)
- Modify: `src/render/art.test.ts` (one new test only; the existing size test already reads `HATS.length`)
- Create: `src/render/festivalArt.ts`, `src/render/festivalArt.test.ts`
- Modify: `src/ui/components/Scene.tsx` (an optional `festival?: string` prop; `drawBackdrop` gains an optional last parameter `festival?: string` and calls `drawFestivalDeco` between `drawClouds` and `drawHills`; other callers pass nothing and draw as before). Create: `src/ui/components/Scene.test.tsx`
- Modify: `src/ui/dev/SpriteGallery.tsx` (a "Festival decorations" strip: each key in `FESTIVAL_LOOKS` drawn over `drawBackdrop`)

**Interfaces:**
- `HATS` rows 13 to 20: `{ id, key, name, spot }`, with no `starter`.
- `src/render/festivalArt.ts`:
  - `export type FestivalDeco = 'bunting' | 'lanterns'`
  - `export interface FestivalLook { deco: FestivalDeco; colors: readonly [number, number, number] }` (PALETTE indices)
  - `export const FESTIVAL_LOOKS: Readonly<Record<string, FestivalLook>>`, keyed by festival key, with all 8 keys of the spec (lanterns only for `starry-night`). The header comment says: "Art data, not content: retunable, not frozen, never in a save."
  - `export const DECO_FLOOR = 24`. The decoration never paints at or below `groundY - DECO_FLOOR`.
  - `export function drawFestivalDeco(ctx: CanvasRenderingContext2D, key: string | undefined, w: number, groundY: number, p: number, tMs: number, reducedMotion: boolean): void`. It draws in `p`-pixel blocks (half-block detail) like `scenery.ts`. It does nothing for `undefined` or an unknown key. It sways by at most 1 half block, by `tMs`, and holds still when `reducedMotion`.
- `Scene({ …, festival }: Props & { festival?: string })` passes `festival` to `drawBackdrop(ctx, W, H, GROUND_Y, BASE, t, reduced, festival)`, which calls `drawFestivalDeco(ctx, festival, w, groundY, p, tMs, reducedMotion)`.

**Making the art:** follow week 5's "Making the art" steps (`docs/superpowers/plans/2026-12-24-dress-up.md`, Task 1):
- Write the grids, run `npm run sprites`, then `node scripts/hat-preview.mjs <key> <out.png>` for each new key and `node scripts/hat-preview.mjs all <out.png>`, writing into a scratch folder.
- Look at every PNG.
- Head hats: baby at most 12 px wide and 8 rows, adult at most 18 px wide and 11 rows. Neck items: baby 10 to 12 px wide, adult 14 to 18 px wide, 3 to 7 rows.
- Each hat has a 1 px plum outline, two tones per colour, and sits bottom-centred in its cell.

- [ ] **Step 1: Write the failing tests**

```ts
// content.test.ts
it('appends festival hats 13-20 exactly as the festivals spec table: keys, names, spots, no starter', () => {});
// art.test.ts
it.each(SPECIES.map((s) => s.key))('%s: festival hats 13-20 stay inside the frame columns in every frame, stage and flip', () => {}); // min x >= 0, max x < F
// festivalArt.test.ts (stub ctx recording fillStyle and fillRect calls)
it('FESTIVAL_LOOKS has a look for each of the 8 festival keys; colours are PALETTE indices; only starry-night uses lanterns', () => {});
it('drawFestivalDeco draws nothing for undefined or an unknown key', () => {});
it('drawFestivalDeco paints only above groundY - DECO_FLOOR and inside the canvas width, at p = 4', () => {});
it('drawFestivalDeco uses only its look\'s three colours plus plum for the line', () => {});
it('with reducedMotion the drawing is the same at tMs 0 and 5000', () => {});
// Scene.test.tsx
it('Scene draws the decoration after the clouds and before the hills when given a festival key, and exactly as before without one', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/render src/data src/ui/components` and expect it to FAIL.
- [ ] **Step 3: Implement**, following "Making the art" above.
- [ ] **Step 4: Run** `npm run sprites`, `npx vitest run` and `npx tsc --noEmit`, and expect all to PASS. Every existing `src/render` test passes unedited, including all week 5 hat limit tests over the new hats. Open `#/dev/sprites` in `npm run dev` at 360 px and look at the Hats and Festival decorations sections once.
- [ ] **Step 5: Commit** `feat(render): festival hats and yard decorations`

### Task 2: Festivals in the core

**Files:**
- Modify: `src/core/day.ts`. Create: `src/core/day.test.ts`.
- Create: `src/data/festivals.ts`. Header comment like `bondLines.ts` (frozen, append-only), plus "FESTIVAL_CYCLE and FESTIVAL_EPOCH_WEEK are frozen; a later list adds a new cycle from a stated future week." Modify: `src/data/index.ts` (export; `CONTENT_TABLES.festivals`), `src/data/content.test.ts`
- Modify: `src/data/achievements.ts` (append row 23; add `'festivals'` to `AchievementMetric`)
- Modify: `src/data/diaryKinds.ts` (`DK.festival: 17`; not in `DIARY_MERGES` or `DIARY_KEEP`)
- Create: `src/core/festival.ts`, `src/core/festival.test.ts`
- Modify: `src/core/tally.ts` (`noteEvents` only), `src/core/tally.test.ts` (new tests only)
- Modify: `src/core/achievements.ts` (`metricValue` case `'festivals'`), `src/core/achievements.test.ts` (new test only)
- Modify: `src/core/types.ts` (`CoopState.festival`)
- Modify: `src/store/save.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts` (tests only)

**Interfaces:**
- `src/core/day.ts`:
  - `export const tzOffset = (now: number): number => new Date(now).getTimezoneOffset()`
  - `export function localDay(now: number, offsetMin = tzOffset(now)): number`
  - `export function festivalWeek(now: number, offsetMin = tzOffset(now)): number`. It is `Math.floor((localDay + 3) / 7)`.
  - `export function weekday(now: number, offsetMin = tzOffset(now)): number`. Monday is 0, Sunday 6.
- `src/data/festivals.ts`:
  - `export interface FestivalStep { event: GoalEvent; need: number; text: string }` (`import type { GoalEvent } from './goals'`)
  - `export interface FestivalDef { id: number; key: string; name: string; blurb: string; steps: readonly [FestivalStep, FestivalStep, FestivalStep]; hat: number }`
  - `export const FESTIVALS: readonly FestivalDef[]`: the 8 rows of the spec, exactly.
  - `export const FESTIVAL_CYCLE: readonly number[] = [5, 1, 4, 2, 7, 3, 6, 8]`
  - `export const FESTIVAL_EPOCH_WEEK = 2973`
  - `export const getFestival = (id: number): FestivalDef | undefined`
- `src/core/types.ts`: `festival?: { week: number; steps: number[]; done?: true }`. Doc: "This week's festival progress (v0.16.0), keyed by the local week; absent until a step first moves. A new week resets it."
- `src/core/festival.ts`:
  - `export function festivalFor(week: number): FestivalDef`. It is `getFestival(FESTIVAL_CYCLE[((week - FESTIVAL_EPOCH_WEEK) % n + n) % n])!` with `n = FESTIVAL_CYCLE.length`.
  - `export function festivalNow(coop: CoopState, now: number, offsetMin?: number): { def: FestivalDef; week: number; steps: number[]; done: boolean; daysLeft: number }`. It is pure, and the steps are `[0, 0, 0]` unless the stored `week` matches.
  - `export function stepsDone(steps: readonly number[], def: FestivalDef): number`. It counts the steps at their need.
  - `export function festivalBonus(coopId: string, week: number): { dishId: number }`. It is `createRng(hash32('festival-bonus', hexToBytes(coopId), week)).pick(DISHES).id`.
  - `export function noteFestival(coop: CoopState, events: readonly GoalEvent[], now: number, offsetMin?: number): CoopState`. When this week is done, or no event matches a step, it returns `coop` itself. Otherwise it writes `festival` with each step `min(need, n + hits)`. When all three reach their need, it also:
    - sets `done: true`
    - pays the hat to `hats` (sorted, unique) when not owned, else adds 1 to `treats[festivalBonus(...).dishId]`
    - adds 1 to `tally.festival`
    - writes diary `{ at: now, k: DK.festival, a: def.id }` via `withDiary` on each pet with `place === 'coop'`, no `away` and no `ranAwayAt`
  - `export interface FestivalDone { def: FestivalDef; hat?: HatDef; dishId?: number }`
  - `export function festivalDoneSince(before: CoopState, after: CoopState): FestivalDone | undefined`. It is defined when `after.festival?.done` and not (`before.festival?.week === after.festival.week && before.festival.done`). `hat` is set when `after.hats` has `def.hat` and `before.hats` doesn't, else `dishId = festivalBonus(after.coopId, week).dishId`.
- `src/core/tally.ts`: `noteEvents(coop, events, now)` = `noteGoal(addTally(noteFestival(coop, events, now), events), events, now)`.
- `migrate`, with absent staying absent and never fatal: `festival` is kept when it is an object with `isCount(week)`, `steps` an array of exactly 3 counts, and `done` absent or `true`. Anything else drops the field.

- [ ] **Step 1: Write the failing tests.** Op-level tests use `now` = a Wednesday at 12:00 UTC, so any machine time zone gives the same week.

```ts
// day.test.ts
test('festivalWeek: Mon 2026-12-21 00:00 and Sun 2026-12-27 23:59 local are week 2973 at offsets -840, 0 and 600; Mon 2026-12-28 00:00 is 2974', () => {});
test('weekday is 0 on Monday and 6 on Sunday; festivalWeek uses the offset of the instant (a summer-time change mid-week keeps one week)', () => {});
// content.test.ts
it('registers the 8 festivals exactly as the spec table: ids, keys, names, blurbs, steps (event, need, text) and hats', () => {});
it('every festival step event is a GoalEvent used by GOALS, the three events of a festival differ, and needs are 1 to 20', () => {});
it('FESTIVAL_CYCLE is a permutation of the festival ids and FESTIVAL_EPOCH_WEEK is 2973', () => {});
it('festival hats are HATS 13-20, each the prize of exactly one festival and of no achievement', () => {});
it('appends achievement 23 festival-fan exactly as the spec table', () => {});
it('no festival name, blurb or step text says "recipe"', () => {});
// festival.test.ts
test('festivalFor(2973) is the Snuggle Festival, 2974 the Kitchen Fair, 2981 the Snuggle Festival again, and 2965 the Snuggle Festival', () => {});
test('festivalNow gives zero steps for a stored past or future week, and the stored steps for this week; daysLeft is 6 on Monday and 0 on Sunday', () => {});
test('noteFestival counts matching events, caps at need, and returns the coop itself for no match', () => {});
test('noteFestival on a new week replaces last week\'s progress (also for a clock moved back)', () => {});
test('finishing pays the hat once: hats gains it sorted, tally.festival is 1, done is set, and a later event that week changes nothing', () => {});
test('finishing with the hat owned pays one festivalBonus treat and no hat', () => {});
test('finishing writes diary k 17 a festivalId to home pets in the coop, not to pets away, in the meadow or run away', () => {});
test('festivalBonus is the same for a coop and week and differs across weeks for some coop', () => {});
test('festivalDoneSince: the hat case, the treat case, nothing when before was already done that week, and nothing when not done', () => {});
// tally.test.ts
test('noteEvents also counts toward the festival and still pays goals and tally exactly as noteGoal(addTally(...)) on a coop whose festival does not match', () => {});
test('patting through petAction during the Snuggle Festival week moves its pat step', () => {});
// achievements.test.ts
test('metricValue festivals is tally.festival, 0 when absent; four finished festivals earn Festival Fan on settle', () => {});
// save.test.ts
test('festival round-trips; absent stays absent (m15 still migrates to itself)', () => {});
test('festival with a bad week, two steps, a negative step or done: false is dropped, never fatal', () => {});
// backup.test.ts
test('festival, hats 13-20 and tally.festival alone keep a v0.1.0-readable backup at schema 1', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core src/data src/store` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. Every existing `goals.test.ts`, `tally.test.ts` and op test passes unedited. If one compared a whole coop that now carries `festival`, stop and report.
- [ ] **Step 5: Commit** `feat(core): weekly festivals, festival hats and Festival Fan`

### Task 3: Festivals in the UI

**Files:**
- Modify: `src/ui/router.ts` (`{ name: 'festival' }` for `#/festival`; update the route doc comment), `src/ui/router.test.ts`
- Create: `src/ui/festivalText.ts`, `src/ui/festivalText.test.ts`
- Create: `src/ui/components/FestivalCard.tsx`, `src/ui/components/FestivalCard.test.tsx`
- Create: `src/ui/screens/FestivalScreen.tsx`, `src/ui/screens/FestivalScreen.test.tsx`. Modify: `src/ui/App.tsx` (route it; mount `<FestivalToast />` after `<TitleToast />`)
- Modify: `src/ui/screens/CoopScreen.tsx` (`<FestivalCard>` between the pet chips and `<GoalsCard>`; `festival={festivalNow(c, t).def.key}` on `<Scene>`), `src/ui/screens/CoopScreen.test.tsx`
- Create: `src/ui/components/FestivalToast.tsx`, `src/ui/components/FestivalToast.test.tsx`
- Modify: `src/ui/state.ts` (`festivalToast`, `announceFestival` in `announce`; `resetState` clears it), `src/ui/state.test.ts`
- Modify: `src/ui/diaryText.ts` (kind 17), `src/ui/diaryText.test.ts`
- Modify: `src/ui/hatText.ts` (`MORE_HATS`), `src/ui/screens/PetScreen.test.tsx` (that one string)
- Modify: `src/ui/screens/JournalScreen.test.tsx` (22 → 23 only)
- Modify: `src/ui/theme.css` (`.festival-card`, `.festival-steps`, `.toast.festival`)

**Interfaces:**
- Consumes: Task 1 `drawHatIcon`, `getHat`, `Scene`'s `festival` prop. Task 2 `festivalNow`, `festivalFor`, `stepsDone`, `festivalDoneSince`, `festivalWeek`, `DK.festival`.
- Produces:
  - `src/ui/festivalText.ts`:
    - `export const SEE_FESTIVAL = 'See the festival'`, `THIS_WEEKS = "This week's festival"`
    - `export const cardText = (name: string, done: number, finished: boolean): string`
    - `export const endsText = (daysLeft: number): string`. It gives "Ends tonight" (0), "Ends tomorrow" (1), or "Ends in {n} days".
    - `export const stepText = (n: number, need: number): string`. It gives "{n} / {need}", or "Done" at need.
    - `export const prizeText = (hat: string, owned: boolean): string`
    - `export const finishedText = (name: string): string`, `nextText = (name: string): string`, `countText = (n: number): string`
    - `export function festivalToastText(d: FestivalDone): string`. It uses `getDish(d.dishId)?.name ?? 'treat'`.
  - `FestivalCard({ c, now }: { c: CoopState; now: number })`: a `section.panel.festival-card` with an `h3` holding `cardText`, the blurb, and an `<a href="#/festival">` with `SEE_FESTIVAL` that plays `sfx` `tap`.
  - `FestivalScreen({ c }: { c: CoopState })`:
    - `h2` name, `.sub` `THIS_WEEKS` and `endsText`, the blurb
    - a `ul.festival-steps` of the three steps with `stepText`
    - a 12-layout-px `PixelCanvas` with `drawHatIcon(def.hat)` and `prizeText(hat, owned)`, where `owned = c.hats?.includes(def.hat)`
    - `finishedText` when done, `nextText(festivalFor(week + 1).name)`, `countText(c.tally?.festival ?? 0)`
    - `<NavBar current="home" />`
  - `src/ui/state.ts`:
    - `export const festivalToast = signal<{ text: string; id: number } | null>(null)`
    - `announceFestival(before, result)`: when `festivalDoneSince(before, result.coop)` is defined, it sets the toast. `announce` becomes `announceFestival(before, announceTitles(before, announceGoals(before, announceBond(before, result))))`.
  - `FestivalToast` is a copy of `GoalToast` reading `festivalToast`, with class `toast festival notch` and `sfx.play('love')`.
  - `diaryLine` kind 17: "We had the {getFestival(a)?.name} at the coop!" or "We had a festival at the coop!".

- [ ] **Step 1: Write the failing tests**

```ts
test('router: #/festival is the festival screen; #/festival/x is home', () => {});
test('festivalText: card 0/3 and Done!, ends tonight/tomorrow/in 3 days, step 2 / 4 and Done, prize owned and not, toast with hat and with a dish', () => {});
test('Coop shows "This week: Snuggle Festival · 0/3" on a fixed Wednesday of week 2973 and the link opens #/festival', () => {});
test('Coop card shows the step count from stored progress and "Done!" when done', () => {});
test('Coop passes the week\'s festival key to Scene', () => {});
test('Festival screen lists three steps with progress, the hat prize, days left, next week and festivals finished', () => {});
test('Festival screen says the prize is a cooked treat when the hat is owned', () => {});
test('state: the pat that finishes the festival saves the hat in the same write and toasts "You finished the Snuggle Festival! You got the Flower Crown!"', () => {});
test('state: finishing with the hat owned toasts the treat; a stale write announces only what was saved; a reload never re-announces', () => {});
test('FestivalToast shows the text, plays love and clears after 5 s', () => {});
test('diary kind 17 names the festival; an unknown id says "We had a festival at the coop!"', () => {});
test('no festival text contains "recipe"', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS.
- [ ] **Step 5: Commit** `feat(ui): festival card, screen, toast and yard bunting`

### Task 4: Comfort settings and Slower games

**Files:**
- Modify: `src/core/types.ts` (`export type ComfortKey = 'big' | 'contrast' | 'slow'`; `settings.comfort?: Partial<Record<ComfortKey, boolean>>`)
- Create: `src/core/comfort.ts`, `src/core/comfort.test.ts`
- Modify: `src/store/save.ts` (clean `settings.comfort` in `migrate`; `isValidCoop` is unchanged), `src/store/save.test.ts`, `src/store/backup.test.ts` (tests only)
- Create: `src/ui/comfort.ts`, `src/ui/comfort.test.ts`
- Modify: `src/ui/App.tsx` (`useComfort(c)`), `src/ui/App.test.tsx`
- Modify: `src/ui/screens/SettingsScreen.tsx` (a `Comfort` panel after the Coop panel), `src/ui/screens/SettingsScreen.test.tsx` (new tests only)
- Modify: `src/ui/games/useGameLoop.ts`, `src/ui/games/useGameLoop.test.tsx` (new tests only)
- Modify: `src/ui/components/SparFight.tsx` (`beatDurations(log, speed = 1)`; `SparFight` passes `gameSpeed()`), `src/ui/components/SparFight.test.ts` and `src/ui/components/LiveSpar.test.tsx` (new tests only)

**Interfaces:**
- `src/core/comfort.ts`: `export const COMFORT_KEYS: readonly ComfortKey[] = ['big', 'contrast', 'slow']` and `export function setComfort(coop: CoopState, key: ComfortKey, on: boolean): OpResult`. It returns `{ ...coop, settings: { ...settings, comfort: { ...comfort, [key]: on } } }`, and nothing else changes.
- `migrate`: when `c.settings.comfort` is an object, it keeps entries with key `/^[a-z]{1,16}$/` and a boolean value. A non-object drops `comfort`. Absent stays absent.
- `src/ui/comfort.ts`:
  - `export interface Comfort { big: boolean; contrast: boolean; slow: boolean }`
  - `export interface ComfortMedia { contrastMore: boolean; reduceMotion: boolean }`
  - `export function readMedia(): ComfortMedia`. It uses `matchMedia('(prefers-contrast: more)')` and `'(prefers-reduced-motion: reduce)'`, and is false for both without `matchMedia`.
  - `export function comfortOf(settings: CoopState['settings'] | undefined, media: ComfortMedia): Comfort`
  - `export const SLOW_GAME_SPEED = 0.7`
  - `export function gameSpeed(): number`. It is `comfortOf(coop.peek()?.settings, readMedia()).slow ? SLOW_GAME_SPEED : 1`.
  - `export function applyComfort(c: Comfort, root: HTMLElement = document.documentElement): void`. It toggles `big-text`, `high-contrast` and `slow-games`.
  - `export function useComfort(c: CoopState | null): void`. It applies on mount and when `c?.settings.comfort` changes, and listens to both media queries' `change` events (removed on unmount).
- `useGameLoop`: `stepRef.current(dt * gameSpeed())`. The first frame stays `0`.
- `SparFight.beatDurations(log, speed = 1)`: each `BEAT_MS` and `ROUND_MAX_MS` is divided by `speed` before the squeeze, then floored.
- Settings `Comfort` panel: `h3` "Comfort", then three `PixelButton variant="plain"` with `aria-pressed` and the exact labels, each running `runOp((c) => setComfort(c, key, !current))` and `sfx.play('tap')`, then the hint.

- [ ] **Step 1: Write the failing tests**

```ts
// comfort.test.ts (core)
test('setComfort sets one key and keeps the others, the rest of settings and the coop', () => {});
// save.test.ts
test('settings.comfort round-trips; absent stays absent (m15 still migrates to itself)', () => {});
test('settings.comfort with junk keeps boolean entries with good keys, keeps an unknown boolean key, drops a non-object; never fatal', () => {});
// backup.test.ts
test('settings.comfort alone keeps a v0.1.0-readable backup at schema 1', () => {});
// comfort.test.ts (ui)
test('comfortOf: no stored keys follows media for contrast and slow, big is off; stored false beats media true', () => {});
test('applyComfort toggles big-text, high-contrast and slow-games on the root', () => {});
test('gameSpeed is 1 with no coop and 0.7 with slow on', () => {});
test('useComfort re-applies when a media query changes and the key is not stored', () => {});
// SettingsScreen.test.tsx
test('Comfort shows three toggles, off by default with no media; pressing Big text saves comfort.big true and shows "Big text: on"', () => {});
test('with prefers-contrast: more stubbed, High contrast shows on before any press', () => {});
// useGameLoop.test.tsx
test('useGameLoop passes dt × 0.7 while Slower games is on, and dt unchanged while off', () => {});
// SparFight.test.ts
test('beatDurations with speed 0.7 gives each beat ms / 0.7 (floored) and fits rounds in ROUND_MAX_MS / 0.7', () => {});
// LiveSpar.test.tsx
test('with Slower games on, the same three picks give the same finalMine and spar result as with it off', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/comfort.test.ts src/store src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to PASS. Every existing `src/core/games`, `spar*`, `useGameLoop` and `SparFight` test passes unedited.
- [ ] **Step 5: Commit** `feat(settings): comfort toggles and slower games`

### Task 5: Big text and High contrast styles

**Files:**
- Modify: `src/ui/theme.css`:
  - `:root { --text-scale: 1; font-size: calc(18px * var(--text-scale)); }`
  - every `font-size: Npx` becomes `calc(Npx * var(--text-scale))`
  - `html.big-text { --text-scale: 1.25; }`
  - Big-text wrap rules where needed (at least `html.big-text .journal-tabs`)
  - an `html.high-contrast` block of variable overrides and rules (see the spec)
- Create: `src/ui/theme.test.ts` (node `fs` read of `theme.css`)
- Create: `e2e/comfort-checks.ts` (helpers, not a spec)

**Interfaces:**
- `theme.test.ts` local helpers:
  - `relLum(hex: string): number`
  - `contrast(a: string, b: string): number` (WCAG 2.x)
  - `vars(block: string): Record<string, string>`. It resolves `var(--x)` one level against `:root`.
- `e2e/comfort-checks.ts`:
  - `export async function sideScroll(page: Page): Promise<number>`. It is `document.documentElement.scrollWidth - document.documentElement.clientWidth`.
  - `export async function lowContrastText(page: Page): Promise<string[]>`. In the page, for every visible element with a non-empty direct text node (not inside `canvas`, `svg` or `.visually-hidden`):
    - It takes the computed `color` and multiplies its alpha by the product of `opacity` up the tree.
    - It walks up to the first ancestor with an opaque `background-color` (the `html` background, then white, as the last resort) and blends the colour over it.
    - It computes the ratio and returns `"<tag>.<class> '<text>' <ratio>"` for each one below 4.5, or below 3 when the font size is 24 px or more, or 18.66 px and bold.

- [ ] **Step 1: Write the failing tests**

```ts
// theme.test.ts
it('every font-size in theme.css is scaled by var(--text-scale); none is a bare px value', () => {});
it('html.big-text sets --text-scale to 1.25 and :root to 1', () => {});
it('high contrast: ink on panel, bg, sand and frost, and every badge text/background pair it defines, pass 4.5:1', () => {});
it('high contrast: the dimmed text classes (.hint, .sub, .looks, .rows dt, .plan-round, .bracket-coop, .spar-round) get opacity 1', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui/theme.test.ts` and expect it to FAIL.
- [ ] **Step 3: Implement.** Do the font-size edit mechanically (one `sed`-style pass over `font-size: (\d+)px`), then look at every main screen at 360 px with `big-text` set by hand in devtools, and add wrap rules only where something overflows.
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` and `npm run build`, and expect all to PASS. With neither class set, every computed font size equals the old px value (spot-check the Coop and the Journal tabs in devtools). Every existing `layout.test.ts` test passes unedited.
- [ ] **Step 5: Commit** `feat(ui): big text and high contrast styles`

### Task 6: Frozen fixtures, compat, e2e and release prep

**Files:**
- Create: `tests/fixtures/save.m16.json`, by hand with a one-off node snippet (not committed), starting from the frozen `save.m15.json` read from disk (never regenerated). Add:
  - `festival: { week: 2933, steps: [8, 10, 2], done: true }`. Week 2933 is the fixture's `savedAt` week and is the Snuggle Festival.
  - `hats: [9, 17]`
  - `tally` gains `festival: 1`
  - Rowan (home, in the coop) gains a diary entry `{ at: savedAt - 3600000, k: 17, a: 5 }`, placed after its last entry
  - `settings: { muted: false, comfort: { big: true, slow: false } }`
  
  It must satisfy `migrate(raw)` toEqual `raw`.
- Modify: `scripts/make-fixtures.ts`:
  - add `backupM16()`: `migrate` the frozen `save.v1.json` from disk; add `festival: { week: 2973, steps: [1, 0, 0] }`, `hats: [17]`, `tally: { festival: 1 }` and `settings.comfort: { contrast: true }` (no diary); `exportBackup`; `writeFrozen('tests/fixtures/backup.m16.json', …)`
  - extend the header's frozen list: "save.m16.json (built from save.m15.json, not generated) and backup.m16.json since v0.16.0"
- Create: `tests/compat/v010-reads-m16-backup.compat.ts`, modelled on `v010-reads-m15-backup.compat.ts`: v0.1.0's `parseBackup` restores `backup.m16.json` and keeps every pet's stats.
- Modify: `scripts/compat-v010.sh` (copy `backup.m16.json`; add an "M16" line to the header comment)
- Modify: `src/store/save.test.ts`, `src/store/backup.test.ts`
- Create: `e2e/festivals.spec.ts`, `e2e/comfort.spec.ts`. Modify: `e2e/dressup.spec.ts` (the title count only, as listed in Global Constraints)
- Modify: `package.json` and `package-lock.json` top-level version `0.16.0`. In `docs/superpowers/roadmap.md`, set week 6's status to "Built, awaiting release".

- [ ] **Step 1: Write the fixture tests:**
  - `'save.m16.json loads, keeps festival, hats, tally.festival, the k 17 diary entry and settings.comfort, and survives a save round-trip'`
  - `'backup.m16.json says schema 1 and restores to the same save'`
  - `'a backup of save.m16 says schema 2 (it holds diaries)'`
  - `'every earlier save fixture still migrates to itself'`

  Then run `npm run fixtures` (it logs `kept` for every earlier file) and `npx vitest run src/store`, and expect PASS.
- [ ] **Step 2: Write the e2e** on the production build at a 360 × 740 viewport, with `timezoneId: 'UTC'` on every new context, offline as in `offline.spec.ts`:
  - **`festivals.spec.ts`, fresh coop.** Install the clock at Wed 2026-12-23 12:00 UTC (week 2973) and onboard.
    - The Coop shows "This week: Snuggle Festival · 0/3".
    - Tap "See the festival" and see the three steps, "Prize: the Flower Crown", "Ends in 4 days" and "Next week: Kitchen Fair".
    - The URL is `#/festival`.
  - **`festivals.spec.ts`, finishing.** Follow `dressup.spec.ts`'s `restored()`. The clock is `save.savedAt + 30 min` (week 2933, the Snuggle Festival).
    - Restore a copy of `save.m15.json` with `sitter` removed and `festival: { week: 2933, steps: [8, 9, 2] }`. One home, awake pet gets `needs.energy: 100` and no `lastPatAt`.
    - Open that pet, tap Pat, and see "You finished the Snuggle Festival! You got the Flower Crown!".
    - "Choose a hat" lists "Flower Crown". Pick it and see "Hat: Flower Crown".
    - The pet's diary shows "We had the Snuggle Festival at the coop!".
    - The Coop card says "This week: Snuggle Festival · Done!".
  - **`comfort.spec.ts`, defaults.** In a context with `contrast: 'more'` and `reducedMotion: 'reduce'`, onboard, open Settings, and see "High contrast: on", "Slower games: on" and "Big text: off". `html` has the classes `high-contrast` and `slow-games`.
  - **`comfort.spec.ts`, Big text.** Press "Big text: off" and see "Big text: on". Reload and it is still on. Then `sideScroll(page)` is 0 on each of:
    - `#/`, the pet page, `#/meadow`
    - `#/journal`, `#/journal/recipes`, `#/journal/trinkets`, `#/journal/family`, `#/journal/titles`
    - `#/kitchen`, `#/play/<id>`, `#/gamenight`, `#/gift`, `#/settings`, `#/festival`
  - **`comfort.spec.ts`, High contrast.** Press "High contrast" on in a default context. `lowContrastText(page)` is `[]` on `#/`, the pet page, `#/journal/titles`, `#/kitchen`, `#/settings` and `#/festival`.
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/festivals.spec.ts e2e/comfort.spec.ts` and expect PASS. Then run the full `npm test`, `npm run e2e` and `scripts/compat-v010.sh`, and expect all to PASS. If a festival toast makes an older e2e selector ambiguous, scope that selector (for example to the screen's `main`) and don't change the toast.
- [ ] **Step 4: Check in a browser** with `npm run dev` at 360 px:
  - the Coop card and the bunting in the yard (and lanterns, by setting the clock to a Starry Night week)
  - the Festival screen
  - a festival hat on a baby and an adult
  - each comfort toggle on the Coop, the Pet page, Journal Titles and a Kitchen game
- [ ] **Step 5: Commit** `test(e2e): festivals and comfort; v0.16.0`
