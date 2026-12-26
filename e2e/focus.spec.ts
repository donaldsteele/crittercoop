import { expect, test } from '@playwright/test';
import { focusRing } from './comfort-checks';
import { onboard } from './helpers';

// Soft art phase 3: the notched corners (a clip-path, which clipped anything outside the control, so its ring was drawn
// inside) became rounded ones. The ring is drawn outside what the control paints now (a bare button round a picture may
// hold it in its own padding), over no text round it, and nothing may clip it.
test('every rounded control shows a solid focus ring that nothing clips or hides text, at least 3:1 against what is round it', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install();
  const petId = await onboard(page, 'Focus Coop');

  const pages = ['#/', `#/pet/${petId}`, '#/settings', '#/journal', '#/journal/family'];
  for (const hash of pages) {
    await page.goto(`/${hash}`);
    await page.locator('#root, body').first().waitFor();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let checked = 0;
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const ring = await focusRing(page);
      if (!ring?.rounded) continue;
      checked++;
      expect(ring.style, `${hash} ${ring.label}`).toBe('solid');
      expect(ring.width, `${hash} ${ring.label}`).toBeGreaterThanOrEqual(3);
      expect(ring.gap, `${hash} ${ring.label}: drawn outside what the control paints`).toBeGreaterThanOrEqual(0);
      expect(ring.overText, `${hash} ${ring.label}: meets no text round it (neither hides the other)`).toEqual([]);
      expect(ring.contrast, `${hash} ${ring.label}`).toBeGreaterThanOrEqual(3);
      expect(ring.clippedBy, `${hash} ${ring.label}`).toEqual([]);
    }
    expect(checked, `rounded controls checked on ${hash}`).toBeGreaterThanOrEqual(5);
  }
  await context.close();
});
