import { describe, expect, it } from 'vitest';
import { cookedText, foundText, missingText, tiredHint } from './kitchenText';

describe('kitchenText', () => {
  it('lists what was gathered', () => {
    expect(foundText({ 1: 2, 3: 1 })).toBe('You gathered 2 Glowberry and 1 Honeycomb.');
    expect(foundText({ 2: 3 })).toBe('You gathered 3 Sunfish.');
    expect(foundText({ 1: 1, 2: 1, 9: 3 })).toBe('You gathered 1 Glowberry, 1 Sunfish and 3 Mushroom.');
  });

  it('says what was cooked', () => {
    expect(cookedText('Berry Tart', 2)).toBe('Berry Tart ×2 is ready!');
    expect(cookedText('Berry Tart', 1)).toBe('Berry Tart ×1 is ready!');
  });

  it('says what is missing', () => {
    expect(missingText({ 2: 2, 8: 1 })).toBe('Need 2 Sunfish, 1 Sea Kelp');
  });

  it('points a tired pet at the Kitchen', () => {
    expect(tiredHint('Biscuit')).toBe('Biscuit is too tired. Cook a treat in the Kitchen?');
  });
});
