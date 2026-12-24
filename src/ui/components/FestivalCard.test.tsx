import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sfx } from '../../audio/sfx';
import { newCoop } from '../../core/coop';
import { testEnv } from '../../core/env';
import { noteFestival } from '../../core/festival';
import type { CoopState } from '../../core/types';
import { FestivalCard } from './FestivalCard';

/** Wednesday 2026-12-23 12:00 UTC: week 2973, the Snuggle Festival, in every time zone. */
const WED = Date.UTC(2026, 11, 23, 12);

function fresh(): CoopState {
  const r = newCoop('Fair barn', testEnv(WED, 1));
  if (!r.ok) throw new Error(r.error);
  return r.coop;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FestivalCard', () => {
  it('shows the name, 0/3, the blurb and a link to #/festival that plays tap', () => {
    const play = vi.spyOn(sfx, 'play').mockImplementation(() => {});
    render(<FestivalCard c={fresh()} now={WED} />);
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · 0/3' })).toBeTruthy();
    expect(screen.getByText('A slow, cozy week of cuddles, snacks and early nights.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'See the festival' });
    expect(link.getAttribute('href')).toBe('#/festival');
    fireEvent.click(link);
    expect(play).toHaveBeenCalledWith('tap');
  });

  it('counts finished steps (1/3) and says Done! when the festival is done', () => {
    const one = noteFestival(fresh(), Array.from({ length: 8 }, () => 'feed' as const), WED);
    render(<FestivalCard c={one} now={WED} />);
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · 1/3' })).toBeTruthy();
    cleanup();
    const all = noteFestival(one, [...Array.from({ length: 10 }, () => 'pat' as const), 'tuck', 'tuck'], WED);
    render(<FestivalCard c={all} now={WED} />);
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · Done!' })).toBeTruthy();
  });

  it('shows 0/3 for last week\'s stored progress', () => {
    const c = { ...fresh(), festival: { week: 2972, steps: [8, 10, 2] as number[], done: true as const } };
    render(<FestivalCard c={c} now={WED} />);
    expect(screen.getByRole('heading', { name: 'This week: Snuggle Festival · 0/3' })).toBeTruthy();
  });
});
