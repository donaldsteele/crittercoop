import { useEffect, useRef, useState } from 'preact/hooks';
import { DECOR, HABITS, HATS, KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS, KEEPER_SKINS, SPECIES } from '../../data';
import type { KeeperOption } from '../../data';
import type { SpeciesDef } from '../../data';
import type { Egg, KeeperLook, PetEntry, Size, Stage } from '../../core/types';
import { ADULT_ART_SIZE, ADULT_FRAME_ORDER, ADULT_SIZE, BABY_ART_SIZE, EGG_ART_SIZE, EGG_FRAME_ORDER, FRAME_ORDER, loadSpriteSheet, maskPixels } from '../../render/sprites';
import type { EggFrameKey, FrameKey, IndexedSprite } from '../../render/sprites';
import { drawHat, drawHatIcon, drawPixelHat, drawPixelHatIcon } from '../../render/hats';
import { paintFrame } from '../../render/recolor';
import { ADULT_ART, ART_PENDING, EGG_ART, drawEgg, drawPet, drawPetStill, drawSilhouette, preloadSprites, sizeScale, spriteSize } from '../../render/petRenderer';
import { drawOverlay } from '../../render/overlays';
import { HOP_RISE, type OverlayKey } from '../../render/habits';
import { EXPEDITION_ICONS, drawExpeditionIcon, preloadExpeditionArt } from '../../render/expeditionArt';
import { GAME_SPRITES, drawGameSprite, faceSprite, preloadGameArt } from '../../render/gameArt';
import { ARENA_PROPS, SPAR_ICONS, drawArena, drawSparIcon, preloadSparArt } from '../../render/sparArt';
import type { ArenaProp } from '../../render/sparArt';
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
import { PET_CANVASES, feetY, petBase } from '../layout';

// Dev-only page (#/dev/sprites): every species × form × pattern × frame, and every
// size × habit animated, so the art can be checked at phone scale. The Adults section puts
// each Baby frame beside its Adult frame, for every species with adult art. The Hats section puts
// a chosen hat on every species, stage and anchor frame. Festival decorations hangs each festival's yard look over
// the Coop backdrop. Seasons shows each season's yard, and one with a festival's bunting on top. World shows the keeper in
// every option, facing and walk frame. Soft art: the world (top) draws each area's soft ground, in every season and with seasons
// off, as drawWorldFrame draws it, then with its soft things on it, then every soft thing in every season on a plain
// ground, then the keeper (every hairstyle, hair colour, skin and shirt; every facing and walk frame; standing in the
// Yard at phone size), then the decor (every piece at its true icon size on grass, a button and a pressed button; at 72
// px; and all ten Yard spots filled, at phone scale); `?still=<name>` in the address shows just that one still
// (scripts/soft-stills.mjs). The same section ends with a live, moving preview of each area (still under reduced motion,
// paused while off screen). Soft art: the pets shows each species with soft art (phase 2): old beside new for every
// form at 6x, every frame and pattern at 3x, at true size on grass (the world's base 2 and the mini-games' base 0), in
// the Yard at phone size with the keeper, and on the pet card.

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

