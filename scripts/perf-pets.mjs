// Hitches of the screens that show many pets, eggs or hats, against a `vite preview` of the build (BASE_URL, default
// http://localhost:4173), at 360x740 with the CPU throttled 4x. DPR sets the device pixel ratio (default 1).
//
// The save is made in memory from tests/fixtures/save.m21.json (the file is only read): every timestamp moved to now
// (so the real clock can run: Playwright's fake clock would replace requestAnimationFrame), no sitter, every pet home
// and rested, one more coop pet of each other species (twenty pets), every species met (the Journal shows twenty
// pictures), every hat owned, and a family of five generations' species behind one pet.
//
// Each screen is opened cold: the page is reloaded in the Yard, left there IDLE_MS (default 1500) while the world paints
// ahead in idle time, and then the screen is opened (the Journal's pages, Combine, the hat picker, a spar's first
// frame, Hop's, a pet's page and a postcard). Over the next 1.5 s: `maxMs` the longest frame callback,
// `maxGapMs` the longest gap between frames, `longMs` the longest long task (0 when none, the target), each as
// measured from the tap, and `fillMs` when the last soft canvas on the page first drew a picture (soft canvases' first
// paints are spread over frames, so a long list fills in over a few). `deep` opens straight from a reload (no Yard
// first, no idle time): the Yard, the Journal, and Settings (no pets) as a control; their numbers include the app's
// start. Then `tour` visits every screen in a row without a reload and gives the off-screen canvas memory after each,
// after a GC, in MB, and `pictures` the soft pictures kept after each (pictureCount(), against SOFT_CACHE_MAX), with
// `picturesCold` the count after each cold open. Usage: npm run perf:pets (BASE_URL, DPR and IDLE_MS as above).
//
// `npm run perf:pets -- games` measures instead the first show of every mini-game (soft art, phase 3): the Play screen
// opened cold, then each of the twelve games' Start tapped cold (the Ready card reached first, not measured), and two
// of the two-player games, each with the same four numbers over the 1.5 s after the tap. The target: no frame and no
// long task over 50 ms.
//
// `npm run perf:pets -- scenes` measures the first show of the side-on scenes (soft art, phase 3), each opened cold the
// same way: the pet page, a spar's first frame, a postcard, Hop's and Snack Catch's first frames, and last the sitter's
// Coop with a full coop (the sitter turned on in Settings, then the Coop opened from there). The same target. Without
// DPR it runs twice, at DPR 2 and at DPR 3 (the scenes' pictures are as big as the screen is sharp), and gives both.
//
// `npm run perf:pets -- memory` measures the soft picture cache over a tour of the whole game in one page session (no
// reload, so nothing is let go): an address for every route the router knows (the Journal's tabs, the Kitchen games, the
// duo games and the codes from the frozen fixtures among them; one pal has run away, for the note), then the Meadow, the
// Orchard and the Yard, then each of the eight pet mini-games a moment into a round. After each step it reads
// window.__softPictures() (count and bytes), and gives the peak and the end against SOFT_CACHE_BYTES (48 MiB).
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:4173';
const mode = ['games', 'scenes', 'memory'].includes(process.argv[2]) ? process.argv[2] : 'pets';
const deviceScaleFactor = Number(process.env.DPR ?? 1);
const idleMs = Number(process.env.IDLE_MS ?? 1500);
const viewport = { width: 360, height: 740 };

// The scenes without a DPR: this script again at DPR 2 and at DPR 3, and both results.
if (mode === 'scenes' && process.env.DPR === undefined) {
  const { execFileSync } = await import('node:child_process');
  const runs = {};
  for (const dpr of [2, 3]) {
    const out = execFileSync(process.execPath, [process.argv[1], 'scenes'], { env: { ...process.env, DPR: String(dpr) }, encoding: 'utf8', maxBuffer: 1 << 24 });
    runs[`dpr${dpr}`] = JSON.parse(out);
  }
  const worstMs = Math.max(...Object.values(runs).map((r) => r.worstMs));
  console.log(JSON.stringify({ ...runs, worstMs, under50: worstMs <= 50 }, null, 2));
  process.exit(0);
}
const ROWAN = '7f0c7f0c0001', HUSH = '7ea17ea10002';

