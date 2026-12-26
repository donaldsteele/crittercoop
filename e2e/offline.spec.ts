import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { freshPage, onboard, openPet, petHeader } from './helpers';

test('the app works with the network off after the first load', async ({ browser }) => {
  const page = await freshPage(browser);
  const context = page.context();
  await onboard(page, 'Offline barn');
  const { name } = await petHeader(page);

  // The service worker installs (precaching every file) and activates.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);

  await context.setOffline(true);
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Offline barn' })).toBeVisible();

  // A core action still works: open the pet and feed it.
  await openPet(page, name);
  await page.clock.fastForward('04:00:00');
  const hunger = page.getByRole('meter', { name: 'Hunger' }).locator('.on');
  await expect.poll(() => hunger.count()).toBeLessThan(8);
  const before = await hunger.count();
  await page.getByRole('button', { name: 'Feed' }).click();
  await page.getByRole('button', { name: /^Chow/ }).click();
  await expect.poll(() => hunger.count()).toBeGreaterThan(before);

  // The QR share screen renders offline.
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: /Send a copy/ }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByTestId('share-link')).toContainText('/#/adopt/');

  // Settings confirms the app is set up for offline play.
  await page.goto('/#/settings');
  await expect(page.getByText('Ready for offline play')).toBeVisible();

  // The game font came from the cache, both weights.
  expect(await fontFaces(page)).toEqual(['400', '700']);
  expect(failed).toEqual([]);
});

/** The weights of the game font (Fredoka) that have loaded, once both are asked for. */
async function fontFaces(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await Promise.all([document.fonts.load('400 16px Fredoka'), document.fonts.load('700 16px Fredoka')]);
    const weights: string[] = [];
    document.fonts.forEach((f) => {
      if (f.family.replace(/["']/g, '') === 'Fredoka' && f.status === 'loaded') weights.push(f.weight);
    });
    return weights.sort();
  });
}

test('text the font lacks (an emoji, accented letters, other scripts) shows in a fallback font offline, and fetches nothing', async ({ browser }) => {
  const page = await freshPage(browser);
  const context = page.context();
  const petId = await onboard(page, 'Fallback barn');
  const { name } = await petHeader(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await context.setOffline(true);
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Fallback barn' })).toBeVisible();
  // Whatever the page asks for (the game font's other weight, say) the service worker answers: nothing goes out.
  const outside: string[] = [];
  page.on('response', (r) => { if (!r.fromServiceWorker()) outside.push(r.url()); });
  page.on('requestfailed', (r) => outside.push(r.url()));

  // A pet's or coop's name keeps to the letters, digits, spaces and hyphens of share code v1 (core/names.ts), so a
  // postcard's caption is where a player's own characters show: in its box and drawn on the card. The font keeps Basic
  // Latin and the game's own characters only, so ó and Ł are as much fallback text here as the emoji and the Cyrillic.
  const text = 'Hi 🐣 Ёжик ふわ Łódź';
  await page.goto(`/#/pet/${petId}/postcard`);
  const caption = page.getByRole('textbox', { name: 'Caption' });
  await caption.fill(text);
  await expect(caption).toHaveValue(text);
  await expect(page.getByRole('img', { name: `Postcard of ${name}: ${text}` })).toBeVisible();
  const widths = await caption.evaluate((el: HTMLInputElement, chars: string[]) => {
    const cs = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return chars.map((c) => ctx.measureText(c).width);
  }, ['🐣', 'Ё', 'ふ', 'Ł', 'ó']);
  for (const w of widths) expect(w).toBeGreaterThan(0);
  expect(await fontFaces(page)).toEqual(['400', '700']);
  expect(outside).toEqual([]);
});

test('the first load fetches no missing file, the favicon included', async ({ page }) => {
  const missing: string[] = [];
  const errors: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400) missing.push(`${r.status()} ${r.url()}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await expect(page.getByLabel('Name your coop')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(missing).toEqual([]);
  expect(errors).toEqual([]);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/icons/icon-192.png');
});
