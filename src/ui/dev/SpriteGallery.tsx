import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DANCE_RULES, DECOR, HABITS, HATS, HOP_RULES, KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, PALETTE, PLACES, SNACK_RULES, SPECIES, STACK_RULES } from '../../data';
import type { KeeperOption } from '../../data';
import type { SpeciesDef } from '../../data';
import type { Egg, KeeperLook, Pet, PetEntry, Size, Stage } from '../../core/types';
import type { Plan, SparPayload } from '../../core/sharecode';
import { simulateSpar, type SparResult } from '../../core/spar';
import { ADULT_SIZE, EGG_FRAME_ORDER, FRAME_ORDER } from '../../render/sprites';
import type { EggFrameKey, FrameKey } from '../../render/sprites';
import { drawHat, drawHatIcon } from '../../render/hats';
import { drawEgg, drawPet, drawPetStill, drawSilhouette, eggFormOf, sizeScale, spriteSize } from '../../render/petRenderer';
import { drawOverlay } from '../../render/overlays';
import { HOP_RISE, type OverlayKey } from '../../render/habits';
import { EXPEDITION_ICONS, drawExpeditionIcon } from '../../render/expeditionArt';
import { GAME_SPRITES, drawGameSprite, faceSprite } from '../../render/gameArt';
import { drawCopyLight, drawDanceFlash, drawGameField, drawPatienceBar, drawStackGround, drawStackHills, drawStackRock, drawThoughtBubble } from '../../render/soft/softGameArt';
import { ARENA_PROPS, SPAR_ICONS, drawArena, drawSparIcon, preloadSparArt } from '../../render/sparArt';
import { drawPostcard } from '../../render/postcard';
import { drawArenaProp } from '../../render/soft/softArena';
import { setCanvasDensity } from '../../render/soft/softCache';
import type { ArenaProp, SparIcon } from '../../render/sparArt';
import { FESTIVAL_LOOKS } from '../../render/festivalArt';
import { SEASON_LOOKS } from '../../render/scenery';
import type { SeasonKey } from '../../data/seasons';
import { drawDecor } from '../../render/decorArt';
import { KEEPER_BLOCKS, drawKeeper } from '../../render/keeperArt';
import { ambientSprites } from '../../render/soft/softAmbient';
import { softDensity } from '../../render/soft/softKit';
import { beak, body, eggPath, faceMask, gill, limb, oval, patch, petTones, spines, tail, tailBands, tailPath, toes, tone, wing, type Pt } from '../../render/soft/softPet';
import { drawSoftPet, softPetSilhouette } from '../../render/soft/softPetDraw';
import { drawSoftEgg } from '../../render/soft/softEgg';
import { SOFT_HAT_RISE } from '../../render/soft/softHats';
import { SOFT_SPECIES } from '../../render/soft/pets';
import { SOFT_THINGS, THING_BOX, drawSoftThing, paintSoftThing } from '../../render/soft/softThings';
import { decorSprites, drawWorldFrame, thingSprites, type ThingState } from '../../render/worldScene';
import { AREAS, type AreaKey } from '../../world/area';
import { TILE, WORLD_P, type Facing } from '../../world/grid';
import type { DecorPlacement } from '../../data';
import { Scene, drawBackdrop } from '../components/Scene';
import { PetPreviewCard } from '../components/PetPreviewCard';
import { SparFight } from '../components/SparFight';
import { MoveIcon } from '../components/sparParts';
import { PET_CANVASES, feetY, petBase } from '../layout';
import { oldEggAt, oldHatAt, oldHatIconAt, oldIconAt, oldPetAt } from './oldArt';

// Dev-only page (#/dev/sprites), never in the production build: the art at phone scale, in page order.
// - Soft art: the world draws each area's soft ground, in every season and with seasons off, as drawWorldFrame draws it,
//   then with its soft things on it, then every soft thing in every season on a plain ground, then the keeper (every
//   hairstyle, hair colour, skin and shirt; every facing and walk frame; standing in the Yard at phone size), then the
//   decor (every piece at its true icon size on grass, a button and a pressed button; at 72 px; and all ten Yard spots
//   filled, at phone scale). It ends with a live, moving preview of each area (still under reduced motion, paused while
//   off screen).
// - Soft art: the pets (phase 2) shows every species: old beside new for every form at 6x, every frame and pattern of
//   every form, Baby and Adult, at 3x, at true size on grass (small, normal and chonky; the world's base 2 and the
//   mini-games' base 0), in the Yard at phone size with the keeper, and on the pet card; then the kit's parts and every
//   species together, with their silhouettes. Soft art: the eggs (old above new, true sizes, the nest) and Soft art: the
//   hats (every hat old beside new on every species, every hat in every frame on four, a few hats on every species, true
//   sizes, mirrored, the tightest canvas, the Yard) follow. The old art is built from its text grids in art/old/
//   (oldArt.ts), at dev time only.
// - Soft art: the icons (phase 3) shows the four overlays, the eight spar icons and the seven trip icons at 8x, old
//   above new; at true size (1x and 2x) on the grounds they show on; in the Coop (zzz, sparkle and heart over pets, the
//   runaways' notes, the signpost) under its zoom; and in the arena at a spar's beats (every move, a flinch, a hit, a
//   critical hit, the shield and the ribbon), played by the real SparFight.
// - Then the pixel art still in the game (the arena, festivals, seasons, decor in the Scene, games), and each species'
//   size × habit grid with its egg, animated.
// `?still=<name>` in the address shows just that one still (scripts/soft-stills.mjs).

const SCALE = 4;
const SIZES: readonly Size[] = ['small', 'normal', 'chonky'];
const OVERLAYS: readonly OverlayKey[] = ['heart', 'zzz', 'sparkle', 'note'];
const BG = '#cfe7e0';
const INK = '#3d2b40';

function fakeEntry(species: SpeciesDef, stage: Stage, formId: number, patternId: number, size: Size, habit: number, seed: number): PetEntry {
  return {
    pet: {
      id: `dev-${species.key}-${seed}`, name: 'Dev', seed, stage,
      genes: {
        speciesId: species.id, formId, patternId, size, traits: [1, 2],
        favFood: 1, hatedFood: 2, favGame: 0, fear: 0, habit, speech: 0, quirk: 0,
      },
      stats: { brawn: 50, speed: 50, wits: 50, charm: 50 },
      bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
      origin: { coopId: 'dev', coopName: 'Dev', how: 'hatched' },
    },
    life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: false },
  };
}

function fakeEgg(species: SpeciesDef, hatching: boolean): Egg {
  return {
    id: `dev-egg-${species.key}`, speciesId: species.id, parents: [], hatchSeed: 0,
    origin: { coopId: 'dev', coopName: 'Dev', how: 'hatched' },
    incubating: hatching, arrivedAt: 0,
    ...(hatching ? { hatchAt: 0 } : {}), // hatchAt in the past: drawEgg shows the crack frame
  };
}

/** A soft canvas `w` × `h` shown `css` times as wide, at the screen's soft density, set up as PixelCanvas sets one. */
function softSetup(canvas: HTMLCanvasElement | null, w: number, h: number, css = 1): CanvasRenderingContext2D | null {
  if (!canvas) return null;
  const d = softDensity() * css;
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.imageSmoothingEnabled = true;
  setCanvasDensity(ctx, d);
  return ctx;
}

