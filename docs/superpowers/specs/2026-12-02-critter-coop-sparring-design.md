# Critter Coop: Offline Sparring (design)

Date: 2026-12-02 · Status: proposed (builder-checked) · Extends: `2026-12-02-critter-coop-design.md` (the main spec stays binding wherever this doc is silent)

## 1. Intent

Some players are military personnel who often have no internet. The owner wants pets to **fight each other with no connection at all**, and wants it shipped as a **day-one beta feature** in the first public release.

It must be the most entertaining version possible within that limit. The chosen direction (owner, 2026-12-02) is **"secret plans and a fight you watch together"**:

1. Each player secretly picks their pet's three moves.
2. The players swap QR codes once.
3. Both phones play the same short animated fight.

Mind games come from the move choice. Personality, fears and stats make every fight different.

**Success:** two friends in a tent with no signal each open the installed app. They pick plans, scan each other's screens, watch the same fight on both phones, laugh at the owl panicking during the thunderclap, and tap Rematch.

## 2. Goals, non-goals, anti-goals

**Goals (beta)**
- Two-player sparring with **one QR swap each way** and no network, Bluetooth or server.
- Both devices compute **the same result** from the two codes, so no live link between them is needed.
- The fight is a 20–30 s animated playback with the pets' own voices, overlays and sound.
- Solo sparring for when nobody else is around:
  - **Practice** against your own coop-mates.
  - **Rivals**, a saved list of pets you have sparred before.
- Light rewards and a ribbon count, capped per day so sparring never becomes a chore or a grind.

**Non-goals (beta)**
- Turn-by-turn live play, online play, Bluetooth/WebRTC.
- Tournaments and brackets, which are planned for later.
- Training moves, items, levels, leaderboards and rankings.

**Anti-goals**
- Pets getting hurt, dying or losing anything they keep. It's sparring: everyone gets a snack, and nothing is taken away.
- Fights that need the internet at any step once the app is installed.
- Fights that come out differently on the two phones.
- A spar code being usable to adopt (copy) the pet. Spar codes are for sparring only.
- Changes to the frozen v1 copy/egg layouts (§5).

## 3. Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **A. Secret plan + one QR swap + deterministic playback** | One swap each way, and both phones show the same fight. The tactics come from guessing the other player's plan. | **Chosen** (owner) |
| B. Turn-by-turn with a QR swap per turn | More interactive, but about 6 swaps per fight is tedious. | Rejected |
| C. Auto-battle from stats only | One scan, but there are no choices, so it gets boring fast. | Rejected |
| D. WebRTC/Bluetooth link | Live play, but needs signalling or permissions, Web Bluetooth isn't on iOS, and it's fragile offline. | Rejected |

## 4. The fight

### 4.1 Moves (RPS core)
- There are three moves: **Pounce**, **Guard** and **Trick**.
- **Pounce beats Trick, Trick beats Guard, Guard beats Pounce.**
- Each move is backed by a stat: Pounce uses **Brawn**, Guard uses **Speed** and Trick uses **Wits**. **Charm** decides the finale.
- A **plan** is three moves, one for each of rounds 1–3, chosen in secret before the swap.
- The app offers a **"Let <name> decide"** button that fills the plan from the pet's personality (§4.5).

### 4.2 Resolving a round
For each round, take each pet's **effective move**: its planned move unless a moment (§4.3) turns it into **Flinch**. Then:
- **Different moves, one beats the other:**
  - The winner scores **1 point**. If its stat for the move is at least 30 more than the loser's stat for the loser's move, it scores **2 points** ("Critical!").
  - If instead the *loser's* stat is at least 30 more than the winner's, the round is a stand-off ("holds its ground!") and nobody scores.
- **Same move:** each side rolls stat + luck (0–15, seeded), and the higher total scores 1 point. If the totals are equal, nobody scores.
- **Flinch:** loses to any real move, and the other side scores 1 point. If both flinch, nobody scores.
- **Effective stats:** stats are the pet's stored 0–100 values plus any trait bonus (§4.3) for that round.

### 4.3 Moments: personality and fears
These make fights vary between the same two pets. Every chance roll uses the fight's seeded RNG.

**The arena event.** Each fight draws one event and one round (1–3) for it:

| Event | Triggers fear | Narration example |
|---|---|---|
| Thunderclap | thunder | "A thunderclap!" |
| Lights flicker | the-dark | "The lights flicker…" |
| Splash | water | "Splash!" |
| Crowd roars | loud-noises | "The crowd roars!" |
| A beetle wanders in | bugs | "A beetle wanders in." |
| Spooky mist | ghosts | "Spooky mist rolls in…" |