function setup(canvas: HTMLCanvasElement | null, w: number, h: number): CanvasRenderingContext2D | null {
  if (!canvas) return null;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

/** Static grid: rows are forms; columns are the six frames, then idle0 with each pattern. */
function FrameGrid({ species, sheet }: { species: SpeciesDef; sheet: IndexedSprite }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = 16 * SCALE + 8;
  const patterns = species.patterns.filter((p) => p.key !== 'none');
  useEffect(() => {
    const ctx = setup(ref.current, cell * (FRAME_ORDER.length + patterns.length), cell * species.forms.length);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    species.forms.forEach((form, row) => {
      const cells = [
        ...FRAME_ORDER.map((_, f) => paintFrame(sheet, f, form, species.patterns[0]!)),
        ...patterns.map((p) => paintFrame(sheet, 0, form, p)),
      ];
      cells.forEach((img, col) => ctx.drawImage(img, col * cell + 4, row * cell + 4, 16 * SCALE, 16 * SCALE));
    });
  }, [species, sheet]);
  return (
    <figure>
      <canvas ref={ref} />
      <figcaption>
        Rows: {species.forms.map((f) => f.name).join(', ')}. Columns: {FRAME_ORDER.join(', ')}, then idle0 with{' '}
        {patterns.map((p) => p.name).join(', ')}.
      </figcaption>
    </figure>
  );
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

// Two forms side by side fit a 390 px phone: 2 × (64 + 96) + 2 = 322 px of the 326 px column.
const BABY_CELL = 16 * SCALE;
const ADULT_W = ADULT_SIZE * SCALE;
const ADULT_CELL = ADULT_W + 4; // row height
const ADULT_ROWS = ADULT_FRAME_ORDER.length; // six frames, then idle0 with each pattern

/** One form: each row is a frame (then idle0 with patterns 1-3), Baby on the left and Adult on the right. */
function AdultPair({ species, form, baby, adult }: { species: SpeciesDef; form: SpeciesDef['forms'][number]; baby: IndexedSprite; adult: IndexedSprite }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = setup(ref.current, BABY_CELL + ADULT_W, ADULT_CELL * ADULT_ROWS);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const none = species.patterns[0]!;
    ADULT_FRAME_ORDER.forEach((key, row) => {
      const n = row - FRAME_ORDER.length + 1; // pattern id for the mask rows
      const pattern = n > 0 ? species.patterns.find((p) => p.id === n) ?? none : none;
      const frame = n > 0 ? 0 : row;
      const adultPattern = n > 0 ? { ...pattern, pixels: maskPixels(adult, ADULT_FRAME_ORDER.indexOf(key)) } : none;
      const y = row * ADULT_CELL + 2;
      const babyPattern = n > 0 ? { ...pattern, pixels: maskPixels(baby, ADULT_FRAME_ORDER.indexOf(key)) } : none;
      ctx.drawImage(paintFrame(baby, frame, form, babyPattern), 0, y + ADULT_W - 16 * SCALE, 16 * SCALE, 16 * SCALE);
      ctx.drawImage(paintFrame(adult, frame, form, adultPattern), BABY_CELL, y, ADULT_W, ADULT_W);
    });
  }, [species, form, baby, adult]);
  return (
    <figure style={{ margin: 0, width: `${BABY_CELL + ADULT_W}px` }}>
      <canvas ref={ref} />
      <figcaption>{form.name}{form.rare ? ' (rare)' : ''}</figcaption>
    </figure>
  );
}

function AdultsSection({ babies, adults }: { babies: Map<string, IndexedSprite>; adults: Map<string, IndexedSprite> }) {
  const withArt = SPECIES.filter((s) => babies.has(s.key) && adults.has(s.key));
  return (
    <section>
      <h2>Adults</h2>
      <p>
        Baby (left) and Adult (right) at 4×. Rows: {FRAME_ORDER.join(', ')}, then idle0 with patterns 1-3.
        {withArt.length < SPECIES.length && ` No adult art yet: ${SPECIES.filter((s) => !withArt.includes(s)).map((s) => s.name).join(', ')}.`}
      </p>
      {withArt.map((s) => (
        <div key={s.key}>
          <h3>{s.name}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px' }}>
            {s.forms.map((f) => <AdultPair key={f.id} species={s} form={f} baby={babies.get(s.key)!} adult={adults.get(s.key)!} />)}
          </div>
        </div>
      ))}
    </section>
  );
}

const HAT_FRAMES: readonly FrameKey[] = ['idle0', 'eat', 'sleep', 'happy', 'sad']; // one per HAT_ANCHORS frame
const HAT_SCALE = 2;
const HAT_PAD = 4; // layout px around each frame, so a hat that rises or pokes past the sides shows

