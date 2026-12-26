import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SPECIES, TUNING } from '../data';
import type { Pet, Size, Stage } from '../core/types';

vi.mock('../render/overlays', () => ({ preloadOverlays: async () => {}, drawOverlay: () => {} }));
vi.mock('../render/expeditionArt', () => ({ preloadExpeditionArt: async () => {} }));
vi.mock('../render/gameArt', () => ({ preloadGameArt: async () => {} }));

const { ADULT_OVERLAY_SCALE, clampSpan, drawsAdultArt, preloadSprites, sizeScale, spriteSize } = await import('../render/petRenderer');
const { OVERLAY_HOME, SPARKLE_SPOTS, SWAY } = await import('../render/habits');
const { MIN_TAP_CSS, NARROWEST_SCENE_CSS, PET_CANVASES, SCENE_MIN_TAP, SCENE_ZOOM, SPAR_EDGE, STILL_REACH, canvasBounds, drawnReach, drawnSize, feetY, fitBase, petBase, petScale, reach, sceneBounds, sceneLane, sceneWander, tapBox } = await import('./layout');
type Key = keyof typeof PET_CANVASES;

beforeAll(async () => { await preloadSprites(); });

function pet(stage: Stage, size: Size, key = 'fox'): Pet {
  const s = SPECIES.find((d) => d.key === key)!;
  return {
    id: `t-${key}-${stage}-${size}`, name: 'T', seed: 0, stage,
    genes: { speciesId: s.id, formId: 1, patternId: 0, size, traits: [1, 2], favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit: 0, speech: 0, quirk: 0 },
    stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
    bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
    origin: { coopId: 'test', coopName: 'Test', how: 'hatched' },
  };
}

const SIZES: Size[] = ['small', 'normal', 'chonky'];
const KEYS = Object.keys(PET_CANVASES) as Key[];
const MOVING: Key[] = ['scene', 'pet', 'preview']; // drawn with drawPet: hops, peeks and overlays
const CENTRED: Key[] = ['pet', 'preview', 'sparResult'];
const NOT_LANE_CAPPED: Key[] = ['pet', 'preview', 'sparResult'];
const chonkyAdult = pet('adult', 'chonky');
// The fit tests run for every species with art, hybrids included as their art lands (PF4).
const ART_KEYS = SPECIES.map((s) => s.key);
const normalBaby = pet('baby', 'normal');

