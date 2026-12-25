# Soft art: speed and size measures

## Baseline (pixel art, v0.21.0)

Measured on branch `art/soft-p1-world` at commit `ed2153e`, before any app code changed (docs and scripts only).
Machine: AMD Ryzen 7 8845HS w/ Radeon 780M Graphics (headless Chromium via Playwright).

### Frame work (`npm run perf:world`)

`npm run build && npm run preview -- --port 4173`, then `npm run perf:world`. Playwright chromium, 360x740, restore of
`tests/fixtures/backup.m21.json`, CPU throttled 4x over CDP, 10 s per area. Each number is time spent inside a
`requestAnimationFrame` callback (all callbacks on the page, including the cheap ones the 30 fps cap skips), via a wrapper
installed with `addInitScript`. The wrapper is the same before and after, so compare like with like. Three runs:

| Area    | frames (about) | mean ms (3 runs)    | p95 ms (3 runs) |
|---------|----------------|---------------------|-----------------|
| Yard    | 1800           | 0.276, 0.279, 0.273 | 1.7, 1.7, 1.7   |
| Meadow  | 1200           | 0.274, 0.276, 0.281 | 1.3, 1.3, 1.3   |
| Orchard | 1200           | 0.285, 0.276, 0.273 | 1.3, 1.3, 1.3   |

Run-to-run spread is about 0.01 ms on the mean and none on p95 (the p95 is quantised by the timer's 0.1 ms steps).

### Offline download size (`npm run size`)

After `npm run build`: every file under `dist/` matching the service worker's `**/*.{js,css,html,png,woff2,svg}`
(this includes `sw.js` and the workbox runtime).

| bytes   | gzip bytes | files |
|---------|------------|-------|
| 845588  | 371417     | 75    |

Size gate for the phase: at most 10% over 845588 bytes (930146).
