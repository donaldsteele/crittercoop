import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { crc16, fromBase64Url, toBase64Url } from '../../core/bytes';
import { testEnv } from '../../core/env';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { newCoop } from '../../core/coop';
import { makeGift } from '../../core/giftOps';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState } from '../state';
import { T0, friendGift, friendTeam } from './giftTestKit';

function patched(code: string, at: number, value: number): string {
  const b = fromBase64Url(code)!;
  b[at] = value;
  const c = crc16(b.subarray(0, b.length - 2));
  b[b.length - 2] = c >> 8;
  b[b.length - 1] = c & 0xff;
  return toBase64Url(b);
}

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

async function bootWithCoop() {
  await boot(testEnv(T0, 3));
  await createCoop('Moon barn');
  onboarding.value = false;
}

describe('GiftLinkScreen', () => {
  it('previews "<Coop> sent you 2 Glowberries" and Take it adds them', async () => {
    await bootWithCoop();
    const before = coop.value!.inventory[1] ?? 0;
    navigate(`#/gift/${friendGift({ item: 'food', itemId: 1, count: 2 }).code}`);
    render(<App />);
    expect(screen.getByText('Sunny barn sent you 2 Glowberries')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }));
    await screen.findByText('Added to your coop!');
    expect(coop.value!.inventory[1]).toBe(before + 2);
    expect(screen.getByRole('link', { name: 'Open the Kitchen' }).getAttribute('href')).toBe('#/kitchen');
    expect(screen.queryByRole('button', { name: 'Take it' })).toBeNull();
  });

  it('a trinket gift links to the Journal trinkets', async () => {
    await bootWithCoop();
    navigate(`#/gift/${friendGift({ item: 'trinket', itemId: 1, count: 1 }).code}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }));
    await screen.findByText('Added to your coop!');
    expect(screen.getByRole('link', { name: 'See it in the Journal' }).getAttribute('href')).toBe('#/journal/trinkets');
  });

  it('says already-taken the second time', async () => {
    await bootWithCoop();
    const { code } = friendGift({ item: 'dish', itemId: 1, count: 1 });
    navigate(`#/gift/${code}`);
    const view = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }));
    await screen.findByText('Added to your coop!');
    view.unmount();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }));
    await screen.findByText("You've already taken this gift.");
    expect(coop.value!.treats![1]).toBe(1);
  });

  it('says own-gift for your own code', async () => {
    await bootWithCoop();
    const { makeGift } = await import('../../core/giftOps');
    const { runOp } = await import('../state');
    await runOp((c) => ({ ok: true, coop: { ...c, inventory: { 1: 3 } } }));
    const r = await runOp((c, env) => makeGift(c, { item: 'food', itemId: 1, count: 1 }, env));
    if (!r.ok) throw new Error(r.error);
    navigate(`#/gift/${r.code}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }));
    await screen.findByText("That's your own gift!");
  });

  it('shows the newer message with Update, and the broken message', async () => {
    await bootWithCoop();
    const { code } = friendGift({ item: 'food', itemId: 1, count: 1 });
    navigate(`#/gift/${patched(code, 0, 2)}`);
    render(<App />);
    expect(screen.getByText('This gift needs a newer Critter Coop.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
    cleanup();
    navigate(`#/gift/${code.slice(0, -3)}AAA`);
    render(<App />);
    expect(screen.getByText('This code looks broken. Ask your friend to send it again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take it' })).toBeNull();
  });

  it('asks for a coop first when there is none', async () => {
    await boot(testEnv(T0, 3));
    navigate(`#/gift/${friendGift({ item: 'food', itemId: 1, count: 1 }).code}`);
    render(<App />);
    expect(screen.getByText('Start your coop first, then open this link again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take it' })).toBeNull();
  });

  it('a team code at the gift route points to the team trip', async () => {
    await bootWithCoop();
    const code = friendTeam();
    navigate(`#/gift/${code}`);
    render(<App />);
    expect(screen.getByText("That's a team trip code.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open team trip' }));
    await waitFor(() => expect(location.hash).toBe(`#/team/${code}`));
  });
});

describe('gift and team codes on other screens', () => {
  it('adopt link with a gift code shows "That\'s a gift code." and Open gift navigates to #/gift/<code>', async () => {
    await bootWithCoop();
    const { code } = friendGift({ item: 'food', itemId: 1, count: 1 });
    navigate(`#/adopt/${code}`);
    render(<App />);
    expect(screen.getByText("That's a gift code.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open gift' }));
    await waitFor(() => expect(location.hash).toBe(`#/gift/${code}`));
  });

  it('spar link with a team code shows the team notice', async () => {
    await bootWithCoop();
    const code = friendTeam();
    navigate(`#/spar/${code}`);
    render(<App />);
    expect(screen.getByText("That's a team trip code.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open team trip' }));
    await waitFor(() => expect(location.hash).toBe(`#/team/${code}`));
  });

  it('Host Game night shows the gift notice for a pasted gift link', async () => {
    await bootWithCoop();
    const { code } = friendGift({ item: 'food', itemId: 1, count: 1 });
    navigate('#/gamenight/host');
    render(<App />);
    fireEvent.input(await screen.findByLabelText('Paste link'), { target: { value: `https://crittercoop.com/#/gift/${code}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Add from link' }));
    expect(screen.getByText("That's a gift code.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open gift' }));
    await waitFor(() => expect(location.hash).toBe(`#/gift/${code}`));
  });

  it('Adopt paste of a gift link navigates to #/gift/<code>, and a team link to #/team/<code>', async () => {
    await bootWithCoop();
    const { code } = friendGift({ item: 'food', itemId: 1, count: 1 });
    navigate('#/adopt');
    render(<App />);
    fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: `https://crittercoop.com/#/gift/${code}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    await waitFor(() => expect(location.hash).toBe(`#/gift/${code}`));
    const team = friendTeam();
    navigate('#/adopt');
    fireEvent.input(await screen.findByLabelText('Paste link'), { target: { value: `https://crittercoop.com/#/team/${team}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    await waitFor(() => expect(location.hash).toBe(`#/team/${team}`));
  });

  it('the Coop screen has a Send a gift button', async () => {
    await bootWithCoop();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Backpack' }));
    expect(screen.getByRole('link', { name: 'Send a gift' }).getAttribute('href')).toBe('#/gift');
  });
});

describe('GiftLinkScreen decor', () => {
  it('a taken decor gift links to "Decorate the coop"', async () => {
    const env = testEnv(T0, 99);
    const made = newCoop('Sunny barn', env);
    if (!made.ok) throw new Error('newCoop failed');
    const gift = makeGift({ ...made.coop, decor: { 6: 2 } }, { item: 'decor', itemId: 6, count: 1 }, env);
    if (!gift.ok) throw new Error(gift.error);
    await bootWithCoop();
    navigate(`#/gift/${gift.code}`);
    render(<App />);
    expect(screen.getByText('Sunny barn sent you a Kite')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Take it' }));
    await screen.findByText('Added to your coop!');
    expect(coop.value!.decor?.[6]).toBe(1);
    expect(screen.getByRole('link', { name: 'Decorate the coop' }).getAttribute('href')).toBe('#/decorate');
  });
});
