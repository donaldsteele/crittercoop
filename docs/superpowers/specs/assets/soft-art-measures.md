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

## Final review fixes (picture memory, lost contexts, area pre-paint)

`scripts/perf-world.mjs` now also reports the hitches of getting somewhere: `open` (the world's first open: the page
reloaded with the 4x throttle on), each area's `enterMaxMs` (longest frame callback from the tap on Places' "Go to …"
until 1.5 s after the area shows), `enterMaxGapMs` (longest gap between frames over that span, which also catches work
outside frames), `enterLongMs` (longest task the browser reported as long, 0 when none), `season` (the world reopened
after the hemisphere is flipped in Settings, so every picture is new) and `offscreenMB` (memory of off-screen canvases,
backing width × height × 4, after garbage collection; per area and at the end, after the season change). Areas are
measured on the real clock in December (winter, northern hemisphere); motion on. 4x CPU throttle, `npm run preview`
on 4173.

### Before (HEAD `1723393`, the extended script, DPR 2, one run)

| What    | maxMs | maxGapMs | longMs | workMeanMs / workP95Ms | offscreenMB |
|---------|-------|----------|--------|------------------------|-------------|
| open    | 5.1   | 198.8    | 151    |                        |             |
| Yard    |       |          |        | 1.226 / 1.9            | 14.5        |
| Meadow  | 71.1  | 71.9     | 86     | 0.905 / 1.3            | 22.1        |
| Orchard | 54.8  | 55.3     | 69     | 0.776 / 1.1            | 29.7        |
| season  | 1.6   | 122.9    | 109    |                        | 42.6 (end)  |

The first open's paint ran outside an animation frame (in the canvas's mount effect), so its `maxMs` is small and the
cost shows as a 199 ms gap and a 151 ms long task; the same holds for the season change.

### After (median of 3 runs at DPR 2, 2 runs at DPR 1; spread in brackets)

