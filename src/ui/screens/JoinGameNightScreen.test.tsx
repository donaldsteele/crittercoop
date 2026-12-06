import { fireEvent, render, screen, within } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { movePet } from '../../core/coop';
import { decodeGameNightCode, extractLink } from '../../core/sharecode';
import { App } from '../App';
import { navigate } from '../router';
import { runOp } from '../state';
import { bootHost, useGameNightTestSetup } from './gameNightTestKit';

useGameNightTestSetup();

const entryOf = (text: string) => {
  const d = decodeGameNightCode(extractLink(text)!.code);
  if (!d.ok || d.kind !== 'entry') throw new Error('not an entry');
  return d.payload;
};

describe('Join game night', () => {
  it('shows a pet entry code for the host, with a fresh nonce each time', async () => {
    const { c, ids } = await bootHost();
    const pet = c.pets[ids[0]!]!.pet;
    navigate('#/gamenight/join');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(pet.name) }));
    expect(screen.getByText('Show this to the host')).toBeTruthy();
    expect(screen.getByRole('img', { name: `Game night entry for ${pet.name}` })).toBeTruthy();
    const link = screen.getByTestId('entry-link').textContent!;
    expect(link).toContain('#/join/');
    const first = entryOf(link);
    expect(first).toMatchObject({ senderCoopId: c.coopId, senderCoopName: 'Moon barn' });
    expect(first.pet.id).toBe(pet.id);
    fireEvent.click(screen.getByRole('button', { name: 'Pick another pet' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(pet.name) }));
    expect(entryOf(screen.getByTestId('entry-link').textContent!).nonce).not.toBe(first.nonce);
  });

  it('disables a pet that cannot join, with the reason', async () => {
    const { c, ids } = await bootHost(1);
    const resting = c.pets[ids[1]!]!.pet;
    const r = await runOp((s, e) => movePet(s, resting.id, 'meadow', e));
    if (!r.ok) throw new Error(r.error);
    navigate('#/gamenight/join');
    render(<App />);
    const list = screen.getByRole('region', { name: 'Pick a pet' });
    const btn = within(list).getByRole<HTMLButtonElement>('button', { name: new RegExp(resting.name) });
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain(`${resting.name} is resting in the Meadow`);
  });
});

describe('Join link', () => {
  it('tells a phone that opened an entry link to show it to the host', async () => {
    await bootHost();
    navigate('#/join/SOMECODE_abcdefghijklmnopqrstuvwxyz');
    render(<App />);
    expect(screen.getByText('This is a Game night entry. Show it to the host to scan.')).toBeTruthy();
  });
});
