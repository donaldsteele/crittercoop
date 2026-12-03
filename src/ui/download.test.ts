import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear, set } from 'idb-keyval';
import { resetSaveStore, saveStore } from '../store/db';
import { downloadRawSave } from './download';
import m4Json from '../../tests/fixtures/save.m4.json';
import m5Json from '../../tests/fixtures/save.m5.json';

let blobs: Blob[] = [];

beforeEach(async () => {
  resetSaveStore();
  await clear(saveStore());
  blobs = [];
  // jsdom has no object URLs; capture the file's Blob instead.
  URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return 'blob:test';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

const downloaded = async (): Promise<Record<string, unknown>> => {
  expect(await downloadRawSave()).toBe('downloaded');
  expect(blobs).toHaveLength(1);
  return JSON.parse(await blobs[0]!.text()) as Record<string, unknown>;
};

describe('downloadRawSave', () => {
  it('a save of a coop v0.1.0 can read downloads as schema 1', async () => {
    await set('save', JSON.parse(JSON.stringify(m4Json)), saveStore());
    const out = await downloaded();
    expect(out.app).toBe('crittercoop');
    expect(out.schema).toBe(1);
  });

  it('a save of a coop v0.1.0 can\'t read downloads as schema 2', async () => {
    await set('save', JSON.parse(JSON.stringify(m5Json)), saveStore());
    const out = await downloaded();
    expect(out.schema).toBe(2);
    expect(out.coop).toEqual(m5Json.coop);
  });

  it('a save that fails to migrate downloads exactly as stored', async () => {
    const broken = { ...JSON.parse(JSON.stringify(m5Json)), revision: 'oops' };
    await set('save', broken, saveStore());
    expect(await downloaded()).toEqual({ app: 'crittercoop', ...broken });
  });
});
