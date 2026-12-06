import { statSync } from 'node:fs';

export type Target = 'bluesky' | 'mastodon';
export interface ImageInput {
  path: string;
  alt: string;
}

export const LIMITS = { bluesky: { text: 300, images: 4, imageBytes: 1_000_000 }, mastodon: { text: 500, images: 4 } } as const;

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Bluesky counts graphemes; Mastodon counts characters (code points). */
export function countText(text: string, target: Target): number {
  return target === 'bluesky' ? [...segmenter.segment(text)].length : [...text].length;
}

export function checkLimits(text: string, images: ImageInput[], target: Target): string[] {
  const errors: string[] = [];
  const max = LIMITS[target].text;
  if (text.trim() === '') errors.push(`${target}: text is empty`);
  const n = countText(text, target);
  if (n > max) errors.push(`${target}: text is ${n} ${target === 'bluesky' ? 'graphemes' : 'characters'}, limit is ${max}`);
  if (images.length > LIMITS[target].images) errors.push(`${target}: ${images.length} images, limit is ${LIMITS[target].images}`);
  images.forEach((img, i) => {
    if (img.alt.trim() === '') errors.push(`${target}: image ${i + 1} has no alt text`);
    let size: number;
    try {
      size = statSync(img.path).size;
    } catch {
      errors.push(`${target}: image ${i + 1} not readable at ${img.path}`);
      return;
    }
    if (target === 'bluesky' && size > LIMITS.bluesky.imageBytes) {
      errors.push(`${target}: image ${i + 1} is ${size} bytes, limit is 1,000,000 (not resized)`);
    }
  });
  return errors;
}
