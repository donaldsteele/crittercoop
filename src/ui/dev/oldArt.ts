import { HATS, PALETTE, ROLE_ORDER, getHat } from '../../data';
import type { HatSpot, SpeciesDef } from '../../data';
import type { Stage } from '../../core/types';
import type { EggFrameKey, FrameKey } from '../../render/sprites';
import { colorsFor } from '../../render/recolor';
import { eggFormOf } from '../../render/petRenderer';
import { HAT_ANCHORS, type AnchorFrame, type Point } from '../../../art/old/hatAnchors';

// Dev only, never shipped (the sprite gallery is imported only in the dev build): the old pixel art of the pets, their
// eggs and their hats (whose sheets left the game in soft art phase 2), and of the overlays, the spar icons, the
// expedition icons, the game sprites and the arena props (phase 3), for the gallery's old-beside-new view. Their text grids are kept in art/old/ and read here
// as text, at dev time. A grid file is frames, each `# frame: <key>` then one row per pixel: `.` clear, `1`-`8` the
// roles in ROLE_ORDER. Pets and eggs are painted in a form's colours (eggs in eggFormOf's), hats and icons in their
// fixed colours (OLD_HAT_COLORS, OLD_ICON_COLORS, OLD_EXPEDITION_COLORS, OLD_GAME_COLORS), each placed as the old
// renderer placed it.

const GRIDS = import.meta.glob<string>('../../../art/old/**/*.txt', { query: '?raw', import: 'default', eager: true });

/** One old sheet: its frames by key, in file order, each a size × size grid of role indices (0 clear, 1-8 ROLE_ORDER). */
export interface OldSheet { size: number; frames: ReadonlyMap<string, Uint8Array> }

/** Reads a grid file's frames, each `size` px square. Throws on a row of the wrong width. */
export function parseGrid(text: string, size: number): OldSheet {
  const frames = new Map<string, Uint8Array>();
  let px: Uint8Array | undefined;
  let row = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const head = /^# frame: (\S+)$/.exec(line);
    if (head) {
      px = new Uint8Array(size * size);
      frames.set(head[1]!, px);
      row = 0;
      continue;
    }
    if (line === '' || line.startsWith('#') || !px || row >= size) continue;
    if (line.length !== size) throw new Error(`old art: a row is ${line.length} wide, expected ${size}`);
    for (let x = 0; x < size; x++) px[row * size + x] = line[x] === '.' ? 0 : Number(line[x]);
    row++;
  }
  return { size, frames };
}

const sheets = new Map<string, OldSheet | null>();
/** The grid art/old/<path>.txt as a sheet of `size` px frames, read once; undefined when there is none. */
function sheet(path: string, size: number): OldSheet | undefined {
  if (!sheets.has(path)) {
    const text = GRIDS[`../../../art/old/${path}.txt`];
    sheets.set(path, text === undefined ? null : parseGrid(text, size));
  }
  return sheets.get(path) ?? undefined;
}

/** A species' old Baby sheet (32 px) or Adult sheet (48 px): the six pet frames, then pattern1 to pattern3 (masks). */
export const oldPetSheet = (key: string, stage: Stage): OldSheet | undefined => (stage === 'adult' ? sheet(`adult/${key}`, 48) : sheet(key, 32));
/** The old plain egg ('plain') or a hybrid's own (its species key): egg0, egg1 and crack, 32 px. */
export const oldEggSheet = (kind: string): OldSheet | undefined => sheet(kind === 'plain' ? 'egg' : `eggs/${kind}`, 32);
/** The old hat cells, one per hat in HATS order: 16 px over Baby art, 24 px over Adult art. */
export const oldHatSheet = (stage: Stage): OldSheet | undefined => (stage === 'adult' ? sheet('hats-adult', 24) : sheet('hats', 16));

/** The old hats' fixed colours: palette index per role char, the same on every pet. */
export const OLD_HAT_COLORS: Readonly<Record<number, number>> = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 9 /* teal */, 5: 2 /* cream */, 6: 13 /* lavender */, 7: 14 /* dusk */, 8: 3 /* sand */ };
const HAT_COLOURS: readonly (string | null)[] = [null, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => PALETTE[OLD_HAT_COLORS[n]!]!)];

/**
 * The colour of every pixel of frame `frame` (null where clear, or for a missing frame), row by row: `colours` by role
 * index (colorsFor's order), then, with `mask`, that mask frame's pixels in the pattern colour over opaque pixels only.
 */
