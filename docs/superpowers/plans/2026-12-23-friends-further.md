# Friends, further (v0.14.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Friends can send each other a one-time gift (food, a dish or a trinket) as a code, and a friend's pet can come along on your pet's trip and help at encounters.

**Architecture:**
- Two new share code kinds go in `src/core/sharecode.ts`: 5 for a gift and 6 for a team. Each is encoded and decoded beside the existing kinds, and kinds 0 to 4 are untouched.
- Pure core ops make and take gifts (`src/core/giftOps.ts`) and start team trips (`startTeamTrip` in `src/core/expeditionOps.ts`). They remember used codes in one capped CoopState list.
- A team trip is an ordinary interactive trip planned with an optional friend. `planExpedition` folds the friend's better score into each encounter's `statScore` and snapshots the friend on the trip, so deciding never reads the code again.
- The UI adds a gift maker, a gift link screen and a team trip link screen. Adopt, Spar and Game night send gift and team codes to those screens.

**Tech Stack:** TypeScript, Preact + signals, Vite, vitest, Playwright (production build on port 4173).

**Spec:** `docs/superpowers/specs/2026-12-23-critter-coop-friends-further-design.md`

## Global Constraints

- **Frozen formats.** These never change: share code v1 kinds 0 to 4 (layout and every existing decode answer except the two tests named in Task 1), spar sim v1, `SAVE_SCHEMA = 1`, every existing file in `tests/fixtures/`, the league table, existing content rows (`BOND_LINES`, `ENCOUNTERS`, `HOME_LINES` and the rest), `species.ts`, transfer format v1, and diary kinds 1 to 14.
- **New formats freeze at release.** These are the kind 5 and kind 6 byte layouts, diary kind 15, `TEAM_LINES` ids and keys, and the `takenCodes` key form `g:<coopId8hex>:<nonce>` / `t:<coopId8hex>:<nonce>`.
- **New save fields are optional and validated.** They are `CoopState.takenCodes`, `CoopState.giftsMade` and `Expedition.friend`. `migrate` leaves absent fields absent and never fills them, so `migrate(m13)` still equals m13. A pet away with a friend, or a report with one, makes a backup say schema 2. `takenCodes` and `giftsMade` don't.
- **A trip without a friend plans draw-for-draw as before.** Every existing `expeditionPlan.test.ts` and `expeditionOps.test.ts` test passes unedited.
- **Decisions read snapshots only.** A team trip never decodes its code again after it starts.
- **Items are never duplicated.** Making a gift removes items in the same op that returns the code. Show only the code from `runOp`'s returned result: `persist` may re-run the op on a stale write, and the re-run's code is the one that was saved.
- **Navigation.** Use `navigate()`, never `location.hash`.
- **No network calls.** `npm run build` (which runs `scripts/check-dist.mjs`) must pass.
- **Kitchen wording** never says "recipe". A dish is a "dish" or a "treat".
- **Exact copy:**
  - "Send a gift", "Make gift code", "It leaves your coop as soon as you make the code.", "The code works once on each phone.", "Gifts you made", "Show code"
  - "Take it", "That's your own gift!", "You've already taken this gift.", "This gift needs a newer Critter Coop."
  - "Send a team trip code", "Who goes with {friend}?", "That's your own pet!", "You've already been on a trip with this code."
  - "Send {friend} a thank-you", "A thank-you for {friend}"

## Review Focus

1. **No duplication, no loss.** Make a gift, then reload: the items are gone once and the code is listed under "Gifts you made". Take the same gift twice, or in two tabs: it's added once. Pinned in Task 2 (`taking the same gift twice adds it once`, `makeGift on a stale coop re-run removes items once`).
2. **Older readers.** The v0.1.0 compat run reads every m14 code as `newer-version`. A v0.13.0-shaped save with no new fields round-trips unchanged. The existing m2 to m13 fixture tests pass unedited. Pinned in Task 6.
3. **A friend never hurts.** For 50 seeds, every team encounter `statScore` is at least the solo one. The fear encounters are the same as solo, and solo trips are identical to before. Pinned in Task 3.
4. **Damaged input.** A `takenCodes` list holding junk, 500 keys or a non-array loads, keeping the newest 200 well-formed keys. A gift with count 9 or item type 3, or a team code with the egg flag set, is refused with the right answer and never crashes. Pinned in Tasks 1 and 2.
5. **Wording.** No screen says "recipe". A dish gift reads "2 Berry Tarts", not "2 recipes". Pinned in Task 4 (`giftWhat never says recipe`).