// ---------- the save ----------
const fixture = JSON.parse(readFileSync('tests/fixtures/save.m21.json', 'utf8'));
const now0 = Date.now();
const shift = now0 - fixture.savedAt;
const lo = fixture.savedAt - 3 * 365 * 86_400_000, hi = fixture.savedAt + 365 * 86_400_000;
const moved = (v) => (Array.isArray(v) ? v.map(moved) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moved(x)]))
  : typeof v === 'number' && v >= lo && v <= hi ? v + shift : v);
const save = moved(fixture);
const coop = save.coop;
delete coop.sitter;
const petIdOf = (speciesId) => { const h = speciesId.toString(16).padStart(2, '0'); return `a0${h}a0${h}00${h}`; };
const have = new Set(Object.values(coop.pets).map((e) => e.pet.genes.speciesId));
for (let id = 1; id <= 20; id++) {
  if (have.has(id)) continue;
  const e = JSON.parse(JSON.stringify(coop.pets[ROWAN]));
  e.pet = { ...e.pet, id: petIdOf(id), name: `Pal${id}`, seed: 9000 + id, genes: { ...e.pet.genes, speciesId: id, formId: 1, patternId: 0 }, lineage: [] };
  delete e.life.hat;
  e.life.diary = [];
  coop.pets[e.pet.id] = e;
}
for (const e of Object.values(coop.pets)) {
  e.life.needs = { hunger: 100, fun: 100, energy: 100 };
  e.life.place = 'coop';
  e.life.updatedAt = now0;
  e.life.lastCareAt = now0;
  delete e.life.away;
  delete e.life.combinedAt;
  coop.registry[e.pet.id.slice(0, 8)] ??= { shortId: e.pet.id.slice(0, 8), name: e.pet.name, speciesId: e.pet.genes.speciesId, parents: [] };
}
// Pal13 (an Emberfox) comes of a Wyrmlotl and a Rustgriff, theirs of a Griffin, a Red Panda, a Jackalope and a Phoenix.
const ancestor = (shortId, name, speciesId, parents = []) => { coop.registry[shortId] = { shortId, name, speciesId, parents }; return { shortId, name, speciesId }; };
const gp = [ancestor('b0000001', 'Gale', 12), ancestor('b0000002', 'Rusty', 7), ancestor('b0000003', 'Bounce', 11), ancestor('b0000004', 'Blaze', 10)];
const par = [ancestor('b0000005', 'Coil', 14, [gp[0].shortId, gp[1].shortId]), ancestor('b0000006', 'Rivet', 18, [gp[2].shortId, gp[3].shortId])];
coop.pets[petIdOf(13)].pet.lineage = par;
coop.hats = Array.from({ length: 22 }, (_, i) => i + 1);
// The memory tour's note: one pal ran away an hour ago (only in that mode, so the other modes' lists are unchanged).
const runaway = petIdOf(Object.values(coop.pets).map((e) => e.pet.genes.speciesId).find((id) => !have.has(id)));
if (mode === 'memory') coop.pets[runaway].life.ranAwayAt = now0 - 3_600_000;
save.savedAt = now0;
const backup = Buffer.from(JSON.stringify({ app: 'crittercoop', ...save, schema: 2 }));

// ---------- set up: onboard on a fake clock, then restore the save ----------
const browser = await chromium.launch();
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

