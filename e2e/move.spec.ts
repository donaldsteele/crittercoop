import { expect, test } from '@playwright/test';
import { freshPage, onboard, openPets, petHeader } from './helpers';

/** Deterministic shuffle (mulberry32), so a failing run can be repeated. */
function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let a = seed;
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Stands in for the qr-scanner chunk: a camera that "sees" the frames the old phone showed. */
const FAKE_SCANNER = `
export default class FakeScanner {
  static async hasCamera() { return true; }
  constructor(video, onDecode, opts) { this.onDecode = onDecode; this.timer = null; }
  async start() {
    const frames = window.__moveFrames || [];
    let i = 0;
    this.timer = setInterval(() => {
      if (i >= frames.length) { clearInterval(this.timer); return; }
      this.onDecode({ data: frames[i++] });
    }, 30);
  }
  stop() { clearInterval(this.timer); }
  destroy() { clearInterval(this.timer); }
}
`;

test('A coop moves to a fresh phone through a loop of QR codes, offline', async ({ browser }) => {
  // Old phone: onboard, open the move screen and collect one full loop of frames.
  const a = await freshPage(browser);
  await onboard(a, 'Sunny barn');
  const { name: petName } = await petHeader(a);
  await a.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => a.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await a.context().setOffline(true);

  await a.goto('/#/settings');
  await a.getByRole('button', { name: 'Move to a new phone' }).click();
  const qr = a.locator('canvas.qr');
  await expect(qr).toHaveAttribute('data-frame', /^CCM1:/);
  const seen = new Set<string>();
  let total = 0;
  for (let step = 0; step < 200; step++) {
    const frame = (await qr.getAttribute('data-frame'))!;
    seen.add(frame);
    total = Number(frame.split(':')[4]);
    if (seen.size === total) break;
    await a.clock.fastForward(600);
  }
  expect(total).toBeGreaterThan(0);
  expect(seen.size).toBe(total);
  const frames = [...seen];
  const fed = shuffled(frames, 11);
  fed.splice(Math.floor(fed.length / 2), 0, fed[0]!); // one repeat

  // New phone: fresh, with the camera faked.
  const context = await browser.newContext();
  await context.addInitScript((f) => {
    (window as unknown as { __moveFrames: string[] }).__moveFrames = f;
  }, fed);
  const b = await context.newPage();
  const scannerRequests: string[] = [];
  await b.route(/\/qr-scanner(?!-worker)[^/]*\.js(\?.*)?$/, async (route) => {
    scannerRequests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SCANNER });
  });
  await b.goto('/');
  await b.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => b.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await context.setOffline(true);

  await b.getByRole('button', { name: 'Move a coop here' }).click();
  await expect(b.getByRole('alertdialog', { name: 'Use this coop' })).toBeVisible();
  expect(scannerRequests.length).toBe(1);
  await expect(b.getByRole('heading', { name: 'Sunny barn' })).toBeVisible();
  await expect(b.getByText('1 pet', { exact: true })).toBeVisible();
  await b.getByRole('button', { name: 'Use this coop' }).click();

  const chip = b.locator('.pet-chip', { hasText: petName });
  await openPets(b);
  await expect(chip).toBeVisible();
  await b.reload();
  await openPets(b);
  await expect(chip).toBeVisible();
  await expect(b.getByRole('button', { name: 'Move a coop here' })).toHaveCount(0);
});
