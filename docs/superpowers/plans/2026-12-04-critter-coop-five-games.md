# Five New Mini-Games Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Dance Off, Visitors, Copy Me, Burrow Bop and Rock Stack to the Play screen, and release them as v0.4.0.

**Architecture:** The new games go in an append-only `EXTRA_GAMES` table (ids 4–8), kept apart from the frozen `GAMES`.
Each game is a pure seeded core in `src/core/games/` plus a Preact view in `src/ui/games/`. Each one plugs into the
existing `GameShell` and `finishGame` reward path.

**Tech Stack:** Preact + signals, TypeScript, Vitest + @testing-library/preact, Playwright, and text sprites built by
`npm run sprites`.

**Spec:** `docs/superpowers/specs/2026-12-04-critter-coop-five-games-design.md`

## Global Constraints

- Never edit the `GAMES` rows, `CONTENT_TABLES`, `src/core/generate.ts`, `src/core/sharecode.ts`, `src/store/backup.ts`,
  `SAVE_SCHEMA`, `src/data/league.ts` or any fixture file.
- The new game ids are exactly 4 `dance`, 5 `visitors`, 6 `copy`, 7 `bop` and 8 `stack`. Names: Dance Off, Visitors,
  Copy Me, Burrow Bop, Rock Stack. Stats: charm, charm, wits, speed, brawn.
- Art frames are only appended to games.txt, the `GameSprite` list and the build-sprites frame list, never reordered.
  Run `npm run sprites` after an art change and commit `public/sprites/games.png`.
- Works offline, with no network calls. Keyboard and touch both work, `reducedMotion` is honoured, and there's one
  polite live region per game. It never announces every frame.
- No button-mashing mechanics.
- Gates for each task: `npx tsc --noEmit`, plus `npx vitest run` on the touched tests. The whole suite runs at the end
  of each game task.
