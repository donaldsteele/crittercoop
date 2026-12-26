// An installed copy of an older build updated to a newer one, the way a player's phone gets it: `node
// scripts/sw-upgrade.mjs <old-dist> <new-dist>`. One origin (a tiny static server on a free port, its folder swapped
// from the old build to the new), one persistent browser profile, so the old service worker, its caches and the save
// are still there after the swap. Made for soft art phase 3: v0.21.0 (pixel sheets in /sprites/ and the Pixelify Sans
// font in its precache) updated to the soft build. The old build is made from its tag:
//   git worktree add /tmp/v0210 v0.21.0 && (cd /tmp/v0210 && npm ci && npm run build)
// and the new one is this checkout's `npm run build` (dist).
//
// It checks, and exits 1 if any fails: the old build precaches sprite sheets and the pixel font (so the run means
// something); on the new build the update prompt appears and Update hands over to the new worker; afterwards no cache
// holds a /sprites/ file or a pixelify file, the save (coop name, id and pets) is the one made on the old build, the
// text is set in Fredoka, no canvas is drawn pixelated and the world's canvas has drawn the yard; offline, a reload
// opens the game from the precache alone, the yard drawn; and no page, on either build, had a page error or a console
// error. It prints the files the new worker stores, with their sizes.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const [oldDist, newDist] = process.argv.slice(2).map((p) => p && resolve(p));
if (!oldDist || !newDist) {
  console.error('usage: node scripts/sw-upgrade.mjs <old-dist> <new-dist>');
  process.exit(1);
}

let root = oldDist;
/** Every request the server saw ("200 /path", "404 /path", or "refused /path" while it is down). */
const served = [];
/** While true the server answers nothing (the socket is dropped), as a phone with no network: Playwright's offline mode
 * does not cover the worker's own update check for sw.js. */
let down = false;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (down) {
    served.push(`refused ${path}`);
    req.socket.destroy();
    return;
  }
  let file = join(root, path === '/' ? 'index.html' : path);
  let status = 200;
  try {
    if (!statSync(file).isFile()) throw new Error('not a file');
  } catch {
    if (extname(path)) status = 404;
    else file = join(root, 'index.html');
  }
  served.push(`${status} ${path}`);
  if (status === 404) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const BASE = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), 'sw-upgrade-'));
