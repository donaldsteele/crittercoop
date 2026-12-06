// Exports the account kit images. Run with both servers up:
//   npm run dev -- --port 5199            (art pages)
//   npm run build && npm run preview      (the real game, port 4173)
//   npx tsx marketing/accounts/capture.ts
// Screenshots and the GIF come from a fresh browser with the frozen test save restored, so no personal save appears.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const OUT = 'marketing/accounts';
const ART = 'http://localhost:5199/marketing/accounts/art.html';
const GAME = 'http://localhost:4173';

const browser = await chromium.launch();

// 1. Art: profile picture, banner (also the Mastodon header), itch.io cover.
for (const [art, w, h, files] of [
  ['avatar', 400, 400, ['avatar.png']], ['banner', 1500, 500, ['banner.png', 'header.png']], ['cover', 630, 500, ['itch-cover.png']],
] as const) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.goto(`${ART}?art=${art}`);
  await p.waitForSelector('body[data-ready]');
  for (const f of files) await p.locator('#card').screenshot({ path: join(OUT, f) });
  await p.close();
}

// 2. The real game at a phone size, with the frozen test save restored (fictional "Willow barn", 3 pets).
// A fresh context has no save, and headless Chromium has no camera, so "Move a coop here" offers restore from text.
const fixture = JSON.parse(readFileSync('tests/fixtures/save.m9.json', 'utf8')) as { savedAt: number };
const backup = JSON.stringify({ app: 'crittercoop', ...fixture });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.clock.install({ time: fixture.savedAt + 60_000 }); // just after the save, so no pet has gone hungry
await page.goto(GAME);
await page.getByLabel('Name your coop').waitFor();
await page.getByRole('button', { name: 'Move a coop here' }).click();
await page.getByLabel('Backup text').fill(backup);
await page.getByRole('button', { name: 'Restore from text' }).click();
await page.getByRole('alertdialog', { name: 'Confirm restore' }).getByRole('button', { name: 'Continue' }).click();
await page.getByRole('link', { name: 'Coop' }).first().waitFor();

const shot = async (name: string, height?: number): Promise<void> => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, name), ...(height ? { clip: { x: 0, y: 0, width: 390, height } } : {}) });
};
const go = async (p: Page, label: string): Promise<void> => { await p.getByRole('link', { name: label }).first().click(); };

await go(page, 'Coop');
await page.clock.resume();
// The save has a finished trip waiting: its report is a screenshot of its own.
await page.getByRole('button', { name: 'Nice!' }).waitFor();
await shot('screenshot-2-trip.png');
while (await page.getByRole('button', { name: 'Nice!' }).count()) {
  await page.getByRole('button', { name: 'Nice!' }).first().click();
  await page.waitForTimeout(300);
}
await page.evaluate(() => window.scrollTo(0, 0));
await shot('screenshot-1-coop.png');

// GIF frames: the Coop scene running for ~6 s at 12 fps.
const frames = mkdtempSync(join(tmpdir(), 'cc-gif-'));
const scene = page.locator('canvas').first();
for (let i = 0; i < 72; i++) {
  await scene.screenshot({ path: join(frames, `f${String(i).padStart(3, '0')}.png`) });
  await page.waitForTimeout(1000 / 12);
}


// A Kitchen game mid-round.
await go(page, 'Kitchen');
await page.getByRole('link', { name: 'Berry Patch' }).click();
await page.getByRole('button', { name: /^(Start|Play|Go)/ }).first().click().catch(() => undefined);
await page.waitForTimeout(2500);
await shot('screenshot-3-game.png', 350); // the game board only, not the empty space below it

await page.goto(`${GAME}/#/settings`);
await page.getByRole('button', { name: 'Leave pets with the sitter' }).click();
await page.getByRole('button', { name: 'Leave them' }).click();
await go(page, 'Coop');
await page.getByRole('button', { name: "I'm back" }).waitFor();
await shot('screenshot-4-sitter.png');
await browser.close();

// 3. Encode the GIF: a palette pass keeps the pixel colours exact.
const gif = join(OUT, 'gameplay.gif');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '12', '-i', join(frames, 'f%03d.png'),
  '-vf', 'scale=360:-1:flags=neighbor,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none', gif]);
rmSync(frames, { recursive: true });
const mb = statSync(gif).size / 1e6;
if (mb > 3) throw new Error(`gameplay.gif is ${mb.toFixed(1)} MB, over 3 MB`);
console.log(`done; gameplay.gif ${mb.toFixed(2)} MB`);
