import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpeditionReport } from '../../core/types';
import { ReportCard } from './ReportCard';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const report: ExpeditionReport = {
  id: 'abcdef012345', kind: 'explore', placeId: 1, startedAt: 0, endsAt: 900_000, seed: 1, fearHit: false,
  steps: [
    { at: 300_000, kind: 'win', text: 'You said dash: Pip chased a butterfly all the way to a berry bush.' },
    { at: 900_000, kind: 'home', text: 'Pip came home.' },
  ],
  loot: { foods: { 1: 1 } },
  encounters: [{
    encId: 'butterfly', stat: 'speed', statScore: 50, roll: 5, options: ['speed', 'wits'], fear: false, at: 300_000, closesAt: 900_000,
    chosen: { kind: 'stat', stat: 'speed' }, result: 'win',
  }],
  petId: 'aaaaaaaaaaaa', petName: 'Pip', seen: false,
};

describe('ReportCard', () => {
  it('shows a choice once, in its step, with no separate "You chose" line', () => {
    render(<ReportCard report={report} />);
    expect(screen.getAllByText(/You said dash/)).toHaveLength(1);
    expect(screen.queryByText(/You chose/)).toBeNull();
  });
});

describe('ReportCard with a friend', () => {
  it('shows the friend line and the thank-you button navigates to #/gift/thanks/<id>', () => {
    const friend = { petId: 'bbbbbbbbbbbb', name: 'Nibs', speciesId: 1, coopId: 'c', coopName: 'Sunny barn', stats: { speed: 1, strength: 1, wits: 1 } };
    render(<ReportCard report={{ ...report, friend } as unknown as ExpeditionReport} />);
    expect(screen.getByText('with Nibs from Sunny barn')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send Nibs a thank-you' }));
    expect(location.hash).toBe('#/gift/thanks/abcdef012345');
  });

  it('shows no friend line on a solo trip', () => {
    render(<ReportCard report={report} />);
    expect(screen.queryByText(/thank-you/)).toBeNull();
  });
});
