import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { entry } from '../../core/trinketFixtures';
import type { PetEntry } from '../../core/types';
import type { DecorPlacement } from '../../data';
import { PET_CANVASES, drawnSize, feetY, sceneLane, tapBox } from '../layout';
import { wanderX } from '../wander';
import { Scene, backdropReady, drawBackdrop } from './Scene';

const log = vi.hoisted((): string[] => []);
/** Whether the backdrop's picture is painted, how often softBackdropReady was asked, and how often softBackdropKept. */
const picture = vi.hoisted(() => ({ ready: true, asked: 0, looked: 0 }));

// Decor and pet drawing log by name; the real decorArt does the work (its soft pieces paint on the stand-in below, which
// logs none of their calls).
vi.mock('../../render/decorArt', async (importActual) => {
  const actual = await importActual<typeof import('../../render/decorArt')>();
  return {
    ...actual,
    drawBackDecor: (...a: Parameters<typeof actual.drawBackDecor>) => { if (a[1] && a[1].length > 0) log.push('backDecor'); actual.drawBackDecor(...a); },
    groundDecor: (...a: Parameters<typeof actual.groundDecor>) => actual.groundDecor(...a).map((piece) => ({ ...piece, draw: (ctx: CanvasRenderingContext2D) => { log.push(`decor:${piece.feet}`); piece.draw(ctx); } })),
  };
});
vi.mock('../../render/petRenderer', async (importActual) => ({
  ...(await importActual<typeof import('../../render/petRenderer')>()),
  drawPet: (_c: unknown, e: { pet: { name: string } }) => { log.push(`pet:${e.pet.name}`); },
  drawEgg: () => { log.push('egg'); },
}));
vi.mock('../../render/expeditionArt', () => ({ drawExpeditionIcon: (_c: unknown, key: string) => { log.push(`icon:${key}`); } }));

vi.mock('../../render/scenery', async (importActual) => {
  const actual = await importActual<typeof import('../../render/scenery')>();
  const mark = (name: string) => () => { log.push(name); };
  // The season passes log only when a season is given, so a plain backdrop logs as it did before v0.17.0.
  const markSeason = (name: string) => (_ctx: unknown, season?: string) => { if (season !== undefined) log.push(name); };
  return {
    drawSky: mark('sky'), drawSun: mark('sun'), drawClouds: mark('clouds'), drawHills: mark('hills'), drawGround: mark('ground'),
    drawSeasonSky: markSeason('seasonSky'), drawSeasonHills: markSeason('seasonHills'), yardLook: actual.yardLook,
  };
});
// The still part of the backdrop (soft art phase 3: one picture) logs its look's touch and how many decor placements it
// got; its picture is ready, or not, as `picture.ready` says (softScene.test.ts paints it in slices for real).
vi.mock('../../render/soft/softScene', async (importActual) => ({
  ...(await importActual<typeof import('../../render/soft/softScene')>()),
  drawSoftBackdrop: (_c: unknown, _w: number, _h: number, _g: number, look: { touch?: string }, parts: { back?: readonly unknown[] }) => {
    log.push(`backdrop:${look.touch}:${parts.back?.length ?? 0}`);
  },
  softBackdropReady: () => (picture.asked++, picture.ready),
  softBackdropKept: () => (picture.looked++, picture.ready),
}));

/**
 * A context stand-in: every fill and fillRect between the scenery calls is logged as 'fill' (the festival decoration's
 * cloth and paper, since soft art phase 3). The path and gradient calls do nothing and are not logged.
 */
function fakeCtx(): CanvasRenderingContext2D {
  const noop = () => {};
  return {
    fillStyle: '',
    fillRect: () => { log.push('fill'); },
    setTransform: noop, clearRect: noop, save: noop, restore: noop, scale: noop, translate: noop, drawImage: noop,
    imageSmoothingEnabled: false,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop, arc: noop,
    arcTo: noop, ellipse: noop, fill: () => { log.push('fill'); }, stroke: noop, clip: noop, setLineDash: noop,
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }),
  } as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  log.length = 0;
  picture.ready = true;
  picture.asked = 0;
  picture.looked = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return Object.assign(fakeCtx(), { canvas: this });
  } as never);
  vi.stubGlobal('requestAnimationFrame', () => 0); // draw once, on mount
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const renderScene = (festival?: string, season?: SeasonKey): string[] => {
  render(<Scene pets={[]} eggs={[]} notes={[]} awayCount={0} onPet={() => {}} onNote={() => {}} festival={festival} season={season} />);
  return [...log];
};

describe('Scene festival decoration', () => {
  it('Scene draws the backdrop picture and the clouds, then the decoration over them when given a festival key, and exactly as before without one', () => {
    const plain = renderScene();
    expect(plain).toEqual(['backdrop:none:0', 'clouds']);
    cleanup();
    log.length = 0;

    const unknown = renderScene('no-such-festival');
    expect(unknown).toEqual(plain);
    cleanup();
    log.length = 0;

    const decorated = renderScene('kitchen-fair');
    expect(decorated.slice(0, 2)).toEqual(['backdrop:none:0', 'clouds']);
    const deco = decorated.slice(2);
    expect(deco.length).toBeGreaterThan(0);
    expect(new Set(deco)).toEqual(new Set(['fill']));
  });
});

