# Critter Coop: Design

*Date: 2026-12-02. Status: draft for approval, reviewed by a builder check. "Critter Coop" is a working title; the web address is final (§4).*

Items marked **(call)** are decisions Claude made during the design conversation. The owner did not make them, and they can be overridden. Everything else was decided by the owner.

## 1. What this is, and why

Critter Coop is an original virtual-pet game with retro 8-bit pixel art. Players hatch eggs into a mix of real and fantasy creatures. They feed and play with them, send them on short expeditions, combine pairs to discover secret hybrid species, and pass pets to friends by QR code.

**Who it's for:** the owner and their friends first, and maybe the app stores later. Success means a friend opens a link on their phone, installs the app, hatches something, and swaps pets with the owner by QR code, without signing up for anything.

**What makes it special:**
1. **Every pet feels like an individual.** Two foxes from the same kind of egg differ in looks, stats, personality, likes, fears and mannerisms. The pet-variety mockup (§12) was approved as exactly the right depth.
2. **Pets travel between friends.** A pet can be sent as an exact copy or as an egg of a relative, and family trees grow as eggs pass around a group.

## 2. Goals, non-goals, anti-goals

**Goals (first version)**
- Plays in a browser on phones, tablets and desktops, and can be installed to the home screen or desktop. Works offline after the first load.
- Hosted free on **GitHub Pages** at the owner's domain **crittercoop.com**; the yearly domain renewal is the only cost. No server, no accounts, no login.
- Hatch → care → grow → expeditions → mini-games → combining → sharing, all working end to end.
- 12 base species plus about 8 to 10 secret hybrids, each with Egg, Baby and Adult forms.
- Share codes small enough to scan reliably from one phone screen to another.

**Non-goals (first version)**
- Accounts, cloud saves, online multiplayer, live trading.
- Push notifications or reminders (impossible without a server; see §4).
- App-store releases. The code must keep that path open (§10), but nothing ships to stores now.
- Branching evolutions, where care decides the adult form.
- Mix-and-match part fusion. The owner chose secret recipes instead, so sprites do **not** need to be drawn in swappable parts.
- Choose-your-path adventures. These are wanted later; leave room for them.
- Music, currency, shops, leaderboards, ads, analytics.

**Anti-goals (would count as failure even if the game technically works)**
- Pets dying permanently.
- Care feeling like a chore: too many live pets, or needs that drain too harshly.
- Players needing an account, a server, or a paid service to play or share.
- Share QR codes that phones struggle to scan.
- Pets that feel samey.
- An app update that breaks or changes pets people already have, or share codes friends already sent.
- Tracking, ads, or sending player data anywhere.
- Copying the look, characters or name of an existing commercial virtual-pet product. Everything is original.

## 3. Approaches considered

| Approach | Trade-offs | Verdict |
|---|---|---|
| **A. TypeScript web app (PWA) with canvas pixel rendering** | Small, fast download (well under 1 MB). Works offline. Deploys to GitHub Pages with no special setup. Reading pets from links and the camera is native to the web. Menus and journal pages are just HTML/CSS. Can be wrapped for iOS/Android later with Capacitor. Downside: no game engine, so animation and the mini-game loop are hand-written. That's modest work for this scope. | **Chosen** |
| B. Godot 4 exported to web | Great 2D and pixel tooling, exports everywhere. But the web build is tens of MB, which hurts the "text a friend a link" experience. Menu-heavy UI is clunkier, and link/camera handling needs a JavaScript bridge anyway. | Rejected |
| C. Flutter (+ Flame) | Strongest when the app stores come first. Heavier than A on the web, and the stores are only a "maybe later". | Rejected |

## 4. Constraints

- **No server.** GitHub Pages serves static files only. Each device keeps its own pets, and share links/QR codes are the only connection between players.
- **QR capacity.** A code that phones read reliably from another screen holds roughly 300 characters at most. Share codes must stay well under that (§7.3).
- **No reminders.** Without a server, a website cannot notify a player while it's closed. Neglect rules are tuned for that (§6.2).
- **iOS storage rules:**
  - Safari can delete a website's saved data after about 7 days without a visit. Installed home-screen apps are exempt, so the app should strongly encourage installing.
  - On iOS, a home-screen app's storage is **separate** from Safari's. A link opened from the iPhone camera opens in Safari, not in the installed app. The adoption flow must handle this (§7.4).
