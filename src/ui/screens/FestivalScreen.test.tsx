import { cleanup, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { noteFestival } from '../../core/festival';
import type { CoopState } from '../../core/types';
import { resetSaveStore, saveStore } from '../../store/db';
import { boot, coop, createCoop, resetState } from '../state';
import { FestivalScreen } from './FestivalScreen';

/** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival, in every time zone. */
const WED = Date.UTC(2026, 11, 23, 12);

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
  await boot(testEnv(WED, 3));
  await createCoop('Moon barn');
});
afterEach(() => {
  cleanup();
  resetState();
});

const here = (): CoopState => coop.value!;

describe('FestivalScreen', () => {
  it('lists three steps with progress, the hat prize, days left, next week and festivals finished', () => {
    const c = noteFestival(here(), [...Array.from({ length: 3 }, () => 'feed' as const), 'tuck', 'tuck'], WED);
    render(<FestivalScreen c={c} />);
    expect(screen.getByRole('heading', { name: 'Snuggle Festival', level: 2 })).toBeTruthy();
    expect(screen.getByText("This week's festival · Ends in 4 days")).toBeTruthy();
    expect(screen.getByText('A slow, cozy week of cuddles, snacks and early nights.')).toBeTruthy();
    const rows = within(document.querySelector('ul.festival-steps') as HTMLElement).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      'Feed your pets 8 times3 / 8', 'Pat your pets 10 times0 / 10', 'Tuck in a sleeping pet 2 timesDone',
    ]);
    expect(screen.getByText('Prize: the Flower Crown')).toBeTruthy();
    expect(document.querySelector('canvas.hat-icon')).toBeTruthy();
    expect(screen.getByText('Next week: Kitchen Fair')).toBeTruthy();
    expect(screen.getByText('Festivals finished: 0')).toBeTruthy();
    expect(screen.queryByText('You finished the Snuggle Festival!')).toBeNull();
    expect(screen.getByRole('link', { name: 'Yard' })).toBeTruthy();
  });

  it('says the prize is a cooked treat when the hat is owned, and that it is finished when done', () => {
    const c = noteFestival(
      { ...here(), hats: [17] },
      [...Array.from({ length: 8 }, () => 'feed' as const), ...Array.from({ length: 10 }, () => 'pat' as const), 'tuck', 'tuck'],
      WED,
    );
    render(<FestivalScreen c={c} />);
    expect(screen.getByText('You have the Flower Crown. This time the prize is a cooked treat.')).toBeTruthy();
    expect(screen.getByText('You finished the Snuggle Festival!')).toBeTruthy();
    expect(screen.getByText('Festivals finished: 1')).toBeTruthy();
  });

  it('the festival screen shows the Pennant String line with progress until Party Planner is earned, and the hat prize line unchanged', () => {
    render(<FestivalScreen c={{ ...here(), tally: { festival: 3 } }} />);
    expect(screen.getByText('Prize: the Flower Crown')).toBeTruthy();
    const line = screen.getByText('Finish 5 festivals to win the Pennant String: 3 / 5');
    const hatLine = screen.getByText('Prize: the Flower Crown');
    expect(hatLine.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.closest('.festival-prize')?.querySelector('canvas.decor-icon')).not.toBeNull();
    cleanup();
    render(<FestivalScreen c={{ ...here(), tally: { festival: 7 } }} />);
    expect(screen.getByText('Finish 5 festivals to win the Pennant String: 5 / 5')).toBeTruthy();
    cleanup();
    render(<FestivalScreen c={{ ...here(), tally: { festival: 5 }, achievements: { 28: WED } }} />);
    expect(screen.queryByText(/Pennant String/)).toBeNull();
    expect(screen.getByText('Prize: the Flower Crown')).toBeTruthy();
  });
});
