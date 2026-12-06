// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves what v0.1.0 does with v0.12.0's Game night codes: an entry code (kind 3) and a trophy code (kind 4) are
// kinds v0.1.0 doesn't know, so both of its decoders answer 'newer-version' ("needs a newer Critter Coop"), never a
// crash or a misread.
// The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { decodeAnyCode, decodeShareCode } from '../../src/core/sharecode';
import fixtures from '../fixtures/sharecodes.m12.json';

const NEWER = { ok: false, error: 'newer-version' };

describe('v0.1.0 reads M12 codes', () => {
  it('answers newer-version for the entry and the trophy code', () => {
    const list = fixtures as unknown as { kind: string; code: string }[];
    expect(list.map((f) => f.kind)).toEqual(['entry', 'trophy']);
    for (const { code } of list) {
      expect(decodeShareCode(code), code).toEqual(NEWER);
      expect(decodeAnyCode(code), code).toEqual(NEWER);
    }
  });
});