---

### Task 1: Share code kinds 5 (gift) and 6 (team)

**Files:**
- Modify: `src/core/sharecode.ts`
- Create: `src/core/sharecode.friends.test.ts`
- Modify: `src/core/sharecode.test.ts`, only the two tests that use kind 5 as "unknown". Change them to kind 7 and keep their names with "5" replaced by "7": `'kind 2 (spar) and unknown kind 7 are newer-version for decodeShareCode; kind 3 (entry) is game-night'` and `'an unknown kind index 7 is newer-version from decodeAnyCode; kind 3 (entry) is game-night'`.

**Interfaces:**
- Produces (all in `src/core/sharecode.ts`):
  - `export type GiftItemType = 'food' | 'dish' | 'trinket'`
  - `export const GIFT_ITEM_TYPES: readonly GiftItemType[] = ['food', 'dish', 'trinket']`. The index is the item type byte.
  - `export const GIFT_COUNT_MAX = 5`
  - `export interface GiftPayload { nonce: number; senderCoopId: CoopId; senderCoopName: string; item: GiftItemType; itemId: number; count: number }`
  - `export interface TeamPayload { pet: Pet; senderCoopId: CoopId; senderCoopName: string; nonce: number }`. The decoded pet's `origin.how` is `'copy'`, as for entry codes.
  - `export type GiftOrTeamDecodeResult = { ok: true; kind: 'gift'; payload: GiftPayload } | { ok: true; kind: 'team'; payload: TeamPayload } | { ok: false; error: DecodeError | 'not-gift-or-team' }`
  - `DecodeError` gains `'gift' | 'team'`.
  - `export function encodeGiftCode(p: GiftPayload): string`. It throws on a nonce outside u32, an unknown item type, a count outside 1..5, basic food (`FOODS` `basic: true`), an item id outside 0..255, or an empty coop name after sanitizing.
  - `export function encodeTeamCode(p: TeamPayload): string`
  - `export function decodeGiftOrTeam(code: string): GiftOrTeamDecodeResult`
  - `export function giftUrl(code: string): string` (`https://crittercoop.com/#/gift/`) and `export function teamUrl(code: string): string` (`…/#/team/`)
  - `LinkRoute` gains `'gift' | 'team'`, and `LINK_ROUTES` appends them.

**Parse rules:**
- `kindIndex > 6` is Newer.
- Kind 5 reads nonce u32, coop id (4 bytes), `readName(COOP_NAME_MAX, required)`, then:
  - type u8: 3 or above is Newer
  - id u8
  - count u8: 0 or above 5 is Corrupt
  - food id 0 is Corrupt
  - then `readEnd`
- Kind 6 is the copy body plus nonce, as `'entry'` is.
- In `decodeBytes`, a gift checks `knowsGift`: the item id must be in `FOODS` (not basic), `DISHES` or `TRINKETS`. Otherwise it's `'unknown-content'`. A team pet uses `knowsContent`.
- `refusedError` maps 5 to `'gift'` and 6 to `'team'`.
- `decodeGameNightCode` keeps answering `'not-game-night'` for any refused kind.

- [ ] **Step 1: Write the failing tests** in `sharecode.friends.test.ts`, using a `resign` helper like the one in `sharecode.gamenight.test.ts`:

