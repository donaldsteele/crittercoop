import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { sfx } from '../../audio/sfx';
import { newSession } from '../../core/games/common';
import type { KitchenGameKey } from '../../data';
import { PixelButton } from '../components/PixelButton';
import { prefersReducedMotion } from '../components/PixelCanvas';
import { gameEnv } from '../state';
import { RESULT_GUARD_MS } from './GameResultCard';
import { fromControl, isPauseKey } from './keys';

/** What every Kitchen game view gets. */
export interface KitchenViewProps {
  seed: number;
  running: boolean;
  reducedMotion: boolean;
  onScore(score: number, secondsLeft: number): void;
  onEnd(score: number): void;
}

export const KITCHEN_CONTROL_HINTS: Record<KitchenGameKey, string> = {
  'berry-patch': 'Pick ripe berries with Q W E A S D or 1 to 6, or tap the bush. Wait for unripe ones.',
  pond: 'Cast with Space or Enter, or tap Cast, while the bobber is in the zone.',
  forage: 'Tap tufts with Q W E / A S D / Z X C or 1 to 9, or tap them, when a mushroom or beetle peeks out. Leave the thorns.',
  stir: 'Press the arrow shown with ← ↑ → ↓, or tap the arrow buttons, as the ring closes in.',
};

interface Session { sessionId: string; seed: number; reducedMotion: boolean }
type Phase =
  | { name: 'ready' }
  | { name: 'playing'; paused: boolean }
  | { name: 'result'; lines: string[] | null };

/**
 * One Kitchen game, from Ready through playing (and paused) to the result card. There is no pet and no giving up.
 * Quitting, or leaving the screen, before the end calls nothing; `onFinish` runs once when the round ends and returns
 * the result card's lines.
 */
export function KitchenShell(p: {
  game: KitchenGameKey; title: string; durationMs: number;
  view: (v: KitchenViewProps) => JSX.Element;
  onFinish(score: number, seed: number): Promise<string[]>;
  onExit(): void;
  /** Read fresh on every Ready card: when it returns text, the round can't start and the card shows the text and Back. */
  blocked?: () => string | null;
}) {
  const hint = KITCHEN_CONTROL_HINTS[p.game];
  const [phase, setPhase] = useState<Phase>({ name: 'ready' });
  const [session, setSession] = useState<Session | null>(null);
  const [hud, setHud] = useState({ score: 0, seconds: p.durationMs / 1000 });
  const latest = useRef(p);
  latest.current = p;
  const alive = useRef(true);
  /** The latest session started, so a slow save never writes its lines over a newer round. */
  const current = useRef<Session | null>(null);
  const startBtn = useRef<HTMLButtonElement>(null);
  const resumeBtn = useRef<HTMLButtonElement>(null);
  const doneBtn = useRef<HTMLButtonElement>(null);
  const viewBox = useRef<HTMLDivElement>(null);
  const resultAt = useRef(0);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const start = (): void => {
    if (latest.current.blocked?.()) return;
    const { sessionId, seed } = newSession(gameEnv());
    const next = { sessionId, seed, reducedMotion: prefersReducedMotion() };
    current.current = next;
    setSession(next);
    setHud({ score: 0, seconds: p.durationMs / 1000 });
    setPhase({ name: 'playing', paused: false });
    sfx.play('tap');
  };

  const onEnd = async (score: number): Promise<void> => {
    const s = session;
    if (!s || current.current !== s) return;
    resultAt.current = performance.now();
    setPhase({ name: 'result', lines: null });
    const lines = await latest.current.onFinish(score, s.seed);
    if (!alive.current || current.current !== s) return;
    setPhase((ph) => (ph.name === 'result' ? { name: 'result', lines } : ph));
  };

  const playing = phase.name === 'playing';
  const paused = phase.name === 'playing' && phase.paused;
  const pause = (): void => setPhase((ph) => (ph.name === 'playing' ? { name: 'playing', paused: true } : ph));

  // Escape or P pauses; the tab going hidden pauses. Space is left to each game.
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

  useEffect(() => {
    if (phase.name === 'result') doneBtn.current?.focus();
  }, [phase.name]);

  // On Start and on Resume the game view takes focus.
  useEffect(() => {
    const box = viewBox.current;
    if (playing && !paused && box && !box.contains(document.activeElement)) box.focus();
  }, [session, playing, paused]);

  /** Play again and Done ignore a key still held from the game, as the pet games' result card does. */
  const guarded = (fn: () => void) => (): void => {
    if (performance.now() - resultAt.current < RESULT_GUARD_MS) return;
    fn();
  };

  return (
    <div class="game-shell">
      <p class={`game-live${paused ? ' on paused' : ''}`} role="status" aria-live="polite" data-testid="game-live">
        {paused ? 'Paused' : ''}
      </p>
      {body()}
    </div>
  );

  function body(): JSX.Element {
    if (phase.name === 'ready') {
      const why = p.blocked?.() ?? null;
      if (why) {
        return (
          <section class="panel notch game-ready" aria-labelledby="game-ready-head">
            <h2 id="game-ready-head">{p.title}</h2>
            <p>{why}</p>
            <PixelButton variant="plain" onClick={p.onExit}>
              Back
            </PixelButton>
          </section>
        );
      }
      return (
        <section class="panel notch game-ready" aria-labelledby="game-ready-head">
          <h2 id="game-ready-head">{p.title}</h2>
          <p class="hint">{hint}</p>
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

    if (phase.name === 'result') {
      return (
        <section class="panel notch game-result" aria-labelledby="game-result-head">
          <h2 id="game-result-head">{p.title} over!</h2>
          <div role="status" aria-live="polite">
            <ul id="game-result-lines" class="game-lines" aria-label={`${p.title} results`} aria-busy={phase.lines === null}>
              {(phase.lines ?? []).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
          <div class="actions two">
            <PixelButton variant="plain" onClick={guarded(() => setPhase({ name: 'ready' }))}>
              Play again
            </PixelButton>
            <PixelButton ref={doneBtn} aria-describedby={phase.lines ? 'game-result-lines' : undefined} onClick={guarded(p.onExit)}>
              Done
            </PixelButton>
          </div>
        </section>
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
          aria-label={`${p.title}. ${hint}`}
        >
          {p.view({
            seed: s.seed, running: !paused, reducedMotion: s.reducedMotion,
            onScore: (score, seconds) => setHud((h) => (h.score === score && h.seconds === seconds ? h : { score, seconds })),
            onEnd: (score) => void onEnd(score),
          })}
        </div>
      </>
    );
  }
}
