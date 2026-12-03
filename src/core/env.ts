import { bytesToHex } from './hash';
import { createRng } from './rng';

export interface Env {
  now(): number;
  randomU32(): number;
}

export const browserEnv: Env = {
  now: () => Date.now(),
  randomU32: () => crypto.getRandomValues(new Uint32Array(1))[0]!,
};

export function testEnv(start: number, seed?: number): Env & { advance(ms: number): void } {
  const rng = createRng(seed ?? 1);
  let elapsed = 0;
  return {
    now: () => start + elapsed,
    randomU32: () => Math.floor(rng.next() * 4294967296),
    advance: (ms) => {
      elapsed += ms;
    },
  };
}

function randomHex(env: Env, chars: number): string {
  const bytes = new Uint8Array(Math.ceil(chars / 2));
  for (let i = 0; i < bytes.length; i += 4) {
    const w = env.randomU32() >>> 0;
    for (let j = 0; j < 4 && i + j < bytes.length; j++) bytes[i + j] = (w >>> (8 * j)) & 0xff;
  }
  return bytesToHex(bytes).slice(0, chars);
}

export const newPetId = (env: Env): string => randomHex(env, 12);
export const newCoopId = (env: Env): string => randomHex(env, 8);
export const newEggId = (env: Env): string => randomHex(env, 12);