// ---------- measuring: the real clock, a wrapper on requestAnimationFrame, canvases noted, long tasks listened for ----------
const context = await browser.newContext({ viewport, deviceScaleFactor, timezoneId: 'UTC', storageState: state });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console.error ${m.text()}`); });
page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
await page.addInitScript(() => {
  const now = performance.now.bind(performance);
  const raf = window.requestAnimationFrame.bind(window);
  window.__rafMs = [];
  window.__rafAt = [];
  window.__long = [];
  window.__canvases = [];
  window.__openAt = 0;
  // when each canvas first drew a picture
  window.__drawAt = new WeakMap();
  const blit = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...a) {
    const c = this.canvas;
    if (c && c.isConnected && !window.__drawAt.has(c)) window.__drawAt.set(c, now());
    return blit.apply(this, a);
  };
  window.requestAnimationFrame = (cb) => raf((t) => {
    const s = now();
    window.__rafAt.push(s);
    try { cb(t); } finally { window.__rafMs.push(now() - s); }
  });
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (name, ...rest) {
    const el = make.call(this, name, ...rest);
    if (String(name).toLowerCase() === 'canvas') window.__canvases.push(new WeakRef(el));
    return el;
  };
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  } catch { /* no long task timing */ }
});
await page.goto(`${base}/#/`);
await page.locator('canvas.world-canvas').waitFor();
const cdp = await context.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

const f = (n) => +n.toFixed(1);
const max = (xs) => xs.reduce((m, x) => Math.max(m, x), 0);
const reset = () => page.evaluate(() => {
  window.__rafMs.length = 0; window.__rafAt.length = 0; window.__long.length = 0; window.__openAt = performance.now();
});
const hitch = async () => {
  const { ms, at, long, fill } = await page.evaluate(() => {
    const drawn = [...document.querySelectorAll('canvas.soft-canvas')].map((c) => window.__drawAt.get(c)).filter((t) => t !== undefined);
    const fill = drawn.length > 0 ? Math.max(...drawn) - window.__openAt : 0;
    return { ms: window.__rafMs.slice(), at: window.__rafAt.slice(), long: window.__long.slice(), fill };
  });
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  return { maxMs: f(max(ms)), maxGapMs: f(max(gaps)), longMs: f(max(long)), fillMs: f(Math.max(0, fill)) };
};
const offscreenMB = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  const bytes = await page.evaluate(() => window.__canvases.reduce((sum, r) => { const c = r.deref(); return c && !c.isConnected ? sum + c.width * c.height * 4 : sum; }, 0));
  return f(bytes / 1e6);
};
/** The soft pictures the page keeps (softCache's pictureCount()), or null when the build has no probe. */
const pictures = () => page.evaluate(() => window.__softPictures?.().count ?? null);
const go = (hash) => page.goto(`${base}/${hash}`);
const inYard = () => page.waitForFunction(() => document.querySelector('canvas.world-canvas')?.getAttribute('data-area') === 'yard');
const settle = () => page.waitForTimeout(1500);

/** Each screen: get there (`before`, not measured), then the measured tap or open (`open`). */
const SCREENS = {
  journal: { open: async () => { await go('#/journal'); await page.locator('.journal-grid canvas').first().waitFor(); } },
  recipes: { open: async () => { await go('#/journal/recipes'); await page.locator('.journal-recipes canvas').first().waitFor(); } },
  familyList: { open: async () => { await go('#/journal/family'); await page.locator('.family-list canvas').first().waitFor(); } },
  familyTree: { open: async () => { await go(`#/journal/family/${petIdOf(13).slice(0, 8)}`); await page.locator('.family-tree canvas').first().waitFor(); } },
  combine: { open: async () => { await go(`#/combine/${ROWAN}`); await page.locator('.partners canvas').first().waitFor(); } },
  hats: {
    before: async () => { await go(`#/pet/${ROWAN}`); await page.getByRole('button', { name: 'Change hat' }).waitFor(); await settle(); },
    open: async () => { await page.getByRole('button', { name: 'Change hat' }).click(); await page.getByRole('group', { name: 'Choose a hat' }).waitFor(); },
  },
  sparFight: {
    before: async () => {
      await go(`#/spar/pet/${ROWAN}`);
      await page.getByRole('button', { name: /Practice/ }).click();
      await page.getByRole('button', { name: /Hush/ }).click();
    },
    open: async () => { await page.getByRole('button', { name: 'Start spar' }).click(); await page.getByRole('button', { name: 'Skip' }).waitFor(); },
  },
  hop: {
    before: async () => { await go(`#/play/${HUSH}`); await page.getByRole('button', { name: 'Play Hop' }).click(); await page.getByRole('button', { name: 'Start' }).waitFor(); },
    open: async () => { await page.getByRole('button', { name: 'Start' }).click(); await page.locator('canvas.game-canvas').waitFor(); },
  },
  petPage: { open: async () => { await go(`#/pet/${HUSH}`); await page.locator('canvas.scene').first().waitFor(); } },
  postcard: { open: async () => { await go(`#/pet/${HUSH}/postcard`); await page.locator('main canvas').first().waitFor(); } },
};

