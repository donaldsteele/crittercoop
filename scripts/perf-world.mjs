// Frame-work baseline for the world canvas. Expects `npm run preview -- --port 4173` to be serving a build.
// Measures the time spent inside each requestAnimationFrame callback (the canvas is capped at 30 fps, so frame
// intervals would say nothing) at 360x740 with the CPU throttled 4x. Prints JSON per area. DPR sets the measuring page's
// device pixel ratio (default 1); the soft world draws at that density, up to SOFT_DENSITY_MAX.
//
// Besides each area's settled frames (10 s after a 1.5 s settle), it reports the hitches of getting there: `open` is
// the world's first open (a reload, throttled), each area's `enterMaxMs` the longest frame callback from the tap on
// Places' "Go to …" until 1.5 s after the area shows (`enterMaxGapMs` the longest gap between frames over the same
// span, which also catches work outside frames, and `enterLongMs` the longest task the browser reported as long), and
// `season` the same for the world reopened after the hemisphere is flipped in Settings (every picture repainted).
// `offscreenMB` is the memory held by off-screen canvases (backing width × height × 4) after garbage collection.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:4173';
const seconds = Number(process.env.PERF_SECONDS ?? 10);
const deviceScaleFactor = Number(process.env.DPR ?? 1);
const backup = readFileSync('tests/fixtures/backup.m21.json');

const browser = await chromium.launch();
const viewport = { width: 360, height: 740 };

// Setup phase, on a fake clock so the starter egg can hatch: onboard, then restore the fixture over it from Settings.
const setupContext = await browser.newContext({ viewport, timezoneId: 'UTC' });
const setup = await setupContext.newPage();
await setup.clock.install();
await setup.goto(`${base}/`);
await setup.getByLabel('Name your coop').fill('Perf barn');
await setup.getByRole('button', { name: 'Start' }).click();
await setup.getByText('Your first egg is getting cosy.').waitFor();
await setup.clock.fastForward('11:00');
await setup.getByText(/^Say hi to/).waitFor();
await setup.getByRole('button', { name: 'Continue' }).click();
await setup.getByRole('button', { name: 'Done', exact: true }).click();
await setup.goto(`${base}/#/settings`);
await setup.locator('input[type=file]').setInputFiles({ name: 'crittercoop-backup.json', mimeType: 'application/json', buffer: backup });
await setup.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
await setup.getByText('Backup restored.').waitFor();
const state = await setupContext.storageState({ indexedDB: true });
await setupContext.close();

// Measuring phase: the real clock, the saved storage, and a wrapper on requestAnimationFrame installed before any app
// code; every canvas the page makes is noted (weakly), and long tasks are listened for.
const context = await browser.newContext({ viewport, deviceScaleFactor, timezoneId: 'UTC', storageState: state });
const page = await context.newPage();
await page.addInitScript(() => {
  const now = performance.now.bind(performance);
  const raf = window.requestAnimationFrame.bind(window);
  window.__rafMs = [];
  window.__rafAt = [];
  window.__long = [];
  window.__canvases = [];
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      const s = now();
      window.__rafAt.push(s);
      try {
        cb(t);
      } finally {
        window.__rafMs.push(now() - s);
      }
    });
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (name, ...rest) {
    const el = make.call(this, name, ...rest);
    if (String(name).toLowerCase() === 'canvas') window.__canvases.push(new WeakRef(el));
    return el;
  };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__long.push(e.duration);
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    // no long task timing
  }
});
await page.goto(`${base}/#/`);
await page.locator('canvas.world-canvas').waitFor();

const cdp = await context.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