function setup(canvas: HTMLCanvasElement | null, w: number, h: number): CanvasRenderingContext2D | null {
  if (!canvas) return null;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

/** Animated grid: rows are sizes, columns are habits; forms and patterns rotate across cells. */
function HabitGrid({ species }: { species: SpeciesDef }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = 16 * (SCALE + 1) + 32;
  useEffect(() => {
    const ctx = setup(ref.current, cell * HABITS.length + cell, cell * SIZES.length);
    if (!ctx) return;
    const pets = SIZES.flatMap((size, row) => HABITS.map((h, col) => ({
      entry: fakeEntry(species, 'baby', species.forms[col % species.forms.length]!.id, species.patterns[(row + col) % species.patterns.length]!.id, size, h.id, 1000 * (row * 8 + col)),
      x: col * cell + 16, y: row * cell + 28,
    })));
    const eggs = [fakeEgg(species, false), fakeEgg(species, true)];
    let raf = 0;
    const frame = (t: number) => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      for (const p of pets) drawPet(ctx, p.entry, p.x, p.y, SCALE, t, false);
      eggs.forEach((egg, i) => drawEgg(ctx, egg, HABITS.length * cell + 16, i * cell + 28, SCALE, t));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [species]);
  return (
    <figure>
      <canvas ref={ref} />
      <figcaption>
        Rows: {SIZES.join(', ')}. Columns: {HABITS.map((h) => h.name).join(', ')}, then the egg (wobbling, hatching).
      </figcaption>
    </figure>
  );
}

/** Spar figures drop the default side margin so the strips fit a 390 px phone. */
const SPAR_FIGURE = { margin: '8px 0' };

const ARENA_W = 144;
const ARENA_H = 84;

/** The arena with one event prop (or none), animated, shown at 2×. */
function ArenaView({ prop }: { prop: ArenaProp | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = softSetup(ref.current, ARENA_W, ARENA_H, 2);
    if (!ctx) return;
    let raf = 0;
    const frame = (t: number) => {
      drawArena(ctx, ARENA_W, ARENA_H, prop, t, false);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [prop]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas ref={ref} style={{ width: `${ARENA_W * 2}px` }} />
      <figcaption>Arena: {prop ?? 'no event'}.</figcaption>
    </figure>
  );
}

function SparSection() {
  return (
    <section>
      <h2>Spar arena</h2>
      {[null, ...ARENA_PROPS].map((prop) => <ArenaView key={prop ?? 'none'} prop={prop} />)}
    </section>
  );
}

/** One festival's yard decoration over the Coop backdrop, at the Coop's own size, animated. */
function FestivalView({ festival, season }: { festival?: string; season?: SeasonKey }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h, ground, base } = PET_CANVASES.scene;
  useEffect(() => {
    const ctx = softSetup(ref.current, w, h);
    if (!ctx) return;
    let raf = 0;
    const frame = (t: number) => {
      drawBackdrop(ctx, w, h, ground, base, t, false, festival, season);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [festival, season, w, h, ground, base]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas ref={ref} style={{ width: `${w}px`, maxWidth: '100%' }} />
      <figcaption>{season ?? 'no season'}{festival ? `, with the ${festival} ${FESTIVAL_LOOKS[festival]!.deco}` : ''}.</figcaption>
    </figure>
  );
}

/** Each season's yard, then one with a festival's decoration drawn on top, to check they stack. */
function SeasonSection() {
  const seasons = Object.keys(SEASON_LOOKS) as SeasonKey[];
  return (
    <section>
      <h2>Seasons</h2>
      {seasons.map((key) => <FestivalView key={key} season={key} />)}
      <FestivalView festival="kitchen-fair" season="winter" />
    </section>
  );
}

/** Every spot filled: two hilltop pieces and eight ground pieces, picked from `seed` so each yard shows different ones. */
function fullYard(seed: number): DecorPlacement[] {
  const back = DECOR.filter((d) => d.spot === 'back');
  const ground = DECOR.filter((d) => d.spot === 'ground');
  return [
    ...[0, 1].map((slot) => ({ slot, decorId: back[(seed + slot) % back.length]!.id })),
    ...[2, 3, 4, 5, 6, 7, 8, 9].map((slot) => ({ slot, decorId: ground[(seed * 5 + slot * 3) % ground.length]!.id })),
  ];
}

/** `count` normal adults (or babies, `stage`) of different species, as a coop's pets: the usual full coop is four adults. */
function yardPets(count: number, seed: number, stage: Stage = 'adult'): PetEntry[] {
  const keys = SPECIES.map((sp) => sp.key);
  return Array.from({ length: count }, (_, i) => {
    const species = SPECIES.find((sp) => sp.key === keys[(seed * 3 + i * 5) % keys.length])!;
    return fakeEntry(species, stage, species.forms[0]!.id, species.patterns[0]!.id, 'normal', 0, 7000 + seed * 10 + i);
  });
}

/**
 * The real Scene over a season and a festival, with all ten spots filled (or `empty`), and `pets` pets (four by
 * default: the usual full coop), so the pieces can be checked beside the pets in Scene's own draw order.
 */
function DecorYard({ festival, season, seed, empty = false, pets = 4 }: { festival?: string; season?: SeasonKey; seed: number; empty?: boolean; pets?: number }) {
  const { w } = PET_CANVASES.scene;
  return (
    <figure style={SPAR_FIGURE} data-yard={`${season ?? 'none'}-${festival ?? 'none'}-${empty ? 'empty' : 'full'}-${pets}`}>
      <div style={{ width: `${w + 72}px`, maxWidth: '100%' }}>
        <Scene pets={yardPets(pets, seed)} eggs={[]} notes={[]} awayCount={0} onPet={() => {}} onNote={() => {}}
          {...(festival ? { festival } : {})} {...(season ? { season } : {})} {...(empty ? {} : { decor: fullYard(seed) })} />
      </div>
      <figcaption>{season ?? 'no season'}{festival ? `, with the ${festival} ${FESTIVAL_LOOKS[festival]!.deco}` : ''}, {empty ? 'no decorations' : 'every spot filled'}, {pets} {pets === 1 ? 'pet' : 'pets'}.</figcaption>
    </figure>
  );
}

/** Yards with all ten spots filled in each season, one with a festival on top, and the fewest and emptiest. (The soft pieces on their own are in Soft art: the world.) */
function DecorSection() {
  const seasons = Object.keys(SEASON_LOOKS) as SeasonKey[];
  return (
    <section>
      <h2>Decor</h2>
      {seasons.map((key, i) => <DecorYard key={key} season={key} seed={i} />)}
      <DecorYard festival="kitchen-fair" season="winter" seed={5} />
      <DecorYard season="winter" seed={3} pets={1} />
      <DecorYard season="summer" seed={1} empty />
    </section>
  );
}

const DEFAULT_LOOK: KeeperLook = { skin: 0, hair: 0, hairColor: 0, shirt: 0 };
const FACINGS: readonly Facing[] = ['down', 'up', 'right', 'left'];
const KEEPER_TABLES: readonly [keyof KeeperLook, readonly KeeperOption[]][] = [
  ['skin', KEEPER_SKINS], ['hair', KEEPER_HAIRSTYLES], ['hairColor', KEEPER_HAIR_COLORS], ['shirt', KEEPER_SHIRTS],
];

/** Every keeper option (the default look with one field changed): two rows each, down and up, then right and left, frames 0-2. */
function KeeperStrip() {
  const ref = useRef<HTMLCanvasElement>(null);
  const p = 2;
  const cell = KEEPER_BLOCKS * p + 2;
  const looks = KEEPER_TABLES.flatMap(([field, rows]) => rows.map((o, i) => ({ look: { ...DEFAULT_LOOK, [field]: i }, label: `${field} ${o.name}` })));
  useEffect(() => {
    const ctx = setup(ref.current, cell * 6, cell * 2 * looks.length);
    if (!ctx) return;
    ctx.fillStyle = '#b4d98a';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    looks.forEach(({ look }, r) => FACINGS.forEach((facing, j) => ([0, 1, 2] as const).forEach((f) => {
      drawKeeper(ctx, look, ((j % 2) * 3 + f) * cell + 1, (r * 2 + Math.floor(j / 2)) * cell + 1, p, facing, f, 1);
    })));
  }, [cell]);
  return <figure style={SPAR_FIGURE}><canvas ref={ref} /><figcaption>Keeper rows, two each: {looks.map((l) => l.label).join(', ')}.</figcaption></figure>;
}

const STILL_SEASONS: readonly (SeasonKey | undefined)[] = [undefined, 'spring', 'summer', 'autumn', 'winter'];
const STILL_AREAS: readonly AreaKey[] = ['yard', 'meadow', 'orchard'];
/** Grass shown past the area on every side, to check the ground joins the grass beyond it. */
const STILL_PAD = 48;
/** A phone's view, centred on the area across and down, as the world screen shows it. */
const PHONE = { w: 360, h: 740 };

interface StillSpec { area: AreaKey; season?: SeasonKey; things: boolean; phone: boolean }
const stillName = (s: StillSpec): string => `${s.area}-${s.season ?? 'off'}${s.phone ? '-phone' : s.things ? '-things' : ''}`;
const STILLS: readonly StillSpec[] = STILL_AREAS.flatMap((area) => [
  ...STILL_SEASONS.map((season) => ({ area, season, things: false, phone: false })),
  ...STILL_SEASONS.map((season) => ({ area, season, things: true, phone: false })),
  ...(['summer', 'winter'] as const).map((season) => ({ area, season, things: true, phone: true })),
]);

/** The things' states in a still: every bed state but empty, one bush and one fruit tree bare, the rest full. */
const stillState = (season?: SeasonKey): ThingState => ({
  bed: (slot) => (['ripe', 'growing', 'dry'] as const)[slot % 3]!,
  bushReady: (slot) => slot !== 1 && slot !== 6,
  treeReady: (slot) => slot !== 1,
  season,
});
/** Two eggs warming in the nest, to see them sit in it. */
const STILL_EGGS: readonly Egg[] = [SPECIES[0]!, SPECIES[3]!].map((sp) => ({ ...fakeEgg(sp, false), incubating: true }));

/** One still: the area through drawWorldFrame at the screen's soft density, its soft things on it if asked. */
function SoftStill({ spec, alone = false }: { spec: StillSpec; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const A = AREAS[spec.area];
  const view = spec.phone ? PHONE : { w: A.px.w + 2 * STILL_PAD, h: A.px.h + 2 * STILL_PAD };
  const cam = spec.phone ? { x: Math.round((A.px.w - PHONE.w) / 2), y: Math.round((A.px.h - PHONE.h) / 2) } : { x: -STILL_PAD, y: -STILL_PAD };
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(view.w * d);
    canvas.height = Math.round(view.h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    drawWorldFrame(ctx, cam, view, spec.season, spec.things ? thingSprites(A.things, cam, STILL_EGGS, 0, stillState(spec.season)) : [], A);
    canvas.dataset.ready = '1';
  }, [spec]);
  const name = stillName(spec);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={name}
        // alone, at its true size outside the app's narrow column; in the gallery, shrunk to fit, keeping its shape
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${view.w}px`, height: `${view.h}px` } : { width: `${view.w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{name}</figcaption>
    </figure>
  );
}

/** A sheet of soft things: every thing in each of its seasons, row by row, at `zoom` times its world size. */
interface SheetSpec { name: string; zoom: number; seasons: readonly (SeasonKey | undefined)[]; width: number }
const SHEETS: readonly SheetSpec[] = [
  { name: 'things', zoom: 1, seasons: STILL_SEASONS, width: 700 },
  ...(['summer', 'spring', 'autumn', 'winter'] as const).map((season) => ({ name: `things-x2-${season}`, zoom: 2, seasons: [season], width: 720 })),
];
const SHEET_GAP = 6;
const SHEET_LABEL = 14;
const SHEET_BG = '#e3ead9';

/** Where each thing sits on a sheet: things flow left to right, a new row when the next would pass `width`. */
function sheetLayout(spec: SheetSpec) {
  const z = spec.zoom;
  const cells: { art: (typeof SOFT_THINGS)[number]; season?: SeasonKey; x: number; y: number }[] = [];
  let y = 0;
  for (const season of spec.seasons) {
    y += SHEET_LABEL;
    let x = SHEET_GAP, rowH = 0;
    for (const art of SOFT_THINGS) {
      const b = THING_BOX[art];
      if (x + b.w * z > spec.width && x > SHEET_GAP) {
        y += rowH + SHEET_GAP;
        x = SHEET_GAP;
        rowH = 0;
      }
      cells.push({ art, season, x, y });
      x += b.w * z + SHEET_GAP;
      rowH = Math.max(rowH, b.h * z);
    }
    y += rowH + SHEET_GAP;
  }
  return { cells, w: spec.width, h: y };
}

function ThingSheet({ spec, alone = false }: { spec: SheetSpec; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { cells, w, h } = sheetLayout(spec);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = SHEET_BG;
    ctx.fillRect(0, 0, w, h);
    ctx.font = '10px monospace';
    ctx.fillStyle = INK;
    let last: string | undefined = '-';
    for (const c of cells) {
      if ((c.season ?? 'off') !== last) {
        last = c.season ?? 'off';
        ctx.fillText(`${last} (seasons ${c.season ? 'on' : 'off'})`, SHEET_GAP, c.y - 3);
      }
      const b = THING_BOX[c.art];
      // the thing's box, faint, to see that nothing spills out of it
      ctx.strokeStyle = 'rgba(61,43,64,0.12)';
      ctx.lineWidth = 1 / d;
      ctx.strokeRect(c.x, c.y, b.w * spec.zoom, b.h * spec.zoom);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(spec.zoom, spec.zoom);
      paintSoftThing(ctx, c.art, c.season);
      ctx.restore();
    }
    canvas.dataset.ready = '1';
  }, [spec]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={spec.name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${w}px`, height: `${h}px` } : { width: `${w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{spec.name}: {SOFT_THINGS.join(', ')}, at {spec.zoom}x.</figcaption>
    </figure>
  );
}


// ---------- keeper stills ----------

const KEEPER_GRASS = '#7ccf70';
const KEEPER_GAP = 4;
const KEEPER_LABEL = 14;
const ALL_FACINGS: readonly Facing[] = ['down', 'up', 'right', 'left'];
/** The mock-up's keeper: warm skin, ginger hair, a rose shirt. */
const MOCKUP_LOOK: KeeperLook = { skin: 1, hair: 2, hairColor: 2, shirt: 0 };

/** A keeper sheet at block size p (2 is the world's 48 px keeper): what each cell holds, row by row under its label. */
interface KeeperCell { look: KeeperLook; facing: Facing; frame: 0 | 1 | 2 }
interface KeeperSection { label: string; rows: readonly (readonly KeeperCell[])[] }
const KEEPER_SECTIONS: readonly KeeperSection[] = [
  {
    label: 'hairstyles: down, up, right, left; frames 0 1 2',
    rows: KEEPER_HAIRSTYLES.map((_, hair) => ALL_FACINGS.flatMap((facing) => ([0, 1, 2] as const).map((frame) => ({ look: { ...MOCKUP_LOOK, hair }, facing, frame })))),
  },
  {
    label: 'hair colours, each down and right',
    rows: KEEPER_HAIRSTYLES.map((_, hair) => KEEPER_HAIR_COLORS.flatMap((_c, hairColor) => (['down', 'right'] as const).map((facing) => ({ look: { skin: 0, hair, hairColor, shirt: 1 }, facing, frame: 0 as const })))),
  },
  {
    label: 'skins (rows) and shirts, each down and up',
    rows: KEEPER_SKINS.map((_, skin) => KEEPER_SHIRTS.flatMap((_s, shirt) => (['down', 'up'] as const).map((facing) => ({ look: { skin, hair: skin, hairColor: (skin + shirt) % KEEPER_HAIR_COLORS.length, shirt }, facing, frame: 0 as const })))),
  },
];
/** The walk, big: each facing's frames in the order the keeper creator flips them (0, 1, 0, 2). */
const WALK_ORDER: readonly (0 | 1 | 2)[] = [0, 1, 0, 2];
const KEEPER_WALK_SECTIONS: readonly KeeperSection[] = [{
  label: 'walk: frames 0 1 0 2',
  rows: ALL_FACINGS.map((facing) => WALK_ORDER.map((frame) => ({ look: MOCKUP_LOOK, facing, frame }))),
}];
interface KeeperSheetSpec { name: string; p: number; sections: readonly KeeperSection[] }
const KEEPER_SHEETS: readonly KeeperSheetSpec[] = [
  { name: 'keeper', p: 2, sections: KEEPER_SECTIONS },
  { name: 'keeper-x2', p: 4, sections: KEEPER_SECTIONS },
  { name: 'keeper-walk', p: 6, sections: KEEPER_WALK_SECTIONS },
];

function KeeperSheet({ spec, alone = false }: { spec: KeeperSheetSpec; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = KEEPER_BLOCKS * spec.p;
  const cell = size + KEEPER_GAP;
  const cols = Math.max(...spec.sections.flatMap((sec) => sec.rows.map((r) => r.length)));
  const w = KEEPER_GAP + cols * cell;
  const h = spec.sections.reduce((t, sec) => t + KEEPER_LABEL + sec.rows.length * cell, 0) + KEEPER_GAP;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = KEEPER_GRASS;
    ctx.fillRect(0, 0, w, h);
    ctx.font = '10px monospace';
    let y = 0;
    for (const sec of spec.sections) {
      ctx.fillStyle = INK;
      ctx.fillText(sec.label, KEEPER_GAP, y + KEEPER_LABEL - 4);
      y += KEEPER_LABEL;
      for (const row of sec.rows) {
        row.forEach((c, i) => {
          const x = KEEPER_GAP + i * cell;
          // the keeper's box, faint, to see that nothing spills out of it
          ctx.strokeStyle = 'rgba(61,43,64,0.14)';
          ctx.lineWidth = 1 / d;
          ctx.strokeRect(x, y, size, size);
          drawKeeper(ctx, c.look, x, y, spec.p, c.facing, c.frame, d);
        });
        y += cell;
      }
    }
    canvas.dataset.ready = '1';
  }, [spec]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={spec.name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${w}px`, height: `${h}px` } : { width: `${w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{spec.name}: the keeper at block size {spec.p} ({size} px).</figcaption>
    </figure>
  );
}

/** Keepers placed in the Yard as the world places them: feet on a tile's centre plus 8 px, box KEEPER_BLOCKS · WORLD_P. */
const YARD_KEEPERS: readonly { tx: number; ty: number; look: KeeperLook; facing: Facing; frame: 0 | 1 | 2 }[] = [
  { tx: 12, ty: 6, look: MOCKUP_LOOK, facing: 'down', frame: 0 },
  { tx: 17, ty: 6, look: { skin: 3, hair: 1, hairColor: 0, shirt: 1 }, facing: 'right', frame: 1 },
  { tx: 15, ty: 9, look: { skin: 0, hair: 3, hairColor: 3, shirt: 3 }, facing: 'up', frame: 2 },
  { tx: 18, ty: 12, look: { skin: 2, hair: 0, hairColor: 1, shirt: 5 }, facing: 'left', frame: 0 },
  { tx: 14, ty: 13, look: { skin: 1, hair: 2, hairColor: 4, shirt: 4 }, facing: 'right', frame: 2 },
];
const KEEPER_YARD_STILLS: readonly { name: string; season: SeasonKey }[] = [
  { name: 'keeper-yard-phone', season: 'summer' },
  { name: 'keeper-yard-phone-winter', season: 'winter' },
];

/** The Yard at phone size with the house, a tree and its things, and keepers standing among them, to judge the scale. */
function KeeperYardStill({ name, season, alone = false }: { name: string; season: SeasonKey; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const A = AREAS.yard;
  const view = PHONE;
  // across: the house's right side and the tree at its right; down: centred on the area, as the phone stills
  const cam = { x: 316, y: Math.round((A.px.h - PHONE.h) / 2) };
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(view.w * d);
    canvas.height = Math.round(view.h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const px = KEEPER_BLOCKS * WORLD_P;
    const sprites = [
      ...thingSprites(A.things, cam, STILL_EGGS, 0, stillState(season)),
      ...YARD_KEEPERS.map((k) => {
        const feet = k.ty * TILE + TILE / 2 + 8;
        const x = k.tx * TILE + TILE / 2 - px / 2 - cam.x;
        return { feet, draw: (g: CanvasRenderingContext2D) => drawKeeper(g, k.look, x, feet - px - cam.y, WORLD_P, k.facing, k.frame) };
      }),
      // a ball by the door, for size
      { feet: 7 * TILE, draw: (g: CanvasRenderingContext2D) => drawSoftThing(g, 'ball', 13 * TILE + 20 - cam.x, 7 * TILE - cam.y) },
    ];
    drawWorldFrame(ctx, cam, view, season, sprites, A);
    canvas.dataset.ready = '1';
  }, [name]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${view.w}px`, height: `${view.h}px` } : { width: `${view.w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{name}: keepers in the Yard by the house and a tree, at phone size.</figcaption>
    </figure>
  );
}

// ---------- decor stills ----------

/**
 * A decor sheet: every piece at `size` px, `per` to a row, once on each background. The 24 px sheet is the pieces at
 * their true size in lists and in the world (an icon draws the same picture), on the Yard's grass, a list button
 * (--sand) and a pressed button (--plum).
 */
interface DecorSheetSpec { name: string; size: number; per: number; grounds: readonly string[] }
const DECOR_SHEETS: readonly DecorSheetSpec[] = [
  { name: 'decor', size: 24, per: 10, grounds: [KEEPER_GRASS, '#f3e2c4', '#3d2b40'] },
  { name: 'decor-x3', size: 72, per: 5, grounds: [SHEET_BG] },
];
const DECOR_GAP = 8;

function DecorSheet({ spec, alone = false }: { spec: DecorSheetSpec; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = spec.size + DECOR_GAP;
  const rows = Math.ceil(DECOR.length / spec.per);
  const band = rows * cell + DECOR_GAP;
  const w = DECOR_GAP + spec.per * cell;
  const h = band * spec.grounds.length;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    spec.grounds.forEach((ground, b) => {
      ctx.fillStyle = ground;
      ctx.fillRect(0, b * band, w, band);
      DECOR.forEach((piece, i) => {
        const x = DECOR_GAP + (i % spec.per) * cell;
        const y = b * band + DECOR_GAP + Math.floor(i / spec.per) * cell;
        if (spec.size > 24) {
          // the piece's square, faint, to see that nothing spills out of it
          ctx.strokeStyle = 'rgba(61,43,64,0.14)';
          ctx.lineWidth = 1 / d;
          ctx.strokeRect(x, y, spec.size, spec.size);
        }
        drawDecor(ctx, piece.id, x, y, spec.size / 12, spec.size, d);
      });
    });
    canvas.dataset.ready = '1';
  }, [spec]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={spec.name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${w}px`, height: `${h}px` } : { width: `${w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{spec.name}: {DECOR.map((d) => d.name).join(', ')}, at {spec.size} px.</figcaption>
    </figure>
  );
}

/** The Yard with all ten spots filled (DECOR ids by spot), its things and the keeper, at phone scale (1 CSS px per world px). */
interface DecorYardSpec { name: string; season: SeasonKey; ids: readonly number[]; phone: boolean }
const DECOR_YARD_STILLS: readonly DecorYardSpec[] = [
  { name: 'decor-yard', season: 'summer', ids: [6, 15, 1, 2, 3, 4, 5, 7, 8, 9], phone: false },
  { name: 'decor-yard-autumn', season: 'autumn', ids: [16, 6, 10, 11, 12, 13, 14, 17, 18, 19], phone: false },
  { name: 'decor-yard-winter', season: 'winter', ids: [15, 16, 20, 12, 11, 1, 3, 5, 18, 9], phone: false },
  { name: 'decor-yard-phone', season: 'summer', ids: [16, 15, 20, 19, 13, 10, 11, 14, 17, 18], phone: true },
];

function DecorYardStill({ spec, alone = false }: { spec: DecorYardSpec; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const A = AREAS.yard;
  const view = spec.phone ? PHONE : A.px;
  const cam = spec.phone ? { x: Math.round((A.px.w - PHONE.w) / 2), y: Math.round((A.px.h - PHONE.h) / 2) } : { x: 0, y: 0 };
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(view.w * d);
    canvas.height = Math.round(view.h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const placements = spec.ids.map((decorId, slot) => ({ slot, decorId }));
    const px = KEEPER_BLOCKS * WORLD_P;
    const k = { tx: 12, ty: 9 };
    const feet = k.ty * TILE + TILE / 2 + 8;
    const sprites = [
      ...thingSprites(A.things, cam, STILL_EGGS, 0, stillState(spec.season)),
      ...decorSprites(placements, cam),
      { feet, draw: (g: CanvasRenderingContext2D) => drawKeeper(g, MOCKUP_LOOK, k.tx * TILE + TILE / 2 - px / 2 - cam.x, feet - px - cam.y, WORLD_P, 'down', 0) },
    ];
    drawWorldFrame(ctx, cam, view, spec.season, sprites, A);
    canvas.dataset.ready = '1';
  }, [spec]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={spec.name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${view.w}px`, height: `${view.h}px` } : { width: `${view.w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{spec.name}: every Yard spot filled ({spec.ids.map((id) => DECOR.find((d) => d.id === id)?.name).join(', ')}), {spec.season}.</figcaption>
    </figure>
  );
}

// ---------- pet stills (soft art, phase 2) ----------

/** The species with soft art, for the pet stills. */
const SOFT_KEYS: readonly string[] = SPECIES.filter((s) => SOFT_SPECIES[s.key]).map((s) => s.key);
const PET_GAP = 6;
const PET_LABEL = 14;
/** Room round a soft pet's box for what may reach past it (2 layout px at the top and sides). */
const PET_REACH = 2;
/** The columns of a pet sheet: the six frames, then idle0 with each pattern. */
const PET_COLUMNS: readonly { frame: FrameKey; pattern: 0 | 1 | 2 | 3 }[] = [
  ...FRAME_ORDER.map((frame) => ({ frame, pattern: 0 as const })),
  ...([1, 2, 3] as const).map((pattern) => ({ frame: 'idle0' as FrameKey, pattern })),
];

/** A canvas still at the screen's soft density, drawn once by `draw` in CSS px; `alone` shows it at true size. */
function SoftCanvasStill({ name, w, h, caption, draw, alone = false }: { name: string; w: number; h: number; caption: string; draw: (ctx: CanvasRenderingContext2D, d: number) => void; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    draw(ctx, d);
    canvas.dataset.ready = '1';
  }, [name]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${w}px`, height: `${h}px` } : { width: `${w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** A soft pet of `species` in form `formId` drawn in its box at (x, y), `scale` canvas px per layout px. */
function softPetAt(ctx: CanvasRenderingContext2D, species: SpeciesDef, stage: Stage, formId: number, frame: FrameKey, pattern: 0 | 1 | 2 | 3, x: number, y: number, scale: number, d: number): void {
  const form = species.forms.find((f) => f.id === formId) ?? species.forms[0]!;
  drawSoftPet(ctx, species.key, { stage, frame, tones: petTones(form), pattern }, form.id, x, y, (stage === 'adult' ? ADULT_SIZE : 16) * scale, false, d);
}

/** Faint lines round a box, to see what reaches past it. */
function boxLine(ctx: CanvasRenderingContext2D, x: number, y: number, side: number, d: number): void {
  ctx.strokeStyle = 'rgba(61,43,64,0.16)';
  ctx.lineWidth = 1 / d;
  ctx.strokeRect(x, y, side, side);
}

/**
 * Old beside new for one form, at 6x: rows are the old Baby, the soft Baby, the old Adult and the soft Adult; columns
 * the six frames, then idle0 with patterns 1-3.
 */
function PetCompare({ species, formId, alone }: { species: SpeciesDef; formId: number; alone?: boolean }) {
  const z = 6;
  const cell = (ADULT_SIZE + 2 * PET_REACH) * z;
  const rows: { stage: Stage; old: boolean }[] = [{ stage: 'baby', old: true }, { stage: 'baby', old: false }, { stage: 'adult', old: true }, { stage: 'adult', old: false }];
  const rowH = (stage: Stage): number => ((stage === 'adult' ? ADULT_SIZE : 16) + PET_REACH) * z + PET_GAP;
  const w = PET_COLUMNS.length * cell;
  const h = rows.reduce((t, r) => t + rowH(r.stage), 0);
  const name = `pet-compare-${species.key}-${formId}`;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: old (rows 1 and 3) beside soft (rows 2 and 4) at 6x; ${FRAME_ORDER.join(', ')}, then patterns 1-3.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      let y = 0;
      for (const r of rows) {
        const side = (r.stage === 'adult' ? ADULT_SIZE : 16) * z;
        PET_COLUMNS.forEach((c, i) => {
          const x = i * cell + (cell - side) / 2;
          const by = y + PET_REACH * z;
          boxLine(ctx, x, by, side, d);
          if (r.old) oldPetAt(ctx, species, r.stage, formId, c.frame, c.pattern, x, by, side);
          else softPetAt(ctx, species, r.stage, formId, c.frame, c.pattern, x, by, z, d);
        });
        y += rowH(r.stage);
      }
    }} />
  );
}

/** Every soft frame and pattern of a species, in every form, at 3x: two rows a form (Baby, then Adult). */
function PetSheet({ species, alone }: { species: SpeciesDef; alone?: boolean }) {
  const z = 3;
  const cell = (ADULT_SIZE + 2 * PET_REACH) * z;
  const w = PET_COLUMNS.length * cell, rowH = cell + PET_GAP;
  const h = species.forms.length * 2 * rowH + PET_LABEL;
  const name = `pet-sheet-${species.key}`;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: every form (rows: ${species.forms.map((f) => f.name).join(', ')}; Baby then Adult), ${FRAME_ORDER.join(', ')}, then patterns 1-3, at 3x.`} draw={(ctx, d) => {
      ctx.fillStyle = SHEET_BG;
      ctx.fillRect(0, 0, w, h);
      ctx.font = '10px monospace';
      ctx.fillStyle = INK;
      ctx.fillText(`${species.name}: ${FRAME_ORDER.join(' ')} p1 p2 p3`, PET_GAP, 10);
      species.forms.forEach((form, f) => (['baby', 'adult'] as const).forEach((stage, s) => {
        const side = (stage === 'adult' ? ADULT_SIZE : 16) * z;
        const y = PET_LABEL + (f * 2 + s) * rowH + PET_REACH * z + (ADULT_SIZE - side / z) * z;
        PET_COLUMNS.forEach((c, i) => {
          const x = i * cell + (cell - side) / 2;
          boxLine(ctx, x, y, side, d);
          softPetAt(ctx, species, stage, form.id, c.frame, c.pattern, x, y, z, d);
        });
      }));
    }} />
  );
}

/**
 * A species at its true sizes on grass: in the world (base 2: small, normal and chonky, Baby then Adult, every form),
 * then every frame at base 2, then the mini-games' base 0 (16 and 24 px).
 */
function PetTrue({ species, alone }: { species: SpeciesDef; alone?: boolean }) {
  const name = `pet-true-${species.key}`;
  const w = 600, h = 560;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: true size on grass. Rows: base 2 sizes per form; base 2 frames; base 0 (mini-games).`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      ctx.font = '10px monospace';
      ctx.fillStyle = INK;
      let y = 12;
      ctx.fillText('base 2: small normal chonky (Baby), small normal chonky (Adult), per form', 4, y);
      y += 4;
      for (const form of species.forms) {
        let x = 6;
        for (const stage of ['baby', 'adult'] as const) for (const size of SIZES) {
          const s = sizeScale(size, 2);
          const side = (stage === 'adult' ? ADULT_SIZE : 16) * s;
          softPetAt(ctx, species, stage, form.id, 'idle0', 0, x, y + 72 - side, s, d);
          x += side + 6;
        }
        y += 76;
      }
      ctx.fillStyle = INK;
      ctx.fillText('base 2 frames, Baby then Adult; base 0 frames, Baby then Adult', 4, y + 10);
      y += 14;
      let x = 6;
      for (const stage of ['baby', 'adult'] as const) for (const c of PET_COLUMNS) {
        const side = (stage === 'adult' ? ADULT_SIZE : 16) * 2;
        softPetAt(ctx, species, stage, 1, c.frame, c.pattern, x, y + 50 - side, 2, d);
        x += side + 2;
        if (x > w - 50) { x = 6; y += 54; }
      }
      y += 58;
      x = 6;
      for (const form of species.forms) for (const stage of ['baby', 'adult'] as const) for (const c of PET_COLUMNS.slice(0, 6)) {
        const side = stage === 'adult' ? ADULT_SIZE : 16;
        softPetAt(ctx, species, stage, form.id, c.frame, 0, x, y + 26 - side, 1, d);
        x += side + 2;
        if (x > w - 30) { x = 6; y += 30; }
      }
    }} />
  );
}

/**
 * Every soft species together on grass, to tell them apart: Baby then Adult at base 2 (32 and 48 px, the world), at
 * base 0 (16 and 24 px, the mini-games), then their silhouettes at base 0 and base 2.
 */
function PetAll({ alone }: { alone?: boolean }) {
  const name = 'pet-all';
  const w = Math.max(320, SOFT_KEYS.length * 88 + 12), h = 300;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: every soft species on grass. Rows: base 2; base 0; silhouettes at base 0; silhouettes at base 2.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      ctx.font = '10px monospace';
      const rows: { label: string; scale: number; sil: boolean; y: number }[] = [
        { label: 'base 2', scale: 2, sil: false, y: 14 }, { label: 'base 0', scale: 1, sil: false, y: 84 },
        { label: 'silhouettes, base 0', scale: 1, sil: true, y: 130 }, { label: 'silhouettes, base 2', scale: 2, sil: true, y: 176 },
      ];
      for (const r of rows) {
        ctx.fillStyle = INK;
        ctx.fillText(r.label, 4, r.y);
        const base = r.y + 4 + 24 * r.scale;
        SOFT_KEYS.forEach((key, i) => {
          const species = SPECIES.find((sp) => sp.key === key)!;
          let x = 8 + i * 88;
          for (const stage of ['baby', 'adult'] as const) {
            const side = (stage === 'adult' ? ADULT_SIZE : 16) * r.scale;
            if (r.sil) softPetSilhouette(ctx, key, stage, x, base - side, side, INK, d);
            else softPetAt(ctx, species, stage, 1, 'idle0', 0, x, base - side, r.scale, d);
            x += side + 4;
          }
        });
      }
    }} />
  );
}

/** Pets in the Yard at phone size, beside the keeper, the house and its things, as the world draws them (base 2). */
function PetYard({ species, alone }: { species: SpeciesDef; alone?: boolean }) {
  const A = AREAS.yard;
  const cam = { x: 316, y: Math.round((A.px.h - PHONE.h) / 2) };
  const name = `pet-yard-${species.key}`;
  const pets: { tx: number; ty: number; stage: Stage; form: number; size: Size; habit: number; mirror: boolean }[] = [
    { tx: 13, ty: 6, stage: 'baby', form: 1, size: 'normal', habit: 1, mirror: false },
    { tx: 16, ty: 7, stage: 'adult', form: 1, size: 'normal', habit: 2, mirror: true },
    { tx: 14, ty: 10, stage: 'adult', form: 2, size: 'chonky', habit: 3, mirror: false },
    { tx: 18, ty: 11, stage: 'baby', form: 3, size: 'small', habit: 4, mirror: true },
    { tx: 12, ty: 13, stage: 'adult', form: 4, size: 'normal', habit: 1, mirror: false },
    { tx: 17, ty: 14, stage: 'baby', form: 4, size: 'chonky', habit: 2, mirror: false },
  ];
  return (
    <SoftCanvasStill name={name} w={PHONE.w} h={PHONE.h} alone={alone} caption={`${name}: ${species.name}s in the Yard at phone size, with the keeper.`} draw={(ctx) => {
      const px = KEEPER_BLOCKS * WORLD_P;
      const sprites = [
        ...thingSprites(A.things, cam, STILL_EGGS, 0, stillState('summer')),
        ...YARD_KEEPERS.slice(0, 2).map((k) => {
          const feet = k.ty * TILE + TILE / 2 + 8;
          const x = k.tx * TILE + TILE / 2 - px / 2 - cam.x;
          return { feet, draw: (g: CanvasRenderingContext2D) => drawKeeper(g, k.look, x, feet - px - cam.y, WORLD_P, k.facing, k.frame) };
        }),
        ...pets.map((p, i) => {
          const e = fakeEntry(species, p.stage, p.form, i % 4, p.size, p.habit, 9000 + i);
          const size = spriteSize(e.pet, 2);
          const feet = p.ty * TILE + TILE / 2 + 8;
          const x = p.tx * TILE + TILE / 2 - size / 2 - cam.x;
          return { feet, draw: (g: CanvasRenderingContext2D) => drawPet(g, e, x, feet - size - cam.y, 2, 0, true, undefined, p.mirror) };
        }),
      ];
      drawWorldFrame(ctx, cam, PHONE, 'summer', sprites, A);
    }} />
  );
}

/** The pet card (a pet arriving by link): the real PetPreviewCard, a Baby and an Adult. */
function PetCards({ species, alone }: { species: SpeciesDef; alone?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const name = `pet-card-${species.key}`;
  useEffect(() => {
    // the cards draw on the next animation frames: give them a moment before saying ready
    const t = setTimeout(() => { if (ref.current) ref.current.dataset.ready = '1'; }, 600);
    return () => clearTimeout(t);
  }, [name]);
  const pets = (['baby', 'adult'] as const).map((stage, i) => fakeEntry(species, stage, 1 + i, i * 2, 'normal', 0, 9100 + i).pet);
  return (
    <div ref={ref} data-still={name} style={alone ? { position: 'fixed', left: 0, top: 0, width: '720px', display: 'flex', gap: '12px', background: '#fff4e0', padding: '8px' } : { display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
      {pets.map((pet) => <div key={pet.id} style={{ width: '340px' }}><PetPreviewCard pet={pet} kind="copy" fromCoop="Dev" /></div>)}
    </div>
  );
}

/**
 * The kit's shared parts on their own, 2 px per unit: limbs at five angles (tapering), beaks closed and open, wings
 * folded and spread; then spines (streaked), gills, an egg body with a face mask, toes and a banded tail.
 */
function PetParts({ alone }: { alone?: boolean }) {
  const t = petTones(SPECIES[0]!.forms[0]!);
  const fur = tone(t.main), bill = tone(t.extra), pale = tone(t.light), pink = tone(t.accent);
  return (
    <SoftCanvasStill name="pet-parts" w={1200} h={200} alone={alone} caption="Kit parts: limbs (w0 12 to w1 7) at five angles; beak closed and open; wings folded (both sides) and spread; spines; gills; egg body with a face mask; toes; a banded tail" draw={(ctx) => {
      ctx.fillStyle = '#7ccf6e';
      ctx.fillRect(0, 0, 1200, 200);
      ctx.save();
      ctx.scale(2, 2);
      for (const [a, b] of [[[14, 12], [14, 70]], [[30, 16], [88, 16]], [[30, 34], [78, 78]], [[92, 36], [52, 86]], [[86, 90], [30, 90]]] as const) limb(ctx, fur, a, b, 12, 7);
      ctx.translate(100, 0);
      body(ctx, oval(50, 55, 40, 38), fur, { x: 34, y: 34, r: 60 });
      beak(ctx, bill, t, 32, 40, 16, 14);
      beak(ctx, bill, t, 68, 40, 16, 14, true);
      ctx.translate(100, 0);
      body(ctx, oval(34, 60, 22, 30), fur, { x: 24, y: 42, r: 40 });
      wing(ctx, fur, [16, 46], 34, 16, -1, 'folded');
      wing(ctx, fur, [52, 46], 34, 16, 1, 'folded');
      wing(ctx, fur, [62, 50], 34, 16, 1, 'spread');
      ctx.translate(110, 0);
      spines(ctx, fur, { cx: 40, cy: 56, rx: 28, ry: 26, n: 11, len: 11, a0: Math.PI * 0.85, a1: Math.PI * 2.15, sweep: 0.15 }, t.dark);
      ctx.translate(80, 0);
      for (const [b, e] of [[[30, 40], [6, 20]], [[30, 48], [4, 48]], [[30, 56], [6, 74]]] as const) gill(ctx, pink, b, e, 6);
      ctx.translate(40, 0);
      body(ctx, eggPath(40, 20, 92, 56, 0.2), fur, { x: 26, y: 34, r: 60 });
      patch(ctx, faceMask(40, 44, 20, 12, 11, 22), pale, { x: 32, y: 36, r: 30 });
      toes(ctx, bill, 30, 96, 13, 5);
      toes(ctx, bill, 50, 96, 13, 5);
      ctx.translate(70, 0);
      const from: Pt = [10, 90], via: Pt = [60, 92], to: Pt = [50, 30];
      const tailShape = tailPath(from, via, to, 12, 24, 18);
      tail(ctx, fur, tailShape, { x: 40, y: 40, r: 60 });
      tailBands(ctx, bill, tailShape, { from, via, to, at: [0.3, 0.5, 0.7, 0.9], w: 6 }, { x: 40, y: 40, r: 60 });
      ctx.restore();
    }} />
  );
}

/** Every pet still, by name: old beside new, the sheet, true sizes, the Yard, the card. */
interface PetStillSpec { name: string; render: (alone: boolean) => preact.JSX.Element | null }
const PET_STILLS: readonly PetStillSpec[] = SOFT_KEYS.flatMap((key) => {
  const species = SPECIES.find((s) => s.key === key)!;
  return [
    ...species.forms.map((f) => ({
      name: `pet-compare-${key}-${f.id}`,
      render: (alone: boolean) => <PetCompare species={species} formId={f.id} alone={alone} />,
    })),
    { name: `pet-sheet-${key}`, render: (alone: boolean) => <PetSheet species={species} alone={alone} /> },
    { name: `pet-true-${key}`, render: (alone: boolean) => <PetTrue species={species} alone={alone} /> },
    { name: `pet-yard-${key}`, render: (alone: boolean) => <PetYard species={species} alone={alone} /> },
    { name: `pet-card-${key}`, render: (alone: boolean) => <PetCards species={species} alone={alone} /> },
  ];
}).concat([
  { name: 'pet-parts', render: (alone: boolean) => <PetParts alone={alone} /> },
  { name: 'pet-all', render: (alone: boolean) => <PetAll alone={alone} /> },
]);

// ---------- egg stills (soft art, phase 2) ----------

/** The eggs, for the egg stills: the plain egg (in a species' colours) and each hybrid's own. */
const EGG_KINDS: readonly { kind: string; species: SpeciesDef }[] = [
  { kind: 'plain', species: SPECIES[0]! },
  ...SPECIES.filter((s) => s.kind === 'hybrid').map((species) => ({ kind: species.key, species })),
];
/** A soft egg frame in its square, as drawEgg colours it. */
const softEggAt = (ctx: CanvasRenderingContext2D, kind: string, species: SpeciesDef, frame: EggFrameKey, x: number, y: number, side: number, d: number): void =>
  drawSoftEgg(ctx, kind, frame, petTones(eggFormOf(species)), x, y, side, d);

/** Old above new for every egg at 6x: the plain egg (in the Fox's colours) and each hybrid's own, egg0, egg1 and crack. */
function EggSheet({ alone }: { alone?: boolean }) {
  const z = 6, side = 16 * z, gap = 6, block = 3 * side + 2 * gap + 24, perRow = 3;
  const rowH = PET_LABEL + 2 * (side + gap) + 10;
  const w = perRow * block, h = Math.ceil(EGG_KINDS.length / perRow) * rowH;
  return (
    <SoftCanvasStill name="egg-sheet" w={w} h={h} alone={alone} caption="egg-sheet: old (top) above soft (below) at 6x, egg0, egg1, crack: the plain egg (Fox colours), then each hybrid's own." draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      ctx.font = '11px monospace';
      EGG_KINDS.forEach(({ kind, species }, i) => {
        const x0 = (i % perRow) * block + 8, y0 = Math.floor(i / perRow) * rowH;
        ctx.fillStyle = INK;
        ctx.fillText(kind === 'plain' ? 'plain (fox)' : kind, x0, y0 + 11);
        EGG_FRAME_ORDER.forEach((frame, f) => {
          const x = x0 + f * (side + gap), y = y0 + PET_LABEL;
          boxLine(ctx, x, y, side, d);
          boxLine(ctx, x, y + side + gap, side, d);
          oldEggAt(ctx, kind, species, frame, x, y, side);
          softEggAt(ctx, kind, species, frame, x, y + side + gap, side, d);
        });
      });
    }} />
  );
}

/**
 * Every egg at its true sizes: each species' egg (egg0) at base 2 (the world's nest, 32 px) and base 4 (the coop,
 * onboarding and Combine, 64 px), on grass and on a card; then every egg's three frames at base 2; then the egg
 * silhouette (the family tree's, base 3) and the Journal's 16 px eggs drawn at 1 canvas px each.
 */
function EggTrue({ alone }: { alone?: boolean }) {
  const w = 760, h = 420;
  return (
    <SoftCanvasStill name="egg-true" w={w} h={h} alone={alone} caption="egg-true: every species' egg at base 2 and base 4 (on grass, then on a card), every egg's frames at base 2, the egg silhouette at base 3 and the Journal's eggs at base 1." draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, 300);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(0, 300, w, h - 300);
      ctx.font = '10px monospace';
      ctx.fillStyle = INK;
      ctx.fillText('base 2, every species (egg0)', 4, 12);
      SPECIES.forEach((sp, i) => drawEgg(ctx, fakeEgg(sp, false), 6 + i * 36, 18, 2, 0));
      ctx.fillStyle = INK;
      ctx.fillText('base 4, every species (egg0)', 4, 66);
      SPECIES.forEach((sp, i) => drawEgg(ctx, fakeEgg(sp, false), 6 + (i % 11) * 68, 72 + Math.floor(i / 11) * 68, 4, 0));
      ctx.fillStyle = INK;
      ctx.fillText('base 2: egg0 egg1 crack, each egg', 4, 220);
      EGG_KINDS.forEach(({ kind, species }, i) => EGG_FRAME_ORDER.forEach((frame, f) => softEggAt(ctx, kind, species, frame, 6 + i * 82 + f * 26, 228, 32, d)));
      ctx.fillStyle = INK;
      ctx.fillText('on a card: base 4 plain and hybrid; the egg silhouette at base 3; the Journal eggs at base 1', 4, 314);
      [SPECIES[0]!, SPECIES[12]!, SPECIES[19]!].forEach((sp, i) => drawEgg(ctx, fakeEgg(sp, false), 6 + i * 70, 324, 4, 0));
      drawSilhouette(ctx, 'egg', 230, 336, 3);
      SPECIES.forEach((sp, i) => drawEgg(ctx, fakeEgg(sp, false), 300 + (i % 10) * 20, 340 + Math.floor(i / 10) * 20, 1, 0));
    }} />
  );
}

/** The nest with 1 to 4 eggs in it, as the world draws them (base 2), at true size: plain eggs, then hybrids, then both. */
function EggNest({ alone }: { alone?: boolean }) {
  const nest = AREAS.yard.things.find((t) => t.kind === 'nest')!;
  const cx = (nest.tx + nest.w / 2) * TILE, feet = (nest.ty + nest.h) * TILE;
  const cellW = 100, cellH = 64, w = 4 * cellW, h = 3 * cellH;
  const sets: readonly (readonly SpeciesDef[])[] = [
    [SPECIES[0]!, SPECIES[2]!, SPECIES[5]!, SPECIES[8]!],
    SPECIES.filter((s) => s.kind === 'hybrid').slice(0, 4),
    [SPECIES[1]!, SPECIES[13]!, SPECIES[4]!, SPECIES[19]!],
  ];
  return (
    <SoftCanvasStill name="egg-nest" w={w} h={h} alone={alone} caption="egg-nest: the Yard's nest with 1, 2, 3 and 4 eggs (world size): plain eggs, hybrid eggs, then both." draw={(ctx) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      sets.forEach((set, r) => [1, 2, 3, 4].forEach((n, c) => {
        const eggs = set.slice(0, n).map((sp) => ({ ...fakeEgg(sp, false), incubating: true }));
        const cam = { x: cx - (c * cellW + cellW / 2), y: feet - (r * cellH + cellH - 8) };
        ctx.save();
        ctx.beginPath();
        ctx.rect(c * cellW, r * cellH, cellW, cellH);
        ctx.clip();
        for (const sp of thingSprites([nest], cam, eggs, 0)) sp.draw(ctx);
        ctx.restore();
      }));
    }} />
  );
}

