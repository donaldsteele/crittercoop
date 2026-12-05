import { expect, test } from '@playwright/test';
import { freshPage, onboard, storedPet } from './helpers';

test('League and Sparring partner fights work offline', async ({ browser }) => {
  const page = await freshPage(browser);
  const id = await onboard(page, 'Sunny barn');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.context().setOffline(true);

  const TELL = /(crouches low|plants its feet|has a sly look)\.$/;
  const READ = /^(Sharp|Fair|Shaky) read$/;
  const fight = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Start fight' }).click();
    // Pick three moves round by round, skipping each round's playback.
    for (const [i, move] of ['Pounce', 'Guard', 'Trick'].entries()) {
      await expect(page.getByRole('heading', { name: `Round ${i + 1} of 3` })).toBeVisible();
      await expect(page.locator('.live-tell')).toHaveText(TELL);
      await expect(page.locator('.live-tell')).toHaveText(/^(The other )?\S.*\./);
      await expect(page.locator('.live-read')).toHaveText(READ);
      const button = page.getByRole('button', { name: move, exact: true });
      await expect(button).toBeEnabled();
      await button.click();
      await page.getByRole('button', { name: 'Skip' }).click();
    }
    // Round 3 applies the fight; skip the finale until the result card shows.
    await expect(async () => {
      const skip = page.getByRole('button', { name: 'Skip' });
      if ((await skip.count()) > 0) await skip.click({ timeout: 500 });
      await expect(page.getByRole('heading', { name: / wins!$/ })).toBeVisible({ timeout: 500 });
    }).toPass();
  };

  await page.goto(`/#/spar/pet/${id}`);
  await page.getByRole('button', { name: /^Sparring partner/ }).click();
  await fight();

  await page.goto(`/#/pet/${id}`);
  await page.getByRole('button', { name: 'Spar' }).click();
  await expect(page).toHaveURL(new RegExp(`#/spar/pet/${id}$`));
  await page.getByRole('button', { name: /^League/ }).click();
  await expect(page.getByText('Tier 1 Sprout')).toBeVisible();
  const opponents = page.locator('ul.opponents button.opponent');
  await expect(opponents).toHaveCount(3);
  await opponents.first().click();

  // Leaving mid-fight costs no Energy and saves nothing.
  const before = await storedPet(page, id);
  expect(before.energy).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Start fight' }).click();
  await expect(page.getByRole('heading', { name: 'Round 1 of 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Pounce', exact: true }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('heading', { name: 'Round 2 of 3' })).toBeVisible();
  // Keep fighting resumes the same round.
  await page.getByRole('button', { name: 'Leave fight' }).click();
  await expect(page.getByText('Leave the fight? Nothing is saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Keep fighting' }).click();
  await expect(page.getByText('Leave the fight? Nothing is saved.')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Round 2 of 3' })).toBeVisible();
  // Pick round 2, skip it, then leave from round 3.
  await page.getByRole('button', { name: 'Guard', exact: true }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('heading', { name: 'Round 3 of 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave fight' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start fight' })).toBeVisible();
  await expect(page.getByRole('heading', { name: / wins!$/ })).toHaveCount(0);
  expect(await storedPet(page, id)).toEqual(before);
  await expect(page.locator('ul.opponents button.opponent', { hasText: 'beaten' })).toHaveCount(0);

  await fight();
  await expect(page.getByRole('heading', { name: / wins!$/ })).toBeVisible();

  // Both fights are in the pet's saved record.
  const total = await page.evaluate(async (petId) => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const q = indexedDB.open('crittercoop');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const save = await new Promise<unknown>((res, rej) => {
      const q = db.transaction('save').objectStore('save').get('save');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const find = (o: unknown): { w: number; l: number } | undefined => {
      if (!o || typeof o !== 'object') return undefined;
      const pets = (o as { pets?: Record<string, { life?: { spar?: { w: number; l: number } } }> }).pets;
      if (pets?.[petId]) return pets[petId]!.life?.spar;
      for (const v of Object.values(o)) {
        const r = find(v);
        if (r) return r;
      }
      return undefined;
    };
    const rec = find(save);
    return rec ? rec.w + rec.l : -1;
  }, id);
  expect(total).toBe(2);
});