/** One species wearing the hat: Baby frames on the top row, Adult frames below, at 2×. */
function HatRows({ species, hatId, baby, adult }: { species: SpeciesDef; hatId: number; baby: IndexedSprite; adult?: IndexedSprite }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = (ADULT_SIZE + HAT_PAD * 2) * HAT_SCALE;
  useEffect(() => {
    const ctx = setup(ref.current, cell * HAT_FRAMES.length, cell * (adult ? 2 : 1));
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const form = species.forms[0]!;
    const none = species.patterns[0]!;
    const rows: [Stage, IndexedSprite, number][] = [['baby', baby, 16]];
    if (adult) rows.push(['adult', adult, ADULT_SIZE]);
    rows.forEach(([stage, sheet, size], row) => {
      HAT_FRAMES.forEach((frame, col) => {
        const w = size * HAT_SCALE;
        const x = col * cell + (cell - w) / 2;
        const y = row * cell + (cell - w) / 2;
        ctx.fillStyle = '#fff4e0';
        ctx.fillRect(x, y, w, w); // the sprite box: a hat may poke a little past it, never far
        ctx.drawImage(paintFrame(sheet, FRAME_ORDER.indexOf(frame), form, none), x, y, w, w);
        drawPixelHat(ctx, hatId, species.key, stage, frame, x, y, HAT_SCALE, false);
      });
    });
  }, [species, hatId, baby, adult]);
  return (
    <figure style={{ margin: '4px 0' }}>
      <canvas ref={ref} />
      <figcaption>{species.name}</figcaption>
    </figure>
  );
}

/** Pick a hat, then see it on every species, Baby and Adult, in each frame that can have its own anchor. */
function HatsSection({ babies, adults }: { babies: Map<string, IndexedSprite>; adults: Map<string, IndexedSprite> }) {
  const [hatId, setHatId] = useState(HATS[0]!.id);
  const icons = useRef<HTMLCanvasElement>(null);
  const icon = 12 * 2 + 4;
  useEffect(() => {
    const ctx = setup(icons.current, 6 * icon, Math.ceil(HATS.length / 6) * icon);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    HATS.forEach((h, i) => drawPixelHatIcon(ctx, h.id, (i % 6) * icon + 2, Math.floor(i / 6) * icon + 2, 2));
  }, [icon]);
  return (
    <section>
      <h2>Hats (the old pixel cells)</h2>
      <figure style={SPAR_FIGURE}>
        <canvas ref={icons} />
        <figcaption>The old hat cells (drawPixelHatIcon) at 2×, in HATS order: {HATS.map((h) => h.name).join(', ')}.</figcaption>
      </figure>
      <label>
        Hat{' '}
        <select value={hatId} onChange={(e) => setHatId(Number((e.target as HTMLSelectElement).value))}>
          {HATS.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.spot})</option>)}
        </select>
      </label>
      <p>Baby (top row) and Adult (bottom row) at 2×: {HAT_FRAMES.join(', ')}. The cream square is the sprite box.</p>
      {SPECIES.filter((s) => babies.has(s.key)).map((s) => (
        <HatRows key={s.key} species={s} hatId={hatId} baby={babies.get(s.key)!} adult={adults.get(s.key)} />
      ))}
    </section>
  );
}

function OverlayStrip() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = setup(ref.current, OVERLAYS.length * 48, 48);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    OVERLAYS.forEach((k, i) => drawOverlay(ctx, k, i * 48 + 8, 8, SCALE));
  }, []);
  return (
    <figure>
      <canvas ref={ref} />
      <figcaption>Overlays: {OVERLAYS.join(', ')}.</figcaption>
    </figure>
  );
}

/** Spar figures drop the default side margin so the strips fit a 390 px phone. */
const SPAR_FIGURE = { margin: '8px 0' };

