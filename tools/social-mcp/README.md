# social-mcp

A small local MCP server that posts owner-approved announcements for Critter Coop to Bluesky and, once set up, Mastodon. It is not part of the app build. Claude Code registers it as `social` (see `.mcp.json` at the repo root), so the tools appear as `mcp__social__*`.

## Setup

1. `cd tools/social-mcp && npm install`
2. Create `~/.config/critter-coop/credentials.json` (or point `CRITTERCOOP_SOCIAL_CREDENTIALS` at another file):

   ```json
   {
     "bluesky": { "handle": "crittercoop.bsky.social", "appPassword": "xxxx-xxxx-xxxx-xxxx" },
     "mastodon": { "server": "https://mastodon.example", "handle": "crittercoop@mastodon.example", "accessToken": "..." }
   }
   ```

   Either platform can be left out. A Mastodon token of `PASTE-TOKEN-HERE` counts as not set up. Use a Bluesky app password, never the account password.
3. `chmod 600 ~/.config/critter-coop/credentials.json`. The server refuses to start if group or others can read the file.
4. Restart Claude Code in the repo so it picks up `.mcp.json`. The server runs with `node tools/social-mcp/src/server.ts` (Node 22.18 or newer strips the types itself; there is no build step).

## Tools

| Tool | What it does |
|---|---|
| `draft_post` | `text`, optional `textByTarget`, `targets` (default both), `images` (`path` + `alt`). Checks limits, saves a draft in `drafts/` (git-ignored) and returns the id, the hash and an exact per-target preview (text, count against the limit, each image's file, size and alt text). Posts nothing. Targets without credentials are listed as unavailable. |
| `publish_post` | `id`, `hash`. Re-reads the draft and the image files, recomputes the hash and refuses on any mismatch. Checks the signed-in account matches the credentials handle. A published draft records its URLs and cannot be published again. |
| `recent_posts` | `target`. The account's latest posts. Read-only. |
| `delete_post` | `url`. Deletes one of the configured account's own posts. Refuses any other URL. |
| `read_replies` | `target`, optional `since`. Replies and mentions. Read-only. |

Limits: Bluesky 300 graphemes, 4 images, 1,000,000 bytes per image (refused, never resized). Mastodon 500 characters, 4 images. Every image needs alt text.

## The approval rule

Claude publishes only after the owner says so in chat about the exact draft. Any edit makes a new draft with a new hash, and needs a new approval. The project permission rule also asks before `publish_post` and `delete_post`.

## Tests

`npm test` and `npx tsc --noEmit` inside this folder. Tests use temp files with fake credentials and mock `fetch` and `@atproto/api`. They never touch the network and never post.

## Notes

- Mastodon's `Idempotency-Key` is the draft's content hash. An identical post within about an hour returns the earlier status instead of making a new one.
- Bluesky posts get a fixed record key stored in the draft before the first attempt, so a retry after a lost response finds the existing post instead of making a second.
- Images must be `.png`, `.jpg`, `.jpeg`, `.gif` or `.webp` with matching file contents, and can't come from the credentials file's folder. Mastodon `server` must be `https://`.
- Each image is read once at publish time; the bytes that are hashed and checked are the bytes uploaded.
