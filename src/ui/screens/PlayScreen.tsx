import { useEffect, useRef, useState } from 'preact/hooks';
import { KitchenLink } from '../components/KitchenLink';
import type { JSX } from 'preact';
import { sfx } from '../../audio/sfx';
import { carePet } from '../../core/coop';
import { petBest, petMedal, petMedalCount } from '../../core/medals';
import { canPlay } from '../../core/playOps';
import { trainingLeft } from '../../core/training';
import type { CoopState, PetEntry } from '../../core/types';
import { GAMES, GAME_INFO, PLAY_GAMES, gameKeyOf } from '../../data';
import type { GameKey } from '../../data';
import { GAME_SPRITES } from '../../render/gameArt';
import type { GameSprite } from '../../render/gameArt';
import { REACTION_SOUNDS } from '../careSounds';
import { MedalBadge } from '../components/MedalBadge';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { GameShell } from '../games/GameShell';
import type { GameViewProps } from '../games/GameShell';
import { DanceGame } from '../games/DanceGame';
import { BopGame } from '../games/BopGame';
import { StackGame } from '../games/StackGame';
import { CopyGame } from '../games/CopyGame';
import { VisitorsGame } from '../games/VisitorsGame';
import { HopGame } from '../games/HopGame';
import { MatchGame } from '../games/MatchGame';
import { SnackCatchGame } from '../games/SnackCatchGame';
import { bestText, gameName, medalCountText, playRefusalText, statName } from '../playText';
import { navigate } from '../router';
import { now, runOp } from '../state';

/** Each game's view, played inside the GameShell. */
const VIEWS: Record<GameKey, (v: GameViewProps) => JSX.Element> = {
  'snack-catch': (v) => <SnackCatchGame {...v} />,
  hop: (v) => <HopGame {...v} />,
  match: (v) => <MatchGame {...v} />,
  dance: (v) => <DanceGame {...v} />,
  visitors: (v) => <VisitorsGame {...v} />,
  copy: (v) => <CopyGame {...v} />,
  bop: (v) => <BopGame {...v} />,
  stack: (v) => <StackGame {...v} />,
};
const ICONS: Record<GameKey, GameSprite> = { 'snack-catch': 'berry', hop: 'log', match: 'card', dance: 'note', visitors: 'visitor', copy: 'star', bop: 'mole', stack: 'rock' };

function GameCard(
  { game, entry, blocked, focusOnMount, onPlay }: { game: GameKey; entry: PetEntry; blocked: boolean; focusOnMount: boolean; onPlay(): void },
) {
  const info = GAME_INFO[game];
  const playBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusOnMount) playBtn.current?.focus();
  }, []);
  const name = gameName(game);
  const best = petBest(entry.life, info.id);
  const favourite = GAMES.some((g) => g.id === info.id) && entry.pet.genes.favGame === info.id;
  return (
    <section class="panel notch game-pick" aria-labelledby={`game-${info.id}`}>
      <div class="game-pick-head">
        <span class="game-card-face game-icon" aria-hidden="true" style={{ '--cell': String(GAME_SPRITES.indexOf(ICONS[game])) }} />
        <div>
          <h3 id={`game-${info.id}`}>{name}</h3>
          <p class="sub">Trains {statName(info.stat)}</p>
        </div>
        {favourite && <span class="rare fave">Favourite</span>}
      </div>
      <p>{info.blurb}</p>
      {best > 0 && (
        <p class="game-best">
          {bestText(best)} <MedalBadge medal={petMedal(entry.life, info.id)} />
        </p>
      )}
      <PixelButton ref={playBtn} disabled={blocked} aria-describedby={blocked ? 'play-why' : undefined} onClick={onPlay}>
        Play {name}
      </PixelButton>
    </section>
  );
}

/** The game picker. `played` is the game just left, whose Play button takes focus. */
function Picker({ c, entry, played, onPick }: { c: CoopState; entry: PetEntry; played: GameKey | null; onPick(game: GameKey): void }) {
  const { pet } = entry;
  const t = now();
  const check = canPlay(c, pet.id, t);
  const refusal = check.ok ? null : playRefusalText(pet.name, check.reason);
  // A tired pet can still chase a ball (it just says it's too tired); asleep, away or in the Meadow it can't.
  const ballOk = check.ok || check.reason === 'tired';
  const toss = async (): Promise<void> => {
    const r = await runOp((s, env) => carePet(s, pet.id, 'ball', env));
    if (!r.ok) {
      sfx.play('error');
      return;
    }
    sfx.play(REACTION_SOUNDS[r.reaction]);
    navigate(`#/pet/${pet.id}`);
  };
  return (
    <>
      <header class="screen-head">
        <h2>What should {pet.name} play?</h2>
      </header>
      <p class="hint medal-count">{medalCountText(petMedalCount(entry.life), PLAY_GAMES.length)}</p>
      {PLAY_GAMES.map((g) => {
        const key = gameKeyOf(g.id)!;
        return (
          <GameCard
            key={g.id}
            game={key}
            entry={entry}
            blocked={refusal !== null}
            focusOnMount={key === played}
            onPlay={() => {
              sfx.play('tap');
              onPick(key);
            }}
          />
        );
      })}
      {refusal && (
        <p class="hint" id="play-why">
          {refusal}
        </p>
      )}
      <KitchenLink text={refusal} />
      <p class="training-left">Training left today: {trainingLeft(entry, t)}</p>
      <PixelButton variant="plain" disabled={!ballOk} onClick={() => void toss()}>
        Toss the ball
      </PixelButton>
      <a href={`#/pet/${pet.id}`}>Back to {pet.name}</a>
    </>
  );
}

/** Pick a mini-game for a pet, then play it. */
export function PlayScreen({ c, id }: { c: CoopState; id: string }) {
  const entry = c.pets[id];
  const [game, setGame] = useState<GameKey | null>(null);
  const [played, setPlayed] = useState<GameKey | null>(null);
  if (entry && game) {
    const exit = (): void => {
      setPlayed(game);
      setGame(null);
    };
    return (
      <main class="screen">
        <GameShell c={c} entry={entry} game={game} view={VIEWS[game]} onExit={exit} />
      </main>
    );
  }
  return (
    <main class="screen">
      {entry ? (
        <Picker c={c} entry={entry} played={played} onPick={setGame} />
      ) : (
        <>
          <p>That pet isn't here.</p>
          <a href="#/">Back to the coop</a>
        </>
      )}
      <NavBar current="play" />
    </main>
  );
}
