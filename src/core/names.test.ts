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

describe('sanitizeName is frozen with share code v1', () => {
  // Decoders accept a name only if sanitizeName leaves it unchanged, so any change here breaks shipped codes.
  const PINNED: [input: string, max: number, out: string][] = [
    ['Zoë 🦊 the  Great!', 12, 'Zoe the Grea'],
    ['Ångström', 12, 'Angstrom'],
    ['ÇÉÎÕÜ ñ', 16, 'CEIOU n'],
    ['  lead and trail  ', 16, 'lead and trail'],
    ['tab\there', 12, 'tabhere'],
    ['new\nline', 12, 'newline'],
    ['a  -  b', 12, 'a - b'],
    ['Abcdefghijk lmn', 12, 'Abcdefghijk'],
    ['ﬁsh', 12, 'sh'],
    ['ｗｉｄｅ', 12, ''],
    ['Straße_9', 12, 'Strae9'],
    ['😀😀😀', 12, ''],
    ['Moon-Pie 2', 12, 'Moon-Pie 2'],
  ];

  it.each(PINNED)('%j (max %i) → %j', (input, max, out) => {
    expect(sanitizeName(input, max)).toBe(out);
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
