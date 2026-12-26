import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { cutLabels, edges, lowContrastText, sideScroll, smallTargets, squareBehindRounded } from './comfort-checks';
import { onboard, storedCoop } from './helpers';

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
  // The screen updates before the write lands: wait until the stored save has Big text on, then reload.
  await expect.poll(async () => ((await storedCoop(page))?.settings as { comfort?: { big?: boolean } } | undefined)?.comfort?.big).toBe(true);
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

/** The Big text checks on what the page shows now: nothing scrolls sideways, no label is cut, and the bar, tabs and
 * actions there are whole 44 px tap targets. */
async function bigTextChecks(page: Page, r: string, petId: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await sideScroll(page), r).toBeLessThanOrEqual(0);
  expect(await cutLabels(page), r).toEqual([]);
  expect(await squareBehindRounded(page), `${r}: no square corner shows behind a rounded one`).toEqual([]);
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

// At 320 px, the narrowest phone, and at 360 px, the usual one (where Quest and Share nearly fill their buttons).
for (const width of [320, 360]) {
  test(`Big text at ${width}px: no label, tab, chip or heading is cut off or sticks out, and nothing scrolls sideways`, async ({ browser }) => {
    const page = await device(browser, { width });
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
      await bigTextChecks(page, r, petId);
    }

    // A spar fight in progress: choosing the first move, then the round playing out.
    await page.goto(`/#/spar/pet/${petId}`);
    await page.getByRole('button', { name: /^Sparring partner/ }).click();
    await page.getByRole('button', { name: 'Start fight' }).click();
    await expect(page.getByRole('heading', { name: 'Round 1 of 3' })).toBeVisible();
    const pounce = page.getByRole('button', { name: 'Pounce', exact: true });
    await expect(pounce).toBeEnabled();
    await bigTextChecks(page, 'spar fight, choosing', petId);
    await pounce.click();
    await page.clock.runFor(1500);
    await expect(page.getByRole('button', { name: 'Leave fight' })).toBeVisible();
    await bigTextChecks(page, 'spar fight, playing', petId);
  });
}

test('High contrast leaves no low-contrast text, and no square corner behind a rounded one', async ({ browser }) => {
  const page = await device(browser);
  const petId = await onboard(page, 'Bold barn');
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'High contrast: off' }).click();
  await expect(page.getByRole('button', { name: 'High contrast: on' })).toBeVisible();
  for (const r of ['/', `/pet/${petId}`, '/journal/titles', '/kitchen', '/settings', '/festival']) {
    await page.goto(`/#${r}`);
    await page.waitForTimeout(100);
    expect(await lowContrastText(page), r).toEqual([]);
    expect(await squareBehindRounded(page), `${r}: no square corner shows behind a rounded one`).toEqual([]);
  }
  // The Yard with a news line showing (two weeks on, at least the backup nudge).
  await page.clock.fastForward(15 * 24 * 3600 * 1000);
  await page.goto('/#/');
  await expect(page.locator('.news-line')).toBeVisible();
  expect(await lowContrastText(page), 'the Yard with news').toEqual([]);
  expect(await squareBehindRounded(page), 'the Yard with news: no square corner shows behind a rounded one').toEqual([]);
});

test('High contrast keeps a dark edge, 3:1 or more on what is round it, on Pond\'s catch zone and water and a canvas game\'s frame', async ({ browser }) => {
  const page = await device(browser);
  const petId = await onboard(page, 'Edge barn');
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'High contrast: off' }).click();
  await expect(page.getByRole('button', { name: 'High contrast: on' })).toBeVisible();

  /** Every bordered side of the shape has an edge of 3:1 or more against what is round it. */
  const edged = async (selector: string, what: string): Promise<void> => {
    const found = await edges(page, selector);
    expect(found.length, `${what}: a bordered side measured`).toBeGreaterThan(0);
    for (const e of found) expect(e.outside, `${what}, ${e.side} edge against what is round it`).toBeGreaterThanOrEqual(3);
  };

  // Pond mid-play, its clock held from the start so the catch zone stays put while it is measured.
  await page.goto('/#/kitchen/pond');
  const start = page.getByRole('button', { name: 'Start' });
  await expect(start).toBeVisible();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await start.click();
  await page.clock.runFor(100);
  const zone = page.getByTestId('pond-zone');
  for (let i = 0; i < 60 && !(await zone.isVisible()); i++) await page.clock.runFor(250);
  await expect(zone).toBeVisible();
  await edged('.pond-water', 'the water');
  await edged('.pond-zone', 'the catch zone');
  // the zone's sides against its own cream too
  for (const e of await edges(page, '.pond-zone')) expect(e.inside, `the catch zone, ${e.side} edge against its fill`).toBeGreaterThanOrEqual(3);

  // Snack Catch mid-play: the canvas's frame.
  await page.clock.resume();
  await page.goto(`/#/play/${petId}`);
  await page.getByRole('button', { name: 'Play Snack Catch' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('canvas.game-canvas')).toBeVisible();
  await page.clock.runFor(1000);
  await edged('canvas.game-canvas', 'the game canvas');
});