export function oldColours(s: OldSheet, frame: string, colours: readonly (string | null)[], mask?: string): (string | null)[] {
  const px = s.frames.get(frame);
  const out = Array.from({ length: s.size * s.size }, (_, i): string | null => (px ? colours[px[i]!] ?? null : null));
  const m = mask === undefined ? undefined : s.frames.get(mask);
  if (px && m) {
    const pattern = colours[ROLE_ORDER.indexOf('pattern') + 1] ?? null;
    m.forEach((v, i) => { if (v !== 0 && px[i] !== 0) out[i] = pattern; });
  }
  return out;
}

const painted = new Map<string, HTMLCanvasElement>();
/** A canvas `size` px square holding the colours (one canvas px each), made once per key. */
function picture(key: string, size: number, colours: () => (string | null)[]): HTMLCanvasElement {
  let c = painted.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) colours().forEach((colour, i) => {
    if (colour === null) return;
    g.fillStyle = colour;
    g.fillRect(i % size, Math.floor(i / size), 1, 1);
  });
  painted.set(key, c);
  return c;
}

/** Draws `img` crisp into the box (x, y, w, h), mirrored across it when `flip`, leaving the smoothing as it was. */
function crisp(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, w: number, h: number, flip = false): void {
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.save();
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();
  } else {
    ctx.drawImage(img, x, y, w, h);
  }
  ctx.imageSmoothingEnabled = smooth;
}

/** The old overlays' and spar icons' fixed colours (one map for both sheets): palette index per role char. */
export const OLD_ICON_COLORS: Readonly<Record<number, number>> = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 6 /* pink */, 4: 7 /* gold */, 5: 8 /* butter */, 6: 2 /* cream */, 7: 13 /* lavender */, 8: 9 /* teal */ };
/** The old expedition icons' fixed colours: place scenery in greens, lavender and teal. */
export const OLD_EXPEDITION_COLORS: Readonly<Record<number, number>> = { 1: 0 /* plum */, 2: 11 /* leaf */, 3: 12 /* sprout */, 4: 13 /* lavender */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 7 /* gold */, 8: 14 /* dusk */ };
/** The old game sprites' fixed colours: snacks, obstacles and the card back in food colours, with dusk for stone. */
export const OLD_GAME_COLORS: Readonly<Record<number, number>> = { 1: 0 /* plum */, 2: 5 /* rose */, 3: 7 /* gold */, 4: 11 /* leaf */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 4 /* orange */, 8: 14 /* dusk */ };
/** The old arena props' fixed colours (the old build's ARENA_COLORS): plum, dusk, frost, gold, teal, cream, lavender, orange. */
export const OLD_ARENA_COLORS: Readonly<Record<number, number>> = { 1: 0 /* plum */, 2: 14 /* dusk */, 3: 15 /* frost */, 4: 7 /* gold */, 5: 9 /* teal */, 6: 2 /* cream */, 7: 13 /* lavender */, 8: 4 /* orange */ };
const coloursOf = (map: Readonly<Record<number, number>>): (string | null)[] => [null, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => PALETTE[map[n]!]!)];

/** The old icon sheets: the overlays and spar icons in 16 px cells, the expedition icons, game sprites and arena props in 32 px cells. */
export type OldIconSheet = 'overlays' | 'spar' | 'expedition' | 'games' | 'arena';
const ICON_SHEETS: Readonly<Record<OldIconSheet, { size: number; colours: (string | null)[] }>> = {
  overlays: { size: 16, colours: coloursOf(OLD_ICON_COLORS) },
  spar: { size: 16, colours: coloursOf(OLD_ICON_COLORS) },
  expedition: { size: 32, colours: coloursOf(OLD_EXPEDITION_COLORS) },
  games: { size: 32, colours: coloursOf(OLD_GAME_COLORS) },
  arena: { size: 32, colours: coloursOf(OLD_ARENA_COLORS) },
};

/** An old icon cell (an overlay, a spar icon, an expedition icon, a game sprite or an arena prop, by its frame key), crisp in the square `side` at (x, y). */
export function oldIconAt(ctx: CanvasRenderingContext2D, from: OldIconSheet, key: string, x: number, y: number, side: number): void {
  const { size, colours } = ICON_SHEETS[from];
  const s = sheet(from, size);
  if (s?.frames.has(key)) crisp(ctx, picture(`icon:${from}:${key}`, size, () => oldColours(s, key, colours)), x, y, side, side);
}

