import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { flipCard, matchScore, newMatch, stepMatch } from '../../core/games/match';
import type { MatchState } from '../../core/games/match';
import { GAME_TUNING, MATCH_RULES, SNACK_FACES } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { GameViewProps } from './GameShell';
import { GAME_KEYS } from './keys';
import { useGameKeys, useGameLoop } from './useGameLoop';

const COLS = MATCH_RULES.cols;
const ROWS = MATCH_RULES.rows;
const DURATION = GAME_TUNING.match.durationMs;
export const BACK_CELL = GAME_SPRITES.indexOf('card');

const turnedBack = (up: readonly number[]): string => `Cards ${up[0]! + 1} and ${up[1]! + 1} turned back`;
const secondsLeft = (s: MatchState): number => Math.max(0, Math.ceil((DURATION - s.t) / 1000));

/** Where an arrow key moves focus from card `i`, wrapping within the row and the column. */
function moveFocus(i: number, key: string): number | null {
  const row = Math.floor(i / COLS);
  const col = i % COLS;
  if (key === 'ArrowRight') return row * COLS + ((col + 1) % COLS);
  if (key === 'ArrowLeft') return row * COLS + ((col + COLS - 1) % COLS);
  if (key === 'ArrowDown') return ((row + 1) % ROWS) * COLS + col;
  if (key === 'ArrowUp') return ((row + ROWS - 1) % ROWS) * COLS + col;
  return null;
}

/** Match: a 4×3 grid of card buttons with a roving tabindex. The game state lives in a ref, not in render state. */
export function MatchGame({ seed, giveUp, running, reducedMotion, onScore, onEnd }: GameViewProps) {
  const state = useRef<MatchState | null>(null);
  if (state.current === null) state.current = newMatch(seed, giveUp);
  const ended = useRef(false);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focus, setFocus] = useState(0);
  const [, setVersion] = useState(0);
  /** What the polite live region says: each face, the pair verdict, and missed cards turning back. */
  const [said, setSaid] = useState('');
  const props = useRef({ onScore, onEnd });
  props.current = { onScore, onEnd };

  /** Store a new state, re-render if the cards changed, report the HUD and the end (once). */
  const update = (next: MatchState): void => {
    const prev = state.current!;
    state.current = next;
    if (next.up !== prev.up || next.matched !== prev.matched || next.done !== prev.done) setVersion((v) => v + 1);
    props.current.onScore(matchScore(next), secondsLeft(next));
    if (next.done && !ended.current) {
      ended.current = true;
      props.current.onEnd({ score: matchScore(next), gaveUp: next.gaveUp });
    }
  };

  useGameLoop((dt) => {
    const prev = state.current!;
    const next = stepMatch(prev, dt);
    if (prev.up.length === 2 && next.up.length === 0) setSaid(`${turnedBack(prev.up)}.`);
    update(next);
  }, running);

  // The cards handle their own keys; this only stops Space and the arrows scrolling the page when no card has focus.
  useGameKeys(running, { down: () => {} });

  // Focus follows the game: the current card on start and on resume.
  useEffect(() => {
    if (running) cardRefs.current[focus]?.focus();
  }, [running]);

  const turn = (i: number): void => {
    if (!running) return;
    const { state: next, event } = flipCard(state.current!, i);
    if (event === 'ignored') return;
    sfx.play('flip'); // the shell plays win once the result is saved
    const prev = state.current!;
    const face = `Card ${i + 1}, ${SNACK_FACES[next.faces[i]!]}`;
    const back = prev.hideAt !== null ? `${turnedBack(prev.up)}. ` : '';
    setSaid(event === 'match' ? `${face}. Match!` : event === 'miss' ? `${face}. No match.` : `${back}${face}`);
    update(next);
  };

  const onKeyDown = (e: KeyboardEvent, i: number): void => {
    const to = moveFocus(i, e.key);
    if (to === null) return;
    if (GAME_KEYS.has(e.key)) e.preventDefault();
    setFocus(to);
    cardRefs.current[to]?.focus();
  };

  const s = state.current;
  return (
    <>
      <p class="visually-hidden" role="status" aria-live="polite" data-testid="match-live">
        {said}
      </p>
      <div class={`match-grid${reducedMotion ? ' still' : ''}`} role="group" aria-label="Cards">
        {s.faces.map((face, i) => {
          const matched = s.matched[i]!;
          const shown = matched || s.up.includes(i);
          const label = shown ? `Card ${i + 1}, ${SNACK_FACES[face]}${matched ? ', matched' : ''}` : `Card ${i + 1}, face down`;
          return (
            <button
              key={i}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              type="button"
              class={`match-card notch${shown ? ' up' : ''}${matched ? ' matched' : ''}`}
              aria-label={label}
              aria-disabled={matched ? 'true' : undefined}
              tabIndex={i === focus ? 0 : -1}
              onFocus={() => setFocus(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onClick={() => turn(i)}
            >
              <span key={shown ? 'up' : 'down'} class="game-card-face card-art" style={{ '--cell': String(shown ? face : BACK_CELL) }} />
            </button>
          );
        })}
      </div>
    </>
  );
}
