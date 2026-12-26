import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { newVisitors, pickVisitor, stepVisitors, visitorAt, visitorsScore } from '../../core/games/visitors';
import type { Visitor, VisitorsState } from '../../core/games/visitors';
import { GAME_TUNING, SNACK_FACES, VISITORS_RULES as R } from '../../data';
import { drawGameSprite, faceSprite } from '../../render/gameArt';
import { drawPet, drawPetStill, spriteSize } from '../../render/petRenderer';
import { PixelCanvas } from '../components/PixelCanvas';
import type { GameViewProps } from './GameShell';
import { choiceOfKey } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const DURATION = GAME_TUNING.visitors.durationMs;
const W = R.fieldW;
const H = R.fieldH;
const PET_BASE = 0;
const BAR = { x: 8, y: 88, w: 104, h: 4 };
/** How fast a visitor given the wrong snack walks off to the left, px/s. */
const WALK_PX_S = 40;
const VISITOR_X = 12;

const secondsLeft = (s: VisitorsState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));
const nameOf = (face: number): string => SNACK_FACES[face]!;
const wants = (v: Visitor): string => `Wants ${nameOf(v.wanted)}. ${v.choices.map((c, i) => `${i + 1} ${nameOf(c)}`).join(', ')}.`;
const missed = (v: Visitor): string => `Oh no, it wanted ${nameOf(v.wanted)}.`;

/**
 * Visitors: a visitor with a thought bubble shows the snack it wants and a patience bar runs down. Three buttons (or
 * the keys 1 2 3) offer snacks. The pet watches from the side. The live region says each new visitor and each result.
 * A wrong snack saves no time, so while the next visitor is still on its way the visitor walks off (it just goes, with
 * reduced motion) and a visible line says so, so the screen doesn't look stuck.
 */
export function VisitorsGame({ entry, seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<VisitorsState | null>(null);
  if (state.current === null) state.current = newVisitors(seed, giveUp);
  const ended = useRef(false);
  /** The visitor shown on the buttons: the one waiting, or the last one (the first one's, before it arrives). */
  const [vis, setVis] = useState<Visitor | null>(null);
  const lastVis = useRef<Visitor>(visitorAt(seed, 0));
  const [score, setScore] = useState(0);
  /** n changes with every message, so the span is replaced and a repeat ("Yum!" twice) is announced again. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const say = (text: string): void => setSaid((p) => ({ text, n: p.n + 1 }));
  /** The visitor given the wrong snack, and when (game time), until the next one arrives. */
  const leaving = useRef<{ v: Visitor; at: number } | null>(null);
  const [left, setLeft] = useState(false);
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  const pick = (choice: number): void => {
    if (!running || state.current!.done) return;
    const prev = state.current!.visitor;
    const { state: next, event } = pickVisitor(state.current!, choice);
    if (event === 'ignored' || !prev) return;
    state.current = next;
    sfx.play(event === 'yum' ? 'catch' : 'bump');
    say(event === 'yum' ? 'Yum!' : missed(prev));
    if (event === 'oops') {
      leaving.current = { v: prev, at: next.t };
      setLeft(true);
    }
    setVis(null);
    setScore(visitorsScore(next));
    props.current.onScore(visitorsScore(next), secondsLeft(next));
  };

  useGameKeys(running, {
    down: (key, repeat) => {
      const c = choiceOfKey(key);
      if (c !== null && !repeat) pick(c);
    },
  });

  useGameLoop((dt) => {
    const prev = state.current!;
    if (prev.done) return;
    const next = stepVisitors(prev, dt);
    state.current = next;
    for (const e of next.events) {
      if (e.type === 'timeout') {
        sfx.play('bump');
        say(missed(prev.visitor!));
        setVis(null);
      } else {
        lastVis.current = next.visitor!;
        leaving.current = null;
        setLeft(false);
        say(wants(next.visitor!));
        setVis(next.visitor);
      }
    }
    props.current.onScore(visitorsScore(next), secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd({ score: visitorsScore(next), gaveUp: next.gaveUp });
    }
  }, running);

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const s = state.current!;
    ctx.fillStyle = '#f4e4c8';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#c9a97a';
    ctx.fillRect(0, 78, W, H - 78);
    const v = s.visitor;
    if (v) {
      const bob = reducedMotion ? 0 : Math.round(Math.sin(s.t / 250));
      drawGameSprite(ctx, 'visitor', VISITOR_X, 46 + bob, 2);
      // the thought bubble: a rounded box with two dots leading to the visitor
      ctx.fillStyle = '#fff4e0';
      ctx.fillRect(46, 8, 40, 36);
      ctx.fillRect(44, 10, 44, 32);
      ctx.fillRect(40, 48, 4, 4);
      ctx.fillRect(36, 54, 3, 3);
      drawGameSprite(ctx, faceSprite(v.wanted), 50, 10, 2);
      const left = Math.max(0, 1 - (s.t - v.arrivedAt) / v.patience);
      ctx.fillStyle = '#2a1d2e';
      ctx.fillRect(BAR.x - 1, BAR.y - 1, BAR.w + 2, BAR.h + 2);
      ctx.fillStyle = left > 0.5 ? '#b4d98a' : left > 0.25 ? '#f7c84a' : '#e0604a';
      ctx.fillRect(BAR.x, BAR.y, Math.round(BAR.w * left), BAR.h);
    }
    const gone = leaving.current;
    if (!v && gone && !reducedMotion) {
      const x = VISITOR_X - Math.round(((s.t - gone.at) * WALK_PX_S) / 1000);
      if (x > -40) drawGameSprite(ctx, 'visitor', x, 46, 2);
    }
    const size = spriteSize(entry.pet, PET_BASE);
    const px = W - size - 6;
    const py = 78 - size + 4;
    if (reducedMotion) drawPetStill(ctx, entry, px, py, PET_BASE);
    else drawPet(ctx, entry, px, py, PET_BASE, s.t, false);
  };

  const shown = vis ?? lastVis.current;
  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="visitors-live">
        <span key={said.n}>{said.text}</span>
      </p>
      <PixelCanvas soft width={W} height={H} label={`Visitors, score ${score}`} class="game-canvas notch" draw={draw} />
      {/* Visible only: the live region has already said "Oh no, it wanted …". */}
      <p class="visitor-note" aria-hidden="true">{left ? 'The visitor left. The next one is on its way…' : ''}</p>
      <div class="visitor-choices" role="group" aria-label="Snacks">
        {shown.choices.map((face, i) => (
          <button
            key={i}
            type="button"
            class={`visitor-choice notch${vis ? '' : ' waiting'}`}
            aria-disabled={vis ? undefined : 'true'}
            onClick={() => pick(i)}
            // A tap shouldn't leave the button focused, or the number keys (left to a focused control) would go dead.
            onMouseDown={(e) => e.preventDefault()}
            // 1 2 3 still pick when a button has focus from Tab, which useGameKeys leaves to it.
            onKeyDown={(e) => {
              const c = choiceOfKey(e.key);
              if (c === null) return;
              e.preventDefault();
              if (!e.repeat) pick(c);
            }}
          >
            <span class="game-card-face" aria-hidden="true" style={{ '--cell': String(face) }} />
            <span>{nameOf(face)}</span>
          </button>
        ))}
      </div>
    </>
  );
}