/** An old pet frame in form `formId` (with pattern 1 to 3, idle0 or any frame with that mask over it), crisp in the square `side` at (x, y). */
export function oldPetAt(ctx: CanvasRenderingContext2D, species: SpeciesDef, stage: Stage, formId: number, frame: FrameKey, pattern: number, x: number, y: number, side: number): void {
  const s = oldPetSheet(species.key, stage);
  if (!s) return;
  const form = species.forms.find((f) => f.id === formId) ?? species.forms[0]!;
  const mask = pattern >= 1 && pattern <= 3 ? `pattern${pattern}` : undefined;
  crisp(ctx, picture(`pet:${species.key}:${stage}:${frame}:${form.id}:${mask ?? ''}`, s.size, () => oldColours(s, frame, colorsFor(form), mask)), x, y, side, side);
}

/** An old egg frame (the plain egg, or a hybrid's own) in `species`' egg colours, crisp in the square `side` at (x, y). */
export function oldEggAt(ctx: CanvasRenderingContext2D, kind: string, species: SpeciesDef, frame: EggFrameKey, x: number, y: number, side: number): void {
  const s = oldEggSheet(kind);
  if (!s) return;
  crisp(ctx, picture(`egg:${kind}:${frame}:${species.key}`, s.size, () => oldColours(s, frame, colorsFor(eggFormOf(species)))), x, y, side, side);
}

/** The old anchor frame for a pet frame: both idle frames share `idle`. */
const anchorFrame = (frame: FrameKey): AnchorFrame => (frame === 'idle0' || frame === 'idle1' ? 'idle' : frame);

/** Where an old hat for `spot` sat on this species' old frame, in frame art px; a frame without its own point used `idle`. */
export function oldHatAnchor(speciesKey: string, stage: Stage, frame: FrameKey, spot: HatSpot): Point | undefined {
  const anchors = HAT_ANCHORS[speciesKey]?.[stage][spot];
  if (!anchors) return undefined;
  return anchors[anchorFrame(frame)] ?? anchors.idle;
}

/**
 * Where an old hat cell was drawn on an old pet frame whose top-left is at (x, y), at `s` canvas units per layout px:
 * its bottom centre on the anchor (mirrored to F - x when flipped), at the art's 2 px per layout px.
 */
export function oldHatBox(hatId: number, speciesKey: string, stage: Stage, frame: FrameKey, x: number, y: number, s: number, flip: boolean): { x: number; y: number; w: number } | undefined {
  const hat = getHat(hatId);
  const anchor = hat && oldHatAnchor(speciesKey, stage, frame, hat.spot);
  if (!anchor) return undefined;
  const c = stage === 'adult' ? 24 : 16, F = stage === 'adult' ? 48 : 32, k = s / 2;
  const [ax, ay] = anchor;
  return { x: x + ((flip ? F - ax : ax) - c / 2) * k, y: y + (ay + 1 - c) * k, w: c * k };
}

/** An old hat cell's picture. */
function hatCell(hatId: number, stage: Stage): HTMLCanvasElement | undefined {
  const s = oldHatSheet(stage);
  const key = HATS.find((h) => h.id === hatId)?.key;
  if (!s || !key) return undefined;
  return picture(`hat:${stage}:${key}`, s.size, () => oldColours(s, key, HAT_COLOURS));
}

/** The old hat on an old pet frame drawn at (x, y) at scale `s`, as the old renderer drew it, mirrored when `flip`. */
export function oldHatAt(ctx: CanvasRenderingContext2D, hatId: number, speciesKey: string, stage: Stage, frame: FrameKey, x: number, y: number, s: number, flip = false): void {
  const box = oldHatBox(hatId, speciesKey, stage, frame, x, y, s, flip);
  const img = hatCell(hatId, stage);
  if (box && img) crisp(ctx, img, box.x, box.y, box.w, box.w, flip);
}

/** The old adult hat cell on its own, 12 layout px square at `scale` with its top-left at (x, y). */
export function oldHatIconAt(ctx: CanvasRenderingContext2D, hatId: number, x: number, y: number, scale: number): void {
  const img = hatCell(hatId, 'adult');
  if (img) crisp(ctx, img, x, y, 12 * scale, 12 * scale);
}
