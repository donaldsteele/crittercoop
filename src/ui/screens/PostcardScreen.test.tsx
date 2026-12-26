import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import type { DiaryEntry, PetLife } from '../../core/types';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { captionFromLine } from '../../core/postcard';
import { diaryLine } from '../diaryText';
import * as postcardArt from '../../render/postcard';
import { navigate } from '../router';
import { act } from 'preact/test-utils';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';

vi.mock('../../render/postcard', async (orig) => {
  const m = await orig<typeof import('../../render/postcard')>();
  return { ...m, drawPostcard: vi.fn(m.drawPostcard), postcardReady: vi.fn(m.postcardReady) };
});

const T0 = Date.UTC(2026, 2, 14, 12);
const nav = navigator as unknown as { share?: unknown; canShare?: unknown };
let downloads: string[] = [];

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  // jsdom has no toBlob or object URLs: hand back a tiny PNG blob and record each download's file name.
  HTMLCanvasElement.prototype.toBlob = vi.fn(function (cb: BlobCallback) { cb(new Blob(['png'], { type: 'image/png' })); });
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  downloads = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
  delete nav.share;
  delete nav.canShare;
});

/** A coop whose first pet has this life, with `hash(id)` open. */
async function open(life: Partial<PetLife>, hash: (id: string) => string) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const c = coop.value!;
  const id = Object.keys(c.pets)[0]!;
  const e = c.pets[id]!;
  coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, pet: { ...e.pet, name: 'Mochi Bean' }, life: { ...e.life, ...life } } } };
  navigate(hash(id));
  render(<App />);
  return { id };
}

const caption = (): HTMLInputElement => screen.getByLabelText('Caption') as HTMLInputElement;

