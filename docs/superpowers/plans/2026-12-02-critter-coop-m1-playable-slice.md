# Critter Coop: Milestone 1 (Playable Slice) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a playable, installable Critter Coop to `https://crittercoop.com` where friends can hatch, care for, share (copy or egg) and adopt pets by QR code, with saves and share codes that survive every later update.

**Architecture:**
- `src/core`: pure TypeScript game logic over plain, serialisable state. No DOM; fully unit-tested.
- `src/data`: append-only content tables.
- `src/render`: palette-swapped pixel sprites with procedural idle animation, drawn on `<canvas>`.
- `src/ui`: a Preact app holding one `CoopState` in a signal, persisted to IndexedDB by `src/store`.
- Hosting: a static build deployed by GitHub Actions to GitHub Pages on the custom domain.

**Tech Stack:**
- TypeScript (strict), Vite, Preact + `@preact/signals`
- Vitest + `@testing-library/preact` + jsdom + `fake-indexeddb`, Playwright
- `idb-keyval`, `qrcode`, `qr-scanner`, `vite-plugin-pwa`, `@fontsource/pixelify-sans`, `pngjs` (dev), `vite-node` (dev, ships with Vitest)
- Latest stable versions at install time.

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-design.md`

**Scope of this plan (M1):**
- **In (Phase B, owner-added 2026-12-02):** offline sparring per `docs/superpowers/specs/2026-12-02-critter-coop-sparring-design.md` (Tasks 17–20).
- **In:** spec §5.1 Coop/Meadow; §5.2 eggs and hatching (pets stay Baby); §5.3 **6 of the 12 species** (fox, owl, axolotl, baby dragon, slime, mossling); §5.4 layers 1–5 rolled and stored, with layer 6 tracked as `careScore` only; §5.5 care (Play is a simple ball toss until mini-games); §5.6 needs drop, with runaways **disabled**; §5.11 sound; §6; §7; §8; §9; §10; §11.
- **Later plans:**
  - M2: expeditions, the other 6 species, runaways and the search expedition.
  - M3: mini-games.
  - M4: growth to Adult and trait drift.
  - M5: combining, recipes and hybrids.
  - M6: the Journal.
- **Format note:** share code v1 and save schema 1 already carry every field those milestones need (stage, stats, careScore, two-parent lineage, egg IDs, a place for future values), so no later milestone changes them.

## Global Constraints

- The address is `https://crittercoop.com/`. Vite `base: '/'`. Share URL format: `https://crittercoop.com/#/adopt/<code>`. Hash routing only.
- No runtime network requests except the app's own static files: no analytics, CDNs, remote fonts or trackers.
- Share code v1 is **≤ 120 bytes before base64url** in the worst case, and is frozen from the first public deploy (Task 21). Spar kind 2 and spar sim v1 freeze with it.
- Content tables are **append-only**. Never reorder, remove or re-key a shipped ID. `tests/fixtures/content-ids.v1.json` enforces this.
- Names use the charset `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -` (64 symbols). Pet names are ≤ 12 characters, coop names ≤ 16.
- 4 Coop slots; the Meadow is unlimited and time-frozen; rare chance is 1/64; pets never die; `runawayEnabled: false` in M1.
- Needs run 0..100 (100 = fully satisfied) and are calculated from timestamps. A backward clock means elapsed time is 0.
- 16-colour palette, index 0..15, in this order: plum `#3d2b40`, deep plum `#2a1d2e`, cream `#fff4e0`, sand `#f3e2c4`, orange `#ef8f4f`, rose `#e46a8c`, pink `#f7a3b8`, gold `#f7c84a`, butter `#f7e39a`, teal `#6cc3b3`, mint `#cfe7e0`, leaf `#8fbf6a`, sprout `#b4d98a`, lavender `#9a8ae0`, dusk `#6a5a7a`, frost `#e6eef2`. Outlines are plum or deep plum, never black.
- `src/core` and `src/data` must not import from `src/ui`, `src/render` or `src/store`, and must not touch `window` or `document`. All time and randomness come through `Env`.
- `main` deploys only after typecheck, unit and e2e tests pass.
- All art, names and copy are original.
- License: PolyForm Noncommercial 1.0.0 (`LICENSE.md`, owner decision 2026-12-02). New dependencies must permit that, so no copyleft-incompatible or "no-redistribution" assets.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Two tabs open at once** (an adopt link opens a new tab while the game is open). The second save must not wipe the first tab's changes. Tested in Task 9 (`writeSave` stale check) and Task 12 (`runOp` retry).
2. **Links mangled by chat apps:** trailing punctuation, line breaks, `%23` encoding, or a bare code pasted on its own. These must still adopt, or show "this code looks broken". Never a crash. Tested in Task 5 (`extractCode`) and Task 15.
3. **Names with emoji, accents, punctuation or extra length** must be cleaned up as specified and never become an empty name. Tested in Task 5 (`sanitizeName`) and Task 12 (onboarding).
4. **Storage blocked** (Safari private browsing, IndexedDB disabled or full). The game must still play, with a banner saying progress can't be saved, and never show a blank screen. Tested in Task 9 and Task 12.
5. **Restoring a backup from a newer version, or a file that isn't a backup.** It must be refused with a clear message and the current coop left untouched. Tested in Task 9 and Task 14.

---

### Task 1: Project scaffold, repo and CI

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/ui/App.tsx`, `src/ui/App.test.tsx`, `.gitignore`, `.github/workflows/ci.yml`, `README.md`

**Interfaces:**
- Produces:
  - npm scripts: `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `test` (`vitest run`), `typecheck`, `e2e` (`playwright test`), `sprites` (`node scripts/build-sprites.mjs`), `fixtures` (`vite-node scripts/make-fixtures.ts`).
  - Unit tests live next to their source as `*.test.ts(x)`. E2E tests live in `e2e/`.

- [ ] **Step 1:** `git init -b main` in `/home/ashlar-dev/code/crittercoop`. `.gitignore`: `node_modules/`, `dist/`, `.superpowers/`, `.playwright-mcp/`, `test-results/`, `playwright-report/`.
- [ ] **Step 2:** Install the dependencies listed in Tech Stack (runtime: `preact @preact/signals idb-keyval qrcode qr-scanner @fontsource/pixelify-sans`; dev: everything else plus `@preact/preset-vite @types/qrcode @types/pngjs`).
- [ ] **Step 3:** Config:
  - `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `jsx: react-jsx`, `jsxImportSource: preact`.
  - `vite.config.ts`: `base: '/'`, preact preset, and a Vitest `test` block with `environment: 'jsdom'` and `setupFiles: ['fake-indexeddb/auto']`.
  - `define: { __APP_VERSION__: JSON.stringify(pkg.version) }`.
- [ ] **Step 4: Write the failing test** `src/ui/App.test.tsx`:

```tsx
test('renders the game title', () => {
  render(<App />);
  expect(screen.getByText('Critter Coop')).toBeTruthy();
});
```

- [ ] **Step 5:** Run `npm test`. Expected: FAIL (App not found).
- [ ] **Step 6:** Implement a minimal `App` that renders the heading "Critter Coop", plus `src/main.tsx` mounting it into `#app`.
- [ ] **Step 7:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 8:** `.github/workflows/ci.yml`: on `push` and `pull_request`, run Node LTS, `npm ci`, `npm run typecheck`, `npm test`.
- [ ] **Step 9:** Commit the spec, the plan and the scaffold:

```bash
git add -A && git commit -m "chore: scaffold Critter Coop"
```

- [ ] **Step 10:** **Ask the owner first**, then run `gh repo create donaldsteele/crittercoop --public --source . --push`. A public repo is required for free GitHub Pages.

---

### Task 2: Seeded randomness, hashing, IDs and Env

**Files:**
- Create: `src/core/rng.ts`, `src/core/hash.ts`, `src/core/env.ts`, `src/core/rng.test.ts`, `src/core/hash.test.ts`, `src/core/env.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Rng {
  next(): number;                       // [0, 1)
  int(maxExclusive: number): number;
  range(min: number, maxInclusive: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  weighted<T>(items: readonly (readonly [T, number])[]): T;
}
export function createRng(seed: number): Rng;          // rng.ts
export function hash32(...parts: (string | number | Uint8Array)[]): number; // hash.ts
export function bytesToHex(b: Uint8Array): string;
export function hexToBytes(hex: string): Uint8Array;
export interface Env { now(): number; randomU32(): number }                 // env.ts
export const browserEnv: Env;                            // Date.now + crypto.getRandomValues
export function testEnv(start: number, seed?: number): Env & { advance(ms: number): void };
export function newPetId(env: Env): string;  // 12 lowercase hex chars (48 bits)
export function newCoopId(env: Env): string; // 8 hex chars
export function newEggId(env: Env): string;  // 12 hex chars
```

- [ ] **Step 1: Write the failing tests:**
  - `createRng is deterministic`: two `createRng(42)` give equal sequences for 10 `next()` calls; `createRng(43)` differs.
  - `int stays in range and covers it`: 10,000 calls to `int(6)` all fall in 0..5, and every value appears.
  - `weighted ignores zero weights`: `weighted([['a',0],['b',1]])` returns `'b'` 100 times out of 100.
  - `chance(0)` is always false; `chance(1)` is always true.
  - `hash32 separates parts`: `hash32('ab','c') !== hash32('a','bc')`; the same inputs give equal output; the result is an integer in `[0, 2**32)`.
  - `hex round trip`: `bytesToHex(hexToBytes('00ff10')) === '00ff10'`.
  - `ids`: `newPetId(testEnv(0))` matches `/^[0-9a-f]{12}$/`, coop IDs `/^[0-9a-f]{8}$/`, egg IDs 12 hex. Two `testEnv(0, 7)` produce the same ID sequence.
- [ ] **Step 2:** Run `npm test -- src/core`. Expected: FAIL.
- [ ] **Step 3: Implement:**
  - `createRng`: sfc32, seeded by expanding the u32 seed with splitmix32.
  - `hash32`: FNV-1a over UTF-8 string bytes, numbers as 4 little-endian u32 bytes, raw bytes as-is, with a `0xFF` separator byte between parts.
  - `testEnv`: `randomU32` from `createRng(seed ?? 1)`; `now` returns `start + advanced`.
- [ ] **Step 4:** Run `npm test -- src/core`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): seeded rng, hashing, ids and env`

---

### Task 3: Content tables (append-only)

**Files:**
- Create: `src/data/palette.ts`, `roles.ts`, `species.ts`, `traits.ts`, `foods.ts`, `games.ts`, `fears.ts`, `habits.ts`, `speech.ts`, `quirks.ts`, `names.ts`, `tuning.ts`, `index.ts`, `src/data/content.test.ts`, `tests/fixtures/content-ids.v1.json`

**Interfaces:**
- Produces:

```ts
export const PALETTE: readonly string[];                       // palette.ts, the 16 colours in Global Constraints order
export type Role = 'outline'|'main'|'light'|'accent'|'eye'|'shine'|'pattern'|'extra';
export const ROLE_ORDER: readonly Role[];                      // roles.ts; index+1 = sprite role index (0 = transparent)
export const ROLE_KEY_RGB: Record<Role, readonly [number, number, number]>;
// outline #000000, main #ff0000, light #00ff00, accent #0000ff, eye #ffff00, shine #ffffff, pattern #ff00ff, extra #00ffff

