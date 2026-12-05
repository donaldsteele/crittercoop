import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { leaguePayload } from '../../core/league';
import type { Move, SparPayload } from '../../core/sharecode';
import { makeSparPayload } from '../../core/sparOps';
import { startLive, tellFor } from '../../core/sparLive';
import { TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { boot, coop, createCoop, onboarding, resetState, runTick } from '../state';
import { tellText } from '../sparText';
import { LiveSpar } from './LiveSpar';

const T0 = Date.UTC(2026, 2, 14);
const HOUR = 3_600_000;

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetState();
  resetSaveStore();
  await clear(saveStore());
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  resetState();
});

async function payloads(): Promise<{ mine: SparPayload; theirs: SparPayload }> {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  env.advance(HOUR);
  const c = coop.value!;
  const id = Object.keys(c.pets)[0]!;
  return { mine: makeSparPayload(c, id, ['guard', 'guard', 'guard'], env), theirs: leaguePayload(0, env) };
}

const ROUNDS = [1, 2, 3] as const;
const moveBtn = (name: string): HTMLButtonElement => screen.getByRole<HTMLButtonElement>('button', { name });
const MOVES: Move[] = ['pounce', 'guard', 'trick'];

describe('LiveSpar', () => {
  it('calls the opponent "the other <name>" when it shares my pet\'s name, in text only', async () => {
    const { mine, theirs } = await payloads();
    const twin = { ...theirs, pet: { ...theirs.pet, name: mine.pet.name.toUpperCase() } };
    const live = startLive(mine, twin);
    render(<LiveSpar live={live} onComplete={() => {}} onLeave={() => {}} />);
    const name = twin.pet.name;
    expect(screen.getByText(new RegExp(`^The other ${name} (crouches low|plants its feet|has a sly look)\\.$`))).toBeTruthy();
    expect(screen.getByText(`the other ${name}`)).toBeTruthy();
    expect(document.querySelector('main, section')!.querySelector('[aria-live="polite"]')!.textContent).toMatch(new RegExp(`The other ${name}`));
  });

  it('shows both pets and the score as text in the pick view', async () => {
    const { mine, theirs } = await payloads();
    render(<LiveSpar live={startLive(mine, theirs)} onComplete={() => {}} onLeave={() => {}} />);
    expect(screen.getByLabelText('Score 0 to 0')).toBeTruthy();
    expect(screen.getByText(mine.pet.name)).toBeTruthy();
    expect(screen.getByText(theirs.pet.name)).toBeTruthy();
    expect(document.querySelectorAll('canvas[aria-label=""], span[aria-hidden="true"] canvas').length).toBeGreaterThanOrEqual(2);
  });

  it('moves focus: to Skip after a pick, to the safe choice when asked to leave, back to Leave on cancel', async () => {
    const { mine, theirs } = await payloads();
    render(<LiveSpar live={startLive(mine, theirs)} onComplete={() => {}} onLeave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave fight' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep fighting' })));
    fireEvent.click(screen.getByRole('button', { name: 'Keep fighting' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Leave fight' })));
    fireEvent.click(moveBtn('Pounce'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Skip' })));
    // Playback shows no move buttons and no second round heading.
    expect(screen.queryByRole('button', { name: 'Guard' })).toBeNull();
    expect(screen.queryByRole('heading', { name: /Round/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Round 2 of 3' })));
  });

  it('does not restart or re-roll the playback when the leave question is toggled', async () => {
    const { mine, theirs } = await payloads();
    render(<LiveSpar live={startLive(mine, theirs)} onComplete={() => {}} onLeave={() => {}} />);
    fireEvent.click(moveBtn('Pounce'));
    const text = (await screen.findByTestId('narration')).textContent;
    const bubbles = document.querySelector('.spar-bubbles')!.textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Leave fight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep fighting' }));
    expect(screen.getByTestId('narration').textContent).toBe(text);
    expect(document.querySelector('.spar-bubbles')!.textContent).toBe(bubbles);
  });

  it('never names the real move of a round before it is picked when the tell is false', async () => {
    const { mine, theirs } = await payloads();
    // Find a fight whose three tells are all false, so the real moves have no business on screen.
    let live = startLive(mine, theirs);
    for (let n = 1; n < 400; n++) {
      const l = startLive({ ...mine, nonce: n }, theirs);
      if (ROUNDS.every((r) => tellFor(l, r) !== l.theirs.plan[r - 1])) {
        live = l;
        break;
      }
    }
    expect(ROUNDS.every((r) => tellFor(live, r) !== live.theirs.plan[r - 1])).toBe(true);
    render(<LiveSpar live={live} onComplete={() => {}} onLeave={() => {}} />);
    const name = live.theirs.pet.name;
    for (const r of ROUNDS) {
      await screen.findByRole('heading', { name: `Round ${r} of 3` });
      const real = live.theirs.plan[r - 1]!;
      expect(document.body.textContent).toContain(tellText(name, tellFor(live, r)));
      expect(document.body.textContent).not.toContain(tellText(name, real));
      expect(document.body.innerHTML).not.toContain(tellText(name, real));
      fireEvent.click(moveBtn(MOVES[0] === 'pounce' ? 'Pounce' : 'Guard'));
      fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    }
  });
});