- A pet whose fear matches the event **Flinches** in that round, unless it is **Brave**.
- The fears *being-alone* and *heights* never trigger. That's intended: those pets are simply steady in the arena.

**Trait moments.** Stat bonuses (Brave, Sneaky, Proud, Energetic/Playful, Grumpy, Dramatic) apply in every round where their condition holds. Chance moments (Clumsy trip, Sleepy/Dreamy doze) fire at most once per fight. The data lives in `src/data/spar.ts`, and the numbers are tunable.

| Trait | Effect |
|---|---|
| Brave | Immune to fear flinches; +10 Brawn on Pounce |
| Sneaky | +15 Wits on Trick |
| Proud | +15 Speed on Guard |
| Energetic, Playful | +10 to all stats in round 1 |
| Grumpy | +10 Brawn in the round after it loses a round |
| Clumsy | 25% chance a Pounce trips (→ Flinch) |
| Sleepy, Dreamy | 25% chance to doze in round 3 (→ Flinch) |
| Dramatic | Each round lost adds +10 to its finale roll ("dramatic flop!") |

Other traits are flavour only: they pick speech lines.

### 4.4 Winning
- After 3 rounds, the side with more points wins.
- **If the points are tied, a Showoff finale decides it:** charm + luck (0–30) + dramatic bonus, highest wins. If the finale also ties, the seeded RNG picks the winner, so there is always a winner.

### 4.5 "Let <name> decide" and solo opponents
Personality-weighted, seeded plan picking, used by the button and by solo opponents:
- Each move starts at weight 1.
- **Pounce** +1 for each of brave, grumpy, energetic or playful.
- **Guard** +1 for each of gentle, shy, proud or lazy.
- **Trick** +1 for each of sneaky, mischievous, curious or clumsy.
- Each round is drawn from those weights.

### 4.6 Determinism
- `simulateSpar(a, b)` is pure and lives in `src/core/spar.ts`.
- **Inputs:** the two decoded spar payloads. Each has a pet snapshot, a plan and a 32-bit nonce.
- **Seed:** `hash32('spar', lowNonceBytes, highNonceBytes, petIdLow, petIdHigh)`.
- **Ordering:** the sides are put in a canonical order (sorted by nonce, then pet ID), so both devices run the identical simulation. The UI then shows "you" on the left.
- **Live fights use the code snapshots, never live pet state.** Your own side is simulated from **the exact payload you encoded**, so both phones have identical inputs.
- **Output:** a `SparLog`, an ordered list of beats such as `event`, `reveal`, `moment`, `clash`, `score`, `finale` and `result`. Each beat carries text keys and numbers. The UI only animates the log; it never decides anything.
- Golden fixtures (`tests/fixtures/spar.v1.json`) lock the simulation. **The simulation is versioned like the share code:** once released, `spar v1` results for a given pair of codes must never change. Retuning means a new simulation version selected by a code field, never editing v1 behaviour.

## 5. Spar codes

- Spar codes use **share code v1 with a new kind: `spar` = kind index 2.** Kind 2 has never been written, so the frozen copy and egg layouts (indices 0 and 1) and their fixtures stay byte-identical.
- **Layout:** the same body as a `copy` code (pet snapshot, sender coop ID and name), followed by:
  - 1 byte: the plan, as 3 moves × 2 bits (0 = Pounce, 1 = Guard, 2 = Trick; 3 is invalid → `corrupt`).
  - 4 bytes: the nonce, random per locked plan.
  - 1 byte: the simulation version (1).
  - 4 bytes: replyTo, 0 for an opener or the nonce of the code being answered (added in the final review; see §11).
- The worst case is the copy worst case + 10 bytes, which must stay ≤ 120 bytes; the test asserts it.
- **URL:** `https://crittercoop.com/#/spar/<code>`.
- An older app that sees an unknown kind index must already report `newer-version`, never `corrupt`. The T5 decoder treats an unknown kind as `corrupt`, so that branch must change to `newer-version` before the first deploy, with a test.
- **`adopt` rejects** `spar` payloads with the error `not-adoptable`. The Adopt screen says "That's a spar code. Open it from Spar."
- Opening `#/adopt/<spar code>` shows that same message and a button to `#/spar/<code>`.

## 6. Flow and screens

**Spar entry**
- The pet screen gets a **Spar** button.
- It is enabled when the pet is in the Coop, awake and has energy ≥ `sparMinEnergy` (20). Otherwise it is disabled with the reason ("Pip is too sleepy to spar").

