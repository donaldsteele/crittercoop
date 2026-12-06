import { fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { encodeTrophyCode } from '../../core/sharecode';
import type { Placing, TrophyPayload } from '../../core/sharecode';
import { App } from '../App';
import { navigate } from '../router';
import { coop } from '../state';
import { T0, bootHost, friendEntry, useGameNightTestSetup } from './gameNightTestKit';

useGameNightTestSetup();

/** The other three placings of a 4-pet night, around mine. */
const OTHER_PLACES: Record<Placing, Placing[]> = { 1: [2, 3, 3], 2: [1, 3, 3], 3: [1, 2, 3], 4: [1, 2, 3] };

/** A trophy for a 4-pet night: one of my pets at `place` and three friends' pets around it. */
function trophy(myCoopId: string, myPetId: string, place: Placing, nightId = 77): string {
  const others = [31, 32, 33].map((s) => friendEntry(s, `Barn ${s}`));
  const places = OTHER_PLACES[place];
  const t: TrophyPayload = {
    nightId, at: T0, size: 4, championName: 'Mochi', championCoopName: 'Barn 31',
    results: [
      { coopId: myCoopId, petId: myPetId, place },
      ...others.map((o, i) => ({ coopId: o.coop.coopId, petId: o.pet.id, place: places[i]! })),
    ],
  };
  return encodeTrophyCode(t);
}

function paste(text: string): void {
  fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Open trophy' }));
}

describe('Trophy screen', () => {
  it('records a championship', async () => {
    const { c, ids } = await bootHost();
    const name = c.pets[ids[0]!]!.pet.name;
    navigate('#/gamenight/trophy');
    render(<App />);
    paste(`https://crittercoop.com/#/trophy/${trophy(c.coopId, ids[0]!, 1)}`);
    expect(await screen.findByText(`${name} was Champion of Game night (4 pets)!`)).toBeTruthy();
    expect(coop.value!.pets[ids[0]!]!.life.gameNight).toMatchObject({ played: 1, trophies: 1, best: 1 });
  });

  it('records a semi-final from a trophy link', async () => {
    const { c, ids } = await bootHost();
    const name = c.pets[ids[0]!]!.pet.name;
    navigate(`#/trophy/${trophy(c.coopId, ids[0]!, 3)}`);
    render(<App />);
    expect(await screen.findByText(`${name} made the semi-final at Game night (4 pets).`)).toBeTruthy();
  });

  it('says Already recorded the second time', async () => {
    const { c, ids } = await bootHost();
    const code = trophy(c.coopId, ids[0]!, 2);
    navigate('#/gamenight/trophy');
    render(<App />);
    paste(code);
    await screen.findByText(/made the runner-up/);
    fireEvent.click(screen.getByRole('button', { name: 'Scan another' }));
    paste(code);
    expect(await screen.findByText('Already recorded')).toBeTruthy();
    expect(screen.queryByText(/made the runner-up/)).toBeNull();
    expect(coop.value!.pets[ids[0]!]!.life.gameNight!.played).toBe(1);
  });

  it('says none of your pets played', async () => {
    await bootHost();
    const other = friendEntry(40);
    navigate('#/gamenight/trophy');
    render(<App />);
    paste(trophy(other.coop.coopId, other.pet.id, 1));
    expect(await screen.findByText('None of your pets played in this Game night.')).toBeTruthy();
  });

  it('refuses an entry code', async () => {
    await bootHost();
    navigate('#/gamenight/trophy');
    render(<App />);
    paste(friendEntry(41).code);
    expect((await screen.findByRole('alert')).textContent).toMatch(/That's a Game night entry/);
  });
});
