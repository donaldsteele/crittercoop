import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test('every notched control draws its focus ring inside', async ({ browser }) => {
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
      const ring = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        if (s.clipPath === 'none') return null;
        return {
          label: `${el.tagName.toLowerCase()}.${el.className}`,
          style: s.outlineStyle,
          width: parseFloat(s.outlineWidth),
          offset: parseFloat(s.outlineOffset),
        };
      });
      if (!ring) continue;
      checked++;
      expect(ring.style, `${hash} ${ring.label}`).toBe('solid');
      expect(ring.offset, `${hash} ${ring.label}`).toBeLessThanOrEqual(-ring.width);
    }
    expect(checked, `notched elements checked on ${hash}`).toBeGreaterThanOrEqual(5);
  }
  await context.close();
});
