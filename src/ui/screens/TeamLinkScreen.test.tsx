import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { carePet, makeTeamCode } from '../../core/coop';
import { testEnv } from '../../core/env';
import { startTeamTrip } from '../../core/expeditionOps';
import { decodeGiftOrTeam } from '../../core/sharecode';
import { PLACES, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, createCoop, gameEnv, onboarding, replaceCoop, resetState, runOp, runTick } from '../state';
import { T0, friendTeam } from './giftTestKit';

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  sessionStorage.clear();
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
});

async function bootHatched() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const id = Object.keys(coop.value!.pets)[0]!;
  return { id, name: coop.value!.pets[id]!.pet.name };
}

describe('TeamLinkScreen', () => {
  it('previews the friend, lists ready pets enabled and tired or away pets disabled with the reason', async () => {
    const { id, name } = await bootHatched();
    navigate(`#/team/${friendTeam()}`);
    render(<App />);
    expect(screen.getByRole('heading', { name: /^Who goes with /i })).toBeTruthy();
    expect(screen.getByLabelText(/from Sunny barn/)).toBeTruthy();
    const btn = screen.getByRole<HTMLButtonElement>('button', { name: new RegExp(name) });
    expect(btn.disabled).toBe(false);
    await runOp((c) => carePet(c, id, 'rest', gameEnv()));
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: new RegExp(`${name} is asleep`) }).disabled).toBe(true));
  });

  it('with no pet at home it says a pet is needed', async () => {
    await bootHatched();
    await runOp((c) => ({ ok: true, coop: { ...c, pets: {} } }));
    navigate(`#/team/${friendTeam()}`);
    render(<App />);
    expect(screen.getByText('You need a pet at home to go on a team trip.')).toBeTruthy();
  });

  it('picking a pet and a place starts the trip and navigates to the pet page', async () => {
    const { id } = await bootHatched();
    navigate(`#/team/${friendTeam()}`);
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(coop.value!.pets[id]!.pet.name) })[0]!);
    fireEvent.click(screen.getByRole('button', { name: `Go to ${PLACES[0]!.name}` }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    const trip = coop.value!.pets[id]!.life.away!;
    expect(trip.friend?.coopName).toBe('Sunny barn');
  });

  it('own-pet and used-code show their copy; a broken code shows the broken line', async () => {
    const { id } = await bootHatched();
    const own = await runOp((c, env) => {
      const out = makeTeamCode(c, id, env);
      return { ok: true, coop: out.coop, code: out.code };
    });
    const ownCode = (own as unknown as { code: string }).code;
    navigate(`#/team/${ownCode}`);
    const view = render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(coop.value!.pets[id]!.pet.name) })[0]!);
    fireEvent.click(screen.getByRole('button', { name: `Go to ${PLACES[0]!.name}` }));
    expect(await screen.findByText("That's your own pet!")).toBeTruthy();
    view.unmount();

    const code = friendTeam();
    const d = decodeGiftOrTeam(code);
    if (!d.ok || d.kind !== 'team') throw new Error('bad');
    await runOp((c, env) => startTeamTrip(c, id, PLACES[0]!.id, d.payload, env));
    const { away: _away, ...life } = coop.value!.pets[id]!.life;
    await replaceCoop({ ...coop.value!, pets: { ...coop.value!.pets, [id]: { ...coop.value!.pets[id]!, life } } });
    navigate(`#/team/${code}`);
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(coop.value!.pets[id]!.pet.name) })[0]!);
    fireEvent.click(screen.getByRole('button', { name: `Go to ${PLACES[0]!.name}` }));
    expect(await screen.findByText("You've already been on a trip with this code.")).toBeTruthy();
    cleanup();

    navigate('#/team/not-a-code-at-all');
    render(<App />);
    expect(screen.getByText('This code looks broken. Ask your friend to send it again.')).toBeTruthy();
  });
});
