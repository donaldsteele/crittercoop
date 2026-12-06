import { AtpAgent, RichText } from '@atproto/api';
import type { Credentials } from './credentials.ts';
import { imageSize, type LoadedImage } from './images.ts';

type Bsky = NonNullable<Credentials['bluesky']>;

export async function blueskyAgent(c: Bsky): Promise<AtpAgent> {
  const agent = new AtpAgent({ service: 'https://bsky.social' });
  try {
    await agent.login({ identifier: c.handle, password: c.appPassword });
  } catch {
    throw new Error('Bluesky login failed (check the handle and app password in the credentials file).');
  }
  const got = agent.session?.handle;
  if (!got || got.toLowerCase() !== c.handle.toLowerCase()) {
    throw new Error(`Bluesky handle mismatch: signed in as ${got ?? 'unknown'}, credentials say ${c.handle}. Refusing. If the account's handle changed, update bluesky.handle in the credentials file.`);
  }
  return agent;
}

const COLLECTION = 'app.bsky.feed.post';

export function blueskyUrl(did: string, rkey: string): string {
  return `https://bsky.app/profile/${did}/post/${rkey}`;
}

/** Posts with a caller-chosen rkey, so a retry finds the existing record instead of making a second one. */
export async function publishBluesky(c: Bsky, text: string, images: LoadedImage[], rkey: string): Promise<string> {
  const agent = await blueskyAgent(c);
  const did = agent.session!.did;
  const ref = { repo: did, collection: COLLECTION, rkey };
  const exists = async () => {
    try {
      await agent.com.atproto.repo.getRecord(ref);
      return true;
    } catch {
      return false;
    }
  };
  if (await exists()) return blueskyUrl(did, rkey);
  const rt = new RichText({ text });
  await rt.detectFacets(agent);
  let embed: unknown;
  if (images.length) {
    const uploaded = [];
    for (const img of images) {
      const r = await agent.uploadBlob(img.bytes, { encoding: img.mime });
      const size = imageSize(img.bytes);
      uploaded.push({ alt: img.alt, image: r.data.blob, ...(size ? { aspectRatio: size } : {}) });
    }
    embed = { $type: 'app.bsky.embed.images', images: uploaded };
  }
  const record = { $type: COLLECTION, text: rt.text, facets: rt.facets, ...(embed ? { embed } : {}), langs: ['en'], createdAt: new Date().toISOString() };
  try {
    await agent.com.atproto.repo.createRecord({ ...ref, record });
  } catch (e) {
    if (!(await exists())) throw e;
  }
  return blueskyUrl(did, rkey);
}

export async function recentBluesky(c: Bsky, limit = 10) {
  const agent = await blueskyAgent(c);
  const r = await agent.getAuthorFeed({ actor: c.handle, limit, filter: 'posts_no_replies' });
  return r.data.feed
    .filter((f: any) => !f.reason)
    .map((f: any) => ({ url: blueskyUrl(f.post.author.did, String(f.post.uri).split('/').pop()!), text: f.post.record?.text ?? '', createdAt: f.post.record?.createdAt ?? f.post.indexedAt }));
}

export async function deleteBluesky(c: Bsky, url: string): Promise<void> {
  const m = /^https:\/\/bsky\.app\/profile\/([^/]+)\/post\/([A-Za-z0-9]+)\/?$/.exec(url);
  if (!m) throw new Error('Not a Bluesky post URL.');
  const agent = await blueskyAgent(c);
  const who = decodeURIComponent(m[1]);
  if (who.toLowerCase() !== c.handle.toLowerCase() && who !== agent.session?.did) throw new Error('Refusing: that post does not belong to the configured Bluesky account.');
  await agent.deletePost(`at://${agent.session!.did}/app.bsky.feed.post/${m[2]}`);
}

export async function repliesBluesky(c: Bsky, since?: string) {
  const agent = await blueskyAgent(c);
  const r = await agent.listNotifications({ limit: 50 });
  return r.data.notifications
    .filter((n: any) => (n.reason === 'reply' || n.reason === 'mention') && (!since || n.indexedAt >= since))
    .map((n: any) => ({ kind: n.reason, from: n.author?.handle, text: n.record?.text ?? '', at: n.indexedAt, uri: n.uri }));
}
