import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { startSitter } from '../../core/sitter';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import * as decorArt from '../../render/decorArt';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';

vi.mock('../../render/decorArt', async (orig) => {
  const m = await orig<typeof import('../../render/decorArt')>();
  return { ...m, drawBackDecor: vi.fn(m.drawBackDecor) };
});

const T0 = Date.UTC(2026, 2, 14);
const DAY = 86_400_000;

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
});

async function setup() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  return env;
}

const dateText = `The pet sitter has your pets since ${new Date(T0 + TUNING.hatchMs).toLocaleDateString()}.`;

describe('Settings: Going away', () => {
  it('explains the sitter and only starts it after the confirm', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Going away?' })).toBeTruthy();
    expect(screen.getByText(/won't get hungry, bored or tired, won't grow up and won't run away/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave pets with the sitter' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBe(document.activeElement);
    expect(coop.value!.sitter).toBeUndefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(coop.value!.sitter).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Leave pets with the sitter' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Leave them' }));
    });
    await waitFor(() => expect(coop.value!.sitter).toBeDefined());
    // Settings stays reachable and shows the sitter is on.
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Leave pets with the sitter' })).toBeNull();
  });
});

describe('Pet sitter screen', () => {
  it.each(['#/', '#/meadow', '#/adopt', '#/kitchen', '#/journal', '#/pet/x'])('replaces %s', async (hash) => {
    const env = await setup();
    await runOp(startSitter);
    env.advance(DAY);
    navigate(hash);
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Pet sitter' })).toBeTruthy();
    expect(screen.getByText(dateText)).toBeTruthy();
    expect(screen.getByRole('button', { name: "I'm back" })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('#/settings');
    expect(document.querySelector('nav.navbar')).toBeNull();
  });

  it('keeps Settings reachable and leads back to the sitter screen', async () => {
    await setup();
    await runOp(startSitter);
    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy());
    fireEvent.click(within(document.querySelector('nav.navbar') as HTMLElement).getByRole('link', { name: 'Yard' }));
    expect(screen.getByRole('heading', { name: 'Pet sitter' })).toBeTruthy();
  });

  it("I'm back ends the sitter, welcomes the player and opens the Coop", async () => {
    const env = await setup();
    await runOp(startSitter);
    env.advance(3 * DAY + 5);
    navigate('#/journal'); // any screen but the Coop (#/meadow is the world now, v0.21.0)
    render(<App />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: "I'm back" }));
    });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Moon barn' })).toBeTruthy());
    expect(coop.value!.sitter).toBeUndefined();
    expect(location.hash).toBe('#/');
    const live = screen.getByText('Welcome back! Your pets were looked after for 3 days.');
    expect(live.closest('[role="status"]')).toBeTruthy();
    expect(document.getElementById('toast-stack')!.contains(live)).toBe(true);
  });

  it.each([
    [0, 'Welcome back! Your pets were looked after today.'],
    [DAY, 'Welcome back! Your pets were looked after for 1 day.'],
  ])('words %i ms away', async (ms, text) => {
    const env = await setup();
    await runOp(startSitter);
    env.advance(ms);
    render(<App />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: "I'm back" }));
    });
    await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
  });

  it.each(['#/adopt/ABCDEF', '#/spar/ABCDEF', '#/trophy/ABCDEF'])('makes %s wait and opens it after I\'m back', async (hash) => {
    await setup();
    await runOp(startSitter);
    navigate(hash);
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Pet sitter' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: "I'm back" }));
    });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Pet sitter' })).toBeNull());
    await screen.findByText(/^Welcome back!/); // "I'm back" has finished, and chosen whether to go home
    expect(location.hash).toBe(hash);
    expect(screen.queryByRole('heading', { name: 'Moon barn' })).toBeNull();
  });
});

describe('Pet sitter screen decor', () => {
  it('the sitter scene draws the layout', async () => {
    await setup();
    await runOp((c) => ({ ok: true, coop: { ...c, decor: { 6: 1 }, yard: { 0: 6, 3: 3 } } }));
    await runOp(startSitter);
    // (every method a no-op; no `canvas`, as a stand-in context has none to give)
    const stub = new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : k === 'canvas' ? undefined : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub as unknown as CanvasRenderingContext2D);
    const spy = vi.mocked(decorArt.drawBackDecor);
    spy.mockClear();
    navigate('#/');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Pet sitter' })).toBeTruthy();
    // the Scene paints its backdrop picture (hilltop pieces and all) over the frames after it renders (Scene's backdropReady)
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls.every((a) => JSON.stringify(a[1]) === JSON.stringify([{ slot: 0, decorId: 6 }, { slot: 3, decorId: 3 }]))).toBe(true);
  });
});
