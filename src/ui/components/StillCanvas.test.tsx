import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import m21Json from '../../../tests/fixtures/save.m21.json';
import type { CoopState, PetEntry, Size, Stage } from '../../core/types';
import { SPECIES } from '../../data';
import { clearPictures, setCanvasFactory } from '../../render/soft/softCache';
import { softPetMargin } from '../../render/soft/softPetDraw';
import { SWAY } from '../../render/habits';
import { sizeScale } from '../../render/petRenderer';
import { ADULT_SIZE, BABY_SIZE } from '../../render/sprites';
import { recordingCtx } from '../../test/recordingCtx';
import { PET_CANVASES, STILL_REACH, drawnSize, feetY, petScale, sceneInset, sceneLane, sceneWander, stillCanvas } from '../layout';
import { JournalScreen } from '../screens/JournalScreen';
import { WinnerStill } from './SparResultCard';
import { StillCanvas } from './StillCanvas';
import { Scene } from './Scene';

/** Every soft pet drawn: the context it went on and the box its art may fill (its box, with its reach at the top and sides), in device px. */
const petBoxes = vi.hoisted(() => [] as { ctx: unknown; box: [number, number, number, number] }[]);
vi.mock('../../render/soft/softPetDraw', async (importActual) => {
  const actual = await importActual<typeof import('../../render/soft/softPetDraw')>();
  return {
    ...actual,
    drawSoftPet: (...a: Parameters<typeof actual.drawSoftPet>) => {
      const [ctx, , p, , x, y, size] = a;
      const m = actual.softPetMargin(p.stage) * size;
      const t = ctx.getTransform();
      petBoxes.push({ ctx, box: [t.a * (x - m) + t.e, t.d * (y - m) + t.f, t.a * (x + size + m) + t.e, t.d * (y + size) + t.f] });
      return actual.drawSoftPet(...a);
    },
  };
});

const m21 = m21Json as unknown as { coop: CoopState };
const ROWAN = '7f0c7f0c0001';
const SIZES: readonly Size[] = ['small', 'normal', 'chonky'];
const STAGES: readonly Stage[] = ['baby', 'adult'];
const KNOWN = SPECIES.filter((s) => s.id > 0);

/** Each canvas's own recording context; pictures are made on recording canvases, so a blit is recorded where it lands. */
let contexts: WeakMap<HTMLCanvasElement, ReturnType<typeof recordingCtx>>;

beforeEach(() => {
  petBoxes.length = 0;
  contexts = new WeakMap();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    if (!contexts.has(this)) contexts.set(this, recordingCtx());
    return contexts.get(this)!.ctx;
  } as never);
  setCanvasFactory((w, h) => ({ width: w, height: h, getContext: () => recordingCtx().ctx }) as unknown as HTMLCanvasElement);
});

afterEach(() => {
  cleanup();
  setCanvasFactory(undefined);
  clearPictures();
  vi.restoreAllMocks();
});

/** A copy of the fixture's coop. */
const coopOf = (): CoopState => JSON.parse(JSON.stringify(m21.coop)) as CoopState;

/** A pet like the fixture's Rowan, of `speciesId`, at `stage` and `size`. */
function petOf(speciesId: number, stage: Stage, size: Size, n: number): PetEntry {
  const e = JSON.parse(JSON.stringify(m21.coop.pets[ROWAN])) as PetEntry;
  const id = `c0${n.toString(16).padStart(6, '0')}00${speciesId.toString(16).padStart(2, '0')}`;
  e.pet = { ...e.pet, id, name: `Pet${n}`, stage, genes: { ...e.pet.genes, speciesId, formId: 1, patternId: 0, size }, lineage: [] };
  delete e.life.hat;
  return e;
}

/**
 * The canvases under `root` that painted something outside their backing store (or nothing at all), each with where
 * its paint went: a picture's blit counts whole, margin and all, so a blit inside the canvas is art the edge never cuts.
 */
function outside(root: Element): string[] {
  const bad: string[] = [];
  for (const c of root.querySelectorAll('canvas')) {
    const b = contexts.get(c)?.bounds();
    const tag = `${c.className} in "${c.closest('[aria-label], li')?.textContent ?? ''}"`;
    if (!b) bad.push(`${tag}: nothing painted`);
    else if (b.x0 < -1e-6 || b.y0 < -1e-6 || b.x1 > c.width + 1e-6 || b.y1 > c.height + 1e-6) {
      bad.push(`${tag}: ${b.x0},${b.y0} to ${b.x1},${b.y1} on ${c.width}×${c.height}`);
    }
  }
  return bad;
}

/** Waits until every soft canvas under `root` has painted (first paints may be spread over frames), then checks them. */
async function paintedInside(root: Element): Promise<void> {
  expect(root.querySelectorAll('canvas').length).toBeGreaterThan(0);
  await waitFor(() => {
    for (const c of root.querySelectorAll('canvas')) expect(contexts.get(c)?.bounds(), c.className).toBeTruthy();
  }, { timeout: 10_000 });
  expect(outside(root)).toEqual([]);
}

