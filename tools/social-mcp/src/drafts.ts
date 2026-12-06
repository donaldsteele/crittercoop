import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Target, ImageInput } from './limits.ts';

export interface DraftInput {
  text: string;
  textByTarget?: Partial<Record<Target, string>>;
  targets: Target[];
  images: ImageInput[];
}
export interface Draft extends DraftInput {
  id: string;
  hash: string;
  createdAt: string;
  published?: Partial<Record<Target, string>>;
  /** Fixed before the first Bluesky attempt so a retry can't make a second record. Not in the hash. */
  blueskyRkey?: string;
}

export function draftsDir(): string {
  return process.env.CRITTERCOOP_DRAFTS_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'drafts');
}

export function textFor(d: DraftInput, target: Target): string {
  return d.textByTarget?.[target] ?? d.text;
}

/** SHA-256 of canonical JSON of text, targets and image bytes + alt text. */
export function computeHash(d: DraftInput, bytes?: Buffer[]): string {
  const targets = [...d.targets].sort();
  const canonical = {
    text: d.text,
    textByTarget: Object.fromEntries(targets.filter((t) => d.textByTarget?.[t] !== undefined).map((t) => [t, d.textByTarget![t]])),
    targets,
    images: d.images.map((i, n) => ({ alt: i.alt, sha256: createHash('sha256').update(bytes?.[n] ?? readFileSync(i.path)).digest('hex') })),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function fileFor(id: string): string {
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('Invalid draft id');
  return join(draftsDir(), `${id}.json`);
}

export function saveDraft(input: DraftInput): { id: string; hash: string } {
  const hash = computeHash(input);
  const id = randomUUID().slice(0, 8);
  const draft: Draft = { text: input.text, textByTarget: input.textByTarget, targets: input.targets, images: input.images.map((i) => ({ path: i.path, alt: i.alt })), id, hash, createdAt: new Date().toISOString() };
  writeDraft(draft);
  return { id, hash };
}

export function writeDraft(d: Draft): void {
  mkdirSync(draftsDir(), { recursive: true });
  const f = fileFor(d.id);
  writeFileSync(f + '.tmp', JSON.stringify(d, null, 2));
  renameSync(f + '.tmp', f);
}

export function loadDraft(id: string): Draft | null {
  let f: string;
  try {
    f = fileFor(id);
  } catch {
    return null;
  }
  if (!existsSync(f)) return null;
  return JSON.parse(readFileSync(f, 'utf-8')) as Draft;
}

/** Recomputes the hash from the stored fields and the image files now on disk. */
export function verifyDraft(d: Draft): boolean {
  try {
    return computeHash(d) === d.hash;
  } catch {
    return false;
  }
}
