import { describe, it, expect } from 'vitest';
import { checkLimits } from '../src/limits.ts';
import { tmp, writeImage } from './helpers.ts';

const dir = tmp();
const img = (name = 'a.png', bytes = 100) => ({ path: writeImage(dir, name, bytes), alt: 'a pixel hen' });

describe('checkLimits', () => {
  it('bluesky: 300 graphemes pass, 301 fail', () => {
    expect(checkLimits('a'.repeat(300), [], 'bluesky')).toEqual([]);
    expect(checkLimits('a'.repeat(301), [], 'bluesky')).not.toEqual([]);
  });
  it('bluesky: an emoji counts as one grapheme', () => {
    expect(checkLimits('👨‍👩‍👧'.repeat(300), [], 'bluesky')).toEqual([]);
    expect(checkLimits('🐣'.repeat(301), [], 'bluesky')).not.toEqual([]);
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
  it('rejects a missing image file', () => {
    expect(checkLimits('hi', [{ path: '/nope/missing.png', alt: 'x' }], 'bluesky')).not.toEqual([]);
  });
  it('rejects empty text', () => {
    expect(checkLimits('  ', [], 'bluesky')).not.toEqual([]);
  });
});