describe('stillCanvas', () => {
  it('is the box with STILL_REACH art px of room at its top and each side and none below, the box at (room, room)', () => {
    // the soft art's reach: 2 layout px of the stage's box, at the top and sides only (softPetDraw)
    expect(STILL_REACH).toBe(2);
    expect(softPetMargin('baby') * BABY_SIZE).toBe(STILL_REACH);
    expect(softPetMargin('adult') * ADULT_SIZE).toBe(STILL_REACH);
    expect(stillCanvas(16, 1)).toEqual({ w: 20, h: 18, x: 2, y: 2 });
    expect(stillCanvas(24, 1)).toEqual({ w: 28, h: 26, x: 2, y: 2 });
    expect(stillCanvas(48, 3)).toEqual({ w: 60, h: 54, x: 6, y: 6 });
  });
});

describe('StillCanvas', () => {
  it('lays its box out where a box-sized canvas would be: the room hangs over the top and sides, and draw gets the box', () => {
    const at: [number, number][] = [];
    const { container } = render(<StillCanvas box={16} px={1} css={3} label="" class="journal-art" draw={(_g, x, y) => void at.push([x, y])} />);
    const c = container.querySelector('canvas')!;
    expect(c.style.width).toBe('60px');
    expect(c.style.height).toBe('54px');
    expect(c.style.margin).toBe('-6px -6px 0px');
    expect(c.classList.contains('journal-art')).toBe(true);
    expect(at[0]).toEqual([2, 2]);
  });
});

describe('soft stills paint inside their canvases', () => {
  it('the Journal, every species found: each tile, and each species\' details (egg, baby and adult)', async () => {
    const c = coopOf();
    KNOWN.forEach((s, i) => (c.registry[`d0${String(i).padStart(6, '0')}`] = { shortId: `d0${String(i).padStart(6, '0')}`, name: `Met${i}`, speciesId: s.id, parents: [] }));
    const { container } = render(<JournalScreen c={c} tab="species" />);
    expect(container.querySelectorAll('.journal-tile:not(.unknown)')).toHaveLength(KNOWN.length);
    await paintedInside(container);
    for (const s of KNOWN) {
      fireEvent.click(within(container as HTMLElement).getByRole('button', { name: s.name }));
      const details = within(container as HTMLElement).getByRole('region', { name: `${s.name} details` });
      await paintedInside(details);
    }
  });

  it('the Journal, nothing found: every species\' silhouette, and every recipe row as a silhouette and as a still', async () => {
    const none = { ...coopOf(), pets: {}, registry: {}, rivals: [] } as CoopState;
    const first = render(<JournalScreen c={none} tab="species" />);
    expect(first.container.querySelectorAll('.journal-tile.unknown')).toHaveLength(KNOWN.length);
    await paintedInside(first.container);
    cleanup();
    const unknown = render(<JournalScreen c={none} tab="recipes" />);
    await paintedInside(unknown.container);
    cleanup();
    const all = coopOf();
    KNOWN.forEach((s, i) => (all.registry[`d0${String(i).padStart(6, '0')}`] = { shortId: `d0${String(i).padStart(6, '0')}`, name: `Met${i}`, speciesId: s.id, parents: [] }));
    const known = render(<JournalScreen c={all} tab="recipes" />);
    await paintedInside(known.container);
  });

  it('the family list: every species as a baby and an adult, small, normal and chonky', async () => {
    const c = coopOf();
    c.pets = {};
    let n = 0;
    for (const s of KNOWN) for (const stage of STAGES) for (const size of SIZES) {
      const e = petOf(s.id, stage, size, n++);
      c.pets[e.pet.id] = e;
    }
    const { container } = render(<JournalScreen c={c} tab="family" />);
    expect(container.querySelectorAll('.family-pet')).toHaveLength(KNOWN.length * STAGES.length * SIZES.length);
    await paintedInside(container);
  });

  it('the family tree: a pet of yours at its root, every species as a known ancestor, and unknown ones', async () => {
    const c = coopOf();
    const root = petOf(13, 'adult', 'chonky', 999);
    c.pets[root.pet.id] = root;
    const focus = root.pet.id.slice(0, 8);
    // each species as the parent (a known ancestor is drawn as its species' baby); its own parents are unknown ('?' eggs)
    for (const s of KNOWN) {
      c.registry.f0000001 = { shortId: 'f0000001', name: 'Anc', speciesId: s.id, parents: [] };
      root.pet.lineage = [{ shortId: 'f0000001', speciesId: s.id, name: 'Anc' }];
      const { container } = render(<JournalScreen c={c} tab="family" focus={focus} />);
      expect(container.querySelectorAll('.family-card.unknown').length, s.name).toBeGreaterThan(0);
      await paintedInside(container);
      cleanup();
    }
  });

  it('the spar result\'s winner: every species as a baby and an adult, small, normal and chonky', async () => {
    let n = 0;
    for (const s of KNOWN) for (const stage of STAGES) for (const size of SIZES) {
      const { container } = render(<WinnerStill pet={petOf(s.id, stage, size, n++).pet} />);
      await paintedInside(container);
      cleanup();
    }
  });
});

