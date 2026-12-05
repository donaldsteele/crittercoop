import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import QRCode from 'qrcode';
import { addFrame, assemble, makeFrames } from '../src/store/transfer';
import type { Collect } from '../src/store/transfer';
import { moveScanRegion } from '../src/ui/components/scanRegion';

/**
 * Proves a phone camera can read the move codes: every frame is drawn the way the app draws it (level L, same
 * colours and margin) into a 1280x720 "camera" frame at a given size, slightly blurred on a grey background, and read
 * by the real qr-scanner with the region and downscale the app uses in continuous mode (scanRegion.ts, imported).
 * qr-scanner comes from node_modules, served by route; the worker engine is forced, as on an iPhone (no BarcodeDetector).
 */
const lines = (file: string): string[] => readFileSync(file, 'utf8').split('\n').filter(Boolean);
/** The m9 backup text, read back from the frozen 600-character frames (the specs cannot import backup.ts: it loads JSON). */
async function m9Text(): Promise<string> {
  let state: Collect = null;
  for (const f of lines('tests/fixtures/transfer.m9.txt')) state = addFrame(state, f).state;
  const r = await assemble(state);
  if (!r.ok) throw new Error('fixture does not assemble');
  return r.text;
}
const nFrames = lines('tests/fixtures/transfer-n.m9.txt');

// [blur, QR side as a share of the frame height]. A 1px blur is a hard case (a module is about 4 px at 30%): every
// code reads from 35% up. With half a pixel of blur every code reads down to 20%, the smallest tried.
const CASES: [string, number][] = [
  ['blur(1px)', 0.5],
  ['blur(1px)', 0.4],
  ['blur(1px)', 0.35],
  ['blur(0.5px)', 0.3],
  ['blur(0.5px)', 0.25],
  ['blur(0.5px)', 0.2],
];
// Sizes below what must pass, only reported (see the console line).
const EXTRA: [string, number][] = [['blur(1px)', 0.3], ['blur(1px)', 0.25], ['blur(1px)', 0.2]];
const W = 1280;
const H = 720;

async function qrImages(frames: string[]): Promise<string[]> {
  return Promise.all(
    frames.map((f) =>
      QRCode.toDataURL(f, { errorCorrectionLevel: 'L', margin: 2, scale: 6, color: { dark: '#2a1d2e', light: '#fff4e0' } }),
    ),
  );
}

test.use({ serviceWorkers: 'block' });

for (const [label, getFrames, min] of [
  ['the m9 backup (compressed)', async () => makeFrames(await m9Text(), 'TEST'), 2],
  ['a larger coop (the m9 backup uncompressed, 25 frames)', async () => nFrames, 6],
] as const) {
  test(`every move code of ${label} is read by the real decoder`, async ({ page }) => {
    const frames = await getFrames();
    expect(frames.length).toBeGreaterThanOrEqual(min);
    const images = await qrImages(frames);
    for (const f of frames) expect(f.split(':').slice(6).join(':').length).toBeLessThanOrEqual(300);

    await page.route('**/__qs/*', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop()!;
      await route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`node_modules/qr-scanner/${file}`) });
    });
    await page.goto('/');

    const region = moveScanRegion(W, H);
    const out = await page.evaluate(
      async ({ images, frames, cases, region, W, H }) => {
        // new Function keeps the loader from turning import() into require()
        const mod = (await new Function('u', 'return import(u)')('/__qs/qr-scanner.min.js')) as { default: any };
        const QrScanner = mod.default;
        QrScanner._disableBarcodeDetector = true; // the worker engine, as on an iPhone
        const engine = await QrScanner.createQrEngine();
        const engineName = engine instanceof Worker ? 'worker' : 'BarcodeDetector';
        const imgs = await Promise.all(
          images.map(
            (src) =>
              new Promise<HTMLImageElement>((ok, bad) => {
                const i = new Image();
                i.onload = () => ok(i);
                i.onerror = bad;
                i.src = src;
              }),
          ),
        );
        const results: Record<string, number> = {};
        for (const [blur, size] of cases) {
          let good = 0;
          for (let k = 0; k < imgs.length; k++) {
            const cam = document.createElement('canvas');
            cam.width = W;
            cam.height = H;
            const ctx = cam.getContext('2d')!;
            ctx.fillStyle = '#808080';
            ctx.fillRect(0, 0, W, H);
            ctx.filter = blur;
            ctx.imageSmoothingQuality = 'high'; // a sensor averages; without this the downscale aliases
            const side = Math.round(size * H);
            ctx.drawImage(imgs[k]!, (W - side) / 2, (H - side) / 2, side, side);
            try {
              const r = await QrScanner.scanImage(cam, { scanRegion: region, qrEngine: engine, returnDetailedScanResult: true });
              if (r.data === frames[k]) good++;
            } catch {
              /* not decoded */
            }
          }
          results[`${blur} at ${size * 100}%`] = good;
        }
        engine instanceof Worker && engine.terminate();
        return { engineName, results };
      },
      { images, frames, cases: [...CASES, ...EXTRA], region, W, H },
    );
    console.log(`${label}: engine ${out.engineName}, ${frames.length} frames, decoded ${JSON.stringify(out.results)}`);
    expect(out.engineName).toBe('worker');
    for (const [blur, size] of CASES) expect(out.results[`${blur} at ${size * 100}%`], `${blur} at ${size * 100}%`).toBe(frames.length);
  });
}
