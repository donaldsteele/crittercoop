import { mkdtempSync, mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'social-mcp-test-'));
}

/** A fake PNG: real signature and IHDR (64x32), then filler bytes up to `bytes` total. */
export function pngBytes(bytes = 100, fill = 1): Buffer {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'ascii');
  head.writeUInt32BE(64, 16);
  head.writeUInt32BE(32, 20);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, bytes - 33), fill)]);
}

export function writeImage(dir: string, name: string, bytes = 100, fill = 1): string {
  mkdirSync(dir, { recursive: true });
  const p = join(dir, name);
  writeFileSync(p, pngBytes(bytes, fill));
  return p;
}

export function writeCreds(dir: string, mode = 0o600, body?: unknown): string {
  mkdirSync(dir, { recursive: true });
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