Each area's pictures (ground, things, light) are painted in short steps: the other areas' ahead in idle time after the
world's first frame, and on a cache miss a few steps per frame while the canvas holds its last frame (or the keeper
waits on the gate). The ground paint is 12 layers plus its area's geometry in pieces; the longest step measured at 4x is
15.3 ms (the Yard pond's field), the rest under 11 ms.

`DPR=2 npm run perf:world`:

| What    | maxMs (enterMaxMs) | maxGapMs    | longMs | workMeanMs (spread) | workP95Ms | intervalP95Ms | longFrames | offscreenMB |
|---------|--------------------|-------------|--------|---------------------|-----------|---------------|------------|-------------|
| open    | 22.1 (1.3)         | 65.6 (17)   | 0      |                     |           |               |            |             |
| Yard    |                    |             |        | 1.231 (0.14)        | 1.9 (0)   | 16.8          | 0          | 29.8        |
| Meadow  | 4.1 (0.4)          | 17.4 (0.8)  | 0      | 0.942 (0.035)       | 1.4 (0)   | 17.1          | 0          | 29.9        |
| Orchard | 1.6 (0.2)          | 17.5 (0.1)  | 0      | 0.862 (0.075)       | 1.3 (0.1) | 17.1          | 0          | 29.9        |
| season  | 11.3 (3.2)         | 34.5 (2.3)  | 0      |                     |           |               |            | 47.0 (end)  |

`npm run perf:world` (DPR 1):

| What    | maxMs (enterMaxMs) | maxGapMs    | longMs | workMeanMs (spread) | workP95Ms | intervalP95Ms | longFrames | offscreenMB |
|---------|--------------------|-------------|--------|---------------------|-----------|---------------|------------|-------------|
| open    | 19.8 (1.6)         | 66 (5.4)    | 0      |                     |           |               |            |             |
| Yard    |                    |             |        | 1.031 (0.004)       | 1.6 (0)   | 16.8          | 0          | 7.5         |
| Meadow  | 4.4 (0.8)          | 17.4 (0)    | 0      | 0.768 (0.01)        | 1.3 (0.1) | 17.1          | 0          | 7.5         |
| Orchard | 1.5 (0.4)          | 17.5 (0.1)  | 0      | 0.694 (0.007)       | 1.1 (0)   | 17.0          | 0          | 7.5         |
| season  | 8.5 (0.3)          | 17.9 (0.7)  | 0      |                     |           |               |            | 13.6 (end)  |

Entering an area: 71 / 55 ms before, 4.1 / 1.6 ms after (target under 50 ms: met, no long task). The first open and
the season change no longer have a long task either (longest frame 22 ms and 11 ms at DPR 2). The open's largest gap
between frames (66 ms) is the app starting up over several tasks, none of them long. Gate: PASSES at both densities
(workMean, workP95, intervalP95 and longFrames at or under the baseline). Off-screen memory is higher from the Yard on
(29.8 MB against 14.5) because the other two areas are painted ahead; the cache holds at most `SOFT_CACHE_BYTES`
(48 MiB at density 2). After 40 window sizes in a row (DPR 2) it went from 29.8 MB to 32.2 MB (the review measured
243 MB): only one light picture is kept.

Size after `npm run build` (`npm run size`): **902025 bytes** (gzip 381685, 70 files), +6.67% on the baseline, under
the 930146 gate.

### Density 3 (measured, not adopted)

`SOFT_DENSITY_MAX = 3` (and so `SOFT_CACHE_BYTES` 108 MiB), `DPR=3 npm run perf:world`, median of 3 runs. For
comparison, the shipped cap of 2 at the same DPR 3:

| Area    | cap 3: workMeanMs / workP95Ms | intervalP95Ms | longFrames | enterMaxMs | cap 2 at DPR 3: workMean / workP95 | intervalP95Ms |
|---------|-------------------------------|---------------|------------|------------|------------------------------------|---------------|
| Yard    | 1.267 / 1.9                   | 23.5          | 0          |            | 1.241 / 1.8                        | 16.8          |
| Meadow  | 1.05 / 1.6                    | 30.7          | 0          | 4.8        | 0.902 / 1.3                        | 17.0          |
| Orchard | 0.996 / 1.5                   | 30.3          | 0          | 1.9        | 0.828 / 1.2                        | 17.1          |

At cap 3: off-screen memory 67.1 MB in the Yard, 67.3 MB after all three areas, 104.9 MB at the end (after the season
change); the first open has a 73 ms long task and the season change a 54 ms one; frames per 10 s drop by about a
quarter (Meadow 865 against 1201).

Rule: adopt only if the speed gate passes, `enterMaxMs` stays under 50 ms and memory after all three areas stays under
96 MB. `enterMaxMs` (4.8 / 1.9) and memory after three areas (67.3 MB) hold, and frame work is within the baseline, but
**the speed gate fails on `intervalP95Ms`** (23.5-30.7 ms against 16.8-17.1): the browser no longer keeps up with the
display at a 3x canvas, which the frame callback does not show. The cap stays 2. (After a season change the
total would also be over 96 MB: 104.9 MB.)

Pixel-art pets, eggs and hats at DPR above the cap: they are drawn crisp into the 2x canvas, which the browser then
scales up smoothly (before this branch the world canvas was scaled nearest-neighbour). Keeping them crisp would need
the world canvas backed at the device ratio. A scratch run with the canvas at 3x and the soft pictures still at 2x
(DPR 3, 2 runs) was far worse than either: intervalP95Ms 65-72 ms and about 150 long frames per area (the scaled blits
every frame). Drawing the pets on a separate pixelated layer would lose their depth order with trees, bushes and the
house. Neither is cheap; phase 2 redraws pets, eggs and hats as soft art.

## Phase 2, task 1 (the pet kit and the fox)

The soft pet kit (`src/render/soft/softPet.ts`) and the first species, the fox (`pets/fox.ts`, 172 lines). Every other
species still draws from its sheets. Median of 3 runs, spread in brackets.

`DPR=2 npm run perf:world`:

| What    | maxMs (enterMaxMs) | maxGapMs    | longMs | workMeanMs (spread) | workP95Ms | intervalP95Ms | longFrames | offscreenMB |
|---------|--------------------|-------------|--------|---------------------|-----------|---------------|------------|-------------|
| open    | 21.7 (7.6)         | 63.3 (3.8)  | 0      |                     |           |               |            |             |
| Yard    |                    |             |        | 1.178 (0.066)       | 1.8 (0.1) | 16.8          | 0          | 29.8        |
| Meadow  | 4.2 (0.3)          | 19.5 (4.6)  | 0      | 0.93 (0.034)        | 1.4 (0.1) | 17.1          | 0          | 29.9        |
| Orchard | 1.5 (0.4)          | 17.5 (0.1)  | 0      | 0.831 (0.015)       | 1.2 (0)   | 17.1          | 0          | 29.9        |
| season  | 11.8 (1.2)         | 34.4 (1.2)  | 0      |                     |           |               |            | 47.0 (end)  |

`npm run perf:world` (DPR 1):

| What    | maxMs (enterMaxMs) | maxGapMs    | longMs | workMeanMs (spread) | workP95Ms | intervalP95Ms | longFrames | offscreenMB |
|---------|--------------------|-------------|--------|---------------------|-----------|---------------|------------|-------------|
| open    | 18.2 (1)           | 65.5 (20)   | 0      |                     |           |               |            |             |
| Yard    |                    |             |        | 1.028 (0.051)       | 1.6 (0.2) | 16.8          | 0          | 7.5         |
| Meadow  | 3.5 (0.4)          | 17.4 (0)    | 0      | 0.753 (0.01)        | 1.2 (0)   | 17.1          | 0          | 7.5         |
| Orchard | 1.5 (0.3)          | 17.5 (0.1)  | 0      | 0.671 (0.041)       | 1.1 (0.1) | 17.0          | 0          | 7.5         |
| season  | 8.3 (0.4)          | 17.5 (0.2)  | 0      |                     |           |               |            | 13.6 (end)  |

Gate: PASSES at both densities (work mean and p95 at or under the baseline, intervalP95Ms within the spread, no long
frames, every `enterMaxMs` under 50 ms). The perf fixture's two pets are owls, which still draw from sheets, so these
runs check the wiring, not the fox. A scratch copy of the fixture with both owls made foxes (not committed;
`tests/fixtures/` is unchanged), DPR 2, median of 3: Yard work 1.259 / 1.9 ms, intervalP95Ms 16.8, no long frames;
Meadow enterMaxMs 4.3, Orchard 1.6; off-screen memory in the Yard 29.9 MB (+0.09 MB for the fox pictures).

Size after `npm run build` (`npm run size`): **914114 bytes** (gzip 386681, 70 files), +12089 on phase 1's 902025.
The fox minifies to 4444 bytes (2118 gzip), the kit to 8011 (3498 gzip). Twenty species at the fox's size and the kit
come to about 97 KB, under the 112 KB of sheets Task 9 removes; the phase must end at or under 902025.

After the review fixes (the kit split from the draw path, wing, beak and the shared face table added, the adult's
margin 2 layout px): **914556 bytes** (gzip 386902, 70 files). The fox minifies to 4367 bytes (2084 gzip), the kit to
7718 (3307 gzip), the draw path to 1947 (1032 gzip): twenty species at the fox's size and both come to about 97 KB.

## End of phase 2

Task 9 removes the old pixel path for pets, eggs and hats: the 51 pet, egg and hat sheets leave `public/sprites/` (111,863
bytes; `arena`, `expedition`, `games`, `overlays` and `spar` stay for phase 3), `preloadSprites` loads only those phase 3
sheets, and the old text grids move to `art/old/` for the dev gallery alone. Median of 3 runs, 4x CPU throttle,
`npm run preview -- --port 4191` (4173 was held by another preview). Percent is against the baseline (workMean / workP95:
Yard 1.46 / 2.0, Meadow 1.089 / 1.6, Orchard 1.095 / 1.6), then workMean against the end of phase 1 (its final review fixes:
DPR 1 1.031 / 0.768 / 0.694, DPR 2 1.231 / 0.942 / 0.862); negative is faster. The perf fixture's two pets are soft owls now.

`npm run perf:world` (DPR 1):

| What    | maxMs (enterMaxMs) | maxGapMs   | longMs | workMeanMs (spread) | vs base | vs phase 1 | workP95Ms (spread) | vs base | intervalP95Ms (spread) | longFrames | offscreenMB |
|---------|--------------------|------------|--------|---------------------|---------|------------|--------------------|---------|------------------------|------------|-------------|
| open    | 12.4 (1.3)         | 48.9 (10.3)| 0      |                     |         |            |                    |         |                        |            |             |
| Yard    |                    |            |        | 1.066 (0.036)       | -27%    | +3%        | 1.7 (0.1)          | -15%    | 16.8 (0)               | 0          | 7.5         |
| Meadow  | 4.2 (0.6)          | 17.5 (0.3) | 0      | 0.734 (0.038)       | -33%    | -4%        | 1.1 (0.1)          | -31%    | 17.1 (0.1)             | 0          | 7.5         |
| Orchard | 1.6 (0.1)          | 17.4 (0.1) | 0      | 0.68 (0.025)        | -38%    | -2%        | 1.1 (0.1)          | -31%    | 17.0 (0.1)             | 0          | 7.5         |
| season  | 8.6 (1.3)          | 21.3 (2.4) | 0      |                     |         |            |                    |         |                        |            | 13.6 (end)  |

`DPR=2 npm run perf:world` (the phone case):

| What    | maxMs (enterMaxMs) | maxGapMs   | longMs | workMeanMs (spread) | vs base | vs phase 1 | workP95Ms (spread) | vs base | intervalP95Ms (spread) | longFrames | offscreenMB |
|---------|--------------------|------------|--------|---------------------|---------|------------|--------------------|---------|------------------------|------------|-------------|
| open    | 17.0 (1)           | 47.6 (0.2) | 0      |                     |         |            |                    |         |                        |            |             |
| Yard    |                    |            |        | 1.252 (0.084)       | -14%    | +2%        | 1.9 (0.1)          | -5%     | 16.8 (0)               | 0          | 30.0        |
| Meadow  | 4.8 (1.4)          | 17.4 (0.8) | 0      | 0.895 (0.049)       | -18%    | -5%        | 1.3 (0.1)          | -19%    | 17.1 (0)               | 0          | 30.0        |
| Orchard | 1.6 (0.6)          | 17.3 (0.1) | 0      | 0.814 (0.017)       | -26%    | -6%        | 1.2 (0.1)          | -25%    | 17.0 (0.1)             | 0          | 30.0        |
| season  | 8.7 (1.9)          | 30.5 (0.2) | 0      |                     |         |            |                    |         |                        |            | 47.1 (end)  |

Gate: PASSES at both densities. Every area is under the baseline on workMean and workP95, intervalP95 is at the baseline
(16.8 / 17.1 / 17.0 within its 0.1 spread), no long frames in any of the six runs, every `enterMaxMs` under 50 ms (4.8 at
most) and no long task on the open, an area's entry or the season change. Frame work is within a few percent of the end of
phase 1 either way (the Yard +2-3%, the other areas 2-6% faster).

### Pets first shown (new measure)

A scratch script (`.superpowers/art-stills/phase-2/perf-show.mjs`, not committed), 360x740, 4x CPU throttle, the real
clock. Its save is a copy of `tests/fixtures/save.m21.json` (the fixture is unchanged) with every timestamp moved to now,
no sitter, every pet home and rested, every species in the registry (the Journal shows twenty species pictures) and
seventeen more coop pets, one of each other species: twenty pets in all. Each step resets the counters, opens the screen
and waits 1.5 s: `maxMs` is the longest frame callback, `maxGapMs` the longest gap between frames, `longMs` the longest
long task, `offscreenMB` off-screen canvas memory after a GC (each after the step, in order). Median of 3 runs (spread in
brackets); the last column is v0.21.0 (pixel art, built in a scratch worktree) at DPR 2, one run, same save.

| Step (in order)             | DPR 2 maxMs | maxGapMs    | longMs | offscreenMB | DPR 1 maxMs | longMs | offscreenMB | v0.21.0 DPR 2 maxMs / longMs |
|-----------------------------|-------------|-------------|--------|-------------|-------------|--------|-------------|------------------------------|
| Yard, first open (a reload) | 25.0 (2.1)  | 47.6 (12.5) | 0      | 29.1        | 19.0 (0.4)  | 0      | 7.3         | 4.4 / 0                      |
| Pets list (the Pets panel)  | 5.2 (0.3)   | 29.5 (8.5)  | 0      | 29.1        | 4.2 (0.6)   | 0      | 7.3         | 5.0 / 0                      |
| Journal, first open         | 0.8 (0.1)   | 18.0 (1.3)  | **94** | 30.5        | 0.9 (0.1)   | **81** | 7.6         | 0.7 / 0                      |
| Journal, second open        | 0.8 (0.1)   | 17.2 (0.3)  | 0      | 30.5        | 0.8 (0.1)   | 0      | 7.6         | 0.8 / 0                      |
| Spar fight (Start spar)     | 1.2 (0.1)   | 29.4 (3)    | 0      | 30.8        | 1.1 (0.1)   | 0      | 7.7         | 1.6 / 0                      |
| Spar result (Skip)          | 0.9 (0.5)   | 20.2 (1.5)  | 0      | 31.0        | 0.7 (0.2)   | 0      | 7.8         | 0.6 / 0                      |
| Hop (Start)                 | 4.5 (0.4)   | 24.4 (1.9)  | 0      | 31.2        | 3.3 (0.4)   | 0      | 7.8         | 1.2 / 0                      |
| Dance Off (Start)           | 4.8 (0.5)   | 18.8 (0.9)  | 0      | 31.3        | 3.3 (0.4)   | 0      | 7.9         | 0.8 / 0                      |
| Yard again                  | 2.5 (1.6)   | 20.1 (0.6)  | 0      | 31.3        | 2.3 (0.8)   | 0      | 7.9         | 2.4 / 0                      |

Gate (Hop and a spar fight first showing their pets, longest frame under 50 ms): **PASSES**. Hop 4.5 ms and the spar
fight 1.2 ms at DPR 2, no long task, nor for the spar result or Dance Off. With the fixture's three pets instead of twenty
the numbers are the same (Hop 4.4, spar fight 1.3 ms, DPR 2).

**Not gated, a phase 2 cost:** the Journal's first open has one long task of about 94 ms at DPR 2 (81 ms at DPR 1), where
v0.21.0 had none. It is the first paint of its twenty soft species pictures (and silhouettes): a second open, with them
kept, has none, and the build before Task 9 measures the same (95 ms, 3 runs), so it comes from the soft pets of tasks 1-8,
not from removing the sheets. It would go with idle pre-paint of the Journal's pictures or a few cells painted per frame;
not done here.

Memory: off-screen canvases grow from 29.1 MB after the Yard to 31.3 MB after the Pets list, the Journal, a spar and two
mini-games (7.3 to 7.9 MB at DPR 1), well under `SOFT_CACHE_BYTES` (48 MiB, 50.3 MB); back in the Yard nothing is
repainted (longest frame 2.5 ms, no long task), so the cache did not thrash.

### Size

`npm run size` after `npm run build`: **878194 bytes** (gzip 315520, 19 files), down 124,774 from 1,002,968 before Task 9
(70 files), **23,831 under the phase's 902,025 cap** and +3.86% on the 845588 baseline (gzip -15.0% on 371417). The
precache lists 22 entries; `dist/sprites/` holds only `arena`, `expedition`, `games`, `overlays` and `spar`.

Raw minified bytes per module before and after Task 9 (a scratch build splitting each module into its own chunk, not
committed):

| Module                       | before | after | change                                                        |
|------------------------------|--------|-------|---------------------------------------------------------------|
| pet, egg and hat sheets (PNG)| 111863 | 0     | removed                                                       |
| `data/hatAnchors`            | 4085   | 0     | moved to `art/old/` (dev gallery only)                        |
| `render/artPending`          | 29     | 0     | removed                                                       |
| `render/petRenderer`         | 5116   | 2565  | the sheet path, `paintFrame`, `ADULT_ART`, `EGG_ART` removed  |
| `render/hats`                | 1224   | 198   | the pixel hat cells and their loading removed                 |
| `render/sprites`             | 1185   | 67    | sheet loading and `maskPixels` removed                        |
| `render/recolor`             | 706    | 117   | only `colorsFor` left                                         |
| `render/overlays`            | 367    | 328   |                                                               |
| `render/soft/softCache`      | 2402   | 2363  |                                                               |
| `softEgg` / `softHats` / `softPetDraw` | 6735 / 14281 / 1946 | 6745 / 14304 / 1970 | `drawBox` takes an options object |
| the twenty species (`soft/pets/*`) | 63360 | 63360 | unchanged (fox 4151, emberfox 4348, slime 2092)            |

The soft pets in all: twenty species 63,360 bytes (gzip 33,349) and the kit, draw path, eggs, hats and species index 41,132
(gzip 17,528), 104,492 bytes in place of 111,863 bytes of sheets.

### Service worker and boot

An upgrade from the build before Task 9 (which precached 56 sprite sheets) to this one, on one origin with a persistent
profile (scratch script `.superpowers/art-stills/phase-2/sw-upgrade.mjs`): the new worker installs and waits with no failed
request, "Update" hands over, the precache then holds only the five phase 3 sheets (51 dropped), and the app opens offline
from it. Booting the build and walking the Yard, the Pets list, pet pages, the hat picker, the Journal, the family tree,
share links, a postcard, a spar and three mini-games at DPR 2 (the Yard, a pet page and the Journal at DPR 3 too): no
console error or warning, no failed request and no 404.

### Task 9 fix: pet lists first shown (`npm run perf:pets`)

The Task 9 review found the Journal's long task was not alone: every screen that opens with a list of soft stills made
all their pictures in one task. The first-show measure is now in the repo as `scripts/perf-pets.mjs` (`npm run
perf:pets`; `BASE_URL`, `DPR`, `IDLE_MS`), and wider than the scratch one: the same twenty-pet save (built in memory from
`tests/fixtures/save.m21.json`, the file only read) with every hat owned and a five-generation family behind one pet.
Each screen is opened cold: a reload in the Yard, 1.5 s there, then the screen. `maxMs`, `maxGapMs` and `longMs` are as
above, measured from the tap over 1.5 s; `fillMs` is when the last soft canvas on the page first drew. `deep` opens
straight from a reload (no Yard first, no idle time), its numbers including the app's start; `tour` visits every screen
in a row and gives the off-screen canvas memory after each, after a GC.

The fix (`src/ui/components/firstPaint.ts`): soft canvases' first paints share 10 ms of each animation frame. Past it,
the rest stay blank and paint in the next frames, in page order; a first paint over the whole budget still goes, alone.
A canvas once shown is never held again (its later paints are not counted), pixel canvases never wait, and a screen
opened again, its pictures kept, paints whole at once. Idle pre-paint was not used: it cannot help a deep link or a quick
tap, and it would need each list's CSS sizes known ahead in code.

Before is HEAD `7f530c2` (two runs, the longest task of each); after is the fix, median of 3 (spread in brackets).
360x740, 4x CPU throttle, `npm run preview -- --port 4191` (4173 was held by another preview).

| Screen (cold)              | DPR 2 before longMs | DPR 2 after longMs | maxMs       | maxGapMs    | fillMs        | DPR 1 before longMs | DPR 1 after longMs | maxMs      | fillMs        |
|----------------------------|---------------------|--------------------|-------------|-------------|---------------|---------------------|--------------------|------------|---------------|
| Journal, species           | **97 / 94**         | 0                  | 7.7 (1.6)   | 25.8 (1.9)  | 160.9 (7.5)   | **84 / 78**         | 0                  | 5.5 (0.6)  | 140.2 (6.8)   |
| Journal, recipes           | 0 / 0               | 0                  | 3.6 (1.9)   | 17.4 (7.5)  | 65.5 (3.1)    | 0 / 0               | 0                  | 2.7 (0.8)  | 50.8 (20.8)   |
| Journal, family list       | **83 / 84**         | 0                  | 5.7 (0.5)   | 17.2 (41.2) | 148.8 (16.4)  | **74 / 74**         | 0                  | 3.8 (1)    | 131.3 (23.7)  |
| Family tree                | 0 / 0               | 0                  | 4.3 (1.8)   | 31.7 (3.5)  | 34 (5)        | 0 / 0               | 0                  | 3.7 (0.5)  | 54 (26.1)     |
| Combine, pick a partner    | **75 / 74**         | 0                  | 5 (0.9)     | 28.2 (37.6) | 134.6 (24.3)  | **62 / 61**         | 0                  | 3.9 (0.2)  | 110.4 (17.9)  |
| Hat picker                 | **51 / 53**         | 0                  | 1.9 (0.4)   | 47.2 (3.7)  | 103.5 (12.9)  | 0 / 0               | 0                  | 1.3 (0.1)  | 77.9 (5.4)    |
| Spar fight (Start spar)    | 0 / 0               | 0                  | 1.4 (0.6)   | 25 (1.2)    | 69.4 (3.9)    | 0 / 0               | 0                  | 1.4 (2)    | 73.4 (2.5)    |
| Hop (Start)                | 0 / 0               | 0                  | 4.4 (0.3)   | 22.1 (2.2)  | 39.4 (1.8)    | 0 / 0               | 0                  | 3.6 (0.7)  | 39.7 (4.3)    |
| deep: the Journal          | **85 / 85**         | 0                  | 5.6 (0.3)   | 61.6 (2.5)  | 239.3 (10.9)  | **73 / 75**         | 0                  | 4.4 (0.2)  | 210.2 (10.1)  |
| deep: the Yard             | 0 (25.0 maxMs)      | 0                  | 24.8 (0.1)  | 53 (8.7)    | 249.1 (12.8)  | 0 (19.0 maxMs)      | 0                  | 18.6 (1.2) | 200.6 (10.3)  |
| deep: Settings (control)   | 0 / 0               | 0                  | 0.4 (0.5)   | 41.6 (1.3)  | 67.2 (6.1)    | 0 / 0               | 0                  | 0.8 (0.4)  | 64.3 (4.8)    |

Target (no long task over 50 ms on a first open): **MET** on every screen at both densities, cold and from a deep link.
The deep Yard's before is the scratch measure above (25.0 ms longest frame at DPR 2, 19.0 at DPR 1): the fix adds no pet
warm-up and the Yard's first open is unchanged at 24.8 ms (18.6 at DPR 1; v0.21.0 4.4). One earlier run of the fix (of
six) had a 68 ms task during the app's start on the deep Yard, as HEAD has had; the three runs here had none. A frame gap
of 50-65 ms shows now and then, before the fix as after (HEAD: recipes 58, family tree 61, hats 60), with no long task:
the screen change's own style and layout split over two tasks, not pictures.

