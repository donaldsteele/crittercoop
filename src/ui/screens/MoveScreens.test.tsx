import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { startSitter } from '../../core/sitter';
import { TUNING } from '../../data';
import { exportBackup } from '../../store/backup';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import type { SaveFile } from '../../store/save';
import { restoredCoop } from '../../core/coop';
import { makeFrames } from '../../store/transfer';
import { App } from '../App';
import { navigate, parseRoute } from '../router';
import { boot, coop, replaceCoop, createCoop, currentSave, onboarding, resetState, runOp, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);

const scanner = vi.hoisted(() => ({
  props: null as null | { onResult: (t: string) => void; onUnavailable: () => void; continuous?: boolean },
  mounts: 0,
}));
vi.mock('../components/QrScanner', () => ({
  QrScanner: (p: { onResult: (t: string) => void; onUnavailable: () => void; continuous?: boolean }) => {
    scanner.props = p;
    return <div data-testid="scanner" />;
  },
}));

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
  scanner.props = null;
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  resetState();
});

async function setup(name = 'Moon barn') {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop(name);
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  return env;
}

/** The backup text of a coop made on "the old phone", then the state wiped to a fresh app. */
async function oldPhone(sitter = false): Promise<{ text: string; name: string; pets: number }> {
  await setup('Old barn');
  if (sitter) await runOp(startSitter);
  const c = coop.value!;
  const text = exportBackup(currentSave()!);
  return { text, name: c.coopName, pets: Object.keys(c.pets).length };
}
async function freshApp() {
  resetState();
  resetSaveStore();
  await clear(saveStore());
  await boot(testEnv(T0 + 1000, 5));
}
const feed = (t: string) => act(() => scanner.props!.onResult(t));

describe('routes', () => {
  it('reads the move routes', () => {
    expect(parseRoute('#/move/send')).toEqual({ name: 'moveSend' });
    expect(parseRoute('#/move/receive')).toEqual({ name: 'moveReceive' });
    expect(parseRoute('#/move')).toEqual({ name: 'home' });
  });
});

describe('entry points', () => {
  it('Settings offers both buttons', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Move to a new phone' }));
    expect(location.hash).toBe('#/move/send');
    cleanup();
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Move a coop here' }));
    expect(location.hash).toBe('#/move/receive');
  });
  it('the first screen of a fresh app offers Move a coop here', async () => {
    await boot(testEnv(T0, 1));
    navigate('#/');
    render(<App />);
    expect(screen.getByText('Moving from another phone?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move a coop here' }));
    expect(location.hash).toBe('#/move/receive');
    expect(screen.getByRole('heading', { name: 'Move a coop here' })).toBeTruthy();
  });
});

