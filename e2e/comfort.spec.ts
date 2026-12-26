import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { cutLabels, lowContrastText, sideScroll, smallTargets } from './comfort-checks';
import { onboard } from './helpers';

test.use({ viewport: { width: 360, height: 740 } });

async function device(browser: Browser, options: { contrast?: 'more'; reducedMotion?: 'reduce'; width?: number } = {}): Promise<Page> {
  const { width = 360, ...media } = options;
  const context = await browser.newContext({ viewport: { width, height: 740 }, timezoneId: 'UTC', ...media });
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

test('Big text at 320px: no label, tab, chip or heading is cut off or sticks out, and nothing scrolls sideways', async ({ browser }) => {
  const page = await device(browser, { width: 320 });
  // The longest names, of wide letters: a coop's 16 and a pet's 12.
  const petId = await onboard(page, 'Wobblewhiskerton');
  await page.getByRole('button', { name: /^Rename / }).click();
  await page.getByRole('textbox', { name: 'Pet name' }).fill('Marshmallows');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.name-btn')).toHaveText('Marshmallows');
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Big text: off' }).click();
  await expect(page.getByRole('button', { name: 'Big text: on' })).toBeVisible();

  // The Yard bar, the pet page's actions, the Journal's tabs and the nav bar among them.
  const routes = ['/', '/backpack', `/pet/${petId}`, '/journal', '/journal/recipes', '/journal/trinkets', '/journal/family', '/journal/titles',
    `/play/${petId}`, `/spar/pet/${petId}`, `/share/${petId}`, `/pet/${petId}/postcard`, '/gamenight', '/gift', '/settings', '/festival'];
  for (const r of routes) {
    await page.goto(`/#${r}`);
    await page.waitForTimeout(100);
    await page.evaluate(() => document.fonts.ready);
    expect(await sideScroll(page), r).toBeLessThanOrEqual(0);
    expect(await cutLabels(page), r).toEqual([]);
    // The nav bar (the Yard's bar in the world), the Journal's tabs and the pet page's actions are there, and each of
    // their controls is a whole 44 px tap target.
    const groups = [(await page.locator('main.world').count()) > 0 ? '.world-bar .pixel-btn' : '.navbar a'];
    if (r.startsWith('/journal')) groups.push('.journal-tabs a');
    if (r === `/pet/${petId}`) groups.push('.pet-card .pixel-btn');
    for (const sel of groups) {
      const t = await smallTargets(page, sel);
      expect(t.count, `${r} ${sel}`).toBeGreaterThan(0);
      expect(t.small, `${r} ${sel}`).toEqual([]);
    }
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
