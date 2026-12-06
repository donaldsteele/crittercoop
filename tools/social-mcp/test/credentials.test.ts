import { describe, it, expect } from 'vitest';
import { loadCredentials } from '../src/credentials.ts';
import { tmp, writeCreds } from './helpers.ts';

describe('loadCredentials', () => {
  it('loads a 600 file', () => {
    const c = loadCredentials(writeCreds(tmp(), 0o600));
    expect(c.bluesky?.handle).toBe('crittercoop.bsky.social');
    expect(c.mastodon?.server).toBe('https://mastodon.example');
  });
  it.each([0o640, 0o644, 0o604, 0o660])('refuses mode %o with a chmod 600 fix', (mode) => {
    const p = writeCreds(tmp(), mode);
    expect(() => loadCredentials(p)).toThrow(/chmod 600/);
    try {
      loadCredentials(p);
    } catch (e) {
      expect(String(e)).not.toMatch(/fake-app-password|fake-token/);
    }
  });
  it('treats the Mastodon placeholder token as not configured', () => {
    const c = loadCredentials(
      writeCreds(tmp(), 0o600, {
        bluesky: { handle: 'a.bsky.social', appPassword: 'pw' },
        mastodon: { server: 'https://m.example', handle: 'a', accessToken: 'PASTE-TOKEN-HERE' },
      }),
    );
    expect(c.mastodon).toBeUndefined();
    expect(c.bluesky).toBeDefined();
  });
  it('allows a missing platform', () => {
    const c = loadCredentials(writeCreds(tmp(), 0o600, { mastodon: { server: 'https://m.example', handle: 'a', accessToken: 't' } }));
    expect(c.bluesky).toBeUndefined();
  });
  it('reports a missing file without crashing on content', () => {
    expect(() => loadCredentials('/nonexistent/credentials.json')).toThrow(/credentials/i);
  });
});

describe('mastodon https only', () => {
  it('treats a non-https server as not configured, without echoing the token', () => {
    const c = loadCredentials(
      writeCreds(tmp(), 0o600, { mastodon: { server: 'http://mastodon.example', handle: 'a', accessToken: 'secret-token-abc' } }),
    );
    expect(c.mastodon).toBeUndefined();
    expect(c.reasons.mastodon).toMatch(/https/);
    expect(c.reasons.mastodon).not.toMatch(/secret-token-abc/);
  });
});
