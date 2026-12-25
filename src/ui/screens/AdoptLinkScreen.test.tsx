import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { crc16, fromBase64Url, toBase64Url } from '../../core/bytes';
import { makeShare, newCoop, tick } from '../../core/coop';
import type { ShareKind } from '../../core/sharecode';
import { testEnv } from '../../core/env';
import { TUNING, getSpecies } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate, useRoute } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';
import { PENDING_ADOPT_KEY } from '../sharing';

const T0 = Date.UTC(2026, 2, 14);
const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/** A share code from another coop ("Sunny barn") with one hatched pet. */
function friendCode(kind: ShareKind = 'copy') {
  const env = testEnv(T0 - 3_600_000, 99);
  const made = newCoop('Sunny barn', env);
  if (!made.ok) throw new Error('newCoop failed');
  env.advance(TUNING.hatchMs);
  const hatched = tick(made.coop, env).coop;
  const pet = Object.values(hatched.pets)[0]!.pet;
  return { code: makeShare(hatched, pet.id, kind, env).code, pet };
}

/** Re-sign a code after changing one byte, so the CRC still matches. */
function patched(code: string, at: number, value: number): string {
  const b = fromBase64Url(code)!;
  b[at] = value;
  const c = crc16(b.subarray(0, b.length - 2));
  b[b.length - 2] = c >> 8;
  b[b.length - 1] = c & 0xff;
  return toBase64Url(b);
}

function RouteName() {
  return <span data-testid="route">{useRoute().name}</span>;
}

async function bootWithCoop() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  return env;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  resetState();
  resetSaveStore();
  await clear(saveStore());
  sessionStorage.clear();
  location.hash = '';
});

afterEach(() => {
  cleanup();
  resetState();
  vi.unstubAllGlobals();
});

describe('AdoptLinkScreen', () => {
  it('shows the broken message for a corrupt code', async () => {
    await bootWithCoop();
    const { code } = friendCode();
    navigate(`#/adopt/${code.slice(0, -3)}AAA`);
    render(<App />);
    expect(screen.getByText('This code looks broken. Ask your friend to send it again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Adopt' })).toBeNull();
  });

  it('shows the update message for a newer-version code', async () => {
    await bootWithCoop();
    const { code } = friendCode();
    navigate(`#/adopt/${patched(code, 0, 2)}`);
    render(<App />);
    expect(screen.getByText('This pet needs a newer Critter Coop.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
  });

  it('shows the home-screen panel on iOS Safari with no coop', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IOS_UA);
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    await boot(testEnv(T0, 3));
    const { code, pet } = friendCode();
    navigate(`#/adopt/${code}`);
    render(<App />);
    expect(screen.getByText(pet.name)).toBeTruthy();
    expect(screen.getByText('Critter Coop on your home screen keeps its own pets.')).toBeTruthy();
    expect(screen.getByText('Open Critter Coop from your home screen.')).toBeTruthy();
    expect(screen.getByText('Tap Adopt → Paste link.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect(screen.queryByLabelText('Name your coop')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Or play here in Safari' }));
    await waitFor(() => expect(screen.getByLabelText('Name your coop')).toBeTruthy());
    expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBe(code);
  });

  it('adopts with one tap when a coop exists', async () => {
    await bootWithCoop();
    const { code, pet } = friendCode();
    navigate(`#/adopt/${code}`);
    render(
      <>
        <App />
        <RouteName />
      </>,
    );
    expect(screen.getByText(pet.name)).toBeTruthy();
    expect(screen.getByText(getSpecies(pet.genes.speciesId)!.name, { exact: false })).toBeTruthy();
    expect(screen.getByText('From Sunny barn')).toBeTruthy();
    expect(screen.getByText('Copy')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Adopt' }));
    await waitFor(() => expect(screen.getByTestId('route').textContent).toBe('pet'));
    expect(location.hash).toBe(`#/pet/${pet.id}`);
    expect(coop.value!.pets[pet.id]?.pet.origin.coopName).toBe('Sunny barn');
  });

  it('shows "You already have <name>!" when adopting the same copy twice', async () => {
    await bootWithCoop();
    const { code, pet } = friendCode();
    navigate(`#/adopt/${code}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Adopt' }));
    await waitFor(() => expect(coop.value!.pets[pet.id]).toBeTruthy());
    navigate(`#/adopt/${code}`);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Adopt' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Adopt' }));
    await waitFor(() => expect(screen.getByText(`You already have ${pet.name}!`)).toBeTruthy());
  });

  it('adopts an egg into the incubator and goes to the Coop, then refuses it a second time', async () => {
    await bootWithCoop();
    const { code } = friendCode('egg');
    navigate(`#/adopt/${code}`);
    render(<App />);
    expect(screen.getByText('Egg')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Adopt' }));
    await waitFor(() => expect(location.hash).toBe('#/'));
    expect(coop.value!.eggs.filter((e) => e.incubating)).toHaveLength(1);
    navigate(`#/adopt/${code}`);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Adopt' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Adopt' }));
    await waitFor(() => expect(screen.getByText("You've already adopted this egg.")).toBeTruthy());
  });

  it("refuses the coop's own egg", async () => {
    await bootWithCoop();
    const c = coop.value!;
    const id = Object.keys(c.pets)[0]!;
    const { code } = makeShare(c, id, 'egg', testEnv(T0 + TUNING.hatchMs, 5));
    navigate(`#/adopt/${code}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Adopt' }));
    await waitFor(() => expect(screen.getByText("That's your own egg!")).toBeTruthy());
  });

  it('keeps the code through onboarding on a fresh device, then offers the adoption', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    const { code, pet } = friendCode();
    navigate(`#/adopt/${code}`);
    render(
      <>
        <App />
        <RouteName />
      </>,
    );
    await waitFor(() => expect(screen.getByLabelText('Name your coop')).toBeTruthy());
    expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBe(code);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Adopt' })).toBeTruthy());
    expect(location.hash).toBe(`#/adopt/${code}`);
    expect(screen.getByText(pet.name)).toBeTruthy();
    expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBeNull();
  });

  it('forgets the pending code when the user leaves the adopt link during onboarding', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    const { code } = friendCode();
    navigate(`#/adopt/${code}`);
    render(<App />);
    await waitFor(() => expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBe(code));
    navigate('#/');
    await waitFor(() => expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBeNull());
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    await waitFor(() => expect(location.hash).toMatch(/^#\/pet\//));
  });

  it('ignores a stale pending code left by an earlier session', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    sessionStorage.setItem(PENDING_ADOPT_KEY, friendCode().code);
    render(<App />);
    await waitFor(() => expect(sessionStorage.getItem(PENDING_ADOPT_KEY)).toBeNull());
  });
});