What the eye sees: the list lays out at once (nothing moves as it fills), each still's box shows its tile until its pet
paints, and the pets appear in page order over the first 2-15 frames at 4x throttle (65-240 ms; unthrottled about a
quarter of that). No canvas is drawn and then cleared, so nothing flickers, and reduced motion changes nothing (the
canvases' frame loop runs either way). A Journal opened before any idle time (a deep link or a quick tap) behaves the
same: no long task, the stills fill within 240 ms at DPR 2.

Memory (`tour`, after a GC): off-screen canvases 29.1 MB after the Yard to 33.6 MB after every screen above at DPR 2
(7.3 to 8.4 MB at DPR 1), the same as before the fix (33.7 / 8.4), well under `SOFT_CACHE_BYTES` (48 MiB, 50.3 MB).

`npm run perf:world` after the fix, median of 3 (spread), same server, percent against the baseline and the end of
phase 1 as above:

| What    | DPR 1 maxMs (enterMaxMs) | workMeanMs (spread) | vs base | vs phase 1 | workP95Ms | longFrames | DPR 2 maxMs (enterMaxMs) | workMeanMs (spread) | vs base | vs phase 1 | workP95Ms | longFrames |
|---------|--------------------------|---------------------|---------|------------|-----------|------------|--------------------------|---------------------|---------|------------|-----------|------------|
| open    | 14.2 (1.9)               |                     |         |            |           |            | 16.7 (1.9)               |                     |         |            |           |            |
| Yard    |                          | 1.027 (0.103)       | -30%    | 0%         | 1.7 (0.1) | 0          |                          | 1.29 (0.045)        | -12%    | +5%        | 1.8 (0.1) | 0          |
| Meadow  | 3.8 (0.5)                | 0.735 (0.025)       | -33%    | -4%        | 1.1 (0.1) | 0          | 3.8 (0.4)                | 0.911 (0.059)       | -16%    | -3%        | 1.4 (0.1) | 0          |
| Orchard | 1.4 (0.3)                | 0.657 (0.079)       | -40%    | -5%        | 1.1 (0.2) | 0          | 1.6 (0.1)                | 0.798 (0.092)       | -27%    | -7%        | 1.2 (0.1) | 0          |
| season  | 8.8 (0.9)                |                     |         |            |           |            | 9.1 (1.4)                |                     |         |            |           |            |

Gate: **PASSES** at both densities (under the baseline on workMean and workP95, no long frame or long task in any of the
six runs, `enterMaxMs` 3.8 at most). Off-screen memory as before: 7.5 MB in the areas at DPR 1, 30.0 at DPR 2, 47.1 after
the season change.

Size after the fix: **879116 bytes** (gzip 316014, 19 files), +922 on 878,194 (StillCanvas, the first-paint budget and
the room helpers), **22,909 under the 902,025 cap**.

## Phase 3, task 4 (the font)

Fredoka (SIL Open Font License 1.1, `@fontsource/fredoka` 6.0.0) at weights 400 and 700 replaces Pixelify Sans. `npm run
font` (`scripts/build-font.mjs`) subsets the package's latin files to Basic Latin and every other character in the
game's own text: 109 characters in `src/assets/fonts/charset.txt`, 103 of them in Fredoka (the four arrows, ∞ and ♥ are
not, and show in the fallback font).