- Copy is plain, friendly and short, matching the existing blurbs and hints.
- Commit trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`.

## Review Focus

- **Pausing mid-game:** while `running` is false, a game must not advance time or accept input. On resume it continues
  where it was, and neither the timer nor the sequence jumps.
- **A pet giving up early:** `giveUp` ends the game at `endAt` with `gaveUp: true`, even mid-sequence or mid-drop. Each
  core test covers it.
- **Input after `done`:** taps or keys after the end are ignored, and `onEnd` fires exactly once.
- **A long frame** (a backgrounded tab): dt goes through `clampDt`/`slices`, so nothing skips a scoring window or
  tunnels through.
- **Keyboard-only play to the end:** every game can be scored and finished without a pointer. The view tests drive it
  with keys.

---

### Task 1: The registry and the picker for extra games

**Files:**
- Modify: `src/data/games.ts`, `src/data/index.ts`, `src/ui/playText.ts`, `src/ui/screens/PlayScreen.tsx`
- Test: `src/data/play.test.ts`, `src/ui/screens/PlayScreen.test.tsx`

**Interfaces:**
- Produces:
  - `EXTRA_GAMES: readonly SimpleDef[]` (empty in this task; each later task appends its row);
  - `PLAY_GAMES: readonly SimpleDef[] = [...GAMES, ...EXTRA_GAMES]`;
  - both exported from `src/data/index.ts`;
  - `gameName(game)` looks names up in `PLAY_GAMES`;
  - the Picker maps over `PLAY_GAMES`.
- The favourite badge shows only when `GAMES.some(g => g.id === info.id)` and the id equals `favGame`.

- [ ] **Step 1:** add tests:
  - in play.test.ts, `PLAY_GAMES` starts with the 3 frozen rows; ids are unique across `PLAY_GAMES`; every
    `EXTRA_GAMES` id is ≥ 4; and every `PLAY_GAMES` key has `GAME_INFO`, `GAME_TUNING` and `CONTROL_HINTS` entries;
  - in PlayScreen.test.tsx, one "Play …" button per `PLAY_GAMES` row.
- [ ] **Step 2:** implement. Run `npx tsc --noEmit && npx vitest run src/data src/ui/screens/PlayScreen.test.tsx`, and
  expect a pass.
- [ ] **Step 3:** commit `feat: extra-games registry for the Play screen`.

### Tasks 2–6: one game each

Each game task follows the same steps. Only the game's own details differ, and they're listed below.

**Files (per game `<k>`/`<Name>`):**
- Create: `src/core/games/<name>.ts`, `src/core/games/<name>.test.ts`, `src/ui/games/<Name>Game.tsx` and
  `src/ui/games/<Name>Game.test.tsx`
- Modify: `src/data/games.ts` (append the `EXTRA_GAMES` row, extend `GameKey` and `GAME_INFO` with blurb and stat),
  `src/data/tuning.ts` (`GAME_TUNING[k]` and `<NAME>_RULES`), `src/data/index.ts` (export the rules),
  `src/ui/games/GameShell.tsx` (`CONTROL_HINTS[k]`), `src/ui/screens/PlayScreen.tsx` (`VIEWS[k]`, `ICONS[k]`),
  `src/ui/games/keys.ts` (if new keys are needed), `src/ui/theme.css` (if a DOM view)
- Art if needed: `art/sprites/games.txt`, `src/render/gameArt.ts` and `scripts/build-sprites.mjs` (append only), then
  `npm run sprites`

**Interfaces:**
- Consumes:
  - `GameViewProps` from `src/ui/games/GameShell.tsx`;
  - `clampDt`, `slices`, `endState` and `lerp` from `src/core/games/common.ts`;
  - `createRng(seed)` from `src/core/rng.ts`;
  - `useGameLoop` and `useGameKeys` from `src/ui/games/useGameLoop.ts`;
  - `PixelCanvas`, `drawGameSprite`, and `drawPet`/`drawPetStill`/`spriteSize` (see `HopGame.tsx` and `MatchGame.tsx`
    as the reference views).
- Produces:
  - `new<Name>(seed: number, giveUp: number | null): <Name>State`;
  - `step<Name>(s, dtMs, input?) => <Name>State` and/or an input function (`<verb><Name>(s, arg) => { state, event }`);
  - `<name>Score(s) => number` (or a `score` field);
  - the state always has `t`, `endAt`, `done` and `gaveUp`.

- [ ] **Step 1: core tests.**
  - The same seed gives the same layout or sequence.
  - Correct play scores and wrong play doesn't.
  - The game ends at `durationMs` and at an earlier `giveUp`, with `gaveUp: true`.
  - Input after `done` is ignored.
  - A huge dt is clamped.
  - A scripted perfect or good run reaches tier 1 of the tuning.
- [ ] **Step 2:** run them and expect a failure (no module). Write the core, then run them again and expect a pass.
- [ ] **Step 3: view test.**
  - It renders inside the props.
  - Keys drive a scoring action.
  - With `running=false`, input is ignored.
  - It reaches `onEnd` once, using fake timers / `vi.advanceTimersByTime` as `useGameLoop.test.tsx` does.
- [ ] **Step 4:** write the view, the art and the registrations. Run `npx tsc --noEmit && npx vitest run`, and expect
  all tests to pass.
- [ ] **Step 5:** commit `feat: <Name> mini-game`.

#### Task 2: Dance Off (`dance`, id 4, charm)

- **Chart:**
  - generated from the seed: notes in lanes 0–2 at times from ~1.2 s up to `durationMs − 1.5 s`;
  - the gap shrinks from about 900 ms to 450 ms;
  - no two notes share a time.
  - A note falls from the top to the hit line over `fallMs` (about 1600 ms).
- **Input:** `hitLane(s, lane)` judges the nearest unjudged note in that lane:
  - within ±80 ms of its time: "great", 3 points;
  - within ±160 ms: "good", 1 point;
  - otherwise a stray press, which scores nothing and isn't penalised.
  - A note unjudged 160 ms past its time is a miss.
- **Streak:** the live region announces "Great", "Good" or "Miss" (rate-limited to the latest).
- **Scoring:** the score is the sum of points. Duration is 30 s.
- **Tiers:** set from the note count. About 40% of the maximum for tier 1, and about 75% for tier 2.
- **Keys:** ← ↓ → and A S D. Touch: three lane buttons under the canvas, which also serve as the pointer targets.
- **Art:** append a `note` frame.

#### Task 3: Visitors (`visitors`, id 5, charm)

- **Turns:** each visitor wants one of the 6 snacks (the `SNACK_FACES` and Match face sprites). It's offered 3
  choices, and exactly one of them matches.
- **Patience:** starts at about 4 s and shrinks to about 2 s across the game.
- **Choosing:**
  - right answer: +2 points, plus 1 bonus if picked within the first half of the patience;
  - wrong answer or timeout: no points, and the visitor leaves;
  - the next visitor comes after about 400 ms.
- **Wording:** the live region says "A visitor wants Honey. Choices: Berry, Honey, Cake.", then "Yum!" or "Oh no".
- **Duration:** 40 s. Tiers from about 15 visitors served.
- **Input:** three choice buttons, also keys 1 2 3. Draw the visitor with a new `visitor` frame, and the thought
  bubble showing the wanted snack sprite.
- **Pick:** `pickVisitor(s, choice)` returns `{state, event: 'yum'|'oops'|'ignored'}`.

#### Task 4: Copy Me (`copy`, id 6, wits)

- **Sequence:** 4 pads (Leaf, Sky, Sun, Rose, with distinct colours and labels), 1 to 4.
- **Rounds:**
  - Round 1 shows 1 step, and each round appends one seeded step.
  - During the show phase, input is ignored. Each step lights for about 500 ms, with a 150 ms gap, sped up slightly
    with length.
  - Then the player repeats the sequence.
- **Scoring:** each correct press is +1, and a completed round adds a bonus equal to its length.
- **Mistakes:** a wrong press is a mistake. The same round is replayed. After 3 mistakes the game is over.
- **Duration:** 60 s. Tiers set so that finishing about round 5 reaches tier 1, and about round 8 reaches tier 2.
- **View:** real buttons in a 2×2 grid, with keys 1–4 and the arrows (↑ Leaf, → Sky, ↓ Sun, ← Rose).
- **Live region:**
  - announces "Watch", then each lit pad's name, then "Your turn";
  - in reduced motion the lit pad is still shown, by its style;
  - the live region names each step, so it can be played without sight.
- **Press:** `pressPad(s, pad)` returns `{state, event: 'right'|'round'|'wrong'|'over'|'ignored'}`.

#### Task 5: Burrow Bop (`bop`, id 7, speed)

- **Holes:** 6 holes in a 2×3 grid.
- **Pop-ups:**
  - a seeded schedule of pop-ups, each `{hole, at, upMs, kind: 'mole'|'bee'}`;
  - `upMs` shrinks from about 1100 to 600;
  - the gaps shrink, and up to 2 can be up at once;
  - bees are about 20%, starting from 8 s;
  - two pop-ups never overlap in the same hole.
- **Bopping:**
  - `bopHole(s, hole)` on a mole that's up: +1, and it ducks;
  - on a bee: −2, floored at 0;
  - on an empty hole: nothing.
- **Duration:** 30 s. Tiers from the expected mole count, about 45% and 75%.
- **View:** six real buttons over the hole art. A button's label names what's up ("Hole 2, mole"). The live region
  announces new pop-ups, kept short, for example "Mole in 2".
- **Keys:** Q W E (top row), A S D (bottom row), and 1–6.
- **Art:** append `mole`, `bee` and `hole` frames.

#### Task 6: Rock Stack (`stack`, id 8, brawn)

- **Field:** the field is 120 px wide. The base is 48 px wide.
- **Swinging:** each rock enters with the current width and swings left and right at a speed rising per rock.
- **Dropping:** `dropRock(s)` lands it on the top of the stack:
  - the overlap becomes the new top width, and the overhang falls away;
  - no overlap means a miss, and the game is done (`gaveUp: false`);
  - an overlap within 2 px is "perfect", snapping to the full previous width with +1 bonus.
- **Scoring:** each rock landed is +1.
- **Camera:** the view scrolls up so the top stays visible.
- **Duration:** 45 s. Tiers at about 8 and 15 rocks.
- **Wording:** the live region says "Rock 4 landed, 30 wide", "Perfect!" or "Missed".
- **Input:** Space, ↓ or Enter, or a tap on the canvas. Draw the rocks as filled rounded bars in rock colours, or as
  tiled `rock` sprites; that's the builder's call. In reduced motion the swing is still shown, since it's the game,
  but without shake.

### Task 7: e2e, version and release

**Files:**
- Modify: `e2e/minigames.spec.ts` (add a test) and `package.json` (version `0.4.0`)

- [ ] **Step 1:** add an e2e test.
  - Offline, open the picker. Expect 8 "Play …" buttons.
  - Play Copy Me with the keyboard. Read each step from the live region and repeat it with digit keys for 2 rounds,
    then Quit.
  - Start Dance Off and see that its canvas and lane buttons render.
- [ ] **Step 2:** run `npx vitest run && npm run build && npx playwright test` and expect everything to pass.
- [ ] **Step 3:** bump to 0.4.0 and commit `feat: five new mini-games, v0.4.0`.
- [ ] **Step 4:** release.
  - Branch PR into `next`, then a PR from `next` into `main`.
  - Watch the deploy, checking its headSha. Grep the live `assets/index-*.js` for `0.4.0` and `Burrow Bop`.
  - Then run `gh release create v0.4.0`.
