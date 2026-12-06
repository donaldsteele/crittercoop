import { act, fireEvent, render, screen, within } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { PAD_NAMES } from '../../core/games/copy';
import { encodeEntryCode } from '../../core/sharecode';
import { addEntrant, newTournament } from '../../core/tournament';
import { TOURNAMENT_STALE_MS, loadTournament, saveTournament } from '../../store/tournament';
import { App } from '../App';
import { navigate } from '../router';
import { coop, now } from '../state';
import * as state from '../state';
import { bootHost, friendEntry, useGameNightTestSetup } from './gameNightTestKit';

useGameNightTestSetup();

const names = (): string[] => Object.values(coop.value!.pets).map((e) => e.pet.name);
const pick = (name: string): void => void act(() => void fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) })));
const press = (pad: number): void => void act(() => void fireEvent.click(screen.getByRole('button', { name: PAD_NAMES[pad] })));
const prompt = (): string => within(screen.getByRole('main')).getByRole('status').textContent ?? '';

describe('Two-player games screen', () => {
  it('opens from the hub links in place of the hub', async () => {
    await bootHost(1);
    navigate('#/gamenight/play/match');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Match' })).toBeTruthy();
    expect(screen.getByText('Player 1, pick your pet')).toBeTruthy();
  });

  it('picks two different pets, plays Copy Me to a result, and Rematch starts again with the same players', async () => {
    await bootHost(1);
    const [a, b] = names() as [string, string];
    const revision = coop.value;
    navigate('#/gamenight/play/copy');
    render(<App />);
    pick(a);
    expect(screen.getByText('Player 2, pick your pet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(`^${a}`) })).toBeNull(); // not the same pet twice
    pick(b);
    expect(screen.getByText(`${a} vs ${b}`)).toBeTruthy();
    vi.useFakeTimers();
    try {
      act(() => void fireEvent.click(screen.getByRole('button', { name: 'Start' })));
      expect(prompt()).toBe(`${a}, add one`);
      press(1);
      act(() => void vi.advanceTimersByTime(8000));
      expect(prompt()).toBe(`${b}, repeat it`);
      press(3); // wrong
      expect(screen.getByText(`${a} wins!`)).toBeTruthy();
      act(() => void fireEvent.click(screen.getByRole('button', { name: 'Rematch' })));
      expect(screen.queryByText(`${a} wins!`)).toBeNull();
      expect(prompt()).toBe(`${a}, add one`);
    } finally {
      vi.useRealTimers();
    }
    expect(coop.value).toBe(revision); // nothing written to the save
  });

  it('Rematch deals a new seed; Back returns to Game night', async () => {
    await bootHost(1);
    const [a, b] = names() as [string, string];
    const env = state.gameEnv();
    const rand = vi.spyOn(env, 'randomU32');
    vi.spyOn(state, 'gameEnv').mockReturnValue(env);
    navigate('#/gamenight/play/bop');
    render(<App />);
    pick(a);
    pick(b);
    vi.useFakeTimers();
    try {
      act(() => void fireEvent.click(screen.getByRole('button', { name: 'Start' })));
      expect(rand).toHaveBeenCalledTimes(1);
      act(() => void vi.advanceTimersByTime(40_000));
      expect(screen.getByText("It's a draw!")).toBeTruthy();
      act(() => void fireEvent.click(screen.getByRole('button', { name: 'Rematch' })));
      expect(rand).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('group', { name: `${a}'s holes` })).toBeTruthy();
      act(() => void vi.advanceTimersByTime(40_000));
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    } finally {
      vi.useRealTimers();
    }
    expect(location.hash).toBe('#/gamenight');
  });

  it("offers a saved tournament's entrants as players", async () => {
    await bootHost();
    const f = friendEntry(11);
    const r = addEntrant(newTournament(1, now()), f.code, false);
    if (!r.ok) throw new Error(String(r.reason));
    saveTournament(r.t);
    navigate('#/gamenight/play/match');
    render(<App />);
    pick(names()[0]!);
    expect(screen.getByRole('button', { name: new RegExp(`^${f.pet.name}`) })).toBeTruthy();
  });

  it('tells two pets with the same name apart by their coop', async () => {
    await bootHost();
    const mine = names()[0]!;
    const f = friendEntry(11);
    const code = encodeEntryCode({ pet: { ...f.pet, name: mine }, senderCoopId: f.coop.coopId, senderCoopName: f.coop.coopName, nonce: 1 });
    const r = addEntrant(newTournament(1, now()), code, false);
    if (!r.ok) throw new Error(String(r.reason));
    saveTournament(r.t);
    navigate('#/gamenight/play/copy');
    render(<App />);
    act(() => void fireEvent.click(screen.getByRole('button', { name: mine })));
    pick(mine); // the friend's pet, the only one left
    const a = `${mine} (Moon barn)`;
    const b = `${mine} (Sunny barn)`;
    expect(screen.getByText(`${a} vs ${b}`)).toBeTruthy();
    vi.useFakeTimers();
    try {
      act(() => void fireEvent.click(screen.getByRole('button', { name: 'Start' })));
      expect(prompt()).toBe(`${a}, add one`);
      press(1);
      act(() => void vi.advanceTimersByTime(8000));
      expect(prompt()).toBe(`${b}, repeat it`);
      press(3); // wrong
      expect(screen.getByText(`${a} wins!`)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't offer a stale tournament's entrants", async () => {
    await bootHost(1);
    const f = friendEntry(11);
    const r = addEntrant(newTournament(1, now() - TOURNAMENT_STALE_MS - 1), f.code, false);
    if (!r.ok) throw new Error(String(r.reason));
    saveTournament(r.t);
    expect(loadTournament(now())?.stale).toBe(true);
    navigate('#/gamenight/play/match');
    render(<App />);
    pick(names()[0]!);
    expect(screen.getByRole('button', { name: new RegExp(`^${names()[1]}`) })).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(`^${f.pet.name}`) })).toBeNull();
  });

  it('asks for a second pet when there is only one', async () => {
    await bootHost();
    navigate('#/gamenight/play/match');
    render(<App />);
    expect(screen.getByText("You need two pets to play. Hatch or adopt another, or add friends' pets to a tournament first.")).toBeTruthy();
  });
});
