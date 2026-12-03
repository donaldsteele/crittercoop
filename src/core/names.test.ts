import { describe, expect, it } from 'vitest';
import { COOP_NAME_MAX, NAME_CHARSET, PET_NAME_MAX, sanitizeName, sanitizeTyping } from './names';

describe('NAME_CHARSET', () => {
  it('has 64 distinct symbols and the agreed limits', () => {
    expect(NAME_CHARSET).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -');
    expect(new Set(NAME_CHARSET).size).toBe(64);
    expect(PET_NAME_MAX).toBe(12);
    expect(COOP_NAME_MAX).toBe(16);
  });
});

describe('sanitizeName', () => {
  it('strips accents, emoji and punctuation, then slices', () => {
    expect(sanitizeName('Zoë 🦊 the  Great!', 12)).toBe('Zoe the Grea');
  });

  it('may return an empty string', () => {
    expect(sanitizeName('🦊🦊', 12)).toBe('');
  });

  it('collapses spaces and trims', () => {
    expect(sanitizeName('  Moon   barn ', 16)).toBe('Moon barn');
  });

  it('trims again after slicing', () => {
    expect(sanitizeName('Abcdefghijk lmn', 12)).toBe('Abcdefghijk');
  });

  it('keeps digits and hyphens', () => {
    expect(sanitizeName('Moon-Pie 2', 12)).toBe('Moon-Pie 2');
  });
});

describe('sanitizeTyping', () => {
  it('cleans like sanitizeName but keeps one trailing space so typing can continue', () => {
    expect(sanitizeTyping('Moon ', 16)).toBe('Moon ');
    expect(sanitizeTyping('  Moon  barn!', 16)).toBe('Moon barn');
    expect(sanitizeTyping('Zoë 🦊 the  Great!', 12)).toBe('Zoe the Grea');
  });

  it('trims to the same name sanitizeName gives', () => {
    for (const s of ['Moon ', ' a  b ', 'abcdefghijklmnop q', '🦊']) {
      expect(sanitizeTyping(s, 16).trim()).toBe(sanitizeName(s, 16));
    }
  });
});
