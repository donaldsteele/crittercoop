import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { freshPage, onboard, petHeader } from './helpers';

/** Wait until the service worker has installed and cached the app, so it keeps working offline. */
async function waitForOfflineReady(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
}

/** The result card: the winner line and each round's points keyed by pet name. */
async function readResult(page: Page): Promise<{ winner: string; rounds: Record<string, number>[] }> {
  const heading = page.getByRole('heading', { name: / wins!$/ });
  await expect(heading).toBeVisible();
  const winner = (await heading.textContent())!.trim();
  const rounds = await page.getByTestId('spar-rounds').locator('li').evaluateAll((items) =>
    items.map((li) => {
      const out: Record<string, number> = {};
      li.querySelectorAll<HTMLElement>('[data-name]').forEach((el) => {
        out[el.dataset.name!] = Number(el.dataset.points);
      });
      return out;
    }),
  );
  return { winner, rounds };
}

test('two offline devices spar by link and see the same fight, then a practice spar', async ({ browser }) => {
  // 1. Two devices, each with a coop and a hatched pet.
  const a = await freshPage(browser);
  const aPetId = await onboard(a, 'Sunny barn');
  const b = await freshPage(browser);
  const bPetId = await onboard(b, 'Moon barn');
  const bPet = await petHeader(b);

  // 2. Both installed and cached, then the network goes away.
  await waitForOfflineReady(a);
  await waitForOfflineReady(b);
  await a.context().setOffline(true);
  await b.context().setOffline(true);
  const failed: string[] = [];
  for (const p of [a, b]) p.on('requestfailed', (r) => failed.push(r.url()));

  // 3. A plans, locks and reads its spar link.
  await a.getByRole('button', { name: 'Spar' }).click();
  await expect(a).toHaveURL(new RegExp(`#/spar/pet/${aPetId}$`));
  await a.getByRole('button', { name: 'Round 2: Pounce' }).click();
  await a.getByRole('button', { name: 'Round 3: Pounce' }).click();
  await a.getByRole('button', { name: 'Round 3: Guard' }).click();
  await a.getByRole('button', { name: /Friend nearby/ }).click();
  await a.getByRole('button', { name: 'Lock plan' }).click();
  await expect(a.getByRole('img', { name: /spar QR code/ })).toBeVisible();
  const aLink = (await a.getByTestId('spar-link').textContent())!.trim();
  expect(aLink).toMatch(/#\/spar\/[A-Za-z0-9_-]{20,}$/);

  // The lock survives leaving the screen and coming back.
  await a.goto(`/#/pet/${aPetId}`);
  await a.getByRole('button', { name: 'Spar' }).click();
  await expect(a.getByTestId('spar-link')).toHaveText(aLink);

  // 4. B opens A's link, picks its pet and a plan, locks and watches.
  await b.goto(aLink);
  await expect(b.getByText('From Sunny barn')).toBeVisible();
  await b.getByRole('button', { name: new RegExp(bPet.name) }).click();
  await b.getByRole('button', { name: /decide/ }).click();
  await b.getByRole('button', { name: 'Lock plan' }).click();
  await expect(b.getByTestId('narration')).toBeVisible();
  await b.getByRole('button', { name: 'Skip' }).click();
  const bResult = await readResult(b);
  await expect(b.getByText('Show your code to Sunny barn so they can watch too.')).toBeVisible();

  // 5. B's code is a reply to A's lock. Without the lock, A can't fight it.
  const bLink = (await b.getByTestId('spar-link').textContent())!.trim();
  const LOCK_KEY = 'crittercoop.lockedSpar';
  const lock = await a.evaluate((k) => localStorage.getItem(k), LOCK_KEY);
  expect(lock).not.toBeNull();
  await a.evaluate((k) => localStorage.removeItem(k), LOCK_KEY);
  await a.goto(bLink);
  await expect(a.getByText('This code answers a different plan. Swap new codes to spar.')).toBeVisible();
  await expect(a.getByText(/Pick a pet to spar with/)).toHaveCount(0);

  // 6. With the lock back, A's camera opens B's reply and the fight plays at once with the locked plan.
  await a.evaluate(([k, v]) => localStorage.setItem(k!, v!), [LOCK_KEY, lock]);
  await a.goto(`/#/pet/${aPetId}`);
  await a.goto(bLink);
  await expect(a.getByTestId('narration')).toBeVisible();
  await a.getByRole('button', { name: 'Skip' }).click();
  const aResult = await readResult(a);
  // A's locked code stays on the result, in case B never scanned it.
  await expect(a.getByText("If Moon barn hasn't scanned yours yet, show them this.")).toBeVisible();
  await expect(a.getByTestId('spar-link')).toHaveText(aLink);

  // 7. Same winner, same points in every round.
  expect(aResult.winner).toBe(bResult.winner);
  expect(aResult.rounds).toEqual(bResult.rounds);
  expect(aResult.rounds).toHaveLength(3);

  // 8. Still offline: B sends A a copy of its pet, and A practises with its two pets.
  await b.goto(`/#/pet/${bPetId}`);
  await b.getByRole('button', { name: 'Share' }).click();
  await b.getByRole('button', { name: /Send a copy/ }).click();
  const copyLink = (await b.getByTestId('share-link').textContent())!.trim();
  await a.goto(copyLink);
  await a.getByRole('button', { name: 'Adopt' }).click();
  await expect(a).toHaveURL(new RegExp(`#/pet/${bPetId}$`));
  await a.goto(`/#/pet/${aPetId}`);
  await a.getByRole('button', { name: 'Spar' }).click();
  await a.getByRole('button', { name: /Practice/ }).click();
  await a.getByRole('button', { name: new RegExp(bPet.name) }).click();
  await a.getByRole('button', { name: 'Start spar' }).click();
  await a.getByRole('button', { name: 'Skip' }).click();
  await readResult(a);

  expect(failed).toEqual([]);
});