describe('PET_CANVASES', () => {
  it('every species with art, hybrids included, draws its adults with the 24 px adult art', () => {
    expect(ART_KEYS).toContain('emberfox');
    for (const species of ART_KEYS) expect(drawsAdultArt(pet('adult', 'normal', species)), species).toBe(true);
  });

  it.each(ART_KEYS)('a chonky adult fits every pet canvas: %s', (species) => {
    const chonkyAdult = pet('adult', 'chonky', species);
    for (const key of KEYS) {
      const c = PET_CANVASES[key];
      const size = drawnSize(chonkyAdult, key);
      expect(size, key).toBeLessThanOrEqual(c.ground);
      expect(c.ground, key).toBeLessThanOrEqual(c.h);
      expect(size, key).toBeLessThanOrEqual(c.w);
    }
    // In the Scene, the 4th pet stands nearest: its sprite must stay inside the canvas too.
    const baseline = feetY('scene', TUNING.coopSlots - 1);
    expect(baseline).toBe(PET_CANVASES.scene.ground + 8 + 3 * 8);
    expect(baseline - drawnSize(chonkyAdult, 'scene')).toBeGreaterThanOrEqual(0);
    expect(baseline).toBeLessThanOrEqual(PET_CANVASES.scene.h);
  });

  it.each(ART_KEYS)('hops, peeks, hearts, zzz and sparkles stay inside every moving canvas, for every pet: %s', (species) => {
    for (const key of MOVING) {
      const c = PET_CANVASES[key];
      const rows = key === 'scene' ? TUNING.coopSlots : 1;
      for (const stage of ['baby', 'adult'] as const) {
        for (const size of SIZES) {
          const p = pet(stage, size, species);
          const s = drawnSize(p, key);
          const r = drawnReach(p, key);
          const label = `${key} ${stage} ${size}`;
          for (let row = 0; row < rows; row++) {
            expect(feetY(key, row) - s - r.up, label).toBeGreaterThanOrEqual(0);
            expect(feetY(key, row) + r.down, label).toBeLessThanOrEqual(c.h);
          }
          if (key === 'pet') {
            // drawPet keeps the swaying sprite and every overlay spot (heart, zzz, each sparkle) on the canvas.
            const { base } = petScale(p, key);
            const unit = sizeScale(size, base);
            const k = drawsAdultArt(p) ? ADULT_OVERLAY_SCALE : 1;
            const b = canvasBounds(key);
            const x = Math.round((c.w - s) / 2);
            for (const dx of [-SWAY * unit, SWAY * unit]) {
              const px = clampSpan(x + dx, s, b.left, b.right);
              expect(px, `${label} dx ${dx}`).toBeGreaterThanOrEqual(0);
              expect(px + s, `${label} dx ${dx}`).toBeLessThanOrEqual(c.w);
            }
            for (const ox of [OVERLAY_HOME.dx, ...SPARKLE_SPOTS.map(([dx]) => dx)].map((dx) => Math.round(dx * k) * unit)) {
              const at = clampSpan(x + ox, 8 * unit, b.overlayLeft, b.overlayRight);
              expect(at, `${label} overlay ${ox}`).toBeGreaterThanOrEqual(0);
              expect(at + 8 * unit, `${label} overlay ${ox}`).toBeLessThanOrEqual(c.w);
            }
          } else if (CENTRED.includes(key)) {
            const x = Math.round((c.w - s) / 2);
            expect(x - r.left, label).toBeGreaterThanOrEqual(0);
            expect(x + s + r.right, label).toBeLessThanOrEqual(c.w);
          }
          if (key === 'scene') {
            // A full Coop: at either end of every lane, swaying either way, the sprite stays in its lane and
            // every overlay spot (heart, zzz, each sparkle) stays on the canvas, as drawPet clamps them.
            const { base, zoom } = petScale(p, key);
            const unit = zoom * sizeScale(size, base); // canvas px per sprite px
            const k = drawsAdultArt(p) ? ADULT_OVERLAY_SCALE : 1;
            const spots = [OVERLAY_HOME.dx, ...SPARKLE_SPOTS.map(([dx]) => dx)].map((dx) => Math.round(dx * k) * unit);
            for (let i = 0; i < TUNING.coopSlots; i++) {
              const lane = sceneLane(i, TUNING.coopSlots);
              const b = sceneBounds(lane, zoom);
              for (const x of [lane.x, lane.x + lane.w - s]) {
                for (const dx of [-SWAY * unit, SWAY * unit]) {
                  const px = zoom * clampSpan((x + dx) / zoom, s / zoom, b.left, b.right);
                  expect(px, `${label} lane ${i} x ${x} dx ${dx}`).toBeGreaterThanOrEqual(lane.x);
                  expect(px + s, `${label} lane ${i} x ${x} dx ${dx}`).toBeLessThanOrEqual(lane.x + lane.w);
                }
                for (const ox of spots) {
                  const at = zoom * clampSpan((x + ox) / zoom, (8 * unit) / zoom, b.overlayLeft, b.overlayRight);
                  expect(at, `${label} lane ${i} overlay ${ox}`).toBeGreaterThanOrEqual(0);
                  expect(at + 8 * unit, `${label} lane ${i} overlay ${ox}`).toBeLessThanOrEqual(c.w);
                }
              }
            }
          }
        }
      }
    }
  });

  it('a grown-up overlay reaches 1.5x as far as a baby one', () => {
    // A normal baby at base 3: heart 4 sprite px up. A normal adult: 6.
    expect(reach(normalBaby, 3).up).toBe(12);
    expect(reach(pet('adult', 'normal'), 3).up).toBe(18);
  });

  it.each(ART_KEYS)('every still canvas holds every pet: %s', (species) => {
    for (const key of KEYS.filter((k) => !MOVING.includes(k))) {
      for (const stage of ['baby', 'adult'] as const) {
        for (const size of SIZES) {
          const p = pet(stage, size, species);
          expect(drawnSize(p, key), `${key} ${stage} ${size}`).toBeLessThanOrEqual(PET_CANVASES[key].ground);
        }
      }
    }
  });

  it('four adults of any size stand side by side in the Scene, each with a 44 CSS px tap target', () => {
    const { w } = PET_CANVASES.scene;
    expect((SCENE_MIN_TAP * NARROWEST_SCENE_CSS) / w).toBeGreaterThanOrEqual(MIN_TAP_CSS);
    const widest = Math.max(...SIZES.map((size) => drawnSize(pet('adult', size), 'scene')));
    const tapW = (size: Size) => tapBox(0, 0, drawnSize(pet('adult', size), 'scene')).w;
    expect(widest * TUNING.coopSlots).toBeLessThanOrEqual(w);
    for (const size of SIZES) {
      expect(tapW(size), size).toBeGreaterThanOrEqual(SCENE_MIN_TAP);
      expect(tapW(size) * TUNING.coopSlots, size).toBeLessThanOrEqual(w);
    }
  });

  it('Coop lanes are disjoint and fill the width for 1 to 4 pets', () => {
    const { w } = PET_CANVASES.scene;
    for (let count = 1; count <= TUNING.coopSlots; count++) {
      const lanes = Array.from({ length: count }, (_, i) => sceneLane(i, count));
      expect(lanes[0]!.x, `${count}`).toBe(0);
      for (let i = 1; i < count; i++) expect(lanes[i]!.x, `${count} lane ${i}`).toBeGreaterThanOrEqual(lanes[i - 1]!.x + lanes[i - 1]!.w);
      expect(lanes[count - 1]!.x + lanes[count - 1]!.w, `${count}`).toBeLessThanOrEqual(w);
    }
  });

  it.each(ART_KEYS)('every pet, baby or adult, of every size gene fits its lane in a full Coop: %s', (species) => {
    const lane = sceneLane(0, TUNING.coopSlots);
    for (const stage of ['baby', 'adult'] as const) {
      for (const size of SIZES) expect(drawnSize(pet(stage, size, species), 'scene'), `${stage} ${size}`).toBeLessThanOrEqual(lane.w);
    }
  });

  it('growing up never looks like shrinking, on any canvas, for any size gene', () => {
    for (const key of KEYS) {
      for (const size of SIZES) {
        expect(drawnSize(pet('adult', size), key), `${key} ${size}`).toBeGreaterThanOrEqual(drawnSize(pet('baby', size), key));
      }
      // A normal adult is bigger than a normal baby, not just as big.
      expect(drawnSize(pet('adult', 'normal'), key), key).toBeGreaterThan(drawnSize(normalBaby, key));
    }
  });

  it('the size gene carries through: a chonky adult draws larger than a normal one wherever no lane caps it', () => {
    for (const key of NOT_LANE_CAPPED) {
      expect(drawnSize(chonkyAdult, key), key).toBeGreaterThan(drawnSize(pet('adult', 'normal'), key));
      expect(drawnSize(chonkyAdult, key), key).toBe(96); // 24 px art at base 3 + 1
    }
    // A full Coop's lanes cap every adult at 72 px.
    expect(drawnSize(chonkyAdult, 'scene')).toBe(72);
    expect(drawnSize(pet('adult', 'normal'), 'scene')).toBe(72);
  });

  it('the spar result card draws adults at 48, 72 and 96 px and babies at 32, 48 and 64', () => {
    expect(SIZES.map((size) => drawnSize(pet('adult', size), 'sparResult'))).toEqual([48, 72, 96]);
    expect(SIZES.map((size) => drawnSize(pet('baby', size), 'sparResult'))).toEqual([32, 48, 64]);
  });

  it('Coop tap targets are at least 44 CSS px and stay inside their lanes, so they never overlap', () => {
    expect((SCENE_MIN_TAP * NARROWEST_SCENE_CSS) / PET_CANVASES.scene.w).toBeGreaterThanOrEqual(MIN_TAP_CSS);
    for (let count = 1; count <= TUNING.coopSlots; count++) {
      for (let i = 0; i < count; i++) {
        const lane = sceneLane(i, count);
        for (const stage of ['baby', 'adult'] as const) {
          for (const size of SIZES) {
            const s = drawnSize(pet(stage, size), 'scene');
            for (const x of [lane.x, lane.x + (lane.w - s) / 2, lane.x + lane.w - s]) { // left edge, middle, right edge
              const box = tapBox(x, 50, s, lane);
              const label = `${count}/${i} ${stage} ${size} at ${x}`;
              expect(box.w, label).toBeGreaterThanOrEqual(SCENE_MIN_TAP);
              expect(box.h, label).toBeGreaterThanOrEqual(SCENE_MIN_TAP);
              expect(box.x, label).toBeGreaterThanOrEqual(lane.x);
              expect(box.x + box.w, label).toBeLessThanOrEqual(lane.x + lane.w);
            }
          }
        }
      }
    }
  });

  it('a tap target grows evenly about the sprite and never shrinks it', () => {
    const grow = (SCENE_MIN_TAP - 32) / 2;
    expect(tapBox(10, 20, 32)).toEqual({ x: 10 - grow, y: 20 - grow, w: SCENE_MIN_TAP, h: SCENE_MIN_TAP });
    expect(tapBox(10, 20, 72)).toEqual({ x: 10, y: 20, w: 72, h: 72 });
    const small = tapBox(100, 100, 16);
    expect(small.x + small.w / 2).toBe(108);
    expect(small.w).toBe(SCENE_MIN_TAP);
  });

  it('two adult fighters fit the arena without touching', () => {
    const { w } = PET_CANVASES.sparFight;
    for (const size of SIZES) {
      const p = pet('adult', size);
      expect(SPAR_EDGE + spriteSize(p, petBase(p, 'sparFight')), size).toBeLessThanOrEqual(w / 2);
    }
  });

  it('a small adult stays smaller than a normal one where the canvas has room', () => {
    const at = (size: Size, key: Key) => drawnSize(pet('adult', size), key);
    for (const key of KEYS) expect(at('small', key), key).toBeLessThanOrEqual(at('normal', key));
    expect(at('small', 'scene')).toBeLessThan(at('normal', 'scene'));
    expect(at('small', 'pet')).toBeLessThan(at('normal', 'pet'));
  });
});

