import { expect, test } from '@playwright/test';
import { freshPage, onboard } from './helpers';

// Each trick animates the sprite wrapper; it must stay inside the pet's stage box and never widen the page.
for (const trick of ['spin', 'hop', 'dance']) {
  test(`the ${trick} trick stays inside the pet's box at 360 px`, async ({ browser }) => {
    const page = await freshPage(browser);
    await page.setViewportSize({ width: 360, height: 740 });
    await onboard(page, 'Trick barn');
    await page.clock.resume(); // real time, so the CSS animation runs
    const r = await page.evaluate(async (cls) => {
      const sprite = document.querySelector<HTMLElement>('.pet-sprite')!;
      const stage = document.querySelector<HTMLElement>('.pet-stage')!;
      sprite.classList.add(`trick-${cls}`);
      const over: number[] = [];
      let samples = 0;
      const t0 = performance.now();
      await new Promise<void>((done) => {
        const tick = (): void => {
          const a = sprite.getBoundingClientRect();
          const b = stage.getBoundingClientRect();
          over.push(Math.max(b.left - a.left, a.right - b.right, b.top - a.top, a.bottom - b.bottom));
          samples++;
          if (performance.now() - t0 < 1100) requestAnimationFrame(tick);
          else done();
        };
        tick();
      });
      return { max: Math.max(...over), samples, scrollWidth: document.documentElement.scrollWidth, name: getComputedStyle(sprite).animationName };
    }, trick);
    console.log(trick, JSON.stringify(r));
    expect(r.name).toBe(`trick-${trick}`);
    expect(r.samples).toBeGreaterThan(5);
    expect(r.max).toBeLessThanOrEqual(1);
    expect(r.scrollWidth).toBeLessThanOrEqual(360);
  });
}
