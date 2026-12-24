import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import { startExpedition } from '../../core/expeditionOps';
import type { CoopState } from '../../core/types';
import { sfx } from '../../audio/sfx';
import { GAMES, GAME_INFO, PLAY_GAMES, TUNING, gameKeyOf } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { RESULT_GUARD_MS } from '../games/GameResultCard';
import { CONTROL_HINTS } from '../games/GameShell';
import { navigate } from '../router';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);

// A test seam for the pet giving up: null plays to the end, a number gives up that many ms in.
const forced = vi.hoisted(() => ({ giveUp: null as number | null }));
vi.mock('../../core/games/common', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../core/games/common')>();
  return { ...real, giveUpAt: () => forced.giveUp };
});

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  forced.giveUp = null;
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  resetState();
});

/** Boot, hatch the starter pet and open its game picker. */
async function openPlay() {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  const id = Object.keys(coop.value!.pets)[0]!;
  navigate(`#/play/${id}`);
  render(<App />);
  return { env, id, pet: coop.value!.pets[id]!.pet };
}

async function savedCoop(): Promise<CoopState> {
  const saved = await loadSave();
  if (saved.status !== 'ok') throw new Error(`no save: ${saved.status}`);
  return saved.save.coop;
}

const cards = (): HTMLButtonElement[] => screen.getAllByRole<HTMLButtonElement>('button', { name: /^Card \d+, / });
const labelOf = (i: number): string => cards()[i]!.getAttribute('aria-label')!;
const hudTime = (): string => screen.getByText(/^Time: \d+$/).textContent!;

function startMatch(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Play Match' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
}

/** Turn every card by clicking: pairs (0,1), (2,3)… to learn the faces, then each face's two cards. */
function playMatchToTheEnd(): void {
  const faces: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    for (const k of [i, i + 1]) {
      if (labelOf(k).endsWith(', matched')) {
        faces[k] = labelOf(k).split(', ')[1]!;
        continue;
      }
      fireEvent.click(cards()[k]!);
      faces[k] = labelOf(k).split(', ')[1]!;
    }
  }
  // The unmatched cards are listed before turning any, since the grid goes away with the last pair.
  const todo = faces.map((_, k) => k).filter((k) => !labelOf(k).endsWith(', matched'));
  for (const face of new Set(todo.map((k) => faces[k]))) {
    for (const k of todo.filter((j) => faces[j] === face)) fireEvent.click(cards()[k]!);
  }
}

/** Move performance.now past the result card's guard, so Play again and Done act at once. */
function pastResultGuard(): void {
  const real = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => real() + RESULT_GUARD_MS);
}