describe('babies look the same as before', () => {
  it('babies look the same as before on the pet page', () => {
    expect(spriteSize(normalBaby, PET_CANVASES.pet.base)).toBe(48);
    // The canvas is stretched to the column width, so keeping M3's width keeps babies the same size on screen.
    expect(PET_CANVASES.pet.w).toBe(120);
  });

  it('babies keep their M3 size on every canvas (in the Coop, all but chonky)', () => {
    // M3 bases. The Scene doubled its resolution in the same CSS width, the pet page keeps M3's width, and the
    // preview and spar result canvases are shown at the same CSS px per canvas px as in M3 (2), so each is
    // the M3 size on screen. PF1 is relaxed
    // for the Coop only, where a chonky baby must fit its lane and stay no bigger than its adult self.
    const m3: Record<Key, { base: number; res: number }> = {
      scene: { base: 2, res: 2 }, pet: { base: 3, res: 1 },
      preview: { base: 3, res: 1 }, sparFight: { base: 2, res: 1 }, sparResult: { base: 3, res: 1 },
    };
    for (const key of KEYS) {
      for (const size of SIZES) {
        const baby = pet('baby', size);
        if (key === 'scene' && size === 'chonky') continue;
        expect(drawnSize(baby, key), `${key} ${size}`).toBe(m3[key].res * 16 * sizeScale(size, m3[key].base));
      }
    }
    // Small stays half a normal baby in the Coop: zooming keeps sizeScale's steps. A chonky baby is drawn
    // unzoomed at the largest base that fits its lane: 64 px (M3: 96), as big as a normal baby.
    expect(petScale(normalBaby, 'scene')).toEqual({ base: 2, zoom: SCENE_ZOOM });
    expect(drawnSize(pet('baby', 'small'), 'scene')).toBe(32);
    expect(petScale(pet('baby', 'chonky'), 'scene')).toEqual({ base: 3, zoom: 1 });
    expect(drawnSize(pet('baby', 'chonky'), 'scene')).toBe(64);
  });

  it('an adult still waiting for its art draws at baby size', () => {
    // spriteSize falls back to 16 px when the sheet is missing; petBase then treats it as a baby.
    const unknown = { ...pet('adult', 'normal'), genes: { ...pet('adult', 'normal').genes, speciesId: 999 } };
    expect(petBase(unknown, 'pet')).toBe(PET_CANVASES.pet.base);
    expect(petScale(unknown, 'scene').zoom).toBe(SCENE_ZOOM);
  });
});