/** The Yard at phone size with the nest holding `eggs` (by species), near the house, as the world shows it. */
function EggYard({ name, eggs, alone }: { name: string; eggs: readonly SpeciesDef[]; alone?: boolean }) {
  const A = AREAS.yard;
  const cam = { x: 60, y: -120 };
  const nestEggs = eggs.map((sp) => ({ ...fakeEgg(sp, false), incubating: true }));
  return (
    <SoftCanvasStill name={name} w={PHONE.w} h={PHONE.h} alone={alone} caption={`${name}: the Yard at phone size, the nest holding ${eggs.map((s) => s.key).join(', ')}.`} draw={(ctx) => {
      drawWorldFrame(ctx, cam, PHONE, 'summer', thingSprites(A.things, cam, nestEggs, 0, stillState('summer')), A);
    }} />
  );
}

interface EggStillSpec { name: string; render: (alone: boolean) => preact.JSX.Element | null }
const EGG_STILLS: readonly EggStillSpec[] = [
  { name: 'egg-sheet', render: (alone) => <EggSheet alone={alone} /> },
  { name: 'egg-true', render: (alone) => <EggTrue alone={alone} /> },
  { name: 'egg-nest', render: (alone) => <EggNest alone={alone} /> },
  { name: 'egg-yard-1', render: (alone) => <EggYard name="egg-yard-1" eggs={[SPECIES[0]!]} alone={alone} /> },
  { name: 'egg-yard-1-hybrid', render: (alone) => <EggYard name="egg-yard-1-hybrid" eggs={[SPECIES[19]!]} alone={alone} /> },
  { name: 'egg-yard-4', render: (alone) => <EggYard name="egg-yard-4" eggs={[SPECIES[2]!, SPECIES[12]!, SPECIES[8]!, SPECIES[14]!]} alone={alone} /> },
];