- **The address is final: `https://crittercoop.com/`.** The owner registered the domain on 2026-12-02. It's served by GitHub Pages from the repo `donaldsteele/crittercoop`.
  - Every share link and QR code has this address built in, and installed apps and their saves are tied to it. So the domain must **stay renewed forever, with auto-renew on**, and the site must never move to another address.
  - The app is served from the root of the domain (`/`), so there are no sub-path concerns.
  - `www.crittercoop.com` redirects to the bare domain.
  - The `donaldsteele.github.io/crittercoop/` address redirects to the custom domain automatically, but it must never appear in share links.
  - Pages has no fallback for unknown paths, so use hash routing.
- **Friends play early.** The owner and friends will keep real pets on the live site *before* the first version is finished. So from the **first public deploy**:
  - the share code format v1 is frozen;
  - the save format migrates forward and is never reset;
  - content tables (species, forms, patterns, traits, foods…) are append-only.

  The first milestone must therefore define the complete genome and share code layout up front, with fields or reserved space for everything planned (hybrid species IDs, trained stats, drifted traits, lineage, egg IDs, coop IDs), even if those features ship later.
- **Stability across versions.** A pet must look and behave the same after any app update. Its rolled attributes are stored with it, not re-rolled (§7.2).

## 5. The game

### 5.1 Coop and Meadow
- The **Coop** holds up to **4** live pets. Coop pets have needs, age, grow, go on expeditions, play mini-games and can be combined.
- The **Meadow** holds any number of resting pets. Time stands still there: no need loss, no ageing, no running away, no expeditions or play. Pets move between Coop and Meadow freely whenever there's a free Coop slot.
- On first launch the player names their coop (up to 16 characters). It's only a label shown on pets they share. **(call)**

### 5.2 Eggs, hatching and growth
- **Life stages:** Egg → Baby → Adult. No branching.
- The player starts with one egg. More eggs come from friends (shared eggs), expeditions (the place decides which species can appear), and combining.
- Eggs hatch after a short real-time wait while in the Coop (minutes, not hours). **(call; exact time left to the builder)**
- A pet is a Baby for about its first **3 days of Coop time**, then becomes an Adult. **(call)** Everything rolled at hatch carries through.
- At hatch the game suggests a name, and the player can rename the pet (up to 12 characters).
- *Added during planning:* pet and coop names use **letters A–Z and a–z, digits, space and hyphen** only. That's 64 symbols, packed at 6 bits each, so worst-case share codes stay under budget. It also suits a retro pixel font. Accented letters are simplified (é → e), and other characters are dropped.

### 5.3 Starting species (12)
- **Real:** fox, owl, axolotl, red panda, hedgehog, penguin
- **Fantasy:** baby dragon, phoenix, slime, jackalope, griffin, mossling (an original little moss creature)

The owner approved this list as a starting point. Adding or swapping species later must not break existing pets (§7.2).

### 5.4 Variation: the six layers (approved)
Each pet is rolled at hatch from a seeded random generator:
1. **Looks:** a colour form (each species has several), a pattern (for example socks, ear tips, spots, blaze; varies by species) and a size (small, normal, chonky). About **1 in 64** eggs hatches a **rare form** with a special palette and a visual effect, such as Nova's twinkling speckles.
2. **Stats:** Brawn, Speed, Wits, Charm. Each pet starts with its own spread. Mini-games train them, and expeditions check them.
3. **Personality:** 2 traits from a pool of about 20, for example Greedy, Lazy, Brave, Shy, Dramatic, Mischievous, Cheerful, Cuddly, Dreamy, Grumpy, Curious. Traits change how fast needs drop, how the pet reacts to food and play, and how its expedition stories turn out.
4. **Likes and fears:** a favourite food, a hated food, a favourite mini-game and one fear. The favourite food gives a big boost, the hated food is refused or gives little, and the fear can derail an expedition.
5. **Mannerisms:** an idle habit (hops, dozes off, fidgets, twinkles…), a way of talking (cheerful, sleepy lowercase, ALL CAPS, soft and trailing off…) and one quirk (hoards shiny things, begs at meals, sleeps in odd places, hides from new pets…).
6. **Shaped by care:** traits drift with how the pet is treated. A neglected pet can turn Aloof, and a pampered one Clingy. Two copies of the same shared pet slowly grow apart.

