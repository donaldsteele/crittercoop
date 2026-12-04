# Critter Coop: five new mini-games — design

Status: approved by the owner, 2026-12-04 ("go ahead build and release").

## 1. Why

There are three mini-games: Snack Catch (Speed), Hop (Brawn) and Match (Wits). Charm has no game, and three games get
repetitive. The owner asked for five new ones, built and released (v0.4.0).

## 2. Goals, non-goals, anti-goals

**Goals:** five new games, all on the Play screen next to the existing three, so every stat has two games:

| id | key | Name | Stat | Play |
|---|---|---|---|---|
| 4 | `dance` | Dance Off | charm | Notes fall down 3 lanes. Tap a lane (or press ← ↓ →, or A S D) when its note crosses the line. |
| 5 | `visitors` | Visitors | charm | A visitor shows the snack it wants. Tap the matching one of 3 snacks (or press 1 2 3) before its patience runs out. |
| 6 | `copy` | Copy Me | wits | The pet lights a growing sequence on 4 coloured pads. Repeat it (tap, or press 1–4 or the arrow keys). |
| 7 | `bop` | Burrow Bop | speed | Moles pop out of 6 holes. Tap them before they duck (keys: Q W E / A S D for the 2×3 grid). Bees also pop up; tapping one costs points. |
| 8 | `stack` | Rock Stack | brawn | A rock swings side to side above the pile. Tap (or press Space) to drop it. Overhang is trimmed off, the next rock is that wide, and a miss ends the game. |

- The rewards are those of the existing games: `finishGame`, tiers from `GAME_TUNING`, Fun, energy, hunger, the
  shared daily training limit, give-up traits, and Pause, Quit and the result card from `GameShell`.
- Offline, with no network calls, keyboard and touch both work, and reduced motion is respected.
- A screen reader can play every game: a polite live region announces what matters (the note or lane, the wanted snack,
  the sequence step, the moles, the rock landing). It never announces every frame.
- Turn-based or timing games only: no button-mashing.

**Non-goals:** new reward rules, high-score tables, sound beyond the existing `sfx` names, and new pet animations.

**Anti-goals** (failure even if it works):
- Any change to the frozen `GAMES` table, `favGame` generation, share code v1, `SAVE_SCHEMA = 1` or the fixtures.
  `GAMES` feeds pet generation (`rng.pick(GAMES)`), share-code validation and the v0.1.0 backup check, so adding rows
  would change newly generated pets and make old apps reject shared pets.
- A game that can't be finished, or scored, with a keyboard alone.

## 3. Constraints and decisions

- **Registry:** the new games live in a new append-only table, `EXTRA_GAMES` (ids 4–8, `SimpleDef` rows), in
  `src/data/games.ts`. It is not in `GAMES` or `CONTENT_TABLES.games`. A new `PLAY_GAMES = [...GAMES, ...EXTRA_GAMES]`
  drives the picker and `gameName`. `GameKey`, `GAME_INFO`, `GAME_TUNING`, `CONTROL_HINTS`, the views and the icons
  are extended for the new keys. `gameKeyOf` already resolves any id in `GAME_INFO`.
- **Favourites:** a pet's favourite stays one of games 1–3. The new games never show "Favourite" and give no favourite
  bonus. That follows from the code once `favGame` can't be 4–8.
- **Shape of each game** (the same as Hop, Match and Snack Catch):
  - `src/core/games/<name>.ts`: a pure, seeded state machine with `new<Name>(seed, giveUp)`, a step or act function
    that takes dt and input, a score, and `done`/`gaveUp` through `endState`. It is unit-tested and deterministic from
    the seed.
  - Its tuning (`durationMs`, `tiers`) goes in `GAME_TUNING`, and its rules in a `<NAME>_RULES` const in `tuning.ts`.
  - `src/ui/games/<Name>Game.tsx`: the view, which is a canvas (`PixelCanvas`) or real buttons (like Match), using
    `useGameLoop`/`useGameKeys`.
- **Art:** new 16×16 frames are appended to `art/sprites/games.txt`, the `GameSprite` type, `GAME_SPRITES` and the
  `games` frame list in `scripts/build-sprites.mjs`, then rebuilt with `npm run sprites`. Existing frames are never
  reordered. The Match faces stay cells 0–5. Needed frames: `note`, `mole`, `bee`, plus one icon each where an
  existing frame doesn't fit. Builder's call: Copy Me's pads can be styled buttons, and Rock Stack reuses `rock`.
- **Tiers:** each game's `tiers` are set so a decent adult player reaches tier 1 easily and tier 2 with effort. That
  matches the existing games, where tier 1 is about half of a good run.

## 4. Approaches considered

- **A. Extend GAMES:** simplest, but it breaks frozen generation and share codes. Rejected.
- **B. A separate EXTRA_GAMES table (chosen):** it keeps every frozen format. The cost is that new games can't be
  favourites.
- **C. One generic game engine:** less code, but the games differ too much. Rejected.

## 5. Left to the builder

Exact rules numbers, art, layout, copy polish and live-region wording, within the shapes above. Each game's ruling goes
in its `<NAME>_RULES` comment.

## 6. Testing

- Unit tests for each core: determinism from the seed, scoring, the end rule, the give-up path, and ignored input after
  `done`.
- A view test for each game: it renders, keys drive it, and it ends by calling `onEnd`.
- A data test: `GAMES` is unchanged, `EXTRA_GAMES` ids are 4–8 and don't collide, and every key has info, tuning,
  hints and an icon.
- `PlayScreen` lists 8 games, and only games 1–3 can be marked Favourite.
- e2e: offline, play one new game (Copy Me, keyboard) to its result card.
- Everything existing still passes, the build is clean and the frozen files are untouched.
