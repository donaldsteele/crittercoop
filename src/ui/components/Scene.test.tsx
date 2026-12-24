import { cleanup, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Scene } from './Scene';

const log = vi.hoisted((): string[] => []);

vi.mock('../../render/scenery', () => {
  const mark = (name: string) => () => { log.push(name); };
  return { drawSky: mark('sky'), drawSun: mark('sun'), drawClouds: mark('clouds'), drawHills: mark('hills'), drawGround: mark('ground') };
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

const renderScene = (festival?: string): string[] => {
  render(<Scene pets={[]} eggs={[]} notes={[]} awayCount={0} onPet={() => {}} onNote={() => {}} festival={festival} />);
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
