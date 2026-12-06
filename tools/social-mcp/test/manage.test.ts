import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const agent = vi.hoisted(() => ({
  deletePost: vi.fn(),
  getAuthorFeed: vi.fn(),
  listNotifications: vi.fn(),
}));

vi.mock('@atproto/api', () => {
  class AtpAgent {
    session: unknown;
    async login() {
      this.session = { handle: 'crittercoop.bsky.social', did: 'did:plc:abc' };
    }
    deletePost = agent.deletePost;
    getAuthorFeed = agent.getAuthorFeed;
    listNotifications = agent.listNotifications;
  }
  return { AtpAgent, RichText: class {} };
});

import { deletePost } from '../src/publish.ts';
import { recentBluesky } from '../src/bluesky.ts';
import { recentMastodon } from '../src/mastodon.ts';
import { loadCredentials } from '../src/credentials.ts';
import { tmp, writeCreds } from './helpers.ts';

let creds: ReturnType<typeof loadCredentials>;
let fetchMock: ReturnType<typeof vi.fn>;
const deleteCalls = () => fetchMock.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'DELETE');

beforeEach(() => {
  creds = loadCredentials(writeCreds(tmp()));
  agent.deletePost.mockReset();
  agent.getAuthorFeed.mockReset();
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.endsWith('/verify_credentials')) return json({ id: '7', acct: 'crittercoop', username: 'crittercoop' });
    if (init?.method === 'DELETE') return json({});
    if (u.includes('/accounts/7/statuses')) {
      return json([
        { url: 'https://mastodon.example/@crittercoop/1', content: '<p>mine</p>', created_at: 't1' },
        { url: 'https://mastodon.example/@other/2', content: '<p>boost</p>', created_at: 't2', reblog: { id: '2' } },
      ]);
    }
    throw new Error('unexpected fetch ' + u);
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('delete_post ownership', () => {
  it('deletes own bluesky post (by did or handle)', async () => {
    await deletePost('https://bsky.app/profile/did:plc:abc/post/3kabc', creds);
    await deletePost('https://bsky.app/profile/crittercoop.bsky.social/post/3kabd', creds);
    expect(agent.deletePost).toHaveBeenCalledWith('at://did:plc:abc/app.bsky.feed.post/3kabc');
    expect(agent.deletePost).toHaveBeenCalledTimes(2);
  });
  it('refuses another bluesky handle or did', async () => {
    await expect(deletePost('https://bsky.app/profile/other.bsky.social/post/3kabc', creds)).rejects.toThrow(/belong/);
    await expect(deletePost('https://bsky.app/profile/did:plc:zzz/post/3kabc', creds)).rejects.toThrow(/belong/);
    expect(agent.deletePost).not.toHaveBeenCalled();
  });
  it('refuses a lookalike host', async () => {
    await expect(deletePost('https://bsky.app.evil.com/profile/crittercoop.bsky.social/post/3kabc', creds)).rejects.toThrow();
    await expect(deletePost('https://evil.com/@crittercoop/123', creds)).rejects.toThrow();
    expect(agent.deletePost).not.toHaveBeenCalled();
    expect(deleteCalls()).toHaveLength(0);
  });
  it('refuses another mastodon user', async () => {
    await expect(deletePost('https://mastodon.example/@other/123', creds)).rejects.toThrow(/belong/);
    expect(deleteCalls()).toHaveLength(0);
  });
  it('refuses a non-post path', async () => {
    await expect(deletePost('https://mastodon.example/@crittercoop', creds)).rejects.toThrow();
    await expect(deletePost('https://bsky.app/profile/crittercoop.bsky.social', creds)).rejects.toThrow();
    expect(deleteCalls()).toHaveLength(0);
    expect(agent.deletePost).not.toHaveBeenCalled();
  });
  it('deletes own mastodon post', async () => {
    await deletePost('https://mastodon.example/@crittercoop/123', creds);
    expect(deleteCalls()).toHaveLength(1);
  });
});

describe('recent_posts', () => {
  it('bluesky: excludes replies and reposts, urls use the did', async () => {
    agent.getAuthorFeed.mockResolvedValue({
      data: {
        feed: [
          { post: { uri: 'at://did:plc:abc/app.bsky.feed.post/3k1', author: { did: 'did:plc:abc' }, record: { text: 'mine', createdAt: 't' } } },
          { reason: { $type: 'app.bsky.feed.defs#reasonRepost' }, post: { uri: 'at://did:plc:zzz/app.bsky.feed.post/3k2', author: { did: 'did:plc:zzz' }, record: { text: 'theirs' } } },
        ],
      },
    });
    const r = await recentBluesky(creds.bluesky!);
    expect(agent.getAuthorFeed.mock.calls[0][0]).toMatchObject({ filter: 'posts_no_replies' });
    expect(r).toEqual([{ url: 'https://bsky.app/profile/did:plc:abc/post/3k1', text: 'mine', createdAt: 't' }]);
  });
  it('mastodon: skips boosts', async () => {
    const r = await recentMastodon(creds.mastodon!);
    expect(r.map((p: { url: string }) => p.url)).toEqual(['https://mastodon.example/@crittercoop/1']);
  });
});
