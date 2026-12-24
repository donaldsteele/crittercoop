import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { freshPage, onboard, openPets, petHeader } from './helpers';

interface Stored {
  needs: Record<string, number> | undefined;
  ranAwayAt: number | undefined;
  sitter: { since: number } | undefined;
}

/** The pet's needs, run-away mark and the coop's sitter as last written to the stored save. */
async function stored(page: Page, petId: string): Promise<Stored> {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const q = indexedDB.open('crittercoop');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const save = await new Promise<{ coop?: { sitter?: { since: number }; pets: Record<string, { life: { needs?: Record<string, number>; ranAwayAt?: number } }> } }>(
      (res, rej) => {
        const q = db.transaction('save').objectStore('save').get('save');
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      },
    );
    const life = save.coop?.pets[id]?.life;
    return { needs: life?.needs ? { ...life.needs } : undefined, ranAwayAt: life?.ranAwayAt, sitter: save.coop?.sitter };
  }, petId);
}

test('The pet sitter keeps pets as they were for ten days', async ({ browser }) => {
  const page = await freshPage(browser);
  const id = await onboard(page, 'Sunny barn');
  const { name } = await petHeader(page);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Leave pets with the sitter' }).click();
  await page.getByRole('button', { name: 'Leave them' }).click();
  await expect(page.getByText('The pet sitter has your pets.')).toBeVisible();

  let atStart!: Stored;
  await expect(async () => {
    atStart = await stored(page, id);
    expect(atStart.sitter).toBeDefined();
  }).toPass();
  expect(atStart.needs).toBeDefined();

  await page.clock.fastForward(10 * 24 * 3600 * 1000);
  await page.reload();
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Pet sitter' })).toBeVisible();
  const during = await stored(page, id);
  expect(during.needs).toEqual(atStart.needs);
  expect(during.ranAwayAt).toBeUndefined();

  await page.getByRole('button', { name: "I'm back" }).click();
  await expect(page.getByText('Welcome back! Your pets were looked after for 10 days.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pet sitter' })).toHaveCount(0);
  await openPets(page);
  await expect(page.locator('.pet-chip', { hasText: name })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await expect(async () => {
    const after = await stored(page, id);
    expect(after.sitter).toBeUndefined();
    expect(after.needs).toEqual(atStart.needs);
    expect(after.ranAwayAt).toBeUndefined();
  }).toPass();
});
