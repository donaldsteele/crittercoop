import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { decodeGiftOrTeam } from '../../core/sharecode';
import { resetSaveStore, saveStore } from '../../store/db';
import { App } from '../App';
import { navigate } from '../router';
import { boot, storage, coop, createCoop, onboarding, resetState, runOp } from '../state';
import { T0 } from './giftTestKit';

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});
afterEach(() => {
  cleanup();
  resetState();
});

async function openGift(patch: Record<string, unknown>, hash = '#/gift') {
  await boot(testEnv(T0, 3));
  await createCoop('Moon barn');
  onboarding.value = false;
  await runOp((c) => ({ ok: true, coop: { ...c, ...patch } }));
  navigate(hash);
  render(<App />);
}

describe('GiftScreen', () => {
  it('lists giftable items, caps the count at min(5, spare), and shows the leave-now line before the button', async () => {
    await openGift({ inventory: { 1: 9, 2: 2 } });
    expect(screen.getByRole('heading', { name: 'Send a gift' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Glowberry'));
    const more = screen.getByRole<HTMLButtonElement>('button', { name: 'More Glowberry' });
    for (let i = 0; i < 8; i++) fireEvent.click(more);
    expect(screen.getByLabelText('Glowberry to give').textContent).toBe('5');
    expect(more.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Sunfish'));
    const sunMore = screen.getByRole<HTMLButtonElement>('button', { name: 'More Sunfish' });
    fireEvent.click(sunMore);
    fireEvent.click(sunMore);
    expect(screen.getByLabelText('Sunfish to give').textContent).toBe('2');
    const line = screen.getByText('It leaves your coop as soon as you make the code.');
    const button = screen.getByRole('button', { name: 'Make gift code' });
    expect(line.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('points to trips and the Kitchen when nothing is giftable', async () => {
    await openGift({ inventory: {} });
    expect(screen.getByText(/trips/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make gift code' })).toBeNull();
  });

  it('making a gift shows a link that decodes to the gift and lists it under "Gifts you made"; Show code shows it again', async () => {
    await openGift({ inventory: { 1: 4 } });
    fireEvent.click(screen.getByLabelText('Glowberry'));
    fireEvent.click(screen.getByRole('button', { name: 'More Glowberry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Make gift code' }));
    const linkEl = await screen.findByTestId('gift-link');
    const link = linkEl.textContent!;
    const code = link.split('/gift/')[1]!;
    const d = decodeGiftOrTeam(code);
    expect(d.ok && d.kind === 'gift' && d.payload.count).toBe(2);
    expect(screen.getByText('The code works once on each phone.')).toBeTruthy();
    expect(coop.value!.inventory[1]).toBe(2);
    expect(coop.value!.giftsMade!.map((m) => m.code)).toEqual([code]);
    const made = screen.getByRole('region', { name: 'Gifts you made' });
    expect(within(made).getByText('2 Glowberries')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('gift-link')).toBeNull();
    fireEvent.click(within(made).getByRole('button', { name: 'Show code' }));
    expect(screen.getByTestId('gift-link').textContent).toBe(link);
  });

  it('thank-you heading names the friend from the report; an unknown report shows the plain heading', async () => {
    const report = {
      id: 'r1', kind: 'wander', placeId: 1, startedAt: T0, endsAt: T0, seed: 1, steps: [], loot: { foods: {} }, fearHit: false,
      petId: 'p', petName: 'Pip', seen: true,
      friend: { petId: 'f', name: 'Biscuit', speciesId: 1, coopId: 'abcd1234', coopName: 'Sunny barn', stats: { charm: 1, brains: 1, brawn: 1, grit: 1 } },
    };
    await openGift({ inventory: { 1: 1 }, reports: [report] }, '#/gift/thanks/r1');
    expect(screen.getByRole('heading', { name: 'A thank-you for Biscuit' })).toBeTruthy();
    cleanup();
    navigate('#/gift/thanks/nope');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Send a gift' })).toBeTruthy();
  });

  it('shows the stepper only on the picked row', async () => {
    await openGift({ inventory: { 1: 4, 2: 4 } });
    expect(screen.queryByRole('button', { name: 'More Glowberry' })).toBeNull();
    fireEvent.click(screen.getByLabelText('Glowberry'));
    expect(screen.getByRole('button', { name: 'More Glowberry' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'More Sunfish' })).toBeNull();
    expect(screen.getAllByText(/You have 4/).length).toBe(2);
  });

  it('two quick clicks on Make gift code make one gift and remove the items once', async () => {
    await openGift({ inventory: { 1: 6 } });
    fireEvent.click(screen.getByLabelText('Glowberry'));
    fireEvent.click(screen.getByRole('button', { name: 'More Glowberry' }));
    const btn = screen.getByRole('button', { name: 'Make gift code' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await screen.findByTestId('gift-link');
    expect(coop.value!.inventory[1]).toBe(4);
    expect(coop.value!.giftsMade!.length).toBe(1);
  });

  it('refuses to make a code when saving is not working', async () => {
    await openGift({ inventory: { 1: 6 } });
    fireEvent.click(screen.getByLabelText('Glowberry'));
    storage.value = 'unavailable';
    fireEvent.click(screen.getByRole('button', { name: 'Make gift code' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('gift-link')).toBeNull();
    expect(coop.value!.inventory[1]).toBe(6);
  });
});

describe('GiftScreen decor', () => {
  it('the gift screen lists a spare found piece and not a starter or placed one', async () => {
    // A found Mushroom Stool is spare; the only Kite stands on the hilltop; the Flower Pot is a starter.
    await openGift({ inventory: {}, decor: { 4: 1, 6: 1 }, yard: { 0: 6, 2: 1 } });
    expect(screen.getByLabelText('Mushroom Stool')).toBeTruthy();
    expect(screen.queryByLabelText('Kite')).toBeNull();
    expect(screen.queryByLabelText('Flower Pot')).toBeNull();
    expect(screen.queryByLabelText('Little Fence')).toBeNull();
  });
});