/** Spar icons at 4× (top row) and 3× (bottom row). */
function SparIconStrip() {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = 8 * SCALE + 8;
  useEffect(() => {
    const ctx = setup(ref.current, SPAR_ICONS.length * cell, cell + 8 * 3 + 8);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    SPAR_ICONS.forEach((icon, i) => {
      drawSparIcon(ctx, icon, i * cell + 4, 4, SCALE);
      drawSparIcon(ctx, icon, i * cell + 8, cell + 4, 3);
    });
  }, []);
  return (
    <figure style={SPAR_FIGURE}>
      <canvas ref={ref} />
      <figcaption>Spar icons at 4× and 3×: {SPAR_ICONS.join(', ')}.</figcaption>
    </figure>
  );
}

const ARENA_W = 144;
const ARENA_H = 84;

/** The arena with one event prop (or none), animated, shown at 2×. */
function ArenaView({ prop }: { prop: ArenaProp | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = setup(ref.current, ARENA_W, ARENA_H);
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
      <canvas ref={ref} style={{ width: `${ARENA_W * 2}px`, imageRendering: 'pixelated' }} />
      <figcaption>Arena: {prop ?? 'no event'}.</figcaption>
    </figure>
  );
}

function SparSection() {
  return (
    <section>
      <h2>Spar</h2>
      <SparIconStrip />
      {[null, ...ARENA_PROPS].map((prop) => <ArenaView key={prop ?? 'none'} prop={prop} />)}
    </section>
  );
}