function SoftEggsSection() {
  return (
    <section data-soft-eggs>
      <h2>Soft art: the eggs</h2>
      <p>Old above soft for every egg (6x), every egg at true size, the nest with 1 to 4 eggs, and the Yard at phone size.</p>
      {EGG_STILLS.map((s) => <div key={s.name}>{s.render(false)}</div>)}
    </section>
  );
}

function SoftPetsSection() {
  return (
    <section data-soft-pets>
      <h2>Soft art: the pets</h2>
      <p>Every species: old beside new for every form (6x), every frame and pattern of every form, Baby and Adult (3x), at true size in every size, in the Yard, and on the pet card; then the kit's parts and every species together with its silhouettes.</p>
      {PET_STILLS.map((s) => <div key={s.name}>{s.render(false)}</div>)}
    </section>
  );
}

// ---------- hat stills (soft art, phase 2) ----------

/** The species whose every hat in every frame is shown: the fox, and three awkward heads (wide, a jelly, a toadstool). */
const HAT_SPECIES: readonly string[] = ['fox', 'owl', 'slime', 'bogalotl'];
/** A head hat and a neck item worn by every species, and the widest, tallest and deepest, for the all-species stills. */
const HAT_ALL: readonly string[] = ['party-hat', 'scarf', 'top-hat', 'sun-hat', 'bandana', 'bobble-hat', 'daisy', 'chef-hat'];
const hatId = (key: string): number => HATS.find((h) => h.key === key)!.id;
const speciesByKey = (key: string): SpeciesDef => SPECIES.find((s) => s.key === key)!;
/** Room round a pet's box in a hat still for a hat rising above it (SOFT_HAT_RISE) and for the art's own reach, in layout px. */
const HAT_ROOM = SOFT_HAT_RISE + 1;

/** A soft pet (form 1, no pattern) and the hat it wears, as drawPet draws them: the hat after the pet, mirrored with it. */
function hattedAt(ctx: CanvasRenderingContext2D, species: SpeciesDef, stage: Stage, frame: FrameKey, hat: number, x: number, y: number, scale: number, d: number, flip = false): void {
  const form = species.forms[0]!;
  drawSoftPet(ctx, species.key, { stage, frame, tones: petTones(form), pattern: 0 }, form.id, x, y, (stage === 'adult' ? ADULT_SIZE : 16) * scale, flip, d);
  drawHat(ctx, hat, species.key, stage, frame, x, y, scale, flip);
}

/**
 * The 22 hat icons: the old adult cells (top) above the soft icons at 72 CSS px (3x the 24 px tile), then both at their
 * true 24 CSS px on a cream tile, as the hat picker shows them.
 */
function HatIcons({ alone }: { alone?: boolean }) {
  const big = 72, small = 24, gap = 6;
  const w = HATS.length * (big + gap) + gap, h = 2 * (big + gap) + 2 * (small + 2 * gap) + 3 * PET_LABEL;
  return (
    <SoftCanvasStill name="hat-icons" w={w} h={h} alone={alone} caption={`hat-icons: old cells above soft icons at 72 px, then old and soft at their true 24 px; ${HATS.map((x) => x.name).join(', ')}.`} draw={(ctx, d) => {
      ctx.fillStyle = SHEET_BG;
      ctx.fillRect(0, 0, w, h);
      ctx.font = '10px monospace';
      ctx.fillStyle = INK;
      ctx.fillText('old (72 px), soft (72 px)', gap, 10);
      HATS.forEach((hat, i) => {
        const x = gap + i * (big + gap);
        for (const row of [0, 1]) {
          const y = PET_LABEL + row * (big + gap);
          ctx.fillStyle = '#fff4e0';
          ctx.fillRect(x, y, big, big);
          if (row === 0) oldHatIconAt(ctx, hat.id, x, y, big / 12);
          else drawHatIcon(ctx, hat.id, x, y, big / 12);
        }
      });
      let y = PET_LABEL + 2 * (big + gap) + PET_LABEL;
      ctx.fillStyle = INK;
      ctx.fillText('true size (24 px tiles): old, then soft', gap, y - 4);
      for (const row of [0, 1]) {
        HATS.forEach((hat, i) => {
          const x = gap + i * (small + 2 * gap);
          ctx.fillStyle = '#fff4e0';
          ctx.fillRect(x - 2, y - 2, small + 4, small + 4);
          if (row === 0) oldHatIconAt(ctx, hat.id, x, y, small / 12);
          else drawHatIcon(ctx, hat.id, x, y, small / 12);
        });
        y += small + 2 * gap;
      }
    }} />
  );
}