/** Run the fake animation frames forward. */
function frames(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('PlayScreen', () => {
  it('the picker has one Play button per registered game, each with control hints', async () => {
    await openPlay();
    expect(screen.getAllByRole('button', { name: /^Play / })).toHaveLength(PLAY_GAMES.length);
    for (const g of PLAY_GAMES) expect(CONTROL_HINTS[g.key as keyof typeof CONTROL_HINTS]).toBeTruthy();
  });

  it('the picker lists every game with their stats and marks the favourite', async () => {
    const { pet } = await openPlay();
    expect(screen.getByRole('heading', { name: `What should ${pet.name} play?` })).toBeTruthy();
    const stats = { 'snack-catch': 'Speed', hop: 'Brawn', match: 'Wits', dance: 'Charm', visitors: 'Charm', copy: 'Wits', bop: 'Speed', stack: 'Brawn' } as const;
    const cardNames = screen.getAllByRole('region').map((r) => within(r).getByRole('heading').textContent);
    expect(cardNames).toEqual(PLAY_GAMES.map((g) => g.name)); // in ID order
    for (const game of PLAY_GAMES) {
      const key = gameKeyOf(game.id)!;
      const card = within(screen.getByRole('region', { name: game.name }));
      expect(card.getByText(`Trains ${stats[key]}`)).toBeTruthy();
      expect(card.getByText(GAME_INFO[key].blurb)).toBeTruthy();
      expect(card.getByRole('button', { name: `Play ${game.name}` })).toBeTruthy();
      expect(card.queryByText('Favourite') !== null).toBe(GAMES.some((g) => g.id === game.id) && game.id === pet.genes.favGame);
    }
    expect(screen.getAllByText('Favourite')).toHaveLength(1);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Play Match' }).disabled).toBe(false);
    expect(screen.getByRole('link', { name: `Back to ${pet.name}` })).toBeTruthy();
  });

  it('Training left today: 6', async () => {
    await openPlay();
    expect(screen.getByText('Training left today: 6')).toBeTruthy();
  });

  it('Toss the ball raises Fun and returns to the pet page', async () => {
    const { env, id } = await openPlay();
    env.advance(2 * 3_600_000); // Fun has room to rise
    await runTick();
    const before = coop.value!.pets[id]!.life.needs.fun;
    fireEvent.click(screen.getByRole('button', { name: 'Toss the ball' }));
    await waitFor(() => expect(location.hash).toBe(`#/pet/${id}`));
    expect(coop.value!.pets[id]!.life.needs.fun).toBeGreaterThan(before);
  });

  it(`a tired pet's games are disabled with "<name> is too tired to play"`, async () => {
    const { id, pet } = await openPlay();
    await runOp((c) => {
      const e = c.pets[id]!;
      const life = { ...e.life, needs: { ...e.life.needs, energy: 5 } };
      return { ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...e, life } } } };
    });
    expect(await screen.findByText(`${pet.name} is too tired. Cook a treat in the Kitchen?`)).toBeTruthy();
    expect(screen.getAllByText(`${pet.name} is too tired. Cook a treat in the Kitchen?`)).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Open the Kitchen' }).getAttribute('href')).toBe('#/kitchen');
    for (const game of GAMES) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: `Play ${game.name}` }).disabled).toBe(true);
    }
  });

  it('Match can be played to the end', async () => {
    const { env, id } = await openPlay();
    env.advance(2 * 3_600_000); // Fun has room to rise, so the Fun line shows
    await runTick();
    const wits = coop.value!.pets[id]!.pet.stats.wits;
    startMatch();
    playMatchToTheEnd();
    expect(await screen.findByRole('heading', { name: 'Match over!' })).toBeTruthy();
    expect(await screen.findByText(/^Wits \+\d$/)).toBeTruthy();
    expect(screen.getByText(/^Score: \d+$/)).toBeTruthy();
    expect(screen.getByText(/^Fun \+\d+$/)).toBeTruthy();
    await waitFor(async () => expect((await savedCoop()).pets[id]!.pet.stats.wits).toBeGreaterThan(wits));
    expect((await savedCoop()).pets[id]!.life.train!.points).toBeGreaterThan(0);

    pastResultGuard();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('heading', { name: /^What should/ })).toBeTruthy();
    expect(screen.getByText(/^Training left today: [0-5]$/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Play Match' }));
  });

  it('a result saved after the next game started plays no sound in it', async () => {
    const play = vi.spyOn(sfx, 'play');
    await openPlay();
    startMatch();
    playMatchToTheEnd();
    // Before the save lands: Play again and Start a new game straight away.
    pastResultGuard();
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(async () => expect((await savedCoop()).pets[Object.keys(coop.value!.pets)[0]!]!.life.train).toBeDefined());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(play.mock.calls.filter(([name]) => name === 'win' || name === 'error')).toHaveLength(0);
    expect(screen.getByText(/^Score: \d+$/)).toBeTruthy(); // still playing the new game
  });

  it('Play again goes back to Start for the same game', async () => {
    await openPlay();
    startMatch();
    playMatchToTheEnd();
    const again = await screen.findByRole('button', { name: 'Play again' });
    pastResultGuard();
    fireEvent.click(again);
    expect(screen.getByRole('heading', { name: 'Match' })).toBeTruthy();
    expect(screen.getByText('Find the pairs. Arrow keys move, Enter turns a card.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Start' }));
  });

  it('Quit applies nothing', async () => {
    await openPlay();
    await runTick();
    const before = await savedCoop();
    startMatch();
    fireEvent.click(cards()[0]!);
    fireEvent.click(cards()[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Quit' }));
    expect(screen.getByRole('heading', { name: /^What should/ })).toBeTruthy();
    expect(await savedCoop()).toEqual(before);
  });

  it(`a pet sent away mid-game gets "<name> isn't here any more."`, async () => {
    const { id, pet } = await openPlay();
    const stats = coop.value!.pets[id]!.pet.stats;
    startMatch();
    const r = await runOp((c, env) => startExpedition(c, id, 1, env));
    expect(r.ok).toBe(true);
    playMatchToTheEnd();
    expect(await screen.findByText(`${pet.name} isn't here any more.`)).toBeTruthy();
    expect(screen.queryByText(/^Wits \+/)).toBeNull();
    expect(coop.value!.pets[id]!.pet.stats).toEqual(stats);
  });

  it('Start re-checks canPlay and shows the refusal instead', async () => {
    const { id, pet } = await openPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Play Match' }));
    await runOp((c, env) => startExpedition(c, id, 1, env));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByText(`${pet.name} is away exploring`)).toBeTruthy();
    expect(screen.queryByText(/^Score: /)).toBeNull();
  });
});