describe('PostcardScreen', () => {
  it('button says "Save picture" without canShare and "Share" with it', async () => {
    await open({}, (i) => `#/pet/${i}/postcard`);
    expect(screen.getByRole('heading', { name: 'Postcard of Mochi Bean' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save picture' }));
    await screen.findByText('Saved!');
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toMatch(/^crittercoop-mochi-bean-\d{4}-\d{2}-\d{2}\.png$/);
    cleanup();

    const share = vi.fn(async () => {});
    nav.share = share;
    nav.canShare = vi.fn(() => true);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(downloads).toHaveLength(1);
    expect(screen.queryByText('Saved!')).toBeNull();
  });

  it('with a ready picture, Share calls navigator.share within the tap itself (iOS needs the tap to still count)', async () => {
    const share = vi.fn(async () => {});
    nav.share = share;
    nav.canShare = vi.fn(() => true);
    await open({}, (i) => `#/pet/${i}/postcard`);
    await new Promise((r) => setTimeout(r, 400)); // the ready picture is made shortly after each redraw
    const toBlob = HTMLCanvasElement.prototype.toBlob as unknown as ReturnType<typeof vi.fn>;
    toBlob.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledTimes(1); // synchronously: nothing awaited before it
    expect(toBlob).not.toHaveBeenCalled();
    // A caption change makes the ready picture stale: the next tap makes a fresh one first.
    fireEvent.input(caption(), { target: { value: 'New words' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    expect(toBlob).toHaveBeenCalled();
  });

  it('says so when the picture cannot be made', async () => {
    HTMLCanvasElement.prototype.toBlob = vi.fn(function (cb: BlobCallback) { cb(null); });
    await open({}, (i) => `#/pet/${i}/postcard`);
    fireEvent.click(screen.getByRole('button', { name: 'Save picture' }));
    await screen.findByText("Couldn't make the picture.");
    expect(downloads).toHaveLength(0);
  });

  it('opens on the yard with the first suggestion, and lists visited spots', async () => {
    await open({ diary: [{ at: T0, k: 14 }, { at: T0 + 1, k: 3, a: 4 }] }, (i) => `#/pet/${i}/postcard`);
    expect(screen.getByRole('button', { name: 'Coop yard' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Sunken Shore' }).getAttribute('aria-pressed')).toBe('false');
    expect(caption().value).toBe('Mochi Bean says hi!');
    fireEvent.click(screen.getByRole('button', { name: 'Sunken Shore' }));
    expect(screen.getByRole('button', { name: 'Sunken Shore' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Greetings from the Sunken Shore!' }));
    expect(caption().value).toBe('Greetings from the Sunken Shore!');
  });

  it('opened from a trip entry: that spot is selected and the caption is the diary line', async () => {
    const diary: DiaryEntry[] = [{ at: T0, k: 14 }, { at: T0 + 1, k: 3, a: 1 }, { at: T0 + 2, k: 3, a: 2 }];
    await open({ diary }, (i) => `#/pet/${i}/postcard/2`);
    expect(screen.getByRole('button', { name: 'Crystal Caves' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Mossy Woods' }).getAttribute('aria-pressed')).toBe('false');
    const c = coop.value!;
    const e = Object.values(c.pets)[0]!;
    const line = diaryLine(diary[2]!, e.pet, c)!;
    expect(caption().value).toBe(captionFromLine(line));
    expect(Array.from(caption().value).length).toBeLessThanOrEqual(40);
  });

  it('caption input never exceeds 40 code points', async () => {
    await open({}, (i) => `#/pet/${i}/postcard`);
    fireEvent.input(caption(), { target: { value: `${'a'.repeat(39)}🐾🐾 and more` } });
    expect(caption().value).toBe(`${'a'.repeat(39)}🐾`);
    fireEvent.input(caption(), { target: { value: 'Hello ' } });
    expect(caption().value).toBe('Hello '); // a space can still be typed between words
  });

  it('shows the not-found line for an unknown or ran-away pet', async () => {
    await open({}, () => '#/pet/nope/postcard');
    expect(screen.getByText("That pet isn't here.")).toBeTruthy();
    cleanup();
    resetState();
    await open({ ranAwayAt: T0 }, (i) => `#/pet/${i}/postcard`);
    expect(screen.getByText("That pet isn't here.")).toBeTruthy();
  });
});

describe('PostcardScreen hats', () => {
  it('the postcard redraws when the hat changes', async () => {
    const { id } = await open({}, (i) => `#/pet/${i}/postcard`);
    await screen.findByText('Postcard of Mochi Bean');
    const getContext = HTMLCanvasElement.prototype.getContext as unknown as ReturnType<typeof vi.fn>;
    const before = getContext.mock.calls.length;
    act(() => {
      const c = coop.value!;
      const e = c.pets[id]!;
      coop.value = { ...c, pets: { ...c.pets, [id]: { ...e, life: { ...e.life, hat: 2 } } } };
    });
    await waitFor(() => expect(getContext.mock.calls.length).toBeGreaterThan(before));
  });
});

describe('PostcardScreen season', () => {
  it('a yard postcard is drawn with the coop season', async () => {
    const stub = new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub as unknown as CanvasRenderingContext2D);
    const spy = vi.mocked(postcardArt.drawPostcard);
    spy.mockClear();
    await open({}, (i) => `#/pet/${i}/postcard`);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls.every((a) => a[1].season === 'spring')).toBe(true);
  });
});

describe('PostcardScreen decor', () => {
  it('a yard postcard is drawn with the layout; a spot postcard is not', async () => {
    const stub = new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub as unknown as CanvasRenderingContext2D);
    const spy = vi.mocked(postcardArt.drawPostcard);
    await open({ diary: [{ at: T0, k: 14 }, { at: T0 + 1, k: 3, a: 4 }] }, (i) => `#/pet/${i}/postcard`);
    spy.mockClear();
    act(() => { coop.value = { ...coop.value!, decor: { 6: 1 }, yard: { 0: 6, 6: 2 } }; });
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const yard = [{ slot: 0, decorId: 6 }, { slot: 6, decorId: 2 }];
    expect(spy.mock.calls.every((a) => a[1].backdrop.kind === 'yard' && JSON.stringify(a[1].decor) === JSON.stringify(yard))).toBe(true);
    spy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Sunken Shore' }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls.every((a) => a[1].backdrop.kind === 'spot' && a[1].decor === undefined)).toBe(true);
  });
});

describe('PostcardScreen first draw', () => {
  /** A stand-in 2D context: every method a no-op. */
  const stubCtx = (): CanvasRenderingContext2D => new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t: Record<string, unknown>, k: string, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;
  const readySpy = (): ReturnType<typeof vi.mocked<typeof postcardArt.postcardReady>> => vi.mocked(postcardArt.postcardReady);
  const drawSpy = (): ReturnType<typeof vi.mocked<typeof postcardArt.drawPostcard>> => vi.mocked(postcardArt.drawPostcard);
  /** Waits `ms` of real time (a few animation frames). */
  const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  let ctx: CanvasRenderingContext2D;

  beforeEach(() => {
    ctx = stubCtx();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  });
  afterEach(() => {
    readySpy().mockReset(); // back to the real postcardReady
    drawSpy().mockReset();
  });

  it('holds the first draw until the backdrop is ready, asking a frame apart, then draws, makes the PNG, and Share uses it in the tap', async () => {
    const events: string[] = [];
    let asks = 0;
    readySpy().mockImplementation((g, o) => {
      expect(g).toBe(ctx);
      expect(o).toEqual({ backdrop: { kind: 'yard' }, season: 'spring' });
      const yes = ++asks > 3;
      events.push(yes ? 'ready' : 'not yet');
      return yes;
    });
    drawSpy().mockImplementation(() => { events.push('draw'); });
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    const share = vi.fn(async () => {});
    nav.share = share;
    nav.canShare = vi.fn(() => true);
    await open({}, (i) => `#/pet/${i}/postcard`);
    await waitFor(() => expect(events).toContain('draw'));
    expect(events.slice(0, 5)).toEqual(['not yet', 'not yet', 'not yet', 'ready', 'draw']);
    expect(frames.mock.calls.length).toBeGreaterThanOrEqual(3); // each wait is an animation frame
    await pause(400); // the ready picture is made shortly after the draw
    const toBlob = HTMLCanvasElement.prototype.toBlob as unknown as ReturnType<typeof vi.fn>;
    expect(toBlob).toHaveBeenCalled();
    toBlob.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledTimes(1); // synchronously: nothing awaited before it
    expect(toBlob).not.toHaveBeenCalled();
  });

  it('left while it waits: it stops asking, and neither draws nor makes a PNG', async () => {
    readySpy().mockImplementation(() => false);
    await open({}, (i) => `#/pet/${i}/postcard`);
    await waitFor(() => expect(readySpy().mock.calls.length).toBeGreaterThanOrEqual(2));
    cleanup();
    const asked = readySpy().mock.calls.length;
    await pause(150);
    expect(readySpy().mock.calls.length).toBe(asked);
    expect(drawSpy()).not.toHaveBeenCalled();
    expect(HTMLCanvasElement.prototype.toBlob).not.toHaveBeenCalled();
  });

  it('a caption or backdrop change while it waits: the old card is never drawn, the new one is once ready', async () => {
    let painted = false;
    readySpy().mockImplementation(() => painted);
    await open({ diary: [{ at: T0, k: 14 }, { at: T0 + 1, k: 3, a: 4 }] }, (i) => `#/pet/${i}/postcard`);
    await waitFor(() => expect(readySpy()).toHaveBeenCalled());
    fireEvent.input(caption(), { target: { value: 'New words' } });
    await pause(50);
    fireEvent.click(screen.getByRole('button', { name: 'Sunken Shore' }));
    await pause(50);
    expect(drawSpy()).not.toHaveBeenCalled();
    const last = readySpy().mock.lastCall!;
    expect(last[1]).toEqual({ backdrop: { kind: 'spot', placeId: 4 }, season: 'spring' }); // it now waits for the spot
    painted = true;
    await waitFor(() => expect(drawSpy()).toHaveBeenCalled());
    await pause(100); // any stale wait would have come back by now
    expect(drawSpy().mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(drawSpy().mock.calls.every((a) => a[1].caption === 'New words' && a[1].backdrop.kind === 'spot')).toBe(true);
  });
});