/**
 * Old beside new on one species: for every hat, the old pixel pet in its old hat above the soft pet in its soft hat, Baby
 * then Adult, idle0, at 4x.
 */
function HatCompare({ species, alone }: { species: SpeciesDef; alone?: boolean }) {
  const z = 4;
  const cell = (ADULT_SIZE + 2 * HAT_ROOM) * z;
  const rows: { stage: Stage; old: boolean }[] = [{ stage: 'baby', old: true }, { stage: 'baby', old: false }, { stage: 'adult', old: true }, { stage: 'adult', old: false }];
  const rowH = (stage: Stage): number => ((stage === 'adult' ? ADULT_SIZE : 16) + HAT_ROOM) * z + PET_GAP;
  const w = HATS.length * cell, h = rows.reduce((t, r) => t + rowH(r.stage), 0);
  const name = `hat-compare-${species.key}`;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: every hat, old (rows 1 and 3) above soft (rows 2 and 4), idle0 at 4x.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      let y = 0;
      for (const r of rows) {
        const side = (r.stage === 'adult' ? ADULT_SIZE : 16) * z;
        HATS.forEach((hat, i) => {
          const x = i * cell + (cell - side) / 2, by = y + HAT_ROOM * z;
          boxLine(ctx, x, by, side, d);
          if (r.old) {
            oldPetAt(ctx, species, r.stage, 1, 'idle0', 0, x, by, side);
            oldHatAt(ctx, hat.id, species.key, r.stage, 'idle0', x, by, z);
          } else hattedAt(ctx, species, r.stage, 'idle0', hat.id, x, by, z, d);
        });
        y += rowH(r.stage);
      }
    }} />
  );
}

/** Every hat on one species and stage, in all six frames, at 3x: two columns of eleven hats. */
function HatOn({ species, stage, alone }: { species: SpeciesDef; stage: Stage; alone?: boolean }) {
  const z = 3, side = (stage === 'adult' ? ADULT_SIZE : 16) * z;
  const cell = side + 2 * HAT_ROOM * z, rowH = side + HAT_ROOM * z + PET_GAP;
  const per = Math.ceil(HATS.length / 2), groupW = FRAME_ORDER.length * cell + 90;
  const w = 2 * groupW, h = per * rowH + PET_LABEL;
  const name = `hat-on-${species.key}-${stage}`;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: every hat on a ${stage} ${species.name}, ${FRAME_ORDER.join(', ')}, at 3x.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      ctx.font = '10px monospace';
      HATS.forEach((hat, i) => {
        const gx = Math.floor(i / per) * groupW, y = PET_LABEL + (i % per) * rowH + HAT_ROOM * z;
        ctx.fillStyle = INK;
        ctx.fillText(hat.name, gx + 4, y + side / 2);
        FRAME_ORDER.forEach((frame, f) => {
          const x = gx + 90 + f * cell + HAT_ROOM * z;
          boxLine(ctx, x, y, side, d);
          hattedAt(ctx, species, stage, frame, hat.id, x, y, z, d);
        });
      });
    }} />
  );
}

/** One hat on every soft species, Baby (top row) and Adult, idle0 at 4x; then happy and sleep, the poses that move it most, at 2x. */
function HatAll({ hatKey, alone }: { hatKey: string; alone?: boolean }) {
  const z = 4, cell = (ADULT_SIZE + 2 * HAT_ROOM) * z;
  const w = SOFT_KEYS.length * cell, small = (ADULT_SIZE + 2 * HAT_ROOM) * 2;
  const h = 2 * ((ADULT_SIZE + HAT_ROOM) * z + PET_GAP) + 2 * (small + PET_GAP) + PET_LABEL;
  const name = `hat-all-${hatKey}`;
  const id = hatId(hatKey);
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: the ${HATS.find((x) => x.id === id)!.name} on every soft species (${SOFT_KEYS.join(', ')}), Baby then Adult at 4x, then happy and sleep at 2x.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      let y = 0;
      for (const stage of ['baby', 'adult'] as const) {
        const side = (stage === 'adult' ? ADULT_SIZE : 16) * z;
        const by = y + HAT_ROOM * z + (ADULT_SIZE * z - side);
        SOFT_KEYS.forEach((key, i) => {
          const x = i * cell + (cell - side) / 2;
          boxLine(ctx, x, by, side, d);
          hattedAt(ctx, speciesByKey(key), stage, 'idle0', id, x, by, z, d);
        });
        y += (ADULT_SIZE + HAT_ROOM) * z + PET_GAP;
      }
      y += PET_LABEL;
      ctx.font = '10px monospace';
      ctx.fillStyle = INK;
      ctx.fillText('happy, sleep: Baby then Adult (2x)', 4, y - 3);
      for (const frame of ['happy', 'sleep'] as const) {
        SOFT_KEYS.forEach((key, i) => {
          let x = i * cell + 4;
          for (const stage of ['baby', 'adult'] as const) {
            const side = (stage === 'adult' ? ADULT_SIZE : 16) * 2;
            const by = y + HAT_ROOM * 2 + (ADULT_SIZE * 2 - side);
            hattedAt(ctx, speciesByKey(key), stage, frame, id, x, by, 2, d);
            x += side + 4;
          }
        });
        y += small + PET_GAP;
      }
    }} />
  );
}

/** Hats at true size on grass (base 2, the world's; then base 1, the mini-games'): every species, Baby and Adult, wearing each of HAT_ALL. */
function HatTrue({ alone }: { alone?: boolean }) {
  const w = SOFT_KEYS.length * 92 + 8, rowH = 66, h = HAT_ALL.length * rowH + 2 * 40 + PET_LABEL;
  return (
    <SoftCanvasStill name="hat-true" w={w} h={h} alone={alone} caption={`hat-true: ${HAT_ALL.join(', ')} on every species, Baby and Adult, at base 2 (true size); then the party hat and the scarf at base 1.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      let y = 0;
      for (const key of HAT_ALL) {
        const feet = y + rowH - 4;
        SOFT_KEYS.forEach((sk, i) => {
          let x = 8 + i * 92;
          for (const stage of ['baby', 'adult'] as const) {
            const side = (stage === 'adult' ? ADULT_SIZE : 16) * 2;
            hattedAt(ctx, speciesByKey(sk), stage, 'idle0', hatId(key), x, feet - side, 2, d);
            x += side + 6;
          }
        });
        y += rowH;
      }
      for (const key of ['party-hat', 'scarf']) {
        const feet = y + 36;
        SOFT_KEYS.forEach((sk, i) => {
          let x = 8 + i * 92;
          for (const stage of ['baby', 'adult'] as const) {
            const side = stage === 'adult' ? ADULT_SIZE : 16;
            hattedAt(ctx, speciesByKey(sk), stage, 'idle0', hatId(key), x, feet - side, 1, d);
            x += side + 6;
          }
        });
        y += 40;
      }
    }} />
  );
}

/** A pet and its hat facing each way: plain, then mirrored (as a pet walking the other way), at 4x. */
function HatFlip({ alone }: { alone?: boolean }) {
  const z = 4, cell = (ADULT_SIZE + 2 * HAT_ROOM) * z;
  const pairs: readonly [string, Stage, string, FrameKey][] = [
    ['fox', 'adult', 'nightcap', 'idle0'], ['fox', 'baby', 'scarf', 'happy'], ['owl', 'adult', 'moon-clip', 'idle0'], ['slime', 'adult', 'apple-cap', 'sad'],
    ['bogalotl', 'adult', 'acorn-cap', 'idle0'], ['red-panda', 'baby', 'cherry-clip', 'eat'], ['dragon', 'adult', 'propeller-cap', 'sleep'],
  ];
  const w = pairs.length * 2 * cell, h = (ADULT_SIZE + HAT_ROOM) * z + PET_GAP;
  return (
    <SoftCanvasStill name="hat-flip" w={w} h={h} alone={alone} caption={`hat-flip: plain then mirrored, at 4x: ${pairs.map(([k, s, hat, f]) => `${s} ${k} in a ${hat} (${f})`).join('; ')}.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      pairs.forEach(([key, stage, hat, frame], i) => {
        const side = (stage === 'adult' ? ADULT_SIZE : 16) * z;
        for (const flip of [false, true]) {
          const x = (2 * i + (flip ? 1 : 0)) * cell + (cell - side) / 2, y = HAT_ROOM * z + (ADULT_SIZE * z - side);
          boxLine(ctx, x, y, side, d);
          hattedAt(ctx, speciesByKey(key), stage, frame, hatId(hat), x, y, z, d, flip);
        }
      });
    }} />
  );
}

/**
 * The faces a head hat comes nearest: the frames whose head anchor is closest above the eyes (worried brows in the sad
 * frame, the dragon's low brow), and the frames whose neck anchor is closest under the mouth, at 6x, in the hats that
 * dip lowest round the head and the neck items that rise highest.
 */
function HatTight({ alone }: { alone?: boolean }) {
  const z = 6, cell = (ADULT_SIZE + 2 * HAT_ROOM) * z;
  const faces: readonly [string, Stage, FrameKey][] = [
    ['jackalope', 'baby', 'sad'], ['dragon', 'adult', 'sad'], ['griffin', 'adult', 'sad'], ['griffin', 'baby', 'sad'], ['dragon', 'baby', 'sad'],
    ['phoenix', 'baby', 'sad'], ['dragon', 'adult', 'happy'], ['jackalope', 'adult', 'sad'], ['dragon', 'adult', 'eat'], ['mossling', 'baby', 'eat'], ['hedgehog', 'adult', 'eat'],
  ];
  const hats = ['top-hat', 'sun-hat', 'explorer-hat', 'flower-crown', 'acorn-cap', 'bobble-hat', 'nightcap', 'daisy', 'bandana', 'scarf', 'locket'];
  const w = faces.length * cell, h = hats.length * cell;
  return (
    <SoftCanvasStill name="hat-tight" w={w} h={h} alone={alone} caption={`hat-tight: at 6x, columns ${faces.map(([k, st, fr]) => `${st} ${k} ${fr}`).join(', ')}; rows ${hats.join(', ')}.`} draw={(ctx, d) => {
      ctx.fillStyle = KEEPER_GRASS;
      ctx.fillRect(0, 0, w, h);
      hats.forEach((hat, j) => faces.forEach(([key, stage, frame], i) => {
        const side = (stage === 'adult' ? ADULT_SIZE : 16) * z;
        const x = i * cell + (cell - side) / 2, y = j * cell + HAT_ROOM * z + (ADULT_SIZE * z - side);
        hattedAt(ctx, speciesByKey(key), stage, frame, hatId(hat), x, y, z, d, false);
      }));
    }} />
  );
}

/**
 * The tightest room over a pet: the pet page's and the preview's canvases (feet where they stand there, a chonky adult
 * at base 3), every species at the top of its hop (lifted HOP_RISE) in the tallest hats, one row per hat. Above each
 * canvas is a magenta band, HAT_BAND px, outside it: any paint in the band would be cut off by the canvas's top edge
 * (scripts/soft-stills.mjs counts it).
 */
const HAT_BAND = 12;
function HatRoom({ alone }: { alone?: boolean }) {
  const c = PET_CANVASES.pet;
  const keys = SPECIES.map((sp) => sp.key);
  const hats = ['top-hat', 'party-hat', 'chef-hat', 'bobble-hat', 'star-hat', 'cherry-clip', 'propeller-cap'];
  const cw = c.w + 4, ch = HAT_BAND + c.h + 4;
  const w = keys.length * cw, h = hats.length * ch;
  return (
    <SoftCanvasStill name="hat-room" w={w} h={h} alone={alone} caption={`hat-room: the pet page's canvas (${c.w}x${c.h}) with a chonky adult at base 3 at the top of its hop, rows ${hats.join(', ')}, columns ${keys.join(', ')}; magenta above each canvas is outside it, and must stay clear.`} draw={(ctx) => {
      ctx.fillStyle = '#fff4e0';
      ctx.fillRect(0, 0, w, h);
      hats.forEach((hat, j) => {
        ctx.fillStyle = '#ff00ff';
        ctx.fillRect(0, j * ch, w, HAT_BAND);
        keys.forEach((key, i) => {
          const x0 = i * cw, y0 = j * ch + HAT_BAND;
          ctx.fillStyle = KEEPER_GRASS;
          ctx.fillRect(x0, y0, c.w, c.h);
          const e = fakeEntry(speciesByKey(key), 'adult', 1, 0, 'chonky', 0, 9300 + i);
          e.life.hat = hatId(hat);
          const base = petBase(e.pet, 'pet');
          const size = spriteSize(e.pet, base);
          const s = sizeScale(e.pet.genes.size, base);
          drawPetStill(ctx, e, x0 + Math.round((c.w - size) / 2), y0 + feetY('pet') - size - HOP_RISE * s, base);
        });
      });
    }} />
  );
}

/** Hatted pets in the Yard at phone size (base 2), as the world draws them. */
function HatYard({ alone }: { alone?: boolean }) {
  const A = AREAS.yard;
  const cam = { x: 316, y: Math.round((A.px.h - PHONE.h) / 2) };
  const pets: { key: string; tx: number; ty: number; stage: Stage; size: Size; hat: string; mirror: boolean }[] = [
    { key: 'fox', tx: 13, ty: 6, stage: 'baby', size: 'normal', hat: 'party-hat', mirror: false },
    { key: 'owl', tx: 16, ty: 7, stage: 'adult', size: 'normal', hat: 'top-hat', mirror: true },
    { key: 'slime', tx: 14, ty: 10, stage: 'adult', size: 'chonky', hat: 'scarf', mirror: false },
    { key: 'bogalotl', tx: 18, ty: 11, stage: 'baby', size: 'small', hat: 'flower-crown', mirror: true },
    { key: 'dragon', tx: 12, ty: 13, stage: 'adult', size: 'normal', hat: 'crown', mirror: false },
    { key: 'red-panda', tx: 17, ty: 14, stage: 'adult', size: 'normal', hat: 'bow-tie', mirror: false },
    { key: 'penguin', tx: 15, ty: 16, stage: 'baby', size: 'chonky', hat: 'bobble-hat', mirror: true },
    { key: 'jackalope', tx: 12, ty: 17, stage: 'adult', size: 'small', hat: 'sun-hat', mirror: false },
  ];
  return (
    <SoftCanvasStill name="hat-yard" w={PHONE.w} h={PHONE.h} alone={alone} caption={`hat-yard: hatted pets in the Yard at phone size: ${pets.map((p) => `${p.stage} ${p.key} in a ${p.hat}`).join(', ')}.`} draw={(ctx) => {
      const sprites = [
        ...thingSprites(A.things, cam, STILL_EGGS, 0, stillState('summer')),
        ...pets.map((p, i) => {
          const e = fakeEntry(speciesByKey(p.key), p.stage, 1, 0, p.size, 5, 9200 + i);
          e.life.hat = hatId(p.hat);
          const size = spriteSize(e.pet, 2);
          const feet = p.ty * TILE + TILE / 2 + 8;
          const x = p.tx * TILE + TILE / 2 - size / 2 - cam.x;
          return { feet, draw: (g: CanvasRenderingContext2D) => drawPet(g, e, x, feet - size - cam.y, 2, 0, true, undefined, p.mirror) };
        }),
      ];
      drawWorldFrame(ctx, cam, PHONE, 'summer', sprites, A);
    }} />
  );
}