describe('bests and medals', () => {
  const matchId = PLAY_GAMES.find((g) => g.key === 'match')!.id;
  const hopId = PLAY_GAMES.find((g) => g.key === 'hop')!.id;
  const setBest = (id: string, best: Record<number, number>) =>
    runOp((c) => ({ ok: true, coop: { ...c, pets: { ...c.pets, [id]: { ...c.pets[id]!, life: { ...c.pets[id]!.life, best } } } } }));

  it('a card with a best shows it and its medal; a card without shows neither', async () => {
    const { id } = await openPlay();
    expect(screen.queryByText(/^Best /)).toBeNull();
    expect(screen.queryByRole('img', { name: /medal$/ })).toBeNull();
    expect(screen.getByText('Medals 0 of 8')).toBeTruthy();
    await act(async () => {
      await setBest(id, { [matchId]: 61, [hopId]: 4 });
    });
    const match = within(screen.getByRole('region', { name: 'Match' }));
    expect(match.getByText('Best 61')).toBeTruthy();
    expect(match.getByRole('img', { name: 'Silver medal' })).toBeTruthy();
    const hop = within(screen.getByRole('region', { name: 'Hop' }));
    expect(hop.getByText('Best 4')).toBeTruthy();
    expect(hop.queryByRole('img')).toBeNull();
    expect(screen.getByText('Medals 1 of 8')).toBeTruthy();
  });

  it('a first finished game shows New best! and the medal won', async () => {
    await openPlay();
    startMatch();
    playMatchToTheEnd();
    expect(await screen.findByText('New best!')).toBeTruthy();
    expect(screen.getByText(/^(Silver|Gold) medal!$/)).toBeTruthy();
  });
});

