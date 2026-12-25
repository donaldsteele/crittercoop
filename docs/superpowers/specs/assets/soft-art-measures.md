# Soft art: speed and size measures

## Baseline (pixel art, v0.21.0)

Measured on branch `art/soft-p1-world` at commit `ed2153e`, before any app code changed (docs and scripts only).
Machine: AMD Ryzen 7 8845HS w/ Radeon 780M Graphics (headless Chromium via Playwright).

### Frame work (`npm run perf:world`)

`npm run build && npm run preview -- --port 4173`, then `npm run perf:world`. Playwright chromium, 360x740, restore of
`tests/fixtures/backup.m21.json`, CPU throttled 4x over CDP, 10 s per area, wrapper on `requestAnimationFrame` installed with
`addInitScript`. Fields: `meanMs`/`p95Ms` are over every rAF callback (dominated by the cheap frames the 30 fps cap skips);
`workMeanMs`/`workP95Ms` are over callbacks that took 0.3 ms or more (frames that drew); `intervalP95Ms` is the 95th
percentile of the time between successive callbacks (catches compositing cost the callback does not show); `longFrames`
counts intervals over 50 ms. Median of three runs (spread in brackets, max minus min):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms    | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|--------------|---------------|------------|
| Yard    | 1801   | 0.274  | 1.7   | 1.46 (0.035)  | 2.0 (0.1)    | 16.8 (0)      | 0 (0)      |
| Meadow  | 1203   | 0.282  | 1.3   | 1.089 (0.038) | 1.6 (0.1)    | 17.0 (0.1)    | 0 (0)      |
| Orchard | 1201   | 0.278  | 1.3   | 1.095 (0.055) | 1.6 (0.1)    | 17.1 (0.1)    | 0 (0)      |

**The gate** compares `workMeanMs`, `workP95Ms`, `intervalP95Ms` and `longFrames` per area, each allowed a noise margin
equal to the spread seen across these three baseline runs (the bracketed numbers; `longFrames` must not rise above 0).

### Offline download size (`npm run size`)

After `npm run build`: every file under `dist/` matching the service worker's `**/*.{js,css,html,png,woff2,svg}`
(this includes `sw.js` and the workbox runtime).

| bytes   | gzip bytes | files |
|---------|------------|-------|
| 845588  | 371417     | 75    |

Size gate for the phase: at most 10% over 845588 bytes (930146).
