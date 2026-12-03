import { useEffect, useRef } from 'preact/hooks';
import type { GameKey } from '../../data';
import { PixelButton } from '../components/PixelButton';
import { gameName } from '../playText';

/** "<Game> over!", the outcome lines (null while the result is being saved), Play again and Done. */
export function GameResultCard({ game, lines, onAgain, onDone }: {
  game: GameKey; lines: string[] | null; onAgain(): void; onDone(): void;
}) {
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => done.current?.focus(), []);
  const name = gameName(game);
  return (
    <section class="panel notch game-result" aria-labelledby="game-result-head">
      <h2 id="game-result-head">{name} over!</h2>
      <ul class="game-lines" aria-label={`${name} results`} aria-busy={lines === null}>
        {(lines ?? []).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <div class="actions two">
        <PixelButton variant="plain" onClick={onAgain}>
          Play again
        </PixelButton>
        <PixelButton ref={done} onClick={onDone}>
          Done
        </PixelButton>
      </div>
    </section>
  );
}