**SparScreen `#/spar`**
1. **Choose the plan.** There are three slots, each cycling Pounce/Guard/Trick with big icons, plus "Let <name> decide".
2. **Choose the opponent:**
   - **Friend nearby:** "Lock plan" freezes the plan, makes the nonce and encodes the code.
     - The screen shows **your spar QR**, with a **Scan friend** button below it that opens the in-app scanner (Paste link is the fallback).
     - The plan can't be changed once locked; "Start over" makes a new nonce.
   - **Practice:** pick one of your other Coop pets. Its plan comes from §4.5.
   - **Rival:** pick a saved rival. Its plan comes from §4.5, seeded by a fresh nonce.
3. After scanning a friend's code, or picking a solo opponent, go to playback.

**Spar links `#/spar/<code>`**
- These are for when the camera app scanned a spar QR, or someone tapped a link.
- If the coop exists, the screen shows the opponent card and asks "Pick a pet to spar with <name>". Then plan → Lock → **the fight plays immediately**, followed by "Show your code to <owner> so they can watch too." with your QR.
- With no coop yet, the code is stashed in `crittercoop.pendingSpar` and onboarding runs first, as with adopt links.
- In iOS Safari, the same "open the installed app" guidance as adopt applies.

**Playback `SparFight`**
- The arena is drawn on a canvas, with both pets facing each other (the right-hand pet is flipped).
- Move icons pop over each pet at the reveal.
- Pounce hops forward, Guard flashes a shield and Trick does a spin-swap.
- Hit, Flinch and Critical bursts are shown with overlays.
- There is a narration strip, and speech bubbles use each pet's speech style.
- Each round lasts about 6–8 s, and the full fight about 20–30 s. A **Skip** button jumps to the result.
- With reduced motion on, there are no hops or shakes, only the reveal and narration.

**Result**
- The screen shows "Pip wins!" or "Mochi wins!" with ribbons, the points per round and the rewards.
- Buttons: **Rematch** (back to plan choice with the same opponent; a friend rematch needs a new swap), **Save rival** (automatic for friends) and **Done**.

## 7. Effects, rewards, rivals

**Needs**
- Each pet you own that took part gains **fun +15** and spends **energy −10** (`sparFun`, `sparEnergy`).
- In Practice both pets are yours, so both are affected. Friends' and rivals' pets are snapshots, so nothing changes for them.

**Rewards**
- A rewarded spar gives **1 food** to you, picked by seed from the starter foods. Winning also adds **1 ribbon** to your pet.
- Rewards apply to the first `sparRewardsPerDay` (**3**) spars per local day, across all modes; later spars still play but give no reward.
- **Ribbons only come from friend and rival spars, not Practice**, so they can't be farmed against your own pets.

**Save (schema 1, additive)**
- `PetLife.spar?: { w: number; l: number }`
- `CoopState.rivals?: Rival[]`, where `Rival = { code: string; petId; name; speciesId; coopName; lastAt; w; l }`.
  - The list holds at most 12, and the oldest `lastAt` is dropped first.
  - Rivals are keyed by petId, and a newer code replaces the stored one.
- `CoopState.sparDay?: number` and `sparRewardsToday?: number`.
- The fields are optional, and `migrate` defaults them, so existing saves load unchanged.

**Pet card:** shows "Ribbons: N".

**Ownership**
- Your own spar code can't be used against you. A scanned code whose sender coop ID equals yours gives "That's your own spar code."
- Sparring a copy of your own pet that a friend holds is fine.

## 8. Art and sound

- **Move icons:** 8×8 pounce paw, guard shield, trick swirl and flinch "!!".
- **Overlays:** hit burst, critical star, ribbon.
- **Arena backdrop:** a ring of rope posts on the meadow ground, plus small sprites for each event (cloud bolt, beetle, mist, splash).
- All of it uses the Cozy 16-colour palette, with art grids under `art/sprites/` built by `build-sprites.mjs` and shown in the dev gallery.
- **Sound:** new short synth sfx for `clash`, `whoosh` and `cheer`, reusing `sfx.ts`.

## 9. Testing

**Unit tests**
- Plan bit packing and the encode/decode round trip for kind 2.
- Copy and egg fixtures stay byte-identical.
- A size budget test.
- Unknown kind gives `newer-version`.

**Simulation tests**
- The RPS table, stand-off and critical scoring, same-move rolls, and the finale.
- Every trait moment and every fear event, including the Brave immunity.
- Determinism: the same codes in either order give an identical log.
- A golden `spar.v1.json` with 8 or more fixed fights.
- A fairness smoke test over 10 000 seeded random matchups:
  - no move wins more than 40% of all rounds;
  - neither side order wins more than 52% of fights;
  - a pet with every stat 30 higher still loses at least 25% of fights to good guessing.

