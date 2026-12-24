import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { clear, get, set } from 'idb-keyval';
import { testEnv } from '../core/env';
import { resetSaveStore, saveStore } from '../store/db';
import { App } from './App';
import { boot, coop, resetState, storage } from './state';

afterEach(() => cleanup());

test('renders the game title', () => {
  render(<App />);
  expect(screen.getByText('Critter Coop')).toBeTruthy();
});

describe('a stored save that cannot be read', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
    resetState();
    resetSaveStore();
    await clear(saveStore());
    location.hash = '';
  });

  afterEach(() => resetState());

  it('says so instead of the private-browsing banner, offers the raw save, and never writes over it', async () => {
    const junk = { schema: 1, coop: { pets: 'oops' } };
    await set('save', junk, saveStore());
    await boot(testEnv(Date.UTC(2026, 2, 14), 1));
    expect(storage.value).toBe('corrupt');
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
      blob = b as Blob;
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<App />);
    expect(screen.getByText("Your saved coop couldn't be read. Nothing has been changed.")).toBeTruthy();
    expect(screen.queryByText(/private browsing/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Download my save' }));
    await waitFor(() => expect(blob).toBeTruthy());
    // Its coop can't be shown to hold only v0.1.0 content, so the file says schema 2 (ruling PF4 amended).
    expect(JSON.parse(await blob!.text())).toEqual({ app: 'crittercoop', ...junk, schema: 2 });
    expect(await get('save', saveStore())).toEqual(junk);
  });
});

describe('comfort classes', () => {
  afterEach(() => {
    cleanup();
    resetState();
    for (const c of ['big-text', 'high-contrast', 'slow-games']) document.documentElement.classList.remove(c);
  });

  it('puts the saved comfort choices on <html>, and follows the phone before any is saved', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)', addEventListener() {}, removeEventListener() {} }));
    try {
      render(<App />);
      const root = document.documentElement;
      expect(root.classList.contains('slow-games')).toBe(true);
      expect(root.classList.contains('big-text')).toBe(false);
      const { newCoop } = await import('../core/coop');
      const made = newCoop('Moon barn', testEnv(Date.UTC(2026, 2, 14), 1));
      if (!made.ok) throw new Error(made.error);
      coop.value = { ...made.coop, settings: { ...made.coop.settings, comfort: { big: true, slow: false } } };
      await waitFor(() => expect(root.classList.contains('big-text')).toBe(true));
      expect(root.classList.contains('slow-games')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
