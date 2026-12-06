import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import * as gameNightOps from '../../core/gameNightOps';
import { makeShare } from '../../core/coop';
import { testEnv } from '../../core/env';
import { encodeEntryCode, encodeSparCode, encodeTrophyCode } from '../../core/sharecode';
import { makeSparPayload } from '../../core/sparOps';
import { addEntrant, newTournament, savePick, startBracket } from '../../core/tournament';
import type { Tournament } from '../../core/tournament';
import { TOURNAMENT_KEY, TOURNAMENT_STALE_MS, loadTournament } from '../../store/tournament';
import { App } from '../App';
import { navigate } from '../router';
import { coop, now } from '../state';
import * as state from '../state';
import { bootHost, friendCoop, friendEntry, useGameNightTestSetup } from './gameNightTestKit';

useGameNightTestSetup();

const NOT_ENTRY = "That's not a Game night entry. Ask your friend to tap Join game night.";

function paste(text: string): void {
  fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Add from link' }));
}

const saved = (): Tournament => loadTournament(now())!.t;

/** A started two-pet bracket of two friends' pets. */
function twoPetBracket(createdAt: number): Tournament {
  let t = newTournament(42, createdAt);
  for (const seed of [11, 12]) {
    const r = addEntrant(t, friendEntry(seed, `Barn ${seed}`).code, false);
    if (!r.ok) throw new Error(String(r.reason));
    t = r.t;
  }
  return startBracket(t, 7);
}

async function openHost() {
  navigate('#/gamenight/host');
  render(<App />);
  await screen.findByRole('heading', { name: 'Game night' });
}