export interface FormDef { id: number; key: string; name: string; rare: boolean; colors: Record<Role, number> } // palette indices
export interface PatternDef { id: number; key: string; name: string; pixels: readonly (readonly [number, number])[] } // id 0 = none, pixels filled in Task 11
export interface SpeciesDef { id: number; key: string; name: string; kind: 'real'|'fantasy'; starter: boolean; forms: readonly FormDef[]; patterns: readonly PatternDef[] }
export const SPECIES: readonly SpeciesDef[];
export function getSpecies(id: number): SpeciesDef | undefined;

export type NeedKey = 'hunger'|'fun'|'energy';
export interface TraitDef { id: number; key: string; name: string; rollable: boolean; needsMul?: Partial<Record<NeedKey, number>> }
export interface FoodDef { id: number; key: string; name: string; basic: boolean; hunger: number; fun: number }
export interface SimpleDef { id: number; key: string; name: string }          // games, fears, quirks
export type HabitKey = 'hop'|'doze'|'fidget'|'twinkle'|'sway'|'spin'|'peek'|'wiggle';
export interface HabitDef { id: number; key: HabitKey; name: string }
export type SpeechKey = 'cheerful'|'sleepy'|'shouty'|'soft'|'formal'|'chatty';
export interface SpeechStyleDef { id: number; key: SpeechKey; name: string }
export const TRAITS, FOODS, GAMES, FEARS, HABITS, SPEECH_STYLES, QUIRKS; // readonly arrays of the defs above
export const BASIC_FOOD_ID = 0;
export const NAME_SUGGESTIONS: readonly string[];  // ≥ 60 names, charset-valid, ≤ 12 chars
export const TUNING: { /* below */ };
export const CONTENT_TABLES: Record<string, readonly { id: number; key: string }[]>; // index.ts, for the fixture test
```

**Pinned content (IDs and keys are permanent):**
- **Species:** 1 `fox` "Fox" real; 2 `owl` "Owl" real; 3 `axolotl` "Axolotl" real; 4 `dragon` "Baby Dragon" fantasy; 5 `slime` "Slime" fantasy; 6 `mossling` "Mossling" fantasy. All have `starter: true`.
- **Forms:** IDs 1–4 per species, with 4 rare. Fox: 1 `red` (main orange, light cream, accent rose), 2 `arctic` (main frost, light cream, accent mint), 3 `shadow` (main dusk, light frost, accent rose, eye gold, outline deep plum), 4 `starlight` rare (main lavender, light frost, accent pink, pattern cream). Other species: designer's choice within the palette.
- **Patterns:** 0 `none`, plus IDs 1–3 per species. Fox: 1 `socks`, 2 `blaze`, 3 `tips-spots`. Other species: designer's choice.
- **Traits:** 1 greedy, 2 lazy, 3 brave, 4 shy, 5 dramatic, 6 mischievous, 7 cheerful, 8 cuddly, 9 dreamy, 10 grumpy, 11 curious, 12 energetic, 13 picky, 14 clumsy, 15 proud, 16 gentle, 17 chatty, 18 sneaky, 19 sleepy, 20 playful. Then 21 aloof and 22 clingy, both `rollable: false` (drift-only, M4).
  - `needsMul`: each value is between 0.7 and 1.3, with at most two needs per trait. Greedy is `{hunger: 1.3}` (the tests use it). Lazy is `{energy: 0.7, fun: 1.2}`. Sleepy is `{energy: 1.3}`. Energetic is `{energy: 0.8, fun: 1.2}`. The rest are the implementer's choice, or none.
- **Foods:** 0 `chow` "Chow" basic (hunger 30, fun 0). Then 1 glowberry, 2 sunfish, 3 honeycomb, 4 crunch-beetle, 5 moss-cake, 6 ember-pepper, 7 cloud-puff, 8 sea-kelp, 9 mushroom, 10 starfruit, each with hunger 45–60 and fun 5–15.
- **Games:** 1 snack-catch, 2 hop, 3 match.
- **Fears:** 1 thunder, 2 the-dark, 3 being-alone, 4 loud-noises, 5 water, 6 heights, 7 bugs, 8 ghosts.
- **Habits:** 1 hop, 2 doze, 3 fidget, 4 twinkle, 5 sway, 6 spin, 7 peek, 8 wiggle.
- **Speech styles:** 1 cheerful, 2 sleepy, 3 shouty, 4 soft, 5 formal, 6 chatty.
- **Quirks:** 1 begs-at-meals, 2 sleeps-anywhere, 3 hoards-shiny, 4 hides-from-new, 5 sneezes-at-flowers, 6 hums, 7 collects-pebbles, 8 counts-things.
- **`TUNING`:**
  - Needs: `hungerPerHour: 6, funPerHour: 5, energyPerHour: 4, sleepEnergyPerHour: 20, sleepHungerFactor: 0.5`
  - Eggs and coop: `hatchMs: 600_000, coopSlots: 4, incubatorSlots: 2, rareChance: 1/64`
  - Runaway: `runawayEnabled: false, runawayAfterMs: 259_200_000`
  - Care: `ballFun: 25, ballEnergy: 10, ballHunger: 5, ballMinEnergy: 15, patFun: 8, patCooldownMs: 600_000, favFoodFunBonus: 15, fullAt: 95`
  - Food supply and arrivals: `starterFoodEach: 2, adoptedNeeds: 80, backupNudgeMs: 1_209_600_000`
  - M4 (unused in M1): `babyToAdultMs: 259_200_000`

- [ ] **Step 1: Write the failing tests** in `src/data/content.test.ts`:
  - `every shipped id still exists with the same key`: for each `[table, id, key]` in `content-ids.v1.json`, `CONTENT_TABLES[table]` contains `{id, key}`.
  - `ids are unique within each table`.
  - `palette has exactly 16 colours and every form colour is 0..15`.
  - `each species has ≥ 2 normal forms, ≥ 1 rare form, and pattern 0 is none`.
  - `name suggestions use only the charset and are ≤ 12 chars`.
- [ ] **Step 2:** Run `npm test -- src/data`. Expected: FAIL.
- [ ] **Step 3:** Write the tables exactly as pinned above. Generate `content-ids.v1.json` once from `CONTENT_TABLES`, as an array of `[table, id, key]`, and commit it. From now on it only grows.
- [ ] **Step 4:** Run `npm test -- src/data`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(data): append-only content tables and tuning`

---

### Task 4: Core types and the pet generator

**Files:**
- Create: `src/core/types.ts`, `src/core/generate.ts`, `src/core/generate.test.ts`

**Interfaces:**
- Consumes: `Rng`, `createRng`, `Env` (Task 2); content tables and `TUNING` (Task 3).
- Produces (`types.ts`):

```ts
export type PetId = string; export type CoopId = string; export type EggId = string;
export type Stage = 'baby' | 'adult';
export type Size = 'small' | 'normal' | 'chonky';
export interface Stats { brawn: number; speed: number; wits: number; charm: number }      // 0..100
export interface Genes {
  speciesId: number; formId: number; patternId: number; size: Size;
  traits: [number, number]; favFood: number; hatedFood: number; favGame: number;
  fear: number; habit: number; speech: number; quirk: number;
}
export interface ParentRef { shortId: string; speciesId: number; name: string }          // shortId = first 8 hex of PetId
export interface Origin { coopId: CoopId; coopName: string; how: 'hatched' | 'copy' | 'egg' }
export interface Pet {
  id: PetId; name: string; seed: number; genes: Genes; stats: Stats; stage: Stage;
  bornAt: number; coopAgeMs: number; careScore: number; origin: Origin; lineage: ParentRef[];
}
export interface Needs { hunger: number; fun: number; energy: number }
export type Place = 'coop' | 'meadow';
export interface PetLife {
  needs: Needs; place: Place; updatedAt: number; lastCareAt: number;
  sleeping: boolean; lastPatAt?: number; ranAwayAt?: number;                              // ranAwayAt reserved for M2
}
export interface PetEntry { pet: Pet; life: PetLife }
export interface EggParent { genes: Genes; ref: ParentRef }
export interface Egg {
  id: EggId; speciesId: number; parents: EggParent[]; hatchSeed: number;
  origin: Origin; incubating: boolean; hatchAt?: number; arrivedAt: number;
}
export interface RegistryEntry { shortId: string; name: string; speciesId: number; parents: string[] }
export interface CoopState {
  coopId: CoopId; coopName: string; createdAt: number;
  pets: Record<PetId, PetEntry>; eggs: Egg[]; adoptedEggIds: EggId[];
  registry: Record<string, RegistryEntry>; inventory: Record<number, number>;
  lastTreatDay: number; settings: { muted: boolean; lastBackupAt?: number };
}
export type OpResult<T = {}> = ({ ok: true; coop: CoopState } & T) | { ok: false; error: string };
```

- Produces (`generate.ts`):

```ts
export function rollPet(a: { id: PetId; speciesId: number; seed: number; now: number;
  origin: Origin; name?: string; lineage?: ParentRef[] }): Pet;
export function rollChild(a: { id: PetId; egg: Egg; now: number }): Pet;
export function suggestName(rng: Rng): string;
export function shortIdOf(id: PetId): string;   // first 8 chars
```

**Roll rules:** the generator runs only at hatch. Its output is stored, so the order of rolls is free.
- **Form:** `chance(rareChance)` → a random rare form; otherwise a random normal form.
- **Pattern:** weighted, with `none` at 30% and the species' other patterns splitting 70% equally.
- **Size:** small 25, normal 50, chonky 25.
- **Stats:** each `range(10, 40)`.
- **Traits:** 2 distinct rollable traits.
- **Foods:** `favFood` and `hatedFood` are distinct non-basic foods.
- **Other genes:** `favGame`, `fear`, `habit`, `speech`, `quirk` are uniform picks.
- **Starting state:** `stage: 'baby'`, `coopAgeMs: 0`, `careScore: 0`, `bornAt: now`.
- **Name:** the `name` argument, otherwise `suggestName(rng)`.
- **`rollChild`:** use `createRng(egg.hatchSeed)`. If there are no parents, call `rollPet` for `egg.speciesId`. Otherwise use `parents[0]` (two-parent blending comes in M5):
  - rare is an independent `chance(rareChance)`;
  - otherwise the form is the parent's form with 70% probability if that form isn't rare, else a random normal form;
  - pattern inherited 60%; size inherited 50%;
  - personality and stats rolled fresh;
  - `lineage = egg.parents.map(p => p.ref)`, `origin = egg.origin`.

