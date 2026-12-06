import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeFileSync, readFileSync } from 'node:fs';

const agent = vi.hoisted(() => ({
  state: { handle: 'crittercoop.bsky.social', loginError: null as Error | null },
  login: vi.fn(),
  uploadBlob: vi.fn(),
  createRecord: vi.fn(),
  getRecord: vi.fn(),
  deletePost: vi.fn(),
  getAuthorFeed: vi.fn(),
  listNotifications: vi.fn(),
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
      if (agent.state.loginError) throw agent.state.loginError;
      this.session = { handle: agent.state.handle, did: 'did:plc:abc' };
      return {};
    }
    uploadBlob = agent.uploadBlob;
    deletePost = agent.deletePost;
    getAuthorFeed = agent.getAuthorFeed;
    listNotifications = agent.listNotifications;
    com = { atproto: { repo: { createRecord: agent.createRecord, getRecord: agent.getRecord } } };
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

import { saveDraft, loadDraft, verifyDraft, computeHash } from '../src/drafts.ts';
import { publishDraft } from '../src/publish.ts';
import { loadCredentials } from '../src/credentials.ts';
import { tmp, writeImage, writeCreds, pngBytes } from './helpers.ts';

let dir: string;
let imgDir: string;
let creds: ReturnType<typeof loadCredentials>;
let fetchMock: ReturnType<typeof vi.fn>;
let mastoStatusFailures: number;
let uploadedToMastodon: Buffer[];

beforeEach(() => {
  dir = tmp();
  imgDir = `${dir}/img`;
  process.env.CRITTERCOOP_DRAFTS_DIR = `${dir}/drafts`;
  creds = loadCredentials(writeCreds(`${dir}/cfg`));
  agent.state.handle = 'crittercoop.bsky.social';
  agent.state.loginError = null;
  agent.login.mockReset();
  agent.uploadBlob.mockReset().mockResolvedValue({ data: { blob: { ref: 'blob1' } } });
  agent.createRecord.mockReset().mockResolvedValue({ data: { uri: 'at://did:plc:abc/app.bsky.feed.post/x', cid: 'c' } });
  agent.getRecord.mockReset().mockRejectedValue(new Error('RecordNotFound'));
  mastoStatusFailures = 0;
  uploadedToMastodon = [];
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (u.endsWith('/verify_credentials')) return json({ acct: 'crittercoop', username: 'crittercoop' });
    if (u.endsWith('/api/v2/media')) {
      const f = (init!.body as FormData).get('file') as Blob;
      uploadedToMastodon.push(Buffer.from(await f.arrayBuffer()));
      return json({ id: 'm1', url: null }, 202);
    }
    if (u.endsWith('/api/v1/media/m1')) return json({ id: 'm1', url: 'https://x/y.png' });
    if (u.endsWith('/api/v1/statuses') && init?.method === 'POST') {
      if (mastoStatusFailures-- > 0) return json({ error: 'boom' }, 500);
      return json({ url: 'https://mastodon.example/@crittercoop/111' });
    }
    throw new Error('unexpected fetch ' + u);
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete process.env.CRITTERCOOP_DRAFTS_DIR;
});

const mk = (extra: Partial<Parameters<typeof saveDraft>[0]> = {}) => {
  const path = writeImage(imgDir, 'card.png', 200, 7);
  return { path, d: saveDraft({ text: 'Hello coop https://crittercoop.com #pets', targets: ['bluesky', 'mastodon'], images: [{ path, alt: 'a hen' }], ...extra }) };
};
const record = () => agent.createRecord.mock.calls[0][0];

describe('drafts', () => {
  it('stores a draft and verifies it', () => {
    const { d } = mk();
    const loaded = loadDraft(d.id)!;
    expect(loaded.hash).toBe(d.hash);
    expect(verifyDraft(loaded)).toBe(true);
    expect(loadDraft('nope')).toBeNull();
  });
  it('hash changes with the text', () => {
    const a = mk();
    expect(a.d.hash).not.toBe(saveDraft({ text: 'different', targets: ['bluesky', 'mastodon'], images: [{ path: a.path, alt: 'a hen' }] }).hash);
  });
  it('hash changes with image bytes alone', () => {
    const a = mk();
    writeFileSync(a.path, pngBytes(200, 8));
    expect(computeHash(loadDraft(a.d.id)!)).not.toBe(a.d.hash);
  });
  it('hash changes with alt text alone', () => {
    const a = mk();
    const b = saveDraft({ text: 'Hello coop https://crittercoop.com #pets', targets: ['bluesky', 'mastodon'], images: [{ path: a.path, alt: 'a rooster' }] });
    expect(b.hash).not.toBe(a.d.hash);
  });
  it('hash changes with targets', () => {
    const a = mk();
    expect(saveDraft({ text: 'Hello coop https://crittercoop.com #pets', targets: ['bluesky'], images: [{ path: a.path, alt: 'a hen' }] }).hash).not.toBe(a.d.hash);
  });
});

describe('publishDraft', () => {
  it('publishes to both targets and records urls', async () => {
    const { d } = mk();
    const r = await publishDraft(d.id, d.hash, creds);
    const rkey = loadDraft(d.id)!.blueskyRkey!;
    expect(rkey).toMatch(/^[2-7a-z]{13}$/);
    expect(r.urls.bluesky).toBe(`https://bsky.app/profile/did:plc:abc/post/${rkey}`);
    expect(r.urls.mastodon).toBe('https://mastodon.example/@crittercoop/111');
    const c = record();
    expect(c).toMatchObject({ repo: 'did:plc:abc', collection: 'app.bsky.feed.post', rkey });
    expect(c.record.facets).toEqual([{ fake: true }]);
    expect(c.record.langs).toEqual(['en']);
    expect(c.record.embed.images[0].alt).toBe('a hen');
    expect(c.record.embed.images[0].aspectRatio).toEqual({ width: 64, height: 32 });
    const statusCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/v1/statuses'))!;
    expect((statusCall[1] as RequestInit).headers).toMatchObject({ 'Idempotency-Key': d.hash, Authorization: 'Bearer fake-token-xyz' });
    expect(loadDraft(d.id)!.published?.bluesky).toBeTruthy();
  });
  it('the rkey is not part of the content hash', () => {
    const { d } = mk();
    const l = loadDraft(d.id)!;
    l.blueskyRkey = 'abc';
    expect(verifyDraft(l)).toBe(true);
  });
  it('refuses a stale hash', async () => {
    const { d } = mk();
    await expect(publishDraft(d.id, 'deadbeef', creds)).rejects.toThrow(/hash/i);
    expect(agent.createRecord).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('refuses when the image changed after the preview', async () => {
    const { d, path } = mk();
    writeFileSync(path, pngBytes(200, 9));
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/changed|hash/i);
    expect(agent.createRecord).not.toHaveBeenCalled();
  });
  it('refuses when the draft file was edited', async () => {
    const { d } = mk();
    const f = `${dir}/drafts/${d.id}.json`;
    const j = JSON.parse(readFileSync(f, 'utf-8'));
    j.text = 'sneaky edit';
    writeFileSync(f, JSON.stringify(j));
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/changed|hash/i);
  });
  it('uploads exactly the bytes that were verified, even if the file is swapped mid-publish', async () => {
    const { d, path } = mk();
    const original = readFileSync(path);
    agent.uploadBlob.mockImplementationOnce(async (bytes: Buffer) => {
      expect(Buffer.compare(bytes, original)).toBe(0);
      writeFileSync(path, pngBytes(200, 66)); // swap after verification, during upload
      return { data: { blob: { ref: 'blob1' } } };
    });
    await publishDraft(d.id, d.hash, creds);
    expect(readFileSync(path).equals(original)).toBe(false); // the swap happened
    expect(uploadedToMastodon).toHaveLength(1);
    expect(Buffer.compare(uploadedToMastodon[0], original)).toBe(0);
  });
  it('cannot publish twice', async () => {
    const { d } = mk();
    await publishDraft(d.id, d.hash, creds);
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/already published/i);
    expect(agent.createRecord).toHaveBeenCalledTimes(1);
  });
  it('two parallel calls on one draft post exactly once', async () => {
    const { d } = mk();
    const res = await Promise.allSettled([publishDraft(d.id, d.hash, creds), publishDraft(d.id, d.hash, creds)]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(res.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(agent.createRecord).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/api/v1/statuses'))).toHaveLength(1);
  });
  it('retries only the failed target after a partial failure', async () => {
    const { d } = mk();
    mastoStatusFailures = 1;
    const first = await publishDraft(d.id, d.hash, creds);
    expect(first.urls.bluesky).toBeTruthy();
    expect(first.urls.mastodon).toBeUndefined();
    expect(first.errors.join(' ')).toMatch(/mastodon/);
    const second = await publishDraft(d.id, d.hash, creds);
    expect(second.urls.mastodon).toBe('https://mastodon.example/@crittercoop/111');
    expect(agent.createRecord).toHaveBeenCalledTimes(1);
  });
  it('does not create a second bluesky record when the first response was lost', async () => {
    const { d } = mk({ targets: ['bluesky'] });
    // record gets created on the PDS but the reply is lost, and the existence check fails too
    agent.createRecord.mockRejectedValueOnce(new Error('network reset'));
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/bluesky/);
    const rkey = loadDraft(d.id)!.blueskyRkey!;
    expect(loadDraft(d.id)!.published).toBeUndefined();
    // on retry the record exists
    agent.getRecord.mockResolvedValueOnce({ data: { uri: `at://did:plc:abc/app.bsky.feed.post/${rkey}` } });
    const r = await publishDraft(d.id, d.hash, creds);
    expect(r.urls.bluesky).toBe(`https://bsky.app/profile/did:plc:abc/post/${rkey}`);
    expect(agent.createRecord).toHaveBeenCalledTimes(1);
    expect(agent.getRecord).toHaveBeenCalledWith({ repo: 'did:plc:abc', collection: 'app.bsky.feed.post', rkey });
  });
  it('treats an "already exists" create error as published', async () => {
    const { d } = mk({ targets: ['bluesky'] });
    agent.createRecord.mockRejectedValueOnce(new Error('Record already exists'));
    agent.getRecord.mockRejectedValueOnce(new Error('RecordNotFound')); // pre-check
    agent.getRecord.mockResolvedValueOnce({ data: {} }); // post-error check
    const r = await publishDraft(d.id, d.hash, creds);
    expect(r.urls.bluesky).toMatch(/\/post\//);
  });
  it('refuses when the signed-in bluesky handle differs', async () => {
    agent.state.handle = 'someone-else.bsky.social';
    const { d } = mk({ targets: ['bluesky'] });
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/update bluesky\.handle in the credentials file/);
    expect(agent.createRecord).not.toHaveBeenCalled();
  });
  it('refuses when the mastodon account differs', async () => {
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ acct: 'other', username: 'other' }), { status: 200 }));
    const { d } = mk({ targets: ['mastodon'] });
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow(/account|handle/i);
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/statuses'))).toBe(false);
  });
  it('refuses an image that is not an image at publish time', async () => {
    const { d, path } = mk();
    writeFileSync(path, 'not an image');
    await expect(publishDraft(d.id, d.hash, creds)).rejects.toThrow();
    expect(agent.createRecord).not.toHaveBeenCalled();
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
    expect(polls).toBeGreaterThanOrEqual(2);
  });
  it('uses per-target text', async () => {
    const { d } = mk({ textByTarget: { mastodon: 'Mastodon only text' } });
    await publishDraft(d.id, d.hash, creds);
    expect(record().record.text).toContain('Hello coop');
    const body = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/v1/statuses'))![1].body as string;
    expect(body).toContain('Mastodon only text');
  });
});

import { toolResult } from '../src/tools.ts';

describe('secrets never reach tool results', () => {
  it('a login error containing the password is not echoed', async () => {
    expect.assertions(3);
    agent.state.loginError = new Error('401 bad credentials for password fake-app-password-1234');
    const { d } = mk({ targets: ['bluesky'] });
    const res = await toolResult(creds, () => publishDraft(d.id, d.hash, creds));
    expect(res.isError).toBe(true);
    expect(res.content[0].text).not.toContain('fake-app-password-1234');
    expect(res.content[0].text).not.toContain('fake-token-xyz');
  });
  it('redacts secrets from any other thrown message', async () => {
    expect.assertions(2);
    const res = await toolResult(creds, () => {
      throw new Error('boom fake-token-xyz and fake-app-password-1234');
    });
    expect(res.content[0].text).not.toMatch(/fake-token-xyz|fake-app-password-1234/);
    expect(res.isError).toBe(true);
  });
});
