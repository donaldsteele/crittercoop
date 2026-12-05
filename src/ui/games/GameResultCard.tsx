import { useEffect, useRef } from 'preact/hooks';
import type { GameKey } from '../../data';
import { PixelButton } from '../components/PixelButton';
import { gameName } from '../playText';

/**
 * Play again and Done ignore activation for this long after the card mounts, so a key still being pressed for the game
 * (Space or Enter in a rhythm game) doesn't act on the focused Done. A timestamp check, not disabled buttons, so focus
 * stays on Done.
 */
export const RESULT_GUARD_MS = 400;

/** "<Game> over!", the outcome lines in a polite live region (null while the result is being saved), Play again and Done. */
export function GameResultCard({ game, lines, onAgain, onDone }: {
  game: GameKey; lines: string[] | null; onAgain(): void; onDone(): void;
}) {
  const done = useRef<HTMLButtonElement>(null);
  const mountedAt = useRef<number | null>(null);
  if (mountedAt.current === null) mountedAt.current = performance.now();
  useEffect(() => done.current?.focus(), []);
  const guarded = (fn: () => void) => (): void => {
    if (performance.now() - mountedAt.current! < RESULT_GUARD_MS) return;
    fn();
  };
  const name = gameName(game);
  return (
    <section class="panel notch game-result" aria-labelledby="game-result-head">
      <h2 id="game-result-head">{name} over!</h2>
      {/* Mounted empty so the lines are announced when the save lands; Done is described by them once ready. */}
      <div role="status" aria-live="polite">
        <ul id="game-result-lines" class="game-lines" aria-label={`${name} results`} aria-busy={lines === null}>
          {(lines ?? []).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
      <div class="actions two">
        <PixelButton variant="plain" onClick={guarded(onAgain)}>
          Play again
        </PixelButton>
        <PixelButton ref={done} aria-describedby={lines ? 'game-result-lines' : undefined} onClick={guarded(onDone)}>
          Done
        </PixelButton>
      </div>
    </section>
  );
}
