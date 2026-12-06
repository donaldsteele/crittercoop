import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeFileSync } from 'node:fs';

const agent = vi.hoisted(() => ({
  state: { handle: 'crittercoop.bsky.social' },
  login: vi.fn(),
  uploadBlob: vi.fn(),
  post: vi.fn(),
}));

vi.mock('@atproto/api', () => {
  class AtpAgent {
    session: unknown;
    opts: unknown;
    constructor(opts: unknown) {
      this.opts = opts;
    }
    async login(a: unknown) {
      agent.login(a);
      this.session = { handle: agent.state.handle, did: 'did:plc:abc' };
      return {};
    }
    uploadBlob = agent.uploadBlob;
    post = agent.post;
  }
  class RichText {
    facets: unknown[] | undefined;
    o: { text: string };
    constructor(o: { text: string }) {
      this.o = o;
    }
    get text() {
      return this.o.text;
    }
    async detectFacets() {
      this.facets = [{ fake: true }];
    }
  }
  return { AtpAgent, RichText };
});

import { saveDraft, loadDraft, verifyDraft } from '../src/drafts.ts';
import { publishDraft } from '../src/publish.ts';
import { loadCredentials } from '../src/credentials.ts';
import { tmp, writeImage, writeCreds } from './helpers.ts';

let dir: string;
let creds: ReturnType<typeof loadCredentials>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  dir = tmp();
  process.env.CRITTERCOOP_DRAFTS_DIR = `${dir}/drafts`;
  creds = loadCredentials(writeCreds(dir));
  agent.state.handle = 'crittercoop.bsky.social';
  agent.login.mockReset();
  agent.uploadBlob.mockReset().mockResolvedValue({ data: { blob: { ref: 'blob1' } } });
  agent.post.mockReset().mockResolvedValue({ uri: 'at://did:plc:abc/app.bsky.feed.post/3kabc', cid: 'c' });
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (u.endsWith('/verify_credentials')) return json({ acct: 'crittercoop', username: 'crittercoop' });
    if (u.endsWith('/api/v2/media')) return json({ id: 'm1', url: null }, 202);
    if (u.endsWith('/api/v1/media/m1')) return json({ id: 'm1', url: 'https://x/y.png' });
    if (u.endsWith('/api/v1/statuses') && init?.method === 'POST') return json({ url: 'https://mastodon.example/@crittercoop/111' });
    throw new Error('unexpected fetch ' + u);
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.CRITTERCOOP_DRAFTS_DIR;
});

const mk = (extra: Partial<Parameters<typeof saveDraft>[0]> = {}) => {
  const path = writeImage(dir, 'card.png', 200, 7);
  return { path, d: saveDraft({ text: 'Hello coop https://crittercoop.com #pets', targets: ['bluesky', 'mastodon'], images: [{ path, alt: 'a hen' }], ...extra }) };
};

describe('drafts', () => {
  it('stores a draft and verifies it', () => {
    const { d } = mk();
    const loaded = loadDraft(d.id)!;
    expect(loaded.hash).toBe(d.hash);
    expect(verifyDraft(loaded)).toBe(true);
    expect(loadDraft('nope')).toBeNull();
  });
  it('hash changes with text or image bytes', () => {
    const a = mk();
    const b = saveDraft({ text: 'different', targets: ['bluesky'], images: [] });
    expect(a.d.hash).not.toBe(b.hash);
  });
});

describe('publishDraft', () => {
  it('publishes to both targets and records urls', async () => {
    const { d } = mk();
    const r = await publishDraft(d.id, d.hash, creds);
    expect(r.urls.bluesky).toBe('https://bsky.app/profile/crittercoop.bsky.social/post/3kabc');
    expect(r.urls.mastodon).toBe('https://mastodon.example/@crittercoop/111');
    const post = agent.post.mock.calls[0][0];
    expect(post.facets).toEqual([{ fake: true }]);
    expect(post.embed.images[0].alt).toBe('a hen');
    const statusCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/v1/statuses'))!;
    expect((statusCall[1] as RequestInit).headers).toMatchObject({ 'Idempotency-Key': d.hash, Authorization: 'Bearer fake-token-xyz' });
    expect(loadDraft(d.id)!.published?.bluesky).toBeTruthy();
  });
  it('refuses a stale hash', async () => {
    const { d } = mk();
    await expect(publishDraft(d.id, 'deadbeef', creds)).rejects.toThrow(/hash/i);
    expect(agent.post).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('refuses when the image changed after the preview', async () => {
    const { d, path } = mk();
    writeFileSync(path, Buffer.alloc(200, 9));
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/changed|hash/i);
    expect(agent.post).not.toHaveBeenCalled();
  });
  it('refuses when the draft file was edited', async () => {
    const { d } = mk();
    const f = `${dir}/drafts/${d.id}.json`;
    const { readFileSync } = await import('node:fs');
    const j = JSON.parse(readFileSync(f, 'utf-8'));
    j.text = 'sneaky edit';
    writeFileSync(f, JSON.stringify(j));
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/changed|hash/i);
  });
  it('cannot publish twice', async () => {
    const { d } = mk();
    await publishDraft(d.id, d.hash, creds);
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/already published/i);
    expect(agent.post).toHaveBeenCalledTimes(1);
  });
  it('refuses when the signed-in bluesky handle differs', async () => {
    agent.state.handle = 'someone-else.bsky.social';
    const { d } = mk({ targets: ['bluesky'] });
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/handle/i);
    expect(agent.post).not.toHaveBeenCalled();
  });
  it('refuses when the mastodon account differs', async () => {
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ acct: 'other', username: 'other' }), { status: 200 }));
    const { d } = mk({ targets: ['mastodon'] });
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/account|handle/i);
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/statuses'))).toBe(false);
  });
  it('polls mastodon media until processed', async () => {
    let polls = 0;
    const base = fetchMock.getMockImplementation() as (u: string, i?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (u: string, i?: RequestInit) => {
      if (String(u).endsWith('/api/v1/media/m1') && polls++ < 1) return new Response('{}', { status: 206 });
      return base(u, i);
    });
    const { d } = mk({ targets: ['mastodon'] });
    vi.useFakeTimers();
    const p = publishDraft(d.id, d.hash, creds);
    await vi.runAllTimersAsync();
    await p;
    vi.useRealTimers();
    expect(polls).toBeGreaterThanOrEqual(2);
  });
  it('never leaks secrets in errors', async () => {
    agent.state.handle = 'x.bsky.social';
    const { d } = mk({ targets: ['bluesky'] });
    await publishDraft(d.id, d.hash, creds).catch((e) => expect(String(e)).not.toMatch(/fake-app-password/));
  });
  it('uses per-target text', async () => {
    const { d } = mk({ textByTarget: { mastodon: 'Mastodon only text' } });
    await publishDraft(d.id, d.hash, creds);
    expect(agent.post.mock.calls[0][0].text).toContain('Hello coop');
    const body = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/v1/statuses'))![1].body as string;
    expect(body).toContain('Mastodon only text');
  });
});
