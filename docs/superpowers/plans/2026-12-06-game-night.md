# Game night (v0.12.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pass-and-play tournament for 2 to 8 friends' pets on one phone, with a trophy code each player scans home, plus two-player Match, Copy Me and Burrow Bop.

**Architecture:** Pure core modules first: two new share-code kinds, a two-human spar layer over the frozen sim v1, a bracket model, a trophy op, and two-player game states that reuse the single-player game cores. The UI then adds a Game night hub, the friend's join screen, the host's tournament flow and the two-player game screens. A tournament in progress lives in its own localStorage key, outside the save.

**Tech Stack:** TypeScript, Preact + signals, Vite, vitest, Playwright (production build on port 4173).

**Spec:** `docs/superpowers/specs/2026-12-06-critter-coop-game-night-design.md`

## Global Constraints

- Share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every existing file in `tests/fixtures/`, the league table and existing content rows never change. New code kinds and save fields are added only.
- New save fields are optional and validated; add a frozen `tests/fixtures/save.m12.json` built from the frozen `save.m11.json` on disk (never from live code output alone).
- Older versions meeting the new code kinds must report `'newer-version'`, never crash or misread.
- `navigate()` for navigation, never `location.hash`.
- No network calls; `npm run build` (which runs `scripts/check-dist.mjs`) must pass.
- Tournament spars and two-player games cost nothing and earn nothing: no needs, tiredness, spar record, ribbons, League, medals, best scores or daily goals.
- No hints in tournament spars.
- Copy: "Champion of Game night", "Show this to the host", "Everyone, scan this with your own phone", "None of your pets played in this Game night.", "Already recorded".
- Release needs the owner's go-ahead; this plan ends at a PR.

## Review Focus

1. **A Game night code pasted into Adopt or Spar a friend** on v0.12.0 must say what it is ("That's a Game night code. Open Game night to use it."), not "needs a newer version". Pinned in Task 1 (`'game-night'` decode error) and Task 6 (text).
2. **The host scans the same pet twice, or a spar or adoption code**: refused with a clear message, nothing added. Pinned in Task 3 and Task 6.
3. **The app is closed after player one picked but before player two did**: on resume the same player two prompt appears, player one's pick is kept and not shown. Pinned in Task 3 (storage round-trip with picks).
4. **A trophy is scanned on a phone whose pet has since been released or moved**: pets no longer in the coop are skipped, the rest are recorded, nothing crashes. Pinned in Task 4.
5. **Burrow Bop with both players tapping at the same moment**: both taps register (pointer events, multi-touch), not only the first. Pinned in Task 7.

---

### Task 1: Entry and trophy codes

**Files:**
- Modify: `src/core/sharecode.ts`
- Modify: `src/ui/sparText.ts` and the adopt text helper that renders `DecodeError` (add `'game-night'` wording)
- Test: `src/core/sharecode.gamenight.test.ts`
- Create: `tests/fixtures/sharecodes.m12.json` (frozen)
- Create: `tests/compat/v010-reads-m12.compat.ts` (pattern: `tests/compat/v010-reads-m5.compat.ts`)

**Interfaces:**
- Produces:
  - `export interface EntryPayload { pet: Pet; senderCoopId: CoopId; senderCoopName: string; nonce: number }`
  - `export type Placing = 1 | 2 | 3 | 4` (named Placing because `Place` is already the coop|meadow type) (1 champion, 2 runner-up, 3 semi-final, 4 quarter-final)
  - `export interface TrophyPayload { nightId: number; at: number; size: number; championName: string; championCoopName: string; results: { coopId: CoopId; petId: PetId; place: Placing }[] }`
  - `encodeEntryCode(p: EntryPayload): string`, `encodeTrophyCode(p: TrophyPayload): string`
  - `decodeGameNightCode(code: string): { ok: true; kind: 'entry'; payload: EntryPayload } | { ok: true; kind: 'trophy'; payload: TrophyPayload } | { ok: false; error: DecodeError | 'not-game-night' }`
  - `DecodeError` gains `'game-night'`: `decodeShareCode` and `decodeAnyCode` return it for kinds 3 and 4.
  - `joinUrl(code)` → `https://crittercoop.com/#/join/<code>`, `trophyUrl(code)` → `https://crittercoop.com/#/trophy/<code>`; `LinkRoute` gains `'join' | 'trophy'` in `extractLink`.