Speech bubbles appear now and then in the pet's own voice, built from templates filtered by its traits and way of talking.

### 5.5 Care
- **Needs:** Hunger, Fun, Energy, shown as segmented bars. Mood is worked out from the three and drives expressions and speech. **(call: three needs, matching the approved mockup)**
- **Actions:**
  - **Feed:** basic food is unlimited. Special foods come from expeditions.
  - **Play:** opens the mini-games.
  - **Rest:** a nap or lights-out to restore Energy.
  - **Pet/pat:** a small mood boost and a reaction animation.
- **No currency or shop** in the first version. **(call)**

### 5.6 Neglect: the "middle ground" (approved)
- Needs drop in real time while a pet is in the Coop, even when the app is closed.
- At empty, a pet is sad and grumpy but never dies.
- If a Coop pet goes about **3 days** without any care, it **runs away** and leaves a note. **(call: 3 days, because there are no reminders)** A **search expedition** can win it back. Meadow pets never run away.
- Care history feeds the trait drift in §5.4, layer 6.

### 5.7 Expeditions (Quest button)
- The player picks a place and the pet leaves for a real-time duration (roughly 15 minutes up to a few hours). It can't be cared for, played with or combined while away.
- Needs drain slowly while a pet is away, and the runaway clock is paused. **(call)**
- **Four places to start (call):** Mossy Woods, Crystal Caves, Cloud Peaks, Sunken Shore. Each has its own loot table and egg pool. For example, Mossy Woods gives fox, hedgehog and mossling eggs; Crystal Caves gives dragon, slime and axolotl eggs.
- **Results:** special foods, sometimes an egg, small trinkets for the Journal, and a short **story log** generated from templates. The log uses the pet's traits, stats and fear, for example *"Pip got distracted by a butterfly, then bravely chased off a slime. Found: 2 glowberries."* Stats affect how well it goes, and running into its fear can send the pet home early with less loot.
- The search expedition for a runaway pet uses the same system.
- Keep the expedition model open to adding choose-your-path adventures later.

### 5.8 Mini-games (Play button)
Mini-games are a stated target. Three to start: **(call)**
- **Snack Catch:** catch falling food. Trains Speed.
- **Hop:** a timing and jumping game. Trains Brawn.
- **Match:** memory pairs. Trains Wits.
- Charm is trained by petting and social actions. **(call)**

Personality shows during play. For example, a Lazy pet may give up early, and the favourite game gives a mood bonus. Playing raises Fun and trains the stat. Mini-games need touch, mouse and keyboard controls.

### 5.9 Combining and secret recipes (approved)
- Two **Adult** Coop pets can be combined. This lays an **egg**, and both parents stay. A short cooldown per pet stops spamming (for example 24 hours). **(call)**
- Friends' copied pets count as parents.
- **Secret recipes:** specific unordered species pairs hatch a hybrid species. The first version ships with about 8 to 10, each with its own Egg/Baby/Adult art, hidden in the Journal until discovered. Placeholder ideas the builder can change: Fox + Phoenix → Emberfox; Axolotl + Dragon → Wyrmlotl; Hedgehog + Mossling → Thistlehog; Owl + Jackalope → Hootalope; Penguin + Slime; Red panda + Griffin; Slime + Phoenix; Mossling + Axolotl.
- **Any other pair** hatches a baby of one parent's species (chosen at random) that blends both parents' colour forms, patterns, traits and quirks. Two parents of the same species give a slightly higher rare-form chance. Hybrids can be parents, but in the first version they only make blended babies. **(calls)**

