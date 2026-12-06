# Marketing

One folder per launch. Each one holds:

- `promo.html` and `promo.ts`, which draw the card with the game's own renderers (`src/render`, `Scene`)
- the card exported at two sizes:
  - `-wide.png`, 1200×630, for X, Facebook, LinkedIn, Discord and link previews
  - `-square.png`, 1080×1080, for Instagram, Threads, Mastodon and Bluesky
- `announcement.md`, with:
  - the main post
  - a short version for X and Bluesky
  - a one-liner
  - alt text
  - hashtags

| Folder | Launch |
|---|---|
| `beta/` | Open beta |
| `v0.11.0/` | Go anywhere: pet sitter and moving to a new phone |

`accounts/` holds the account kit: sign-up checklist, bios, the itch.io page, the claims list, and profile art and screenshots. See `accounts/README.md`.

`shared.ts` holds the shared helpers for card size, display-only pets, canvas setup and the ready signal. `tsc` type-checks this folder, so a renderer change that breaks a card fails the build gate.

## Each week, after the release is live

1. **Copy the folder.** Copy the latest folder to `marketing/vX.Y.Z/` and redraw the scene around that week's features. Use real sprites, real screen copy and the game palette:
   - plum `#3d2b40`
   - cream `#fff4e0`
   - rose `#e46a8c`
   - gold `#f7c84a`
   - teal `#6cc3b3`
   - mint `#cfe7e0`
   
   Use the Pixelify Sans font.
2. **Check the card.** Run `npm run dev` and open `/marketing/vX.Y.Z/promo.html?size=wide`, then `?size=square`. Check that nothing overlaps at either size.
3. **Export the card.** Screenshot `#card` at a 1200×630 viewport and at a 1080×1080 viewport, and save the PNGs into the folder. A page sets `body[data-ready]` once it has drawn.
4. **Write the post.** Write `announcement.md`. Keep the house claims true: no ads, nothing leaves the phone, plays offline. Every new feature must work offline before the post says it does.
5. **Commit it.** Commit the folder with the week's docs, then add the launch to the table above.