Byte layouts (inside share-code v1 framing: version byte 1, kind byte, …, reserved u16 = 0, CRC16):
- **Entry, kind 3:** `writeBody(w, 3, pet, coopId, coopName)` then nonce u32.
- **Trophy, kind 4:** version, kind, nightId u32, at u32 (minutes since `EPOCH_MS`), size u8 (2..8), championName (`writeName`, `PET_NAME_MAX`, required), championCoopName (`COOP_NAME_MAX`, required), then `size` results of petId (6 bytes) + coopId (4 bytes) + place u8 (1..4). Exactly one result has place 1.

- [ ] **Step 1: Write the failing tests**

```ts
test('entry code round-trips pet, coop and nonce', () => {
  const code = encodeEntryCode({ pet, senderCoopId: 'a1b2c3d4', senderCoopName: 'Willow barn', nonce: 123456 });
  const d = decodeGameNightCode(code);
  expect(d).toMatchObject({ ok: true, kind: 'entry', payload: { senderCoopId: 'a1b2c3d4', nonce: 123456 } });
  expect(d.ok && d.kind === 'entry' && d.payload.pet.name).toBe(pet.name);
});
test('trophy code round-trips 8 results', () => { /* size 8, places 1,2,3,3,4,4,4,4; expect deep equal after decode */ });
test('trophy with no champion or two champions is corrupt', () => { /* encode throws */ });
test('adopt and spar decoders say game-night for kinds 3 and 4', () => {
  expect(decodeShareCode(entryCode)).toEqual({ ok: false, error: 'game-night' });
  expect(decodeAnyCode(trophyCode)).toEqual({ ok: false, error: 'game-night' });
});
test('decodeGameNightCode refuses copy, egg and spar codes', () => {
  expect(decodeGameNightCode(sparCode)).toEqual({ ok: false, error: 'not-game-night' });
});
test('frozen m12 fixtures still decode', () => { /* every code in sharecodes.m12.json decodes to its recorded payload */ });
test('every older fixture decodes exactly as before', () => { /* sharecodes.v1/m2/m4/m5 and spar.* unchanged */ });
```

- [ ] **Step 2: Run** `npx vitest run src/core/sharecode.gamenight.test.ts` — expect FAIL (functions not defined).
- [ ] **Step 3: Implement** in `src/core/sharecode.ts`. Change `parse(bytes, allowSpar)` to take the set of kinds the caller accepts. Kinds 3 and 4 read through their own branches. Unknown kinds above 4 stay `Newer`.
- [ ] **Step 4: Write `tests/fixtures/sharecodes.m12.json`** with one entry code and one trophy code (3 entrants). Generate it once with a throwaway script, commit it, and never regenerate it.
- [ ] **Step 5: Write the compat test:** v0.1.0's decoder reports `'newer-version'` for both fixture codes.
- [ ] **Step 6: Add `'game-night'` wording** where `DecodeError` is turned into text: "That's a Game night code. Open Game night to use it."
- [ ] **Step 7: Run** `npx vitest run` and the compat suite. Expect all PASS.
- [ ] **Step 8: Commit** `feat(core): entry and trophy share-code kinds`

### Task 2: Two-human spar over sim v1

**Files:**
- Create: `src/core/duoSpar.ts`
- Test: `src/core/duoSpar.test.ts`

