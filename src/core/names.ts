/** The 64 symbols a name may use. A symbol's index is its 6-bit code in share codes, so this order is frozen. */
export const NAME_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -';
export const PET_NAME_MAX = 12;
export const COOP_NAME_MAX = 16;

/** Fold accents, drop anything outside NAME_CHARSET and collapse runs of spaces. */
function keepCharset(input: string): string {
  let kept = '';
  for (const ch of input.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) {
    if (NAME_CHARSET.includes(ch)) kept += ch;
  }
  return kept.replace(/ {2,}/g, ' ');
}

/**
 * Fold accents, drop anything outside NAME_CHARSET, tidy spaces and cut to `max`. May return ''.
 * Part of share code v1: decoders accept a name only if sanitizeName leaves it unchanged, so this behaviour is
 * frozen from the first public deploy (names.test.ts pins it). Never change it; a new rule needs a new code version.
 */
export function sanitizeName(input: string, max: number): string {
  return keepCharset(input).trim().slice(0, max).trim();
}

/** For live text fields: like sanitizeName, but one trailing space survives so the next word can be typed. */
export function sanitizeTyping(input: string, max: number): string {
  return keepCharset(input).trimStart().slice(0, max);
}