| File                | bytes  | from (package's latin file) |
|---------------------|--------|-----------------------------|
| `fredoka-400.woff2` | 10,428 | 15,704                      |
| `fredoka-700.woff2` | 10,328 | 15,440                      |
| both                | 20,756 | Pixelify Sans' two files were 15,596 (7,692 + 7,904) |

Size after `npm run build` (`npm run size`): **901919 bytes** (gzip 320465, 14 files), +5,288 on Task 3's 896,631 (gzip
+5,188 on 315,277): the two font files are 5,160 bytes bigger than Pixelify Sans' (woff2 does not gzip further), and
the other 128 are the CSS (the `@font-face` rules, the Big text layout fixes) and the postcard's new frame. **28,227
under the 930,146 gate.**

Fix round (Latin-1, licence): the subset kept U+00A1–00FF too (202 characters; Fredoka lacks U+00AD, the arrows, ∞ and ♥): `fredoka-400.woff2` 14,656 bytes, `fredoka-700.woff2` 14,376 (29,032 together, +8,276), and the licence ships as `dist/assets/fredoka-OFL.txt` (4,388). Size after the fix: **914132 bytes** (gzip 330298, 14 files), +8,276 on 905,856 (the font files), **16,014 under the 930,146 gate**. The Latin-1 range was taken back out in Task 6's fix round (below), its 8,276 bytes spent on full-size app icons; the licence stays.