**Ops tests**
- The needs effects, the reward cap and day rollover, rival insert/replace/cap, and the own-code rejection.
- Adopt rejects `spar` codes.

**e2e (Playwright)**
- Two browser contexts, each with a coop and a hatched pet.
- **Both set offline** (`context.setOffline(true)`) after the app is installed and cached.
- They exchange spar codes via links, and each sees the same winner name and round scores.
- A Practice spar works offline.

## 10. Calls made by the designer (for the owner to check)
- Always a winner: a tie goes to the Showoff finale, then to the seed. This keeps fights exciting.
- Three rounds, so a fight lasts about 25 s.
- The stand-off and critical threshold is a stat gap of 30, so stats matter but guessing matters more.
- 3 rewarded spars a day, with ribbons only from friends and rivals.
- Spar codes can't adopt.
- Tournaments come later.

## 11. Precise contracts (settled after the builder check)

These lock what the golden fixtures freeze. Where §11 differs from an earlier section (§5 adopt rejection, §7 ribbon storage, §9 fairness numbers), §11 wins.

**Byte layout of kind 2 (spar)**
- The bytes up to and including the lineage entries are exactly the copy layout.
- The egg flag must be 0; if it's set, the code is `corrupt`.
- Then come, in this order:
  - **plan u8**: bits 0–1 = round 1, bits 2–3 = round 2, bits 4–5 = round 3. Any move value of 3 → `corrupt`. Bits 6–7 set → `newer-version`.
  - **nonce u32**: big-endian, the ByteWriter default.
  - **simVersion u8**: 0 → `corrupt`; >1 → `newer-version`.
  - **replyTo u32**: big-endian. 0 for an opener; otherwise the nonce of the locked code this code answers. Any value is valid. It is **not** a sim input: it never feeds the seed, the side order (except through the encoded-bytes tie-break, which only applies to identical nonces and pet IDs) or any roll.
- Then the reserved `u16 = 0` and the CRC, exactly as in copy codes.
- **Decoder change before the first deploy:** an unknown kind index gives `newer-version`, not `corrupt`.
- The worst-case size test asserts that a spar code with 2 parents and maximum-length names is ≤ 120 bytes (it is 111).

