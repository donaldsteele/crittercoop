import { describe, it, expect, afterEach } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLimits } from '../src/limits.ts';
import { tmp, writeImage, writeCreds, pngBytes } from './helpers.ts';

const dir = tmp();
const img = (name = 'a.png', bytes = 100) => ({ path: writeImage(dir, name, bytes), alt: 'a pixel hen' });

afterEach(() => {
  delete process.env.CRITTERCOOP_SOCIAL_CREDENTIALS;
});

describe('checkLimits', () => {
  it('bluesky: 300 graphemes pass, 301 fail', () => {
    expect(checkLimits('a'.repeat(300), [], 'bluesky')).toEqual([]);
    expect(checkLimits('a'.repeat(301), [], 'bluesky')).not.toEqual([]);
  });
  it('bluesky: an emoji counts as one grapheme', () => {
    expect(checkLimits('👨‍👩‍👧'.repeat(100), [], 'bluesky')).toEqual([]);
    expect(checkLimits('🐣'.repeat(300), [], 'bluesky')).toEqual([]);
    expect(checkLimits('🐣'.repeat(301), [], 'bluesky')).not.toEqual([]);
  });
  it('bluesky: also at most 3000 UTF-8 bytes', () => {
    // 200 graphemes but 3600 bytes
    expect(checkLimits('👨‍👩‍👧'.repeat(200), [], 'bluesky').join(' ')).toMatch(/3000 bytes/);
    expect(checkLimits('👨‍👩‍👧'.repeat(200), [], 'mastodon').join(' ')).not.toMatch(/bytes/);
  });
  it('mastodon: 500 pass, 501 fail', () => {
    expect(checkLimits('a'.repeat(500), [], 'mastodon')).toEqual([]);
    expect(checkLimits('a'.repeat(501), [], 'mastodon')).not.toEqual([]);
  });
  it('rejects a 5th image', () => {
    const four = ['1', '2', '3', '4'].map((n) => img(`${n}.png`));
    expect(checkLimits('hi', four, 'mastodon')).toEqual([]);
    expect(checkLimits('hi', [...four, img('5.png')], 'bluesky')).not.toEqual([]);
  });
  it('rejects empty alt text', () => {
    expect(checkLimits('hi', [{ path: img().path, alt: '   ' }], 'bluesky')).not.toEqual([]);
  });
  it('rejects a bluesky image over 1,000,000 bytes', () => {
    const big = img('big.png', 1_000_001);
    const ok = img('ok.png', 1_000_000);
    expect(checkLimits('hi', [big], 'bluesky').join(' ')).toMatch(/1,?000,?000/);
    expect(checkLimits('hi', [ok], 'bluesky')).toEqual([]);
    expect(checkLimits('hi', [big], 'mastodon')).toEqual([]);
  });
  it('checks size on supplied bytes, not the file on disk', () => {
    const small = img('s.png', 100);
    const bytes = pngBytes(1_000_001);
    expect(checkLimits('hi', [{ ...small, bytes }], 'bluesky').join(' ')).toMatch(/1,?000,?000/);
  });
  it('rejects a missing image file', () => {
    expect(checkLimits('hi', [{ path: '/nope/missing.png', alt: 'x' }], 'bluesky')).not.toEqual([]);
  });
  it('rejects empty text', () => {
    expect(checkLimits('  ', [], 'bluesky')).not.toEqual([]);
  });
  it('rejects a .txt renamed to .png (magic bytes)', () => {
    const p = join(dir, 'fake.png');
    writeFileSync(p, 'just some text, not an image at all, long enough to look like a file');
    expect(checkLimits('hi', [{ path: p, alt: 'x' }], 'bluesky').join(' ')).toMatch(/not a (png|jpeg|gif|webp)|image/i);
  });
  it('rejects a disallowed extension even with image bytes', () => {
    const p = join(dir, 'real.txt');
    writeFileSync(p, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
    expect(checkLimits('hi', [{ path: p, alt: 'x' }], 'mastodon').join(' ')).toMatch(/\.png|extension/i);
  });
  it('refuses the credentials file and anything in its directory', () => {
    const cdir = tmp();
    const cpath = writeCreds(cdir);
    process.env.CRITTERCOOP_SOCIAL_CREDENTIALS = cpath;
    expect(checkLimits('hi', [{ path: cpath, alt: 'x' }], 'bluesky').join(' ')).toMatch(/credentials/i);
    const inside = writeImage(cdir, 'sneaky.png');
    expect(checkLimits('hi', [{ path: inside, alt: 'x' }], 'mastodon').join(' ')).toMatch(/credentials/i);
    expect(checkLimits('hi', [{ path: join(cdir, 'sub', '..', 'sneaky.png'), alt: 'x' }], 'mastodon').join(' ')).toMatch(/credentials/i);
  });
});
