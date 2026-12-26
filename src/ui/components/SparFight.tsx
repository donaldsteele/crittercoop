import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import type { SfxName } from '../../audio/sfx';
import { hash32 } from '../../core/hash';
import { createRng } from '../../core/rng';
import type { EffMove, SparBeat, SparResult } from '../../core/spar';
import { voice } from '../../core/speech';
import type { Pet, PetEntry } from '../../core/types';
import { SPAR_EVENTS } from '../../data';
import { drawPetStill, spriteSize } from '../../render/petRenderer';
import { drawArena, drawSparIcon } from '../../render/sparArt';
import type { ArenaProp, SparIcon } from '../../render/sparArt';
import { PET_CANVASES, SPAR_EDGE, petBase } from '../layout';
import { gameSpeed } from '../comfort';
import { beatText, bubbleLines } from '../sparText';
import { PixelButton } from './PixelButton';
import { PixelCanvas, prefersReducedMotion } from './PixelCanvas';

// Playback only renders result.log; it never decides anything about the fight.

type Side = 'a' | 'b';

// P: canvas pixels per art pixel, as drawArena uses for an 84-high canvas; GROUND: where the pets' feet rest.
const { w: W, h: H, ground: GROUND, base: P } = PET_CANVASES.sparFight;

/** How long each beat stays on screen before a round is fitted into ROUND_MAX_MS. */
const BEAT_MS: Record<SparBeat['kind'], number> = {
  event: 1600, reveal: 2200, moment: 1300, clash: 2200, score: 2000, finale: 2400, result: 1800,
};
/** A round (reveal, clash, score, maybe an event and moments) runs 6.4 s, and never more than 8 s. */
const ROUND_MAX_MS = 8000;

/** Each beat's time on screen: rounds with an event or moments are squeezed to fit ROUND_MAX_MS. */
export function beatDurations(log: readonly SparBeat[], speed = 1): number[] {
  const ms = log.map((b) => Math.floor(BEAT_MS[b.kind] / speed));
  const max = Math.floor(ROUND_MAX_MS / speed);
  for (const round of [1, 2, 3]) {
    const idx = log.flatMap((b, i) => (b.round === round ? [i] : []));
    const total = idx.reduce((n, i) => n + ms[i]!, 0);
    if (total > max) for (const i of idx) ms[i] = Math.floor((ms[i]! * max) / total);
  }
  return ms;
}

const SOUNDS: Partial<Record<SparBeat['kind'], SfxName>> = { reveal: 'whoosh', clash: 'clash', result: 'cheer' };

/** A pet from a spar code, made drawable (spar pets are never stored). */
export function displayEntry(pet: Pet): PetEntry {
  return {
    pet,
    life: { needs: { hunger: 100, fun: 100, energy: 100 }, place: 'coop', updatedAt: 0, lastCareAt: 0, sleeping: false },
  };
}

const MOVE_ICON: Record<EffMove, SparIcon> = { pounce: 'pounce', guard: 'guard', trick: 'trick', flinch: 'flinch' };

interface Frame {
  beat: SparBeat;
  /** The arena prop showing, if the event has happened this round. */
  prop: ArenaProp | null;
  /** The last revealed and clashed moves of this round. */
  planned: [EffMove, EffMove] | null;
}

/** Everything the canvas needs at a beat, worked out from the log alone. */
function frames(result: SparResult): Frame[] {
  const prop = (SPAR_EVENTS.find((e) => e.key === result.event.key)?.fearKey ?? null) as ArenaProp | null;
  let shown: ArenaProp | null = null;
  let planned: [EffMove, EffMove] | null = null;
  return result.log.map((beat) => {
    if (beat.kind === 'event') shown = prop;
    if (beat.kind === 'reveal') {
      if (beat.round !== result.event.round) shown = null;
      planned = beat.moves ?? null;
    }
    if (beat.kind === 'clash') planned = beat.moves ?? planned;
    if (beat.kind === 'finale' || beat.kind === 'result') shown = null;
    return { beat, prop: shown, planned };
  });
}

/** Draw a pet standing on the ground, its left edge at `x`; `mirror` makes it face left. */
function drawFighter(ctx: CanvasRenderingContext2D, entry: PetEntry, x: number, dy: number, mirror: boolean): number {
  const base = petBase(entry.pet, 'sparFight'); // adults step down to fit the 84-high arena
  const size = spriteSize(entry.pet, base);
  const y = GROUND - size + dy;
  if (!mirror) {
    drawPetStill(ctx, entry, x, y, base);
  } else {
    ctx.save();
    ctx.translate(x + size, 0);
    ctx.scale(-1, 1);
    drawPetStill(ctx, entry, 0, y, base);
    ctx.restore();
  }
  return size;
}

interface Props {
  result: SparResult;
  mySide: Side;
  /** Called when the fight has played out, or on Skip. */
  onDone: () => void;
  /** Start at this beat of the log (a live fight plays one round at a time). */
  from?: number;
  /** False when another live region on the page speaks for the fight. Default true. */
  announce?: boolean;
}