describe('GameShell (with Match)', () => {
  it('Escape and P pause; the clock stops until Resume', async () => {
    await openPlay();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    startMatch();
    expect(hudTime()).toBe('Time: 90');
    frames(2_100);
    expect(hudTime()).toBe('Time: 88');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('Paused')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByRole('button', { name: 'Quit' })).toBeTruthy();
    frames(10_000);
    expect(hudTime()).toBe('Time: 88');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.queryByText('Paused')).toBeNull();
    frames(3_000);
    expect(hudTime()).toBe('Time: 85');
    fireEvent.keyDown(window, { key: 'p' });
    expect(screen.getByText('Paused')).toBeTruthy();
  });

  it('the tab going hidden pauses the game', async () => {
    await openPlay();
    startMatch();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(screen.getByText('Paused')).toBeTruthy();
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('a pet that gives up shows the banner for a moment, then the result', async () => {
    const { pet } = await openPlay();
    forced.giveUp = 1_000;
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    startMatch();
    frames(1_100);
    expect(screen.getByText(`${pet.name} got bored and flopped down.`)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Match over!' })).toBeNull();
    vi.useRealTimers();
    expect(await screen.findByRole('heading', { name: 'Match over!' }, { timeout: 3_000 })).toBeTruthy();
    const lines = await within(screen.getByRole('list', { name: 'Match results' })).findAllByRole('listitem');
    expect(lines[0]!.textContent).toBe(`${pet.name} got bored and flopped down.`);
    expect(lines[1]!.textContent).toBe('Score: 0');
    expect(screen.getByText('No training this time.')).toBeTruthy();
  });

  it('under reduced motion the gave-up line is on the result card straight away, and cards do not animate', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    const { pet } = await openPlay();
    forced.giveUp = 1_000;
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    startMatch();
    expect(document.querySelector('.match-grid.still')).not.toBeNull();
    frames(1_600); // matches-all stub puts Slower games on: game time is 0.7x
    vi.useRealTimers();
    expect(await screen.findByRole('heading', { name: 'Match over!' }, { timeout: 500 })).toBeTruthy();
    const lines = await within(screen.getByRole('list', { name: 'Match results' })).findAllByRole('listitem');
    expect(lines[0]!.textContent).toBe(`${pet.name} got bored and flopped down.`);
  });

  it('the arrow keys move focus around the grid, wrapping within the row and column', async () => {
    await openPlay();
    startMatch();
    expect(document.activeElement).toBe(cards()[0]);
    fireEvent.keyDown(cards()[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cards()[1]);
    fireEvent.keyDown(cards()[1]!, { key: 'ArrowLeft' });
    fireEvent.keyDown(cards()[0]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(cards()[3]);
    fireEvent.keyDown(cards()[3]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(cards()[11]);
    fireEvent.keyDown(cards()[11]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(cards()[3]);
    expect(cards().filter((c) => c.tabIndex === 0)).toEqual([cards()[3]]);
    expect(labelOf(3)).toBe('Card 4, face down');
  });
});

describe('accessibility, sounds and leaving mid-game', () => {
  const matchLive = (): string => screen.getByTestId('match-live').textContent!;

  it('the live region says each face, Match! or No match, and when missed cards turn back', async () => {
    await openPlay();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    startMatch();
    expect(screen.getByTestId('match-live').getAttribute('role')).toBe('status');
    expect(matchLive()).toBe('');
    // Turn pairs (0,1), (2,3)… until one misses; check the words at every step.
    let missed: [number, number] | null = null;
    for (let i = 0; i < 12 && !missed; i += 2) {
      fireEvent.click(cards()[i]!);
      const a = labelOf(i).split(', ')[1]!;
      expect(matchLive()).toBe(`Card ${i + 1}, ${a}`);
      fireEvent.click(cards()[i + 1]!);
      const b = labelOf(i + 1).split(', ')[1]!;
      if (a === b) {
        expect(matchLive()).toBe(`Card ${i + 2}, ${b}. Match!`);
      } else {
        expect(matchLive()).toBe(`Card ${i + 2}, ${b}. No match.`);
        missed = [i, i + 1];
      }
    }
    expect(missed).not.toBeNull();
    const [m1, m2] = missed!;
    frames(1_000);
    expect(matchLive()).toBe(`Cards ${m1 + 1} and ${m2 + 1} turned back.`);
    expect(labelOf(m1)).toBe(`Card ${m1 + 1}, face down`);
  });

  it('turning a third card says the missed pair turned back, then its face', async () => {
    await openPlay();
    startMatch();
    let i = 0;
    for (; i < 12; i += 2) {
      fireEvent.click(cards()[i]!);
      fireEvent.click(cards()[i + 1]!);
      if (matchLive().endsWith('No match.')) break;
    }
    const next = (i + 2) % 12;
    fireEvent.click(cards()[next]!);
    const face = labelOf(next).split(', ')[1]!;
    expect(matchLive()).toBe(`Cards ${i + 1} and ${i + 2} turned back. Card ${next + 1}, ${face}`);
  });

  it('matched cards are aria-disabled', async () => {
    await openPlay();
    startMatch();
    fireEvent.click(cards()[0]!);
    const face = labelOf(0).split(', ')[1]!;
    for (let k = 1; k < 12; k++) {
      fireEvent.click(cards()[k]!);
      if (labelOf(0).endsWith(', matched')) break;
      fireEvent.click(cards()[0]!);
    }
    expect(labelOf(0)).toBe(`Card 1, ${face}, matched`);
    expect(cards().filter((c) => c.getAttribute('aria-disabled') === 'true')).toHaveLength(2);
    expect(cards()[0]!.getAttribute('aria-disabled')).toBe('true');
  });

  it('a full game plays win exactly once', async () => {
    const play = vi.spyOn(sfx, 'play');
    await openPlay();
    startMatch();
    playMatchToTheEnd();
    expect(await screen.findByText(/^Score: \d+$/)).toBeTruthy();
    expect(play.mock.calls.filter(([name]) => name === 'win')).toHaveLength(1);
  });

  it('the result lines are announced and describe Done', async () => {
    await openPlay();
    startMatch();
    playMatchToTheEnd();
    const list = screen.getByRole('list', { name: 'Match results' });
    const region = list.closest('[role="status"]')!;
    expect(region).not.toBeNull();
    await within(list).findByText(/^Score: \d+$/);
    expect(within(region as HTMLElement).getByText(/^Wits \+\d$/)).toBeTruthy();
    const done = screen.getByRole('button', { name: 'Done' });
    const described = document.getElementById(done.getAttribute('aria-describedby')!)!;
    expect(described.textContent).toMatch(/Score: \d+/);
    expect(described.textContent).toMatch(/Wits \+\d/);
  });

  it('Paused and the gave-up banner use one live region that stays mounted', async () => {
    const { pet } = await openPlay();
    forced.giveUp = 1_000;
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    startMatch();
    const live = screen.getByTestId('game-live');
    expect(live.getAttribute('role')).toBe('status');
    expect(live.textContent).toBe('');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('game-live')).toBe(live);
    expect(live.textContent).toBe('Paused');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(live.textContent).toBe('');
    frames(1_100);
    expect(screen.getByTestId('game-live')).toBe(live);
    expect(live.textContent).toBe(`${pet.name} got bored and flopped down.`);
  });

  it('Quit from the paused panel applies nothing', async () => {
    await openPlay();
    await runTick();
    const before = await savedCoop();
    startMatch();
    fireEvent.click(cards()[0]!);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Quit' }));
    expect(screen.getByRole('heading', { name: /^What should/ })).toBeTruthy();
    expect(await savedCoop()).toEqual(before);
  });

  it('navigating away mid-game applies nothing', async () => {
    const { id } = await openPlay();
    await runTick();
    const before = await savedCoop();
    startMatch();
    fireEvent.click(cards()[0]!);
    fireEvent.click(cards()[1]!);
    act(() => navigate(`#/pet/${id}`));
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Card / })).toBeNull();
    expect(await savedCoop()).toEqual(before);
  });
});

