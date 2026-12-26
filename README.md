# Critter Coop

A retro pixel-art virtual pet PWA. TypeScript, Vite, Preact.

## Scripts

- `npm run dev` - dev server
- `npm run build` - typecheck and production build
- `npm test` - unit tests (Vitest)
- `npm run typecheck` - TypeScript check
- `npm run e2e` - Playwright tests in `e2e/`
- `npm run icons` / `npm run fixtures` - app icon and fixture generators

## Format freeze

Frozen since v0.1.0: share code v1 (including spar kind 2), spar sim v1, save schema 1, and content IDs (see `tests/fixtures/`). Never edit, only add.

Frozen since v0.2.0: `*.m2`–`*.m5` fixtures and `backups*.m6.json`; backup file schema 2 (a future stored-schema bump must use backup schema 3+).

## License

Critter Coop's code and art are free for **non-commercial use** under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). For commercial use, contact the owner through the repository.