describe('Scene first frame', () => {
  it('Scene holds its first frame (draws nothing) while its backdrop picture is not painted, and paints none of it then', () => {
    picture.ready = false;
    expect(renderScene(undefined, 'winter')).toEqual([]);
    expect([picture.looked, picture.asked]).toEqual([1, 0]);
  });

  it('Scene draws its first frame at once when the picture is painted already', () => {
    expect(renderScene(undefined, 'winter')).toEqual(['backdrop:snow:0', 'clouds', 'seasonSky']);
    expect([picture.looked, picture.asked]).toEqual([1, 0]);
  });

  it('backdropReady only looks until a frame begins, then paints slices (softBackdropReady), but never holds a canvas a new size cleared', () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
    const canvas = { width: 576, height: 400 } as HTMLCanvasElement;
    const ctx = Object.assign(fakeCtx(), { canvas });
    picture.ready = false;
    // in the task that renders the screen: only looks, however often asked
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(false);
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(false);
    expect([picture.looked, picture.asked, frames.length]).toEqual([2, 0, 1]);
    frames[0]!(); // a frame begins
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(false);
    expect([picture.looked, picture.asked]).toEqual([2, 1]);
    drawBackdrop(ctx, 288, 200, 156, 4, 0, true, undefined, 'winter');
    // drawn at this size: its last frame is still there, so it may wait
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(false);
    expect(picture.asked).toBe(2);
    // a new backing size cleared it: no waiting on a blank canvas
    canvas.width = 864;
    canvas.height = 600;
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(true);
    expect(picture.asked).toBe(2);
    // drawn again at the new size, it may wait again
    drawBackdrop(ctx, 288, 200, 156, 4, 0, true, undefined, 'winter');
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(false);
    picture.ready = true;
    expect(backdropReady(ctx, 288, 200, 156, 4, 'winter')).toBe(true);
    expect(frames).toHaveLength(1);
  });
});

describe('Scene seasons', () => {
  const backdrop = (festival?: string, season?: SeasonKey): string[] => {
    log.length = 0;
    const ctx = fakeCtx();
    if (festival === undefined && season === undefined) drawBackdrop(ctx, 360, 240, 150, 4, 0, true);
    else drawBackdrop(ctx, 360, 240, 150, 4, 0, true, festival, season);
    return [...log];
  };

  it('drawBackdrop with no season and with summer makes exactly the same calls as with neither argument (v0.16.0)', async () => {
    // The real scenery paints the real calls (painted straight: no pictures); compare what lands on the canvas.
    vi.doUnmock('../../render/scenery');
    vi.doUnmock('../../render/soft/softScene');
    vi.resetModules();
    const { drawBackdrop: real } = await import('./Scene');
    const { setCanvasFactory } = await import('../../render/soft/softCache');
    const { recordingCtx } = await import('../../test/recordingCtx');
    setCanvasFactory(() => undefined);
    const calls = (festival?: string, season?: SeasonKey): string => {
      const rec = recordingCtx();
      if (festival === undefined && season === undefined) real(rec.ctx, 360, 240, 150, 4, 700, false);
      else real(rec.ctx, 360, 240, 150, 4, 700, false, festival, season);
      return JSON.stringify(rec.ops);
    };
    const plain = calls();
    expect(plain.length).toBeGreaterThan(1000);
    expect(calls(undefined, undefined)).toEqual(plain);
    expect(calls(undefined, 'summer')).toEqual(plain);
    expect(calls('kitchen-fair', 'summer')).toEqual(calls('kitchen-fair'));
    expect(calls(undefined, 'winter')).not.toEqual(plain);
    setCanvasFactory(undefined);
    vi.doMock('../../render/scenery');
  });

  it('drawBackdrop draws the season\'s backdrop, the clouds, its drifting bits, then the festival decoration over them', () => {
    const order = backdrop('kitchen-fair', 'autumn');
    expect(order.slice(0, 3)).toEqual(['backdrop:leaves:0', 'clouds', 'seasonSky']);
    const deco = order.slice(3);
    expect(deco.length).toBeGreaterThan(0);
    expect(new Set(deco)).toEqual(new Set(['fill']));
  });

  it('Scene passes its season prop to drawBackdrop', () => {
    expect(renderScene(undefined, 'winter')).toEqual(['backdrop:snow:0', 'clouds', 'seasonSky']);
    cleanup();
    log.length = 0;
    expect(renderScene()).toEqual(['backdrop:none:0', 'clouds']);
  });
});