## Phase 3, task 5 (the menus)

Buttons, panels, cards, banners, toasts, inputs, pills, meters, tabs and both bars are rounded and softly shaded in
`theme.css` (the notched corners' `clip-path` is gone; focus rings are drawn outside the control, 3 px deep plum). The
Bond hearts, whose ♥ is not in Fredoka, are the soft heart and the empty heart, each drawn once into a picture.

Size after `npm run build` (`npm run size`): **918268 bytes** (gzip 331290, 14 files), +4,136 on 914,132 (gzip +993 on
330,297), measured on a clean build of `ee718ce` (the font follow-up, which had grown the two font files by 8,276
bytes since Task 4's entry). The CSS is 3,693 bytes of it (the shadow lists and corner radii on about a hundred rules,
two rounded-tile SVGs) and the hearts' picture code the other 443. **11,878 under the 930,146 gate.**

Fix round 1 (`404a87e`): **918976 bytes** (gzip 331428, 14 files), +708 on Task 5's 918,268 (gzip +138), measured on a
clean worktree build of `7c240c1` plus the fix. **11,170 under the 930,146 gate.**

`npm run perf:pets` (DPR 1): no long task in any cold or deep open (`longMs` 0 throughout, `problems` empty); the pet
page's longest frame 7.3 ms, the Yard's from a reload 17.8 ms. `npm run perf:world`: no long frame or long task at DPR 1
or 2; Yard `workMeanMs` 0.998 (DPR 1) and 1.21 (DPR 2), `enterMaxMs` 3.7 at most, off-screen memory 7.5 and 30.0 MB in
the areas, 13.6 and 47.1 after the season change.

## Phase 3, task 6 (the app icon)

The app icon is the soft red fox (adult, `idle0`, form 1) drawn by the game's own `drawSoftPet`, made by `npm run
icons` (`scripts/build-icons.mjs`, which replaces `scripts/build-sprites.mjs`; the old icon grid is kept in
`art/old/icon.txt`). Drawn soft at full size and full colour (40 colours and a smooth cream-to-butter ground) the four
icons came to 33,422 bytes, past what the budget for them allowed (the old total plus 4,000). So each is quantised to 16
colours (4-bit indexed PNGs: the ground and 15 for the fox, by k-means weighted toward the rare colours), the fox's edge
on the ground is crisp (its soft shadow goes with it), the ground is flat cream (a gradient shows as bands in 16 colours,
and drawn smooth costs about 2 KB more), and the two 512 px icons are drawn at 256 and each pixel doubled (they are shown
scaled down on phones; the 192 and Apple's 180 are drawn at full size).

| File                    | pixel art | soft   |
|-------------------------|-----------|--------|
| `icon-192.png`          | 1,178     | 2,385  |
| `icon-512.png`          | 2,651     | 3,399  |
| `icon-maskable-512.png` | 2,646     | 2,641  |
| `apple-touch-icon.png`  | 1,136     | 2,063  |
| all four                | 7,611     | 10,488 (+2,877) |

This task's own cost, measured on a clean worktree of Task 5's `7c240c1` with only this task's changes: 918,268 to
920,841 bytes, **+2,573** (gzip 331,290 to 337,957, +6,667: the old flat icons gzipped to a fraction of their size, the
indexed ones hardly at all). The icons are +2,877 of it; the code is 304 bytes smaller (the crisp-canvas path and the
smoothing switches are gone). Size after `npm run build` (`npm run size`) with the menu review fixes (`404a87e`) in
too: **921549 bytes** (gzip 338093, 14 files), **8,597 under the 930,146 gate.**

Speed, `npm run perf:world` run three times each, alternating with Task 5's build under the same load: no long frame
or long task in either; median Yard `workMeanMs` 1.418 against 1.489 at DPR 1 and 1.279 against 1.332 at DPR 2 (the
Meadow and Orchard within 0.12 of Task 5's either way). `npm run perf:pets` (DPR 1): no long task; the pet page's
longest frame 8.1 ms, the Yard's from a reload 17.4 ms.

## Phase 3, task 6 fix (full-size icons; the font subset back to the game's own characters)

The 512 px icons, drawn at 256 with each pixel doubled and cut to 16 colours, looked stepped and banded at full size.
To pay for drawing them at full size, the font subset gives back Latin-1's letters and punctuation (U+00A1–00FF): it is
Basic Latin and the characters the game's own text uses again (108 characters; Fredoka lacks the four arrows and ∞,
which show in the fallback font). `fredoka-400.woff2` 14,656 to 10,428 bytes, `fredoka-700.woff2` 14,376 to 10,328
(29,032 to 20,756 together, **-8,276**). A letter like é or ñ in a caption a player types now shows in the fallback
font. The licence stays in `dist/assets/`.

The icons are drawn at full size, the fox's soft edge and its shadow blended over the ground. The ground is a flat colour
35% of the way from cream toward butter (`#fceec8`, so the fox's cream chest, paws and tail tip stand out). The fox is
centred on its smallest enclosing circle, not its box (which the tail stretches to the right), so its eyes are 5% of the
icon left of the middle instead of about 10%. In the regular icons it reaches the middle 80% square (71% of the icon).
In the maskable one it fills the safe circle: 66% of the icon, the most its shape allows whole inside the circle (the
ears and the tail tip sit near the corners of its box; at 70% they would cross it). Each icon is quantised to the ground
and 21 colours for the fox, with no dithering, after an edge-preserving smoothing that takes out the canvas's own
gradient dithering, and with lone pixels merged. Faint banding is left in the fur's and the chest's shading at 1:1.
What the alternatives cost for the four: 64 colours about 38,000 bytes, 256 colours 53,879, truecolour about 172,000;
a cream-to-butter gradient about 3,500 more than the flat ground.

| File                    | pixel art | task 6 | fix    |
|-------------------------|-----------|--------|--------|
| `icon-192.png`          | 1,178     | 2,385  | 2,241  |
| `icon-512.png`          | 2,651     | 3,399  | 7,182  |
| `icon-maskable-512.png` | 2,646     | 2,641  | 6,680  |
| `apple-touch-icon.png`  | 1,136     | 2,063  | 2,085  |
| all four                | 7,611     | 10,488 | 18,188 (+7,700) |

Size after `npm run build` (`npm run size`): **920973 bytes** (gzip 337107, 14 files), -576 on 921,549 (the font
-8,276, the icons +7,700). **9,173 under the 930,146 gate.**

## End of phase 3

The whole soft art overhaul, measured on the build that ships, **v0.22.0**: `art/soft-p3-rest` with Task 7's sweep
fixes and the final review's fix wave (high contrast edges on the game shapes, smooth easing, the picture cache's frame
as one browser frame and its waiting slicers, Plain corners without any shadow, the soft arrows on Stir's buttons,
Bond hearts drawn per pixel size). Machine and method as in the baseline: AMD Ryzen 7 8845HS, headless Chromium,
360x740, 4x CPU throttle. The server is `npm run build && npx vite preview --port 4395 --strictPort --bypass-lock`,
because 4173 is held by another preview. Every perf script ran alone, one after another.

