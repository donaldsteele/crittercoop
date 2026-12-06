import { loadDraft, verifyDraft, writeDraft, textFor } from './drafts.ts';
import type { Credentials } from './credentials.ts';
import type { Target } from './limits.ts';
import { checkLimits } from './limits.ts';
import { publishBluesky } from './bluesky.ts';
import { publishMastodon } from './mastodon.ts';

/** Posts exactly the stored draft whose id and hash match the preview. */
export async function publishDraft(id: string, hash: string, creds: Credentials): Promise<{ urls: Partial<Record<Target, string>>; errors: string[] }> {
  const d = loadDraft(id);
  if (!d) throw new Error(`No draft with id ${id}.`);
  if (d.hash !== hash) throw new Error('Hash does not match this draft. Show the owner the current preview and get a new approval.');
  if (!verifyDraft(d)) throw new Error('The draft or its image files changed since the preview (hash no longer matches). Make a new draft and get a new approval.');
  const pending = d.targets.filter((t) => !d.published?.[t]);
  if (pending.length === 0) throw new Error('This draft is already published.');
  for (const t of pending) {
    if (!creds[t]) throw new Error(`${t} is not configured.`);
    const errs = checkLimits(textFor(d, t), d.images, t);
    if (errs.length) throw new Error(errs.join('; '));
  }
  const errors: string[] = [];
  for (const t of pending) {
    try {
      const url = t === 'bluesky' ? await publishBluesky(creds.bluesky!, textFor(d, t), d.images) : await publishMastodon(creds.mastodon!, textFor(d, t), d.images, d.hash);
      d.published = { ...d.published, [t]: url };
      writeDraft(d);
    } catch (e) {
      errors.push(`${t}: ${(e as Error).message}`);
    }
  }
  if (errors.length && !Object.keys(d.published ?? {}).length) throw new Error(errors.join('; '));
  return { urls: d.published ?? {}, errors };
}
