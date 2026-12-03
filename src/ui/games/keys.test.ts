import { describe, expect, it } from 'vitest';
import { GAME_KEYS, isHopKey, isPauseKey, snackInput } from './keys';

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

  it('snackInput: left, right, both and none', () => {
    for (const k of ['ArrowLeft', 'a', 'A']) expect(snackInput(new Set([k]), null)).toEqual({ dir: -1, targetX: null });
    for (const k of ['ArrowRight', 'd', 'D']) expect(snackInput(new Set([k]), null)).toEqual({ dir: 1, targetX: null });
    expect(snackInput(new Set(['ArrowLeft', 'ArrowRight']), null)).toEqual({ dir: 0, targetX: null });
    expect(snackInput(new Set(['a', 'D']), null)).toEqual({ dir: 0, targetX: null });
    expect(snackInput(new Set(), null)).toEqual({ dir: 0, targetX: null });
    expect(snackInput(new Set(['ArrowUp', ' ']), null)).toEqual({ dir: 0, targetX: null });
  });

  it('snackInput passes targetX through', () => {
    expect(snackInput(new Set(), 42)).toEqual({ dir: 0, targetX: 42 });
    expect(snackInput(new Set(['ArrowRight']), 7.5)).toEqual({ dir: 1, targetX: 7.5 });
  });

  it('isHopKey: Space, ArrowUp, W and Enter', () => {
    for (const k of [' ', 'ArrowUp', 'w', 'W', 'Enter']) expect(isHopKey(k)).toBe(true);
    for (const k of ['ArrowDown', 'ArrowLeft', 'Escape', 'p', 's', 'Tab']) expect(isHopKey(k)).toBe(false);
  });
});
