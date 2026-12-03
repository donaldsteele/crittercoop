import { describe, expect, it } from 'vitest';
import { GAME_KEYS, isPauseKey } from './keys';

describe('game keys', () => {
  it('Escape and P pause', () => {
    expect(isPauseKey({ key: 'Escape' })).toBe(true);
    expect(isPauseKey({ key: 'p' })).toBe(true);
    expect(isPauseKey({ key: 'P' })).toBe(true);
    expect(isPauseKey({ key: 'Enter' })).toBe(false);
    expect(isPauseKey({ key: ' ' })).toBe(false);
  });

  it('GAME_KEYS holds the keys a game reads, not the pause keys', () => {
    for (const k of [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) expect(GAME_KEYS.has(k)).toBe(true);
    expect(GAME_KEYS.has('Escape')).toBe(false);
    expect(GAME_KEYS.has('Tab')).toBe(false);
  });
});
