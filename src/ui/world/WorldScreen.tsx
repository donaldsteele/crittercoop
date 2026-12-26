import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { yardPlacements } from '../../core/decor';
import { petStatus, unseenReports } from '../../core/expeditionOps';
import { keeperDue, keeperOf, setKeeper, snoozeKeeper } from '../../core/keeper';
import { seasonLook } from '../../core/season';
import { bedState, pondDipAt, spotReadyAt, treeReadyAt } from '../../core/worldGather';
import type { CoopState, PetEntry } from '../../core/types';
import { TUNING, YARD_SLOTS } from '../../data';
import { KEEPER_BLOCKS, drawKeeper } from '../../render/keeperArt';
import { drawPet, spriteSize } from '../../render/petRenderer';
import { fillEllipse, rgba, softDensity, softLook } from '../../render/soft/softKit';
import { ambientSprites } from '../../render/soft/softAmbient';
import { drawSoftThing } from '../../render/soft/softThings';
import { nextWarmStep, warmFrame } from '../../render/soft/softWarm';
import { decorSpotSprites, decorSprites, drawWorldFrame, thingSprites, type WorldSprite } from '../../render/worldScene';
import { cameraGoal, cameraGoalBand, easeCamera, toWorld, type Band } from '../../world/camera';
import { TILE, WORLD_P, chebyshev, isOpen, tileAt, type Box, type Facing, type Pt, type Tile, type View, type WalkGrid } from '../../world/grid';
import { hitAt, type Hittable } from '../../world/hit';
import { FETCH_MS, ballPos, fetchPose } from '../../world/fetch';
import { findPath, findPathNear } from '../../world/path';
import type { RoamPose } from '../../world/roam';
import { startWalk, stepKey, stepWalker, walkFrame, type Walker } from '../../world/walker';
import { AREAS, gateAt, type AreaKey } from '../../world/area';
import { NOTE_TILES, POND_THING, useTileOf, type WorldThing } from '../../world/yard';
import { AppBanners, bannersInWorld } from '../components/AppBanners';
import { EventToast } from '../components/EventToast';
import { KeeperCreator } from '../components/KeeperCreator';
import { PixelCanvas } from '../components/PixelCanvas';
import { ReportCard } from '../components/ReportCard';
import { useEventToast } from '../eventToast';
import { intentApplied, navigate, type WorldIntent } from '../router';
import { KEEPER_HEAD, SAVED } from '../keeperText';
import { now, runOp } from '../state';
import { useClock } from '../useClock';
import { TRIP_REPORT, WHERE, worldLabel } from '../worldText';
import { Backpack } from './Backpack';
import { NewsStrip } from './NewsStrip';
import { PetPanel } from './PetPanel';
import { DecorPanel, DecorateList, MeadowPetPanel, StallPanel, TreePanel, TripPetPanel, inMeadow, onOrchardTrip } from './AreaPanels';
import { needyPets } from '../newsItems';
import { useViewSize } from './useViewSize';
import { useSoftDensity } from '../hooks/useSoftDensity';
import { idlePainter, type IdlePainter } from './idlePaint';
import { WorldBar } from './WorldBar';
import { BoardPanel, NestPanel, PetsList, PlacesList, WorldPanelFrame } from './WorldPanels';
import { BedPanel, BushPanel, PondPanel, PotPanel, ToyBoxPanel, pondWindow } from './GatherPanels';
import { STATUS_MS, applyIntent, area, decorStand, facingTo, fetching, fishing, goToArea, holdPet, keeper, keeperKey, panel, panelOf, petPose, resetHolds, type UseThing, type WorldPanel, say, worldReduced, worldStatus, worldStatusAt } from './worldState';

/** Pets draw at base 2: babies 32 px, adults 48 px. */
const PET_BASE = 2;
/** A walker's or pet's feet sit this far below its position (its tile centre when standing). */
const FEET = 8;
const KEEPER_PX = KEEPER_BLOCKS * WORLD_P;
/** A thing's tap box is at least this tall, its bottom centre on its footprint's (the size of the old art cell). */
const THING_CELL = 64;
/** How near (tiles) the keeper is "by" a thing, and how near a pet counts as near. */
const BY_RANGE = 2;
const NEAR_RANGE = 3;
/** The bobber's bottom sits this far below the pond's centre; it bobs BOB px over BOB_MS and dips DIP px at a bite. */
const BOBBER_DROP = 6;
const BOB = 2;
const BOB_MS = 1000;
const DIP = 4;
/** The "!" over a pet with a waiting choice sits this far above its sprite. */
const ALERT_GAP = 2;
/** Re-paths toward a pet that walked off before the panel opens anyway. */
const PET_RETRIES = 3;

