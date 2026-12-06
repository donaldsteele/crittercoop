# Account kit

Everything needed to set up Critter Coop's public accounts. Start with `checklist.md`.

| File | What it is |
|---|---|
| `checklist.md` | Step-by-step sign-up for Bluesky, Mastodon, itch.io and an optional Reddit account, plus where the posting tool's passwords go. |
| `bios.md` | Display name, short and long bios, and Mastodon profile fields. |
| `itch.md` | Every field and the description for the itch.io page. |
| `claims.md` | The only claims bios and posts may make, each checked against the live game, plus what never to claim, and the policy on being open about AI. |
| `avatar.png` | Profile picture, 400×400. Safe for a circle crop. |
| `banner.png` | Bluesky banner, 1500×500. The bottom-left is left clear for the avatar overlay. |
| `header.png` | Mastodon header, 1500×500 (the same art as the banner). |
| `itch-cover.png` | itch.io cover, 630×500. |
| `screenshot-1-coop.png` … `screenshot-4-sitter.png` | The real game at phone size: the Coop, a trip report, a Kitchen game, the pet sitter. |
| `gameplay.gif` | About 6 seconds of the Coop scene, 360 px wide. |
| `art.html`, `art.ts` | Draw the avatar, banner and cover with the game's renderers (`?art=avatar|banner|cover`). |
| `capture.ts` | Exports every image above. |

## Redrawing the images

```
npm run dev -- --port 5199
npm run build && npm run preview
node marketing/accounts/capture.ts
```

Run the first two commands in separate terminals, and keep both servers running for the third.

Screenshots come from a fresh browser with the frozen test save `tests/fixtures/save.m9.json` restored. That save is the fictional "Willow barn", so no personal save appears.

## Accounts

None created yet. Once they exist, record the handles here, never passwords:

- Bluesky:
- Mastodon:
- itch.io:
- Reddit:
