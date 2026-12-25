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

## Task 2 (soft ground and light)

Measured on branch `art/soft-p1-world` on top of `ab4c9b9` with Task 2's changes (soft ground, light, density canvas),
same machine and method as the baseline: `npm run build`, `npm run preview -- --port 4173`, `npm run perf:world`, three
runs, median (spread in brackets). The script's browser is at device pixel ratio 1, so the soft canvas draws at density 1.

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1801   | 0.102  | 0.7   | 0.667 (0.018) | 1.1 (0)   | 16.8 (0)      | 0 (0)      |
| Meadow  | 1201   | 0.059  | 0.4   | 0.521 (0.044) | 0.9 (0.1) | 17.1 (0)      | 0 (0)      |
| Orchard | 1201   | 0.063  | 0.4   | 0.55 (0.056)  | 1.0 (0.1) | 17.1 (0.1)    | 0 (0)      |

The same run at device pixel ratio 2 (density 2, the phone case; a scratch copy of the script with
`deviceScaleFactor: 2` on the measuring context, not committed):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1804   | 0.145  | 0.9   | 0.801 (0.052) | 1.2 (0)   | 16.8 (0)      | 0 (0)      |
| Meadow  | 1203   | 0.099  | 0.6   | 0.589 (0.015) | 0.9 (0)   | 17.1 (0.1)    | 0 (0)      |
| Orchard | 1203   | 0.1    | 0.6   | 0.583 (0.023) | 0.9 (0)   | 17.1 (0.1)    | 0 (0)      |

Gate: every area is within the baseline on `workMeanMs`, `workP95Ms`, `intervalP95Ms` and `longFrames`, at both
densities (frame work roughly halved: one cached ground picture and one light picture per frame instead of a draw per tile).
**No fallback was needed**; `SOFT_DENSITY_MAX` stays 2 and the light stays a soft-light picture.

Size after `npm run build`: 870072 bytes (gzip 381504, 75 files), +2.9% on the baseline, within the 930146 gate.

### Task 2 fix (no seam at the area's edge; path ends at a gate)

After the fix (the area's grass is the patch alone, large mottles fade at their rims, the terrace and paths stay inside
the fence). Same method; `scripts/perf-world.mjs` now takes `DPR` (default 1) for the measuring page's device pixel
ratio. Median of three runs each (spread in brackets).

`npm run perf:world` (DPR 1, density 1):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1801   | 0.106  | 0.7   | 0.68 (0.027)  | 1.1 (0.1) | 16.8 (0.1)    | 0 (0)      |
| Meadow  | 1201   | 0.055  | 0.3   | 0.521 (0.023) | 0.9 (0)   | 17.0 (0.1)    | 0 (0)      |
| Orchard | 1201   | 0.062  | 0.4   | 0.52 (0.024)  | 0.9 (0)   | 17.1 (0)      | 0 (0)      |

`DPR=2 npm run perf:world` (density 2, the phone case), from the committed script:

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1801   | 0.146  | 0.9   | 0.802 (0.049) | 1.2 (0.2) | 16.8 (0)      | 0 (0)      |
| Meadow  | 1201   | 0.095  | 0.6   | 0.569 (0.037) | 0.9 (0.1) | 17.1 (0.1)    | 0 (0)      |
| Orchard | 1203   | 0.112  | 0.7   | 0.605 (0.022) | 1.0 (0)   | 17.0 (0.1)    | 0 (0)      |

Gate: every area within the baseline at both densities; no fallback needed. Size: 870535 bytes (gzip 381695, 75
files), +3.0% on the baseline, within the 930146 gate.

## Task 3 (soft objects)

Measured on branch `art/soft-p1-world` on top of `f80cbd3` with Task 3's changes (every thing in the world drawn as a
cached soft picture: house, trees, bushes, nest, board, beds, pot, toy box, fruit trees, stall, decor spots, notes, the
"!", bobber and ball). Same machine and method: `npm run build`, `npm run preview -- --port 4173`, then three runs each
of `npm run perf:world` and `DPR=2 npm run perf:world`. Median of three (spread in brackets).

`npm run perf:world` (DPR 1, density 1):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1801   | 0.121  | 0.8   | 0.728 (0.033) | 1.2 (0.1) | 16.8 (0)      | 0 (0)      |
| Meadow  | 1201   | 0.064  | 0.4   | 0.55 (0.073)  | 0.8 (0.1) | 17.1 (0.1)    | 0 (0)      |
| Orchard | 1201   | 0.065  | 0.4   | 0.542 (0.044) | 1.0 (0.1) | 17.1 (0.1)    | 0 (0)      |

`DPR=2 npm run perf:world` (density 2, the phone case):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1801   | 0.16   | 1.0   | 0.855 (0.014) | 1.3 (0)   | 16.8 (0)      | 0 (0)      |
| Meadow  | 1201   | 0.098  | 0.6   | 0.581 (0.026) | 1.0 (0.1) | 17.1 (0)      | 0 (0)      |
| Orchard | 1201   | 0.102  | 0.6   | 0.583 (0.025) | 0.9 (0.1) | 17.1 (0.1)    | 0 (0)      |

Gate: every area within the baseline on `workMeanMs`, `workP95Ms`, `intervalP95Ms` and `longFrames`, at both densities
(Meadow's `intervalP95Ms` of 17.1 is inside the baseline's 17.0 plus its 0.1 spread). Frame work rose a little over
Task 2 (Yard 0.68 to 0.73 ms at DPR 1, 0.80 to 0.86 ms at DPR 2): each thing is one cached blit per frame, the same
count as the sheet frames it replaces, but a larger picture. No fallback needed.

Size after `npm run build`: 888966 bytes (gzip 388331, 75 files), +5.1% on the baseline, within the 930146 gate. The old
sheets (`sprites/world.png`, `sprites/tiles.png`) are still in the download until Task 7 removes them.

## Task 6 (ambient motion)

Measured on branch `art/soft-p1-world` on top of `961605a` with Task 6's changes (crowns and tufts swaying, pond
shimmer, chimney smoke and pot steam, butterflies, falling petals and leaves, snow), motion on. Same machine and method:
`npm run build`, `npm run preview -- --port 4173`, then three runs each of `npm run perf:world` and
`DPR=2 npm run perf:world`. Median of three (spread in brackets). The script runs on the real clock with the fixture's
seasons on (north), so in December every area is in winter: snow falls (about 55 flakes per area, the most sprites of any
season), the Yard's pond is frozen and sparkles, and the chimney smokes.

`npm run perf:world` (DPR 1, density 1):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1801   | 0.203  | 1.2   | 1.079 (0.047) | 1.6 (0.2) | 16.8 (0)      | 0 (0)      |
| Meadow  | 1201   | 0.172  | 0.9   | 0.782 (0.058) | 1.3 (0)   | 17.0 (0.1)    | 0 (0)      |
| Orchard | 1201   | 0.134  | 0.8   | 0.676 (0.027) | 1.1 (0)   | 17.0 (0.1)    | 0 (0)      |

`DPR=2 npm run perf:world` (density 2, the phone case):

| Area    | frames | meanMs | p95Ms | workMeanMs    | workP95Ms | intervalP95Ms | longFrames |
|---------|--------|--------|-------|---------------|-----------|---------------|------------|
| Yard    | 1804   | 0.245  | 1.5   | 1.28 (0.06)   | 1.8 (0.1) | 16.8 (0)      | 0 (0)      |
| Meadow  | 1201   | 0.222  | 1.1   | 0.876 (0.011) | 1.3 (0)   | 17.1 (0)      | 0 (0)      |
| Orchard | 1201   | 0.183  | 0.9   | 0.764 (0.033) | 1.1 (0)   | 17.0 (0.1)    | 0 (0)      |

Gate: every area within the baseline on `workMeanMs`, `workP95Ms`, `intervalP95Ms` and `longFrames`, at both densities
(the Yard at DPR 2, the closest, is 1.28 against 1.46 and 1.8 against 2.0). **Nothing was cut.** Motion adds about
0.3-0.45 ms of frame work over Task 3 (at 4x throttle). Per part, from scratch A/B runs with one part off at a time in the
Yard at DPR 2 (not committed; about 0.03 ms of noise): ponds, smoke, crown sway and tuft sway about 0.08 ms each, snow
about 0.14 ms. Three changes made it fit before these runs: the tufts and the crowns set their shear straight onto the
frame's transform and put it back by hand instead of a save and restore each (the Meadow's 43 tufts in view went from
0.3 ms to about 0.1 ms), the snowflakes are three small cached pictures blitted with an alpha and skip themselves outside
the view, and the pond's glints and ripples sit on open water picked far enough from the shore that they need no clip.
No picture is made per moment: every key is fixed (`snowflake:0` to `2`), and the cached ground and things are never
repainted.

Size after `npm run build`: 927297 bytes (gzip 402946, 75 files), +9.7% on the baseline, within the 930146 gate (the old
sheets are still in the download until Task 7 removes them).

## End of phase 1

The world's five pixel sheets (`tiles`, `world`, `keeper`, `keeper-hair`, `decor`) are removed. Median of 3 runs, 4x CPU
throttle, `npm run preview` on 4173. Percent is against the baseline (Yard 1.46 / 2.0, Meadow 1.089 / 1.6, Orchard
1.095 / 1.6 for workMean / workP95); negative is faster.

`npm run perf:world` (DPR 1):

| Area    | meanMs | p95Ms | workMeanMs (spread) | vs base | workP95Ms (spread) | vs base | intervalP95Ms | longFrames |
|---------|--------|-------|---------------------|---------|--------------------|---------|---------------|------------|
| Yard    | 0.198  | 1.2   | 1.076 (0.019)       | -26%    | 1.7 (0.1)          | -15%    | 16.8          | 0          |
| Meadow  | 0.161  | 0.9   | 0.726 (0.02)        | -33%    | 1.2 (0)            | -25%    | 17.1          | 0          |
| Orchard | 0.129  | 0.7   | 0.664 (0.017)       | -39%    | 1.1 (0.1)          | -31%    | 17.1          | 0          |

`DPR=2 npm run perf:world` (the phone case):

| Area    | meanMs | p95Ms | workMeanMs (spread) | vs base | workP95Ms (spread) | vs base | intervalP95Ms | longFrames |
|---------|--------|-------|---------------------|---------|--------------------|---------|---------------|------------|
| Yard    | 0.243  | 1.5   | 1.236 (0.055)       | -15%    | 1.9 (0.2)          | -5%     | 16.8          | 0          |
| Meadow  | 0.229  | 1.1   | 0.926 (0.033)       | -15%    | 1.4 (0.1)          | -13%    | 17.1          | 0          |
| Orchard | 0.181  | 1.0   | 0.788 (0.073)       | -28%    | 1.2 (0)            | -25%    | 17.0          | 0          |

Gate: PASSES. Every area is at or under the baseline on workMean, workP95 and intervalP95, and there are no long frames,
at both densities.

Size after `npm run build` (`npm run size`): **896146 bytes** (gzip 378713, 70 files), **+5.97%** on the 845588 baseline
(gzip +1.96% on 371417), under the 930146 gate. That is 33,999 bytes of room for phases 2 and 3 (the pet, egg and hat
redraws), 31,151 bytes less than at Task 6, because the old sheets are gone.
