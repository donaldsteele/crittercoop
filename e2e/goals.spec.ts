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

test('toasts share one stack above the nav bar: a lone one sits low, several never overlap', async ({ browser }) => {
  const page = await freshPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await onboard(page, 'Stack barn');
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Stack barn' })).toBeVisible();
  // Forcing a real Bond toast and goal toast together is impractical here, so two-line toasts with the real classes
  // are added to the real stack element.
  const add = (cls: string, text: string): Promise<void> =>
    page.evaluate(
      ([c, t]) => {
        const p = document.createElement('p');
        p.className = `toast ${c} notch`;
        p.textContent = t;
        document.getElementById('toast-stack')!.appendChild(p);
      },
      [cls, text] as [string, string],
    );
  const long = 'Goal done: Send a pet exploring. +2 Honeycomb. All 3 done: +1 Berry Tart.';
  await add('goal', long);
  const nav = page.getByRole('navigation').first();
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const navTop = (await nav.boundingBox())!.y;
  const lone = await box('.toast.goal');
  expect(navTop - (lone.y + lone.height)).toBeLessThan(100);
  expect(navTop - (lone.y + lone.height)).toBeGreaterThanOrEqual(0);
  await add('bond', 'Hop and you are now Close! Hop and you are now Close! Hop and you are now Close!');
  const goal = await box('.toast.goal');
  const bond = await box('.toast.bond');
  const apart = goal.y + goal.height <= bond.y || bond.y + bond.height <= goal.y;
  expect(apart).toBe(true);
});
