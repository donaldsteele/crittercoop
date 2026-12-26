import { cleanup, render } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearPictures, setCanvasFactory } from '../../render/soft/softCache';
import { recordingCtx } from '../../test/recordingCtx';
import { PET_CANVASES } from '../layout';
import { Scene } from './Scene';

// The real hold, nothing of it mocked (Scene.test.tsx stands softScene in): a rendered Scene's canvas only looks for
// its backdrop picture in the task that renders it, paints the picture a few slices an animation frame from the next
// frame on, holds its blank first frame all the while, and draws once the picture is kept: one blit of it, 1:1.

/** Each slice's cost on the clock: two fit the 6 ms a frame softBackdropReady takes (BACKDROP_SLICE_MS). */
const SLICE_MS = 4;
let clock = 0;
let frames: FrameRequestCallback[] = [];
/** The 1 × 1 canvas finishPaint draws each finished slice on: a slice's cost is counted there. */
let finished = 0;
/** The pictures made, and the scene canvas's own recording. */
let pictures: HTMLCanvasElement[] = [];
let scene: ReturnType<typeof recordingCtx> | undefined;

/** One animation frame: every callback asked for before it, the clock a frame on. */
function frame(): void {
  clock += 16;
  const now = frames;
  frames = [];
  for (const cb of now) cb(clock);
}

beforeEach(() => {
  clock = 1000;
  frames = [];
  finished = 0;
  pictures = [];
  scene = undefined;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    if (!scene) {
      scene = recordingCtx();
      (scene.ctx as { canvas: HTMLCanvasElement }).canvas = this;
    }
    return scene.ctx;
  } as never);
  setCanvasFactory((w, h) => {
    if (w === 1 && h === 1) {
      return { width: 1, height: 1, getContext: () => ({ drawImage: () => { finished++; clock += SLICE_MS; } }) } as unknown as HTMLCanvasElement;
    }
    const rec = recordingCtx();
    const c = { width: w, height: h, getContext: () => rec.ctx } as unknown as HTMLCanvasElement;
    (rec.ctx as { canvas: HTMLCanvasElement }).canvas = c;
    pictures.push(c);
    return c;
  });
});

afterEach(() => {
  cleanup();
  setCanvasFactory(undefined);
  clearPictures();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const drawn = (op: string): unknown[][] => (scene?.ops ?? []).filter((o) => o[0] === op);

it('a rendered Scene looks in its render task, paints its backdrop in slices over the next frames holding a blank frame, then draws it in one blit', () => {
  render(<Scene pets={[]} eggs={[]} notes={[]} awayCount={0} onPet={() => {}} onNote={() => {}} season="winter" />);
  const { w: W, h: H } = PET_CANVASES.scene;
  const el = document.querySelector<HTMLCanvasElement>('canvas.scene')!;
  // the render task: only looked (no picture begun, no slice painted), and the canvas holds its blank frame
  expect(pictures).toEqual([]);
  expect(finished).toBe(0);
  expect(drawn('clearRect')).toEqual([]);
  expect(drawn('drawImage')).toEqual([]);

  // the frames after it: a slice or two a frame (never past the frame's 6 ms by more than one slice), still holding
  const perFrame: number[] = [];
  for (let i = 0; i < 20 && drawn('drawImage').length === 0; i++) {
    const before = finished;
    frame();
    perFrame.push(finished - before);
  }
  const slices = finished;
  expect(slices).toBe(5); // sky, hills, grass, blades, what lies on the meadow
  expect(Math.max(...perFrame)).toBeLessThanOrEqual(2);
  expect(perFrame.filter((n) => n > 0).length).toBeGreaterThanOrEqual(3); // spread over three frames or more
  // nothing was drawn (or cleared) on the canvas until the frame after the last slice, which draws whole
  expect(perFrame.at(-1)).toBe(0);
  expect(drawn('clearRect')).toHaveLength(1);

  // that frame's backdrop is the first picture made (the clouds' and snowflakes' come after, in the draw), at the
  // canvas's backing size, and its first blit, 1:1
  const [pic] = pictures;
  expect([pic!.width, pic!.height]).toEqual([el.width, el.height]);
  const [, img, x, y, w, h] = drawn('drawImage')[0] as [string, HTMLCanvasElement, number, number, number, number];
  expect(img).toBe(pic);
  const scale = el.width / W;
  expect([x, y, w * scale, h * scale]).toEqual([0, 0, pic!.width, pic!.height]);
  expect(H * scale).toBeCloseTo(el.height, 9);

  // and the frames after that blit the kept picture: no slice painted again
  frame();
  expect(finished).toBe(slices);
  expect(drawn('drawImage').filter((o) => o[1] === pic).length).toBe(2);
});
