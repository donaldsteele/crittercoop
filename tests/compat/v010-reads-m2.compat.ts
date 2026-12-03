// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves v0.1.0's own decoder answers 'unknown-content' for M2's new species instead of crashing
// or misreading the code. The script rewrites the two relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { decodeAnyCode, decodeShareCode } from '../../src/core/sharecode';
import shareFixtures from '../fixtures/sharecodes.m2.json';
import sparFixtures from '../fixtures/spar.m2.json';

const UNKNOWN = { ok: false, error: 'unknown-content' };

describe('v0.1.0 reads M2 codes', () => {
  it('rejects every new-species share code as unknown-content, and decodes the rest', () => {
    const list = shareFixtures as unknown as { code: string; newSpecies: boolean }[];
    expect(list.length).toBeGreaterThanOrEqual(13);
    for (const { code, newSpecies } of list) {
      const r = decodeShareCode(code);
      if (newSpecies) expect(r, code).toEqual(UNKNOWN);
      else expect(r.ok, code).toBe(true);
    }
  });

  it('rejects every new-species spar code as unknown-content', () => {
    const list = sparFixtures as unknown as { codes: [string, string] }[];
    expect(list.length).toBeGreaterThanOrEqual(4);
    for (const f of list) for (const code of f.codes) expect(decodeAnyCode(code), code).toEqual(UNKNOWN);
  });
});