```ts
describe('gift codes (kind 5)', () => {
  it('round-trips a food, a dish and a trinket gift', () => {});
  it('has the documented byte layout: [1, 5, nonce×4, coopId×4, name…, type, id, count, 0, 0, crc×2]', () => {});
  it('encoder refuses count 0 and 6, basic food 0, item type "hat", nonce -1 and 2**32, an empty coop name', () => {});
  it('reading: count 0 or 6 is corrupt, food 0 is corrupt, item type 3 is newer-version', () => {});
  it('an item id this version does not know (food 200, dish 99, trinket 250) is unknown-content', () => {});
  it('non-zero reserved is newer-version', () => {});
});
describe('team codes (kind 6)', () => {
  it('round-trips pet, coop and nonce', () => {});
  it('carries kind byte 6 and the copy body, then the nonce (copy length + 4)', () => {});
  it('a team pet with content this version does not know is unknown-content', () => {});
  it('a team code with the egg flag set is corrupt', () => {});
});
describe('who reads which kind', () => {
  it('decodeShareCode and decodeAnyCode say gift for kind 5 and team for kind 6', () => {});
  it('decodeGiftOrTeam refuses copy, egg, spar, entry and trophy codes as not-gift-or-team', () => {});
  it('decodeGameNightCode says not-game-night for kinds 5 and 6', () => {});
  it('kind 7 is newer-version for every decoder', () => {});
});
describe('links', () => {
  it('builds gift and team links; extractLink finds both routes, escaped hash included; extractCode gives null for them', () => {});
});
```

- [ ] **Step 2: Run** `npx vitest run src/core/sharecode` and expect it to FAIL.
- [ ] **Step 3: Implement.** Places that branch on `DecodeError` (`friendCodeText` in `src/ui/sparText.ts`, `AdoptLinkScreen`, `HostGameNightScreen`) fall through to their newer-version text for `'gift'`/`'team'` until Task 4 replaces it. Check `tsc` for any exhaustive switch.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS. `sharecode.gamenight.test.ts` ("every older fixture decodes exactly as before") must pass unedited.
- [ ] **Step 5: Commit** `feat(core): gift and team share code kinds 5 and 6`

### Task 2: Gift ops and the remembered-code list

**Files:**
- Create: `src/core/giftOps.ts`, `src/core/giftOps.test.ts`
- Modify: `src/core/types.ts` (`CoopState.takenCodes`, `CoopState.giftsMade`)
- Modify: `src/data/tuning.ts` (`takenCodesMax: 200`, `giftsMadeMax: 10`)
- Modify: `src/store/save.ts` (filter both fields in `migrate`), `src/store/save.test.ts`
- Modify: `src/store/backup.test.ts`, only to add the test below (no `backup.ts` change)

