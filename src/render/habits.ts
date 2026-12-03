import { HABITS } from '../data';
import type { HabitKey } from '../data';
import { moodOf } from '../core/needs';
import type { PetEntry } from '../core/types';
import type { FrameKey } from './sprites';

export type OverlayKey = 'heart' | 'zzz' | 'sparkle' | 'note';
export interface Pose {
  frame: FrameKey; dx: number; dy: number; flip: boolean;
  overlay?: OverlayKey; overlayDx?: number; overlayDy?: number;
}

const BLINK_EVERY = 3500;
const BLINK_MS = 150;
export const SPARKLE_SPOTS: readonly (readonly [number, number])[] = [[-3, 1], [10, 0], [11, 7], [-3, 8]];
export const OVERLAY_HOME = { dx: 9, dy: -4 }; // default overlay spot in sprite pixels
/** How far habits move a pet, in sprite pixels: up for a hop, down for a peek, sideways for a fidget or sway. */
export const HOP_RISE = 3;
export const PEEK_DIP = 2;
export const SWAY = 1;

const norm = (n: number) => n + 0; // folds -0 into 0

/** Pure: pose for a habit at time tMs for a pet whose offset is phase. Offsets are in sprite pixels. */
export function habitPose(habit: HabitKey, tMs: number, phase: number, reducedMotion: boolean): Pose {
  const t = tMs + phase;
  let frame: FrameKey = t % BLINK_EVERY < BLINK_MS ? 'idle1' : 'idle0';
  let dx = 0, dy = 0, flip = false;
  let overlay: OverlayKey | undefined;
  let overlayDx: number | undefined, overlayDy: number | undefined;

  switch (habit) {
    case 'hop': {
      const c = t % 2400;
      if (c < 300) dy = Math.round(-HOP_RISE * Math.sin((Math.PI * c) / 300));
      else if (c < 1300) overlay = 'heart';
      break;
    }
    case 'doze':
      if (t % 5000 < 3000) { frame = 'sleep'; overlay = 'zzz'; }
      break;
    case 'fidget': {
      const c = t % 1600;
      if (c < 600) dx = Math.floor(c / 100) % 2 === 0 ? SWAY : -SWAY;
      break;
    }
    case 'twinkle': {
      const [sx, sy] = SPARKLE_SPOTS[Math.floor(t / 600) % SPARKLE_SPOTS.length]!;
      overlay = 'sparkle'; overlayDx = sx; overlayDy = sy;
      break;
    }
    case 'sway':
      dx = Math.round(SWAY * Math.sin((2 * Math.PI * t) / 3000));
      break;
    case 'spin':
      flip = t % 4000 < 400;
      break;
    case 'peek':
      if (t % 3000 < 500) dy = PEEK_DIP;
      break;
    case 'wiggle':
      frame = Math.floor(t / 250) % 2 === 0 ? 'idle0' : 'idle1';
      break;
  }

  if (reducedMotion) { dx = 0; dy = 0; flip = false; }
  const pose: Pose = { frame, dx: norm(dx), dy: norm(dy), flip };
  if (overlay) {
    pose.overlay = overlay;
    if (overlayDx !== undefined) { pose.overlayDx = overlayDx; pose.overlayDy = overlayDy; }
  }
  return pose;
}

export function poseFor(entry: PetEntry, tMs: number, reducedMotion: boolean): Pose {
  if (entry.life.sleeping) return { frame: 'sleep', dx: 0, dy: 0, flip: false, overlay: 'zzz' };
  const mood = moodOf(entry.life.needs);
  if (mood === 'sad' || mood === 'miserable') return { frame: 'sad', dx: 0, dy: 0, flip: false };
  const habit = HABITS.find((h) => h.id === entry.pet.genes.habit)?.key ?? 'wiggle';
  return habitPose(habit, tMs, entry.pet.seed % 10_000, reducedMotion);
}