- [ ] **Step 1: Write the failing tests:**
  - `same seed gives the same pet` (deep equal).
  - `invariants hold over 2,000 seeds`: traits distinct and rollable; `favFood !== hatedFood` and neither is basic; stats in 10..40; form and pattern exist on the species; `sanitizeName(pet.name, 12) === pet.name`. Add this assertion in Task 5, once `sanitizeName` exists.
  - `rare rate is about 1 in 64`: in 64,000 `rollPet` calls, the rare count is between 700 and 1,300.
  - `child resembles parent`: across 2,000 hatch seeds from a parent with red form and socks pattern, the child's form equals the parent's between 70% and 90% of the time, and the pattern is inherited at least 55% of the time.
  - `rare parent does not pass rarity on`: with a rare parent, under 3% of 5,000 children are rare.
  - `child takes lineage and origin from the egg`.
- [ ] **Step 2:** Run `npm test -- generate`. Expected: FAIL.
- [ ] **Step 3:** Implement `types.ts` and `generate.ts` as specified.
- [ ] **Step 4:** Run `npm test -- generate`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): pet types and generator`

---

### Task 5: Names and share code v1

**Files:**
- Create: `src/core/names.ts`, `src/core/bytes.ts`, `src/core/sharecode.ts`, `src/core/names.test.ts`, `src/core/sharecode.test.ts`, `scripts/make-fixtures.ts`, `tests/fixtures/sharecodes.v1.json`

**Interfaces:**
- Consumes: types (Task 4), `getSpecies` and tables (Task 3), `hexToBytes`/`bytesToHex` (Task 2).
- Produces:

```ts
export const NAME_CHARSET: string; export const PET_NAME_MAX = 12; export const COOP_NAME_MAX = 16;
export function sanitizeName(input: string, max: number): string;   // may return ''
export type ShareKind = 'copy' | 'egg';
export interface SharePayload { kind: ShareKind; pet: Pet; senderCoopId: CoopId; senderCoopName: string; eggId?: EggId }
export type DecodeResult = { ok: true; payload: SharePayload } | { ok: false; error: 'corrupt' | 'newer-version' | 'unknown-content' };
export function encodeShareBytes(p: SharePayload): Uint8Array;
export function encodeShareCode(p: SharePayload): string;           // base64url, no padding
export function decodeShareCode(code: string): DecodeResult;
export function shareUrl(code: string): string;                     // `https://crittercoop.com/#/adopt/${code}`
export function extractCode(text: string): string | null;
```

- **`sanitizeName`:** NFD normalise; strip U+0300–U+036F; drop characters not in `NAME_CHARSET`; collapse runs of spaces; trim; slice to `max`; trim again.
- **`extractCode`:** take the text after `#/adopt/` or `%23/adopt/` if either is present, otherwise the whole text. Remove all whitespace, strip trailing characters outside `[A-Za-z0-9_-]`, and return `null` if fewer than 20 characters remain.
- **Decoded pet:** `origin = { coopId: senderCoopId, coopName: senderCoopName, how: kind }`. Times are restored to minute precision.

**Share code v1 byte layout (frozen at first deploy).** Big-endian; names are a u8 length (in characters) followed by `ceil(len*6/8)` bytes of 6-bit charset indices, packed MSB-first.

| Field | Size |
|---|---|
| format version = `1` | u8 |
| kind: `0` copy, `1` egg | u8 |
| pet ID | 6 bytes |
| sender coop ID | 4 bytes |
| flags: bit0 has-egg-id, bits1–2 parent count (0–2), bits3–7 must be 0 | u8 |
| egg ID (only if bit0) | 6 bytes |
| species, form, pattern | u8 ×3 |
| size (bits0–1: 0 small, 1 normal, 2 chonky) · stage (bit2: 0 baby, 1 adult) · bits3–7 must be 0 | u8 |
| seed | u32 |
| trait ×2, favFood, hatedFood, favGame, fear, habit, speech, quirk | u8 ×9 |
| brawn, speed, wits, charm (0–100) | u8 ×4 |
| careScore | i16 |
| bornAt, in minutes since `2026-01-01T00:00:00Z` | u32 |
| coopAge, in minutes | u32 |
| pet name | name |
| sender coop name | name |
| per parent: short ID (4 bytes), species (u8), name | — |
| reserved, must be `0x0000` | 2 bytes |
| CRC-16/CCITT-FALSE over all preceding bytes | 2 bytes |

- **Decode errors:**
  - bad base64, wrong length or bad CRC → `corrupt`;
  - version > 1, flag or size bits that must be 0 are set, or reserved ≠ 0 → `newer-version`;
  - a species, form, pattern, trait, food, game, fear, habit, speech or quirk ID unknown to this app → `unknown-content`.
- **Worst case** (egg, 12-character name, 16-character coop name, 2 parents with 12-character names) = 107 bytes.

- [ ] **Step 1: Write the failing tests:**
  - `sanitizeName("Zoë 🦊 the  Great!", 12) === "Zoe the Grea"`; `sanitizeName("🦊🦊", 12) === ""`; `sanitizeName("  Moon   barn ", 16) === "Moon barn"`.
  - `copy round-trips` and `egg round-trips with eggId`. Deep-equal after rounding `bornAt` and `coopAgeMs` to the minute and setting origin as above.
  - `worst case fits`: `encodeShareBytes(worst).length <= 120` and `shareUrl(code).length <= 200`.
  - `one changed character is corrupt`, `truncated is corrupt`, `'' is corrupt`, `'hello world' is corrupt`.
  - `version 2 is newer-version`; `non-zero reserved is newer-version` (build the bytes and recompute a valid CRC).
  - `species 200 is unknown-content`; `trait 99 is unknown-content`.
  - `extractCode` handles each of these:
    - the full URL;
    - the URL plus a trailing `.`;
    - the URL with `\n` inside the code;
    - `https://crittercoop.com/%23/adopt/CODE`;
    - the bare code;
    - `'hello'`, which gives `null`.
  - `shareUrl` uses `https://crittercoop.com/#/adopt/`.
  - `compatibility fixtures decode unchanged`: every `{code, payload}` in `sharecodes.v1.json` decodes to `payload`.
- [ ] **Step 2:** Run `npm test -- names sharecode`. Expected: FAIL.
- [ ] **Step 3:** Implement `names.ts`, `bytes.ts` (`ByteWriter`, `ByteReader`, `crc16`, `toBase64Url`, `fromBase64Url`) and `sharecode.ts`.
- [ ] **Step 4:** Write `scripts/make-fixtures.ts`. It rolls 6 deterministic pets (one per species, including a rare one, a 2-parent lineage and an egg) and writes `{code, payload}` pairs to `tests/fixtures/sharecodes.v1.json`. Run `npm run fixtures` once and commit the output.
- [ ] **Step 5:** Run `npm test`. Expected: PASS. Also add the `sanitizeName` assertion to Task 4's invariant test.
- [ ] **Step 6:** Commit: `feat(core): name charset and share code v1 with fixtures`

---

### Task 6: Needs and time

**Files:**
- Create: `src/core/needs.ts`, `src/core/needs.test.ts`

**Interfaces:**
- Consumes: types (Task 4), `TRAITS` and `TUNING` (Task 3).
- Produces:

```ts
export type Mood = 'happy' | 'ok' | 'sad' | 'miserable';
export function advance(entry: PetEntry, now: number): PetEntry;
export function moodOf(needs: Needs): Mood;          // average ≥70 happy, ≥40 ok, ≥15 sad, else miserable
export function needRates(pet: Pet): Needs;         // per-hour decay after trait multipliers (product of needsMul)
export function isEggReady(egg: Egg, now: number): boolean;
```

**Rules:**
- `elapsed = now - life.updatedAt`. If it's ≤ 0, return the entry unchanged, so a clock that went backwards changes nothing and `updatedAt` stays put.
- **Meadow:** set only `updatedAt = now`.
- **Coop, awake:** each need decreases linearly at its rate, floored at 0.
- **Coop, sleeping:** energy increases at `sleepEnergyPerHour` until it reaches 100, then the pet wakes. Calculate the crossing point exactly and continue awake for the rest of the time. Hunger decays at `rate × sleepHungerFactor`; fun doesn't change.
- **Ageing:** `coopAgeMs += elapsed` in the Coop only.
- **Neglect:** `careScore -= floor(hours during which any need sat at 0)`, clamped to i16.
- **Runaway:** if `runawayEnabled` and `now - lastCareAt ≥ runawayAfterMs`, set `ranAwayAt`. This is off in M1.

- [ ] **Step 1: Write the failing tests:**
  - `hunger drops 6 per hour`: 100 → 88 after 2 hours.
  - `greedy gets hungry faster`: with trait 1 (greedy), 100 → 84.4 after 2 hours.
  - `needs floor at 0 after 3 days`.
  - `meadow freezes needs and age`: after 5 days in the Meadow, needs and `coopAgeMs` are unchanged and `updatedAt` equals now.
  - `backward clock changes nothing`.
  - `sleep restores energy and wakes at full`: energy 40, sleeping, 4 hours later → energy 100, `sleeping === false`, and energy reflects 1 hour of awake decay after waking (96).
  - `coopAgeMs accrues only in the coop`.
  - `neglect lowers careScore`: hunger starts at 6, 10 hours pass → `careScore === -9`.
  - `no runaways in M1`: 5 days without care → `ranAwayAt` is undefined.
  - `moodOf thresholds`: averages of 70, 69.9, 40, 15 and 14.9 give happy, ok, ok, sad and miserable.
- [ ] **Step 2:** Run `npm test -- needs`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test -- needs`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): needs and time model`

---

### Task 7: Care actions and speech

**Files:**
- Create: `src/core/care.ts`, `src/core/speech.ts`, `src/core/care.test.ts`, `src/core/speech.test.ts`

**Interfaces:**
- Consumes: `advance` (Task 6); `getSpecies`, `FOODS` and `TUNING` (Task 3); `Rng` (Task 2).
- Produces:

```ts
export type Reaction = 'yum' | 'love' | 'yuck' | 'full' | 'happy' | 'sleepy' | 'awake' | 'too-tired';
export interface CareResult { entry: PetEntry; reaction: Reaction; changed: boolean }
export function feed(entry: PetEntry, foodId: number, now: number): CareResult;
export function pat(entry: PetEntry, now: number): CareResult;
export function playBall(entry: PetEntry, now: number): CareResult;
export function toggleRest(entry: PetEntry, now: number): CareResult;
export type SpeechContext = 'greet' | 'idle' | 'hungry' | 'tired' | 'bored' | Reaction;
export function speechContextFor(entry: PetEntry): SpeechContext; // lowest need <30 → hungry/bored/tired, else idle
export function say(pet: Pet, context: SpeechContext, rng: Rng): string;
```

**Rules:** every action first calls `advance(entry, now)`.
- **`feed`:**
  - sleeping → `sleepy`, no change;
  - `foodId === hatedFood` → `yuck`, no change;
  - hunger ≥ `fullAt` → `full`, no change;
  - favourite → add the food's hunger, plus fun + food fun + `favFoodFunBonus` → `love`;
  - otherwise → `yum`.
