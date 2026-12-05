import { expect, test } from '@playwright/test';
import { freshPage, onboard, petHeader } from './helpers';

test('Match plays to the end offline with the keyboard', async ({ browser }) => {
  // 1. A coop with a hatched pet.
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Game barn');
  const { name } = await petHeader(page);

  // 2. Installed and cached, then the network goes away.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Game barn' })).toBeVisible();

  // A few hours pass, so Fun has room to rise and the result shows a Fun line.
  await page.clock.fastForward('03:00:00');

  // 3. From the pet page to the picker, and Match started with Enter (Start has focus).
  await page.locator('.pet-chip', { hasText: name }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('heading', { name: `What should ${name} play?` })).toBeVisible();
  await page.getByRole('button', { name: 'Play Match' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Score: 0$/)).toBeVisible();

  const cards = page.getByRole('button', { name: /^Card \d+, / });
  await expect(cards).toHaveCount(12);
  const label = async (i: number): Promise<string> => (await cards.nth(i).getAttribute('aria-label'))!;
  const turn = async (i: number): Promise<string> => {
    await cards.nth(i).focus();
    await page.keyboard.press('Enter');
    await expect(cards.nth(i)).not.toHaveAttribute('aria-label', /face down$/);
    return (await label(i)).split(', ')[1]!;
  };

  // 4. Pass one: turn pairs (0,1), (2,3) … (10,11) to learn every face.
  const faces: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    let missed = true;
    for (const k of [i, i + 1]) {
      if ((await label(k)).endsWith(', matched')) {
        faces[k] = (await label(k)).split(', ')[1]!;
        missed = false;
        continue;
      }
      faces[k] = await turn(k);
    }
    if ((await label(i)).endsWith(', matched')) missed = false;
    if (missed) await page.clock.runFor(900);
  }

  // 5. Pass two: each face's two unmatched cards. Once, check that ArrowRight moves focus along the row.
  await cards.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(cards.nth(1)).toBeFocused();
  // The unmatched cards are listed before turning any, since the grid goes away with the last pair.
  const todo: number[] = [];
  for (let k = 0; k < 12; k++) if (!(await label(k)).endsWith(', matched')) todo.push(k);
  for (const face of new Set(todo.map((k) => faces[k]))) {
    for (const k of todo.filter((j) => faces[j] === face)) {
      await cards.nth(k).focus();
      await page.keyboard.press('Enter');
    }
  }

  // 6. The result card.
  await expect(page.getByRole('heading', { name: 'Match over!' })).toBeVisible();
  await expect(page.getByText(/^Wits \+[1-3]$/)).toBeVisible();
  await expect(page.getByText(/^Fun \+/)).toBeVisible();

  // 7. Done (ignored for its first 400 ms): back to the picker, with some of today's training used. Nothing went to the network.
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
  const left = page.getByText(/^Training left today: \d+$/);
  await expect(left).toBeVisible();
  expect(Number((await left.textContent())!.replace(/\D/g, ''))).toBeLessThan(6);
  expect(failed).toEqual([]);
});

test('Hop runs to the end with the keyboard', async ({ browser }) => {
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Hop barn');
  const { name } = await petHeader(page);

  // Offline, from the cache, like a player with no signal.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hop barn' })).toBeVisible();

  // The pet, Play, Play Hop, and Enter starts it (Start has focus).
  await page.locator('.pet-chip', { hasText: name }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Play Hop' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  // From here only runFor moves time, so the game can't end between a check and a key press.
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('img', { name: 'Hop, score 0' })).toBeVisible();
  // Preact runs effects (the one that focuses the game view) after a frame, and frames wait on the clock too.
  await page.clock.runFor(100);

  const over = page.getByRole('heading', { name: 'Hop over!' });
  const view = page.locator('.game-view');
  for (let i = 0; i < 5; i++) {
    // The game can end early (three bumps, or a pet that gives up): then there is no game view to press Space on.
    await expect(view.or(over)).toBeVisible();
    if (await over.isVisible()) break;
    await expect(view).toBeFocused();
    await view.press('Space');
    await page.clock.runFor(1500);
  }
  await page.clock.runFor('00:45');

  await expect(page.getByRole('heading', { name: 'Hop over!' })).toBeVisible();
  await expect(page.getByText(/^(Brawn \+\d|No training this time\.)$/)).toBeVisible();
  expect(failed).toEqual([]);
});

test('the new games are offered, and Copy Me plays with the keyboard offline', async ({ browser }) => {
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Copy barn');
  const { name } = await petHeader(page);

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Copy barn' })).toBeVisible();
  await page.clock.fastForward('03:00:00');

  // Eight games on the picker.
  await page.locator('.pet-chip', { hasText: name }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  for (const game of ['Snack Catch', 'Hop', 'Match', 'Dance Off', 'Visitors', 'Copy Me', 'Burrow Bop', 'Rock Stack']) {
    await expect(page.getByRole('button', { name: `Play ${game}` })).toBeVisible();
  }

  // Copy Me: listen to the show, then repeat it with the digit keys, for two rounds.
  await page.getByRole('button', { name: 'Play Copy Me' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);

  const live = page.getByTestId('copy-live');
  const over = page.getByRole('heading', { name: 'Copy Me over!' });
  const PADS = ['Leaf', 'Sky', 'Sun', 'Rose'];
  for (let round = 1; round <= 2; round++) {
    const heard: string[] = [];
    // Each pad lighting up is one step; the gaps between steps (90 ms or more) are longer than a 40 ms tick.
    let lastLit: string | null = null;
    for (let i = 0; i < 300 && !(await over.isVisible()); i++) {
      if (((await live.textContent()) ?? '').trim() === 'Your turn') break;
      const lit = page.locator('.copy-pad.lit');
      const pad = (await lit.count()) > 0 ? ((await lit.first().textContent()) ?? '').trim() : null;
      if (pad && pad !== lastLit) heard.push(pad);
      lastLit = pad;
      await page.clock.runFor(40);
    }
    if (await over.isVisible()) break; // a pet that gives up ends the game early
    const steps = heard;
    expect(steps).toHaveLength(round);
    for (const step of steps) await page.keyboard.press(String(PADS.indexOf(step) + 1));
    await expect(live).toHaveText(new RegExp(`^(Round ${round} done|Game over)`));
    await expect(page.getByText(/^Score: [1-9]\d*$/)).toBeVisible();
  }

  // Let the timer run out: the result card shows the reward.
  await page.clock.runFor('01:10');
  await expect(over).toBeVisible();
  await expect(page.getByText(/^(Wits \+\d|No training this time\.)$/)).toBeVisible();

  // Done is ignored for a moment after the card shows (so a held game key can't exit); then back to the picker.
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: `What should ${name} play?` })).toBeVisible();

  // Dance Off from the picker: the lane buttons and the canvas show, then Quit.
  await page.getByRole('button', { name: 'Play Dance Off' }).click();
  await page.clock.runFor(100); // the clock is paused, and the effect that focuses Start waits on a frame
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  for (const lane of ['Left', 'Middle', 'Right']) await expect(page.getByRole('button', { name: lane, exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Dance Off, score \d+$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Quit' }).click();
  await expect(page.getByRole('heading', { name: `What should ${name} play?` })).toBeVisible();
  expect(failed).toEqual([]);
});
