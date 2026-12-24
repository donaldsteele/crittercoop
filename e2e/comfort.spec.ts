import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { lowContrastText, sideScroll } from './comfort-checks';
import { onboard } from './helpers';

test.use({ viewport: { width: 360, height: 740 } });

async function device(browser: Browser, options: { contrast?: 'more'; reducedMotion?: 'reduce' } = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'UTC', ...options });
  const page = await context.newPage();
  await page.clock.install({ time: Date.UTC(2026, 11, 23, 12) });
  return page;
}

test('the OS settings turn High contrast and Slower games on by default', async ({ browser }) => {
  const page = await device(browser, { contrast: 'more', reducedMotion: 'reduce' });
  await onboard(page, 'Calm barn');
  await page.goto('/#/settings');
  await expect(page.getByRole('button', { name: 'High contrast: on' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Slower games: on' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Big text: off' })).toBeVisible();
  const classes = await page.evaluate(() => document.documentElement.className);
  expect(classes).toContain('high-contrast');
  expect(classes).toContain('slow-games');
});

test('Big text sticks across a reload and nothing scrolls sideways at 360px', async ({ browser }) => {
  const page = await device(browser);
  const petId = await onboard(page, 'Big barn');
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Big text: off' }).click();
  await expect(page.getByRole('button', { name: 'Big text: on' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Big text: on' })).toBeVisible();

  const routes = ['/', `/pet/${petId}`, '/meadow', '/journal', '/journal/recipes', '/journal/trinkets', '/journal/family', '/journal/titles',
    '/kitchen', `/play/${petId}`, '/gamenight', '/gift', '/settings', '/festival'];
  for (const r of routes) {
    await page.goto(`/#${r}`);
    await page.waitForTimeout(100);
    expect(await sideScroll(page), r).toBeLessThanOrEqual(0);
  }
});

test('High contrast leaves no low-contrast text', async ({ browser }) => {
  const page = await device(browser);
  const petId = await onboard(page, 'Bold barn');
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'High contrast: off' }).click();
  await expect(page.getByRole('button', { name: 'High contrast: on' })).toBeVisible();
  for (const r of ['/', `/pet/${petId}`, '/journal/titles', '/kitchen', '/settings', '/festival']) {
    await page.goto(`/#${r}`);
    await page.waitForTimeout(100);
    expect(await lowContrastText(page), r).toEqual([]);
  }
});