/** The fight, played back beat by beat: your pet on the left, the opponent on the right facing it. */
export function SparFight({ result, mySide, onDone, from = 0, announce = true }: Props) {
  const theirSide: Side = mySide === 'a' ? 'b' : 'a';
  const names = { a: result.a.pet.name, b: result.b.pet.name };
  const entries = useMemo(() => ({ a: displayEntry(result.a.pet), b: displayEntry(result.b.pet) }), [result]);
  const plan = useMemo(() => frames(result), [result]);
  const durations = useMemo(() => beatDurations(result.log, gameSpeed()), [result]);
  const rng = useMemo(() => createRng(hash32('spar-voice', result.key)), [result]);
  const [i, setI] = useState(from);
  const [bubbles, setBubbles] = useState<Partial<Record<Side, string>>>({});
  const beatStart = useRef(performance.now());
  const done = useRef(onDone);
  done.current = onDone;
  const frame = plan[i]!;
  const { beat } = frame;

  useEffect(() => {
    beatStart.current = performance.now();
    const sound = SOUNDS[beat.kind];
    if (sound) sfx.play(sound);
    if (beat.kind === 'reveal') setBubbles({});
    const said = bubbleLines(beat);
    if (said.length > 0) {
      setBubbles((b) => {
        const next = { ...b };
        for (const s of said) next[s.side] = voice(result[s.side].pet, s.line, rng);
        return next;
      });
    }
    const timer = setTimeout(() => (i + 1 < plan.length ? setI(i + 1) : done.current()), durations[i]);
    return () => clearTimeout(timer);
  }, [i]);

  const score = plan.slice(0, i + 1).reverse().find((f) => f.beat.points && (f.beat.kind === 'score' || f.beat.kind === 'result'));
  const points = score?.beat.points ?? [0, 0];
  const pointsOf = (s: Side): number => points[s === 'a' ? 0 : 1];
  const round = beat.round === 0 ? 'Finale' : `Round ${beat.round} of 3`;

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const reduced = prefersReducedMotion();
    const now = performance.now();
    const t = now - beatStart.current;
    drawArena(ctx, W, H, frame.prop, now, reduced);
    const sides: [Side, number, boolean][] = [[mySide, SPAR_EDGE, false], [theirSide, W - SPAR_EDGE, true]];
    for (const [side, edge, mirror] of sides) {
      const k = side === 'a' ? 0 : 1;
      const toward = mirror ? -1 : 1;
      const size = spriteSize(entries[side].pet, petBase(entries[side].pet, 'sparFight'));
      const move = frame.planned?.[k];
      let dx = 0;
      let dy = reduced ? 0 : Math.floor(now / 450 + k) % 2; // idle bob
      let flip = false;
      if (!reduced && beat.kind === 'clash' && move) {
        if (move === 'pounce') {
          const f = Math.min(1, t / 600);
          dx = Math.round(Math.sin(f * Math.PI) * 18) * toward;
          dy = -Math.round(Math.sin(f * Math.PI) * 10);
        } else if (move === 'trick') {
          flip = Math.floor(t / 120) % 2 === 1 && t < 960;
        } else if (move === 'flinch') {
          dx = t < 600 ? (Math.floor(t / 60) % 2 === 0 ? -2 : 2) : 0;
        }
      }
      const winner = beat.kind === 'result' && beat.side === side;
      if (!reduced && (winner || (beat.kind === 'finale' && beat.key === 'finale.showoff'))) {
        dy = -Math.abs(Math.round(Math.sin((now / 300 + k) * Math.PI) * 6));
      }
      const left = mirror ? edge - size : edge;
      const x = left + dx;
      drawFighter(ctx, entries[side], x, dy, mirror !== flip);
      const top = GROUND - size + dy;
      const cx = x + size / 2;
      const icon = (name: SparIcon, y: number, scale = P): void =>
        drawSparIcon(ctx, name, Math.round(cx - 4 * scale), Math.max(0, Math.round(y)), scale); // never above the arena top
      if ((beat.kind === 'reveal' || beat.kind === 'clash') && move) {
        const pop = reduced || beat.kind === 'clash' ? 1 : Math.min(1, t / 200);
        if (pop >= 0.5) icon(MOVE_ICON[move], top - 20);
        if (beat.kind === 'clash' && move === 'guard' && (reduced || Math.floor(t / 150) % 2 === 0)) {
          drawSparIcon(ctx, 'shield', Math.round(mirror ? x - 14 : x + size - 2), Math.round(top + size / 2 - 8), P);
        }
      }
      if (beat.kind === 'score' && beat.side) {
        const hitOn = beat.side === side ? null : beat.key === 'score.critical' ? 'crit' : beat.key === 'score.hit' || beat.key === 'score.luck' ? 'hit' : null;
        if (hitOn && (reduced || t < 1200)) icon(hitOn, top + size / 2 - 8);
        if (beat.key === 'score.standoff' && beat.side === side) icon('shield', top - 20);
      }
      if (winner) icon('ribbon', top - 20);
    }
  };

  const bubble = (side: Side) =>
    bubbles[side] ? (
      <p class={`spar-bubble notch ${side === mySide ? 'left' : 'right'}`}>
        <b>{names[side]}:</b> “{bubbles[side]}”
      </p>
    ) : null;

  return (
    <section class="spar-fight stack" aria-label={`${names[mySide]} spars ${names[theirSide]}`}>
      <div class="spar-board panel notch">
        <span class="spar-name">{names[mySide]}</span>
        <span class="spar-score" aria-label={`Score ${pointsOf(mySide)} to ${pointsOf(theirSide)}`}>
          {pointsOf(mySide)} – {pointsOf(theirSide)}
        </span>
        <span class="spar-name right">{names[theirSide]}</span>
        <span class="spar-round">{round}</span>
      </div>
      <div class="panel notch scene-panel">
        <PixelCanvas soft width={W} height={H} label={`${names[mySide]} and ${names[theirSide]} in the arena`} class="scene notch" draw={draw} />
      </div>
      <div class="spar-bubbles">
        {bubble(mySide)}
        {bubble(theirSide)}
      </div>
      <p class="narration notch" data-testid="narration" aria-live={announce ? 'polite' : undefined}>
        {beatText(beat, names)}
      </p>
      <PixelButton variant="plain" onClick={() => done.current()}>
        Skip
      </PixelButton>
    </section>
  );
}
