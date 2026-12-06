# Account set-up checklist

Do these in order. It takes about an hour. Everything to paste is in `bios.md` and `itch.md`, and the images are in this folder.

**Never paste a password, app password or token into the chat with Claude.** Step 7 says where they go.

## 1. A Critter Coop email address

- Create a new address only for the game, for example `crittercoop.game@` at any free email provider. Use this address for every account below, so your personal email stays out of all of it.
- Turn on two-factor sign-in for this email address too.

## 2. Bluesky

1. Go to bsky.app and choose **Sign up**. Use the Critter Coop email. For the handle, choose `crittercoop.bsky.social` (if it's taken, `crittercoopgame.bsky.social`).
2. Set up the profile:
   - Display name: **Critter Coop**.
   - Description: the short bio from `bios.md`.
   - Avatar: `avatar.png`.
   - Banner: `banner.png`.
3. **Custom handle.** Later this becomes `@crittercoop.com`. Don't change it yet; just tell Claude the account exists. Claude looks up the account's ID and adds a small file to crittercoop.com in a site release. Then you'll go to Settings → Account → Handle → "I have my own domain" and choose the "No DNS panel" (file) option.
4. Turn on two-factor sign-in: Settings → Privacy and security → Two-factor authentication (email).
5. **App password for Claude's posting tool.** Settings → Privacy and security → App passwords → Add, named `claude-posting`.
   - Don't tick "Allow access to your direct messages".
   - Copy the password into the file from step 7.

## 3. Mastodon

**Server: `mastodon.gamedev.place`.** It's for game developers. Checked on 2026-12-06, its rules allow project accounts and say nothing against posting tools. Joining needs approval and a reason.

Other servers checked:
- **peoplemaking.games:** don't use it. Its rules ban "LLM generated content, or vibecoded projects" and "AI agents", and Critter Coop is built with an AI coding assistant.
- **mastodon.social:** fine as a backup. It's open to anyone, and its rules require disclosing use of generative AI, which the long bio already does.

Steps:
1. Go to https://mastodon.gamedev.place and choose **Create account**, using the Critter Coop email. Username: `crittercoop`.
2. For the reason, write something like:
   > "Account for Critter Coop, a small free offline pixel-pet web game (crittercoop.com). We'll post weekly update notes and art from the game. It's built with the help of an AI coding assistant, and posts are written and approved by a person."
3. Once approved, set up the profile (Preferences → Public profile):
   - Display name: **Critter Coop**.
   - Bio: the long bio from `bios.md`.
   - Avatar: `avatar.png`.
   - Header: `header.png`.
   - Profile fields: the table in `bios.md`.
4. **Bot flag.** Leave "This is an automated account" off. A person writes and approves every post. If the server's admins ask for it to be turned on, turn it on.
5. Turn on two-factor sign-in: Preferences → Account → Two-factor authentication.
6. **Access token for Claude's posting tool.** Preferences → Development → New application:
   - Name: `claude-posting`.
   - Redirect URI: leave the default.
   - Scopes: untick everything, then tick only `read`, `write:statuses` and `write:media`.
   - Save, open the application, and copy **Your access token** into the file from step 7.

## 4. itch.io

1. Go to itch.io and register with the Critter Coop email. Username: `crittercoop`.
2. Turn on two-factor sign-in: Settings → Two-factor auth.
3. Create the game page from `itch.md`. Keep it as a Draft and tell Claude, who will check it before you make it Public.

## 5. Reddit (optional)

- Username `CritterCoop`, using the Critter Coop email.
- Profile description: the short bio.
- Many communities limit brand accounts and new accounts. Join the communities in `communities.md` (coming in the first weekly run) and take part a little before posting.
- Claude writes drafts for each community; you post them yourself.

## 6. Facebook (optional, later)

Military family groups are mostly on Facebook. A "Critter Coop" Page posting into groups usually needs admins' permission. We'll decide this together at the first weekly run.

## 7. Where the passwords go (Claude never sees them)

On this computer, create the file `~/.config/crittercoop-social/credentials.json` with this content, putting in your own values:

```json
{
  "bluesky": { "handle": "crittercoop.bsky.social", "appPassword": "xxxx-xxxx-xxxx-xxxx" },
  "mastodon": { "server": "https://mastodon.gamedev.place", "handle": "crittercoop", "accessToken": "PASTE-TOKEN-HERE" }
}
```

Then make it readable only by you:

```
chmod 600 ~/.config/crittercoop-social/credentials.json
```

The posting tool refuses to start if anyone else can read the file.

## When you're done, tell Claude

- the Bluesky handle;
- the Mastodon profile URL (for example `https://mastodon.gamedev.place/@crittercoop`);
- whether the itch.io draft page is ready.

Send only those. Never the passwords.
