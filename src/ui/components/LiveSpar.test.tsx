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

  it('disables Leave fight once the third move is picked, through round 3 playback', async () => {
    const { mine, theirs } = await payloads();
    render(<LiveSpar live={startLive(mine, theirs)} onComplete={() => {}} onLeave={() => {}} />);
    for (const name of ['Pounce', 'Guard']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Leave fight' }).disabled).toBe(false);
      fireEvent.click(moveBtn(name));
      fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
      await screen.findByRole('heading', { name: /Round \d of 3/ });
    }
    fireEvent.click(moveBtn('Trick'));
    await screen.findByRole('button', { name: 'Skip' });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Leave fight' }).disabled).toBe(true);
  });

  it('says the opponent\'s move for a picked round in the one live region, after mount', async () => {
    const { mine, theirs } = await payloads();
    const live = startLive(mine, theirs);
    render(<LiveSpar live={live} onComplete={() => {}} onLeave={() => {}} />);
    const region = (): string => document.querySelector('[aria-live="polite"]')!.textContent ?? '';
    expect(document.querySelectorAll('[aria-live]').length).toBe(1);
    await waitFor(() => expect(region()).toMatch(/Round 1 of 3\./));
    const name = theirs.pet.name;
    const label = { pounce: 'Pounce', guard: 'Guard', trick: 'Trick' } as const;
    for (const r of ROUNDS.slice(0, 2)) {
      const real = theirs.plan[r - 1]!;
      const other = MOVES.find((m) => m !== real)!;
      if (r === 1) expect(region()).not.toContain('played');
      fireEvent.click(moveBtn(label[other]));
      fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
      await waitFor(() => expect(region()).toMatch(new RegExp(`^Round ${r} done\\. ${name} played ${label[real]}\\. Score \\d to \\d\\.`)));
      await screen.findByRole('heading', { name: `Round ${r + 1} of 3` });
    }
  });

  it('uses "the other <name>" in the spoken round result for a twin', async () => {
    const { mine, theirs } = await payloads();
    const twin = { ...theirs, pet: { ...theirs.pet, name: mine.pet.name } };
    render(<LiveSpar live={startLive(mine, twin)} onComplete={() => {}} onLeave={() => {}} />);
    fireEvent.click(moveBtn('Pounce'));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(document.querySelector('[aria-live="polite"]')!.textContent).toMatch(new RegExp(`^Round 1 done\\. The other ${mine.pet.name} played `)));
  });
});

describe('LiveSpar with Slower games', () => {
  it('with Slower games on, the same three picks give the same finalMine and spar result as with it off', async () => {
    const { mine, theirs } = await payloads();
    const base = coop.value!;
    const play = async (slow: boolean): Promise<SparPayload> => {
      cleanup();
      coop.value = { ...base, settings: { ...base.settings, comfort: { slow } } };
      let done: SparPayload | null = null;
      render(<LiveSpar live={startLive(mine, theirs)} onComplete={(m) => (done = m)} onLeave={() => {}} />);
      for (const name of ['Pounce', 'Guard', 'Trick']) {
        fireEvent.click(moveBtn(name));
        fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
        if (name !== 'Trick') await screen.findByRole('heading', { name: /Round \d of 3/ });
      }
      await waitFor(() => expect(done).not.toBeNull());
      return done!;
    };
    const off = await play(false);
    const on = await play(true);
    expect(on).toEqual(off);
  });
});
