import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Credentials } from './credentials.ts';
import type { ImageInput } from './limits.ts';
import { mimeOf } from './bluesky.ts';

type Masto = NonNullable<Credentials['mastodon']>;

async function api(c: Masto, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${c.accessToken}` };
  return fetch(`${c.server}${path}`, { ...init, headers });
}

async function json(r: Response, what: string): Promise<any> {
  if (!r.ok) throw new Error(`Mastodon ${what} failed (HTTP ${r.status}).`);
  return r.json();
}

export async function verifyMastodon(c: Masto): Promise<{ id: string; username: string }> {
  const me = await json(await api(c, '/api/v1/accounts/verify_credentials'), 'account check');
  const host = new URL(c.server).host.toLowerCase();
  const h = c.handle.toLowerCase();
  const user = String(me.username ?? '').toLowerCase();
  const acct = String(me.acct ?? '').toLowerCase();
  if (!(h === acct || h === user || h === `${user}@${host}`)) {
    throw new Error(`Mastodon account mismatch: token belongs to ${me.acct}, credentials say ${c.handle}. Refusing.`);
  }
  return { id: String(me.id), username: user };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function uploadMedia(c: Masto, img: ImageInput): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([readFileSync(img.path)], { type: mimeOf(img.path) }), basename(img.path));
  form.append('description', img.alt);
  const r = await api(c, '/api/v2/media', { method: 'POST', body: form });
  const m = await json(r, 'media upload');
  if (r.status === 200 && m.url) return m.id;
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    const p = await api(c, `/api/v1/media/${m.id}`);
    if (p.status === 206) continue;
    const pj = await json(p, 'media check');
    if (pj.url) return m.id;
  }
  throw new Error('Mastodon media was not ready after about 30 seconds.');
}

export async function publishMastodon(c: Masto, text: string, images: ImageInput[], hash: string): Promise<string> {
  await verifyMastodon(c);
  const ids: string[] = [];
  for (const img of images) ids.push(await uploadMedia(c, img));
  const r = await api(c, '/api/v1/statuses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': hash },
    body: JSON.stringify({ status: text, media_ids: ids, visibility: 'public' }),
  });
  const s = await json(r, 'post');
  return s.url as string;
}

export async function recentMastodon(c: Masto, limit = 10) {
  const me = await verifyMastodon(c);
  const list = await json(await api(c, `/api/v1/accounts/${me.id}/statuses?limit=${limit}`), 'timeline');
  return list.map((s: any) => ({ url: s.url, text: String(s.content ?? '').replace(/<[^>]+>/g, ''), createdAt: s.created_at }));
}

export async function deleteMastodon(c: Masto, url: string): Promise<void> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error('Not a Mastodon post URL.');
  }
  const m = /^\/@([^/]+)\/(\d+)\/?$/.exec(u.pathname);
  const me = await verifyMastodon(c);
  if (!m || u.host.toLowerCase() !== new URL(c.server).host.toLowerCase() || m[1].toLowerCase() !== me.username) {
    throw new Error('Refusing: that post does not belong to the configured Mastodon account.');
  }
  const r = await api(c, `/api/v1/statuses/${m[2]}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`Mastodon delete failed (HTTP ${r.status}).`);
}

export async function repliesMastodon(c: Masto, since?: string) {
  await verifyMastodon(c);
  const list = await json(await api(c, '/api/v1/notifications?types[]=mention&limit=40'), 'notifications');
  return list
    .filter((n: any) => !since || n.created_at >= since)
    .map((n: any) => ({ kind: 'mention', from: n.account?.acct, text: String(n.status?.content ?? '').replace(/<[^>]+>/g, ''), at: n.created_at, url: n.status?.url }));
}