describe('the Scene: no pet\'s art is cut by the canvas edge', () => {
  const { w: W } = PET_CANVASES.scene;

  it('at every place its wander and sway can take it, in a coop of one to four of any stage and size; only a full coop is drawn in from the edge', () => {
    for (const stage of STAGES) for (const size of SIZES) {
      const pet = petOf(KNOWN[0]!.id, stage, size, 0).pet;
      const side = drawnSize(pet, 'scene');
      const scale = petScale(pet, 'scene');
      const unit = scale.zoom * sizeScale(size, scale.base);
      const reach = STILL_REACH * unit, sway = SWAY * unit;
      for (let count = 1; count <= 4; count++) {
        for (let i = 0; i < count; i++) {
          const lane = sceneLane(i, count);
          const range = sceneWander(lane, side, unit);
          const inset = sceneInset(lane, side, unit);
          const at = `${stage} ${size} ${i + 1} of ${count}`;
          // the box's furthest left and right (drawPet keeps it in its lane, here the lane moved by the inset)
          const left = Math.max(lane.x, range.x - sway) + inset;
          const right = Math.min(lane.x + lane.w, range.x + range.w + sway) + inset;
          expect(left - reach, at).toBeGreaterThanOrEqual(0);
          expect(right + reach, at).toBeLessThanOrEqual(W);
          if (count < 4) expect(inset, at).toBe(0);
          // never further in than its reach
          expect(Math.abs(inset), at).toBeLessThanOrEqual(reach);
        }
      }
    }
  });

  it.each([
    ['four chonky adults', 'adult', 'chonky'], ['four small adults', 'adult', 'small'], ['four chonky babies', 'baby', 'chonky'], ['four normal babies', 'baby', 'normal'],
  ] as const)('%s, a full coop: each pet paints inside the canvas, its tap box where it was', async (_name, stage, size) => {
    const pets = [0, 1, 2, 3].map((n) => petOf(KNOWN[n * 3]!.id, stage, size, n));
    for (const p of pets) p.life.sleeping = true; // asleep: each stays put, so a tap lands where the pet stands
    const onPet = vi.fn();
    const { container } = render(<Scene pets={pets} eggs={[]} notes={[]} awayCount={0} onPet={onPet} onNote={() => {}} />);
    const canvas = container.querySelector('canvas')!;
    await waitFor(() => expect(petBoxes.filter((b) => b.ctx === contexts.get(canvas)?.ctx).length).toBeGreaterThanOrEqual(4), { timeout: 10_000 });
    const boxes = petBoxes.filter((b) => b.ctx === contexts.get(canvas)!.ctx);
    for (const { box: [x0, y0, x1, y1] } of boxes) {
      expect(x0, `${x0},${y0} to ${x1},${y1} on ${canvas.width}×${canvas.height}`).toBeGreaterThanOrEqual(-1e-6);
      expect(y0).toBeGreaterThanOrEqual(-1e-6);
      expect(x1, `${x0},${y0} to ${x1},${y1} on ${canvas.width}×${canvas.height}`).toBeLessThanOrEqual(canvas.width + 1e-6);
      expect(y1).toBeLessThanOrEqual(canvas.height + 1e-6);
    }
    // The outer pets' art is drawn in from the edge, but their tap boxes are where they were: a tap across the canvas at
    // an outer pet's middle height opens that pet only inside its own lane, never in its neighbour's (where its art now
    // reaches), and the outer pets' tap boxes still reach the canvas's edges when they fill their lanes.
    Object.defineProperty(canvas, 'clientWidth', { value: W, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: PET_CANVASES.scene.h, configurable: true });
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: W, bottom: PET_CANVASES.scene.h, width: W, height: PET_CANVASES.scene.h, x: 0, y: 0, toJSON: () => ({}) });
    const tapAt = (x: number, y: number): string | undefined => {
      onPet.mockClear();
      fireEvent.click(canvas, { clientX: x, clientY: y });
      return onPet.mock.calls[0]?.[0] as string | undefined;
    };
    const side = drawnSize(pets[0]!.pet, 'scene');
    for (const i of [0, 3]) {
      const lane = sceneLane(i, 4), y = feetY('scene', i) - side / 2, id = pets[i]!.pet.id;
      const hits = Array.from({ length: W }, (_, x) => x + 0.5).filter((x) => tapAt(x, y) === id);
      expect(hits.length, `pet ${i}`).toBeGreaterThan(0);
      expect(Math.min(...hits), `pet ${i}`).toBeGreaterThanOrEqual(lane.x);
      expect(Math.max(...hits), `pet ${i}`).toBeLessThan(lane.x + lane.w);
      if (side >= lane.w) expect(tapAt(i === 0 ? 0.5 : W - 0.5, y), `pet ${i}`).toBe(id); // (chonky adults fill their lanes)
    }
  });
});