interface HatStillSpec { name: string; render: (alone: boolean) => preact.JSX.Element | null }
const HAT_STILLS: readonly HatStillSpec[] = [
  { name: 'hat-icons', render: (alone) => <HatIcons alone={alone} /> },
  ...SOFT_KEYS.map((key) => ({ name: `hat-compare-${key}`, render: (alone: boolean) => <HatCompare species={speciesByKey(key)} alone={alone} /> })),
  ...HAT_SPECIES.flatMap((key) => (['baby', 'adult'] as const).map((stage) => ({
    name: `hat-on-${key}-${stage}`, render: (alone: boolean) => <HatOn species={speciesByKey(key)} stage={stage} alone={alone} />,
  }))),
  ...HAT_ALL.map((key) => ({ name: `hat-all-${key}`, render: (alone: boolean) => <HatAll hatKey={key} alone={alone} /> })),
  { name: 'hat-true', render: (alone) => <HatTrue alone={alone} /> },
  { name: 'hat-flip', render: (alone) => <HatFlip alone={alone} /> },
  { name: 'hat-room', render: (alone) => <HatRoom alone={alone} /> },
  { name: 'hat-tight', render: (alone) => <HatTight alone={alone} /> },
  { name: 'hat-yard', render: (alone) => <HatYard alone={alone} /> },
];

function SoftHatsSection() {
  return (
    <section data-soft-hats>
      <h2>Soft art: the hats</h2>
      <p>The 22 hats: old cells above soft icons, every hat old beside new on every species, every hat in every frame on the fox, the owl, the slime and the bogalotl, a few hats on every species, at true size, mirrored, in the tightest canvas and in the Yard.</p>
      {HAT_STILLS.map((s) => <div key={s.name}>{s.render(false)}</div>)}
    </section>
  );
}

// ---------- icon stills (soft art, phase 3) ----------

const ICON_GAP = 8;
/** The 8 px icons, the overlays then the spar icons, each with the old sheet it came from. */
const SMALL_ICONS: readonly { key: OverlayKey | SparIcon; from: 'overlays' | 'spar' }[] = [
  ...OVERLAYS.map((key) => ({ key, from: 'overlays' as const })),
  ...SPAR_ICONS.map((key) => ({ key, from: 'spar' as const })),
];
/** Draws 8 px icon `i` through the game's own draw function, `scale` canvas px per layout px. */
function smallIcon(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, scale: number): void {
  const { key, from } = SMALL_ICONS[i]!;
  if (from === 'overlays') drawOverlay(ctx, key as OverlayKey, x, y, scale);
  else drawSparIcon(ctx, key as SparIcon, x, y, scale);
}

/** Every icon at 8x, the old cell above the soft icon: the 8 px icons (64 here), then the 16 px trip icons (128 here). */
function IconSheet({ alone }: { alone?: boolean }) {
  const s = 8, small = 8 * s + ICON_GAP, big = 16 * s + ICON_GAP;
  const w = Math.max(SMALL_ICONS.length * small, EXPEDITION_ICONS.length * big) + ICON_GAP;
  const h = ICON_GAP + 2 * small + 2 * big;
  return (
    <SoftCanvasStill name="icon-sheet" w={w} h={h} alone={alone} caption={`icon-sheet: the overlays and spar icons (${SMALL_ICONS.map((c) => c.key).join(', ')}), then the trip icons (${EXPEDITION_ICONS.join(', ')}), at 8x: old cells above soft icons, the soft icons' boxes outlined.`} draw={(ctx, d) => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      SMALL_ICONS.forEach(({ key, from }, i) => {
        const x = ICON_GAP + i * small;
        oldIconAt(ctx, from, key, x, ICON_GAP, 8 * s);
        smallIcon(ctx, i, x, ICON_GAP + small, s);
        boxLine(ctx, x, ICON_GAP + small, 8 * s, d);
      });
      EXPEDITION_ICONS.forEach((key, i) => {
        const x = ICON_GAP + i * big, y = ICON_GAP + 2 * small;
        oldIconAt(ctx, 'expedition', key, x, y, 16 * s);
        drawExpeditionIcon(ctx, key, x, y + big, s);
        boxLine(ctx, x, y + big, 16 * s, d);
      });
    }} />
  );
}

/** The grounds the icons show on: the Coop's sky and the arena's frost, mint, the grass, the cream panels and the report card's butter. */
const ICON_GROUNDS: readonly [string, string][] = [['frost', PALETTE[15]!], ['mint', BG], ['grass', PALETTE[11]!], ['cream', PALETTE[2]!], ['butter', PALETTE[8]!]];

/** Every icon at true size, 1x and 2x (8 and 16 layout px, the trip icons 16 and 32), on each ground. */
function IconTrue({ alone }: { alone?: boolean }) {
  const smallCell = 8 + 4 + 16 + 6, tripCell = 16 + 4 + 32 + 6, band = 4 + 16 + 6 + 32 + 4;
  const w = Math.max(SMALL_ICONS.length * smallCell, EXPEDITION_ICONS.length * tripCell) + 6;
  const h = ICON_GROUNDS.length * band;
  return (
    <SoftCanvasStill name="icon-true" w={w} h={h} alone={alone} caption={`icon-true: every icon at 1x and 2x on ${ICON_GROUNDS.map(([n]) => n).join(', ')}.`} draw={(ctx) => {
      ICON_GROUNDS.forEach(([, colour], r) => {
        const y = r * band;
        ctx.fillStyle = colour;
        ctx.fillRect(0, y, w, band);
        SMALL_ICONS.forEach((_, i) => {
          const x = 6 + i * smallCell;
          smallIcon(ctx, i, x, y + 4 + 8, 1);
          smallIcon(ctx, i, x + 12, y + 4, 2);
        });
        EXPEDITION_ICONS.forEach((key, i) => {
          const x = 6 + i * tripCell;
          drawExpeditionIcon(ctx, key, x, y + 26 + 16, 1);
          drawExpeditionIcon(ctx, key, x + 20, y + 26, 2);
        });
      });
    }} />
  );
}

/** The real Coop with icons in it, under its zoom: sleeping pets (zzz), a twinkling one (sparkle), a hopping one (a heart, part of the time), two runaways' notes and the signpost. */
function IconScene({ alone }: { alone?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => { if (ref.current) ref.current.dataset.ready = '1'; }, 700);
    return () => clearTimeout(t);
  }, []);
  const pets = useMemo(() => {
    const fox = speciesByKey('fox'), owl = speciesByKey('owl'), slime = speciesByKey('slime');
    const asleep = (e: PetEntry): PetEntry => ({ ...e, life: { ...e.life, sleeping: true } });
    return [
      asleep(fakeEntry(fox, 'baby', 1, 0, 'normal', 1, 9301)),
      fakeEntry(owl, 'adult', 1, 0, 'normal', 4, 9302),
      asleep(fakeEntry(slime, 'adult', 2, 0, 'chonky', 1, 9303)),
      fakeEntry(fox, 'baby', 2, 0, 'small', 1, 9304),
    ];
  }, []);
  const notes = useMemo(() => [fakeEntry(speciesByKey('owl'), 'baby', 1, 0, 'normal', 1, 9305), fakeEntry(speciesByKey('fox'), 'adult', 1, 0, 'normal', 1, 9306)], []);
  const { w } = PET_CANVASES.scene;
  return (
    <div ref={ref} data-still="icon-scene" style={alone ? { position: 'fixed', left: 0, top: 0, width: `${w + 72}px`, background: '#fff4e0', padding: '8px' } : { width: `${w + 72}px`, maxWidth: '100%' }}>
      <Scene pets={pets} eggs={[]} notes={notes} awayCount={1} season="summer" onPet={() => {}} onNote={() => {}} />
    </div>
  );
}

/** A pet for the spar still: real content ids, so its spar payload round-trips; strong in brawn and speed, or in wits. */
function sparPet(key: string, id: string, name: string, stats: readonly [number, number, number, number], fear: number): Pet {
  const sp = speciesByKey(key);
  return {
    id, name, seed: 7, stage: 'adult',
    genes: { speciesId: sp.id, formId: sp.forms[0]!.id, patternId: sp.patterns[0]!.id, size: 'normal', traits: [7, 16], favFood: 2, hatedFood: 1, favGame: 1, fear, habit: 5, speech: 2, quirk: 6 },
    stats: { brawn: stats[0], speed: stats[1], wits: stats[2], charm: stats[3] },
    bornAt: 0, coopAgeMs: 0, careScore: 0, lineage: [],
    origin: { coopId: 'abcdef12', coopName: 'Dev', how: 'copy' },
  };
}
/** A fight found by search whose log holds every move, a critical hit, a flinch (a thunderclap scares the owl), hits and a win. */
function iconSparResult(): SparResult {
  const pay = (pet: Pet, plan: Plan, nonce: number): SparPayload => ({ pet, senderCoopId: 'de0de0de', senderCoopName: 'Dev', plan, nonce, simVersion: 1, replyTo: 0 });
  return simulateSpar(
    pay(sparPet('fox', '0a0a0a0a0a01', 'Pip', [90, 90, 20, 40], 3), ['guard', 'trick', 'pounce'], 4),
    pay(sparPet('owl', '0b0b0b0b0b02', 'Hoot', [20, 30, 90, 40], 1), ['pounce', 'guard', 'trick'], 1004),
  );
}
/** The beats shown, by what their icons are: a reveal (Guard, Pounce), its clash (Guard's shield), the critical hit, a flinch's clash (Trick, flinch), a hit, the last clash (Pounce, Trick) and the win (the ribbon). */
const ICON_SPAR_BEATS: readonly { beat: number; what: string }[] = [
  { beat: 0, what: 'reveal' }, { beat: 1, what: 'clash' }, { beat: 2, what: 'score.critical' }, { beat: 6, what: 'clash' },
  { beat: 7, what: 'score.hit' }, { beat: 9, what: 'clash' }, { beat: 11, what: 'result' },
];

/** The real SparFight, one per beat (shoot it with reduced motion, so each icon holds still): the spar icons in the arena as a fight shows them. */
function IconSpar({ alone }: { alone?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const result = useMemo(iconSparResult, []);
  useEffect(() => {
    const t = setTimeout(() => { if (ref.current) ref.current.dataset.ready = '1'; }, 700);
    return () => clearTimeout(t);
  }, []);
  const wrong = ICON_SPAR_BEATS.filter((b) => result.log[b.beat]?.kind !== b.what && result.log[b.beat]?.key !== b.what);
  return (
    <div ref={ref} data-still="icon-spar" style={alone ? { position: 'absolute', left: 0, top: 0, width: '760px', display: 'grid', gridTemplateColumns: '360px 360px', gap: '12px', background: '#fff4e0', padding: '8px' } : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 360px)', gap: '12px' }}>
      {wrong.length > 0 && <p role="alert">The spar log moved: beats {wrong.map((b) => b.beat).join(', ')} are not what this still shows.</p>}
      {ICON_SPAR_BEATS.map(({ beat }) => <div key={beat} style={{ width: '360px' }}><SparFight result={result} mySide="a" from={beat} announce={false} onDone={() => {}} /></div>)}
    </div>
  );
}

/** The real MoveIcon (a soft canvas) as the plan shows it (48 CSS px) and in a locked plan's cream frame (32 px, 2 px padding). */
function IconMoves({ alone }: { alone?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => { if (ref.current) ref.current.dataset.ready = '1'; }, 700);
    return () => clearTimeout(t);
  }, []);
  const moves = ['pounce', 'guard', 'trick'] as const;
  return (
    <div ref={ref} data-still="icon-moves" style={alone ? { position: 'fixed', left: 0, top: 0, width: '360px', background: '#fff4e0', padding: '8px' } : { width: '360px' }}>
      <div style={{ display: 'flex', gap: '12px', background: '#f3e2c4', padding: '8px' }}>{moves.map((m) => <MoveIcon key={m} move={m} label={m} />)}</div>
      <button type="button" class="locked-watch notch" style={{ marginTop: '8px' }}>
        <strong>Watch with your locked plan</strong>
        <span class="locked-plan"><span>Hush</span>{moves.map((m) => <MoveIcon key={m} move={m} label={m} />)}</span>
      </button>
    </div>
  );
}

interface IconStillSpec { name: string; render: (alone: boolean) => preact.JSX.Element }
const ICON_STILLS: readonly IconStillSpec[] = [
  { name: 'icon-sheet', render: (alone) => <IconSheet alone={alone} /> },
  { name: 'icon-true', render: (alone) => <IconTrue alone={alone} /> },
  { name: 'icon-scene', render: (alone) => <IconScene alone={alone} /> },
  { name: 'icon-spar', render: (alone) => <IconSpar alone={alone} /> },
  { name: 'icon-moves', render: (alone) => <IconMoves alone={alone} /> },
];

function SoftIconsSection() {
  return (
    <section data-soft-icons>
      <h2>Soft art: the icons</h2>
      <p>The overlays, the spar icons and the trip icons: old cells above soft icons at 8x, at true size on the grounds they show on, in the Coop and in the arena.</p>
      {ICON_STILLS.map((s) => <div key={s.name}>{s.render(false)}</div>)}
    </section>
  );
}

// ---------- motion stills ----------

/**
 * A contact strip of the world in motion: the phone's view of an area (centred, or at the area's left edge to show the
 * Yard's pond) at each of `times`, side by side, with ambient motion on; or, with `moving` false, the still scene.
 */
interface MotionSpec { name: string; area: AreaKey; season: SeasonKey; times: readonly number[]; left: boolean; moving: boolean }
const SECONDS = [0, 1000, 2000, 3000, 4000, 5000] as const;
const SLOW = [0, 5000, 10_000, 15_000, 20_000, 25_000] as const;
const MOTION_SEASONS: readonly SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];
const MOTION_STILLS: readonly MotionSpec[] = [
  ...STILL_AREAS.flatMap((area) => MOTION_SEASONS.map((season) => ({ name: `motion-${area}-${season}`, area, season, times: SECONDS, left: false, moving: true }))),
  ...MOTION_SEASONS.map((season) => ({ name: `motion-yard-${season}-left`, area: 'yard' as const, season, times: SECONDS, left: true, moving: true })),
  ...([['yard', 'summer'], ['meadow', 'spring'], ['orchard', 'autumn'], ['yard', 'winter']] as const).map(([area, season]) => ({ name: `motion-${area}-${season}-slow`, area, season, times: SLOW, left: false, moving: true })),
  // the still scene with reduced motion, at two times: the two must be the same, pixel for pixel
  { name: 'motion-still-yard-a', area: 'yard', season: 'summer', times: [1000], left: true, moving: false },
  { name: 'motion-still-yard-b', area: 'yard', season: 'summer', times: [8300], left: true, moving: false },
];
const MOTION_GAP = 8;

