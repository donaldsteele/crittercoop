import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSTALL_SNOOZE_MS, installPrompt } from '../../platform/install';
import { InstallCard } from './InstallCard';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64; rv:126.0) Gecko/20100101 Firefox/126.0';
const NOW = Date.UTC(2026, 11, 5);

const asBrowser = (ua: string): void => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
};
const standalone = (on: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('standalone'), addEventListener() {}, removeEventListener() {} }));
};

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  installPrompt.value = null;
  standalone(false);
  asBrowser(DESKTOP);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('InstallCard on the Coop screen', () => {
  it('shows an Install button that opens the browser prompt', () => {
    const prompt = vi.fn(() => Promise.resolve());
    installPrompt.value = { prompt };
    render(<InstallCard where="coop" now={NOW} />);
    expect(screen.getByRole('heading', { name: 'Install Critter Coop' })).toBeTruthy();
    expect(screen.getByText('Put it on your home screen. It opens like an app and plays with no signal.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(prompt).toHaveBeenCalledTimes(1);
    // The prompt can be used once; with no other way to install on this browser the card goes.
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('gives iPhone visitors the Share steps', () => {
    asBrowser(IPHONE);
    render(<InstallCard where="coop" now={NOW} />);
    expect(screen.getByText('Tap Share, then Add to Home Screen.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('gives Android visitors without a prompt the menu steps, and the button once a prompt arrives', () => {
    asBrowser(ANDROID_FIREFOX);
    render(<InstallCard where="coop" now={NOW} />);
    expect(screen.getByText('Open your browser menu, then tap Install app or Add to Home screen.')).toBeTruthy();
    act(() => {
      installPrompt.value = { prompt: () => Promise.resolve() };
    });
    expect(screen.getByRole('button', { name: 'Install' })).toBeTruthy();
    expect(screen.queryByText(/browser menu/)).toBeNull();
  });

  it('shows nothing in the installed app, even with a prompt', () => {
    standalone(true);
    asBrowser(IPHONE);
    installPrompt.value = { prompt: () => Promise.resolve() };
    const { container } = render(<InstallCard where="coop" now={NOW} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows nothing on a desktop browser that cannot install', () => {
    const { container } = render(<InstallCard where="coop" now={NOW} />);
    expect(container.innerHTML).toBe('');
  });

  it('Not now hides it for a week, then it returns', () => {
    asBrowser(IPHONE);
    const first = render(<InstallCard where="coop" now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(first.container.innerHTML).toBe('');
    first.unmount();
    const soon = render(<InstallCard where="coop" now={NOW + INSTALL_SNOOZE_MS - 1} />);
    expect(soon.container.innerHTML).toBe('');
    soon.unmount();
    render(<InstallCard where="coop" now={NOW + INSTALL_SNOOZE_MS} />);
    expect(screen.getByRole('heading', { name: 'Install Critter Coop' })).toBeTruthy();
  });

  it('a clock moved back ends the snooze', () => {
    asBrowser(IPHONE);
    const first = render(<InstallCard where="coop" now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    first.unmount();
    render(<InstallCard where="coop" now={NOW - 1000} />);
    expect(screen.getByRole('heading', { name: 'Install Critter Coop' })).toBeTruthy();
  });

  it('still shows when storage is blocked', () => {
    asBrowser(IPHONE);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<InstallCard where="coop" now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('heading', { name: 'Install Critter Coop' })).toBeNull();
  });
});

describe('InstallCard in Settings', () => {
  it('ignores the snooze and has no Not now', () => {
    asBrowser(IPHONE);
    const coop = render(<InstallCard where="coop" now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    coop.unmount();
    render(<InstallCard where="settings" now={NOW} />);
    expect(screen.getByRole('heading', { name: 'Install' })).toBeTruthy();
    expect(screen.getByText('Tap Share, then Add to Home Screen.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
  });
});
