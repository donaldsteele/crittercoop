import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'social-mcp-test-'));
}

export function writeImage(dir: string, name: string, bytes = 100, fill = 1): string {
  const p = join(dir, name);
  writeFileSync(p, Buffer.alloc(bytes, fill));
  return p;
}

export function writeCreds(dir: string, mode = 0o600, body?: unknown): string {
  const p = join(dir, 'credentials.json');
  writeFileSync(
    p,
    JSON.stringify(
      body ?? {
        bluesky: { handle: 'crittercoop.bsky.social', appPassword: 'fake-app-password-1234' },
        mastodon: { server: 'https://mastodon.example', handle: 'crittercoop@mastodon.example', accessToken: 'fake-token-xyz' },
      },
    ),
  );
  chmodSync(p, mode);
  return p;
}