function MotionStrip({ spec, alone = false }: { spec: MotionSpec; alone?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const A = AREAS[spec.area];
  const w = spec.times.length * PHONE.w + (spec.times.length - 1) * MOTION_GAP, h = PHONE.h;
  const cam = { x: spec.left ? 0 : Math.round((A.px.w - PHONE.w) / 2), y: Math.round((A.px.h - PHONE.h) / 2) };
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const d = softDensity();
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = '#3d2b40';
    ctx.fillRect(0, 0, w, h);
    spec.times.forEach((t, i) => {
      ctx.save();
      ctx.translate(i * (PHONE.w + MOTION_GAP), 0);
      ctx.beginPath();
      ctx.rect(0, 0, PHONE.w, PHONE.h);
      ctx.clip();
      const sprites = [...thingSprites(A.things, cam, STILL_EGGS, t, stillState(spec.season), spec.moving), ...ambientSprites(A, cam, t, spec.season, spec.moving)];
      drawWorldFrame(ctx, cam, PHONE, spec.season, sprites, A, t, spec.moving);
      ctx.restore();
    });
    canvas.dataset.ready = '1';
  }, [spec]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas
        ref={ref}
        data-still={spec.name}
        style={alone ? { position: 'fixed', left: 0, top: 0, width: `${w}px`, height: `${h}px` } : { width: `${w}px`, maxWidth: '100%', height: 'auto', display: 'block' }}
      />
      <figcaption>{spec.name}: {spec.moving ? 'ambient motion' : 'reduced motion (still)'} at {spec.times.map((t) => `${t / 1000} s`).join(', ')}.</figcaption>
    </figure>
  );
}

// ---------- live previews ----------

/** The frame rate of a live preview (the world draws at the screen's; a dev preview needs no more than this). */
const LIVE_FPS = 30;
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A moving preview of an area at phone size: ambient motion on, as the world draws it. It stops under reduced motion
 * (one still frame, as the world's) and draws only while it is on screen, at most LIVE_FPS frames a second. The canvas's
 * backing store is its CSS size times the soft density, never scaled.
 */
function LivePreview({ area, season }: { area: AreaKey; season: SeasonKey }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const A = AREAS[area];
    const cam = { x: Math.round((A.px.w - PHONE.w) / 2), y: Math.round((A.px.h - PHONE.h) / 2) };
    const d = softDensity();
    canvas.width = Math.round(PHONE.w * d);
    canvas.height = Math.round(PHONE.h * d);
    const state = stillState(season);
    const draw = (t: number, moving: boolean): void => {
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.imageSmoothingEnabled = true;
      const sprites = [...thingSprites(A.things, cam, STILL_EGGS, t, state, moving), ...ambientSprites(A, cam, t, season, moving)];
      drawWorldFrame(ctx, cam, PHONE, season, sprites, A, t, moving);
      canvas.dataset.ready = '1';
    };
    let raf = 0;
    let visible = typeof IntersectionObserver !== 'function';
    let last = -Infinity;
    const frame = (now: number): void => {
      raf = 0;
      if (!visible || reducedMotion()) return;
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / LIVE_FPS) return;
      last = now;
      draw(now, true);
    };
    const sync = (): void => {
      if (reducedMotion()) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        draw(0, false);
      } else if (visible && !raf) raf = requestAnimationFrame(frame);
    };
    const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
      sync();
    }) : undefined;
    seen?.observe(canvas);
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
    media?.addEventListener('change', sync);
    sync();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      seen?.disconnect();
      media?.removeEventListener('change', sync);
    };
  }, [area, season]);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas ref={ref} data-live={area} style={{ width: `${PHONE.w}px`, height: `${PHONE.h}px`, display: 'block' }} />
      <figcaption>live-{area}-{season}: ambient motion, still under reduced motion.</figcaption>
    </figure>
  );
}

function SoftStillsSection() {
  const [season, setSeason] = useState<SeasonKey>('summer');
  return (
    <section data-soft-stills>
      <h2>Soft art: the world</h2>
      <h3>Each area, in every season and with seasons off (bare, then with its things)</h3>
      {STILLS.map((spec) => <SoftStill key={stillName(spec)} spec={spec} />)}
      <h3>Every thing, in every season</h3>
      {SHEETS.map((spec) => <ThingSheet key={spec.name} spec={spec} />)}
      <h3>The keeper</h3>
      {KEEPER_SHEETS.map((spec) => <KeeperSheet key={spec.name} spec={spec} />)}
      {KEEPER_YARD_STILLS.map((s) => <KeeperYardStill key={s.name} name={s.name} season={s.season} />)}
      <KeeperStrip />
      <h3>The decor, at 24 px and 72 px, and in the Yard</h3>
      {DECOR_SHEETS.map((spec) => <DecorSheet key={spec.name} spec={spec} />)}
      {DECOR_YARD_STILLS.map((spec) => <DecorYardStill key={spec.name} spec={spec} />)}
      <h3>Moving previews</h3>
      <label>Season: <select value={season} onChange={(e) => setSeason((e.target as HTMLSelectElement).value as SeasonKey)}>
        {MOTION_SEASONS.map((k) => <option key={k} value={k}>{k}</option>)}
      </select></label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
        {STILL_AREAS.map((area) => <LivePreview key={area} area={area} season={season} />)}
      </div>
      {/* one strip here (each is six phone views wide); the rest by name, ?still=motion-… */}
      {MOTION_STILLS.filter((spec) => spec.name === 'motion-yard-summer').map((spec) => <MotionStrip key={spec.name} spec={spec} />)}
    </section>
  );
}

function FestivalSection() {
  return (
    <section>
      <h2>Festival decorations</h2>
      {Object.keys(FESTIVAL_LOOKS).map((key) => <FestivalView key={key} festival={key} />)}
    </section>
  );
}

// ---------- the games (soft art, phase 3) ----------

/** How many sprites a band of the game sheet holds. */
const GAME_ROW = 7;

/** Every game sprite at 8x, the old cell above the soft sprite (the empty heart never had one), boxes outlined. */
function GameSheet({ alone }: { alone?: boolean }) {
  const s = 8, cell = 16 * s + ICON_GAP;
  const bands = Math.ceil(GAME_SPRITES.length / GAME_ROW);
  const w = GAME_ROW * cell + ICON_GAP, h = bands * 2 * cell + ICON_GAP;
  return (
    <SoftCanvasStill name="game-sheet" w={w} h={h} alone={alone} caption={`game-sheet: the game sprites (${GAME_SPRITES.join(', ')}) at 8x, ${GAME_ROW} a band: old cells above soft sprites, the soft sprites' boxes outlined.`} draw={(ctx, d) => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      GAME_SPRITES.forEach((key, i) => {
        const x = ICON_GAP + (i % GAME_ROW) * cell, y = ICON_GAP + Math.floor(i / GAME_ROW) * 2 * cell;
        oldIconAt(ctx, 'games', key, x, y, 16 * s);
        drawGameSprite(ctx, key, x, y + cell, s);
        boxLine(ctx, x, y + cell, 16 * s, d);
      });
    }} />
  );
}

/** The grounds the game sprites show on: cream buttons, the Match card's back and matched cards, the pond, the stove, the sky and Dance Off's stage. */
const GAME_GROUNDS: readonly [string, string][] = [
  ['cream', PALETTE[2]!], ['plum', PALETTE[0]!], ['sprout', PALETTE[12]!], ['pond', PALETTE[9]!], ['stove', PALETTE[14]!], ['sky', '#bfe3f2'], ['stage', '#ffdcc8'],
];

/** Every game sprite at 16, 32 and 48 CSS px (a canvas game shows them at about 44), on each ground. */
function GameTrue({ alone }: { alone?: boolean }) {
  const cell = 16 + 4 + 32 + 4 + 48 + 8, band = 4 + 48 + 4;
  const w = GAME_SPRITES.length * cell + 8, h = GAME_GROUNDS.length * band;
  return (
    <SoftCanvasStill name="game-true" w={w} h={h} alone={alone} caption={`game-true: every game sprite at 16, 32 and 48 CSS px on ${GAME_GROUNDS.map(([n]) => n).join(', ')}.`} draw={(ctx) => {
      GAME_GROUNDS.forEach(([, colour], r) => {
        const y = r * band;
        ctx.fillStyle = colour;
        ctx.fillRect(0, y, w, band);
        GAME_SPRITES.forEach((key, i) => {
          const x = 8 + i * cell;
          drawGameSprite(ctx, key, x, y + 4 + 32, 1);
          drawGameSprite(ctx, key, x + 20, y + 4 + 16, 2);
          drawGameSprite(ctx, key, x + 56, y + 4, 3);
        });
      });
    }} />
  );
}

/** The four games' own backdrops at 2x (about their size on a phone), each with the shapes the game draws over it. */
function GameFields({ alone }: { alone?: boolean }) {
  const z = 2, gap = 12, cw = 120 * z;
  const rows: readonly (readonly [string, number])[] = [['dance', DANCE_RULES.fieldH], ['visitors', 96], ['stack', STACK_RULES.fieldH], ['copy', 56]];
  const w = 2 * cw + 3 * gap;
  const h = gap + Math.max(rows[0]![1], rows[1]![1]) * z + gap + Math.max(rows[2]![1], rows[3]![1]) * z + gap;
  return (
    <SoftCanvasStill name="game-fields" w={w} h={h} alone={alone} caption="game-fields: Dance Off's stage (a flash in the middle lane, notes falling, one missed), Visitors' room (a visitor wanting a cake, the bubble, the patience bar at 40%), Rock Stack's sky (hills, ground, a stack, the swinging rock) and Copy Me's room (the gold pad's light), at 2x, reduced motion." draw={(ctx) => {
      ctx.fillStyle = '#fff4e0';
      ctx.fillRect(0, 0, w, h);
      const at = (i: number): [number, number] => [gap + (i % 2) * (cw + gap), gap + Math.floor(i / 2) * (Math.max(rows[0]![1], rows[1]![1]) * z + gap)];
      const field = (i: number, paint: (fh: number) => void): void => {
        const [x, y] = at(i);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(z, z);
        ctx.beginPath();
        ctx.rect(0, 0, 120, rows[i]![1]); // as the game's canvas edge does
        ctx.clip();
        paint(rows[i]![1]);
        ctx.restore();
      };
      field(0, (fh) => {
        drawGameField(ctx, 'dance', 120, fh, 0, true);
        drawDanceFlash(ctx, 40, 0, 40, fh, '#f7c84a');
        drawGameSprite(ctx, 'note', 12, 20, 1);
        drawGameSprite(ctx, 'note', 52, 50, 1);
        ctx.globalAlpha = 0.35;
        drawGameSprite(ctx, 'note', 92, 86, 1);
        ctx.globalAlpha = 1;
      });
      field(1, (fh) => {
        drawGameField(ctx, 'visitors', 120, fh, 0, true);
        drawGameSprite(ctx, 'visitor', 12, 46, 2);
        drawThoughtBubble(ctx, 44, 8, 44, 36, [[42, 42, 4], [41, 48, 3]]);
        drawGameSprite(ctx, 'cake', 50, 10, 2);
        drawPatienceBar(ctx, 8, 88, 104, 4, 0.4);
      });
      field(2, (fh) => {
        drawGameField(ctx, 'stack', 120, fh, 0, true);
        drawStackHills(ctx, 120, fh, 0);
        drawStackGround(ctx, fh - 2, 120);
        [[30, 48], [34, 44], [36, 40], [38, 37]].forEach(([x, bw], i) => drawStackRock(ctx, x!, fh - STACK_RULES.rockH * (i + 1), bw!, STACK_RULES.rockH, i % 3));
        drawStackRock(ctx, 70, fh - STACK_RULES.rockH * 5 - 6, 37, STACK_RULES.rockH, 1);
      });
      field(3, (fh) => {
        drawGameField(ctx, 'copy', 120, fh, 0, true);
        drawCopyLight(ctx, 54, 4, 12, '#f7c84a');
      });
    }} />
  );
}

// ---------- the side-on scenes (soft art, phase 3) ----------

/** The festival looks in a scene panel's order: none, then every festival. */
const SCENE_FESTIVALS: readonly (string | undefined)[] = [undefined, ...Object.keys(FESTIVAL_LOOKS)];
const SCENE_GAP = 8;

/** The Coop's backdrop in one season (or seasons off) with no festival and each festival's decoration, three a row, at a moment of their motion. */
function SceneLooks({ season, alone }: { season?: SeasonKey; alone?: boolean }) {
  const { w: sw, h: sh, ground, base } = PET_CANVASES.scene;
  const w = 3 * sw + 4 * SCENE_GAP, h = 3 * sh + 4 * SCENE_GAP;
  const name = `scene-looks-${season ?? 'off'}`;
  return (
    <SoftCanvasStill name={name} w={w} h={h} alone={alone} caption={`${name}: the Coop's backdrop, ${season ?? 'seasons off'}, three a row: ${SCENE_FESTIVALS.map((f) => f ?? 'no festival').join(', ')}.`} draw={(ctx) => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      SCENE_FESTIVALS.forEach((festival, i) => {
        ctx.save();
        ctx.translate(SCENE_GAP + (i % 3) * (sw + SCENE_GAP), SCENE_GAP + Math.floor(i / 3) * (sh + SCENE_GAP));
        ctx.beginPath();
        ctx.rect(0, 0, sw, sh);
        ctx.clip();
        drawBackdrop(ctx, sw, sh, ground, base, 4321 + i * 700, false, festival, season);
        ctx.restore();
      });
    }} />
  );
}