/** One festival's yard decoration over the Coop backdrop, at the Coop's own size, animated. */
function FestivalView({ festival, season }: { festival?: string; season?: SeasonKey }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h, ground, base } = PET_CANVASES.scene;
  useEffect(() => {
    const ctx = setup(ref.current, w, h);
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
      <canvas ref={ref} style={{ width: `${w}px`, maxWidth: '100%', imageRendering: 'pixelated' }} />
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

/** `count` normal adults (or babies, `stage`) of different species with art, as a coop's pets: the usual full coop is four adults. */
function yardPets(count: number, seed: number, stage: Stage = 'adult'): PetEntry[] {
  const keys = (stage === 'adult' ? ADULT_ART : SPECIES.filter((sp) => !ART_PENDING.has(sp.key)).map((sp) => sp.key));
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

/** An old sheet frame in form `formId` (idle0 with a mask pattern for the pattern columns), drawn crisp in its box. */
function oldPetAt(ctx: CanvasRenderingContext2D, species: SpeciesDef, sheet: IndexedSprite, formId: number, frame: FrameKey, pattern: number, x: number, y: number, side: number): void {
  const form = species.forms.find((f) => f.id === formId) ?? species.forms[0]!;
  const none = species.patterns[0]!;
  const def = species.patterns.find((p) => p.id === pattern) ?? none;
  const mask = pattern ? ADULT_FRAME_ORDER.indexOf(`pattern${pattern}` as (typeof ADULT_FRAME_ORDER)[number]) : -1;
  const img = paintFrame(sheet, FRAME_ORDER.indexOf(frame), form, mask < 0 ? none : { ...def, pixels: maskPixels(sheet, mask) });
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, side, side);
  ctx.imageSmoothingEnabled = smooth;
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
function PetCompare({ species, formId, baby, adult, alone }: { species: SpeciesDef; formId: number; baby: IndexedSprite; adult: IndexedSprite; alone?: boolean }) {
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
          if (r.old) oldPetAt(ctx, species, r.stage === 'adult' ? adult : baby, formId, c.frame, c.pattern, x, by, side);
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

/** Every pet still, by name: old beside new (once the old sheets load), the sheet, true sizes, the Yard, the card. */
interface PetStillSpec { name: string; render: (alone: boolean, babies: Map<string, IndexedSprite>, adults: Map<string, IndexedSprite>) => preact.JSX.Element | null }
const PET_STILLS: readonly PetStillSpec[] = SOFT_KEYS.flatMap((key) => {
  const species = SPECIES.find((s) => s.key === key)!;
  return [
    ...species.forms.map((f) => ({
      name: `pet-compare-${key}-${f.id}`,
      render: (alone: boolean, babies: Map<string, IndexedSprite>, adults: Map<string, IndexedSprite>) => (babies.has(key) && adults.has(key)
        ? <PetCompare species={species} formId={f.id} baby={babies.get(key)!} adult={adults.get(key)!} alone={alone} /> : null),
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
/** A species' egg colours: form 1, the `extra` colour as the pattern (as petRenderer colours eggs). */
function eggColours(species: SpeciesDef) {
  const form = species.forms[0]!;
  return { ...form, colors: { ...form.colors, pattern: form.colors.extra } };
}

/** The old egg sheets (the shared egg and each hybrid's own), loaded for old-beside-new; none until they load. */
function useOldEggs(): Map<string, IndexedSprite> | null {
  const [eggs, setEggs] = useState<Map<string, IndexedSprite> | null>(null);
  useEffect(() => {
    void Promise.all([
      loadSpriteSheet('/sprites/egg.png', EGG_ART_SIZE, EGG_ART_SIZE).then((e) => ['plain', e] as const, () => null),
      ...EGG_ART.map((key) => loadSpriteSheet(`/sprites/${key}-egg.png`, EGG_ART_SIZE, EGG_ART_SIZE).then((e) => [key, e] as const, () => null)),
    ]).then((loaded) => setEggs(new Map(loaded.filter((l) => l !== null))));
  }, []);
  return eggs;
}

/** An old egg frame, crisp, in its square. */
function oldEggAt(ctx: CanvasRenderingContext2D, sheet: IndexedSprite, species: SpeciesDef, frame: EggFrameKey, x: number, y: number, side: number): void {
  const img = paintFrame(sheet, EGG_FRAME_ORDER.indexOf(frame), eggColours(species), species.patterns[0]!);
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, side, side);
  ctx.imageSmoothingEnabled = smooth;
}

/** A soft egg frame in its square, as drawEgg colours it. */
const softEggAt = (ctx: CanvasRenderingContext2D, kind: string, species: SpeciesDef, frame: EggFrameKey, x: number, y: number, side: number, d: number): void =>
  drawSoftEgg(ctx, kind, frame, petTones(eggColours(species)), x, y, side, d);

/** Old above new for every egg at 6x: the plain egg (in the Fox's colours) and each hybrid's own, egg0, egg1 and crack. */
function EggSheet({ alone }: { alone?: boolean }) {
  const old = useOldEggs();
  const z = 6, side = 16 * z, gap = 6, block = 3 * side + 2 * gap + 24, perRow = 3;
  const rowH = PET_LABEL + 2 * (side + gap) + 10;
  const w = perRow * block, h = Math.ceil(EGG_KINDS.length / perRow) * rowH;
  if (!old) return null;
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
          const sheet = old.get(kind);
          if (sheet) oldEggAt(ctx, sheet, species, frame, x, y, side);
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

function SoftPetsSection({ babies, adults }: { babies: Map<string, IndexedSprite>; adults: Map<string, IndexedSprite> }) {
  return (
    <section data-soft-pets>
      <h2>Soft art: the pets</h2>
      <p>Each species with soft art: old beside new for every form (6x), every frame and pattern (3x), at true size, in the Yard, and on the pet card.</p>
      {PET_STILLS.map((s) => <div key={s.name}>{s.render(false, babies, adults)}</div>)}
    </section>
  );
}

// ---------- hat stills (soft art, phase 2) ----------

/** The species the hat stills look at most closely: the fox, and three awkward heads (wide, a jelly, a toadstool). */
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
          if (row === 0) drawPixelHatIcon(ctx, hat.id, x, y, big / 12);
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
          if (row === 0) drawPixelHatIcon(ctx, hat.id, x, y, small / 12);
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
function HatCompare({ species, baby, adult, alone }: { species: SpeciesDef; baby: IndexedSprite; adult: IndexedSprite; alone?: boolean }) {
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
            oldPetAt(ctx, species, r.stage === 'adult' ? adult : baby, 1, 'idle0', 0, x, by, side);
            const smooth = ctx.imageSmoothingEnabled;
            drawPixelHat(ctx, hat.id, species.key, r.stage, 'idle0', x, by, z, false);
            ctx.imageSmoothingEnabled = smooth;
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

interface HatStillSpec { name: string; render: (alone: boolean, babies: Map<string, IndexedSprite>, adults: Map<string, IndexedSprite>) => preact.JSX.Element | null }
const HAT_STILLS: readonly HatStillSpec[] = [
  { name: 'hat-icons', render: (alone) => <HatIcons alone={alone} /> },
  ...HAT_SPECIES.map((key) => ({
    name: `hat-compare-${key}`,
    render: (alone: boolean, babies: Map<string, IndexedSprite>, adults: Map<string, IndexedSprite>) => (babies.has(key) && adults.has(key)
      ? <HatCompare species={speciesByKey(key)} baby={babies.get(key)!} adult={adults.get(key)!} alone={alone} /> : null),
  })),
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

function SoftHatsSection({ babies, adults }: { babies: Map<string, IndexedSprite>; adults: Map<string, IndexedSprite> }) {
  return (
    <section data-soft-hats>
      <h2>Soft art: the hats</h2>
      <p>The 22 hats: old cells above soft icons, old beside new on the fox, the owl, the slime and the bogalotl, every hat in every frame on them, a few hats on every species, at true size, mirrored, in the tightest canvas and in the Yard.</p>
      {HAT_STILLS.map((s) => <div key={s.name}>{s.render(false, babies, adults)}</div>)}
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

/** Expedition icons: 4× in two rows of three, then 3× in one row of six (fits a 390 px phone). */
function ExpeditionSection() {
  const ref = useRef<HTMLCanvasElement>(null);
  const big = 16 * SCALE + 4;
  const small = 16 * 3 + 4;
  const rows = Math.ceil(EXPEDITION_ICONS.length / 3);
  useEffect(() => {
    const ctx = setup(ref.current, EXPEDITION_ICONS.length * small, rows * big + small);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    EXPEDITION_ICONS.forEach((icon, i) => {
      drawExpeditionIcon(ctx, icon, (i % 3) * big + 2, Math.floor(i / 3) * big + 2, SCALE);
      drawExpeditionIcon(ctx, icon, i * small + 2, rows * big + 2, 3);
    });
  }, [big, small, rows]);
  return (
    <section>
      <h2>Expedition</h2>
      <figure style={SPAR_FIGURE}>
        <canvas ref={ref} />
        <figcaption>Expedition icons at 4× and 3×: {EXPEDITION_ICONS.join(', ')}.</figcaption>
      </figure>
    </section>
  );
}

/** Game sprites: 4× in rows of four, then the six Match faces at 2× (their size on a card). */
function GamesSection() {
  const ref = useRef<HTMLCanvasElement>(null);
  const big = 16 * SCALE + 4;
  const small = 16 * 2 + 4;
  const rows = Math.ceil(GAME_SPRITES.length / 4);
  useEffect(() => {
    const ctx = setup(ref.current, 4 * big, rows * big + small);
    if (!ctx) return;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    GAME_SPRITES.forEach((key, i) => drawGameSprite(ctx, key, (i % 4) * big + 2, Math.floor(i / 4) * big + 2, SCALE));
    for (let face = 0; face < 6; face++) drawGameSprite(ctx, faceSprite(face), face * small + 2, rows * big + 2, 2);
  }, [big, small, rows]);
  return (
    <section>
      <h2>Games</h2>
      <figure style={SPAR_FIGURE}>
        <canvas ref={ref} />
        <figcaption>Game sprites at 4×: {GAME_SPRITES.join(', ')}. Bottom row: the six Match faces at 2×.</figcaption>
      </figure>
    </section>
  );
}

export function SpriteGallery() {
  const [sheets, setSheets] = useState<Map<string, IndexedSprite> | null>(null);
  const [adults, setAdults] = useState<Map<string, IndexedSprite>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Each Baby sheet loads on its own: a species whose art is pending (or fails to load) shows "No art yet",
    // and the rest of the gallery still shows.
    Promise.all([
      preloadSprites(),
      preloadSparArt(),
      preloadExpeditionArt(),
      preloadGameArt(),
      Promise.allSettled(SPECIES.filter((s) => !ART_PENDING.has(s.key)).map(async (s) => [s.key, await loadSpriteSheet(`/sprites/${s.key}.png`, BABY_ART_SIZE, BABY_ART_SIZE)] as const)),
    ])
      .then(([, , , , loaded]) => setSheets(new Map(loaded.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])))))
      .catch((e: unknown) => setError(String(e)));
    // Only species with adult art have a sheet to fetch; the rest are left out of the Adults section.
    Promise.all(ADULT_ART.map((key) => loadSpriteSheet(`/sprites/${key}-adult.png`, ADULT_ART_SIZE, ADULT_ART_SIZE)
      .then((a) => [key, a] as const, () => null)))
      .then((loaded) => setAdults(new Map(loaded.filter((l) => l !== null))));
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
  if (only !== null) {
    return (
      <main style={{ background: '#fff4e0', color: INK, padding: '0', fontFamily: 'monospace' }}>
        {only === 'list' ? <pre data-still-list>{JSON.stringify([...STILLS.map(stillName), ...SHEETS.map((spec) => spec.name), ...KEEPER_SHEETS.map((spec) => spec.name), ...KEEPER_YARD_STILLS.map((s) => s.name), ...DECOR_SHEETS.map((spec) => spec.name), ...DECOR_YARD_STILLS.map((spec) => spec.name), ...MOTION_STILLS.map((spec) => spec.name), ...PET_STILLS.map((spec) => spec.name), ...EGG_STILLS.map((spec) => spec.name), ...HAT_STILLS.map((spec) => spec.name)])}</pre>
          : one ? sheets && <SoftStill spec={one} alone />
            : sheet ? <ThingSheet spec={sheet} alone />
              : keeperSheet ? <KeeperSheet spec={keeperSheet} alone />
                : keeperYard ? sheets && <KeeperYardStill name={keeperYard.name} season={keeperYard.season} alone />
                  : decorSheet ? <DecorSheet spec={decorSheet} alone />
                    : decorYard ? sheets && <DecorYardStill spec={decorYard} alone />
                      : motion ? sheets && <MotionStrip spec={motion} alone />
                        : petStill ? sheets && petStill.render(true, sheets, adults)
                          : eggStill ? sheets && eggStill.render(true)
                            : hatStill ? sheets && hatStill.render(true, sheets, adults)
                              : <p role="alert">No still named {only}.</p>}
      </main>
    );
  }

  return (
    <main style={{ background: '#fff4e0', color: INK, padding: '16px', fontFamily: 'monospace' }}>
      <h1>Sprite gallery</h1>
      {error && <p role="alert">{error}</p>}
      {!sheets && !error && <p>Loading sprites…</p>}
      {sheets && (
        <>
          <SoftStillsSection />
          <SoftPetsSection babies={sheets} adults={adults} />
          <SoftEggsSection />
          <SoftHatsSection babies={sheets} adults={adults} />
          <HatsSection babies={sheets} adults={adults} />
          <AdultsSection babies={sheets} adults={adults} />
          <OverlayStrip />
          <SparSection />
          <FestivalSection />
          <SeasonSection />
          <DecorSection />
          <ExpeditionSection />
          <GamesSection />
          {SPECIES.map((s) => (
            <section key={s.key}>
              <h2>{s.name}</h2>
              {sheets.has(s.key) ? (
                <>
                  <FrameGrid species={s} sheet={sheets.get(s.key)!} />
                  <HabitGrid species={s} />
                </>
              ) : <p>No art yet.</p>}
            </section>
          ))}
        </>
      )}
    </main>
  );
}
