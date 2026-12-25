import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { startSitter } from '../../core/sitter';
import { addEntrant, newTournament } from '../../core/tournament';
import { saveTournament } from '../../store/tournament';
import { App } from '../App';
import { navigate } from '../router';
import { now, runOp } from '../state';
import { bootHost, friendEntry, useGameNightTestSetup } from './gameNightTestKit';

useGameNightTestSetup();

describe('Game night hub', () => {
  it('opens from the Coop screen and offers its four choices', async () => {
    await bootHost();
    navigate('#/');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Backpack' }));
    fireEvent.click(screen.getByRole('link', { name: 'Game night' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Game night' })).toBeTruthy());
    expect(screen.getByRole('button', { name: /Host a tournament/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Join game night/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Scan a trophy/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Two-player games/ }));
    expect(screen.getByRole('link', { name: 'Match' }).getAttribute('href')).toBe('#/gamenight/play/match');
    expect(screen.getByRole('link', { name: 'Copy Me' }).getAttribute('href')).toBe('#/gamenight/play/copy');
    expect(screen.getByRole('link', { name: 'Burrow Bop' }).getAttribute('href')).toBe('#/gamenight/play/bop');
    fireEvent.click(screen.getByRole('button', { name: /Join game night/ }));
    await waitFor(() => expect(location.hash).toBe('#/gamenight/join'));
  });

  it('offers to resume a saved tournament', async () => {
    await bootHost();
    const r = addEntrant(newTournament(1, now()), friendEntry(11).code, false);
    if (!r.ok) throw new Error(String(r.reason));
    saveTournament(r.t);
    navigate('#/gamenight');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Resume tournament/ }));
    await waitFor(() => expect(location.hash).toBe('#/gamenight/host'));
    expect(await screen.findByText(r.t.entrants[0]!.name)).toBeTruthy();
  });

  it('waits behind the pet sitter like other activities', async () => {
    await bootHost();
    const s = await runOp((c, e) => startSitter(c, e));
    if (!s.ok) throw new Error(s.error);
    navigate('#/gamenight/host');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Pet sitter' })).toBeTruthy();
  });
});