describe('Host setup', () => {
  it('adds a pasted entry and saves the tournament', async () => {
    await bootHost();
    await openHost();
    const { code, pet } = friendEntry(11);
    paste(`Here: https://crittercoop.com/#/join/${code}`);
    const list = screen.getByRole('region', { name: 'Entrants' });
    expect(within(list).getByText(pet.name)).toBeTruthy();
    expect(saved().entrants.map((e) => e.name)).toEqual([pet.name]);
  });

  it('refuses the same pet twice', async () => {
    await bootHost();
    await openHost();
    const { code } = friendEntry(11);
    paste(code);
    paste(code);
    expect(screen.getByRole('alert').textContent).toBe('That pet is already in.');
    expect(saved().entrants).toHaveLength(1);
  });

  it('refuses a ninth pet', async () => {
    await bootHost();
    await openHost();
    for (let seed = 11; seed <= 18; seed++) paste(friendEntry(seed).code);
    expect(saved().entrants).toHaveLength(8);
    paste(friendEntry(19).code);
    expect(screen.getByRole('alert').textContent).toBe('The bracket is full (8 pets).');
  });

  it('refuses a code that is not an entry', async () => {
    await bootHost();
    await openHost();
    const f = friendCoop(11);
    const pet = Object.values(f.pets)[0]!.pet;
    const spar = encodeSparCode(makeSparPayload(f, pet.id, ['pounce', 'guard', 'trick'], { now: () => 0, randomU32: () => 5 }));
    paste(`https://crittercoop.com/#/spar/${spar}`);
    expect(screen.getByRole('alert').textContent).toBe("That's a spar code. Ask your friend to tap Join game night.");
    expect(screen.queryByRole('button', { name: /Update/ })).toBeNull();
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
  });

  it('says an entry whose pet this version does not know needs a newer version', async () => {
    await bootHost();
    await openHost();
    const f = friendCoop(11);
    const pet = Object.values(f.pets)[0]!.pet;
    const code = encodeEntryCode({ pet: { ...pet, genes: { ...pet.genes, speciesId: 250 } }, senderCoopId: f.coopId, senderCoopName: f.coopName, nonce: 9 });
    paste(code);
    expect(screen.getByRole('alert').textContent).toBe('Update Critter Coop to use this code');
    expect(screen.getByRole('button', { name: /Update/ })).toBeTruthy();
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
  });

  it('refuses an adoption code and a trophy code', async () => {
    await bootHost();
    await openHost();
    const f = friendCoop(11);
    const pet = Object.values(f.pets)[0]!.pet;
    const copy = makeShare(f, pet.id, 'copy', testEnv(0, 4)).code;
    paste(`https://crittercoop.com/#/adopt/${copy}`);
    expect(screen.getByRole('alert').textContent).toBe(NOT_ENTRY);
    const trophy = encodeTrophyCode({
      nightId: 1, at: Date.UTC(2026, 2, 14), size: 2, championName: pet.name, championCoopName: f.coopName,
      results: [{ coopId: f.coopId, petId: pet.id, place: 1 }, { coopId: friendCoop(12).coopId, petId: pet.id, place: 2 }],
    });
    paste(`https://crittercoop.com/#/trophy/${trophy}`);
    expect(screen.getByRole('alert').textContent).toBe(NOT_ENTRY);
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
  });

  it('adds one of mine, removes it, and starts at two pets', async () => {
    const { c, ids } = await bootHost();
    await openHost();
    const mine = c.pets[ids[0]!]!.pet.name;
    const start = screen.getByRole<HTMLButtonElement>('button', { name: 'Start' });
    expect(start.disabled).toBe(true);
    const own = screen.getByRole('region', { name: 'Add one of mine' });
    fireEvent.click(within(own).getByRole('button', { name: new RegExp(mine) }));
    expect(saved().entrants[0]).toMatchObject({ name: mine, own: true, coopId: c.coopId });
    fireEvent.click(screen.getByRole('button', { name: `Remove ${mine}` }));
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull(); // nothing left to resume
    fireEvent.click(within(own).getByRole('button', { name: new RegExp(mine) }));
    paste(friendEntry(11).code);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(saved().rounds).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Bracket' })).toBeTruthy();
    expect(screen.getByText(/'s player, pick a move\./)).toBeTruthy();
  });
});

describe('Host resume', () => {
  it('resumes with one pick stored at the second player, never showing the first pick', async () => {
    await bootHost();
    let t = twoPetBracket(now());
    t = savePick(t, 0, 'trick'); // round 1: side 0 picks first
    localStorage.setItem(TOURNAMENT_KEY, JSON.stringify(t));
    await openHost();
    const a = t.entrants[t.rounds[0]![0]!]!.name;
    const b = t.entrants[t.rounds[0]![1]!]!.name;
    expect(screen.getByText(`${b}'s player, pick a move. ${a}'s player, look away.`)).toBeTruthy();
    const moves = screen.getByRole('group', { name: 'Your move' });
    for (const btn of within(moves).getAllByRole('button')) expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText(`${a}'s player, pick a move.`, { exact: false })).toBeNull();
  });

  it('asks to resume or start over a tournament more than a day old', async () => {
    await bootHost();
    const t = twoPetBracket(now() - TOURNAMENT_STALE_MS - 1);
    localStorage.setItem(TOURNAMENT_KEY, JSON.stringify(t));
    await openHost();
    expect(screen.getByRole('alertdialog', { name: 'Resume or start over' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('resumes a stale tournament when asked', async () => {
    await bootHost();
    const t = twoPetBracket(now() - TOURNAMENT_STALE_MS - 1);
    localStorage.setItem(TOURNAMENT_KEY, JSON.stringify(t));
    await openHost();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByRole('region', { name: 'Bracket' })).toBeTruthy();
  });
});

describe('Champion', () => {
  /** Play every pick of the final with Pounce, through the cover screens and fights. */
  function playMatch(): void {
    for (let picks = 0; picks < 6; picks++) {
      const cover = screen.queryByRole('button', { name: /^I'm .+'s player$/ });
      if (cover) fireEvent.click(cover);
      const skip = screen.queryByRole('button', { name: 'Skip' });
      if (skip) fireEvent.click(skip);
      fireEvent.click(within(screen.getByRole('group', { name: 'Your move' })).getByRole('button', { name: /Pounce/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Skip' })); // round 3, finale and result
  }

  it('crowns the champion, records the host pets once, and keeps them recorded on a remount', async () => {
    const { c, ids } = await bootHost();
    const record = vi.spyOn(gameNightOps, 'recordGameNight');
    await openHost();
    const mine = c.pets[ids[0]!]!.pet.name;
    fireEvent.click(within(screen.getByRole('region', { name: 'Add one of mine' })).getByRole('button', { name: new RegExp(mine) }));
    paste(friendEntry(11).code);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    playMatch();
    expect(screen.getByText(/ wins!$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See the champion' }));
    expect(screen.getByText('Champion of Game night')).toBeTruthy();
    expect(screen.getByText('Everyone, scan this with your own phone')).toBeTruthy();
    expect(screen.getByTestId('trophy-link').textContent).toContain('#/trophy/');
    await waitFor(() => expect(coop.value!.pets[ids[0]!]!.life.gameNight?.played).toBe(1));
    const nights = coop.value!.pets[ids[0]!]!.life.gameNight!.nights;
    expect(record).toHaveBeenCalledTimes(1);

    // Leave and come back: the champion screen shows again and records nothing more.
    navigate('#/gamenight');
    await screen.findByRole('button', { name: /Resume tournament/ });
    navigate('#/gamenight/host');
    await screen.findByText('Champion of Game night');
    await new Promise((r) => setTimeout(r, 20));
    expect(record).toHaveBeenCalledTimes(1);
    expect(coop.value!.pets[ids[0]!]!.life.gameNight).toMatchObject({ played: 1, nights });

    fireEvent.click(screen.getByRole('button', { name: 'End night' }));
    expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
    await screen.findByRole('button', { name: /Host a tournament/ });
  });

  it("says so when the host pets' results can't be recorded", async () => {
    const { c, ids } = await bootHost();
    await openHost();
    const mine = c.pets[ids[0]!]!.pet.name;
    fireEvent.click(within(screen.getByRole('region', { name: 'Add one of mine' })).getByRole('button', { name: new RegExp(mine) }));
    paste(friendEntry(11).code);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    playMatch();
    const run = vi.spyOn(state, 'runOp').mockResolvedValue({ ok: false, error: 'save-failed' });
    fireEvent.click(screen.getByRole('button', { name: 'See the champion' }));
    expect(await screen.findByText("Couldn't record this trophy. Try again.")).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't record this trophy. Try again.");
    expect(run).toHaveBeenCalledTimes(1);
    expect(coop.value!.pets[ids[0]!]!.life.gameNight).toBeUndefined();
  });
});