describe('send screen', () => {
  it('cycles frames, pauses, resumes', async () => {
    await setup();
    // A big coop (the frozen m9 fixture) so there are several codes to loop through.
    const m9 = JSON.parse(readFileSync('tests/fixtures/save.m9.json', 'utf8')) as SaveFile;
    await replaceCoop(restoredCoop(m9.coop));
    const frames = await makeFrames(exportBackup(currentSave()!));
    expect(frames.length).toBeGreaterThan(1);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    navigate('#/move/send');
    const { unmount } = render(<App />);
    await vi.waitFor(() => expect(document.querySelector('canvas.qr')).toBeTruthy());
    const frame = () => document.querySelector('canvas.qr')!.getAttribute('data-frame')!;
    expect(frame()).toMatch(/^CCM1:/);
    const n = frames.length;
    expect(screen.getByText(`Code 1 of ${n}`)).toBeTruthy();
    expect(screen.getByText(/On the new phone, open Critter Coop and choose Move a coop here\. Hold the phones close until it says done\./)).toBeTruthy();
    expect(screen.getByText('After the move, both phones have this coop. Keep playing on the new one.')).toBeTruthy();
    const seen = new Set<string>();
    for (let i = 0; i < n; i++) {
      seen.add(frame());
      expect(screen.getByText(`Code ${i + 1} of ${n}`)).toBeTruthy();
      act(() => { vi.advanceTimersByTime(600); });
    }
    expect(seen.size).toBe(n);
    expect(screen.getByText(`Code 1 of ${n}`)).toBeTruthy(); // looped
    {
      const loop = vi.getTimerCount();
      fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
      expect(vi.getTimerCount()).toBe(loop - 1);
      act(() => { vi.advanceTimersByTime(3000); });
      expect(screen.getByText(`Code 1 of ${n}`)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
      act(() => { vi.advanceTimersByTime(600); });
      expect(screen.getByText(`Code 2 of ${n}`)).toBeTruthy();
    }
    const before = vi.getTimerCount();
    act(() => unmount());
    expect(vi.getTimerCount()).toBeLessThan(before); // the loop's interval is cleared on unmount // the loop's interval is cleared on unmount
  });
});

describe('receive screen', () => {
  it('collects frames in any order, then confirms and replaces the coop', async () => {
    const old = await oldPhone();
    const frames = await makeFrames(old.text, 'ABCD');
    await setup('New barn');
    navigate('#/move/receive');
    render(<App />);
    expect(scanner.props!.continuous).toBe(true);
    const order = frames.map((_, i) => i).reverse();
    for (const i of order.slice(0, -1)) {
      await feed(frames[i]!);
      await feed(frames[i]!); // a repeat changes nothing
    }
    expect(screen.getByText(`Got ${frames.length - 1} of ${frames.length}`)).toBeTruthy();
    await feed(frames[order[order.length - 1]!]!);
    expect(await screen.findByText(old.name)).toBeTruthy();
    expect(screen.getByText(new RegExp(`${old.pets} pet`))).toBeTruthy();
    expect(screen.getByText('This replaces the coop on this phone.')).toBeTruthy();
    expect(coop.value!.coopName).toBe('New barn'); // nothing yet
    fireEvent.click(screen.getByRole('button', { name: 'Use this coop' }));
    await waitFor(() => expect(coop.value!.coopName).toBe(old.name));
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.coopName).toBe(old.name);
  });

  it('Cancel keeps the coop', async () => {
    const old = await oldPhone();
    const frames = await makeFrames(old.text);
    await setup('New barn');
    navigate('#/move/receive');
    render(<App />);
    for (const f of frames) await feed(f);
    const before = await loadSave();
    expect(before.status).toBe('ok');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(coop.value!.coopName).toBe('New barn');
    expect(location.hash).toBe('#/settings');
    const after = await loadSave();
    expect(after).toEqual(before); // nothing was written
    expect(after.status === 'ok' && after.save.coop.coopName).toBe('New barn');
  });

  it('a fresh phone leaves the first screen and shows the moved coop', async () => {
    const old = await oldPhone();
    const frames = await makeFrames(old.text);
    await freshApp();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Move a coop here' }));
    for (const f of frames) await feed(f);
    await screen.findByText(old.name);
    expect(screen.queryByText('This replaces the coop on this phone.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use this coop' }));
    await waitFor(() => expect(onboarding.value).toBe(false));
    await waitFor(() => expect(screen.queryByLabelText('Name your coop')).toBeNull());
    expect(location.hash).toBe('#/');
    expect(screen.getByRole('heading', { name: old.name })).toBeTruthy();
  });

  it('a moved coop with the sitter on lands on the sitter screen', async () => {
    const old = await oldPhone(true);
    const frames = await makeFrames(old.text);
    await freshApp();
    navigate('#/move/receive');
    render(<App />);
    for (const f of frames) await feed(f);
    fireEvent.click(await screen.findByRole('button', { name: 'Use this coop' }));
    expect(await screen.findByRole('heading', { name: 'Pet sitter' })).toBeTruthy();
  });

  it('the move routes stay reachable while the sitter is on', async () => {
    await setup();
    await runOp(startSitter);
    navigate('#/move/send');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Move to a new phone' })).toBeTruthy();
    cleanup();
    navigate('#/move/receive');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Move a coop here' })).toBeTruthy();
  });

  it('a corrupt set says so and starts over; a restart notice names a different move', async () => {
    await oldPhone();
    // a coop big enough for several codes
    const m9 = JSON.parse(readFileSync('tests/fixtures/save.m9.json', 'utf8')) as SaveFile;
    await replaceCoop(restoredCoop(m9.coop));
    const old = { text: exportBackup(currentSave()!) };
    const frames = await makeFrames(old.text, 'ABCD');
    const other = await makeFrames(old.text + ' ', 'WXYZ');
    await freshApp();
    navigate('#/move/receive');
    render(<App />);
    await feed(frames[0]!);
    expect(frames.length).toBeGreaterThan(1);
    await feed(other[1]!);
    expect(screen.getByText('Started over: those codes were from a different move.')).toBeTruthy();
    expect(screen.getByText(`Got 1 of ${other.length}`)).toBeTruthy();
    // a full set whose data is damaged but still well formed
    const bad = frames.map((f) => f.replace(/:([0-9A-Z $%*+\-./:]+)$/, (m, d: string) => (d.length > 3 ? `:${d.slice(0, -1)}${d.endsWith('0') ? '1' : '0'}` : m)));
    for (const f of bad) await feed(f);
    expect(await screen.findByText("That didn't come through right. Try again.")).toBeTruthy();
    expect(screen.getByText(/Got 0 of|Waiting/)).toBeTruthy();
    expect(screen.getByTestId('scanner')).toBeTruthy();
    expect(coop.value).toBeNull();
  });

  it('no camera offers a backup restore right there', async () => {
    await setup();
    navigate('#/move/receive');
    render(<App />);
    act(() => scanner.props!.onUnavailable());
    expect(screen.getByText("Can't use the camera here. Use a backup file instead.")).toBeTruthy();
    expect(screen.getByLabelText('Backup text')).toBeTruthy();
  });

  it('a fresh phone with no camera restores from backup text and leaves onboarding', async () => {
    const old = await oldPhone();
    await freshApp();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Move a coop here' }));
    act(() => scanner.props!.onUnavailable());
    fireEvent.input(screen.getByLabelText('Backup text'), { target: { value: old.text } });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from text' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(coop.value?.coopName).toBe(old.name));
    await waitFor(() => expect(onboarding.value).toBe(false));
    expect(location.hash).toBe('#/');
    expect(await screen.findByRole('heading', { name: old.name })).toBeTruthy();
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.coopName).toBe(old.name);
  });

  it('a newer coop stops the scanner and offers Cancel', async () => {
    const old = await oldPhone();
    const newer = old.text.replace(/"schema":\s*\d+/, '"schema":99');
    expect(newer).not.toBe(old.text);
    const frames = await makeFrames(newer);
    await freshApp();
    navigate('#/move/receive');
    render(<App />);
    for (const f of frames) await feed(f);
    expect(await screen.findByText('This coop is from a newer Critter Coop. Update this one first.')).toBeTruthy();
    expect(screen.queryByTestId('scanner')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(location.hash).toBe('#/');
    expect(coop.value).toBeNull();
  });

  it('a phone that cannot inflate stops with a backup restore', async () => {
    const old = await oldPhone();
    const frames = await makeFrames(old.text);
    expect(frames[0]).toMatch(/^CCM1:D:/);
    await freshApp();
    navigate('#/move/receive');
    render(<App />);
    vi.stubGlobal('DecompressionStream', undefined);
    try {
      for (const f of frames) await feed(f);
      expect(await screen.findByText("This phone can't read these codes. Use a backup file instead.")).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(screen.queryByTestId('scanner')).toBeNull();
    expect(screen.getByLabelText('Backup text')).toBeTruthy();
    expect(coop.value).toBeNull();
  });

  it('warns about replacing whenever this phone has a coop, even an unhatched one', async () => {
    const old = await oldPhone();
    const frames = await makeFrames(old.text);
    await freshApp();
    await createCoop('Half barn'); // named, egg not hatched: still onboarding
    expect(onboarding.value).toBe(true);
    navigate('#/move/receive');
    render(<App />);
    for (const f of frames) await feed(f);
    expect(await screen.findByText(old.name)).toBeTruthy();
    expect(screen.getByText('This replaces the coop on this phone.')).toBeTruthy();
  });
});
