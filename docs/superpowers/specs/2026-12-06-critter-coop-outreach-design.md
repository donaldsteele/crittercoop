# Critter Coop outreach: accounts, posting connector and weekly routine

Status: awaiting owner approval, 2026-12-06

## Intent

The owner wants people to start hearing about Critter Coop. The audiences, in order:

1. Military players, the game's first audience. They often have no signal on duty.
2. Cozy and pixel-game fans.

The owner creates the accounts. Claude supplies everything the accounts need. After that, Claude runs a weekly routine: it drafts each week's posts from the launch kit (see `marketing/README.md`), the owner approves them, and Claude publishes through an MCP connector to the platforms that allow it.

## Decisions

- **Approach A** (owner's pick):
  - an itch.io page as a second home for the game;
  - Bluesky and Mastodon, posted through a connector;
  - Reddit and military Facebook groups, drafted by Claude and posted by hand by the owner.
- **Voice:** every account speaks as **Critter Coop**, not as the owner personally (owner's call).
- **Approval:** nothing is posted until the owner has seen it and approved it (owner's request).

## Goals

- A consistent Critter Coop presence on itch.io, Bluesky and Mastodon, with handles, bios, a profile picture and a banner made from the game art.
- A small MCP server that posts approved text and images to the Critter Coop Bluesky and Mastodon accounts, and to nothing else.
- A repeatable weekly routine tied to each release.
- Reddit and Facebook drafts written to each community's self-promotion rules.

## Non-goals

- Automating Reddit, Facebook, X, Instagram or TikTok. Their APIs are paid or restrictive, or the communities ban automated accounts.
- Paid ads, analytics or tracking links. These would contradict the game's "nothing leaves your phone" message.
- Replies and community management through the connector. People get replies from a person. The connector can read replies so Claude can summarize them, but it cannot answer them.
- Hosting a playable copy of the game on itch.io. See "itch.io page" below.

## Anti-goals (a failure even if everything works)

- Any military logo, insignia or unit name, or any suggestion that a military organization endorses the game.
- Any claim that isn't true: about playing offline, about privacy, or about features that aren't live.
- A post going out that the owner didn't approve.
- The owner's personal email, name or details appearing in any account, post or request that Claude makes.
- Spam: the same text posted across many subreddits or groups at once, or posts that ignore a community's rules.

## The pieces

### 1. Account kit (Claude makes it; the owner creates the accounts)

Files go in `marketing/accounts/`:

- **`checklist.md`.** Step-by-step sign-ups for itch.io, Bluesky and Mastodon, plus an optional Reddit account. Each step lists what to paste. It recommends:
  - a dedicated Critter Coop email address;
  - turning on two-factor sign-in;
  - creating a Bluesky app password and a Mastodon access token limited to posting, for the connector.
- **Handles.**
  - itch.io: `crittercoop.itch.io`.
  - Mastodon: `@crittercoop` on a games-focused or indie-developer server. The checklist names two or three servers that welcome game developers, and the owner picks one.
  - Bluesky: `@crittercoop.com`. Bluesky lets a domain be the handle, verified by a file on the site.
  - If any handle is taken, the fallback is `crittercoopgame`.
- **Bios.** One short bio and one long bio, saying the same things as the launch kits: a pixel pet, no ads, nothing leaves your phone, plays offline, swap and spar with friends by QR code. Each links to crittercoop.com.
- **Images.** All drawn with the game's renderers, in the same way as the launch kits:
  - a profile picture, a pet on a plain background, 400×400;
  - a Bluesky banner, 1500×500;
  - a Mastodon header, 1500×500;
  - an itch.io cover image, 630×500;
  - 3 to 5 screenshots;
  - a short gameplay GIF.

### 2. itch.io page

- The page is a link-out to crittercoop.com, not an embedded copy of the game.
- **Why:** this keeps one copy of the game. It also keeps the privacy promise exact: a copy embedded on itch.io would run on itch's pages and be subject to their analytics.
- `marketing/accounts/itch.md` holds the text to paste:
  - title and short description;
  - long description with feature list;
  - genre and tags (virtual pet, cozy, pixel art, offline, no ads);
  - links.
- The owner creates the page.

### 3. Site changes (one small release, needs the owner's go-ahead)

- **Bluesky domain handle:** serve `/.well-known/atproto-did` containing the account's DID, so the handle `@crittercoop.com` verifies.
- **Mastodon verification:** add a `rel="me"` link on crittercoop.com to the Mastodon profile, so the profile link shows as verified.
- Both changes are static files or tags. The app still makes no network calls.
- They ship once the accounts exist. Before release, check that the PWA service worker doesn't swallow the `/.well-known/` path.

### 4. Posting connector (`tools/social-mcp/`)

This is a local MCP server in TypeScript (Node), registered in Claude Code. It lives in the repo but is not part of the app build or the app's `tsconfig`.

**Credentials:**
- Read from a file outside the repo, `~/.config/crittercoop-social/credentials.json`, with permissions set to 600 (owner-only).
- The file holds the Bluesky handle and app password, and the Mastodon server URL and access token.
- `.gitignore` also covers any `credentials*.json` file inside `tools/`.

**Tools:**

| Tool | What it does |
|---|---|
| `draft_post` | Takes text, optional images (local paths, each with alt text) and targets (`bluesky`, `mastodon`). Checks the limits: Bluesky 300 graphemes, 4 images, about 1 MB per image; Mastodon 500 characters, 4 images. Images without alt text are refused. Returns a draft id and an exact preview of what each platform will show. Posts nothing. |
| `publish_post` | Takes a draft id and posts exactly that draft. Returns the post URLs. A draft can be published once. |
| `recent_posts` | Lists the account's recent posts, to avoid repeats and to find a post to delete. |
| `delete_post` | Deletes one of the account's own posts by URL. |
| `read_replies` | Reads replies and mentions so Claude can summarize them. Read-only. |

**The approval gate.** `publish_post` and `delete_post` are left out of Claude Code's allowed-tools list. The harness then asks the owner to confirm every time either one runs, so a model mistake can't post without the owner pressing yes. Claude also shows the full preview in chat before asking.

**Libraries:**
- MCP: `@modelcontextprotocol/sdk`.
- Bluesky: `@atproto/api`. It handles posts, image uploads and link facets, so links and hashtags become clickable.
- Mastodon: plain `fetch` to its REST API (`/api/v2/media`, `/api/v1/statuses`). No extra library.

**Tests:** unit tests for the limit checks and for the shape of the requests, with the network mocked. No real posts are made from tests.

### 5. Weekly routine

This adds to roadmap step 6 and to `marketing/README.md`.

1. After the release is live, make the launch kit, as now.
2. Draft posts:
   - Bluesky (300 graphemes);
   - Mastodon (500 characters, with a content note only if needed, and hashtags at the end);
   - one Reddit draft per relevant subreddit, each fitted to that subreddit's own rules;
   - one Facebook-group draft.
   All of these go into `marketing/vX.Y.Z/posts.md`.
3. Show the owner the drafts and the card images.
4. On the owner's approval, run `publish_post`. The harness asks for confirmation as well.
5. Hand over the Reddit and Facebook drafts for the owner to post by hand. Note any rules about posting days or flair.
6. Optional: a few days later, summarize replies with `read_replies`.

### Reddit and Facebook notes (for the drafts)

- **Communities.**
  - Military: r/army, r/navy, r/AirForce, r/USMC, r/Military, r/deployed, plus spouse and family communities.
  - Cozy and virtual-pet fans: r/CozyGamers, r/tamagotchi, r/virtualpets, r/WebGames, r/IndieGaming, r/incremental_games (only if it fits).
  - Each community's current self-promotion rules are checked before its first draft, and recorded in `marketing/accounts/communities.md`.
- **Brand accounts on Reddit.** Many subreddits limit posts from brand accounts, and some require a real participation history. The owner chose the Critter Coop voice, so the drafts stay honest: "we're a tiny team making…". Where a community bans brand accounts, `communities.md` says so instead of working around it.
- **Military framing.** The drafts lead with what matters on duty: no signal needed, no account, nothing sent off the phone, short sessions, and the pet sitter for when you're away. They don't name units, bases or deployments.

## Constraints

- The owner's personal details never go into any request, account field or post that Claude makes. The checklist suggests a dedicated email address.
- Every claim must be true of the live game.
- The site keeps its "no external origins" build check. The two verification changes add no network calls.
- Credentials never enter the repo, logs, posts or chat.

## Approaches considered

- **A. itch.io plus automated Bluesky and Mastodon, with Reddit and Facebook drafted for the owner (chosen).** Covers both audiences. It's the only approach where a connector does real work, and it costs the owner a few minutes a week.
- **B. Only where military players are** (Reddit, Facebook groups, Discord, word of mouth). Best for military players, but almost nothing can be automated, and cozy fans barely see it.
- **C. Short gameplay videos** (TikTok, Shorts, Reels). Strong reach to cozy fans, but uploads are manual and it does little for military players. It can be added later, using the same capture tooling as the GIFs.

## Builder's calls (Claude's, open to correction)

- Build our own connector instead of a third-party Bluesky or Mastodon MCP server: it does less, holds credentials only locally, and has the approval gate.
- Make the itch.io page a link-out instead of an embedded copy.
- Use the Bluesky domain handle `@crittercoop.com`.
- Put the gameplay GIF capture in `marketing/` and record it with Playwright.

## Settled after review (Claude's calls, open to correction)

- **The approval gate has three layers.** The owner usually runs Claude Code in auto mode, where an allowed-tools prompt may never appear, so leaving tools off that list isn't enough on its own.
  1. **The owner says so in chat.** Claude shows the exact draft (text, images, alt text and targets) and publishes only after the owner says "post it" or similar in the same session. An earlier approval never covers a new or edited draft.
  2. **The draft is locked.** `publish_post` publishes only the stored draft whose id and content hash match the preview. Any edit means a new draft and a new approval.
  3. **The harness asks too.** A project permission rule makes Claude Code ask before `publish_post` or `delete_post`, where the permission mode allows that.

  These layers rely on Claude behaving as designed. Nothing on the same computer can stop a misbehaving agent that has a full shell. The design says so plainly instead of claiming more.
- **The routine runs only in a live session with the owner.** There is no schedule and no unattended posting. Drafts wait in `marketing/vX.Y.Z/posts.md` until the owner is there.
- **Account details come from public lookups.** After sign-up the owner tells Claude the Mastodon profile URL. Claude looks up the Bluesky DID with the public `resolveHandle` call, which needs no credentials. If the domain handle can't be verified, the account keeps its default `crittercoop.bsky.social` handle and the site change skips the `atproto-did` file. The credentials file stores the final handles, and the connector refuses to post if the signed-in account doesn't match them.
- **Claims come from a written list.** `marketing/accounts/claims.md` lists every claim that bios and posts may make, each checked against the live game as of v0.11.0: no ads, no account, no network calls (the build fails on any external origin), plays offline, swap and spar by QR, pet sitter, move to a new phone. Each claim notes the version that made it true. Drafts use only these claims, and every release adds to the list.
- **Screenshots and the GIF come from the real game.** Both are captured with Playwright from a fresh demo coop running on the local production build, so no personal save data appears. The cards keep using the renderers.
- **Community rules are checked before every first post.** Claude reads each community's current rules with a web fetch. If Reddit blocks that, the owner pastes the rules. A community whose rules aren't confirmed gets no draft. The cap is 3 Reddit drafts and 1 Facebook-group draft per week, spread over different days, and each community gets its own wording, never one text pasted everywhere.
- **Mastodon server.** The checklist recommends only servers whose rules allow a project account that posts with the owner's approval. If a server asks for the "automated" flag on such accounts, the checklist says to turn it on.
- **Links.** Every post links to `https://crittercoop.com`, with no tracking parameters, and the link counts toward Bluesky's 300-grapheme limit. Bios link to both crittercoop.com and the itch.io page.
- **Email.** The checklist starts by creating a dedicated Critter Coop email address. If the owner already has one, they skip that step.

## Order of work

1. Account kit and itch.io text. The owner then creates the accounts.
2. Connector, then a first test post that the owner approves.
3. Site verification release, after the owner's go-ahead.
4. First weekly run, with v0.11.0's kit already made.