const problems = [];
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const open = async () => {
  const context = await chromium.launchPersistentContext(profile, { viewport: { width: 360, height: 740 }, timezoneId: 'UTC' });
  const page = context.pages()[0] ?? (await context.newPage());
  page.on('pageerror', (e) => problems.push(`page error: ${e.message} (${page.url()})`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console error: ${m.text()} (${page.url()})`);
  });
  return { context, page };
};
/** Every cache's entries: path and body size in bytes. */
const cached = (page) =>
  page.evaluate(async () => {
    const out = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) {
        const res = await cache.match(req);
        out.push({ cache: name, path: new URL(req.url).pathname, bytes: res ? (await res.blob()).size : 0 });
      }
    }
    return out;
  });
const old = (entries) => entries.filter((e) => e.path.startsWith('/sprites/') || /pixelify/i.test(e.path));
/** The save in IndexedDB: the coop's name, id and pets' names. */
const stored = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const q = indexedDB.open('crittercoop');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const save = await new Promise((res, rej) => {
      const q = db.transaction('save').objectStore('save').get('save');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    db.close();
    const coop = save?.coop;
    return coop ? { coopId: coop.coopId, coopName: coop.coopName, pets: Object.values(coop.pets).map((e) => e.pet.name).sort() } : null;
  });
/** What the page shows now: its body font, whether Fredoka is loaded, and any element drawn pixelated outside the QR code. */
const look = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    return {
      font: getComputedStyle(document.body).fontFamily,
      fredoka: [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Fredoka' && f.status === 'loaded'),
      pixelated: [...document.querySelectorAll('*')]
        .filter((el) => !el.closest('.qr') && ['pixelated', 'crisp-edges'].includes(getComputedStyle(el).imageRendering))
        .map((el) => `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}`),
      text: document.body.innerText.split('\n').filter(Boolean).slice(0, 3).join(' | '),
    };
  });

/**
 * Whether the world's canvas has drawn the yard: waits up to 15 s for most of its pixels to be painted, in many colours
 * (grass, paths, the house, the keeper), not one flat fill. Its pixels and colours are printed.
 */
const drew = async (page, when) => {
  const read = () =>
    page.evaluate(() => {
      const c = document.querySelector('canvas.world-canvas');
      const g = c?.getContext('2d');
      if (!c || !g || c.width === 0 || c.height === 0) return { painted: 0, colours: 0, size: '0x0' };
      const { data } = g.getImageData(0, 0, c.width, c.height);
      let painted = 0;
      let seen = 0;
      const colours = new Set();
      // every 7th pixel: enough to see the picture, cheap to read
      for (let i = 0; i < data.length; i += 4 * 7) {
        seen++;
        if (data[i + 3] === 0) continue;
        painted++;
        colours.add(((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3));
      }
      return { painted: painted / seen, colours: colours.size, size: `${c.width}x${c.height}` };
    });
  let r = await read();
  for (let i = 0; i < 30 && !(r.painted > 0.9 && r.colours >= 20); i++) {
    await page.waitForTimeout(500);
    r = await read();
  }
  check(r.painted > 0.9 && r.colours >= 20, `${when}, the world's canvas drew the yard (${r.size}: ${Math.round(r.painted * 100)}% of its pixels painted, ${r.colours} colours)`);
};

try {
  // 1. The old build: a new coop, its first pet hatched (on a clock started 15 minutes back, so the save is in the
  //    past for the real clock that follows), the worker installed and in control.
  let { context, page } = await open();
  await page.clock.install({ time: Date.now() - 15 * 60_000 });
  await page.goto(`${BASE}/`);
  await page.getByLabel('Name your coop').fill('Upgrade barn');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByText('Your first egg is getting cosy.').waitFor();
  await page.clock.fastForward('11:00');
  await page.getByText(/^Say hi to/).waitFor();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.waitForURL(/#\/pet\//);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const saveBefore = await stored(page);
  const before = await cached(page);
  const fontBefore = (await look(page)).font;
  console.log(`old build: ${before.length} cached files, ${old(before).length} of them sheets or the pixel font; body font ${fontBefore}`);
  check(old(before).some((e) => e.path.startsWith('/sprites/')) && old(before).some((e) => /pixelify/i.test(e.path)), 'the old build precaches sprite sheets and the pixel font');
  check(saveBefore !== null && saveBefore.pets.length === 1, `the old build saved a coop with its first pet (${JSON.stringify(saveBefore)})`);
  await context.close();

  // 2. The new build on the same origin: the old worker serves the page, finds the new sw.js and installs it; the
  //    update prompt appears.
  root = newDist;
  served.length = 0;
  ({ context, page } = await open());
  await page.goto(`${BASE}/`);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await page.getByText('A new version of Critter Coop is ready.').waitFor({ timeout: 30_000 });
  check(true, 'the new build installs and the update prompt shows');

  // 3. Update: the new worker takes over and the page reloads.
  await page.getByRole('button', { name: 'Update' }).click();
  await page.waitForLoadState('load');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting === null);
  await page.waitForTimeout(1500);
  const after = await cached(page);
  check(old(after).length === 0, `no cache holds a sprite sheet or the pixel font after the update (${old(after).length} left: ${old(after).map((e) => e.path).join(' ')})`);
  const saveAfter = await stored(page);
  check(JSON.stringify(saveAfter) === JSON.stringify(saveBefore), `the save is the old build's (${JSON.stringify(saveAfter)})`);
  const shown = await look(page);
  check(/^"?Fredoka"?,/.test(shown.font) && shown.fredoka, `the text is set in Fredoka (${shown.font})`);
  check(shown.pixelated.length === 0, `nothing is drawn pixelated (${shown.pixelated.join(' ') || 'none'})`);
  await drew(page, 'after the update');
  console.log(`after the update: ${shown.text}`);

  // 4. Offline: the new build opens from its precache alone, the save and the font with it.
  served.length = 0;
  down = true;
  await context.setOffline(true);
  await page.goto(`${BASE}/`);
  await page.locator('canvas').first().waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  const offline = await look(page);
  // the browser may still try sw.js (and the script it imports) for an update check; that fails and changes nothing
  const asked = served.filter((l) => !/^refused \/(sw|workbox-[\w-]+)\.js$/.test(l));
  check(asked.length === 0, `offline, the page asked the network for nothing (${asked.join(', ') || 'none'}; the worker's own update check: ${served.length - asked.length})`);
  check(/^"?Fredoka"?,/.test(offline.font) && offline.fredoka && offline.pixelated.length === 0, `offline, the game opens soft and in Fredoka: ${offline.text}`);
  check(JSON.stringify(await stored(page)) === JSON.stringify(saveBefore), 'offline, the save is still there');
  await drew(page, 'offline');

  // What the new worker stores.
  const precache = after.filter((e) => /precache/.test(e.cache)).sort((a, b) => a.path.localeCompare(b.path));
  const total = precache.reduce((sum, e) => sum + e.bytes, 0);
  console.log(`\nthe new worker's precache (${precache.length} files, ${total} bytes):`);
  for (const e of precache) console.log(`  ${String(e.bytes).padStart(8)}  ${e.path}`);
  const others = after.filter((e) => !/precache/.test(e.cache));
  if (others.length) console.log(`other caches: ${others.map((e) => `${e.cache} ${e.path} ${e.bytes}`).join(', ')}`);
  await context.close();
} catch (e) {
  failures.push(`the run stopped: ${e.message.split('\n')[0]}`);
  console.error(e);
} finally {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log(problems.length ? `\npage errors and console errors:\n${problems.join('\n')}` : '\nno page errors or console errors');
// An error on either build fails the run: an update that throws on its first load must not pass.
failures.push(...problems);
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