/** The mini-games, for the games mode: each reached at its Ready card (`before`), then Start tapped (`open`). */
const start = (ready) => async () => { await page.getByRole('button', { name: 'Start' }).click(); await page.locator(ready).first().waitFor(); };
const playReady = (game) => async () => { await go(`#/play/${HUSH}`); await page.getByRole('button', { name: `Play ${game}`, exact: true }).click(); await page.getByRole('button', { name: 'Start' }).waitFor(); };
const atReady = (hash) => async () => { await go(hash); await page.getByRole('button', { name: 'Start' }).waitFor(); };
const duoReady = (game) => async () => {
  await go(`#/gamenight/play/${game}`);
  for (let n = 0; n < 2; n++) { await page.locator('button.duo-pick').first().click(); await page.waitForTimeout(200); }
  await page.getByRole('button', { name: 'Start' }).waitFor();
};
const GAMES = {
  playScreen: { open: async () => { await go(`#/play/${HUSH}`); await page.locator('.game-icon canvas').first().waitFor(); } },
  snackCatch: { before: playReady('Snack Catch'), open: start('canvas.game-canvas') },
  hop: { before: playReady('Hop'), open: start('canvas.game-canvas') },
  match: { before: playReady('Match'), open: start('.match-grid .card-art canvas') },
  dance: { before: playReady('Dance Off'), open: start('canvas.game-canvas') },
  visitors: { before: playReady('Visitors'), open: start('canvas.game-canvas') },
  copy: { before: playReady('Copy Me'), open: start('canvas.game-canvas') },
  bop: { before: playReady('Burrow Bop'), open: start('.bop-grid canvas') },
  stack: { before: playReady('Rock Stack'), open: start('canvas.game-canvas') },
  berryPatch: { before: atReady('#/kitchen/berry-patch'), open: start('.berry-grid canvas') },
  pond: { before: atReady('#/kitchen/pond'), open: start('.pond-marker canvas') },
  forage: { before: atReady('#/kitchen/forage'), open: start('.forage-grid canvas') },
  stir: { before: atReady('#/kitchen/cook/1'), open: start('.stir-pot canvas') },
  duoMatch: { before: duoReady('match'), open: start('.card-art canvas') },
  duoBop: { before: duoReady('bop'), open: start('.bop-hole canvas') },
};

/** The side-on scenes, for the scenes mode (the sitter's Coop is measured after them: it needs the sitter on). */
const SCENES = {
  petPage: SCREENS.petPage,
  sparFight: SCREENS.sparFight,
  postcard: SCREENS.postcard,
  hop: GAMES.hop,
  snackCatch: GAMES.snackCatch,
};

