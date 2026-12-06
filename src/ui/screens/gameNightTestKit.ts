import { cleanup } from '@testing-library/preact';
import { afterEach, beforeEach, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { adopt, makeShare, newCoop, tick } from '../../core/coop';
import { testEnv } from '../../core/env';
import { decodeAnyCode, encodeEntryCode } from '../../core/sharecode';
import type { CoopState } from '../../core/types';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';

// Shared setup for the Game night screen tests.

export const T0 = Date.UTC(2026, 2, 14);
export const HOUR = 3_600_000;

export function useGameNightTestSetup(): void {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
    resetState();
    resetSaveStore();
    await clear(saveStore());
    localStorage.clear();
    sessionStorage.clear();
    location.hash = '';
  });
  afterEach(() => {
    cleanup();
    resetState();
  });
}

/** Another coop with one hatched pet; each seed gives a different coop. */
export function friendCoop(seed: number, name = 'Sunny barn'): CoopState {
  const env = testEnv(T0 - HOUR, seed);
  const made = newCoop(name, env);
  if (!made.ok) throw new Error('newCoop failed');
  env.advance(TUNING.hatchMs);
  return tick(made.coop, env).coop;
}

/** A friend's entry code (and the coop and pet behind it). */
export function friendEntry(seed: number, name = 'Sunny barn') {
  const c = friendCoop(seed, name);
  const pet = Object.values(c.pets)[0]!.pet;
  return { code: encodeEntryCode({ pet, senderCoopId: c.coopId, senderCoopName: c.coopName, nonce: seed }), coop: c, pet };
}

/** Boot "Moon barn" with its starter pet hatched, plus `extra` adopted copies of friends' pets. */
export async function bootHost(extra = 0) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  env.advance(HOUR);
  for (let i = 0; i < extra; i++) {
    const f = friendCoop(500 + i);
    const pet = Object.values(f.pets)[0]!.pet;
    const d = decodeAnyCode(makeShare(f, pet.id, 'copy', testEnv(T0, 600 + i)).code);
    if (!d.ok || d.kind === 'spar') throw new Error('bad copy code');
    const r = await runOp((s, e) => adopt(s, d.payload, e));
    if (!r.ok) throw new Error(r.error);
  }
  return { env, c: coop.value!, ids: Object.keys(coop.value!.pets) };
}
