import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { sfx } from '../../audio/sfx';
import { giveUpAt, newSession } from '../../core/games/common';
import { canPlay, finishGame } from '../../core/playOps';
import type { CoopState, PetEntry } from '../../core/types';
import { GAME_INFO, GAME_TUNING } from '../../data';
import type { GameKey } from '../../data';
import { KitchenLink } from '../components/KitchenLink';
import { PixelButton } from '../components/PixelButton';
import { prefersReducedMotion } from '../components/PixelCanvas';
import { finishErrorText, gameName, gaveUpText, outcomeLines, playRefusalText } from '../playText';
import { gameEnv, now, runOp } from '../state';
import { GameResultCard } from './GameResultCard';
import { fromControl, isPauseKey } from './keys';

export interface GameViewProps {
  entry: PetEntry; seed: number; giveUp: number | null; running: boolean; reducedMotion: boolean;
  onScore(score: number, secondsLeft: number): void; onEnd(r: { score: number; gaveUp: boolean }): void;
}

const GAVE_UP_MS = 1500;

export const CONTROL_HINTS: Record<GameKey, string> = {
  'snack-catch': 'Move with ← → or A D, or drag.',
  hop: 'Hop with Space or ↑, or tap.',
  match: 'Find the pairs. Arrow keys move, Enter turns a card.',
  dance: 'Hit the lanes with ← ↓ → or A S D, or tap the buttons.',
  copy: 'Watch the pads, then repeat them with 1 2 3 4 or the arrows, or tap.',
  visitors: 'Pick the snack each visitor wants with 1 2 3, or tap it.',
  bop: 'Bop moles with Q W E A S D or 1 to 6, or tap. Leave the bees.',
  stack: 'Drop the rock with Space, ↓ or Enter, or tap.',
};

interface Session { sessionId: string; seed: number; giveUp: number | null; reducedMotion: boolean }
type Phase =
  | { name: 'ready'; refusal: string | null }
  | { name: 'playing'; paused: boolean }
  | { name: 'gave-up' }
  | { name: 'result'; lines: string[] | null };

/**
 * One game, from Ready through playing (and paused) to the result card. Quitting, or leaving the screen, before the
 * end applies nothing. The game itself lives in the view, keyed by session, so a coop tick never resets it.
 */