if (mode === 'scenes') {
  const scenes = { pets: Object.keys(coop.pets).length, idleMs, dpr: deviceScaleFactor, cold: {}, pictures: {} };
  for (const [name, s] of Object.entries(SCENES)) {
    await go('#/');
    await page.reload();
    await inYard();
    await page.waitForTimeout(idleMs);
    if (s.before) await s.before();
    await reset();
    await s.open();
    await settle();
    scenes.cold[name] = await hitch();
    scenes.pictures[name] = await pictures();
  }
  // the sitter's Coop: four pets at home in the Scene, opened from Settings
  await go('#/settings');
  await page.getByRole('button', { name: 'Leave pets with the sitter' }).click();
  await page.getByRole('alertdialog', { name: 'Confirm pet sitter' }).getByRole('button', { name: /Leave|Yes|Continue/ }).first().click();
  await page.getByText('The pet sitter has your pets.').waitFor();
  // (no reload: the save may not be written yet; the sitter's Scene has not been drawn since the last reload)
  await page.waitForTimeout(idleMs);
  await reset();
  await go('#/');
  await page.locator('canvas.scene').first().waitFor();
  await settle();
  scenes.cold.sitterCoop = await hitch();
  scenes.pictures.sitterCoop = await pictures();
  const worst = Object.values(scenes.cold).reduce((m, h) => Math.max(m, h.maxMs, h.longMs), 0);
  scenes.worstMs = worst;
  scenes.under50 = worst <= 50;
  scenes.problems = problems;
  console.log(JSON.stringify(scenes, null, 2));
  await browser.close();
  process.exit(0);
}