/** A grid of real Scenes (soft canvases, laid out 360 CSS px wide as on a phone), ready a moment after they mount. */
function SceneGrid({ name, alone, scenes }: { name: string; alone?: boolean; scenes: readonly { pets: PetEntry[]; festival?: string; season?: SeasonKey; caption: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => { if (ref.current) ref.current.dataset.ready = '1'; }, 900);
    return () => clearTimeout(t);
  }, []);
  return (
    <div ref={ref} data-still={name} style={{ ...(alone ? { position: 'absolute', left: 0, top: 0 } : {}), width: '760px', display: 'grid', gridTemplateColumns: '360px 360px', gap: '12px', background: '#fff4e0', padding: '8px' }}>
      {scenes.map((s, i) => (
        <figure key={i} style={{ margin: 0 }}>
          <Scene pets={s.pets} eggs={[]} notes={[]} awayCount={0} onPet={() => {}} onNote={() => {}} {...(s.festival ? { festival: s.festival } : {})} {...(s.season ? { season: s.season } : {})} />
          <figcaption style={{ fontSize: '11px' }}>{s.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/** A festival for each season's still, so the five show five looks. */
const SEASON_FESTIVAL: Readonly<Record<SeasonKey | 'off', string>> = { spring: 'snuggle-festival', summer: 'games-gala', autumn: 'friendship-feast', winter: 'starry-night', off: 'spar-cup' };

/** The real Coop in a season (or seasons off): one pet and four, with no festival and with one. */
function SceneCoop({ season, alone }: { season?: SeasonKey; alone?: boolean }) {
  const festival = SEASON_FESTIVAL[season ?? 'off'];
  const one = useMemo(() => yardPets(1, 2), []), four = useMemo(() => yardPets(4, 2), []);
  return (
    <SceneGrid name={`scene-coop-${season ?? 'off'}`} alone={alone} scenes={[
      { pets: one, ...(season ? { season } : {}), caption: `${season ?? 'seasons off'}, one pet` },
      { pets: four, ...(season ? { season } : {}), caption: `${season ?? 'seasons off'}, four pets` },
      { pets: one, festival, ...(season ? { season } : {}), caption: `${season ?? 'seasons off'}, ${festival}, one pet` },
      { pets: four, festival, ...(season ? { season } : {}), caption: `${season ?? 'seasons off'}, ${festival}, four pets` },
    ]} />
  );
}

/** Four pets of one stage and size, of different species, as a full coop. */
function fullCoop(stage: Stage, size: Size, seed: number): PetEntry[] {
  const keys = SPECIES.map((sp) => sp.key);
  return Array.from({ length: 4 }, (_, i) => {
    const species = SPECIES.find((sp) => sp.key === keys[(seed * 3 + i * 5) % keys.length])!;
    return fakeEntry(species, stage, species.forms[0]!.id, species.patterns[0]!.id, size, 0, 8100 + seed * 10 + i);
  });
}

/** Full coops at the edge: four chonky adults (whose art the edges cut before phase 3), four small adults, four chonky and four normal babies. */
function SceneFull({ alone }: { alone?: boolean }) {
  const coops = useMemo(() => [fullCoop('adult', 'chonky', 1), fullCoop('adult', 'small', 2), fullCoop('baby', 'chonky', 3), fullCoop('baby', 'normal', 4)], []);
  return (
    <SceneGrid name="scene-coop-full" alone={alone} scenes={[
      { pets: coops[0]!, caption: 'four chonky adults' }, { pets: coops[1]!, caption: 'four small adults' },
      { pets: coops[2]!, caption: 'four chonky babies' }, { pets: coops[3]!, caption: 'four normal babies' },
    ]} />
  );
}

/** The arena's six event props at 4x, the old cell above the soft prop, boxes outlined. */
function SceneArenaProps({ alone }: { alone?: boolean }) {
  const s = 4, side = 32 * s, cell = side + ICON_GAP;
  const w = ARENA_PROPS.length * cell + ICON_GAP, h = 2 * cell + ICON_GAP;
  return (
    <SoftCanvasStill name="scene-arena-props" w={w} h={h} alone={alone} caption={`scene-arena-props: the arena props (${ARENA_PROPS.join(', ')}) at 4x: old cells above soft props, the soft props' boxes outlined.`} draw={(ctx, d) => {
      ctx.fillStyle = '#d6eef4';
      ctx.fillRect(0, 0, w, h);
      ARENA_PROPS.forEach((prop, i) => {
        const x = ICON_GAP + i * cell;
        oldIconAt(ctx, 'arena', prop, x, ICON_GAP, side);
        drawArenaProp(ctx, prop, x, ICON_GAP + cell, side);
        boxLine(ctx, x, ICON_GAP + cell, side, d);
      });
    }} />
  );
}

/** The arena at 2x with no event and each prop, two a row, at one moment. */
function SceneArena({ alone }: { alone?: boolean }) {
  const aw = ARENA_W * 2, ah = ARENA_H * 2, props = [null, ...ARENA_PROPS] as const;
  const w = 2 * aw + 3 * SCENE_GAP, h = Math.ceil(props.length / 2) * (ah + SCENE_GAP) + SCENE_GAP;
  return (
    <SoftCanvasStill name="scene-arena" w={w} h={h} alone={alone} caption={`scene-arena: the spar arena at 2x, two a row: ${props.map((p) => p ?? 'no event').join(', ')}.`} draw={(ctx) => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      props.forEach((prop, i) => {
        ctx.save();
        ctx.translate(SCENE_GAP + (i % 2) * (aw + SCENE_GAP), SCENE_GAP + Math.floor(i / 2) * (ah + SCENE_GAP));
        ctx.scale(2, 2);
        ctx.beginPath();
        ctx.rect(0, 0, ARENA_W, ARENA_H);
        ctx.clip();
        drawArena(ctx, ARENA_W, ARENA_H, prop, 1000, false);
        ctx.restore();
      });
    }} />
  );
}

/** The backdrop at the other sizes it is drawn: the pet page (3 px blocks), Hop and Snack Catch (1 px blocks), at 3x. */
function SceneSizes({ alone }: { alone?: boolean }) {
  const pet = PET_CANVASES.pet;
  const panels: readonly [number, number, number, number, SeasonKey | undefined, string][] = [
    [pet.w, pet.h, pet.ground, pet.base, 'summer', 'the pet page, summer'], [pet.w, pet.h, pet.ground, pet.base, 'winter', 'the pet page, winter'],
    [HOP_RULES.fieldW, 96, HOP_RULES.groundY, 1, undefined, 'Hop'], [SNACK_RULES.fieldW, SNACK_RULES.fieldH, SNACK_RULES.catchY + 10, 1, undefined, 'Snack Catch'],
  ];
  const k = 3, w = panels.reduce((a, [pw]) => a + pw * k + SCENE_GAP, SCENE_GAP), h = Math.max(...panels.map(([, ph]) => ph * k)) + 2 * SCENE_GAP;
  return (
    <SoftCanvasStill name="scene-sizes" w={w} h={h} alone={alone} caption={`scene-sizes: the backdrop at 3x as ${panels.map((p) => p[5]).join(', ')} draw it.`} draw={(ctx) => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      let x = SCENE_GAP;
      for (const [pw, ph, g, p, season] of panels) {
        ctx.save();
        ctx.translate(x, SCENE_GAP);
        ctx.scale(k, k);
        ctx.beginPath();
        ctx.rect(0, 0, pw, ph);
        ctx.clip();
        drawBackdrop(ctx, pw, ph, g, p, 2500, false, undefined, season);
        ctx.restore();
        x += pw * k + SCENE_GAP;
      }
    }} />
  );
}

/** Postcards (their own 1200 × 800 canvases, shown 600 CSS px wide), two a row. */
function ScenePostcards({ name, cards, alone }: { name: string; cards: readonly { backdrop: Parameters<typeof drawPostcard>[1]['backdrop']; season?: SeasonKey; caption: string }[]; alone?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const pet = useMemo(() => fakeEntry(speciesByKey('fox'), 'adult', 1, 0, 'normal', 0, 9401), []);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll('canvas').forEach((canvas, i) => {
      const card = cards[i]!;
      const ctx = canvas.getContext('2d');
      if (ctx) drawPostcard(ctx, { entry: pet, coopName: 'Stills barn', backdrop: card.backdrop, caption: card.caption, date: Date.UTC(2026, 11, 26, 12), ...(card.season ? { season: card.season } : {}) });
    });
    const t = setTimeout(() => { root.dataset.ready = '1'; }, 300);
    return () => clearTimeout(t);
  }, [name]);
  return (
    <div ref={ref} data-still={name} style={{ ...(alone ? { position: 'absolute', left: 0, top: 0 } : {}), width: '1232px', display: 'grid', gridTemplateColumns: '600px 600px', gap: '8px', background: '#fff4e0', padding: '8px' }}>
      {cards.map((c) => <canvas key={c.caption} width={1200} height={800} style={{ width: '600px', height: '400px' }} />)}
    </div>
  );
}

const POSTCARD_SEASONS: readonly SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];

interface SceneStillSpec { name: string; render: (alone: boolean) => preact.JSX.Element }
const SCENE_STILLS: readonly SceneStillSpec[] = [
  ...([...(Object.keys(SEASON_LOOKS) as SeasonKey[]), undefined] as const).map((season): SceneStillSpec => ({ name: `scene-looks-${season ?? 'off'}`, render: (alone) => <SceneLooks season={season} alone={alone} /> })),
  ...([...(Object.keys(SEASON_LOOKS) as SeasonKey[]), undefined] as const).map((season): SceneStillSpec => ({ name: `scene-coop-${season ?? 'off'}`, render: (alone) => <SceneCoop season={season} alone={alone} /> })),
  { name: 'scene-coop-full', render: (alone) => <SceneFull alone={alone} /> },
  { name: 'scene-arena-props', render: (alone) => <SceneArenaProps alone={alone} /> },
  { name: 'scene-arena', render: (alone) => <SceneArena alone={alone} /> },
  { name: 'scene-sizes', render: (alone) => <SceneSizes alone={alone} /> },
  { name: 'scene-postcards-yard', render: (alone) => <ScenePostcards name="scene-postcards-yard" alone={alone} cards={POSTCARD_SEASONS.map((season) => ({ backdrop: { kind: 'yard' as const }, season, caption: `The yard in ${season}` }))} /> },
  { name: 'scene-postcards-spots', render: (alone) => <ScenePostcards name="scene-postcards-spots" alone={alone} cards={PLACES.map((p) => ({ backdrop: { kind: 'spot' as const, placeId: p.id }, caption: p.name }))} /> },
];

/** The side-on scenes: every season and festival look, the real Coop, the arena and its props, the other sizes, the postcards. */
function ScenesSection() {
  return (
    <section data-soft-scenes>
      <h2>Soft art: the side-on scenes</h2>
      {SCENE_STILLS.map((s) => <div key={s.name}>{s.render(false)}</div>)}
    </section>
  );
}

interface GameStillSpec { name: string; render: (alone: boolean) => preact.JSX.Element }
const GAME_STILLS: readonly GameStillSpec[] = [
  { name: 'game-sheet', render: (alone) => <GameSheet alone={alone} /> },
  { name: 'game-true', render: (alone) => <GameTrue alone={alone} /> },
  { name: 'game-fields', render: (alone) => <GameFields alone={alone} /> },
];

/** The mini-games' art: old cells above the soft sprites at 8x, the sprites at true size, and the games' own backdrops. */
function GamesSection() {
  return (
    <section data-soft-games>
      <h2>Soft art: the games</h2>
      <p>The game sprites, old above soft at 8x and at true size on the grounds they show on, then the backdrops of the games that paint their own. Six Match faces at 2× (their size on a card): {Array.from({ length: 6 }, (_, f) => faceSprite(f)).join(', ')}.</p>
      {GAME_STILLS.map((s) => <div key={s.name}>{s.render(false)}</div>)}
    </section>
  );
}

/** The app's four icons (public/icons, scripts/build-icons.mjs) at their true size, the maskable one in a round mask too. */
function AppIcons() {
  const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
  return (
    <div data-app-icons style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end' }}>
      {icons.map((file) => (
        <figure key={file} style={{ margin: 0 }}>
          <img src={`/icons/${file}`} alt="" style={{ display: 'block', width: '96px', height: '96px' }} />
          <figcaption>{file}</figcaption>
        </figure>
      ))}
      <figure style={{ margin: 0 }}>
        <img src="/icons/icon-maskable-512.png" alt="" style={{ display: 'block', width: '96px', height: '96px', borderRadius: '50%' }} />
        <figcaption>maskable, round</figcaption>
      </figure>
    </div>
  );
}

/**
 * Soft art, phase 3, in one place: the app icons; every small icon (overlays, spar icons, trip and place icons) old
 * above soft; every game sprite old above soft, at true size, and the games' own fields; the side-on scenes in each
 * season and with each festival, the real Coop, the spar arena with its props old above soft, and the postcards.
 */
function Phase3Section() {
  return (
    <section data-phase-3>
      <h2>Phase 3: icons, games, scenes and the app icon</h2>
      <p>Old cells sit above the soft art wherever the old grid is kept (icon-sheet, game-sheet, scene-arena-props). Each part below is also a still of its own (`?still=list`).</p>
      <AppIcons />
      <SoftIconsSection />
      <GamesSection />
      <ScenesSection />
    </section>
  );
}

export function SpriteGallery() {
  // nothing is loaded since soft art phase 3 (preloadSparArt resolves at once): kept so a sheet could be again
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    preloadSparArt()
      .then(() => setReady(true))
      .catch((e: unknown) => setError(String(e)));
  }, []);

  const only = new URLSearchParams(location.search).get('still');
  const one = only === null ? undefined : STILLS.find((spec) => stillName(spec) === only);
  const sheet = only === null ? undefined : SHEETS.find((spec) => spec.name === only);
  const keeperSheet = only === null ? undefined : KEEPER_SHEETS.find((spec) => spec.name === only);
  const keeperYard = only === null ? undefined : KEEPER_YARD_STILLS.find((s) => s.name === only);
  const decorSheet = only === null ? undefined : DECOR_SHEETS.find((spec) => spec.name === only);
  const decorYard = only === null ? undefined : DECOR_YARD_STILLS.find((spec) => spec.name === only);
  const motion = only === null ? undefined : MOTION_STILLS.find((spec) => spec.name === only);
  const petStill = only === null ? undefined : PET_STILLS.find((spec) => spec.name === only);
  const eggStill = only === null ? undefined : EGG_STILLS.find((spec) => spec.name === only);
  const hatStill = only === null ? undefined : HAT_STILLS.find((spec) => spec.name === only);
  const iconStill = only === null ? undefined : ICON_STILLS.find((spec) => spec.name === only);
  const gameStill = only === null ? undefined : GAME_STILLS.find((spec) => spec.name === only);
  const sceneStill = only === null ? undefined : SCENE_STILLS.find((spec) => spec.name === only);
  if (only !== null) {
    return (
      <main style={{ background: '#fff4e0', color: INK, padding: '0', fontFamily: 'monospace' }}>
        {only === 'list' ? <pre data-still-list>{JSON.stringify([...STILLS.map(stillName), ...SHEETS.map((spec) => spec.name), ...KEEPER_SHEETS.map((spec) => spec.name), ...KEEPER_YARD_STILLS.map((s) => s.name), ...DECOR_SHEETS.map((spec) => spec.name), ...DECOR_YARD_STILLS.map((spec) => spec.name), ...MOTION_STILLS.map((spec) => spec.name), ...PET_STILLS.map((spec) => spec.name), ...EGG_STILLS.map((spec) => spec.name), ...HAT_STILLS.map((spec) => spec.name), ...ICON_STILLS.map((spec) => spec.name), ...GAME_STILLS.map((spec) => spec.name), ...SCENE_STILLS.map((spec) => spec.name)])}</pre>
          : one ? ready && <SoftStill spec={one} alone />
            : sheet ? <ThingSheet spec={sheet} alone />
              : keeperSheet ? <KeeperSheet spec={keeperSheet} alone />
                : keeperYard ? ready && <KeeperYardStill name={keeperYard.name} season={keeperYard.season} alone />
                  : decorSheet ? <DecorSheet spec={decorSheet} alone />
                    : decorYard ? ready && <DecorYardStill spec={decorYard} alone />
                      : motion ? ready && <MotionStrip spec={motion} alone />
                        : petStill ? ready && petStill.render(true)
                          : eggStill ? ready && eggStill.render(true)
                            : hatStill ? ready && hatStill.render(true)
                              : iconStill ? ready && iconStill.render(true)
                                : gameStill ? ready && gameStill.render(true)
                                  : sceneStill ? ready && sceneStill.render(true)
                                    : <p role="alert">No still named {only}.</p>}
      </main>
    );
  }

  return (
    <main style={{ background: '#fff4e0', color: INK, padding: '16px', fontFamily: 'monospace' }}>
      <h1>Sprite gallery</h1>
      {error && <p role="alert">{error}</p>}
      {!ready && !error && <p>Loading sprites…</p>}
      {ready && (
        <>
          <SoftStillsSection />
          <SoftPetsSection />
          <SoftEggsSection />
          <SoftHatsSection />
          <Phase3Section />
          <SparSection />
          <FestivalSection />
          <SeasonSection />
          <DecorSection />
          {SPECIES.map((s) => (
            <section key={s.key}>
              <h2>{s.name}</h2>
              <HabitGrid species={s} />
            </section>
          ))}
        </>
      )}
    </main>
  );
}
