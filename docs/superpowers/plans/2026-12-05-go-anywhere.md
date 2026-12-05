# Go anywhere (v0.11.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pet sitter mode and moving a coop to a new phone by a loop of QR codes, released as v0.11.0.

**Architecture:** The sitter is one optional coop field read by `tick` (freeze like the Meadow) and `checkRunaways`, with two pure ops and an App-level gate screen. Moving is a pure transfer module in `src/store/transfer.ts` (Base45 + deflate-raw frames over the existing backup text) and two UI flows reusing `QrCode` and `QrScanner`.

**Tech Stack:** Preact + signals, TypeScript, Vitest, Playwright, `qrcode`, `qr-scanner`.

**Spec:** `docs/superpowers/specs/2026-12-05-critter-coop-go-anywhere-design.md`

## Global Constraints

- Frozen, never edit: share code v1, spar sim v1, `SAVE_SCHEMA = 1`, every existing file under `tests/fixtures/`, existing rows of content tables, `src/data/species.ts`, `src/data/league.ts`.
- New save field `CoopState.sitter?: { since: number }` is optional and validated in `migrate`; `readableByV010` is false while it is set.
- A pet must not change at all while the sitter has it: needs, careScore, coopAgeMs, drift, neglect, runaway.
- No network use. Navigation uses `navigate()`, never `location.hash`. Python is blocked; use node.
- Copy: plain words, exactly as the spec gives it where it gives it.
- Transfer format v1 exactly: `CCM1:<z>:<sid>:<i>:<n>:<hash>:<data>`, `z` in `D`/`N`, `sid` 4 chars, `hash` 8 uppercase hex of `hash32(backupText)`, `data` ≤ 600 Base45 chars, alphanumeric QR charset only.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01T1utU1FucsDFW3r7vGHAGX`.

## Review Focus

1. A pet asleep when the sitter starts: it must neither wake nor gain Energy while frozen, and resume sleeping normally after "I'm back".
2. A trip that ends while the sitter is on: loot arrives once, the pet is frozen from `endsAt`, and "I'm back" does not decay it for the gap.
3. A move whose frames arrive out of order, repeated, or mixed with frames from an older move (another `sid`): it completes with exactly the old coop or starts over, never a mix.
4. A save larger than one frame by one byte, and one that fits in exactly one frame: frame counts and reassembly are right at the edges.
5. Moving onto a phone that already has a coop, and onto a fresh phone at the first screen: the confirm says the right thing and the coop on screen is the moved one after.

---

### Task 1: Pet sitter (core)

**Files:**
- Create: `src/core/sitter.ts`, `src/core/sitter.test.ts`
- Modify: `src/core/types.ts` (field), `src/core/coop.ts` (`tick`), `src/core/expeditionOps.ts` (`checkRunaways`), `src/store/save.ts` (validate), `src/store/backup.ts` (`readableByV010`), their tests

**Interfaces:**
- Produces: `sitterOn(coop: CoopState): boolean`; `startSitter(coop: CoopState, env: Env): OpResult`; `endSitter(coop: CoopState, env: Env): OpResult<{ days: number }>` (whole days from `since` to now, floor, never negative).

- [ ] **Step 1: Failing tests** in `sitter.test.ts`: start then `tick` 14 days later leaves every Coop pet's `needs`, `careScore`, `coopAgeMs`, `drift`, `sleeping` exactly as at start, with no `ran-away` event; a pet asleep at start is still asleep with the same Energy; a trip that ends during the sitter brings its loot once and the pet's needs after return are frozen from `endsAt` (tick later changes nothing); an egg due during the sitter hatches; `endSitter` sets `lastCareAt = now` for Coop pets (not away, not run away), `updatedAt = now` for every pet, removes the field, returns `days: 14`; one hour after `endSitter` needs have decayed by one hour only; errors `already-on` and `not-on`; a Meadow pet and a runaway are unchanged by both ops.
- [ ] **Step 2:** Tests in `save.test.ts` (a save with `sitter` round-trips; a malformed `sitter` is refused) and `backup.test.ts` (`readableByV010` false with `sitter`).
- [ ] **Step 3:** Implement. In `tick`, while `sitterOn`, a pet that is not away gets `{ ...life, updatedAt: now }` instead of `advance` (settled returns first, as now). `checkRunaways` returns no runaways while `sitterOn` (it still arms `runawayArmedAt`).
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run`; commit `feat(sitter): freeze pets while the pet sitter has them`.

