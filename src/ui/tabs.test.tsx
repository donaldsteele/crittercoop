import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NavBar } from './components/NavBar';
import { navigate, showTab, useRoute } from './router';

/** A stand-in for Chrome's CloseWatcher: `back()` acts as the Android Back button. */
class FakeWatcher {
  static live: FakeWatcher[] = [];
  onclose: (() => void) | null = null;
  constructor() {
    FakeWatcher.live.push(this);
  }
  destroy(): void {
    FakeWatcher.live = FakeWatcher.live.filter((w) => w !== this);
  }
  static back(): void {
    const w = FakeWatcher.live.pop();
    w?.onclose?.();
  }
}

function Shown() {
  return <p data-testid="shown">{useRoute().name}</p>;
}

const hashChanged = (): Promise<void> => new Promise((r) => window.addEventListener('hashchange', () => r(), { once: true }));

beforeEach(async () => {
  FakeWatcher.live = [];
  (window as unknown as { CloseWatcher?: unknown }).CloseWatcher = FakeWatcher;
  if (location.hash !== '#/') {
    const changed = hashChanged();
    location.hash = '#/';
    await changed;
  }
  navigate('#/');
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
});

describe('bottom-nav tabs', () => {
  it('switch the screen without a navigation: the address and history stay put', () => {
    const before = history.length;
    render(<><Shown /><NavBar current="home" /></>);
    fireEvent.click(screen.getByRole('link', { name: 'Backpack' }));
    expect(screen.getByTestId('shown').textContent).toBe('backpack');
    fireEvent.click(screen.getByRole('link', { name: 'Backpack' }));
    expect(screen.getByTestId('shown').textContent).toBe('backpack');
    expect(location.hash).toBe('#/');
    expect(history.length).toBe(before);
  });

  it('Back returns to the screen the address names, once', () => {
    render(<Shown />);
    act(() => {
      showTab('#/journal');
      showTab('#/settings');
    });
    expect(screen.getByTestId('shown').textContent).toBe('settings');
    expect(FakeWatcher.live).toHaveLength(1);
    act(() => FakeWatcher.back());
    expect(screen.getByTestId('shown').textContent).toBe('home');
    expect(FakeWatcher.live).toHaveLength(0);
  });

  it('a tab for the screen the address names lets Back take its usual course', () => {
    showTab('#/journal');
    showTab('#/');
    expect(FakeWatcher.live).toHaveLength(0);
  });

  it('a link to the address after a tab switch still shows that screen', () => {
    render(<><Shown /><a href="#/">Back to the coop</a></>);
    act(() => showTab('#/journal'));
    expect(screen.getByTestId('shown').textContent).toBe('journal');
    fireEvent.click(screen.getByRole('link', { name: 'Back to the coop' }));
    expect(screen.getByTestId('shown').textContent).toBe('home');
    expect(FakeWatcher.live).toHaveLength(0);
  });

  it('a real navigation drops the Back watcher', () => {
    showTab('#/journal');
    navigate('#/settings');
    expect(FakeWatcher.live).toHaveLength(0);
  });

  it('a modified click keeps the link behavior', () => {
    render(<><Shown /><NavBar current="home" /></>);
    const link = screen.getByRole('link', { name: 'Backpack' });
    const e = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    link.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it('works where CloseWatcher is missing', () => {
    delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
    render(<Shown />);
    act(() => showTab('#/journal'));
    expect(screen.getByTestId('shown').textContent).toBe('journal');
  });
});