### Size (`npm run size`)

**922102 bytes** (gzip 337421, 14 files). That is +906 on the sweep (921,196): the fix wave's CSS (+595: the high
contrast edges, the Plain corners rules, the Stir arrow) and code (+311: the cache's frame and waiting slicers, the
Bond hearts' key, the Stir arrow sprite). **8,044 under the 930,146 gate**.

The whole project, v0.21.0 (pixel art) against now. Every file the service worker precaches, grouped:

| Kind                         | v0.21.0 files | bytes   | gzip    | now files | bytes   | gzip    |
|------------------------------|---------------|---------|---------|-----------|---------|---------|
| app code (`index-*.js`)      | 1             | 535,368 | 181,531 | 1         | 757,425 | 266,917 |
| sprite sheets (`sprites/`)   | 61            | 162,257 | 138,272 | 0         | 0       | 0       |
| QR scanner                   | 2             | 59,704  | 16,029  | 2         | 59,704  | 16,029  |
| CSS                          | 1             | 42,095  | 7,949   | 1         | 47,676  | 9,211   |
| font (Pixelify Sans → Fredoka) | 2           | 15,596  | 15,642  | 2         | 20,756  | 20,802  |
| app icons                    | 4             | 7,611   | 3,439   | 4         | 18,188  | 17,537  |
| service worker and runtime   | 2             | 21,612  | 7,769   | 2         | 17,008  | 6,141   |
| HTML                         | 2             | 1,345   | 786     | 2         | 1,345   | 784     |
| **all**                      | **75**        | **845,588** | **371,417** | **14** | **922,102** | **337,421** |

Raw is **+76,514 (+9.05%)**, inside the 10% gate. Gzip is **-33,996 (-9.2%)**: what a player downloads is smaller
than v0.21.0, because the sheets' PNGs hardly compress and the drawing code compresses well. The soft art is code: the
app bundle grew 222,057 bytes (gzip +85,386) in place of 162,257 bytes of sheets.

### Frame work (`npm run perf:world`)

Three runs at each density on the final tree (v0.22.0), alternating DPR 1 and 2, nothing else running. Median (spread
in brackets, max minus min). Percent is against the baseline (workMean / workP95: Yard 1.46 / 2.0, Meadow 1.089 / 1.6,
Orchard 1.095 / 1.6), then workMean against the end of phase 2 (its Task 9 fix: DPR 1 1.027 / 0.735 / 0.657, DPR 2
1.29 / 0.911 / 0.798).

`BASE_URL=http://localhost:4395 npm run perf:world` (DPR 1):

| What    | maxMs (enterMaxMs) | maxGapMs    | longMs | workMeanMs (spread) | vs base | vs phase 2 | workP95Ms (spread) | vs base | intervalP95Ms (spread) | longFrames | offscreenMB |
|---------|--------------------|-------------|--------|---------------------|---------|------------|--------------------|---------|------------------------|------------|-------------|
| open    | 11.4 (3.7)         | 51 (2.5)    | 0      |                     |         |            |                    |         |                        |            |             |
| Yard    |                    |             |        | 1.008 (0.173)       | -31%    | -2%        | 1.7 (0.2)          | -15%    | 16.8 (0)               | 0          | 7.5         |
| Meadow  | 3.8 (0.1)          | 17.4 (0.4)  | 0      | 0.764 (0.071)       | -30%    | +4%        | 1.3 (0.2)          | -19%    | 17.1 (0.1)             | 0          | 7.5         |
| Orchard | 1.6 (0.9)          | 17.4 (0)    | 0      | 0.682 (0.114)       | -38%    | +4%        | 1.1 (0.1)          | -31%    | 17.0 (0.1)             | 0          | 7.5         |
| season  | 8.4 (0.8)          | 22.3 (1.5)  | 0      |                     |         |            |                    |         |                        |            | 13.6 (end)  |

`DPR=2 BASE_URL=http://localhost:4395 npm run perf:world` (the phone case):

| What    | maxMs (enterMaxMs) | maxGapMs    | longMs | workMeanMs (spread) | vs base | vs phase 2 | workP95Ms (spread) | vs base | intervalP95Ms (spread) | longFrames | offscreenMB |
|---------|--------------------|-------------|--------|---------------------|---------|------------|--------------------|---------|------------------------|------------|-------------|
| open    | 16 (8.9)           | 42.5 (7.6)  | 0      |                     |         |            |                    |         |                        |            |             |
| Yard    |                    |             |        | 1.284 (0.027)       | -12%    | 0%         | 1.9 (0.1)          | -5%     | 16.8 (0)               | 0          | 30.0        |
| Meadow  | 4.0 (0.6)          | 17.4 (4.2)  | 0      | 0.931 (0.152)       | -15%    | +2%        | 1.4 (0.3)          | -13%    | 17.1 (0.3)             | 0          | 30.0        |
| Orchard | 1.9 (0.6)          | 17.4 (0.5)  | 0      | 0.825 (0.111)       | -25%    | +3%        | 1.2 (0.1)          | -25%    | 17.0 (0.1)             | 0          | 30.0        |
| season  | 8.8 (3.3)          | 39.4 (10.3) | 0      |                     |         |            |                    |         |                        |            | 47.1 (end)  |

Each run's numbers:
- DPR 1 Yard workMean: 1.008, 0.986, 1.159.
- DPR 1 Meadow: 0.742, 0.764, 0.813.
- DPR 1 Orchard: 0.646, 0.682, 0.76.
- DPR 2 Yard: 1.284, 1.257, 1.284.
- DPR 2 Meadow: 0.931, 0.926, 1.078.
- DPR 2 Orchard: 0.792, 0.825, 0.903.
- Yard workP95 is 2.0 (the baseline's) in one run (DPR 2 run 3) and 1.6-1.9 in the other five; Meadow's is 1.6 (the
  baseline's) in DPR 2 run 3.

Gate: **PASSES** at both densities.
- Every area is under the baseline on workMean and workP95 (medians).
- intervalP95 is at the baseline, within its spread.
- No long frame and no long task in any of the six runs: not on the open, not on an area's entry, not on the
  season change.
- `enterMaxMs` is 4.5 at most.

Frame work is within a few percent of the end of phase 2 and of the sweep's five runs (DPR 1 1.027 / 0.743 / 0.678,
DPR 2 1.239 / 0.942 / 0.828) either way. Phase 3 changed none of the world's drawing; the cache's longer frame (one
browser frame, not one microtask) spares a few more pictures for a frame and changes no frame's work measurably.

### Pets, scenes and games first shown (`npm run perf:pets`, `-- scenes`, `-- games`)

Each screen is opened cold, as in phase 2's Task 9 fix (the twenty-pet save). `maxMs` / `longMs` / `fillMs`, one run
each, on the final tree (v0.22.0).

| Screen (cold)            | DPR 1               | DPR 2               |
|--------------------------|---------------------|---------------------|
| Journal, species         | 5.6 / 0 / 143.6     | 5.6 / 0 / 161.2     |
| Journal, recipes         | 2.9 / 0 / 62.6      | 3.7 / 0 / 68.3      |
| Journal, family list     | 4 / 0 / 127.2       | 5.1 / 0 / 145.9     |
| Family tree              | 4.2 / 0 / 57.5      | 4.4 / 0 / 56.2      |
| Combine, pick a partner  | 3.3 / 0 / 120.9     | 5.6 / 0 / 167.8     |
| Hat picker               | 4.6 / 0 / 83.4      | 8.7 / 0 / 96.2      |
| Spar fight               | 2.5 / 0 / 74.1      | 4.3 / 0 / 74.2      |
| Hop                      | 3.2 / 0 / 36.7      | 4.3 / 0 / 38.9      |
| Pet page                 | 7.8 / 0 / 78        | 8 / 0 / 101.4       |
| Postcard                 | 0.3 / 0 / 0         | 0.4 / 0 / 0         |
| deep: the Yard           | 17.4 / 0 / 219.6    | 22.4 / 0 / 293.5    |
| deep: the Journal        | 4.1 / 0 / 217.9     | 4.8 / 0 / 240.8     |
| deep: Settings (control) | 0.5 / 0 / 68.8      | 0.8 / 0 / 66.7      |

Off-screen canvas memory after every screen above, after a GC: 7.3 → 14.1 MB at DPR 1 and 29.0 → 43.1 MB at DPR 2.
The postcard adds 4.5 MB at DPR 1; it is a 1200x800 picture.

`npm run perf:pets -- scenes` (it runs itself at DPR 2 and at DPR 3):

| Scene (cold)        | DPR 2               | DPR 3               |
|---------------------|---------------------|---------------------|
| Pet page            | 9.6 / 0 / 108.3     | 10.1 / 0 / 116.6    |
| Spar fight          | 2.3 / 0 / 75.1      | 2.4 / 0 / 75.6      |
| Postcard            | 0.1 / 0 / 0         | 0.6 / 0 / 0         |
| Hop                 | 4.4 / 0 / 41.2      | 4.8 / 0 / 41.2      |
| Snack Catch         | 4.3 / 0 / 41.9      | 4.1 / 0 / 43.2      |
| the sitter's Coop   | 23.6 / 0 / 64.6     | 22.2 / 0 / 65.5     |

`npm run perf:pets -- games` (the Play screen, then each game's Start tapped cold):

| Game (cold)   | DPR 1              | DPR 2              |
|---------------|--------------------|--------------------|
| Play screen   | 2.8 / 0 / 45.5     | 3 / 0 / 42.6       |
| Snack Catch   | 3.6 / 0 / 40.8     | 4 / 0 / 40.9       |
| Hop           | 3.3 / 0 / 41.5     | 4.2 / 0 / 42.1     |
| Match         | 0.6 / 0 / 44.4     | 0.4 / 0 / 48.1     |
| Dance Off     | 3.3 / 0 / 41       | 4.7 / 0 / 42.2     |
| Visitors      | 8.2 / 0 / 51.3     | 13.1 / 0 / 61.4    |
| Copy Me       | 2.6 / 0 / 39.1     | 3.6 / 0 / 39       |
| Burrow Bop    | 0.8 / 0 / 881.5    | 0.9 / 0 / 864.7    |
| Rock Stack    | 3.7 / 0 / 37       | 4.4 / 0 / 39.2     |
| Berry Patch   | 0.8 / 0 / 1270.6   | 0.7 / 0 / 1280.2   |
| Pond          | 0.7 / 0 / 681.5    | 0.5 / 0 / 685.2    |
| Forage        | 0.6 / 0 / 794.5    | 0.7 / 0 / 786.7    |
| Stir          | 0.9 / 0 / 52.1     | 0.6 / 0 / 59.7     |
| duo Match     | 0.8 / 0 / 41.9     | 0.4 / 0 / 56.1     |
| duo Burrow Bop| 0.8 / 0 / 880.6    | 0.8 / 0 / 879.5    |

Gate (no long task over 50 ms on a first show): **PASSES**. `longMs` is 0 on every screen, scene and game, at every
density. The longest frame is 23.6 ms (the sitter's Coop at DPR 2), and `problems` is empty in every run. The long
`fillMs` of Burrow Bop, the Kitchen grids and duo Bop is not a wait: it is when the last canvas first draws, and a mole,
a berry or a fish first appears some way into the round.

### Picture memory after the tour (`npm run perf:pets -- memory`)

`BASE_URL=http://localhost:<port> DPR=2 npm run perf:pets -- memory` (and `DPR=3`) builds perf:pets' twenty-pet save
(every species, every hat, rested pets), with one pal run away for the note. In one page session, with no reload, it
visits 44 addresses: an address for each of the router's 31 routes, plus the Journal's tabs, the other Kitchen games,
the other duo games, a code from the frozen fixtures for each code route, and the old addresses that open the world at
a place. Then it goes to the Meadow, the Orchard and the Yard (Places, then Go to). Then it plays each of the eight pet
mini-games 1.5 s into a round, reaching each by way of the Yard. After each step it reads `window.__softPictures()`.

The script rounds to 0.1 MiB, so the final tree was also run from a scratch copy that prints four decimals (the same
script otherwise), to see the peak against the budget exactly. Six runs in all:

| run | DPR | peak | at | end (after Match) | problems |
|---|---|---|---|---|---|
| script | 2 | 212 pictures, 48.0 MiB (rounded) | Match | 212 pictures, 48.0 MiB | none |
| script | 3 | 211 pictures, 47.0 MiB | Match | 211 pictures, 47.0 MiB | none |
| exact | 2 | 207 pictures, 47.3344 MiB | Burrow Bop | 211 pictures, 46.9697 MiB | none |
| exact | 2 | 211 pictures, 46.9697 MiB | Match | 211 pictures, 46.9697 MiB | none |
| exact | 3 | 207 pictures, 47.3454 MiB | Burrow Bop | 211 pictures, 46.9697 MiB | none |
| exact | 2 | 212 pictures, 47.9687 MiB | Match | 212 pictures, 47.9687 MiB | none |

The highest is **47.97 MiB, under the 48 MiB budget** (`SOFT_CACHE_BYTES`), and the cache cannot pass it here: it drops
the least recently used pictures until it is under the budget, sparing only the pictures of the frame being drawn. The
runs differ by a picture or two from the first step on (the idle-time painters run when the machine lets them), which
moves the peak between Burrow Bop and Match. As at the end of phase 3's first measure (peak 47.3 MiB at Burrow Bop, 207
pictures), the routes and areas hold about 40 MiB (39.5-40.5 MiB, 181-183 pictures), and the games take the cache up to
its budget, where the least recently used pictures go.

### Service worker and the update from v0.21.0 (`node scripts/sw-upgrade.mjs <v0.21.0 dist> dist`)

The v0.21.0 build, made from its tag in the scratchpad (`git archive v0.21.0`, `npm ci --offline`, `npm run build`),
installed on one origin with a persistent profile. A coop is made and its first pet hatched, then the folder is swapped
to this build. Since the fix wave the script also fails on any page error or console error, and checks that the world's
canvas has drawn the yard (over 90% of its pixels painted, 20 colours or more) after the update and offline:

- The old worker held 74 files, 63 of them sprite sheets or the pixel font.
- The update prompt shows; Update hands over to the new worker.
- Afterwards no cache holds a sprite sheet or the pixel font, the save is the old build's (coop, id, pets), the text
  is Fredoka, and nothing is drawn pixelated. The world's canvas drew the yard: 100% of its pixels painted, 633
  colours.
- Offline (the server dropping every socket), a reload asks the network for nothing but the worker's own sw.js
  update check (2 refused requests). It opens the game with the save, in Fredoka, the yard drawn (100%, 668 colours).
- There were no page errors or console errors. (Checked the other way: the same run against a copy of the build with
  a throw added to the app reports 2 page errors and exits 1.)

The new worker's precache, 13 files, 905,578 bytes (the manifest lists 17 entries: the four icons appear both from the
glob and as the PWA manifest's icons, and are stored once):

| bytes   | file |
|---------|------|
| 589     | `404.html` |
| 10,428  | `assets/fredoka-400-*.woff2` |
| 10,328  | `assets/fredoka-700-*.woff2` |
| 47,676  | `assets/index-*.css` |
| 757,425 | `assets/index-*.js` |
| 43,951  | `assets/qr-scanner-worker.min-*.js` |
| 15,753  | `assets/qr-scanner.min-*.js` |
| 2,085   | `icons/apple-touch-icon.png` |
| 2,241   | `icons/icon-192.png` |
| 7,182   | `icons/icon-512.png` |
| 6,680   | `icons/icon-maskable-512.png` |
| 756     | `index.html` |
| 484     | `manifest.webmanifest` |