### 5.10 Coop Journal
A collection log: every species and hybrid discovered (undiscovered ones shown as silhouettes), the recipes found, trinkets collected, and each pet's family tree.

### 5.11 Sound
Chiptune sound effects with a mute toggle that is remembered. No music in the first version. Audio starts only after a user gesture, as browsers require.

## 6. Time and rules

### 6.1 Time model
Needs, ageing, hatching and expedition progress are **calculated from stored timestamps** (the last update time plus elapsed time), not from timers running in the background. Opening the app catches everything up at once. Meadow time is excluded from ageing and needs.

### 6.2 Tuning
Starting rates should feel relaxed:
- Checking in a few times a day keeps a pet happy.
- One missed day makes it sad, not lost.
- About 3 days of total neglect makes it run away.

Personality changes the rates (a Greedy pet gets hungry faster). Exact numbers are left to the builder, with all of them kept in one tunable data file.

### 6.3 Clock changes
No anti-cheat. If the device clock moves backwards, clamp elapsed time to zero; don't punish. **(call)**

## 7. Sharing

### 7.1 Two ways to share (approved: sender chooses)
Every pet has a **Share** button with two choices:
- **Send a copy:** the pet as it is now (species, looks, name, stage, current traits after drift, stats, likes, mannerisms, origin and lineage). From then on each copy lives its own life.
- **Send an egg:** a new egg carrying this pet's genes. It's the same species with a family resemblance (looks inherited with some mutation), and a new seed means it rolls its own personality.
  - **The seed is rolled when someone adopts, not when the code is made. (call)** It comes from the egg code's egg ID mixed with the adopter's coop ID (a random ID made on first launch). So everyone who scans one group-chat link gets a *different* sibling, while one person scanning the same code twice gets the same egg and is told "You've already adopted this egg."
  - **A player can't adopt their own egg codes.** The code carries the sender's coop ID. **(call)**
  - **Rare forms are not passed on by single-parent eggs.** The egg makes the normal 1-in-64 roll, so a rare pet can't become an endless supply of rare eggs. There's no other limit on sending eggs; it's a game among friends. **(call)**

Only the pet travels. Items, food and Journal progress stay with the sender.

Each choice shows a **QR code** and a **copyable link** of the same code.

### 7.2 Genome and generator versioning
- A pet's identity is its **genome**: species ID, seed, every **rolled attribute stored explicitly** as an ID into an append-only table (colour form, pattern, size, traits, favourite and hated food, favourite game, fear, habit, way of talking, quirk), plus state that changes over time. That state is stage, birth time, drifted traits, trained stats, name, origin coop name and coop ID, a random pet ID, and **lineage**. Lineage means each parent's short ID, **name and species** (about 26 bytes). **(call)**
- **Family trees are one generation deep in a code and deeper on each device. (call)** Each device keeps a local registry of every pet it has ever owned or seen in a code (ID, name, species, look seed, parents). The Journal draws trees from that registry, so a tree grows deeper as more of the family passes through your coop. Ancestors you've never seen show as "?" silhouettes.
- *Changed during planning (2026-12-02):* the generator (the code that rolls a new pet) runs **only at hatch**, and its results are stored. So pets never depend on the roll code, and roll logic can be retuned freely without touching existing pets. Content tables stay **append-only**: entries are never reordered, removed or re-keyed, because stored IDs point into them. This costs about 13 bytes per code, and the budget still fits.
- Snapshot tests must lock this down (§11).

### 7.3 Share code format
- Binary-packed: version byte, kind (pet or egg), the genome fields, and a short checksum. Then base64url-encoded. Target **≤ 120 bytes before encoding**, which leaves room under the QR limit for the URL. A rough budget comes to about 95 bytes including parent names and species. Reserve a few spare bits or bytes for future fields.
- The code goes in the URL **fragment** (after `#`), for example `https://crittercoop.com/#/adopt/<code>`. That's about 32 characters plus about 130 for the code, roughly 160 in total, comfortably scannable. The browser never sends the fragment to GitHub, so pet data never reaches a server.
- If an older app gets a code with an unknown species or a newer version, it says "Update Critter Coop to adopt this pet" and lets the service worker update. It must never misread the code.