/**
 * A frame whose area's pictures are not painted yet (its ground, its things, the light) works on them for about this
 * long (ms), a slice at a time, and draws once all are done; until then the canvas keeps its last frame (or the keeper
 * waits on the gate), so no frame stalls on the paint.
 */
const WARM_MS = 8;

/** At most this many Meadow pets are drawn; every one is still in the Pets list. */
const MEADOW_DRAWN = 12;
/** Every spot the keeper walks to in each area: tappable, and (where WHERE names it) named in the canvas label. */
const USE_THINGS: Readonly<Record<AreaKey, readonly UseThing[]>> = {
  yard: AREAS.yard.things.filter((t): t is UseThing => t.use !== undefined),
  meadow: AREAS.meadow.things.filter((t): t is UseThing => t.use !== undefined),
  orchard: AREAS.orchard.things.filter((t): t is UseThing => t.use !== undefined),
};

/** The panel a pet tapped in each area opens. */
const PET_PANEL: Readonly<Record<AreaKey, (id: string) => WorldPanel>> = {
  yard: (id) => ({ kind: 'pet', id }),
  meadow: (id) => ({ kind: 'meadow-pet', id }),
  orchard: (id) => ({ kind: 'trip-pet', id }),
};

const KEYS: Readonly<Record<string, Facing>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
};

interface CloseWatcherLike { destroy(): void; onclose: (() => void) | null }
type CloseWatcherCtor = new () => CloseWatcherLike;

/** Air between the top of the world (banners and news) and the status line moved up there. */
const STATUS_GAP = 6;

/**
 * Where the world's DOM sits over the canvas (canvas px are CSS px): the bottom of its top (banners and news), and the
 * band between that and an open panel's top. No band with no panel, or where nothing is laid out (tests).
 */
function measure(root: HTMLElement | null): { topEdge: number; band: Band | null } {
  if (!root) return { topEdge: 0, band: null };
  const box = root.getBoundingClientRect();
  const top = root.querySelector('.world-top')?.getBoundingClientRect();
  const topEdge = top && top.bottom > box.top ? top.bottom - box.top : 0;
  const pane = root.querySelector('.world-panel')?.getBoundingClientRect();
  if (!pane || pane.height <= 0) return { topEdge, band: null };
  const bottom = pane.top - box.top;
  return { topEdge, band: bottom > topEdge ? { top: topEdge, bottom } : null };
}

interface YardPet { e: PetEntry; pose: RoamPose; size: number; box: Box; feet: number }

/** What a walk is for: a pet's panel (re-pathing if it wandered off), a thing's, or a Yard decor spot's. */
type Goal = { kind: 'pet'; id: string; tries: number } | { kind: 'thing'; thing: UseThing } | { kind: 'decor'; slot: number };

/**
 * The pets drawn in an area at `t`, and the ran-away notes (one per note tile, Yard only). The Yard has the home pets
 * (up to the coop's slots), the Meadow its resting pets (up to MEADOW_DRAWN), the Orchard the coop pets on a trip
 * there. A pet with a live fetch (awake, motion not reduced) stands where the fetch puts it, and its tap box goes with it.
 */
function yardOf(c: CoopState, t: number, reduced: boolean, where: AreaKey = area.peek()): { pets: YardPet[]; notes: PetEntry[]; meadowEmpty: boolean } {
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const resting = Object.values(c.pets).filter((e) => e.life.place === 'meadow');
  const here = where === 'yard' ? inCoop.filter((e) => petStatus(e) === 'home').slice(0, TUNING.coopSlots)
    : where === 'meadow' ? resting.slice(0, MEADOW_DRAWN)
    : inCoop.filter((e) => petStatus(e) === 'away' && onOrchardTrip(e));
  const pets = here
    .map((e) => {
      const f = fetching.peek();
      const fetched = f && f.petId === e.pet.id && !reduced && !e.life.sleeping ? fetchPose(f, t) : null;
      const pose = fetched ?? petPose(e, t, reduced, where);
      const size = spriteSize(e.pet, PET_BASE);
      const feet = pose.pos.y + FEET;
      return { e, pose, size, feet, box: { x: Math.round(pose.pos.x - size / 2), y: Math.round(feet - size), w: size, h: size } };
    });
  const notes = where === 'yard' ? inCoop.filter((e) => petStatus(e) === 'ran-away').slice(0, NOTE_TILES.length) : [];
  return { pets, notes, meadowEmpty: resting.length === 0 };
}