describe('fitBase', () => {
  it('steps the base down until the sprite fits', () => {
    expect(fitBase(chonkyAdult, 2, 64)).toBe(1);
    expect(fitBase(normalBaby, 2, 64)).toBe(2);
  });

  it('anything with max 0 gets 0', () => {
    expect(fitBase(chonkyAdult, 3, 0)).toBe(0);
    expect(fitBase(normalBaby, 3, 0)).toBe(0);
  });
});

describe('sceneWander: the outer lanes keep the soft art clear of the canvas edges where they have room', () => {
  it('leaves the art (its box and STILL_REACH round it) on the canvas at either end, swaying either way, unless the lane lacks the slack (a full Coop only); never leaves its lane', () => {
    const { w } = PET_CANVASES.scene;
    const tight = new Set<number>();
    for (let count = 1; count <= TUNING.coopSlots; count++) {
      for (let i = 0; i < count; i++) {
        const lane = sceneLane(i, count);
        for (const stage of ['baby', 'adult'] as const) for (const size of SIZES) {
          const p = pet(stage, size);
          const s = drawnSize(p, 'scene');
          const { base, zoom } = petScale(p, 'scene');
          const unit = zoom * sizeScale(size, base);
          const r = sceneWander(lane, s, unit);
          const label = `${count}/${i} ${stage} ${size}`;
          expect(r.x, label).toBeGreaterThanOrEqual(lane.x);
          expect(r.x + r.w, label).toBeLessThanOrEqual(lane.x + lane.w);
          expect(r.w, label).toBeGreaterThanOrEqual(s);
          const room = (STILL_REACH + SWAY) * unit;
          if (lane.w - s < room * ((i === 0 ? 1 : 0) + (i === count - 1 ? 1 : 0))) { tight.add(count); continue; }
          for (const x of [r.x, r.x + r.w - s]) for (const dx of [-SWAY * unit, SWAY * unit]) {
            const px = zoom * clampSpan((x + dx) / zoom, s / zoom, lane.x / zoom, (lane.x + lane.w) / zoom);
            expect(px - STILL_REACH * unit, `${label} x ${x} dx ${dx}`).toBeGreaterThanOrEqual(0);
            expect(px + s + STILL_REACH * unit, `${label} x ${x} dx ${dx}`).toBeLessThanOrEqual(w);
          }
        }
      }
    }
    // only a full Coop's lanes (72 px: an adult fills one, a baby leaves 8) are too tight to give it all
    expect([...tight]).toEqual([TUNING.coopSlots]);
  });

  it('an inner lane, and an outer lane\'s inner side, are as before: the whole lane', () => {
    for (let count = 2; count <= TUNING.coopSlots; count++) {
      const s = drawnSize(normalBaby, 'scene');
      expect(sceneWander(sceneLane(0, count), s, 4).x + sceneWander(sceneLane(0, count), s, 4).w).toBe(sceneLane(0, count).x + sceneLane(0, count).w);
      const last = sceneLane(count - 1, count);
      expect(sceneWander(last, s, 4).x).toBe(last.x);
      if (count > 2) expect(sceneWander(sceneLane(1, count), s, 4)).toEqual(sceneLane(1, count));
    }
  });
});