### 7.4 Adopting
- **In the app:** an **Adopt** button opens an in-app **camera scanner**, with **Paste link** as a fallback. This is the main path, especially on iPhone.
- **From a link** (the phone camera scans a QR, or someone taps a link in a chat): the page shows a preview card (sprite, name, species, traits, origin) with **Adopt**.
  - If this browser context already has a coop, the pet is adopted into it.
  - If it's iOS Safari (not the installed app), the page explains that the installed app keeps its own pets. It copies the link to the clipboard and tells the player to open Critter Coop from the home screen and tap Adopt → Paste. It also offers to start a coop right there in Safari for people who don't want to install.
  - If there's no coop yet anywhere, it walks the player through naming a coop, prompts them to install, and adopts the pet as their first.
- **Destination:** an adopted pet goes into a free Coop slot, otherwise into the Meadow. **(call)**
- **Duplicates:** adopting the same pet ID twice is blocked with a friendly message ("You already have Pip!"). Eggs are de-duplicated by egg ID per coop (§7.1). **(call)**
- **Origin label:** pets show where they came from ("Copied from Moonbarn's coop", "Hatched from an egg sent by Moonbarn"), which feeds the Journal's family trees.

## 8. Saving and backup

- Saves go in the browser's **IndexedDB**. The app calls `navigator.storage.persist()` to ask the browser not to evict them.
- The save format carries a schema version, with migrations for future changes.
- **Backup:** export the whole coop (Coop, Meadow, Journal, items, settings) as a downloadable file, and import it to restore. This covers new phones and the iOS Safari/home-screen split.
- The app prompts players to install (with instructions for iOS "Add to Home Screen") and nudges them to back up now and then. **(call)**

## 9. Look and feel

- **Art style: "Cozy 16-colour" (approved).** A fixed palette of soft, warm colours with **plum outlines instead of black**, softly notched pixel corners on panels and buttons, and a pixel font. The approved mockups are the reference (§12). Starting palette from the mockups, to be tuned by the builder within 16 colours: plum `#3d2b40`, deep plum `#2a1d2e`, cream `#fff4e0`, sand `#f3e2c4`, orange `#ef8f4f`, rose `#e46a8c`, pink `#f7a3b8`, gold `#f7c84a`, butter `#f7e39a`, teal `#6cc3b3`, mint `#cfe7e0`, leaf `#8fbf6a`, sprout `#b4d98a`, lavender `#9a8ae0`, dusk `#6a5a7a`, frost `#e6eef2`.
- **Sprites:**
  - Hand-drawn pixel art stored as small PNGs using fixed "role" colours (outline, main, light, accent, eye…). At runtime, each colour form or rare form maps roles to palette colours by swapping palettes.
  - Patterns are per-species overlay masks.
  - All art is drawn by Claude to start, and anyone can redraw it in a free pixel editor (Piskel, LibreSprite, Aseprite).
  - **Suggested sizes (call):** 16×16 Babies and 24×24 Adults, drawn at whole-number scales so pixels stay crisp.
- **Animation:** idle habits are mostly **procedural** (bobbing, hops, shakes, sways, and overlays such as hearts, Zs and sparkles, as in the mockup), so they work on any sprite without per-species frames. Each species still needs a few frames: idle, blink, eat, sleep, happy, sad. **(call)**
- **Screens:** Coop (the main screen, with up to 4 pets wandering a small scene), Pet detail (needs bars, Feed / Play / Quest / Share, traits card), Meadow, Journal, Bag (foods and trinkets), Adopt (scanner and paste), Settings (coop name, sound, backup/restore, install help). Exact layouts are left to the builder, within the approved style.
- **Usability:** large tap targets on phones, readable contrast, and gentler motion when the system's "reduce motion" setting is on.

## 10. Technology (decided: approach A)