**Openers and replies (amendment, final review, 2026-12-02; before the first deploy)**
- **Producing replyTo.** A code locked on the Spar screen before any exchange is an **opener** (replyTo 0). On a spar link (`#/spar/<code>`), when you answer a friend's code by picking a pet and locking a new plan, your new code is a **reply**: replyTo = the friend's nonce. Practice and rival opponents are always openers.
- **Receiving rules** (in core: `checkFriendCode(coop, code, lockedNonce)` and `applySpar`'s `lockedNonce`, where `lockedNonce` is the nonce of your current locked plan or null):

  | Incoming code | Local lock | What happens |
  |---|---|---|
  | replyTo ≠ 0, equals my locked nonce | matches | The fight runs with my locked payload automatically (the "Watch with your locked plan" path); no pick path is offered. |
  | replyTo ≠ 0 | missing or doesn't match | Refused with `'wrong-reply'`: "This code answers a different plan. Swap new codes to spar." |
  | replyTo = 0 (opener) | any | As before: with a lock, watch with it (or pick a different plan after the warning); without one, pick a pet and plan. |

  `applySpar` also refuses a reply unless the payload it fights for you is the locked one (`mine.nonce === lockedNonce`).
- After any friend fight, your code stays on the result: a reply you just made ("Show your code to <coop> so they can watch too.") or your locked code ("If <coop> hasn't scanned yours yet, show them this.").

**Future versions**
- Phones stay offline for a long time, so a future app must keep **emitting simVersion-1 codes** (or let the user fall back to them) for as long as v1 clients may be in the field; a code with simVersion > 1 is `newer-version` to a v1 app.
- `simulateSpar` will dispatch on the payloads' simVersion: both codes in a fight must carry the same simVersion, and each version keeps its own frozen rules, tables and golden fixtures (`spar.v1.json` for v1).

**Types**
- Spar is **not** added to `ShareKind`.
- `SharePayload` gains an optional `spar?: { plan: [Move, Move, Move]; nonce: number; simVersion: number }`. The decoded `kind` is reported through a new `DecodeResult` payload field: `kind: ShareKind | 'spar'`.
- **Simpler shape:** export a separate `decodeAnyCode(code)` returning `{ kind: 'copy' | 'egg', payload } | { kind: 'spar', payload: SparPayload }`. `decodeShareCode` keeps its exact current behaviour and returns `newer-version` for kind 2, so existing callers and `adopt` never see spar payloads. (`not-adoptable` is then a UI message on the Adopt screen when `decodeAnyCode` says spar.) **This is the chosen shape.**
- `SparPayload = { pet: Pet; senderCoopId; senderCoopName; plan; nonce; simVersion }`.
- The decoded pet's origin is `{ coopId: sender, coopName: sender, how: 'copy' }`. It is display-only, because spar pets are never stored as pets.
- `extractCode` accepts both `#/adopt/` and `#/spar/`.

**Determinism contract (spar sim v1)**
- **Canonical side order:** compare the nonces as unsigned integers, lower first. If equal, compare pet IDs (hex strings) lexicographically. If those are also equal, compare the encoded spar bytes lexicographically. Fully identical codes are a self-fight, which the UI refuses.
- **Seed:** `hash32('spar-v1', nonceLow, nonceHigh, petIdBytesLow, petIdBytesHigh)`. The nonces are passed as numbers (hash32 feeds u32 LE). The pet ID bytes are the 6 decoded raw bytes.
- **RNG:** one `createRng(seed)` stream, drawn in exactly this order:
  1. arena event index (uniform over the 6 events);
  2. event round (1–3);
  3. for rounds 1, 2 and 3, in order: side A then side B, each drawing only the rolls it needs, in this order:
     1. doze check (only if Sleepy/Dreamy, round 3, not yet fired);
     2. trip check (only if Clumsy, effective move Pounce, not yet fired);
     3. same-move luck (only when the moves are equal);
  4. finale: luck A, luck B, then one tie-break draw only if still equal.
- Stat bonuses never draw.
- **Golden fixtures** record the input codes and the full log.

**Practice and rival payloads**
- Every opponent goes through `encodeSpar` → `decodeAnyCode`, so rounding and clamping are identical for live and solo fights.
- **Your own side** is always a freshly encoded snapshot with your plan and a fresh nonce.
- **Practice opponent:** a freshly encoded snapshot of the coop-mate with a §4.5 plan and a fresh nonce.
- **Rival opponent:** the stored rival code's pet snapshot, re-encoded with a §4.5 plan and a fresh nonce. `Rival.code` stores the last code received, for the snapshot only.

**Ribbons and once-only application**
- `PetLife.spar?: { w; l; ribbons }`. `w`/`l` count all fights including Practice; `ribbons` counts friend and rival wins only.
- Each applied fight records its key `low-nonce:high-nonce` (hex) in `CoopState.sparSeen?: string[]`, keeping the last 50.
- A fight whose key is already in `sparSeen` replays the playback but changes nothing: no needs, no rewards, no w/l, no rival update, no cap use. Reloading or rescanning a link is therefore harmless.

**When effects apply**
- Energy and awake are checked at **Lock** (friend) or at **Start** (solo), for every one of your pets in the fight. In Practice that means both.
- Effects (needs, rewards, w/l, rival) apply **once when the result is computed**. That happens before playback, so Skip and leaving mid-playback still count.
- Backing out after Lock and before the fight costs nothing.

**Fairness test model**
- Over 10 000 seeded matchups of random pets with random plans (uniform moves):
  - no single move wins more than 40% of decided rounds;
  - the canonical side A wins 48–52% of fights.
- **Stat-advantage check:** pet X = pet Y + 30 on every stat (capped at 100), both with uniform random plans. X must win between 55% and 85%. That shows stats matter but guessing still matters.

**Rewards**
- Food comes from `SPECIAL_FOODS` (the non-basic foods), picked by seed.
- Baby pets can spar.
- The e2e test uses Playwright `context.setOffline(true)`, which the existing harness supports.

**Amendment (Task 17, 2026-12-02; locked by `spar.v1.json`)**
- **Per-round draw order:** A doze, A trip, B doze, B trip, then A luck and B luck (same-move only). The literal "A then B" order was impossible, because whether A needs luck depends on B's trip.
- **Tuning that meets the fairness bands:** `sameMoveLuck` 50 and `finaleLuck` 60. All other numbers are as in §4.
- **Measured over 10 000 matchups:**
  - Rounds won by each move: pounce 32.7%, guard 33.3%, trick 34.0%.
  - Side A won 49.4% of fights.
  - A pet with +30 on every stat won 80.9% of fights.