**Interfaces:**
- Consumes: Task 1 `encodeGiftCode`, `GiftPayload`, `GiftItemType`, `GIFT_COUNT_MAX`; `wornBy` from `src/core/trinketOps.ts`.
- Produces:
  - `src/core/types.ts`:
    - `CoopState.takenCodes?: string[]`: the gift and team keys this coop used, newest last.
    - `CoopState.giftsMade?: { code: string; at: number }[]`: newest last.
  - `src/core/giftOps.ts`:
    - `export interface GiftItem { item: GiftItemType; itemId: number; count: number }`
    - `export interface Giftable { item: GiftItemType; itemId: number; name: string; spare: number }`. `spare` is the count on hand: foods from `inventory` except basic, dishes from `treats`, trinkets from `trinkets` minus `wornBy(coop, id).length`. Only `spare > 0` rows are listed, ordered foods, then dishes, then trinkets, each by id.
    - `export function giftable(coop: CoopState): Giftable[]`
    - `export function codeKey(kind: 'g' | 't', coopId: CoopId, nonce: number): string`. It returns `` `${kind}:${coopId.toLowerCase()}:${nonce}` ``.
    - `export const isCodeKey = (v: unknown): v is string`. It tests `/^[gt]:[0-9a-f]{8}:(0|[1-9]\d{0,9})$/` and nonce ≤ 0xffffffff.
    - `export function rememberCode(coop: CoopState, key: string): CoopState`. It appends, then keeps the newest `TUNING.takenCodesMax`.
    - `export function makeGift(coop: CoopState, g: GiftItem, env: Env): OpResult<{ code: string }>`. Its refusals are `'bad-count'` (not an integer 1..5), `'not-enough'` (count > spare), and `'unknown-item'` (not in `giftable`'s tables, or basic food). It removes the items, leaving a 0 count in place as `feedPet` does, uses `env.randomU32() >>> 0` as the nonce, and appends `{ code, at: now }` to `giftsMade`, keeping the newest 10.
    - `export function takeGift(coop: CoopState, p: GiftPayload, env: Env): OpResult`. Its refusals are `'own-gift'` (`p.senderCoopId === coop.coopId`) and `'already-taken'` (`takenCodes` has `codeKey('g', …)`). It adds `p.count` to the right map and remembers the key.
- `migrate`:
  - `takenCodes`: when present and an array, keep `filter(isCodeKey).slice(-200)`. When present but not an array, delete the field. When absent, leave it absent.
  - `giftsMade`: likewise, keeping items `{ code: string, at: finite number }`, `slice(-10)`.
  - A bad value is never fatal.

- [ ] **Step 1: Write the failing tests**

```ts
// giftOps.test.ts
test('giftable lists special foods, dishes and spare trinkets; no Chow; a worn trinket is not spare', () => {});
test('makeGift removes exactly the items, returns a code that decodes to the same gift, and records it in giftsMade', () => {});
test('makeGift refuses count 0, 6 and 2.5, more than spare, Chow and an unknown dish', () => {});
test('makeGift on a stale coop re-run removes items once (run the op twice on the same input: each result removes count once)', () => {});
test('giftsMade keeps the newest 10', () => {});
test('takeGift adds a food, a dish and a trinket to the right maps and remembers g:<coopId>:<nonce>', () => {});
test('taking the same gift twice adds it once (already-taken)', () => {});
test("takeGift refuses the coop's own gift (own-gift)", () => {});
test('rememberCode keeps the newest 200', () => {});
test('codeKey lower-cases the coop id; isCodeKey rejects x:, a 7-hex coop id, nonce 2**32 and "g:abcd1234:01"', () => {});
// save.test.ts
test('takenCodes and giftsMade round-trip; absent stays absent (m13 still migrates to itself)', () => {});
test('a takenCodes list with junk, 500 keys or a non-array loads, keeping the newest 200 well-formed keys', () => {});
test('a giftsMade list with a bad item keeps the good ones; a non-array is dropped', () => {});
// backup.test.ts
test('takenCodes and giftsMade alone keep a v0.1.0-readable backup at schema 1', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core/giftOps.test.ts src/store` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS.
- [ ] **Step 5: Commit** `feat(core): one-time gift codes`

### Task 3: Team trips in the core

**Files:**
- Create: `src/data/teamLines.ts`. The frozen, append-only `TEAM_LINES`, with a header comment like `bondLines.ts`.
- Modify: `src/data/index.ts` (export it; `CONTENT_TABLES.teamLines`), `src/data/content.test.ts`
- Modify: `src/data/stories.ts` (`StoryVar` gains `'friend'`)
- Modify: `src/data/diaryKinds.ts` (`DK.teamTrip: 15`; append it to `DIARY_MERGES`)
- Modify: `src/core/types.ts` (`FriendOnTrip`, `Expedition.friend`)
- Modify: `src/core/expeditionPlan.ts` (`PlanInput.friend`), `src/core/expeditionPlan.test.ts`
- Modify: `src/core/expeditionOps.ts` (`startTeamTrip`; `settleReturns` writes kind 15), `src/core/expeditionOps.test.ts`
- Modify: `src/core/coop.ts` (`makeTeamCode`, beside `makeShare`), `src/core/coop.test.ts`
- Modify: `src/store/save.ts` (`isFriendOnTrip` inside `isExpedition`), `src/store/save.test.ts`
- Modify: `src/store/backup.ts` (`readableByV010`: no `life.away?.friend`, no `reports[].friend`), `src/store/backup.test.ts`
- Modify: `src/core/diary.test.ts`

**Interfaces:**
- Consumes: Task 1 `TeamPayload`, `encodeTeamCode`; Task 2 `codeKey`, `rememberCode`; `mergeEffects` from `src/core/expedition.ts`.
- Produces:
  - `export interface TeamLineDef { id: number; key: string; kind: 'aside' | 'home'; text: string }` and `export const TEAM_LINES: readonly TeamLineDef[]`. There are at least 4 asides and 3 home lines, each using `{name}` and `{friend}`, and `{place}` where it fits.
  - `export interface FriendOnTrip { petId: PetId; name: string; speciesId: number; coopId: CoopId; coopName: string; stats: Stats }`
  - `Expedition.friend?: FriendOnTrip`, set only on team trips. It rides into `ExpeditionReport` unchanged.
  - `PlanInput.friend?: { pet: Pet; coopId: CoopId; coopName: string }`
  - `export function startTeamTrip(coop: CoopState, petId: PetId, placeId: number, team: TeamPayload, env: Env): OpResult<{ expeditionId: string }>`. Its refusals come in this order:
    - `'own-pet'` (`team.senderCoopId === coop.coopId`)
    - `'used-code'` (`takenCodes` has `codeKey('t', …)`)
    - then the same checks as `startExpedition`: readiness reasons, `'no-place'`, `'unknown-content'`
    
    On success it does exactly what `startExpedition` does (including `noteGoal(['trip'])`), plus the friend and `rememberCode`.
  - `export function makeTeamCode(coop: CoopState, petId: PetId, env: Env): { coop: CoopState; code: string }`. It works like `makeShare`: it advances the pet, throws for a missing or ran-away pet, and uses `env.randomU32() >>> 0` as the nonce.

**Planning with a friend** (in `planExpedition`; the plan stream is untouched):
- `friendScore(stat) = friend.pet.stats[stat] + mergeEffects(friend.pet).bonus(stat)`
- Each planned encounter's `statScore = Math.max(solo, friendScore(enc.stat))`.
- `fear`, the encounter count, `fearImmune` and `extraFood` come from your pet only.
- After the Bond line, from `createRng(hash32('team', seed))`, insert one `TEAM_LINES` aside, placed the same way as the Bond line (shifting `planned[].step`). Then replace the home step's text with a `TEAM_LINES` home line from the same stream.
- Set `friend: { petId, name, speciesId: pet.genes.speciesId, coopId, coopName, stats: { ...pet.stats } }`.
- With `friend` absent, nothing above runs.

**Coming home:** in `settleReturns`, use `k = exp.friend ? DK.teamTrip : DK.trip`, with the same `a` and `b`.

**Validation:** `isFriendOnTrip` checks:
- `isHex12(petId)` and `isPetName(name)`
- `isId8(speciesId)` and `isHex8(coopId)`
- `isString(coopName)` and `isStats(stats)`

`isExpedition` adds `(x.friend === undefined || isFriendOnTrip(x.friend))`. A bad friend fails the save, exactly like a bad `petAtStart`.

- [ ] **Step 1: Write the failing tests**

```ts
// expeditionPlan.test.ts
it('friend undefined plans the identical trip to no friend field for 50 seeds', () => {});
it('each encounter scores the better of the two pets for its stat (friend stat plus its trait bonus)', () => {});
it('a friend never lowers a score and never adds or removes a fear encounter, for 50 seeds', () => {});
it("fear comes only from your pet: your pet's fear still scares on a team trip", () => {});
it('snapshots the friend: petId, name, speciesId, coopId, coopName and stats', () => {});
it('a team trip has exactly one team aside naming both pets and ends with a team home line', () => {});
it('deciding a team trip late equals deciding it on time', () => {});
// expeditionOps.test.ts
it('startTeamTrip sends a ready pet with the friend, notes the trip goal and remembers t:<coopId>:<nonce>', () => {});
it('startTeamTrip refuses own-pet, used-code, no-place and every readiness reason, writing nothing', () => {});
it('a team trip return adds diary {k 15, a placeId, b flags} and no k 3; two the same UTC day at one place merge to n 2', () => {});
it('team trip loot lands in your coop exactly once and the report keeps friend', () => {});
// coop.test.ts
it('makeTeamCode encodes the advanced pet and a fresh nonce; throws for a ran-away pet', () => {});
// content.test.ts
it('registers the team lines: unique ids and keys, ≥4 asides and ≥3 homes, each with {name} and {friend}', () => {});
// diary.test.ts
it('kind 15 merges like trips (same UTC day and place) and is droppable by the cap', () => {});
// save.test.ts
it('a friend snapshot on away and on a report survives a round-trip; a friend with a bad coopId fails the save', () => {});
// backup.test.ts
it('a pet away on a team trip, or a team report, makes a backup schema 2', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/core src/store src/data` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS, with every existing expedition test unedited.
- [ ] **Step 5: Commit** `feat(core): team trips with a friend's pet`

### Task 4: Gift screens and routing friend codes

**Files:**
- Modify: `src/ui/router.ts`, `src/ui/router.test.ts`, `src/ui/App.tsx`, `src/ui/components/NavBar.tsx` (the new route names go under Coop)
- Modify: `src/ui/sharing.ts` (`giftLink`, `teamLink`, built the same way as `joinLink`)
- Create: `src/ui/giftText.ts`, `src/ui/giftText.test.ts`
- Create: `src/ui/screens/GiftScreen.tsx`, `src/ui/screens/GiftScreen.test.tsx` (the maker, with its thank-you variant)
- Create: `src/ui/screens/GiftLinkScreen.tsx`, `src/ui/screens/GiftLinkScreen.test.tsx` (the receiver)
- Modify: `src/ui/screens/AdoptScreen.tsx` (`go` routes `gift` and `team` links), `src/ui/screens/AdoptLinkScreen.tsx`, `src/ui/screens/SparLinkScreen.tsx`, `src/ui/sparText.ts`, `src/ui/screens/HostGameNightScreen.tsx`, and their tests
- Modify: `src/ui/screens/CoopScreen.tsx` (a "Send a gift" head button after Game night), `src/ui/theme.css`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:
  - Routes:
    - `#/gift` → `{ name: 'gift' }`
    - `#/gift/thanks/<reportId>` → `{ name: 'giftThanks'; reportId: string }`
    - `#/gift/<code>` → `{ name: 'giftCode'; code }`
    - `#/team/<code>` → `{ name: 'teamCode'; code }`
    
    Trailing punctuation is stripped as for adopt. Task 5 renders `teamCode`, so until then it's a placeholder.
  - `src/ui/giftText.ts`:
    - `export function itemName(item: GiftItemType, id: number): string`
    - `export function giftWhat(g: GiftItem): string`. For example "2 Glowberries", "a Moon Pebble", "3 Berry Tarts".
    - `export function giftOrTeamNotice(kind: 'gift' | 'team', code: string): { text: string; button: string; hash: string }`. It gives "That's a gift code." / "Open gift" / `#/gift/<code>`, or "That's a team trip code." / "Open team trip" / `#/team/<code>`.
    - `export function takeGiftError(e: string): string`
  - Adopt, Spar and Host Game night show `WrongScreenNotice` with `giftOrTeamNotice` for `'gift'` / `'team'`.

**Gift maker** (`GiftScreen`, `{ c: CoopState; thanksFor?: string }`):
- The heading is "Send a gift", or "A thank-you for {friend}" when `thanksFor` names a report with `friend`. An unknown report shows the plain heading.
- A list of `giftable(c)` rows with a count stepper from 1 to `min(5, spare)`.
- The line "It leaves your coop as soon as you make the code."
- A "Make gift code" button. On success it shows the QR code, link, Copy and Share (reuse `QrCode` and `useCopyLink`), plus "The code works once on each phone."
- "Gifts you made": `giftsMade` newest first, each `giftWhat` plus "Show code".
- With nothing giftable, it shows a short line pointing to trips and the Kitchen.

**Gift receiver** (`GiftLinkScreen`, `{ code; c: CoopState | null }`):
- The preview "{senderCoopName} sent you {giftWhat}", then "Take it".
- On success: `sfx.play('love')`, a status "Added to your coop!", and a link to the Kitchen (food or dish) or `#/journal/trinkets`.
- Errors use the exact copy from Global Constraints. A newer or unknown gift also shows `UpdateButton`.
- With no coop: "Start your coop first, then open this link again."

- [ ] **Step 1: Write the failing tests**

```ts
test('router: #/gift, #/gift/thanks/abc, #/gift/<code>, #/team/<code>; a trailing ")." is stripped from a code', () => {});
test('giftWhat: "2 Glowberries", "a Moon Pebble", "1 Berry Tart"; giftWhat never says recipe for any dish', () => {});
test('gift maker lists giftable items, caps the count at min(5, spare), and shows the leave-now line before the button', () => {});
test('making a gift shows a link that decodes to the gift and lists it under "Gifts you made"; Show code shows it again', () => {});
test('thank-you heading names the friend from the report', () => {});
test('receiver previews "<Coop> sent you 2 Glowberries" and Take it adds them', () => {});
test("receiver shows own-gift, already-taken, newer (with Update) and broken messages", () => {});
test('adopt link with a gift code shows "That\'s a gift code." and Open gift navigates to #/gift/<code>', () => {});
test('spar link with a team code shows the team notice', () => {});
test('Adopt paste of a gift link navigates to #/gift/<code>', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS.
- [ ] **Step 5: Commit** `feat(ui): send and take gift codes`

### Task 5: Team trip screens, report and diary line

**Files:**
- Modify: `src/ui/screens/ShareScreen.tsx` (a third choice). Create: `src/ui/screens/ShareScreen.test.tsx`
- Create: `src/ui/screens/TeamLinkScreen.tsx`, `src/ui/screens/TeamLinkScreen.test.tsx`
- Modify: `src/ui/screens/QuestScreen.tsx` (export `PlaceCard` for reuse; no behaviour change)
- Modify: `src/ui/components/AwayPanel.tsx` ("with {friend}" while away), `src/ui/components/ReportCard.tsx` (the friend line and thank-you button), `src/ui/components/ReportCard.test.tsx`
- Modify: `src/ui/diaryText.ts` (kind 15), `src/ui/diaryText.test.ts`
- Modify: `src/ui/App.tsx` (replace the Task 4 `teamCode` placeholder)

**Interfaces:**
- Consumes: Task 1 `decodeGiftOrTeam`; Task 3 `startTeamTrip`, `makeTeamCode`, `DK.teamTrip`, `Expedition.friend`; `canExplore`, `exploreRefusalText`, `PetPreviewCard`.
- Produces:
  - `ShareScreen`'s `Made.kind` gains `'team'`. The choice is "Send a team trip code", with the subline "Your friend's pet takes {name} along on a trip". It shows a QR code and `teamLink(code)`.
  - `TeamLinkScreen({ code, c }: { code: string; c: CoopState | null })`:
    1. A preview of the friend's pet.
    2. "Who goes with {friend}?" over every pet in the coop. Each pet is disabled with its `exploreRefusalText` unless `canExplore` passes.
    3. Then the `PLACES` cards.
    4. `startTeamTrip`, then `sfx.play('depart')` and `navigate('#/pet/<id>')`.
    
    Errors use the exact copy. Corrupt and newer use the gift screen's wording pattern. With no coop, it shows the same line as the gift receiver.
  - `diaryLine` for kind 15:
    - "I went on a team trip to the {place} with {friend}!" (2 variants)
    - merged: "I went on {n} team trips to the {place} today!"
    - The trinket, egg and scared flags work as for kind 3.
    - `{friend}` is the `friend.name` of the `coop.reports` entry with `petId === pet.id && friend && endsAt === e.at`, else "a friend".
  - `ReportCard`: when `report.friend` is set, it shows "with {friend.name} from {friend.coopName}" and a "Send {friend.name} a thank-you" button that calls `navigate('#/gift/thanks/<report.id>')`.

- [ ] **Step 1: Write the failing tests**

```ts
test('share screen: Send a team trip code shows a link that decodes as team with this pet', () => {});
test('team link: previews the friend, lists ready pets enabled and tired or away pets disabled with the reason', () => {});
test('team link: picking a pet and a place starts the trip and navigates to the pet page', () => {});
test("team link: own-pet and used-code show their copy; a broken code shows the broken line", () => {});
test('report card with a friend shows the friend line and the thank-you button navigates to #/gift/thanks/<id>', () => {});
test('diary kind 15 names the friend from the matching report, else "a friend"; merged says the count', () => {});
test('visibleDiary shows kind 15; no diary line contains "recipe"', () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/ui` and expect it to FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` and expect both to PASS.
- [ ] **Step 5: Commit** `feat(ui): team trips with a friend's pet`

### Task 6: Frozen fixtures, compat, e2e and release prep

**Files:**
- Modify: `scripts/make-fixtures.ts`. Add `shareCodesM14()`, which writes `tests/fixtures/sharecodes.m14.json`: `[{kind:'gift',…food}, {kind:'gift',…dish}, {kind:'gift',…trinket}, {kind:'team',…}]`, each `{ kind, code, payload }`, with fixed nonces and ids. Add it to the header comment's frozen list: "sharecodes.m14.json and save.m14.json since v0.14.0".
- Create: `tests/fixtures/save.m14.json`. Start from the frozen `save.m13.json` read from disk (never regenerated) and add:
  - `takenCodes` (one `g:` and one `t:` key)
  - `giftsMade` (the m14 food gift code)
  - one pet away on a team trip with `encounters`, `petAtStart` and `friend`
  - one report with `friend`
  - a diary entry `{k 15, a, b}`
  
  It must satisfy `migrate(raw)` toEqual `raw`.
- Create: `tests/compat/v010-reads-m14.compat.ts`, modelled on `v010-reads-m12.compat.ts`. Every m14 code is `newer-version` from both v0.1.0 decoders.
- Modify: `scripts/compat-v010.sh` (copy `sharecodes.m14.json`; add an "M14" line to the header comment)
- Modify: `src/core/sharecode.friends.test.ts` (`frozen m14 fixtures still decode and re-encode byte for byte`), `src/store/save.test.ts`, `src/store/backup.test.ts`
- Create: `e2e/friends.spec.ts`
- Modify: `package.json` and `package-lock.json` top-level version `0.14.0`. In `docs/superpowers/roadmap.md`, set week 4's status to "Built, awaiting release".

- [ ] **Step 1: Write the fixture tests:**
  - `'save.m14.json loads, keeps takenCodes, giftsMade and the friend on the trip and report, and survives a save round-trip'`
  - `'a backup of save.m14 says schema 2'`
  - `'every earlier save fixture still migrates to itself'`

  Then run `npm run fixtures`, `npx vitest run src/store src/core/sharecode.friends.test.ts`, and expect PASS.
- [ ] **Step 2: Write the e2e** on the production build, with two contexts from `freshPage` (as in `share.spec.ts`), offline as in `offline.spec.ts`:
  - **A** onboards, taps "Send a gift", picks 2 of a special food, taps "Make gift code" and reads the `share-link`. The Kitchen count dropped by 2. After a reload, "Gifts you made" lists it.
  - **B** onboards and opens the link. It sees "… sent you 2 …", taps "Take it", and sees "Added to your coop!". Opening the link again and tapping "Take it" shows "You've already taken this gift."
  - **A** opens its pet's Share and taps "Send a team trip code". **B** opens the link, picks its pet and a place, and lands on its pet page with the trip under way. `clock.fastForward` past the trip shows the report with "with {A's pet} from {A's coop}" and "Send {name} a thank-you". Tapping it shows "A thank-you for {name}". The diary shows the team trip line.
  - **B** opens the team link again, picks the pet and a place, and sees "You've already been on a trip with this code."
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/friends.spec.ts` and expect PASS. Then run the full `npm test`, `npm run e2e` and `scripts/compat-v010.sh`, and expect all to PASS.
- [ ] **Step 4: Commit** `test(e2e): gifts and team trips; v0.14.0`
