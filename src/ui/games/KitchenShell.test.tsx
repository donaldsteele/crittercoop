import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESULT_GUARD_MS } from './GameResultCard';
import { KitchenShell } from './KitchenShell';
import type { KitchenViewProps } from './KitchenShell';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

let latest: KitchenViewProps | null = null;
function setup(blocked?: () => string | null) {
  const onFinish = vi.fn(async (_score: number, _seed: number) => ['You gathered 2 Glowberry.']);
  const onExit = vi.fn();
  render(
    <KitchenShell
      game="pond"
      title="Pond"
      durationMs={40_000}
      view={(v) => {
        latest = v;
        return <div data-testid="view" />;
      }}
      onFinish={onFinish}
      onExit={onExit}
      blocked={blocked}
    />,
  );
  return { onFinish, onExit };
}

describe('KitchenShell', () => {
  it('quitting mid-game calls no onFinish', () => {
    const { onFinish, onExit } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByTestId('view')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quit' }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("Start puts focus on the play area, which is out of the Tab order and no control (so it shows no ring)", () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const area = screen.getByRole('group', { name: /^Pond\./ });
    expect(document.activeElement).toBe(area);
    expect(area.tabIndex).toBe(-1);
    expect(area.classList.contains('game-view')).toBe(true);
    expect(area.matches('button, a, input, select, textarea, [role="button"]')).toBe(false);
  });

  it('pauses and resumes', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(latest!.running).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(latest!.running).toBe(false);
    expect(screen.getByTestId('game-live').textContent).toBe('Paused');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(latest!.running).toBe(true);
  });

  it('finishing shows the result lines from onFinish', async () => {
    const { onFinish } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const seed = latest!.seed;
    await act(async () => latest!.onEnd(12));
    expect(onFinish).toHaveBeenCalledWith(12, seed);
    expect(screen.getByText('You gathered 2 Glowberry.')).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(RESULT_GUARD_MS + 10));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  });

  it('Play again re-checks blocked: a round that cooks nothing is not offered', async () => {
    let why: string | null = null;
    const { onExit } = setup(() => why);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await act(async () => latest!.onEnd(5));
    await act(async () => void vi.advanceTimersByTime(RESULT_GUARD_MS + 10));
    why = 'Need 1 Glowberry';
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(screen.getByText('Need 1 Glowberry')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.queryByTestId('view')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
