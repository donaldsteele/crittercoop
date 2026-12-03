import { describe, expect, it } from 'vitest';
import { bytesToHex, hash32, hexToBytes } from './hash';

describe('hash', () => {
  it('hash32 separates parts', () => {
    expect(hash32('ab', 'c')).not.toBe(hash32('a', 'bc'));
    expect(hash32('x', 1, new Uint8Array([1]))).toBe(hash32('x', 1, new Uint8Array([1])));
    const h = hash32('hello', 7);
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(2 ** 32);
  });
  it('hex round trip', () => {
    expect(bytesToHex(hexToBytes('00ff10'))).toBe('00ff10');
  });
});
