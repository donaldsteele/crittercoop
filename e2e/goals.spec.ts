import { expect, test } from '@playwright/test';
import { freshPage, onboard, petHeader } from './helpers';

test('the Coop shows three daily goals, and a finished game leaves a Best on its card', async ({ browser }) => {
  const page = await freshPage(browser);
  await onboard(page, 'Goal barn');
  const { name } = await petHeader(page);

  // 1. The Coop screen: today's goals, three rows.
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Goal barn' })).toBeVisible();
  const goals = page.getByRole('region', { name: "Today's goals" });
  await expect(goals.getByRole('heading', { name: "Today's goals" })).toBeVisible();
  await expect(goals.getByRole('listitem')).toHaveCount(3);

  // 2. Hop played to the end with the keyboard (a few hours on, so there is Energy to spare).
  await page.clock.fastForward('03:00:00');
  await page.locator('.pet-chip', { hasText: name }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Play Hop' }).click();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('img', { name: 'Hop, score 0' })).toBeVisible();
  await page.clock.runFor(100);
  const over = page.getByRole('heading', { name: 'Hop over!' });
  const view = page.locator('.game-view');
  for (let i = 0; i < 5; i++) {
    await expect(view.or(over)).toBeVisible();
    if (await over.isVisible()) break;
    await expect(view).toBeFocused();
    await view.press('Space');
    await page.clock.runFor(1500);
  }
  await page.clock.runFor('00:45');
  await expect(over).toBeVisible();

  // 3. Done (ignored for its first 400 ms), back to the list: Hop's card shows the best score.
  await page.clock.runFor(500);
  await page.getByRole('button', { name: 'Done' }).click();
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Hop', exact: true }) });
  await expect(card.getByText(/^Best/)).toBeVisible();
});
