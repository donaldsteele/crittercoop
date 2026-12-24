import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { entry } from '../../core/trinketFixtures';
import type { PetEntry } from '../../core/types';
import type { DecorPlacement } from '../../data';
import { PET_CANVASES, drawnSize, feetY, sceneLane, tapBox } from '../layout';
import { wanderX } from '../wander';
import { Scene, drawBackdrop } from './Scene';

const log = vi.hoisted((): string[] => []);

// Decor and pet drawing log by name; the real decorArt does the work (it has no sheet here, so it paints nothing).
vi.mock('../../render/decorArt', async (importActual) => {
  const actual = await importActual<typeof import('../../render/decorArt')>();
  return {
    ...actual,
    drawBackDecor: (...a: Parameters<typeof actual.drawBackDecor>) => { if (a[1] && a[1].length > 0) log.push('backDecor'); actual.drawBackDecor(...a); },
    groundDecor: (...a: Parameters<typeof actual.groundDecor>) => actual.groundDecor(...a).map((piece) => ({ ...piece, draw: (ctx: CanvasRenderingContext2D) => { log.push(`decor:${piece.feet}`); piece.draw(ctx); } })),
    drawSlotMarks: (...a: Parameters<typeof actual.drawSlotMarks>) => { log.push('marks'); actual.drawSlotMarks(...a); },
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

/** A context stand-in: every fillRect between the scenery calls is logged as 'fill'. */
function fakeCtx(): CanvasRenderingContext2D {
  const noop = () => {};
  return {
    fillStyle: '',
    fillRect: () => { log.push('fill'); },
    setTransform: noop, clearRect: noop, save: noop, restore: noop, scale: noop, translate: noop, drawImage: noop,
    imageSmoothingEnabled: false,
  } as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  log.length = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx() as never);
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
  it('Scene draws the decoration after the clouds and before the hills when given a festival key, and exactly as before without one', () => {
    const plain = renderScene();
    expect(plain).toEqual(['sky', 'sun', 'clouds', 'hills', 'ground']);
    cleanup();
    log.length = 0;

    const unknown = renderScene('no-such-festival');
    expect(unknown).toEqual(plain);
    cleanup();
    log.length = 0;

    const decorated = renderScene('kitchen-fair');
    const clouds = decorated.indexOf('clouds');
    const hills = decorated.indexOf('hills');
    expect(decorated.slice(0, clouds + 1)).toEqual(['sky', 'sun', 'clouds']);
    expect(decorated.slice(hills)).toEqual(['hills', 'ground']);
    const between = decorated.slice(clouds + 1, hills);
    expect(between.length).toBeGreaterThan(0);
    expect(new Set(between)).toEqual(new Set(['fill']));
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

  it('drawBackdrop with no season and with "summer" makes exactly the same calls as with neither argument (v0.16.0)', async () => {
    // The real scenery paints the real calls; compare what lands on the canvas.
    vi.doUnmock('../../render/scenery');
    vi.resetModules();
    const { drawBackdrop: real } = await import('./Scene');
    const calls = (festival?: string, season?: SeasonKey): string[] => {
      const seen: string[] = [];
      const ctx = { ...fakeCtx() } as unknown as { fillStyle: string; fillRect: (...r: number[]) => void };
      ctx.fillRect = (...r: number[]) => { seen.push(`${ctx.fillStyle} ${r.join(',')}`); };
      if (festival === undefined && season === undefined) real(ctx as unknown as CanvasRenderingContext2D, 360, 240, 150, 4, 700, false);
      else real(ctx as unknown as CanvasRenderingContext2D, 360, 240, 150, 4, 700, false, festival, season);
      return seen;
    };
    const plain = calls();
    expect(plain.length).toBeGreaterThan(0);
    expect(calls(undefined, undefined)).toEqual(plain);
    expect(calls(undefined, 'summer')).toEqual(plain);
    expect(calls('kitchen-fair', 'summer')).toEqual(calls('kitchen-fair'));
    expect(calls(undefined, 'winter')).not.toEqual(plain);
    vi.doMock('../../render/scenery');
  });

  it('drawBackdrop draws the season sky before the festival decoration and the festival decoration before the hills', () => {
    const order = backdrop('kitchen-fair', 'autumn');
    const sky = order.indexOf('seasonSky');
    const hills = order.indexOf('hills');
    expect(order.slice(0, sky + 1)).toEqual(['sky', 'sun', 'clouds', 'seasonSky']);
    expect(order.slice(hills)).toEqual(['hills', 'seasonHills', 'ground']);
    const deco = order.slice(sky + 1, hills);
    expect(deco.length).toBeGreaterThan(0);
    expect(new Set(deco)).toEqual(new Set(['fill']));
  });

  it('Scene passes its season prop to drawBackdrop', () => {
    expect(renderScene(undefined, 'winter')).toEqual(['sky', 'sun', 'clouds', 'seasonSky', 'hills', 'seasonHills', 'ground']);
    cleanup();
    log.length = 0;
    expect(renderScene()).toEqual(['sky', 'sun', 'clouds', 'hills', 'ground']);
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

  it('drawBackdrop draws back decor after drawFestivalDeco and before the hills', () => {
    log.length = 0;
    drawBackdrop(fakeCtx(), 360, 240, 150, 4, 0, true, 'kitchen-fair', 'autumn', [{ slot: 0, decorId: 6 }]);
    const order = [...log];
    const back = order.indexOf('backDecor');
    expect(order.slice(0, 4)).toEqual(['sky', 'sun', 'clouds', 'seasonSky']);
    expect(order.slice(back)).toEqual(['backDecor', 'hills', 'seasonHills', 'ground']);
    const deco = order.slice(4, back);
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
    expect(plain).toEqual(['sky', 'sun', 'clouds', 'hills', 'ground', 'pet:A', 'pet:B']);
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

  it('in edit mode a tap picks the slot under it (nearest first) and never opens a pet or a note', () => {
    const pet = named('A');
    const [px, py] = petPoint(pet);
    const onPet = vi.fn(), onNote = vi.fn(), onSlot = vi.fn();
    const { container } = render(<Scene {...props} pets={[pet]} notes={[named('N')]} onPet={onPet} onNote={onNote} edit={{ selected: 3, onSlot }} />);
    expect(container.querySelector('canvas')!.getAttribute('aria-label')).toBe('The coop yard. Pick a spot with the buttons below.');
    expect(log).toContain('marks');
    click(90, 160); // slots 7 (x 84-132, y 148-196, feet 196) and 2 (x 48-96, y 120-168, feet 168) both hold it
    expect(onSlot).toHaveBeenLastCalledWith(7);
    click(80, 130); // slots 2 and 0 (the hilltop, x 72-144, y 74-146) both hold it
    expect(onSlot).toHaveBeenLastCalledWith(2);
    click(60, 125); // only slot 2
    expect(onSlot).toHaveBeenLastCalledWith(2);
    click(100, 90); // only slot 0
    expect(onSlot).toHaveBeenLastCalledWith(0);
    onSlot.mockClear();
    click(px, py);
    click(NOTE_POINT[0], NOTE_POINT[1]);
    click(150, 20); // empty sky
    expect(onPet).not.toHaveBeenCalled();
    expect(onNote).not.toHaveBeenCalled();
    const picks = onSlot.mock.calls.map((c) => c[0] as number);
    expect(picks.every((n) => n >= 0 && n <= 9)).toBe(true);
    expect(onSlot).not.toHaveBeenCalledWith(undefined);
  });
});

/** The first runaway note's icon, in the Scene's own blocks (20 blocks in, 16 across). */
const NOTE_POINT: readonly [number, number] = [20 * 4 + 8, 156 + 5 * 4 - 64 + 8];
