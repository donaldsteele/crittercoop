# Critter Coop roadmap: weekly releases v0.11 to v0.18

Agreed with the owner on 2026-12-05. There are 15 features, released in 8 weekly themed phases. Each phase is its own launch, and each needs the owner's own go-ahead ("build and release") before it ships.

| Week | Version | Theme | Features | Status |
|---|---|---|---|---|
| 1 | v0.11.0 | Go anywhere | #5 Pet sitter mode: pets don't change while you're away. #6 Move a coop to a new phone offline, by a loop of QR codes. | Live 2026-12-05. Launch kit in `marketing/v0.11.0/`. |
| 2 | v0.12.0 | Game night | #1 Pass-and-play tournament: up to 8 pet codes, live spars on one phone. #4 Same-phone two-player mini-games. | Live 2026-12-06. Launch kit in `marketing/v0.12.0/`. |
| 3 | v0.13.0 | Your pet's story | #14 Postcards (save a picture of your pet). #13 Pet diary. (#9 Family tree dropped: the Journal already has it.) | Live 2026-12-08. Launch kit in `marketing/v0.13.0/`. |
| 4 | v0.14.0 | Friends, further | #2 One-time gift codes (food, dish, trinket). #3 Team trips with a friend's pet. | Live 2026-12-24. Launch kit in `marketing/v0.14.0/`. |
| 5 | v0.15.0 | Dress up | #10 Hats and accessories. #8 Achievements wall (titles). | Live 2026-12-24. Launch kit in `marketing/v0.15.0/`. |
| 6 | v0.16.0 | Festivals | #11 Weekly themed festivals (date-seeded, offline). #15 Comfort settings (big text, high contrast, slower games). | Live 2026-12-24. Launch kit in `marketing/v0.16.0/`. |
| 7 | v0.17.0 | Seasons | #12 The Meadow follows the real season, with seasonal foods and a seasonal trip spot. | Live 2026-12-24. Launch kit in `marketing/v0.17.0/`. |
| 8 | v0.18.0 | Home sweet coop | #7 Coop decorating (the largest feature). | Live 2026-12-24. Launch kit in `marketing/v0.18.0/`. |

## Why this order

- Offline and military players come first. Pet sitter and phone moves help people who are away or without internet.
- Hats come before festivals, so festivals have rewards to give.
- Date-based scheduling (festivals) comes before seasons.
- Decorating comes last, because decorations drop from every earlier system.
- Weeks 1 and 4 add new code kinds: transfer frames, and gift and team codes. Those formats are append-only once released.

## How each week is built

1. **Design.** Write a spec in `docs/superpowers/specs/YYYY-MM-DD-critter-coop-<theme>-design.md`.
2. **Plan.** Write a plan in `docs/superpowers/plans/`. It has Global Constraints, a Review Focus and about 5 tasks. The last task always covers the frozen fixture, e2e tests and the version bump.
3. **Build.** Work on a branch `feat/<theme>` off `next`. Each task gets one implementer, then one task review. At the end there is one whole-branch review on the strongest model, one fix wave and one re-review.
4. **Check in a browser.** Run the dev server at a 360 px width before release.
5. **Release.**
   1. Open a PR into `next` and merge it.
   2. Open a PR from `next` to `main` and merge it.
   3. Watch the Deploy run.
   4. Grep the live bundle on crittercoop.com for the version.
   5. Run `gh release create vX.Y.Z --target main`.
6. **Marketing.** Once the release is live, make the week's launch kit in `marketing/vX.Y.Z/`: a wide and a square card drawn with the game's own art, plus `announcement.md` with posts and alt text. Follow the steps in `marketing/README.md`. Commit only the card images (the rest of `marketing/` stays local by `.gitignore`), and send the cards and text to the owner.

## Rules that never change

- **Frozen formats.** These never change:
  - share code v1
  - spar sim v1
  - `SAVE_SCHEMA = 1`
  - every existing file in `tests/fixtures/`
  - the league table
  - existing rows of content tables
  - `species.ts`
  - transfer format v1
- **New things are added, never changed.** New save fields are optional and validated. A backup that v0.1.0 can't read safely says schema 2.
- **Offline only.** The game has no network calls and no ads.
- **Navigation.** Use `navigate()`, never `location.hash`.
- **Kitchen wording.** The Kitchen never says "recipe".

## Closing note

All 8 weeks are built, with 14 of the 15 planned features (#9 was dropped in week 3). The frozen formats and fixtures now run to m18. Any later work starts a new roadmap and keeps every rule above.