describe('Snack Catch and Hop', () => {
  const canvasLabel = (): string => screen.getByRole('img').getAttribute('aria-label')!;

  it('Snack Catch and Hop show their control hints and start on Enter', async () => {
    await openPlay();
    const games = [
      ['Snack Catch', 'Move with ← → or A D, or drag.'],
      ['Hop', 'Hop with Space or ↑, or tap.'],
    ] as const;
    for (const [name, hint] of games) {
      const play = screen.getByRole<HTMLButtonElement>('button', { name: `Play ${name}` });
      expect(play.disabled).toBe(false);
      fireEvent.click(play);
      expect(screen.getByRole('heading', { name })).toBeTruthy();
      expect(screen.getByText(hint)).toBeTruthy();
      fireEvent.keyDown(window, { key: 'Enter' });
      expect(await screen.findByText('Score: 0')).toBeTruthy();
      expect(canvasLabel()).toBe(`${name}, score 0`);
      // The game view has focus, labelled with the control hint.
      expect(document.activeElement).toBe(screen.getByRole('group', { name: `${name}. ${hint}` }));
      fireEvent.click(screen.getByRole('button', { name: 'Quit' }));
      expect(screen.getByRole('heading', { name: /^What should/ })).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: `Play ${name}` }));
    }
  });

  it('Escape pauses and Resume continues', async () => {
    await openPlay();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    fireEvent.click(screen.getByRole('button', { name: 'Play Snack Catch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(hudTime()).toBe('Time: 30');
    frames(2_100);
    expect(hudTime()).toBe('Time: 28');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('Paused')).toBeTruthy();
    frames(10_000);
    expect(hudTime()).toBe('Time: 28');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    frames(3_000);
    expect(hudTime()).toBe('Time: 25');
  });

  it('a hidden tab pauses the game', async () => {
    await openPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Play Hop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(screen.getByText('Paused')).toBeTruthy();
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('Space hops: the jump sound plays and the page does not scroll', async () => {
    const play = vi.spyOn(sfx, 'play');
    await openPlay();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    fireEvent.click(screen.getByRole('button', { name: 'Play Hop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    frames(100);
    expect(fireEvent.keyDown(window, { key: ' ' })).toBe(false); // default prevented
    frames(50);
    expect(play.mock.calls.filter(([name]) => name === 'jump')).toHaveLength(1);
  });

  it('Snack Catch keeps Space and the arrows from scrolling the page', async () => {
    await openPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Play Snack Catch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    for (const key of [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft']) expect(fireEvent.keyDown(window, { key })).toBe(false);
  });

  it('Space on a focused HUD button presses it instead of hopping', async () => {
    await openPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Play Hop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const pause = screen.getByRole('button', { name: 'Pause' });
    expect(fireEvent.keyDown(pause, { key: ' ' })).toBe(true); // not prevented, so the button still gets its click
  });

  it('Hop announces a bump with the hearts left, and plays bump', async () => {
    const play = vi.spyOn(sfx, 'play');
    await openPlay();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    fireEvent.click(screen.getByRole('button', { name: 'Play Hop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const live = screen.getByTestId('hop-live');
    expect(live.getAttribute('role')).toBe('status');
    expect(live.textContent).toBe('');
    frames(4_000); // standing still, the first obstacle (at 1.5 s) reaches the pet
    expect(live.textContent).toBe('Bump! 2 hearts left.');
    expect(play.mock.calls.filter(([name]) => name === 'bump')).toHaveLength(1);
  });

  it('a pet that gave up gets tap, not win, when the result is saved', async () => {
    const play = vi.spyOn(sfx, 'play');
    await openPlay();
    forced.giveUp = 1_000;
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true }))); // no banner: straight to the result
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    fireEvent.click(screen.getByRole('button', { name: 'Play Hop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    play.mockClear();
    frames(1_600); // Slower games follows reduced motion: game time is 0.7x
    vi.useRealTimers();
    await within(await screen.findByRole('list', { name: 'Hop results' })).findByText('No training this time.');
    const names = play.mock.calls.map(([name]) => name);
    expect(names).not.toContain('win');
    expect(names.at(-1)).toBe('tap');
  });
});