### Task 2: Pet sitter (UI)

**Files:**
- Create: `src/ui/screens/SitterScreen.tsx` (+ test), `src/ui/components/SitterSection.tsx` (or a section inside `SettingsScreen.tsx`)
- Modify: `src/ui/App.tsx` (gate), `src/ui/screens/SettingsScreen.tsx`, `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 1.

- [ ] **Step 1: Failing tests:** Settings shows `Going away?` with the spec's explanation and `Leave pets with the sitter`; pressing it asks for confirmation (`Leave them` / `Cancel`, the app's existing in-page confirm pattern) and only the confirm runs `startSitter`; with the sitter on, the Coop, pet, Meadow, Adopt, Kitchen and Journal routes show the Pet sitter screen with `The pet sitter has your pets since <date>.` (date as the app formats dates elsewhere, or `d MMM`), `I'm back` and a `Settings` link; Settings stays reachable; an adopt or spar link opened while the sitter is on shows the sitter screen and, after `I'm back`, the link's screen; `I'm back` runs `endSitter`, shows `Welcome back! Your pets were looked after for N days.` (`1 day`, and `today` under a day) and lands on the Coop screen.
- [ ] **Step 2:** Implement. The sitter screen draws the Coop scene with the pets in the Coop (reuse the Coop screen's scene component), no care buttons, no NavBar except Settings access.
- [ ] **Step 3:** Gate, commit `feat(sitter): Going away section and the Pet sitter screen`.

### Task 3: Transfer format (core)

**Files:**
- Create: `src/store/transfer.ts`, `src/store/transfer.test.ts`, `tests/fixtures/transfer.m9.txt` (frames of the frozen `save.m9.json` backup, one per line; created by a new step in `scripts/make-fixtures.ts`, frozen once written)

**Interfaces:**
- Produces: `base45Encode(bytes: Uint8Array): string`, `base45Decode(text: string): Uint8Array` (throws on bad input); `makeFrames(backupText: string, sid?: string): Promise<string[]>`; `type Collect = { sid: string; n: number; hash: string; z: 'D' | 'N'; parts: (string | undefined)[] } | null`; `addFrame(state: Collect, frame: string): { state: Collect; status: 'ignored' | 'added' | 'repeat' | 'restart' }`; `received(state: Collect): { got: number; of: number }`; `assemble(state: Collect): Promise<{ ok: true; text: string } | { ok: false; error: 'incomplete' | 'corrupt' }>`.

- [ ] **Step 1: Failing tests:** Base45 against the RFC 9285 examples (`AB` → `BB8`, `Hello!!` → `%69 VD92EX0`, `base-45` → `UJCLQE7W581`, `ietf!` → `QED8WEX0`) and round-trip of random bytes; `makeFrames` of the m9 backup gives frames that each match `/^CCM1:[DN]:[0-9A-Z]{4}:\d+:\d+:[0-9A-F]{8}:[0-9A-Z $%*+\-./:]{1,600}$/` and are numbered 1..n; feeding them in reverse, shuffled and with repeats assembles the exact backup text; a frame with another `sid` mid-way gives `restart` and the old parts are dropped; a non-CCM1 text is `ignored`; a frame with a changed data character gives `corrupt` (hash check); `N` frames (simulate no `CompressionStream`) assemble too; edge sizes: data exactly 600 chars gives 1 frame, 601 gives 2; the frozen `transfer.m9.txt` assembles to text that `parseBackup` accepts and whose coop equals the m9 fixture's coop.
- [ ] **Step 2:** Implement with `CompressionStream('deflate-raw')` / `DecompressionStream` when present, else `N`. `sid` from `crypto.getRandomValues` mapped to `0-9A-Z` when not given.
- [ ] **Step 3:** Fixture step in `scripts/make-fixtures.ts` using a fixed `sid` `TEST`; run it; `git status` shows only the new fixture under `tests/fixtures/`.
- [ ] **Step 4:** Gate, commit `feat(move): transfer format v1 (QR frames)`.

### Task 4: Move to a new phone (UI)

**Files:**
- Create: `src/ui/screens/MoveSendScreen.tsx`, `src/ui/screens/MoveReceiveScreen.tsx` (+ tests)
- Modify: `src/ui/components/QrScanner.tsx` (a `continuous` prop: keep scanning, call `onResult` for every distinct code), `src/ui/components/QrCode.tsx` (an optional `level` prop, `'L'` for frames), `src/ui/router.ts`, `src/ui/App.tsx`, `src/ui/screens/Onboarding.tsx`, `src/ui/screens/SettingsScreen.tsx`, `src/ui/theme.css`

**Interfaces:**
- Consumes: Task 3; `exportBackup`, `currentSave`, `parseBackup`, `restoredCoop`, `replaceCoop`.

- [ ] **Step 1: Failing tests (QrScanner mocked):** Settings has `Move to a new phone` and `Move a coop here`; the first screen of a fresh app has `Moving from another phone?` with `Move a coop here`; the send screen shows a QR whose frame text cycles every 600 ms through all frames with `Code i of n`, `Pause`/`Resume`, the spec's instruction text, and the spec's "Both phones now have this coop. Keep playing on the new one."; the receive screen shows `Got k of n` as frames arrive in any order, then the coop name and pet count with `Use this coop`, plus `This replaces the coop on this phone.` when a coop exists; confirming replaces the coop (fresh phone: the app leaves the first screen and shows the moved coop's Coop screen); a corrupt set shows `That didn't come through right. Try again.` and resets; no camera shows `Can't use the camera here. Use a backup file instead.` with a link to Restore; a move received while the sitter is on in the moved coop lands on the sitter screen.
- [ ] **Step 2:** Implement. The receive route works before a coop exists (like adopt links). Frames are shown with error correction `L`.
- [ ] **Step 3:** Gate, commit `feat(move): move a coop to a new phone by QR`.

### Task 5: Fixture, e2e and version 0.11.0

**Files:**
- Create: `tests/fixtures/save.m11.json` (via `saveM11()` in `scripts/make-fixtures.ts`: the frozen `save.m9.json` read from disk through `migrate`, then `startSitter` at a fixed clock), `e2e/sitter.spec.ts`, `e2e/move.spec.ts`
- Modify: `src/store/save.test.ts`, `src/store/backup.test.ts`, `package.json` (+ lockfile)

- [ ] **Step 1:** m11 tests beside m9: migrates and round-trips unchanged; `readableByV010` false; holds `sitter`.
- [ ] **Step 2:** `e2e/sitter.spec.ts`: onboard, turn the sitter on in Settings, fast-forward the clock 10 days, reload, see the sitter screen, press `I'm back`, see the welcome text and the pet on the Coop screen (not run away).
- [ ] **Step 3:** `e2e/move.spec.ts`: two browser contexts; context A onboards and opens `Move to a new phone`, the test collects every frame text from the send screen (a `data-frame` attribute on the QR is acceptable); context B is fresh, opens `Move a coop here`, and the test replaces the `qr-scanner` dynamic chunk with `page.route` by a fake module whose scanner feeds the collected frames to the callback (shuffled, with one repeat); B shows A's coop name and pets after `Use this coop`. Offline (`context.setOffline(true)`) for both after load.
- [ ] **Step 4:** Version `0.11.0`; full gate `npx tsc --noEmit && npx vitest run && npx playwright test && npm run build`; both new specs pass with `--repeat-each=5`; commit `chore: v0.11.0 fixture, e2e and version`.