- **`pat`:** fun + `patFun` unless less than `patCooldownMs` has passed since `lastPatAt`. Either way the reaction is `happy`.
- **`playBall`:** energy < `ballMinEnergy` → `too-tired`. Otherwise fun + 25, energy − 10, hunger − 5 → `happy`.
- **`toggleRest`:** flips `sleeping` → `sleepy` or `awake`.
- **All actions:** values are clamped to 0..100. A change sets `lastCareAt = now`, and `careScore += 1` when the need being served was below 50 beforehand.
- **`say`:**
  - Pick from `LINES[context]`: at least 3 original lines per context, which may use `{name}`. For `idle`, use a quirk line 30% of the time.
  - Then apply the speech style:
    - cheerful: end with `!`
    - sleepy: lowercase, end with `…`
    - shouty: UPPERCASE
    - soft: lowercase, start with `…`
    - formal: prefix `Ahem. `
    - chatty: append a second idle line

- [ ] **Step 1: Write the failing tests:**
  - feeding the favourite gives `love`, caps hunger at 100 and sets `lastCareAt`;
  - feeding the hated food gives `yuck` with needs unchanged;
  - feeding at hunger 95 gives `full`;
  - feeding while asleep gives `sleepy`;
  - `careScore` goes up only when the need was below 50;
  - a second pat within 10 minutes adds no fun;
  - ball play with energy 10 gives `too-tired`;
  - a feed on an entry that's 2 hours stale applies decay first;
  - the shouty style is all caps;
  - the sleepy style is lowercase and ends with `…`;
  - `say` is deterministic for the same seed, is never empty, and never contains `{` or `}`;
  - `speechContextFor` with hunger 20 gives `hungry`.
- [ ] **Step 2:** Run `npm test -- care speech`. Expected: FAIL.
- [ ] **Step 3:** Implement, including the original line tables.
- [ ] **Step 4:** Run `npm test -- care speech`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): care actions and pet speech`

---

### Task 8: Coop operations (hatch, slots, adopt, share)

**Files:**
- Create: `src/core/coop.ts`, `src/core/coop.test.ts`

**Interfaces:**
- Consumes: Tasks 2–7.
- Produces:

```ts
export type CoopEvent = { type: 'hatched'; petId: PetId; place: Place } | { type: 'treat'; foodId: number };
export function newCoop(name: string, env: Env): OpResult;                                  // error 'bad-name'
export function tick(coop: CoopState, env: Env): { coop: CoopState; events: CoopEvent[] };
export function coopCount(coop: CoopState): number;
export function movePet(coop: CoopState, petId: PetId, place: Place, env: Env): OpResult;  // 'coop-full' | 'no-pet'
export function adopt(coop: CoopState, p: SharePayload, env: Env):
  OpResult<{ placed: 'coop' | 'meadow' | 'incubator' | 'basket'; petId?: PetId; eggId?: EggId }>; // 'already-have' | 'already-adopted' | 'own-egg'
export function makeShare(coop: CoopState, petId: PetId, kind: ShareKind, env: Env): { coop: CoopState; code: string };
export function feedPet(coop: CoopState, petId: PetId, foodId: number, env: Env): OpResult<{ reaction: Reaction }>; // 'no-food' | 'no-pet'
export function carePet(coop: CoopState, petId: PetId, action: 'pat' | 'ball' | 'rest', env: Env): OpResult<{ reaction: Reaction }>;
export function renamePet(coop: CoopState, petId: PetId, name: string): OpResult;          // 'bad-name'
export function renameCoop(coop: CoopState, name: string): OpResult;
export function dayIndex(now: number): number;                                               // floor(now / 86_400_000), UTC days
```

**Rules:**
- **`newCoop`:**
  - The name is sanitised; empty means `bad-name`.
  - Gives a starter egg with a random starter species, `parents: []`, `hatchSeed = env.randomU32()`, origin `{own coop, 'hatched'}`, incubating, `hatchAt = now + hatchMs`.
  - Inventory: `starterFoodEach` of every non-basic food.
  - `lastTreatDay = dayIndex(now)`.
- **`tick`:**
  - Advance every pet.
  - Hatch ready eggs with `rollChild`. A hatchling goes into the Coop if there's a free slot, otherwise the Meadow, starting with needs at 100 and the egg's origin.
  - Start waiting eggs (oldest `arrivedAt` first) while fewer than `incubatorSlots` are incubating.
  - If `dayIndex(now) > lastTreatDay`, add one random non-basic food and emit `treat`.
  - Register every new pet.
- **`adopt`:**
  - Errors, checked in this order:
    - a copy whose `pet.id` already exists → `already-have`;
    - a copy from your own coop → `already-have`;
    - an egg from your own coop → `own-egg`;
    - an egg whose `eggId` is in `adoptedEggIds` → `already-adopted`.
  - **Copy:** the pet arrives with needs at `adoptedNeeds` and goes into the Coop if there's room, otherwise the Meadow. It's registered along with its lineage parents.
  - **Egg:** `hatchSeed = hash32('egg', hexToBytes(eggId), hexToBytes(coop.coopId))`. `parents = [{ genes, ref }]` of the sender's pet, and `speciesId` is that pet's species. The egg goes into the incubator if there's room, otherwise the basket. Record the `eggId`, and register the parent pet and its own lineage, which gives grandparents.
- **`makeShare`:** advances the pet first; an egg gets a fresh `newEggId(env)`.
- **`feedPet`:** basic food is unlimited. A special food needs an inventory count above 0 (otherwise `no-food`), and is decremented only when the reaction is `love` or `yum`.
- **Registry:** keyed by `shortIdOf(id)`.

- [ ] **Step 1: Write the failing tests:**
  - `newCoop gives an incubating starter egg and 2 of each special food`; `'🦊' is bad-name`.
  - `tick hatches the egg after 10 minutes into the coop`, with lineage `[]` and origin `hatched`.
  - `a fifth hatchling goes to the meadow`.
  - `movePet to a full coop is coop-full`; meadow → coop works once a slot frees.
  - `adopting a copy places it in the coop`; adopting it again gives `already-have`; adopting your own pet's code gives `already-have`.
  - `two coops adopting one egg code hatch different pets of the same species`; the same coop twice gives `already-adopted`; your own egg gives `own-egg`.
  - `a third egg waits in the basket and starts when the incubator frees`.
  - `the registry records the egg parent's name and species`.
  - `feeding a special uses one; at zero it's no-food; chow is unlimited`.
  - `the daily treat arrives once per UTC day`.
  - `makeShare codes decode back`: a copy keeps the same pet ID, and an egg has `kind: 'egg'` and an `eggId`.
- [ ] **Step 2:** Run `npm test -- coop`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS (all of core).
- [ ] **Step 5:** Commit: `feat(core): coop operations, adoption and sharing`

---

### Task 9: Saving, multi-tab safety and backup

**Files:**
- Create: `src/store/db.ts`, `src/store/save.ts`, `src/store/backup.ts`, `src/store/tabs.ts`, `src/store/save.test.ts`, `src/store/backup.test.ts`, `tests/fixtures/save.v1.json`
- Modify: `scripts/make-fixtures.ts` (also writes `save.v1.json`)

**Interfaces:**
- Consumes: `CoopState` (Task 4), `newCoop`/`adopt`/`tick` (Task 8) for the fixture.
- Produces:

```ts
export const SAVE_SCHEMA = 1;
export interface SaveFile { schema: 1; revision: number; savedAt: number; coop: CoopState }
export type LoadResult = { status: 'ok'; save: SaveFile } | { status: 'empty' } | { status: 'unavailable' } | { status: 'newer' };
export function loadSave(): Promise<LoadResult>;
export function writeSave(coop: CoopState, baseRevision: number, now: number):
  Promise<{ ok: true; revision: number } | { ok: false; reason: 'stale' | 'unavailable' }>;
export function migrate(raw: unknown): SaveFile;       // throws SaveError with code 'newer' | 'invalid'
export function requestPersistence(): Promise<boolean>;
export function exportBackup(save: SaveFile): string;  // JSON: { app: 'crittercoop', ...save }
export function backupFileName(now: number): string;   // 'crittercoop-backup-YYYY-MM-DD.json'
export function parseBackup(text: string): { ok: true; save: SaveFile } | { ok: false; error: 'invalid' | 'newer' };
export function announceSaved(revision: number): void;                  // tabs.ts, BroadcastChannel 'crittercoop'
export function onOtherTabSaved(cb: (revision: number) => void): () => void;
```

**Rules:**
- **Storage:** one `idb-keyval` store (`crittercoop` / `save`), key `save`.
- **`writeSave`:** reads the stored revision inside the same transaction and rejects with `stale` if it isn't `baseRevision` (an empty store counts as 0). Otherwise it writes `revision + 1`.
- **Unavailable storage:** any IndexedDB open or transaction error maps to `unavailable` and never throws.
- **`migrate`:** schema 1 is validated and passed through (it must have `coopId`, `pets`, `eggs` and `inventory`). A schema above 1 → `newer`.

- [ ] **Step 1: Write the failing tests:**
  - `write then load round-trips`.
  - `an empty store loads as empty`.
  - `a stale write is rejected`: tab A writes from base 0 → revision 1; tab B writes from base 0 → `stale`.
  - `IndexedDB unavailable` (stub `indexedDB.open` to throw): `loadSave` gives `unavailable`, `writeSave` gives `unavailable`, and neither throws.
  - `schema 2 is newer`.
  - `parseBackup`: `'not json'` → invalid, `{}` → invalid, schema 99 → newer, an exported backup → ok and deep-equal.
  - `backupFileName(Date.UTC(2026,11,2))` is `'crittercoop-backup-2026-12-02.json'`.
  - `the v1 save fixture loads unchanged`.