**Interfaces:**
- Consumes: `simulateSpar`, `sideOf` from `src/core/spar.ts`; `normalised` from `src/core/sparOps.ts`; `Move`, `Plan`, `SparPayload`.
- Produces:
  - `export interface DuoSpar { x: SparPayload; y: SparPayload; picks: [Move[], Move[]] }`
  - `startDuo(x: SparPayload, y: SparPayload): DuoSpar` (normalised)
  - `firstPicker(round: 1 | 2 | 3): 0 | 1` → round 1: 0, round 2: 1, round 3: 0
  - `turnOf(d: DuoSpar): { round: 1 | 2 | 3; side: 0 | 1 } | null` (null after both have 3 picks)
  - `pickDuo(d: DuoSpar, side: 0 | 1, move: Move): DuoSpar` (throws if it isn't that side's turn)
  - `duoResult(d: DuoSpar): SparResult` (both plans padded with `'guard'`)
  - `duoRoundBeats(d: DuoSpar, round: 1 | 2 | 3): SparBeat[]` (throws if the round isn't complete)
  - `duoScore(d: DuoSpar): [number, number]` (points for x and y over the completed rounds)
  - `duoWinner(d: DuoSpar): 0 | 1` (throws before 3 complete rounds)
- Duo payloads are made with `plan: ['guard','guard','guard']`, `simVersion: 1`, `replyTo: 0` and the entrant's nonce.

- [ ] **Step 1: Write the failing tests**

```ts
test('prefix property holds with both sides padded', () => {
  // For 200 seeded random pairs of payloads and all 27×27 full plans:
  // for k in 1..3, simulateSpar(x with plan padded after k, y padded after k).log rounds ≤ k
  // equal simulateSpar(x full, y full).log rounds ≤ k, and rounds[0..k-1] are equal.
});
test('turn order alternates first picker: 0,1 then 1,0 then 0,1', () => { /* turnOf sequence over 6 picks */ });
test('picking out of turn throws', () => {});
test('duoWinner matches simulateSpar on the full plans, mapped to x/y via sideOf', () => {});
test('duoScore after round 1 equals round 1 points only', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/duoSpar.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** `src/core/duoSpar.ts`. If the prefix-property test fails on real data, **stop and report to the controller**. The spec's fallback (each player locks all three moves first) needs the owner.
- [ ] **Step 4: Run** the tests — expect PASS.
- [ ] **Step 5: Commit** `feat(core): two-human spar layer over sim v1`

### Task 3: Tournament model and its storage

**Files:**
- Create: `src/core/tournament.ts`
- Create: `src/store/tournament.ts`
- Test: `src/core/tournament.test.ts`, `src/store/tournament.test.ts`

**Interfaces:**
- Consumes: Task 1 (`decodeGameNightCode`, `EntryPayload`, `TrophyPayload`, `Placing`); Task 2 (`DuoSpar` functions); `createRng`.
- Produces:
  - `export interface Entrant { code: string; coopId: CoopId; petId: PetId; name: string; coopName: string; own: boolean }`. `code` is always an entry code; the host's own pets are encoded with `encodeEntryCode` too.
  - `export interface Tournament { v: 1; nightId: number; createdAt: number; entrants: Entrant[]; rounds: (number | null)[][]; current: { round: number; match: number; picks: [Move[], Move[]] } | null; winners: (number | null)[][] }`. `rounds[r]` lists entrant indexes per slot; `null` is an empty bye slot. `winners[r][m]` is the entrant index that won match m of round r.
  - `export type AddRefusal = 'full' | 'duplicate' | 'started'`
  - `newTournament(nightId: number, createdAt: number): Tournament`
  - `addEntrant(t: Tournament, code: string, own: boolean): { ok: true; t: Tournament } | { ok: false; reason: AddRefusal | 'not-entry' | DecodeError }`
  - `removeEntrant(t: Tournament, index: number): Tournament` (before start only)
  - `startBracket(t: Tournament, seed: number): Tournament`. Needs 2 to 8 entrants. Shuffle with `createRng(seed)`, size P = next power of two ≥ n, and give the P − n byes to round-one matches so no match has two byes. Bye winners are filled in at once.
  - `nextMatch(t: Tournament): { round: number; match: number; a: number; b: number } | null`
  - `duoFor(t: Tournament, round: number, match: number): DuoSpar`, built from both entrants' decoded entry codes and the stored picks
  - `savePick(t: Tournament, side: 0 | 1, move: Move): Tournament` (delegates turn checks to `pickDuo`)
  - `finishMatch(t: Tournament): Tournament` (records `duoWinner`, advances, clears `current`)
  - `champion(t: Tournament): number | null`
  - `placings(t: Tournament): Placing[]` per entrant. With R = number of rounds, losing in round r (1-based) gives place `min(4, R − r + 2)`, and the champion gets 1.
  - `tournamentTrophy(t: Tournament, at: number): TrophyPayload`
  - Store: `loadTournament(now: number): { t: Tournament; stale: boolean } | null` (stale when `now − createdAt > 24h`; invalid JSON or shape gives null), `saveTournament(t: Tournament): void`, `clearTournament(): void`. Key `crittercoop.gamenight.v1`.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([2,3,4,5,6,7,8])('bracket of %i: every entrant plays until out, one champion', (n) => { /* play random picks to the end */ });
test('3 entrants: one bye, the bye pet is in the final, the round-one loser places 3', () => {});
test('8 entrants: places are 1, 2, 3, 3, 4, 4, 4, 4', () => {});
test('the same pet twice is refused as duplicate', () => {});
test('a 9th entrant is refused as full', () => {});
test('a spar or adoption code is refused as not-entry', () => {});
test('adding after start is refused', () => {});
test('trophy lists every entrant with its place and names the champion', () => {});
// store
test('round-trips a tournament mid-match with one side picked', () => { /* save, load: current.picks identical */ });
test('older than 24h loads as stale', () => {});
test('garbage in the key loads as null', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/tournament.test.ts src/store/tournament.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(core): Game night bracket and saved tournament`

### Task 4: What a pet keeps, and recording a trophy

**Files:**
- Modify: `src/core/types.ts` (`PetLife.gameNight`)
- Modify: `src/store/save.ts` (`isLife` validates it)
- Create: `src/core/gameNightOps.ts`
- Test: `src/core/gameNightOps.test.ts`, `src/store/save.test.ts` (m12 case)
- Create: `tests/fixtures/save.m12.json` (frozen: `save.m11.json` plus one pet with `gameNight`)

**Interfaces:**
- Consumes: Task 1 `TrophyPayload`; `readiness` from `src/core/needs.ts`.
- Produces:
  - `PetLife.gameNight?: { played: number; trophies: number; best: number; nights: number[] }` (best 1..4; nights ≤ 50, newest last)
  - `export type JoinRefusal = ActivityRefusal`
  - `canJoin(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: JoinRefusal }`. It is `readiness(entry, now, 0)`, so energy never blocks, but asleep, away, in the Meadow and ran away do.
  - `recordGameNight(coop: CoopState, t: TrophyPayload): OpResult<{ recorded: { petId: PetId; place: Placing }[]; already: number }>`. Results whose coopId isn't this coop's, or whose pet is no longer in `coop.pets`, are skipped. If no result matches a pet in this coop, it returns `{ ok: false, error: 'none-played' }`. If every matching pet already has `nightId`, it returns ok with `recorded: []` and `already > 0`.

- [ ] **Step 1: Write the failing tests**

```ts
test('records champion: played 1, trophies 1, best 1, nights [id]', () => {});
test('runner-up: trophies stay 0, best 2', () => {});
test('same night twice: already 1, nothing changes', () => {});
test('other coop only: none-played', () => {});
test('a listed pet no longer in the coop is skipped, the rest recorded', () => {});
test('nights keeps the newest 50', () => {});
test('canJoin: tired pet ok; asleep, away, meadow, ran-away refused', () => {});
// save.test.ts
test('save.m12.json loads, and gameNight survives a save round-trip', () => {});
test('a bad gameNight (best 7, nights not numbers) fails validation', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/gameNightOps.test.ts src/store/save.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** Build `save.m12.json` by copying `save.m11.json` and adding `gameNight` to one pet by hand.
- [ ] **Step 4: Run** `npx vitest run`, all tests — expect PASS.
- [ ] **Step 5: Commit** `feat(core): pets keep Game night results`

### Task 5: Two-player game states

**Files:**
- Create: `src/core/games/duo.ts`
- Test: `src/core/games/duo.test.ts`

**Interfaces:**
- Consumes: `newMatch`, `flipCard`, `stepMatch` (match.ts); `copySequence`, `litMs`, `gapMs` (copy.ts); `newBop`, `stepBop`, `bopHole` (bop.ts).
- Produces:
  - **Match:** `DuoMatch { m: MatchState; turn: 0 | 1; pairs: [number, number] }`. `newDuoMatch(seed)` sets `m.endAt = Infinity` (no timer). `duoFlip(d, i)`: a pair adds to `pairs[turn]` and keeps the turn; a miss passes the turn once the cards turn down. `stepDuoMatch(d, dt)`. `duoMatchWinner(d): 0 | 1 | 'draw' | null` (null until all pairs are found).
  - **Copy Me:** `DuoCopy { seq: number[]; turn: 0 | 1; phase: 'show' | 'repeat' | 'add' | 'over'; phaseAt: number; t: number; pos: number; loser: 0 | 1 | null }`. `newDuoCopy()` starts with turn 0 in phase `'add'` and an empty seq. `stepDuoCopy(d, dt)` runs the show phase using `litMs(seq.length)` and `gapMs(seq.length)`, then goes to `'repeat'` (or `'add'` if seq is empty). `duoPad(d, pad): { d: DuoCopy; event: 'right' | 'added' | 'wrong' | 'ignored' }`: in `'repeat'` a wrong pad sets `loser = turn` and phase `'over'`; finishing the repeat goes to `'add'`; a pad in `'add'` appends, passes the turn and goes to `'show'`. `litDuoPad(d): number | null`.
  - **Burrow Bop:** `DuoBop { a: BopState; b: BopState }`. `newDuoBop(seed)` makes both with the same seed and `giveUp` null. `stepDuoBop(d, dt)` steps both. `duoBopHole(d, side: 0 | 1, hole)`. `duoBopWinner(d): 0 | 1 | 'draw' | null`.

- [ ] **Step 1: Write the failing tests**

```ts
test('match: a pair keeps the turn and scores for that player', () => {});
test('match: a miss passes the turn after the cards turn down', () => {});
test('match: equal pairs at the end is a draw; no timer ends it', () => {});
test('copy: player 0 adds, player 1 sees it shown, repeats it, adds one', () => {});
test('copy: a wrong pad in repeat makes that player the loser', () => {});
test('copy: pads during show are ignored', () => {});
test('bop: both halves get identical schedules', () => { expect(d.a.schedule).toEqual(d.b.schedule); });
test('bop: a hit on one side does not change the other', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/games/duo.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(core): two-player Match, Copy Me and Burrow Bop states`

### Task 6: Game night screens: hub, join, host, match, champion, trophy

**Files:**
- Modify: `src/ui/router.ts` (+ `router.test.ts`), `src/ui/App.tsx`, `src/ui/screens/CoopScreen.tsx`, `src/ui/screens/PetScreen.tsx`
- Create: `src/ui/gameNightText.ts` (+ test)
- Create: `src/ui/screens/GameNightScreen.tsx` (hub), `src/ui/screens/JoinGameNightScreen.tsx`, `src/ui/screens/HostGameNightScreen.tsx`, `src/ui/screens/TrophyScreen.tsx`
- Create: `src/ui/components/Bracket.tsx`, `src/ui/components/DuoSparView.tsx`
- Modify: extract `FriendCodeInput` from `src/ui/screens/SparScreen.tsx` into `src/ui/components/CodeInput.tsx`, so the host and trophy screens reuse scan-or-paste. Spar behaviour stays unchanged.
- Test: a `*.test.tsx` beside each new screen and component

**Interfaces:**
- Consumes: Tasks 1–4.
- Routes:
  - `#/gamenight` → `{ name: 'gameNight' }`
  - `#/gamenight/join` → `gameNightJoin`
  - `#/gamenight/host` → `gameNightHost`
  - `#/gamenight/trophy` → `gameNightTrophy`
  - `#/trophy/<code>` → `{ name: 'trophyCode'; code }`
  - `#/join/<code>` → `{ name: 'joinCode'; code }`, a screen saying "This is a Game night entry. Show it to the host to scan."
  - `#/gamenight/play/<match|copy|bop>` → `{ name: 'duoGame'; game: 'match' | 'copy' | 'bop' }` (screen in Task 7)
- Entry point (ruling: the spec says the Play screen, but `#/play/<id>` is one pet's play page): a **Game night** head button on the Coop screen, beside Journal and Kitchen. The new routes are not added to `SITTER_OK`, so the sitter screen covers them as it does other activities.

Behaviour:
- **Hub:** three buttons: Host a tournament, Join game night, Two-player games, and a fourth, "Scan a trophy". If a saved tournament exists, Host shows "Resume tournament"; a stale one asks "Resume or start over".
- **Join:** lists pets. Ones that `canJoin` refuses are disabled with `refusalText`. Picking one shows `QrCode` of `joinUrl(encodeEntryCode(...))` with a fresh random nonce, the pet still, and "Show this to the host".
- **Host setup:** `CodeInput` to scan or paste, "Add one of mine" (pets passing `canJoin`), the list of entrants with remove, Start (enabled at 2 or more). Refusals: duplicate "That pet is already in.", full "The bracket is full (8 pets).", not-entry "That's not a Game night entry. Ask your friend to tap Join game night." Every change is saved with `saveTournament`.
- **Match** (`DuoSparView`): a prompt naming whose player picks, the three moves, then a cover screen "Pass the phone to {name}'s player" with a button "I'm {name}'s player". After both picks, the round's beats play through `SparFight` (with `from` set to the round's first beat). After round 3, the winner banner, then "Next match". Each pick is saved before the cover screen shows.
- **Champion:** the champion still, "Champion of Game night", the `Bracket`, `QrCode` of `trophyUrl(encodeTrophyCode(tournamentTrophy(t, now)))`, and "Everyone, scan this with your own phone". When this screen first shows, `runOp(c => recordGameNight(c, trophy))` runs once for the host's own pets. "End night" calls `clearTournament()` and returns to the hub.
- **Trophy** (scan, or the `trophyCode` route): decode, then `runOp(recordGameNight)`. Show "{name} was Champion of Game night ({size} pets)!" for place 1 and "{name} made the {runner-up|semi-final|quarter-final} at Game night ({size} pets)." otherwise. Show "Already recorded" or "None of your pets played in this Game night." when those apply.
- **Pet page:** when `gameNight` is present, show "Game night champion ×{trophies}" if trophies > 0, else "Played Game night ×{played} · best: {place name}".

- [ ] **Step 1: Write the failing tests:** router parses each route; `gameNightText` gives each line above; host setup shows each refusal text; a resumed tournament with one pick stored shows the second player's prompt and not the first pick; the champion screen records host pets once on remount; the trophy screen shows each of its four outcomes; the pet page line.
- [ ] **Step 2: Run** `npx vitest run src/ui` — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` — expect PASS.
- [ ] **Step 5: Commit** `feat(ui): Game night tournament and trophies`

### Task 7: Two-player game screens

**Files:**
- Create: `src/ui/screens/DuoGameScreen.tsx` (pick two players, then the game, then the result card with Rematch and Back)
- Create: `src/ui/games/DuoMatchView.tsx`, `src/ui/games/DuoCopyView.tsx`, `src/ui/games/DuoBopView.tsx`
- Test: `*.test.tsx` for each

**Interfaces:**
- Consumes: Task 5 states; `useGameLoop` from `src/ui/games/useGameLoop.ts`; the single-player views' art and sfx (import their drawing helpers rather than copying them).
- Players: pick two of the host coop's pets (any pet, no readiness check), and during a saved tournament also its entrants (drawn from their entry codes). Each player is shown with their pet's still and name.
- Nothing is written to the save.

Behaviour:
- **Match:** the current player's name and pet are shown on top, with both pair counts.
- **Copy Me:** a "Watch" label during show, "{name}, repeat it" in repeat, "{name}, add one" in add.
- **Burrow Bop:** two halves; the top half is rotated 180° with CSS. Each half handles `pointerdown` on its own holes (not `click`), so two fingers register at once. Scores sit at each player's edge.
- **Result:** the winner's pet and "{name} wins!", or "It's a draw!". Rematch starts a new seed with the same players.

- [ ] **Step 1: Write the failing tests:** each view drives its state through a full game with simulated input and shows the right winner; Bop: two `pointerdown` events dispatched in the same tick on opposite halves both score; the result card's Rematch resets.
- [ ] **Step 2: Run** `npx vitest run src/ui/games src/ui/screens/DuoGameScreen.test.tsx` — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` — expect PASS.
- [ ] **Step 5: Commit** `feat(ui): two-player Match, Copy Me and Burrow Bop`

### Task 8: End-to-end and release prep

**Files:**
- Create: `e2e/gamenight.spec.ts`
- Modify: `package.json` version `0.12.0`; the roadmap's week 2 status, set to "Built, awaiting release"

- [ ] **Step 1: Write the e2e spec on the production build:**
  - Two browser contexts: the host has a coop with 1 pet and the friend has a coop with 1 pet, set up as in `e2e/helpers.ts`.
  - The friend opens Join game night and the test reads the entry link text.
  - The host pastes it, adds their own pet and starts.
  - Both picks go through for 3 rounds with the cover screen in between.
  - The champion screen shows; the host's pet page shows its result.
  - The friend opens the trophy link and sees its result line. Opening it a second time shows "Already recorded".
- [ ] **Step 2: A second e2e:** two-player Match, played to the end with scripted flips, shows a result card.
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/gamenight.spec.ts` — expect PASS. Then the full `npm test`, `npm run e2e` and the compat suite — expect all PASS.
- [ ] **Step 4: Commit** `test(e2e): Game night` and open the PR into `next`. Stop there: merging and releasing need the owner's go-ahead.