if (mode === 'memory') {
  const MiB = (b) => +(b / 1048576).toFixed(1);
  const code = (file, kind) => JSON.parse(readFileSync(`tests/fixtures/${file}`, 'utf8')).find((c) => (c.kind ?? c.payload?.kind) === kind).code;
  const sparCode = JSON.parse(readFileSync('tests/fixtures/spar.m5.json', 'utf8'))[0].codes[0];
  const thanked = (coop.reports ?? []).find((r) => r.friend)?.id ?? coop.reports?.[0]?.id;
  // every route the router knows (src/ui/router.ts) and the other addresses they take
  const ADDRESSES = ['#/', '#/backpack', `#/pet/${ROWAN}`, `#/pet/${HUSH}/diary`, `#/pet/${HUSH}/postcard`, '#/adopt',
    `#/adopt/${code('sharecodes.v1.json', 'copy')}`, `#/share/${HUSH}`, '#/settings', `#/spar/pet/${ROWAN}`, `#/spar/${sparCode}`,
    `#/quest/${ROWAN}`, `#/note/${runaway}`, `#/play/${ROWAN}`, `#/combine/${ROWAN}`, '#/journal', '#/journal/recipes',
    '#/journal/trinkets', '#/journal/family', `#/journal/family/${petIdOf(13).slice(0, 8)}`, '#/journal/titles', '#/kitchen/berry-patch',
    '#/kitchen/pond', '#/kitchen/forage', '#/kitchen/cook/1', '#/move/send', '#/move/receive', '#/gamenight', '#/gamenight/join',
    '#/gamenight/host', '#/gamenight/trophy', `#/join/${code('sharecodes.m12.json', 'entry')}`, `#/trophy/${code('sharecodes.m12.json', 'trophy')}`,
    '#/gamenight/play/match', '#/gamenight/play/copy', '#/gamenight/play/bop', '#/gift', `#/gift/thanks/${thanked}`,
    `#/gift/${code('sharecodes.m14.json', 'gift')}`, `#/team/${code('sharecodes.m14.json', 'team')}`, '#/meadow', '#/kitchen', '#/decorate',
    '#/festival'];
  const PET_GAMES = ['Snack Catch', 'Hop', 'Dance Off', 'Visitors', 'Copy Me', 'Burrow Bop', 'Rock Stack', 'Match'];
  const memory = { pets: Object.keys(coop.pets).length, dpr: deviceScaleFactor, budgetMiB: 48, steps: [], peak: { count: 0, MiB: 0, at: '' } };
  const note = async (at) => {
    const p = await page.evaluate(() => window.__softPictures());
    memory.steps.push({ at, count: p.count, MiB: MiB(p.bytes) });
    if (p.bytes / 1048576 > memory.peak.MiB) memory.peak = { count: p.count, MiB: MiB(p.bytes), at };
  };
  await go('#/');
  await page.reload();
  await inYard();
  await settle();
  for (const hash of ADDRESSES) {
    await go(hash);
    await settle();
    await note(hash);
  }
  for (const [where, key] of [['Go to the Meadow', 'meadow'], ['Go to the Orchard', 'orchard'], ['Go to the Yard', 'yard']]) {
    await go('#/');
    await page.waitForTimeout(400);
    const areaNow = () => page.locator('canvas.world-canvas').getAttribute('data-area');
    // (the world stays in the area the last address left it in, which has no "Go to" for itself)
    if ((await areaNow()) !== key) {
      await page.getByRole('navigation', { name: 'Yard' }).getByRole('button', { name: 'Places', exact: true }).click();
      await page.getByRole('region', { name: 'Places', exact: true }).getByRole('button', { name: where, exact: true }).click();
    }
    await page.waitForFunction((k) => document.querySelector('canvas.world-canvas')?.getAttribute('data-area') === k, key);
    await settle();
    await note(where);
  }
  for (const game of PET_GAMES) {
    // by way of the Yard: the game is a step of the Play screen at the same address, so going there again alone stays in it
    await go('#/');
    await inYard();
    await go(`#/play/${HUSH}`);
    await page.getByRole('button', { name: `Play ${game}`, exact: true }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await settle();
    await note(game);
  }
  memory.end = memory.steps.at(-1);
  memory.underBudget = memory.peak.MiB <= 48;
  memory.problems = problems;
  console.log(JSON.stringify(memory, null, 2));
  await browser.close();
  process.exit(0);
}

if (mode === 'games') {
  const games = { pets: Object.keys(coop.pets).length, idleMs, dpr: deviceScaleFactor, cold: {}, pictures: {} };
  for (const [name, s] of Object.entries(GAMES)) {
    await go('#/');
    await page.reload();
    await inYard();
    await page.waitForTimeout(idleMs);
    if (s.before) await s.before();
    await reset();
    await s.open();
    await settle();
    games.cold[name] = await hitch();
    games.pictures[name] = await pictures();
  }
  const worst = Object.values(games.cold).reduce((m, h) => Math.max(m, h.maxMs, h.longMs), 0);
  games.worstMs = worst;
  games.under50 = worst <= 50;
  games.problems = problems;
  console.log(JSON.stringify(games, null, 2));
  await browser.close();
  process.exit(0);
}

const result = { pets: Object.keys(coop.pets).length, idleMs, cold: {}, deep: {}, tour: {}, picturesCold: {}, pictures: {} };
for (const [name, s] of Object.entries(SCREENS)) {
  await go('#/');
  await page.reload();
  await inYard();
  await page.waitForTimeout(idleMs);
  if (s.before) await s.before();
  await reset();
  await s.open();
  await settle();
  result.cold[name] = await hitch();
  result.picturesCold[name] = await pictures();
}
// Straight from a reload, no Yard and no idle time: the Yard, the Journal, and Settings (no pets) for the app's own start.
for (const [name, hash, ready] of [['yard', '#/', 'canvas.world-canvas'], ['journal', '#/journal', '.journal-grid canvas'], ['settingsControl', '#/settings', 'input[type=file]']]) {
  await go(hash);
  await page.reload();
  await page.locator(ready).first().waitFor({ state: 'attached' });
  await settle();
  result.deep[name] = await hitch();
}
// The tour: every screen in a row, no reload; memory after each.
await go('#/');
await page.reload();
await inYard();
await settle();
result.tour.yard = await offscreenMB();
result.pictures.yard = await pictures();
for (const [name, s] of Object.entries(SCREENS)) {
  if (s.before) await s.before();
  await s.open();
  await settle();
  result.tour[name] = await offscreenMB();
  result.pictures[name] = await pictures();
}
await go('#/');
await inYard();
await settle();
result.tour.yardAgain = await offscreenMB();
result.pictures.yardAgain = await pictures();
result.problems = problems;
console.log(JSON.stringify(result, null, 2));
await browser.close();