const f = (n) => +n.toFixed(3);
const max = (xs) => xs.reduce((m, x) => Math.max(m, x), 0);
const reset = () => page.evaluate(() => { window.__rafMs.length = 0; window.__rafAt.length = 0; window.__long.length = 0; });
const areaIs = (a) => page.waitForFunction((x) => document.querySelector('canvas.world-canvas')?.getAttribute('data-area') === x, a);
/** The longest frame callback, the longest gap between frames and the longest long task since the last reset. */
const hitch = async () => {
  const { ms, at, long } = await page.evaluate(() => ({ ms: window.__rafMs.slice(), at: window.__rafAt.slice(), long: window.__long.slice() }));
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  return { maxMs: f(max(ms)), maxGapMs: f(max(gaps)), longMs: f(max(long)) };
};
/** Megabytes held by canvases that are not on the page, after a garbage collection. */
const offscreenMB = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  const bytes = await page.evaluate(() => window.__canvases.reduce((sum, r) => {
    const c = r.deref();
    return c && !c.isConnected ? sum + c.width * c.height * 4 : sum;
  }, 0));
  return f(bytes / 1e6);
};

// The first open, throttled: the page reloaded with the throttle already on.
await page.reload();
await page.locator('canvas.world-canvas').waitFor();
await areaIs('yard');
await page.waitForTimeout(1500);
const open = await hitch();

const places = async (name) => {
  await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
  await page.getByRole('region', { name: 'Places', exact: true }).getByRole('button', { name, exact: true }).click();
};

const result = { open };
for (const [area, go] of [['yard', null], ['meadow', 'Go to the Meadow'], ['orchard', 'Go to the Orchard']]) {
  let enter;
  if (go) {
    // The Orchard is reached from the Yard, the Meadow from the Yard: always travel back first.
    if ((await page.locator('canvas.world-canvas').getAttribute('data-area')) !== 'yard') {
      await places('Go to the Yard');
      await areaIs('yard');
      await page.waitForTimeout(1500);
    }
    await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
    await reset();
    await page.getByRole('region', { name: 'Places', exact: true }).getByRole('button', { name: go, exact: true }).click();
  }
  await areaIs(area);
  await page.waitForTimeout(1500); // let the camera and panels settle
  if (go) enter = await hitch();
  await page.evaluate(() => { window.__rafMs.length = 0; window.__rafAt.length = 0; });
  await page.waitForTimeout(seconds * 1000);
  const { ms, at } = await page.evaluate(() => ({ ms: window.__rafMs.slice(), at: window.__rafAt.slice() }));
  const q95 = (xs) => {
    const sorted = [...xs].sort((x, y) => x - y);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  };
  const mean = (xs) => xs.reduce((x, y) => x + y, 0) / (xs.length || 1);
  // Frames that drew: the capped canvas skips most animation frames, which cost almost nothing.
  const work = ms.filter((m) => m >= 0.3);
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  result[area] = {
    frames: ms.length, meanMs: f(mean(ms)), p95Ms: f(q95(ms)),
    workMeanMs: f(mean(work)), workP95Ms: f(q95(work)), intervalP95Ms: f(q95(gaps)), longFrames: gaps.filter((g) => g > 50).length,
    ...(enter ? { enterMaxMs: enter.maxMs, enterMaxGapMs: enter.maxGapMs, enterLongMs: enter.longMs } : {}),
    offscreenMB: await offscreenMB(),
  };
}

// A season change: flip the hemisphere in Settings (winter and summer swap), then back to the world, where every
// picture is new.
await page.goto(`${base}/#/settings`);
const south = page.getByRole('button', { name: 'Southern' });
const north = page.getByRole('button', { name: 'Northern' });
await ((await south.getAttribute('aria-pressed')) === 'true' ? north : south).click();
await page.getByText(/^It's \w+ at the coop\./).waitFor();
await page.waitForTimeout(500);
await reset();
await page.goto(`${base}/#/`);
await page.locator('canvas.world-canvas').waitFor();
await page.waitForFunction(() => document.querySelector('canvas.world-canvas')?.hasAttribute('data-area'));
await page.waitForTimeout(1500);
result.season = await hitch();
result.offscreenMB = await offscreenMB();
console.log(JSON.stringify(result, null, 2));
await browser.close();
