import { cleanup, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeasonKey } from '../../data/seasons';
import { Scene, drawBackdrop } from './Scene';

const log = vi.hoisted((): string[] => []);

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