- **TypeScript** with **Vite**. UI in **Preact**, which works like React but is tiny. **(call)** Pets, scenes and mini-games render to `<canvas>` with crisp pixel scaling.
- **Structure (suggested):**
  - `src/core/`: pure game logic with no UI (seeded RNG, pet generator, genome encode/decode, needs and time maths, growth, runaway, drift, recipes, blending, expedition resolution). Fully unit-tested.
  - `src/render/`: sprite loading, palette swapping, procedural animation.
  - `src/ui/`: Preact screens.
  - `src/data/`: species, traits, foods, places, story templates, recipes and tuning numbers, as data.
  - `public/sprites/`: PNGs.
- **PWA:** web manifest and a service worker (for example `vite-plugin-pwa`) for install and offline play, with an "update available" prompt.
- **Libraries:**
  - QR generation: a small QR library.
  - In-app scanning: `getUserMedia` plus a QR decoder library, using the browser's `BarcodeDetector` where available.
  - IndexedDB: a small wrapper.
  - Specific packages are left to the builder.
- **Hosting:** the GitHub repository `donaldsteele/crittercoop`, with a GitHub Actions workflow that builds, **runs the tests, and deploys to GitHub Pages only if they pass**, on every push to `main`. Vite `base` is `/`.
- **Custom domain setup (must be finished before any friend installs):**
  - A `CNAME` file containing `crittercoop.com` is committed in the published output.
  - At the registrar: apex `A`/`AAAA` records point to GitHub Pages' addresses, and `www` is a `CNAME` to `donaldsteele.github.io`. Check the current values in GitHub's Pages documentation at setup time.
  - In the repo's Pages settings: custom domain set and **Enforce HTTPS** on.
  - The domain is **verified** in the owner's GitHub account settings, which prevents takeover.
  - The registrar has **auto-renew** on.
- Friends play on this live site, so a broken deploy breaks their game. The content-ID fixture and the share code and save compatibility tests must pass before any deploy. **(call)**
- **Build order (call):** because friends play early, build a playable slice first: hatch, care, the full genome, sharing (copy and egg) and adopting, saving and backup. Then add expeditions, mini-games, growth to Adult, combining and recipes, and the Journal as further milestones. Each milestone is deployed live and must keep existing pets and codes working.
- **Later, app stores:** wrap with **Capacitor** for iOS/Android, which adds local notifications. iOS builds need a Mac and an Apple Developer account ($99/year); Google Play is a one-time $25. Keep platform-specific code behind small interfaces (storage, notifications, sharing) so this stays a wrap, not a rewrite.

## 11. Testing and done-ness

- **Unit tests (Vitest)** for `src/core`:
  - Genome encode/decode round-trips.
  - Share code size stays under budget for worst-case names.
  - **Content-ID fixture:** every content-table ID ever shipped still exists with the same key.
  - Needs and time maths, including big gaps and backward clocks.
  - Growth, runaway and Meadow freezing.
  - Recipe lookup (unordered pairs) and blending.
  - Expedition outcomes are deterministic given a seed.
  - **Compatibility fixtures:** a committed set of real share codes and save files from each released version. They must still decode and load identically in every later version.
- **End-to-end tests (Playwright):**
  - First launch → name coop → hatch → feed.
  - Share a copy → adopt it in a second, isolated browser profile.
  - Share an egg → hatch it there.
  - Backup → restore.
  - Offline reload.
- **Manual check before calling the first version done:** on a real iPhone and a real Android phone, install from the GitHub Pages URL, scan a QR code from another phone's screen with the in-app scanner, and adopt.

## 12. Reference mockups

Approved during brainstorming, in `.superpowers/brainstorm/` (not committed):
- `art-style.html`: option C, "Cozy 16-colour", was chosen.
- `pet-variety.html`: four foxes (Pip, Mochi, Rascal, Nova) showing the six variation layers, approved as "perfect".

## 13. Left to the builder

- All tuning numbers: decay rates, hatch time, expedition durations, loot and egg odds, drift thresholds, cooldowns.
- Exact screen layouts, the pixel font (open-licensed, bundled locally), and the final palette within the approved style.
- Drawing all sprites. Final hybrid recipe list and names. Story and speech templates. Food and trinket lists.
- The full trait pool (about 20) and the effect of each trait, colour forms and patterns per species.
- Specific npm packages beyond the core choices in §10.
- Mini-game details within the three named games.
