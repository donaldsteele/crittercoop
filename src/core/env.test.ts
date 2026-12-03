import { describe, expect, it } from 'vitest';
import { newCoopId, newEggId, newPetId, testEnv } from './env';

describe('env', () => {
  it('ids', () => {
    expect(newPetId(testEnv(0))).toMatch(/^[0-9a-f]{12}$/);
    expect(newCoopId(testEnv(0))).toMatch(/^[0-9a-f]{8}$/);
    expect(newEggId(testEnv(0))).toMatch(/^[0-9a-f]{12}$/);
    const a = testEnv(0, 7);
    const b = testEnv(0, 7);
    expect([newPetId(a), newCoopId(a), newEggId(a)]).toEqual([newPetId(b), newCoopId(b), newEggId(b)]);
  });
  it('testEnv advances time', () => {
    const e = testEnv(100);
    e.advance(50);
    expect(e.now()).toBe(150);
  });
});
