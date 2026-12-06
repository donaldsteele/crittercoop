import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { NavBar } from '../components/NavBar';
import { PLAY_GAMES } from '../../data';
import { navigate } from '../router';
import type { DuoGameKey } from '../router';
import { now } from '../state';
import { loadTournament } from '../../store/tournament';

const TWO_PLAYER = (['match', 'copy', 'bop'] satisfies DuoGameKey[]).map((key) => ({
  hash: `#/gamenight/play/${key}`,
  name: PLAY_GAMES.find((g) => g.key === key)?.name ?? key,
}));

function Choice({ hash, title, blurb }: { hash: string; title: string; blurb: string }) {
  return (
    <button
      type="button"
      class="choice notch"
      onClick={() => {
        sfx.play('tap');
        navigate(hash);
      }}
    >
      <strong>{title}</strong>
      <span>{blurb}</span>
    </button>
  );
}

/** `#/gamenight`: host a tournament, join one, play a two-player game, or scan a trophy. */
export function GameNightScreen() {
  const [saved] = useState(() => loadTournament(now()) !== null);
  const [games, setGames] = useState(false);
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Game night</h2>
          <p class="sub">Friends in the same room</p>
        </div>
      </header>
      <div class="stack">
        <Choice hash="#/gamenight/host" title={saved ? 'Resume tournament' : 'Host a tournament'} blurb={saved ? 'Pick up where you left off' : '2 to 8 pets, on this phone'} />
        <Choice hash="#/gamenight/join" title="Join game night" blurb="Show your pet to the host" />
        <button
          type="button"
          class="choice notch"
          aria-expanded={games}
          onClick={() => {
            sfx.play('tap');
            setGames(!games);
          }}
        >
          <strong>Two-player games</strong>
          <span>Two players, one phone</span>
        </button>
        {games && (
          <div class="spar-modes" role="group" aria-label="Two-player games">
            {TWO_PLAYER.map((g) => (
              <a key={g.hash} href={g.hash} class="spar-mode notch" onClick={() => sfx.play('tap')}>
                <strong>{g.name}</strong>
              </a>
            ))}
          </div>
        )}
        <Choice hash="#/gamenight/trophy" title="Scan a trophy" blurb="Record your pets' results" />
      </div>
      <a href="#/">Back to the coop</a>
      <NavBar current="gameNight" />
    </main>
  );
}
