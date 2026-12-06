# What Critter Coop may claim

Every bio, page and post uses only the claims below. When a release makes something new true, add a row. Never write a claim before its release is live.

Checked against the live game at v0.11.0 (2026-12-06).

| id | Wording | True since | Where it's true |
|---|---|---|---|
| `no-ads` | No ads. | v0.1.0 | There is no ad code. `scripts/check-dist.mjs` fails the build on any outside origin. |
| `no-account` | No account or sign-up. | v0.1.0 | There is no login. The save lives in the browser's storage on the phone. |
| `no-network` | Nothing leaves your phone. The game never talks to a server. | v0.1.0 | `scripts/check-dist.mjs` allows only crittercoop.com itself (the page and its files). The game makes no other requests. |
| `offline` | Plays fully offline once it's loaded or added to the home screen. | v0.1.0 | The service worker precaches every asset (`vite.config.ts`, `globPatterns`). |
| `free` | Free to play in the browser. | v0.1.0 | crittercoop.com, with no payments anywhere. |
| `install` | Add it to your home screen and it works like an app. | v0.1.0 (install card in v0.10.1) | PWA manifest, plus the install card on the Coop screen. |
| `qr-friends` | Swap pets and spar with friends by showing each other a QR code. No internet needed. | v0.1.0 (spar v0.2.0) | Adopt and spar codes are read by the camera, on the phone. |
| `species` | 13 species to hatch, plus 8 hybrids you can raise by combining two pets. | v0.2.0 | `src/data/species.ts`: 7 real, 6 fantasy, 8 hybrid. |
| `minigames` | 12 mini-games. | v0.6.0 | 8 play games (`GAMES` and `EXTRA_GAMES`) and 4 Kitchen games (`KITCHEN_GAMES`). |
| `kitchen` | Gather and cook snacks for your pets in the Kitchen. | v0.6.0 | Kitchen screen and `DISHES`. Never use the word "recipe". |
| `trips` | Send pets on trips and get their reports back. | v0.2.0 | Quest screen and expeditions. |
| `spars` | Friendly spars, a Sparring partner and a League of computer opponents. | v0.2.0 (League v0.3.0) | Spar screen and `src/data/league.ts`. |
| `bond` | Your pet's bond grows the more you care for it. | v0.7.0 | Bond. |
| `pet-sitter` | Going away? Leave your pets with the sitter. They stay just as you left them. | v0.11.0 | Settings → Going away?, `src/core/sitter.ts`. |
| `move-phone` | Move your coop to a new phone by QR code. No internet, no account. The old phone keeps its copy. | v0.11.0 | Settings → Move to a new phone, `src/store/transfer.ts`. |
| `beta` | In open beta. | 2026-12 | The owner's announcement. Remove this claim when the beta ends. |

## Never claim

- Endorsement by any military, government or other organization. Never use logos, insignia or unit names.
- "Works on every phone." Older browsers may lack features. Say "in your phone's browser".
- Any feature from the roadmap before its release is live.
- "Made by a big team", or anything about who made it beyond "a tiny team".

## Being open about AI

Critter Coop is built with the help of an AI coding assistant (Claude). Some communities and servers ban AI-made projects or require disclosure. Examples:

- peoplemaking.games forbids "LLM generated content, or vibecoded projects".
- mastodon.social requires that "use of generative AI must be disclosed".

Before posting anywhere, check the rules. Where disclosure is required, or where someone asks, say so plainly. Never post where AI-made projects are banned.