- [ ] **Step 2:** Run `npm test -- store`. Expected: FAIL.
- [ ] **Step 3:** Implement. Extend `make-fixtures.ts` to write `save.v1.json` (a coop with a hatched pet, an adopted copy and an incubating egg), run `npm run fixtures`, and commit the result.
- [ ] **Step 4:** Run `npm test -- store`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(store): saves with revisions, multi-tab safety and backups`

---

### Task 10: Sprite rendering engine

**Files:**
- Create: `src/render/sprites.ts`, `src/render/recolor.ts`, `src/render/habits.ts`, `src/render/overlays.ts`, `src/render/petRenderer.ts`, `src/render/sprites.test.ts`, `src/render/habits.test.ts`

**Interfaces:**
- Consumes: `ROLE_ORDER`, `ROLE_KEY_RGB`, `PALETTE`, `FormDef`, `PatternDef`, `HabitKey` (Task 3); `PetEntry`, `Egg` (Task 4); `moodOf` (Task 6).
- Produces:

```ts
export type FrameKey = 'idle0' | 'idle1' | 'eat' | 'sleep' | 'happy' | 'sad';   // pet sheet order, 16×16 each
export type EggFrameKey = 'egg0' | 'egg1' | 'crack';                            // egg sheet order
export interface IndexedSprite { w: number; h: number; frames: Uint8Array[] } // role index per pixel, 0 = transparent
export function indexFromRgba(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array; // throws on an unknown colour
export function loadSpriteSheet(url: string, frameW: number, frameH: number): Promise<IndexedSprite>;
export function colorsFor(form: FormDef): (string | null)[];   // index 0 → null, then ROLE_ORDER → PALETTE colour
export type OverlayKey = 'heart' | 'zzz' | 'sparkle' | 'note';
export interface Pose { frame: FrameKey; dx: number; dy: number; flip: boolean; overlay?: OverlayKey; overlayDx?: number; overlayDy?: number }
export function habitPose(habit: HabitKey, tMs: number, phase: number, reducedMotion: boolean): Pose;
export function poseFor(entry: PetEntry, tMs: number, reducedMotion: boolean): Pose; // sleeping → 'sleep'+'zzz'; mood sad/miserable → 'sad'
export function sizeScale(size: Size, base: number): number;  // small base-1, normal base, chonky base+1, minimum 1
export function drawPet(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, y: number, base: number, tMs: number, reducedMotion: boolean): void;
export function drawEgg(ctx: CanvasRenderingContext2D, egg: Egg, x: number, y: number, base: number, tMs: number): void;
export function preloadSprites(): Promise<void>;   // loads public/sprites/*.png for SPECIES + egg + overlays
```

**Rules:**
- `phase = pet.seed % 10_000`, so pets aren't in sync.
- Every habit blinks (`idle1` for 150 ms roughly every 3.5 s).
- Habits, each in sprite pixels:
  - hop: a 300 ms hop to dy −3 every 2.4 s, with `heart` for 1 s after it;
  - doze: `sleep` frame for 60% of a 5 s cycle with `zzz`;
  - fidget: dx ±1 jitter for 600 ms of every 1.6 s;
  - twinkle: `sparkle` moving between 4 positions every 600 ms;
  - sway: dx sinusoidal ±1 over 3 s;
  - spin: `flip` for 400 ms every 4 s;
  - peek: dy +2 for 500 ms every 3 s;
  - wiggle: `idle0` and `idle1` alternating every 250 ms.
- `reducedMotion` keeps the frames and overlays but sets dx, dy and flip to 0.
- Painted frames are cached per `species:frame:form:pattern` on an offscreen canvas. The pattern's pixels are painted with the form's `pattern` colour, only where the frame isn't transparent.

- [ ] **Step 1: Write the failing tests:**
  - `indexFromRgba maps each key colour to its role index and alpha 0 to 0`.
  - `indexFromRgba throws on #123456` with the pixel coordinates in the message.
  - `colorsFor gives 9 entries with null first`.
  - `habitPose is pure`: the same arguments give the same pose.
  - `a hop returns to dy 0`: across one 2.4 s cycle, `min(dy) === -3` and `dy === 0` at the end.
  - `doze uses the sleep frame some of the time`.
  - `reduced motion zeroes movement`: dx, dy and flip are all 0 for every habit at 50 sample times.
  - `a sleeping entry poses as sleep with zzz`; `a sad mood poses as sad`.
  - `two pets with different seeds aren't in sync`.
  - `sizeScale('small', 1) === 1`.
- [ ] **Step 2:** Run `npm test -- render`. Expected: FAIL.
- [ ] **Step 3:** Implement. Canvas painting isn't unit-tested in jsdom; Task 11 checks it visually.
- [ ] **Step 4:** Run `npm test -- render`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(render): palette-swapped sprites and procedural habits`

---

### Task 11: Art for M1 (egg, 6 species, overlays, icon)

**Files:**
- Create: `art/sprites/{egg,fox,owl,axolotl,dragon,slime,mossling,overlays,icon}.txt`, `scripts/build-sprites.mjs`, `public/sprites/*.png`, `src/ui/dev/SpriteGallery.tsx`, `src/render/art.test.ts`
- Modify: `src/data/species.ts` (fill `pixels` for patterns; finalise form colours)

**Interfaces:**
- Consumes: the role chars and `FrameKey` order (Task 10).
- Produces:
  - `public/sprites/<speciesKey>.png`: a 96×16 sheet of 6 frames in `FrameKey` order.
  - `public/sprites/egg.png`: 48×16 (`egg0`, `egg1`, `crack`). The egg takes its colours from the species' form 1 and its pattern from `extra`.
  - `public/sprites/overlays.png`: `heart`, `zzz`, `sparkle`, `note`, each 8×8.
  - `public/icons/icon-{192,512}.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (180): a fox head on cream, scaled with nearest-neighbour.
  - A dev route `#/dev/sprites`, mounted only when `import.meta.env.DEV`, showing every species × form × pattern × size × habit, animated.

**Grid format:** blocks start with `# frame: <key>`, followed by 16 lines of 16 characters. `.` is transparent; `1`–`8` are the roles in `ROLE_ORDER` (1 outline, 2 main, 3 light, 4 accent, 5 eye, 6 shine, 7 pattern, 8 extra). `build-sprites.mjs` checks frame counts and sizes, maps each character to `ROLE_KEY_RGB`, and writes the PNGs with `pngjs`. The PNGs are what the app loads. If someone later edits a PNG by hand in a pixel editor, delete the matching `.txt` so there's only one source.

**Art direction:**
- Front-facing and chunky, with plum outlines (role 1) and a silhouette that's clearly different for each species. They must read at 4× on a phone.
- The fox matches the approved mockup fox (`.superpowers/brainstorm/*/content/pet-variety.html`).
- Frames: `eat` has an open mouth, `sleep` has closed eyes and a lower pose, `happy` has raised ears or limbs, and `sad` has drooped ones.

- [ ] **Step 1: Write the failing tests** in `src/render/art.test.ts` (node environment, `pngjs`):
  - `every species has a 96×16 sheet`.
  - `the egg sheet is 48×16`.
  - `every pixel is a role key colour or transparent` (reuse `indexFromRgba`).
  - `pattern pixels land on non-transparent idle0 pixels` for every species and pattern.
- [ ] **Step 2:** Run `npm test -- art`. Expected: FAIL.
- [ ] **Step 3:** Draw the grids, write `build-sprites.mjs`, and run `npm run sprites`.
- [ ] **Step 4:** Run `npm test -- art`. Expected: PASS.
- [ ] **Step 5: Visual check.** Run `npm run dev`, open `#/dev/sprites`, and take a Playwright screenshot. Compare it against the approved mockups: Cozy palette, plum outlines, crisp pixels, every habit visible. Fix anything that's off, then re-run Steps 3–4.
- [ ] **Step 6:** Commit: `feat(art): M1 sprites, overlays and app icons`

---

### Task 12: App shell, state, routing and onboarding

**Files:**
- Create: `src/ui/state.ts`, `src/ui/router.ts`, `src/ui/theme.css`, `src/ui/components/{PixelButton,Banner,NavBar,PixelCanvas}.tsx`, `src/ui/screens/{Onboarding,NewerSave}.tsx`, `src/ui/state.test.ts`, `src/ui/router.test.ts`, `src/ui/screens/Onboarding.test.tsx`
- Modify: `src/ui/App.tsx`, `src/main.tsx`

**Interfaces:**
- Consumes: Tasks 2–11.
- Produces:

```ts
export const coop: Signal<CoopState | null>;
export const storage: Signal<'ok' | 'unavailable' | 'newer'>;
export const lastEvents: Signal<CoopEvent[]>;
export function boot(env?: Env): Promise<void>;     // loadSave → signals; requestPersistence; preloadSprites; start tick loop
export function runOp<T>(op: (c: CoopState, env: Env) => OpResult<T>): Promise<OpResult<T>>;
export function createCoop(name: string): Promise<OpResult>;
export type Route = { name: 'home' } | { name: 'pet'; id: string } | { name: 'meadow' } | { name: 'adopt' }
  | { name: 'adoptCode'; code: string } | { name: 'share'; id: string } | { name: 'settings' } | { name: 'devSprites' };
export function parseRoute(hash: string): Route;     // unknown → home
export function useRoute(): Route;
export function navigate(hash: string): void;
```

**Rules:**
- **`runOp`:**
  1. Apply the op to the current coop and update the signal.
  2. Call `writeSave(next, revision)`.
  3. On `stale`: `loadSave()`, re-apply the same op to the reloaded coop, and save again (one retry), so the other tab's changes survive.
  4. On `unavailable`: keep playing in memory and set `storage = 'unavailable'`.
  5. `onOtherTabSaved` reloads the coop.
- **Tick loop:** runs on boot, every 15 s while `document.visibilityState === 'visible'`, and whenever the page becomes visible again. It calls `runOp((c, env) => { const r = tick(c, env); lastEvents.value = r.events; return { ok: true, coop: r.coop }; })`.
- **Theme:**
  - Cozy palette CSS variables, a `.notch` class (clip-path notched corners), and Pixelify Sans from `@fontsource`, bundled locally.
  - Buttons are at least 44 px tall.
  - Layout: a single column up to 480 px wide, centred on desktop.
- **Onboarding:**
  1. Title, plus "Name your coop" (a live-sanitised input, max 16 characters) and **Start**.
  2. The starter egg wobbling, with a countdown to hatching.
  3. After hatching: "Say hi to <name>!" with a rename field, then go to `#/pet/<id>`.
- **Storage states:** `storage === 'newer'` shows the blocking `NewerSave` screen ("This save is from a newer Critter Coop. Reload to update.", with a Reload button). `storage === 'unavailable'` shows a persistent banner: "Progress can't be saved in this browser. Install the app or leave private browsing to keep your pets."

- [ ] **Step 1: Write the failing tests:**
  - `parseRoute`: `'#/adopt/abc'` gives `adoptCode`/`abc`; `'#/pet/x1'` gives `pet`; `'#/nope'` gives `home`; `''` gives `home`.
  - `runOp keeps the other tab's change`: seed a save at revision 1 directly, as if another tab had written it with an extra pet, while state still holds revision 0. Run a rename op. The stored coop has both the extra pet and the new name.
  - `runOp with storage unavailable still updates state and sets storage`.
  - `onboarding cleans the coop name`: typing `Moon barn!` shows `Moon barn`, and Start creates a coop and shows the egg countdown.
  - `onboarding works with storage unavailable and shows the banner`.
- [ ] **Step 2:** Run `npm test -- src/ui`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(ui): app shell, state, routing and onboarding`

---

### Task 13: Coop scene, pet screen and sound

**Files:**
- Create: `src/ui/screens/{CoopScreen,PetScreen}.tsx`, `src/ui/components/{NeedsBars,TraitCard,SpeechBubble,FoodPicker,Scene}.tsx`, `src/ui/wander.ts`, `src/audio/sfx.ts`, `src/ui/screens/PetScreen.test.tsx`, `src/ui/wander.test.ts`, `src/audio/sfx.test.ts`

**Interfaces:**
- Consumes: `runOp`, `coop`, `navigate` (Task 12); `feedPet`, `carePet`, `movePet`, `renamePet` (Task 8); `say`, `speechContextFor` (Task 7); `drawPet`, `drawEgg` (Task 10); `moodOf` (Task 6).
- Produces:

```ts
export function wanderX(seed: number, tMs: number, width: number, spriteW: number): number;  // wander.ts, deterministic, within [0, width - spriteW]
export type SfxName = 'tap' | 'feed' | 'love' | 'yuck' | 'hatch' | 'play' | 'sleep' | 'error';
export const sfx: { play(name: SfxName): void; setMuted(m: boolean): void };  // Web Audio blips; AudioContext created lazily on first unmuted play
```

**Screens (follow the approved mockups):**
- **CoopScreen:**
  - A scene canvas with sky, clouds, ground and grass tufts. Up to 4 pets wander using `wanderX` and `poseFor`.
  - Incubating eggs show with a countdown, and waiting eggs show in a "basket" badge.
  - Tapping a pet goes to `#/pet/<id>`.
  - `NavBar`: Coop · Meadow · Adopt · Settings.
  - A toast for `hatched` and `treat` events.
- **PetScreen:**
  - Header: name, then species · size.
  - The pet canvas. Tapping the pet pats it.
  - A `SpeechBubble`: `say(pet, 'greet')` on open, then the action's reaction line, then `speechContextFor` every 20 s.
  - `NeedsBars`: Hunger, Fun and Energy in 8 segments each, coloured orange, rose and teal.
  - Buttons: **Feed** (a `FoodPicker` with Chow ∞ and specials with counts), **Play** (ball), **Rest/Wake**, **Share** (goes to `#/share/<id>`) and **To Meadow**.
  - A `TraitCard` laid out like the pet-variety mockup: trait chips, Loves, Hates, Fear, Habit, Quirk and 4 stat bars.
  - Rename is a tap on the name.
  - The matching sound plays for each reaction.
  - Respect `prefers-reduced-motion`: pass it as `reducedMotion`.

- [ ] **Step 1: Write the failing tests:**
  - `wanderX is deterministic and stays in bounds` over 1,000 times.
  - PetScreen: `feeding Chow raises the hunger bar and updates speech`; `feeding the hated special shows a yuck line and leaves the count unchanged`; `To Meadow moves the pet and returns to the coop`.
  - `muted sfx never creates an AudioContext` (spy on the constructor).
- [ ] **Step 2:** Run `npm test -- src/ui src/audio`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Then run `npm run dev`, open the app with Playwright at a 390×844 viewport, take screenshots of the Coop and a Pet screen, and check them against the mockups.
- [ ] **Step 5:** Commit: `feat(ui): coop scene, pet care screen and sound`

---

### Task 14: Meadow, settings and backup

**Files:**
- Create: `src/ui/screens/{MeadowScreen,SettingsScreen}.tsx`, `src/platform/install.ts`, `src/ui/screens/SettingsScreen.test.tsx`, `src/ui/screens/MeadowScreen.test.tsx`
- Modify: `src/ui/screens/CoopScreen.tsx` (backup nudge banner)

**Interfaces:**
- Consumes: `movePet`, `renameCoop` (Task 8); `exportBackup`, `parseBackup`, `backupFileName`, `writeSave` (Task 9); `runOp` (Task 12); `sfx` (Task 13).
- Produces:

```ts
export function isStandalone(): boolean;     // display-mode standalone or navigator.standalone
export function isIosSafari(): boolean;      // iPhone/iPad WebKit, not CriOS/FxiOS
export const installPrompt: Signal<null | { prompt(): Promise<void> }>;   // from beforeinstallprompt
```

**Screens:**
- **Meadow:** a grid of resting pets (a static `idle0` frame with name and species) with **Bring to Coop**. When the Coop is full, it's disabled and shows "Your coop is full (4/4)".
- **Settings:**
  - Coop name (rename) and a Sound on/off toggle (`settings.muted`).
  - **Back up:** downloads `backupFileName(now)` and sets `lastBackupAt`. There's also a **Copy backup text** button.
  - **Restore:** a file picker or pasted text, then the confirmation "This replaces your current coop. Continue?". On success, the save is replaced (written at the current revision) and the state reloads.
  - **Install:** an Install button when `installPrompt` is set. On iOS, if not standalone, show the steps "Tap Share → Add to Home Screen".
  - Storage status, and the version (`__APP_VERSION__`).
- **Backup nudge:** a banner on the Coop screen when the coop has at least 1 pet and `lastBackupAt` is missing or older than `backupNudgeMs` (14 days).

- [ ] **Step 1: Write the failing tests:**
  - `restoring a valid backup replaces the coop`.
  - `restoring a newer backup shows "This backup is from a newer Critter Coop" and leaves the coop unchanged`.
  - `restoring garbage shows "That isn't a Critter Coop backup" and leaves the coop unchanged`.
  - `Bring to Coop is disabled when the coop is full`.
  - `the backup nudge appears after 14 days and hides after a backup`.
- [ ] **Step 2:** Run `npm test -- Settings Meadow`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(ui): meadow, settings, backup and restore`

---

### Task 15: Share and adopt (QR, scanner, links)

**Files:**
- Create: `src/ui/screens/{ShareScreen,AdoptScreen,AdoptLinkScreen}.tsx`, `src/ui/components/{QrCode,QrScanner,PetPreviewCard}.tsx`, `src/ui/screens/AdoptLinkScreen.test.tsx`, `playwright.config.ts`, `e2e/share.spec.ts`, `e2e/care-backup.spec.ts`

**Interfaces:**
- Consumes: `makeShare`, `adopt` (Task 8); `decodeShareCode`, `extractCode`, `shareUrl` (Task 5); `isIosSafari`, `isStandalone` (Task 14); `runOp`, `coop`, `navigate` (Task 12); `drawPet` (Task 10).
- Produces: `playwright.config.ts`, which reads `BASE_URL` (default: `npm run build && npm run preview` as `webServer` at `http://localhost:4173`), uses the Chromium project, and runs at a 390×844 viewport.

**Screens:**
- **ShareScreen** (`#/share/<id>`):
  - Two big choices: **Send a copy** ("Your friend gets <name> exactly as they are now") and **Send an egg** ("Your friend gets an egg with <name>'s genes").
  - Choosing one runs `makeShare` and shows:
    - a QR code (`qrcode`, error correction `M`, margin 2, at least 240 px, pixelated);
    - the link text;
    - **Copy link** (`navigator.clipboard`, falling back to selecting the text);
    - **Share…** when `navigator.share` exists.
- **AdoptScreen** (`#/adopt`):
  - **Scan** uses `qr-scanner` on the camera. A result goes through `extractCode` and then to `#/adopt/<code>`.
  - **Paste link** is a text area that goes the same way.
  - If the camera is denied or unavailable, show "Camera not available. Paste the link instead." and focus the paste box.
- **AdoptLinkScreen** (`#/adopt/<code>`):
  - Decode errors:
    - `corrupt` → "This code looks broken. Ask your friend to send it again."
    - `newer-version` and `unknown-content` → "This pet needs a newer Critter Coop." with an **Update** button. For now it calls `location.reload()`; Task 16 switches it to `applyUpdate()`.
  - Otherwise show a `PetPreviewCard`: animated sprite, name, species, traits, "From <coop name>" and a "Copy" or "Egg" label.
  - What happens next depends on the browser:
    - **There's a coop here:** **Adopt** → `adopt` → go to the pet or the Coop. Errors show as "You already have <name>!", "You've already adopted this egg." and "That's your own egg!".
    - **No coop, iOS Safari, not standalone:** show a panel: "Critter Coop on your home screen keeps its own pets. 1. Open Critter Coop from your home screen. 2. Tap Adopt → Paste link." Include **Copy link** (copies `shareUrl(code)`) and a secondary **Or play here in Safari**, which leads to onboarding and then adoption.
    - **No coop otherwise:** onboarding, then adoption, with the pending code kept in `sessionStorage` (`crittercoop.pendingAdopt`) through onboarding.

- [ ] **Step 1: Write the failing tests:**
  - `AdoptLinkScreen shows the broken message for a corrupt code`.
  - `... shows the update message for a newer-version code`.
  - `... shows the home-screen panel on iOS Safari with no coop` (stub the user agent and `matchMedia`).
  - `... adopts with one tap when a coop exists`.
  - E2E `e2e/share.spec.ts`, using two browser contexts A and B and `page.clock`:
    1. A creates a coop and fast-forwards 11 minutes, so the pet hatches.
    2. A opens Share → Send a copy and reads the link text.
    3. B opens the link, completes onboarding, and adopts. B's pet screen shows the same name and species.
    4. A shares an egg. B opens the link and adopts, and the egg shows as incubating. B fast-forwards 11 minutes, and the hatchling's page shows "From <A's coop>".
    5. B opens the same egg link again and sees "You've already adopted this egg."
  - E2E `e2e/care-backup.spec.ts`:
    1. First launch → name the coop → fast-forward 11 minutes → hatch.
    2. Open the pet → Feed → Chow → the hunger bar has more filled segments than before.
    3. Settings → Back up (capture the download) → in a fresh context, Restore from that file → the same pet name shows on the Coop screen.
- [ ] **Step 2:** Run `npm test -- AdoptLink && npm run e2e`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(ui): share by QR or link, scan and adopt`

---

### Task 16: Installable, offline PWA

**Files:**
- Modify: `vite.config.ts`, `index.html`, `src/ui/App.tsx`, `src/ui/screens/AdoptLinkScreen.tsx` (the Update button calls `applyUpdate()` and then reloads)
- Create: `src/ui/components/UpdatePrompt.tsx`, `src/platform/sw.ts`, `e2e/offline.spec.ts`

**Interfaces:**
- Consumes: the icons (Task 11).
- Produces:

```ts
export const updateReady: Signal<boolean>;                        // sw.ts
export function applyUpdate(): Promise<void>;                     // used by UpdatePrompt and AdoptLinkScreen (Task 15)
```

**Config:**
- **`vite-plugin-pwa`:** `registerType: 'prompt'`.
- **Manifest:** `name` and `short_name` "Critter Coop", `start_url` and `scope` `/`, `display` standalone, `background_color` and `theme_color` `#fff4e0`, and the four icons (maskable marked).
- **Workbox:** `globPatterns: ['**/*.{js,css,html,png,woff2,svg}']`, `navigateFallback: '/index.html'`.
- **`index.html`:** a viewport meta tag with `viewport-fit=cover`, `theme-color`, `apple-mobile-web-app-capable`, an `apple-touch-icon` link and the title "Critter Coop".
- **UpdatePrompt:** "A new version of Critter Coop is ready." with an **Update** button.

- [ ] **Step 1: Write the failing E2E test** `e2e/offline.spec.ts`: load the built app, create a coop, wait for `navigator.serviceWorker.ready`, call `context.setOffline(true)`, reload, and check that the Coop screen shows the coop name.
- [ ] **Step 2:** Run `npm run e2e -- offline`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run e2e`. Expected: PASS. Also confirm `npm run build` lists `manifest.webmanifest` and `sw.js` in `dist/`.
- [ ] **Step 5:** Commit: `feat(pwa): installable offline app with update prompt`

---

## Phase B: Offline sparring (day-one beta)

**Spec:** `docs/superpowers/specs/2026-12-02-critter-coop-sparring-design.md` (owner-approved 2026-12-02). Its §11 is binding where it differs from earlier sections. Every task in this phase must read §4, §5 and §11, plus the sections it names.

**Phase constraints:**
- No network at any step.
- The simulation is pure and deterministic. Spar sim v1 and the kind-2 byte layout are frozen at the first deploy, together with share code v1.
- Copy and egg fixtures stay byte-identical.

### Task 17: Spar codes and the fight simulation

**Files:**
- Create: `src/data/spar.ts`, `src/core/spar.ts`, `src/core/spar.test.ts`, `tests/fixtures/spar.v1.json`
- Modify: `src/core/sharecode.ts`, `src/core/sharecode.test.ts`, `src/data/index.ts`, `scripts/make-fixtures.ts`, `tests/fixtures/content-ids.v1.json` (append only)

**Interfaces:**
- Consumes: `hash32`, `createRng`/`Rng`, `Pet`, `SharePayload`, `encodeShareCode`/`decodeShareCode` (unchanged behaviour, except that unknown kind → `newer-version`).
- Produces:

```ts
// sharecode.ts
export type Move = 'pounce' | 'guard' | 'trick';
export type Plan = [Move, Move, Move];
export interface SparPayload { pet: Pet; senderCoopId: CoopId; senderCoopName: string; plan: Plan; nonce: number; simVersion: number }
export type AnyDecodeResult =
  | { ok: true; kind: 'copy' | 'egg'; payload: SharePayload }
  | { ok: true; kind: 'spar'; payload: SparPayload }
  | { ok: false; error: 'corrupt' | 'newer-version' | 'unknown-content' };
export function encodeSparCode(p: SparPayload): string;   // throws like encodeShareCode on bad input
export function decodeAnyCode(code: string): AnyDecodeResult;
export function sparUrl(code: string): string;            // 'https://crittercoop.com/#/spar/' + code
// spar.ts
export type EffMove = Move | 'flinch';
export interface SparBeat { kind: 'event' | 'reveal' | 'moment' | 'clash' | 'score' | 'finale' | 'result'; round: 0 | 1 | 2 | 3; side?: 'a' | 'b'; key: string; moves?: [EffMove, EffMove]; points?: [number, number] }
export interface SparResult {
  a: SparPayload; b: SparPayload;          // canonical order (spec §11)
  rounds: { moves: [EffMove, EffMove]; points: [number, number] }[];
  points: [number, number]; finale: boolean; winner: 'a' | 'b';
  event: { key: string; round: 1 | 2 | 3 };
  log: SparBeat[]; key: string;            // key = `${lowNonceHex8}:${highNonceHex8}`
}
export function simulateSpar(x: SparPayload, y: SparPayload): SparResult;  // order of x, y irrelevant
export function pickPlan(pet: Pet, rng: Rng): Plan;                        // spec §4.5
export function sideOf(r: SparResult, mine: SparPayload): 'a' | 'b';
```

`src/data/spar.ts`:
- `SPAR_EVENTS`: 6 rows `{ id, key, fearKey, text }`, in the order of spec §4.3.
- `SPAR_TRAIT_EFFECTS`: keyed by trait key, numbers from §4.3.
- `SPAR_TUNING`: `{ critGap: 30, sameMoveLuck: 15, finaleLuck: 30, dramaticBonus: 10, tripChance: 0.25, dozeChance: 0.25 }`.
- `SPAR_EVENTS` IDs are append-only and added to the content-ids fixture.

- [ ] **Step 1: Write the failing sharecode tests**
  - Kind-2 round trip, where the decoded plan, nonce and simVersion are equal to the input.
  - The plan byte packs as round1 | round2 << 2 | round3 << 4: `['trick','guard','pounce']` gives `0b00_01_10`.
  - A move value of 3 → `corrupt`. Plan bits 6–7 set → `newer-version`. simVersion 0 → `corrupt`, 2 → `newer-version`.
  - The egg flag set on kind 2 → `corrupt`.
  - An unknown kind index 3 → `newer-version`, from both `decodeShareCode` and `decodeAnyCode`.
  - `decodeShareCode(sparCode)` → `newer-version`, so adopt never sees spar.
  - The worst-case spar code (2 parents, max-length names) is ≤ 120 bytes.
  - `sharecodes.v1.json` copy and egg fixtures still decode and re-encode byte-identically.
  - `extractCode`-style inputs are not this task's concern.
- [ ] **Step 2: Write the failing sim tests** in `spar.test.ts`:
  - Use a helper that builds payloads with chosen stats, traits, fear, plan and nonce.
  - **RPS table:** each of the 9 move pairs with equal stats and no traits gives the expected winner of the round.
  - **Critical:** a 30-point stat gap scores 2. A loser with ≥ 30 more stat makes a stand-off and scores 0.
  - **Same move:** decided by stat + luck. Equal totals score 0.
  - **Flinch:** loses to any move, and flinch vs flinch scores 0.
  - **Fear event:** a pet whose fear matches the drawn event flinches in that round. Brave doesn't.
  - **Trait effects:** each one from the §4.3 table. Clumsy and Sleepy fire at most once.
  - **Finale:** runs only when points are tied, and there is always a winner.
  - **Determinism:** `simulateSpar(x,y)` deep-equals `simulateSpar(y,x)`, and the same inputs give the same log.
  - **Fairness:** run the §11 model with 10 000 seeded matchups. Bands: moves ≤ 40% of decided rounds; side A 48–52%; +30 stats wins 55–85%.
  - `pickPlan` only returns valid moves and is weighted per §4.5. For example, a brave+grumpy pet picks pounce > 45% of the time over 3 000 draws.
- [ ] **Step 3:** Run `npx vitest run src/core/spar src/core/sharecode`. Expected: FAIL.
- [ ] **Step 4:** Implement, following the §11 contracts exactly: layout, canonical order, seed, RNG draw order, and when stat bonuses apply. Log text keys are stable strings such as `'clash.pounce-beats-trick'` and `'moment.trip'`, and the UI maps them to copy. Tune only `SPAR_TUNING`, the trait numbers and the §4.2 rules if the fairness bands fail, and record any change in the report.
- [ ] **Step 5:** Extend `scripts/make-fixtures.ts` to write `tests/fixtures/spar.v1.json`. It holds 8 fixed fights; each records both codes and the full `SparResult` minus the payload objects. Add a test that replays every fixture and deep-equals the result. Run `npm run fixtures` twice and confirm the output is byte-identical and `sharecodes.v1.json` is unchanged.
- [ ] **Step 6:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 7:** Commit: `feat(core): spar codes and deterministic fight simulation`

### Task 18: Spar rules, rewards, rivals and save fields

**Files:**
- Create: `src/core/sparOps.ts`, `src/core/sparOps.test.ts`
- Modify: `src/core/types.ts`, `src/data/tuning.ts`, `src/store/save.ts` (`migrate` defaults), `src/store/save.test.ts`, `tests/fixtures/save.v1.json` (regenerate; still schema 1, adding the new optional fields)

**Interfaces:**
- Consumes: Task 17 (`SparPayload`, `SparResult`, `encodeSparCode`, `decodeAnyCode`, `simulateSpar`, `pickPlan`, `sideOf`), `Env`, `OpResult`, `advance` (needs).
- Produces:

```ts
// types.ts additions (all optional; migrate fills defaults)
PetLife.spar?: { w: number; l: number; ribbons: number };
CoopState.rivals?: Rival[]; CoopState.sparSeen?: string[]; CoopState.sparDay?: number; CoopState.sparRewardsToday?: number;
export interface Rival { code: string; petId: PetId; name: string; speciesId: number; coopName: string; lastAt: number; w: number; l: number }
// tuning.ts additions
sparMinEnergy: 20, sparFun: 15, sparEnergy: 10, sparRewardsPerDay: 3, rivalsMax: 12, sparSeenMax: 50
// sparOps.ts
export type SparMode = 'friend' | 'practice' | 'rival';
export function canSpar(coop: CoopState, petId: PetId, now: number): { ok: true } | { ok: false; reason: 'no-pet' | 'in-meadow' | 'asleep' | 'tired' };
export function makeSparPayload(coop: CoopState, petId: PetId, plan: Plan, env: Env): SparPayload; // fresh snapshot via encode→decode, fresh nonce from env.randomU32()
export function opponentPayload(src: { pet: Pet; senderCoopId: CoopId; senderCoopName: string }, env: Env): SparPayload; // pickPlan with rng seeded by fresh nonce
export function checkFriendCode(coop: CoopState, code: string): { ok: true; payload: SparPayload } | { ok: false; error: 'corrupt' | 'newer-version' | 'unknown-content' | 'not-spar' | 'own-code' };
export function applySpar(coop: CoopState, input: { mode: SparMode; mine: SparPayload; theirs: SparPayload; myOtherPetId?: PetId; theirCode?: string }, env: Env):
  OpResult<{ result: SparResult; mySide: 'a' | 'b'; won: boolean; repeat: boolean; rewardFood?: number; ribbon: boolean }>;
```

**Rules** (spec §7 and §11):
- `applySpar` re-checks `canSpar` for each of your pets and returns `{ ok: false, error: reason }` if one fails.
- **Repeats:** if `result.key` is in `sparSeen`, return `repeat: true` with the coop unchanged.
- **Otherwise, apply:**
  - **Needs:** advance to now, then fun +15 (capped at 100) and energy −10 (floor 0) for each of your pets.
  - **Win/loss record:** update w/l.
  - **Ribbons:** +1 when the mode is friend or rival and you won.
  - **Rewards:**
    - The daily cap rolls over by local day, using the existing treat-day helper.
    - While under the cap, +1 random `SPECIAL_FOODS` food, picked by an rng seeded from `result.key`. `sparRewardsToday` +1.
  - **Rivals** (friend mode upserts by petId with the latest code; rival mode updates w/l and lastAt):
    - keep at most 12, dropping the oldest `lastAt` first;
    - push the key to `sparSeen`, keeping the last 50.
- **Practice:** both pets are yours. Both get needs and w/l, there's no ribbon, and the reward applies once.

- [ ] **Step 1: Write the failing tests** in `sparOps.test.ts`:
  - `canSpar` returns each reason.
  - `makeSparPayload` round-trips through `encodeSparCode`/`decodeAnyCode`, and two calls make different nonces.
  - `checkFriendCode` gives `own-code` when the sender coop ID equals yours, and `not-spar` for a copy code.
  - The needs deltas.
  - Ribbons: friend win +1, practice win +0.
  - The 4th spar of a day gets no food, and the next day the counter resets.
  - Applying the same pair twice → the second call gives `repeat: true` and the coop deep-equals the first result's.
  - The rival upsert replaces an older code, and the cap is 12.
  - `sparSeen` is capped at 50.
  - Tired or asleep → refused.
- [ ] **Step 2:** In `save.test.ts`: a schema-1 save without the new fields loads with the defaults (`rivals: []`, `sparSeen: []`, `sparDay: 0`, `sparRewardsToday: 0`), and `PetLife.spar` stays absent until the first spar.
- [ ] **Step 3:** Run the tests. Expected: FAIL. Implement. Regenerate the fixtures and confirm `sharecodes.v1.json` is unchanged.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(core): spar rewards, rivals and once-only results`

### Task 19: Spar art and sound

**Files:**
- Create: `art/sprites/spar.txt` (icons and bursts), `art/sprites/arena.txt` (event props)
- Modify: `scripts/build-sprites.mjs` (emits `public/sprites/spar.png`, `public/sprites/arena.png`), `src/render/overlays.ts` (or a new `src/render/sparArt.ts`), `src/ui/dev/SpriteGallery.tsx`, `src/render/art.test.ts`, `src/audio/sfx.ts`, `src/audio/sfx.test.ts`

**Interfaces:**
- Produces:

```ts
export type SparIcon = 'pounce' | 'guard' | 'trick' | 'flinch' | 'hit' | 'crit' | 'ribbon' | 'shield';
export function drawSparIcon(ctx: CanvasRenderingContext2D, icon: SparIcon, x: number, y: number, scale: number): void;
export type ArenaProp = 'thunder' | 'the-dark' | 'water' | 'loud-noises' | 'bugs' | 'ghosts';
export function drawArena(ctx: CanvasRenderingContext2D, w: number, h: number, prop: ArenaProp | null, tMs: number, reducedMotion: boolean): void;
export function preloadSparArt(): Promise<void>;
// sfx: SfxName gains 'clash' | 'whoosh' | 'cheer'
```

**Art:**
- `spar.png` is 8 icons at 8×8 each, so 64×8, in the order of the `SparIcon` union.
- `arena.png` is 6 props at 16×16 each, so 96×16, in the order of the `ArenaProp` union.
- The arena backdrop (meadow ground, rope ring posts) is drawn in code from palette colours.
- Both sheets use fixed palette colours, as the overlays do, with plum outlines and none black.

- [ ] **Step 1:** Extend `art.test.ts` with the sheet sizes, palette-only pixels, and that each icon and prop cell is non-empty. Extend `sfx.test.ts` so the new names play without throwing while muted or unmuted. Run them. Expected: FAIL.
- [ ] **Step 2:** Draw the grids, build them, and implement the draw functions and sfx (short synth blips, as the existing ones are).
- [ ] **Step 3:** Add a Spar section to the dev gallery with every icon at 4× and the arena with each prop. Screenshot it at 390×844 to `.superpowers/shots/` and Read it. Iterate until the icons read clearly at 3–4× (paw, shield, swirl, "!!").
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(art): spar icons, arena props and sounds`

### Task 20: Spar screens, links and offline e2e

**Files:**
- Create:
  - screens: `src/ui/screens/SparScreen.tsx` (plan + opponent choice + lock/QR/scan), `src/ui/screens/SparLinkScreen.tsx`
  - components: `src/ui/components/SparFight.tsx` (playback), `src/ui/components/SparResultCard.tsx`
  - copy: `src/ui/sparText.ts` (log key → copy)
  - tests: their tests, `e2e/spar.spec.ts`
- Modify:
  - routing: `src/ui/router.ts`, `src/ui/App.tsx`
  - screens: `src/ui/screens/PetScreen.tsx` (Spar button, with the disabled reason), `src/ui/screens/AdoptScreen.tsx`, `src/ui/screens/AdoptLinkScreen.tsx` (a spar code shows "That's a spar code. Open it from Spar." and a button to `#/spar/<code>`), `src/ui/screens/Onboarding.tsx`
  - other: `src/ui/sharing.ts` (use the existing `extractLink(text) → {route: 'adopt' | 'spar', code} | null` from Task 15; `PENDING_SPAR_KEY = 'crittercoop.pendingSpar'`), `src/ui/components/TraitCard.tsx` ("Ribbons: N")

**Interfaces:**
- Consumes: Tasks 17–19, `runOp` (all coop changes go through it), `QrCode`, `QrScanner`, `copyText`, `isIosSafari`/`isStandalone`.
- Produces:
  - routes `{ name: 'spar'; petId: string }` (`#/spar/pet/<petId>`) and `{ name: 'sparCode'; code: string }` (`#/spar/<code>`);
  - `sparLink(code)`: production gives exactly `sparUrl(code)`, anywhere else gives `location.origin + '/#/spar/' + code`.

**Behaviour** (spec §6):

**Plan step**
- Three slots, each cycling Pounce/Guard/Trick (big icons, ≥ 44 px), plus "Let <name> decide" (`pickPlan`).

**Opponent step**
- **Friend nearby**
  - **Lock plan:** re-checks `canSpar`, then builds `makeSparPayload` and shows the QR (`sparLink`) with Copy link, **Scan friend** (QrScanner) and Paste link.
  - Locked plans can't be edited. Start over makes a new payload.
  - Once the friend's code is scanned or pasted, `checkFriendCode` runs, then `runOp(applySpar …)`, then playback.
- **Practice:** pick another Coop pet that passes `canSpar`.
- **Rival:** a list from `coop.rivals`, newest first.

**Link flow** (`#/spar/<code>`)
- Validate with `checkFriendCode`, show the opponent card, then "Pick a pet to spar with <name>", then plan, Lock, fight, result.
- The result then shows "Show your code to <coopName> so they can watch too." with your QR.
- With no coop, stash the code and run onboarding, then return to the link.
- iOS Safari (not standalone) gets the same panel as adopt, with copy changed to "open Critter Coop and tap Spar → Scan".

**Playback** (`SparFight`)
- Plays `result.log` on a canvas, with your pet on the left (`sideOf`) facing the opponent on the right (flipped).
- Beat timing gives about 6–8 s per round.
- A narration strip and speech bubbles use each pet's speech style. Sound uses `clash`/`whoosh`/`cheer`.
- **Skip** jumps to the result.
- Reduced motion keeps only the reveal and narration.
- Playback never computes results; it only renders the log.

**Result**
- "<name> wins!", the points per round, and "+1 <food>" / "+1 ribbon" or "No rewards left today".
- When `repeat`, show "You've already had this fight. Here's the replay."
- Buttons: **Rematch** (back to the plan step with the same opponent), **Done**.

**Errors**
- `own-code`: "That's your own spar code."
- `not-spar`: "That's a pet code. Open it from Adopt."
- `corrupt`: "This code looks broken."
- `newer-version`: "Update Critter Coop to spar with this pet" plus the Update button (`applyUpdate`).
- Disabled reasons: "<name> is asleep", "<name> is too tired to spar", "<name> is resting in the Meadow".

- [ ] **Step 1: Write the failing unit tests**
  - The Spar button is disabled with each reason.
  - A practice spar end-to-end through `App` (real state, fake-indexeddb): playback renders, Skip shows the result, and needs, w/l and the reward persist.
  - Scanning or pasting your own code → own-code message.
  - A pet code pasted into Spar → not-spar message.
  - A spar code opened on `#/adopt/` → the redirect message.
  - A repeat fight → the replay message, with the coop unchanged.
  - A pending spar link survives onboarding.
- [ ] **Step 2: Write the failing e2e test** `e2e/spar.spec.ts`:
  1. Two browser contexts, A and B, each create a coop and hatch a pet (`page.clock`).
  2. Wait for the service worker, then `context.setOffline(true)` on both.
  3. A picks a plan and locks, and the test reads A's spar link from the Copy link field.
  4. B opens that link, picks a pet and plan, locks, and watches (Skip).
  5. The test reads B's link and A pastes it.
  6. Both pages show the same winner name and the same per-round points.
  7. A then runs a Practice spar while still offline (needs a second pet: hatch two eggs in A) → the result shows.
- [ ] **Step 3:** Run `npx vitest run src/ui && npm run e2e -- spar`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5: Visual check** at 390×844: screenshot the plan step, the locked QR, mid-fight and the result to `.superpowers/shots/`, Read them, and iterate until they match the Cozy look of the Pet screen.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run e2e`. Expected: all PASS.
- [ ] **Step 7:** Commit: `feat(ui): offline sparring with friends, practice and rivals`

---

### Task 21: Deploy to crittercoop.com and freeze the formats

**Files:**
- Create: `.github/workflows/deploy.yml`, `public/CNAME`, `docs/launch-checklist.md`
- Delete: `.github/workflows/ci.yml` (folded into `deploy.yml`)
- Modify: `README.md`

**Interfaces:**
- Consumes: everything above.
- Produces: the live site at `https://crittercoop.com/`, and the git tag `v0.1.0`, which marks the format freeze.

- [ ] **Step 1:** Write `deploy.yml`:
  - Triggers: `push` to `main` and `pull_request`.
  - Job `test`: `npm ci`, typecheck, unit tests, build, `npx playwright install --with-deps chromium`, `npm run e2e`, then upload `dist` with `actions/upload-pages-artifact`.
  - Job `deploy`: `needs: test`, only on `main`, `actions/deploy-pages`. Permissions `pages: write` and `id-token: write`; `concurrency: pages`.
- [ ] **Step 2:** Create `public/CNAME` containing exactly `crittercoop.com`. Run `npm run build` and check that `dist/CNAME` exists.
- [ ] **Step 3:** Commit and push: `ci: build, test and deploy to GitHub Pages`. **Ask the owner first**, then run `gh api -X POST repos/donaldsteele/crittercoop/pages -f build_type=workflow`.
- [ ] **Step 4:** Write `docs/launch-checklist.md` with the owner's manual steps, then hand it over and wait:
  - **Registrar DNS for `crittercoop.com`:** check the values against GitHub's "Managing a custom domain" docs before entering them.
    - `A`: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153
    - `AAAA`: 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153
    - `www`: `CNAME` to `donaldsteele.github.io`
  - **Registrar:** auto-renew on.
  - **GitHub account → Settings → Pages:** verify `crittercoop.com` (TXT record).
  - **Repo → Settings → Pages:** custom domain `crittercoop.com`, then **Enforce HTTPS** once the certificate is issued.
- [ ] **Step 5: Verify:**
  - `dig +short crittercoop.com` → the four `A` addresses.
  - `curl -sI https://crittercoop.com/` → `HTTP/2 200`.
  - `curl -sI https://www.crittercoop.com/` → a 301 to `https://crittercoop.com/`.
  - `curl -sI http://crittercoop.com/` → a redirect to https.
- [ ] **Step 6: Live smoke:** run `BASE_URL=https://crittercoop.com npm run e2e -- share`. Expected: PASS.
- [ ] **Step 7: Real-device checklist** (the owner runs it; record the results in `docs/launch-checklist.md`):
  - iPhone Safari → Add to Home Screen → open, create a coop, hatch;
  - Android Chrome → Install → same;
  - in-app scan of a QR shown on the other phone's screen → adopt;
  - iPhone Camera app scanning a QR → the Safari home-screen panel appears → Copy link → paste in the installed app → adopt;
  - airplane mode → reopen → the coop loads.
- [ ] **Step 8: Freeze:**
  - Confirm `git diff --stat <first fixture commit> -- tests/fixtures` shows only additions.
  - In the README, add "Frozen since v0.1.0: share code v1, save schema 1, content IDs (see `tests/fixtures/`). Never edit, only add."
  - `git tag v0.1.0 && git push --tags`, after checking with the owner.
- [ ] **Step 9:** Commit: `docs: launch checklist and format freeze`
