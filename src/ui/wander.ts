import { hash32 } from '../core/hash';

/**
 * Where a wandering pet stands at time `tMs`: a left edge in [0, width - spriteW].
 * Two slow sine waves with per-pet speeds and phases from `seed`, so pets drift
 * back and forth at different paces. Pure and deterministic.
 */
export function wanderX(seed: number, tMs: number, width: number, spriteW: number): number {
  const range = Math.max(0, width - spriteW);
  if (range === 0) return 0;
  const h1 = hash32('wander', seed >>> 0);
  const h2 = hash32('wander2', seed >>> 0);
  const period1 = 26_000 + (h1 % 18_000); // ms per full sweep
  const period2 = 9_000 + (h2 % 7_000);
  const phase1 = ((h1 >>> 16) / 65_536) * 2 * Math.PI;
  const phase2 = ((h2 >>> 16) / 65_536) * 2 * Math.PI;
  // Wrap time to whole periods first so large epoch values keep full precision.
  const a = Math.sin(((tMs % period1) / period1) * 2 * Math.PI + phase1);
  const b = Math.sin(((tMs % period2) / period2) * 2 * Math.PI + phase2);
  const u = 0.5 + 0.5 * (0.75 * a + 0.25 * b); // 0..1
  return Math.min(range, Math.max(0, Math.round(u * range)));
}