const footDistance = (t: Tile, thing: WorldThing): number => {
  const tx = Math.min(Math.max(t.tx, thing.tx), thing.tx + thing.w - 1);
  const ty = Math.min(Math.max(t.ty, thing.ty), thing.ty + thing.h - 1);
  return chebyshev(t, { tx, ty });
};

const named = (t: UseThing): t is UseThing & { use: keyof typeof WHERE } => t.use in WHERE;

/** The canvas name: the area, the nearest named thing with a use within 2 tiles, and the pets within 3. */
function labelOf(k: Walker, pets: readonly YardPet[], where: AreaKey, meadowEmpty: boolean): string {
  const at = tileAt(k.pos);
  let by: string | undefined;
  let best = Infinity;
  for (const thing of USE_THINGS[where].filter(named)) {
    const d = footDistance(at, thing);
    if (d <= BY_RANGE && d < best) {
      best = d;
      by = WHERE[thing.use];
    }
  }
  const near = pets.filter((p) => chebyshev(at, tileAt(p.pose.pos)) <= NEAR_RANGE).map((p) => p.e.pet.name);
  return worldLabel(by, near, where, meadowEmpty);
}

/**
 * A thing's tap box: its footprint's width (so side-by-side beds each keep their own tile; the tap box grows a narrow
 * one to MIN_WORLD_TAP), and its art cell's height, or the footprint's where that is taller.
 */
const thingBox = (t: WorldThing): Box => {
  const feet = (t.ty + t.h) * TILE;
  const w = t.w * TILE;
  const h = Math.max(THING_CELL, t.h * TILE);
  return { x: (t.tx + t.w / 2) * TILE - w / 2, y: feet - h, w, h };
};

/**
 * A Yard decor spot's tap box: its tile, or its placed piece's art where that is bigger (a hilltop piece), bottom-centred
 * on the tile. Its feet are the tile's bottom.
 */
const decorBox = (slot: number, placed: boolean): Box => {
  const tile = AREAS.yard.decorTiles[slot]!;
  const side = placed ? Math.max(TILE, (YARD_SLOTS[slot] === 'back' ? 18 : 12) * WORLD_P) : TILE;
  return { x: tile.tx * TILE + TILE / 2 - side / 2, y: (tile.ty + 1) * TILE - side, w: side, h: side };
};

/** Whether `at` is just left or right of `pet`: where the keeper stands to visit a pet, never covering it. */
const atSide = (at: Tile, pet: Tile): boolean => at.ty === pet.ty && Math.abs(at.tx - pet.tx) === 1;

/** A path to the open tile at the pet's side nearer the keeper; with neither side reachable, to any tile beside it. */
function pathToPet(grid: WalkGrid, from: Tile, pet: Tile): Tile[] | null {
  const sides = [{ tx: pet.tx - 1, ty: pet.ty }, { tx: pet.tx + 1, ty: pet.ty }]
    .filter((t) => isOpen(grid, t))
    .sort((a, b) => chebyshev(a, from) - chebyshev(b, from));
  for (const side of sides) {
    if (side.tx === from.tx && side.ty === from.ty) return [];
    const path = findPath(grid, from, side);
    if (path) return path;
  }
  return findPathNear(grid, from, pet);
}

/** The pet whose panel is open, if any: it holds still while the panel is open. */
const heldOf = (p: WorldPanel | null): string | null =>
  p?.kind === 'pet' || p?.kind === 'meadow-pet' || p?.kind === 'trip-pet' ? p.id : null;

const walk = (path: readonly { tx: number; ty: number }[]): void => {
  keeper.value = startWalk(keeper.peek(), path);
};

/**
 * The walkable world: one full-screen canvas with the keeper, the roaming pets and the spots of the current area (the
 * Yard's nest, board, garden, bushes, pond, pot and toy box; the Meadow's bushes and festival stall; the Orchard's
 * fruit trees), and DOM over it: the status line, the open panel and the world bar. Stepping onto a gate walks into the
 * next area. At `#/backpack` the backpack is the open panel. An old screen's address (`intent`) opens the world at its
 * place once, then is forgotten.
 */
