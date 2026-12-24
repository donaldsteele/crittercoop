// Runs inside a v0.1.0 checkout (scripts/compat-v010.sh), never in the normal Vitest run.
// It proves what v0.1.0 does with v0.14.0's gift codes (kind 5) and team codes (kind 6): kinds v0.1.0 doesn't know,
// so both of its decoders answer 'newer-version' ("needs a newer Critter Coop"), never a crash or a misread.
// The script rewrites the relative import paths below for that checkout.
import { describe, expect, it } from 'vitest';
import { decodeAnyCode, decodeShareCode } from '../../src/core/sharecode';
import fixtures from '../fixtures/sharecodes.m14.json';

const NEWER = { ok: false, error: 'newer-version' };

describe('v0.1.0 reads M14 codes', () => {
  it('answers newer-version for every gift and team code', () => {
    const list = fixtures as unknown as { kind: string; code: string }[];
    expect(list.map((f) => f.kind)).toEqual(['gift', 'gift', 'gift', 'team']);
    for (const { code } of list) {
      expect(decodeShareCode(code), code).toEqual(NEWER);
      expect(decodeAnyCode(code), code).toEqual(NEWER);
    }
  });
});
