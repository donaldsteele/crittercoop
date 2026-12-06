import { TID } from '@atproto/common-web';
import { loadDraft, computeHash, writeDraft, textFor } from './drafts.ts';
import type { Credentials } from './credentials.ts';
import { checkLimits, type Target } from './limits.ts';
import { loadImages } from './images.ts';
import { publishBluesky, deleteBluesky } from './bluesky.ts';
import { publishMastodon, deleteMastodon } from './mastodon.ts';

const inflight = new Set<string>();

/** Posts exactly the stored draft whose id and hash match the preview. */
export async function publishDraft(id: string, hash: string, creds: Credentials): Promise<{ urls: Partial<Record<Target, string>>; errors: string[] }> {
  if (inflight.has(id)) throw new Error('This draft is already being published.');
  inflight.add(id);
  try {
    return await publishInner(id, hash, creds);
  } finally {
    inflight.delete(id);
  }
}

async function publishInner(id: string, hash: string, creds: Credentials) {
  const d = loadDraft(id);
  if (!d) throw new Error(`No draft with id ${id}.`);
  if (d.hash !== hash) throw new Error('Hash does not match this draft. Show the owner the current preview and get a new approval.');
  const pending = d.targets.filter((t) => !d.published?.[t]);
  if (pending.length === 0) throw new Error('This draft is already published.');
  // Read each image once: these exact bytes are hashed, checked and uploaded.
  const images = loadImages(d.images);
  if (computeHash(d, images.map((i) => i.bytes)) !== d.hash) {
    throw new Error('The draft or its image files changed since the preview (hash no longer matches). Make a new draft and get a new approval.');
  }
  for (const t of pending) {
    if (!creds[t]) throw new Error(`${t} is not configured.`);
    const errs = checkLimits(textFor(d, t), images, t);
    if (errs.length) throw new Error(errs.join('; '));
  }
  if (pending.includes('bluesky') && !d.blueskyRkey) {
    d.blueskyRkey = TID.nextStr();
    writeDraft(d);
  }
  const errors: string[] = [];
  for (const t of pending) {
    try {
      const url = t === 'bluesky' ? await publishBluesky(creds.bluesky!, textFor(d, t), images, d.blueskyRkey!) : await publishMastodon(creds.mastodon!, textFor(d, t), images, d.hash);
      d.published = { ...d.published, [t]: url };
      writeDraft(d);
    } catch (e) {
      errors.push(`${t}: ${(e as Error).message}`);
    }
  }
  if (errors.length && !Object.keys(d.published ?? {}).length) throw new Error(errors.join('; '));
  return { urls: d.published ?? {}, errors };
}

/** Deletes one of the configured account's own posts. Decides the platform by exact host. */
export async function deletePost(url: string, creds: Credentials): Promise<string> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error('Not a post URL.');
  }
  if (u.protocol === 'https:' && u.host === 'bsky.app') {
    if (!creds.bluesky) throw new Error('bluesky is not configured.');
    await deleteBluesky(creds.bluesky, url);
  } else {
    if (!creds.mastodon) throw new Error('mastodon is not configured.');
    await deleteMastodon(creds.mastodon, url);
  }
  return 'Deleted.';
}
