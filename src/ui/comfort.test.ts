import { act, cleanup, render } from '@testing-library/preact';
import { h } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newCoop } from '../core/coop';
import { testEnv } from '../core/env';
import { applyComfort, comfortOf, gameSpeed, readMedia, SLOW_GAME_SPEED, useComfort } from './comfort';
import { coop, resetState } from './state';

const r = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
if (!r.ok) throw new Error(r.error);
const base = r.coop;
const none = { contrastMore: false, reduceMotion: false };
const both = { contrastMore: true, reduceMotion: true };
const withComfort = (comfort: Record<string, boolean>) => ({ ...base, settings: { ...base.settings, comfort } });

/** Stub matchMedia with per-query matches and a way to fire change. */
function stubMedia(matches: Record<string, boolean>) {
  const listeners = new Map<string, Set<() => void>>();
  const removed: string[] = [];
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() {
      return matches[q] ?? false;
    },
    addEventListener: (_: string, f: () => void) => {
      if (!listeners.has(q)) listeners.set(q, new Set());
      listeners.get(q)!.add(f);
    },
    removeEventListener: (_: string, f: () => void) => {
      listeners.get(q)?.delete(f);
      removed.push(q);
    },
  }));
  return { matches, listeners, removed };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetState();
  for (const c of ['big-text', 'high-contrast', 'slow-games']) document.documentElement.classList.remove(c);
});

describe('comfort', () => {
  it('comfortOf: no stored keys follows media for contrast and slow, big is off; stored false beats media true', () => {
    expect(comfortOf(undefined, none)).toEqual({ big: false, contrast: false, slow: false });
    expect(comfortOf(base.settings, both)).toEqual({ big: false, contrast: true, slow: true });
    expect(comfortOf(withComfort({ contrast: false, slow: false }).settings, both)).toEqual({ big: false, contrast: false, slow: false });
    expect(comfortOf(withComfort({ big: true }).settings, none)).toEqual({ big: true, contrast: false, slow: false });
  });

  it('readMedia is false without matchMedia and follows the two queries with it', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(readMedia()).toEqual(none);
    stubMedia({ '(prefers-contrast: more)': true });
    expect(readMedia()).toEqual({ contrastMore: true, reduceMotion: false });
  });

  it('applyComfort toggles big-text, high-contrast and slow-games on the root', () => {
    const root = document.createElement('div');
    applyComfort({ big: true, contrast: false, slow: true }, root);
    expect([...root.classList].sort()).toEqual(['big-text', 'slow-games']);
    applyComfort({ big: false, contrast: true, slow: false }, root);
    expect([...root.classList]).toEqual(['high-contrast']);
  });

  it('gameSpeed is 1 with no coop and 0.7 with slow on', () => {
    expect(SLOW_GAME_SPEED).toBe(0.7);
    expect(gameSpeed()).toBe(1);
    coop.value = withComfort({ slow: true });
    expect(gameSpeed()).toBe(0.7);
    coop.value = withComfort({ slow: false });
    expect(gameSpeed()).toBe(1);
  });

  it('useComfort re-applies when a media query changes and the key is not stored', () => {
    const m = stubMedia({});
    const Probe = () => {
      useComfort(coop.value);
      return null;
    };
    coop.value = base;
    const { unmount } = render(h(Probe, null));
    const root = document.documentElement;
    expect(root.classList.contains('high-contrast')).toBe(false);
    m.matches['(prefers-contrast: more)'] = true;
    act(() => m.listeners.get('(prefers-contrast: more)')!.forEach((f) => f()));
    expect(root.classList.contains('high-contrast')).toBe(true);
    // a stored choice wins
    act(() => {
      coop.value = withComfort({ contrast: false, big: true });
    });
    expect(root.classList.contains('high-contrast')).toBe(false);
    expect(root.classList.contains('big-text')).toBe(true);
    unmount();
    expect(m.removed.sort()).toEqual(['(prefers-contrast: more)', '(prefers-reduced-motion: reduce)']);
  });
});
