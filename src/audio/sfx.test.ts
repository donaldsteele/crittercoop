import { afterEach, describe, expect, it, vi } from 'vitest';
import { sfx } from './sfx';
import type { SfxName } from './sfx';

const ALL: SfxName[] = ['tap', 'grow', 'feed', 'love', 'yuck', 'hatch', 'play', 'sleep', 'error', 'clash', 'whoosh', 'cheer', 'depart', 'return', 'catch', 'jump', 'bump', 'flip', 'win', 'combine'];

function fakeAudio() {
  const node = () => ({
    connect: vi.fn((n: unknown) => n),
    start: vi.fn(),
    stop: vi.fn(),
    type: '',
    frequency: { value: 0, setValueAtTime: vi.fn() },
    gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
  });
  const oscillators: ReturnType<typeof node>[] = [];
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: vi.fn(() => {
      const o = node();
      oscillators.push(o);
      return o;
    }),
    createGain: vi.fn(node),
  };
  const ctor = vi.fn(function AudioContext() {
    return ctx;
  });
  return { ctor, oscillators };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sfx', () => {
  it('muted sfx never creates an AudioContext', () => {
    const { ctor } = fakeAudio();
    vi.stubGlobal('AudioContext', ctor);
    sfx.setMuted(true);
    for (const name of ALL) sfx.play(name);
    expect(ctor).not.toHaveBeenCalled();
  });

  it('unmuted sfx creates one AudioContext lazily and plays tones', () => {
    const { ctor, oscillators } = fakeAudio();
    vi.stubGlobal('AudioContext', ctor);
    sfx.setMuted(false);
    expect(ctor).not.toHaveBeenCalled();
    sfx.play('feed');
    sfx.play('love');
    expect(ctor).toHaveBeenCalledTimes(1);
    expect(oscillators.length).toBeGreaterThan(1);
    expect(oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(true);
  });

  it('every sound, the spar ones included, plays tones unmuted without throwing', async () => {
    const { ctor, oscillators } = fakeAudio();
    vi.stubGlobal('AudioContext', ctor);
    vi.resetModules(); // a fresh module, so its lazy AudioContext is this test's fake
    const { sfx: fresh } = await import('./sfx');
    fresh.setMuted(false);
    for (const name of ALL) {
      const before = oscillators.length;
      expect(() => fresh.play(name), name).not.toThrow();
      expect(oscillators.length, name).toBeGreaterThan(before);
    }
  });

  it('combine plays E5, G5 then C6, muted and unmuted, without throwing', async () => {
    const { ctor, oscillators } = fakeAudio();
    vi.stubGlobal('AudioContext', ctor);
    vi.resetModules();
    const { sfx: fresh } = await import('./sfx');
    fresh.setMuted(true);
    expect(() => fresh.play('combine')).not.toThrow();
    expect(oscillators).toHaveLength(0);
    fresh.setMuted(false);
    expect(() => fresh.play('combine')).not.toThrow();
    expect(oscillators.map((o) => o.frequency.setValueAtTime.mock.calls[0]![0])).toEqual([659, 784, 1047]);
    expect(oscillators.every((o) => o.type === 'square')).toBe(true);
  });
});