describe('Scene decor', () => {
  const { w: W, h: H } = PET_CANVASES.scene;
  const named = (name: string, sleeping = true): PetEntry => {
    const e = entry({ sleeping });
    e.pet.name = name;
    e.pet.seed = name.length * 7 + name.charCodeAt(0);
    return e;
  };
  const props = { eggs: [], notes: [], awayCount: 0, onPet: () => {}, onNote: () => {} };

  it('drawBackdrop with no back decor and with [] makes exactly the same calls as v0.17.0 (no tenth argument)', () => {
    const run = (...extra: [(readonly DecorPlacement[])?]): string[] => {
      log.length = 0;
      if (extra.length === 0) drawBackdrop(fakeCtx(), 360, 240, 150, 4, 0, true, 'kitchen-fair', 'autumn');
      else drawBackdrop(fakeCtx(), 360, 240, 150, 4, 0, true, 'kitchen-fair', 'autumn', ...extra);
      return [...log];
    };
    const plain = run();
    expect(plain.length).toBeGreaterThan(0);
    expect(run(undefined)).toEqual(plain);
    expect(run([])).toEqual(plain);
    expect(plain).not.toContain('backDecor');
  });

  it('drawBackdrop hands back decor to the backdrop picture (which stands it on the hills: softScene.test.ts), under the clouds and decoration', () => {
    log.length = 0;
    drawBackdrop(fakeCtx(), 360, 240, 150, 4, 0, true, 'kitchen-fair', 'autumn', [{ slot: 0, decorId: 6 }]);
    const order = [...log];
    expect(order.slice(0, 3)).toEqual(['backdrop:leaves:1', 'clouds', 'seasonSky']);
    const deco = order.slice(3);
    expect(deco.length).toBeGreaterThan(0);
    expect(new Set(deco)).toEqual(new Set(['fill']));
  });

  it('Scene with no decor prop and with [] makes the same calls as before', () => {
    const pets = [named('A'), named('B')];
    const calls = (decor?: readonly DecorPlacement[]): string[] => {
      log.length = 0;
      render(<Scene {...props} eggs={[]} pets={pets} {...(decor ? { decor } : {})} />);
      const out = [...log];
      cleanup();
      return out;
    };
    const plain = calls();
    expect(plain).toEqual(['backdrop:none:0', 'clouds', 'pet:A', 'pet:B']);
    expect(calls([])).toEqual(plain);
  });

  it('Scene draws every ground piece with the pets by feet y, after the eggs, signpost and notes', () => {
    const pets = [named('A'), named('B'), named('C'), named('D')];
    const egg = { id: 'e', speciesId: 1, parents: [], hatchSeed: 0, origin: { coopId: 'c', coopName: 'C', how: 'hatched' }, incubating: true, arrivedAt: 0 } as never;
    log.length = 0;
    render(<Scene {...props} pets={pets} eggs={[egg]} notes={[named('N')]} awayCount={1} decor={[{ slot: 3, decorId: 1 }, { slot: 7, decorId: 2 }]} />);
    const order = [...log];
    // Pets stand at feet 164, 172, 180 and 188; slot 3's feet are 176 and slot 7's 196.
    const seam = order.indexOf('decor:176');
    expect(seam).toBeGreaterThan(order.indexOf('egg'));
    expect(seam).toBeGreaterThan(order.indexOf('icon:signpost'));
    expect(seam).toBeGreaterThan(order.indexOf('icon:note'));
    expect(seam).toBeGreaterThan(order.indexOf('pet:B'));
    expect(seam).toBeLessThan(order.indexOf('pet:C'));
    expect(order.indexOf('decor:196')).toBeGreaterThan(order.indexOf('pet:D'));
    expect(order.filter((x) => x.startsWith('pet:'))).toEqual(['pet:A', 'pet:B', 'pet:C', 'pet:D']);
  });

  /** Lets a click land on canvas pixel (x, y): the canvas reports its own size and sits at the page origin. */
  const click = (x: number, y: number): void => {
    const canvas = document.querySelector('canvas')!;
    Object.defineProperty(canvas, 'clientWidth', { value: W, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: H, configurable: true });
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: W, bottom: H, width: W, height: H, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.click(canvas, { clientX: x, clientY: y });
  };
  /** The middle of the tap box of the only pet, still (asleep) so its place is fixed. */
  const petPoint = (pet: PetEntry): [number, number] => {
    const size = drawnSize(pet.pet, 'scene');
    const lane = sceneLane(0, 1);
    const box = tapBox(lane.x + wanderX(pet.pet.seed, 0, lane.w, size), feetY('scene', 0) - size, size, lane);
    return [box.x + box.w / 2, box.y + box.h / 2];
  };

  it('a tap on a pet standing over a piece opens the pet; a tap on a piece alone does nothing', () => {
    const pet = named('A');
    const [px, py] = petPoint(pet);
    const onPet = vi.fn(), onNote = vi.fn();
    // Put front-row pieces by the pet: slot 6's box is x 0 to 48, y 148 to 196.
    render(<Scene {...props} pets={[pet]} onPet={onPet} onNote={onNote} decor={[{ slot: 6, decorId: 2 }, { slot: 9, decorId: 3 }]} />);
    click(px, py);
    expect(onPet).toHaveBeenCalledWith(pet.pet.id);
    onPet.mockClear();
    click(240, 190); // inside slot 9's piece (x 216-264, y 148-196), away from the pet
    expect(onPet).not.toHaveBeenCalled();
    expect(onNote).not.toHaveBeenCalled();
  });
});
