import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { AtpAgent, RichText } from '@atproto/api';
import type { Credentials } from './credentials.ts';
import type { ImageInput } from './limits.ts';

export const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
export const mimeOf = (p: string): string => MIME[extname(p).toLowerCase()] ?? 'application/octet-stream';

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
    throw new Error(`Bluesky handle mismatch: signed in as ${got ?? 'unknown'}, credentials say ${c.handle}. Refusing.`);
  }
  return agent;
}

export function blueskyUrl(handle: string, uri: string): string {
  return `https://bsky.app/profile/${handle}/post/${uri.split('/').pop()}`;
}

export async function publishBluesky(c: Bsky, text: string, images: ImageInput[]): Promise<string> {
  const agent = await blueskyAgent(c);
  const rt = new RichText({ text });
  await rt.detectFacets(agent);
  let embed: unknown;
  if (images.length) {
    const uploaded = [];
    for (const img of images) {
      const r = await agent.uploadBlob(readFileSync(img.path), { encoding: mimeOf(img.path) });
      uploaded.push({ alt: img.alt, image: r.data.blob });
    }
    embed = { $type: 'app.bsky.embed.images', images: uploaded };
  }
  const res = await agent.post({ text: rt.text, facets: rt.facets, ...(embed ? { embed } : {}), createdAt: new Date().toISOString() } as any);
  return blueskyUrl(c.handle, res.uri);
}

export async function recentBluesky(c: Bsky, limit = 10) {
  const agent = await blueskyAgent(c);
  const r = await agent.getAuthorFeed({ actor: c.handle, limit });
  return r.data.feed.map((f: any) => ({ url: blueskyUrl(c.handle, f.post.uri), text: f.post.record?.text ?? '', createdAt: f.post.record?.createdAt ?? f.post.indexedAt }));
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