export function WorldScreen({ c, backpack, intent }: { c: CoopState; backpack: boolean; intent?: WorldIntent }) {
  const view: View = useViewSize();
  const density = useSoftDensity();
  const latest = useRef(c);
  latest.current = c;
  const shownBackpack = useRef(backpack);
  shownBackpack.current = backpack;
  // A fresh world: no pet is held, and every pet roams on its own clock.
  useState(() => resetHolds());
  const cam = useRef<Pt | null>(null);
  const root = useRef<HTMLElement>(null);
  const [topEdge, setTopEdge] = useState(0);
  const lastAt = useRef<number | null>(null);
  const goal = useRef<Goal | null>(null);
  const [label, setLabel] = useState(() => {
    const here = yardOf(c, now(), worldReduced(c));
    return labelOf(keeper.peek(), here.pets, area.peek(), here.meadowEmpty);
  });
  /** The area the last frame drew: a change clears the walk goal and snaps the camera. */
  const drawnArea = useRef<AreaKey>(area.peek());
  const toast = useEventToast(c);
  // Ticks while an egg is due or a pet is out, so the news strip counts down and sees a waiting choice open.
  const nextHatch = Math.min(...c.eggs.filter((e) => e.incubating).map((e) => e.hatchAt ?? Infinity));
  const nextReturn = Math.min(...Object.values(c.pets).map((e) => (e.life.place === 'coop' ? e.life.away?.endsAt ?? Infinity : Infinity)));
  const t = useClock(Math.min(nextHatch, nextReturn));

  // An old screen's address: open its place, before the first paint and the keeper prompt, then forget it, so a later
  // `#/` (or Back) never opens it again.
  useLayoutEffect(() => {
    if (!intent) return;
    goal.current = null;
    applyIntent(intent);
    intentApplied();
  }, [intent]);

  // The App's banners show inside the world, over the yard, while it is on screen.
  useLayoutEffect(() => {
    bannersInWorld.value = true;
    return () => {
      bannersInWorld.value = false;
    };
  }, []);

  // Once per mount: an existing coop with no keeper is asked to make one, unless the player chose Later today.
  useEffect(() => {
    if (!backpack && panel.peek() === null && keeperDue(latest.current, now())) panel.value = { kind: 'keeper' };
  }, []);
  // The creator leaving any way but Done (Later, Close, another panel, the backpack, a tap on the yard) counts as Later.
  const creatorShows = !backpack && panel.value?.kind === 'keeper';
  const shown = useRef(false);
  const made = useRef(false);
  useEffect(() => {
    if (shown.current && !creatorShows) {
      if (panel.peek()?.kind === 'keeper') panel.value = null; // the backpack opened over it: it does not come back
      if (!made.current) void runOp((s, env) => (s.keeper ? { ok: true, coop: s } : snoozeKeeper(s, env.now())));
    }
    shown.current = creatorShows;
  }, [creatorShows]);
  const keeperDone = async (look: Parameters<typeof setKeeper>[1]): Promise<void> => {
    const r = await runOp((s) => setKeeper(s, look));
    if (!r.ok) return;
    made.current = true;
    say(SAVED);
    if (panel.peek()?.kind === 'keeper') panel.value = null;
  };

  // After the first frame, the other areas' pictures for the season are painted ahead in idle time, so walking into
  // one never waits on them. It starts again when the area, the season or the density changes.
  const painter = useRef<IdlePainter | null>(null);
  const paintedFor = useRef('');
  useEffect(() => {
    const p = idlePainter(() => {
      const here = area.peek();
      const others = (Object.keys(AREAS) as AreaKey[]).filter((k) => k !== here).map((k) => AREAS[k]);
      return nextWarmStep(others, seasonLook(latest.current.settings, now()))?.run;
    });
    painter.current = p;
    return () => {
      p.stop();
      painter.current = null;
      paintedFor.current = '';
    };
  }, []);

  /** Whether a frame can draw: the area's pictures are painted, or a few more slices of them are painted now. */
  const ready = (): boolean => warmFrame(AREAS[area.peek()], seasonLook(latest.current.settings, now()), view, WARM_MS);

  const camNow = (): Pt => cam.current ?? cameraGoal(keeper.peek().pos, view, AREAS[area.peek()].px);

  /** A walk that ended: open what it was for, or walk again toward a pet that wandered off. */
  const arrive = (pets: readonly YardPet[]): void => {
    const g = goal.current;
    if (!g || keeper.peek().path.length > 0) return;
    if (g.kind === 'thing') {
      goal.current = null;
      keeper.value = { ...keeper.peek(), facing: 'up' };
      panel.value = panelOf(g.thing);
      return;
    }
    if (g.kind === 'decor') {
      goal.current = null;
      const at = tileAt(keeper.peek().pos);
      const spot = AREAS.yard.decorTiles[g.slot]!;
      if (at.tx !== spot.tx || at.ty !== spot.ty) keeper.value = { ...keeper.peek(), facing: facingTo(at, spot) };
      panel.value = { kind: 'decor', slot: g.slot };
      return;
    }
    const pet = pets.find((p) => p.e.pet.id === g.id);
    if (!pet) {
      goal.current = null; // it left the yard meanwhile
      return;
    }
    const from = tileAt(keeper.peek().pos);
    const target = tileAt(pet.pose.pos);
    // Walk on to the pet's side (it may have wandered meanwhile), so the keeper never stands in front of it.
    const path = atSide(from, target) || g.tries >= PET_RETRIES ? null : pathToPet(AREAS[area.peek()].grid, from, target);
    if (!path || path.length === 0) {
      goal.current = null;
      panel.value = PET_PANEL[area.peek()](g.id);
      return;
    }
    goal.current = { ...g, tries: g.tries + 1 };
    walk(path);
  };

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const coop = latest.current;
    const t = now();
    const reduced = worldReduced(coop);
    const at = performance.now();
    const dt = lastAt.current === null ? 0 : at - lastAt.current;
    lastAt.current = at;
    // Walking runs on real time: Slower games never slows the keeper.
    const before = keeper.peek();
    const stepped = stepWalker(before, dt);
    if (stepped !== before) keeper.value = stepped;
    const season = seasonLook(coop.settings, t);
    // Stepping onto a gate (walking or by key) walks into the next area, once its pictures are painted: a few frames
    // at most (none when they were painted ahead), the keeper waiting on the gate meanwhile.
    const gate = gateAt(AREAS[area.peek()], tileAt(keeper.peek().pos));
    if (gate && warmFrame(AREAS[gate.to], season, view, WARM_MS)) goToArea(gate.to);
    // A new area (a gate, Places' Go to, a Pets chip): the walk goal is for the old grid, and the camera snaps.
    if (drawnArea.current !== area.peek()) {
      drawnArea.current = area.peek();
      goal.current = null;
      cam.current = null;
    }
    const here = area.peek();
    const A = AREAS[here];
    // The pet whose panel is open holds still, so it never wanders under the keeper.
    holdPet(shownBackpack.current ? null : heldOf(panel.peek()), t);
    const { pets, notes, meadowEmpty } = yardOf(coop, t, reduced, here);
    // A fetch ends on time, or as soon as its pet is not running it: asleep, gone from the yard, or motion reduced.
    const f = fetching.peek();
    const fetcher = f ? pets.find((p) => p.e.pet.id === f.petId) : undefined;
    if (f && (t >= f.startAt + FETCH_MS || !fetcher || fetcher.e.life.sleeping || reduced)) fetching.value = null;
    arrive(pets);
    const k = keeper.peek();
    // With a panel open, the keeper (and the pet beside it) sit in the room left above the panel.
    const { topEdge: edge, band } = measure(root.current);
    setTopEdge(Math.round(edge));
    const goalCam = band ? cameraGoalBand(k.pos, view, A.px, band) : cameraGoal(k.pos, view, A.px);
    const eased = cam.current ? easeCamera(cam.current, goalCam, dt, reduced) : goalCam;
    cam.current = eased;
    // The frame draws with the camera on a device pixel, so the soft ground is never resampled between pixels.
    const d = softDensity();
    const cm = { x: Math.round(eased.x * d) / d, y: Math.round(eased.y * d) / d };

    const incubating = coop.eggs.filter((e) => e.incubating);
    // Ambient motion (swaying crowns and tufts, shimmer, smoke, the season's drifters) is off with reduced motion.
    const moving = !reduced;
    const sprites: WorldSprite[] = [...thingSprites(A.things, cm, incubating, t, {
      bed: (slot) => bedState(coop, slot, t).kind,
      bushReady: (slot) => spotReadyAt(coop, slot) <= t,
      treeReady: (slot) => treeReadyAt(coop, slot) <= t,
      season,
    }, moving), ...(here === 'yard' ? [...decorSpotSprites(yardPlacements(coop), cm), ...decorSprites(yardPlacements(coop), cm)] : []), ...ambientSprites(A, cm, t, season, moving)];
    // Each note lies on its tile, its feet-centre on the tile's bottom centre.
    notes.forEach((_, i) => {
      const tile = NOTE_TILES[i]!;
      const x = tile.tx * TILE + TILE / 2 - cm.x;
      const y = (tile.ty + 1) * TILE - cm.y;
      sprites.push({ feet: (tile.ty + 1) * TILE, draw: (g) => drawSoftThing(g, 'note', x, y) });
    });
    for (const p of pets) {
      const x = p.box.x - cm.x;
      const y = p.box.y - cm.y;
      sprites.push({ feet: p.feet, draw: (g) => drawPet(g, p.e, x, y, PET_BASE, t, reduced, undefined, p.pose.facing === 'left') });
    }
    // A "!" over each Orchard pet whose trip choice is waiting, centred over its sprite.
    if (here === 'orchard') {
      const needy = new Set(needyPets(coop, t).map((e) => e.pet.id));
      for (const p of pets) {
        if (!needy.has(p.e.pet.id)) continue;
        const ax = Math.round(p.box.x + p.box.w / 2 - cm.x);
        const ay = Math.round(p.box.y - ALERT_GAP - cm.y);
        sprites.push({ feet: p.feet + 1, draw: (g) => drawSoftThing(g, 'alert', ax, ay) });
      }
    }
    const ball = fetching.peek() ? ballPos(fetching.peek()!, t) : null;
    if (ball) {
      // Just in front of a pet at the same spot, so the ball it carries shows; its shadow stays on the ground as it flies.
      const bx = Math.round(ball.pos.x - cm.x);
      const ground = Math.round(ball.pos.y + FEET - cm.y);
      const by = Math.round(ball.pos.y + FEET - ball.lift - cm.y);
      const shadow = rgba(softLook(season).shadow, 0.3);
      sprites.push({ feet: ball.pos.y + FEET + 1, draw: (g) => {
        fillEllipse(g, bx + 1, ground - 0.5, 4.2, 1.5, shadow);
        drawSoftThing(g, 'ball', bx, by);
      } });
    }
    const cast = fishing.peek();
    if (cast && here === 'yard') {
      const dip = pondDipAt(cast.castAt);
      const down = t >= dip && t < dip + pondWindow(coop) ? DIP : 0;
      const bob = reduced ? 0 : Math.round((BOB / 2) * (1 - Math.cos((2 * Math.PI * (t % BOB_MS)) / BOB_MS)));
      const px = (POND_THING.tx + POND_THING.w / 2) * TILE - cm.x;
      const py = (POND_THING.ty + POND_THING.h / 2) * TILE + BOBBER_DROP + bob + down - cm.y;
      sprites.push({ feet: (POND_THING.ty + POND_THING.h) * TILE, draw: (g) => drawSoftThing(g, 'bobber', px, py) });
    }
    const kx = Math.round(k.pos.x - KEEPER_PX / 2 - cm.x);
    const ky = Math.round(k.pos.y + FEET - KEEPER_PX - cm.y);
    const look = keeperOf(coop);
    const frame = walkFrame(k);
    sprites.push({ feet: k.pos.y + FEET, draw: (g) => drawKeeper(g, look, kx, ky, WORLD_P, k.facing, frame) });
    drawWorldFrame(ctx, cm, view, season, sprites, A, t, moving);
    const ahead = `${here}:${season}:${d}`;
    if (painter.current && paintedFor.current !== ahead) {
      paintedFor.current = ahead;
      painter.current.kick();
    }

    // Where the keeper is, for tests (as the pet page's data-art).
    const key = keeperKey(k);
    if (ctx.canvas.dataset.keeper !== key) ctx.canvas.dataset.keeper = key;
    if (ctx.canvas.dataset.area !== here) ctx.canvas.dataset.area = here;
    const camKey = `${eased.x},${eased.y}`; // whole px, as taps map through it
    if (ctx.canvas.dataset.camera !== camKey) ctx.canvas.dataset.camera = camKey;
    setLabel(labelOf(k, pets, here, meadowEmpty));
  };

  const tap = (x: number, y: number): void => {
    panel.value = null;
    sfx.play('tap');
    goal.current = null;
    const coop = latest.current;
    const p = toWorld({ x, y }, camNow());
    const here = area.peek();
    const grid = AREAS[here].grid;
    const { pets, notes } = yardOf(coop, now(), worldReduced(coop), here);
    const taken = new Set(here === 'yard' ? yardPlacements(coop).map((pl) => pl.slot) : []);
    const items: Hittable[] = [
      ...USE_THINGS[here].map((t) => ({ id: `use:${t.id}`, box: thingBox(t), feet: (t.ty + t.h) * TILE })),
      // Each Yard decor spot, empty (its pebble ring) or with its piece; none outside the Yard. Feet as each draws: a
      // flat ring at its tile's top (a pet standing on the spot is in front of it), a standing piece at its tile's bottom.
      ...AREAS[here].decorTiles.map((tile, slot) => ({
        id: `decor:${slot}`, box: decorBox(slot, taken.has(slot)), feet: (taken.has(slot) ? tile.ty + 1 : tile.ty) * TILE,
      })),
      ...notes.map((e, i) => {
        const tile = NOTE_TILES[i]!;
        return { id: `note:${e.pet.id}`, box: { x: tile.tx * TILE, y: tile.ty * TILE, w: TILE, h: TILE }, feet: (tile.ty + 1) * TILE };
      }),
      ...pets.map((pet) => ({ id: `pet:${pet.e.pet.id}`, box: pet.box, feet: pet.feet })),
    ];
    const hit = hitAt(p, items);
    const from = tileAt(keeper.peek().pos);
    if (hit?.startsWith('note:')) {
      navigate(`#/note/${hit.slice(5)}`);
      return;
    }
    if (hit?.startsWith('pet:')) {
      const pet = pets.find((q) => q.e.pet.id === hit.slice(4))!;
      goal.current = { kind: 'pet', id: pet.e.pet.id, tries: 0 };
      walk(pathToPet(grid, from, tileAt(pet.pose.pos)) ?? []);
      return;
    }
    if (hit?.startsWith('decor:')) {
      // To where the keeper stands for it: a hilltop spot's first open tile below it, a ground spot's side.
      const slot = Number(hit.slice(6));
      goal.current = { kind: 'decor', slot };
      walk(findPath(grid, from, decorStand(slot)) ?? []);
      return;
    }
    if (hit?.startsWith('use:')) {
      const thing = USE_THINGS[here].find((t) => `use:${t.id}` === hit)!;
      goal.current = { kind: 'thing', thing };
      walk(findPath(grid, from, useTileOf(thing)) ?? []);
      return;
    }
    const tile = tileAt(p);
    const path = isOpen(grid, tile) ? findPath(grid, from, tile) : findPathNear(grid, from, tile, 1);
    if (path) walk(path);
  };

  const key = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+S, Ctrl+A and the like stay the browser's
    if (panel.peek()) return;
    const dir = KEYS[e.key];
    if (!dir) return;
    e.preventDefault();
    goal.current = null;
    keeper.value = stepKey(AREAS[area.peek()].grid, keeper.peek(), dir);
  };

  const open = panel.value;
  const status = worldStatus.value;
  const statusAt = worldStatusAt.value;
  const report = open?.kind === 'report' ? unseenReports(c).find((r) => r.id === open.id) : undefined;
  // Whether the open panel draws anything: a report seen meanwhile, or a pet that left, ran away or was let go, does not.
  // A Meadow pet brought home, or an Orchard pet back from its trip, closes its panel (the pet moves area next frame).
  const petEntry = open?.kind === 'pet' || open?.kind === 'meadow-pet' || open?.kind === 'trip-pet' ? c.pets[open.id] : undefined;
  const renders = open === null ? false
    : open.kind === 'report' ? report !== undefined
    : open.kind === 'pet' ? petEntry !== undefined && petEntry.life.place === 'coop' && petStatus(petEntry) !== 'ran-away'
    : open.kind === 'meadow-pet' ? inMeadow(petEntry)
    : open.kind === 'trip-pet' ? onOrchardTrip(petEntry)
    // Decor spots are the Yard's: their panels show only there.
    : open.kind === 'decor' || open.kind === 'decorate' ? area.value === 'yard'
    : true;
  const shownKind = !backpack && open && renders ? open.kind : null;
  const panelShows = backpack || shownKind !== null;

  // A panel that draws nothing must not keep the arrow keys from the keeper.
  useEffect(() => {
    if (!backpack && open && !renders) panel.value = null;
  }, [backpack, open, renders]);

  // The status line says its piece for STATUS_MS, then clears (the same line said again shows for its full time).
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => {
      worldStatus.value = '';
    }, STATUS_MS);
    return () => clearTimeout(id);
  }, [status, statusAt]);

  // Back (a CloseWatcher, where there is one) or Escape closes an open panel in place, with no navigation.
  useEffect(() => {
    if (!shownKind) return;
    const closePanel = (): void => {
      panel.value = null;
    };
    const Ctor = (window as unknown as { CloseWatcher?: CloseWatcherCtor }).CloseWatcher;
    if (Ctor) {
      try {
        const w = new Ctor();
        w.onclose = closePanel;
        return () => {
          w.onclose = null;
          w.destroy();
        };
      } catch {
        // no watcher: Escape below
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      closePanel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shownKind]);

  return (
    <main class="world" ref={root}>
      <h2 class="visually-hidden">{c.coopName}</h2>
      {/* The world's own status line, first, then the news strip's needs-you line. With a panel open it moves up, under the news. */}
      <p
        class={status ? `hint world-status${panelShows ? ' at-top' : ''}` : 'visually-hidden'}
        style={status && panelShows && topEdge > 0 ? { top: `${topEdge + STATUS_GAP}px` } : undefined}
        role="status"
        aria-live="polite"
      >
        {status}
      </p>
      <div class="world-top">
        <AppBanners />
        {/* now(), not just the clock: with nothing due the clock stands still, yet a tick can bring news (the backup nudge). */}
        <NewsStrip c={c} t={Math.max(t, now())} />
      </div>
      <PixelCanvas
        width={view.w}
        height={view.h}
        density={density}
        smooth
        label={label}
        class="world-canvas"
        maxFps={30}
        tabIndex={0}
        draw={draw}
        ready={ready}
        onTap={tap}
        onKeyDown={key}
      />
      {backpack && <Backpack c={c} />}
      {!backpack && open?.kind === 'pets' && <PetsList c={c} />}
      {!backpack && open?.kind === 'places' && <PlacesList c={c} />}
      {!backpack && open?.kind === 'nest' && <NestPanel c={c} />}
      {!backpack && open?.kind === 'board' && <BoardPanel c={c} />}
      {!backpack && open?.kind === 'bed' && <BedPanel key={`bed-${open.slot}`} c={c} slot={open.slot} />}
      {!backpack && open?.kind === 'forage' && <BushPanel key={`bush-${open.slot}`} c={c} slot={open.slot} />}
      {!backpack && open?.kind === 'pond' && <PondPanel c={c} />}
      {!backpack && open?.kind === 'pot' && <PotPanel c={c} />}
      {!backpack && open?.kind === 'toybox' && <ToyBoxPanel c={c} />}
      {!backpack && open?.kind === 'pet' && <PetPanel key={open.id} c={c} id={open.id} />}
      {!backpack && open?.kind === 'meadow-pet' && <MeadowPetPanel key={open.id} c={c} id={open.id} />}
      {!backpack && open?.kind === 'trip-pet' && <TripPetPanel key={open.id} c={c} id={open.id} />}
      {!backpack && open?.kind === 'tree' && <TreePanel key={`tree-${open.slot}`} c={c} slot={open.slot} />}
      {!backpack && open?.kind === 'stall' && <StallPanel c={c} />}
      {!backpack && open?.kind === 'decor' && <DecorPanel key={`decor-${open.slot}`} c={c} slot={open.slot} />}
      {!backpack && open?.kind === 'decorate' && <DecorateList c={c} />}
      {!backpack && report && (
        <WorldPanelFrame key={report.id} title={TRIP_REPORT}>
          <ReportCard report={report} onSeen={() => (panel.value = null)} />
        </WorldPanelFrame>
      )}
      {creatorShows && (
        <WorldPanelFrame title={KEEPER_HEAD}>
          <KeeperCreator heading={false} start={keeperOf(c)} onDone={(look) => void keeperDone(look)} onLater={() => (panel.value = null)} />
        </WorldPanelFrame>
      )}
      {toast && <EventToast role="status">{toast}</EventToast>}
      <WorldBar />
    </main>
  );
}
