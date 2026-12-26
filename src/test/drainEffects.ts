import { afterAll } from 'vitest';

/**
 * Preact runs effects after paint through a 35 ms setTimeout that then calls cancelAnimationFrame. If a file's jsdom
 * environment is torn down inside that window, the timer fires with the browser globals gone and vitest fails the run
 * with "cancelAnimationFrame is not defined", even though every test passed. Waiting past the window at the end of each
 * DOM test file lets those timers run while the environment still exists.
 */
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

/**
 * jsdom has no canvas, so its toDataURL only reports "not implemented". Code that reads a picture back (the Bond
 * hearts) gets '' instead, as it would from a canvas it could not draw on, and the run stays quiet. A test that needs a
 * picture stubs toDataURL itself.
 */
if (typeof HTMLCanvasElement !== 'undefined') HTMLCanvasElement.prototype.toDataURL = () => '';