export function GameShell(p: { c: CoopState; entry: PetEntry; game: GameKey; view: (v: GameViewProps) => JSX.Element; onExit(): void }) {
  const { entry, game } = p;
  const pet = entry.pet;
  const name = gameName(game);
  const [phase, setPhase] = useState<Phase>({ name: 'ready', refusal: null });
  const [session, setSession] = useState<Session | null>(null);
  const [hud, setHud] = useState({ score: 0, seconds: GAME_TUNING[game].durationMs / 1000 });
  const latest = useRef(p);
  latest.current = p;
  const alive = useRef(true);
  /** The latest session started, so a slow save never writes its lines over a newer game. */
  const current = useRef<Session | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const startBtn = useRef<HTMLButtonElement>(null);
  const resumeBtn = useRef<HTMLButtonElement>(null);
  const viewBox = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      alive.current = false;
      clearTimeout(timer.current);
    },
    [],
  );

  const start = (): void => {
    const { c, entry: fresh } = latest.current; // the pet as it is now, not as this closure saw it
    const check = canPlay(c, fresh.pet.id, now());
    if (!check.ok) {
      sfx.play('error');
      setPhase({ name: 'ready', refusal: playRefusalText(fresh.pet.name, check.reason) });
      return;
    }
    const { sessionId, seed } = newSession(gameEnv());
    const durationMs = GAME_TUNING[game].durationMs;
    const next = { sessionId, seed, giveUp: giveUpAt(fresh.pet, seed, durationMs), reducedMotion: prefersReducedMotion() };
    current.current = next;
    setSession(next);
    setHud({ score: 0, seconds: durationMs / 1000 });
    setPhase({ name: 'playing', paused: false });
    sfx.play('tap');
  };

  const finish = async (s: Session, score: number, gaveUp: boolean): Promise<void> => {
    setPhase({ name: 'result', lines: null });
    const result = { sessionId: s.sessionId, gameId: GAME_INFO[game].id, score, gaveUp };
    const r = await runOp((c, env) => finishGame(c, pet.id, result, env));
    if (!alive.current || current.current !== s) return; // left, or a newer game started while this one saved
    sfx.play(r.ok ? (gaveUp ? 'tap' : 'win') : 'error'); // no fanfare for a pet that gave up
    const petName = latest.current.entry.pet.name;
    const lines = r.ok ? outcomeLines(petName, game, { ...r.outcome, score }) : [finishErrorText(petName, r.error)];
    // Only while this session's result card is still showing (not after Play again).
    setPhase((ph) => (ph.name === 'result' && current.current === s ? { name: 'result', lines } : ph));
  };

  const onEnd = (r: { score: number; gaveUp: boolean }): void => {
    const s = session;
    if (!s) return;
    if (r.gaveUp && !s.reducedMotion) {
      setPhase({ name: 'gave-up' });
      timer.current = setTimeout(() => void finish(s, r.score, true), GAVE_UP_MS);
      return;
    }
    void finish(s, r.score, r.gaveUp);
  };

  const playing = phase.name === 'playing';
  const paused = phase.name === 'playing' && phase.paused;
  const pause = (): void => setPhase((ph) => (ph.name === 'playing' ? { name: 'playing', paused: true } : ph));

  // Escape or P pauses; the tab going hidden pauses. Space is left to each game (Match's cards need it).
  useEffect(() => {
    if (!playing || paused) return;
    const onKey = (e: KeyboardEvent): void => {
      if (!isPauseKey(e)) return;
      e.preventDefault();
      pause();
    };
    const onVisibility = (): void => {
      if (document.hidden) pause();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playing, paused]);

  // Ready: Start has focus, and Space or Enter starts from anywhere that isn't another control.
  useEffect(() => {
    if (phase.name !== 'ready') return;
    startBtn.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if ((e.key === 'Enter' || e.key === ' ') && !fromControl(e)) {
        e.preventDefault();
        start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase.name]);

  useEffect(() => {
    if (paused) resumeBtn.current?.focus();
  }, [paused]);

  // On Start and on Resume the game view takes focus, unless the game already put it inside (Match's cards).
  useEffect(() => {
    const box = viewBox.current;
    if (playing && !paused && box && !box.contains(document.activeElement)) box.focus();
  }, [session, playing, paused]);

  const live = phase.name === 'gave-up' ? gaveUpText(pet.name) : paused ? 'Paused' : '';
  const liveClass = phase.name === 'gave-up' ? ' on banner' : paused ? ' on paused' : '';
  return (
    <div class="game-shell">
      {/* One polite live region for the whole game, so "Paused" and the gave-up banner are announced. */}
      <p class={`game-live${liveClass}`} role="status" aria-live="polite" data-testid="game-live">
        {live}
      </p>
      {body()}
    </div>
  );

  function body(): JSX.Element | null {
    if (phase.name === 'ready') {
      return (
        <section class="panel notch game-ready" aria-labelledby="game-ready-head">
          <h2 id="game-ready-head">{name}</h2>
          <p>{GAME_INFO[game].blurb}</p>
          <p class="hint">{CONTROL_HINTS[game]}</p>
          {phase.refusal && <p role="alert">{phase.refusal}</p>}
          <KitchenLink text={phase.refusal} />
          <div class="actions two">
            <PixelButton variant="plain" onClick={p.onExit}>
              Back
            </PixelButton>
            <PixelButton ref={startBtn} onClick={start}>
              Start
            </PixelButton>
          </div>
        </section>
      );
    }

    if (phase.name === 'gave-up') return null;

    if (phase.name === 'result') {
      return (
        <GameResultCard
          game={game}
          lines={phase.lines}
          onAgain={() => setPhase({ name: 'ready', refusal: null })}
          onDone={p.onExit}
        />
      );
    }

    const s = session!;
    return (
      <>
        <div class="game-hud panel notch">
          <span>Score: {hud.score}</span>
          <span>Time: {hud.seconds}</span>
          {!paused && (
            <span class="game-hud-btns">
              <PixelButton variant="plain" onClick={pause}>
                Pause
              </PixelButton>
              <PixelButton variant="plain" onClick={p.onExit}>
                Quit
              </PixelButton>
            </span>
          )}
        </div>
        {paused && (
          <div class="panel game-paused">
            <div class="actions two">
              <PixelButton variant="plain" onClick={p.onExit}>
                Quit
              </PixelButton>
              <PixelButton ref={resumeBtn} onClick={() => setPhase({ name: 'playing', paused: false })}>
                Resume
              </PixelButton>
            </div>
          </div>
        )}
        <div
          key={s.sessionId}
          ref={viewBox}
          class="game-view"
          hidden={paused}
          tabIndex={-1}
          role="group"
          aria-label={`${name}. ${CONTROL_HINTS[game]}`}
        >
          {p.view({
            entry, seed: s.seed, giveUp: s.giveUp, running: !paused, reducedMotion: s.reducedMotion,
            onScore: (score, seconds) => setHud((h) => (h.score === score && h.seconds === seconds ? h : { score, seconds })),
            onEnd,
          })}
        </div>
      </>
    );
  }
}
