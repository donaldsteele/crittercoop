import { expect, test } from '@playwright/test';
import { freshPage, onboard } from './helpers';

test('League and Sparring partner fights work offline', async ({ browser }) => {
  const page = await freshPage(browser);
  const id = await onboard(page, 'Sunny barn');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.context().setOffline(true);

  const fight = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Start spar' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByRole('heading', { name: / wins!$/ })).toBeVisible();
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
  await fight();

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
