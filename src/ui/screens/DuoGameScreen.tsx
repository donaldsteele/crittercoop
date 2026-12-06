import { useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { sfx } from '../../audio/sfx';
import type { Side } from '../../core/games/duo';
import { decodeGameNightCode } from '../../core/sharecode';
import type { CoopState, Pet } from '../../core/types';
import { PLAY_GAMES } from '../../data';
import { NavBar } from '../components/NavBar';
import { PetStill } from '../components/PetStill';
import { PixelButton } from '../components/PixelButton';
import { prefersReducedMotion } from '../components/PixelCanvas';
import { DuoBopView } from '../games/DuoBopView';
import { DuoCopyView } from '../games/DuoCopyView';
import { DuoMatchView } from '../games/DuoMatchView';
import type { DuoViewProps } from '../games/DuoMatchView';
import { sideNames, vsText, winsText } from '../gameNightText';
import { navigate } from '../router';
import type { DuoGameKey } from '../router';
import { gameEnv, now } from '../state';
import { loadTournament } from '../../store/tournament';

const VIEWS: Record<DuoGameKey, ComponentType<DuoViewProps>> = { match: DuoMatchView, copy: DuoCopyView, bop: DuoBopView };

export const NEED_TWO = "You need two pets to play. Hatch or adopt another, or add friends' pets to a tournament first.";
export const DRAW = "It's a draw!";

/** Someone who can play: one of the coop's pets, or a saved tournament's entrant (with its coop's name). */
interface Player { key: string; pet: Pet; coopName?: string }

/** The coop's pets (any of them: these games cost nothing), then the other entrants of a saved tournament that isn't stale. */
function playersOf(c: CoopState): Player[] {
  const out: Player[] = Object.values(c.pets).map((e) => ({ key: `${c.coopId}:${e.pet.id}`, pet: e.pet }));
  const saved = loadTournament(now());
  // A stale tournament (over a day old) waits on the host's Resume or start over; its pets aren't offered meanwhile.
  for (const e of saved && !saved.stale ? saved.t.entrants : []) {
    const key = `${e.coopId}:${e.petId}`;
    if (out.some((p) => p.key === key)) continue;
    const d = decodeGameNightCode(e.code);
    if (d.ok && d.kind === 'entry') out.push({ key, pet: d.payload.pet, coopName: e.coopName });
  }
  return out;
}

type Step = { step: 'pick' } | { step: 'play'; seed: number; n: number } | { step: 'result'; winner: Side | 'draw'; n: number };

/**
 * `#/gamenight/play/<game>`: two players on one phone. Each picks a pet, then they play, then a result card offers
 * Rematch (a new seed, the same players) or Back. Just for fun: nothing is written to the save.
 */
export function DuoGameScreen({ c, game }: { c: CoopState; game: DuoGameKey }) {
  const [all] = useState(() => playersOf(c));
  const [picks, setPicks] = useState<Player[]>([]);
  const [step, setStep] = useState<Step>({ step: 'pick' });
  const [reducedMotion] = useState(prefersReducedMotion);
  const name = PLAY_GAMES.find((g) => g.key === game)?.name ?? game;
  const View = VIEWS[game];

  const start = (n: number): void => {
    sfx.play('tap');
    setStep({ step: 'play', seed: gameEnv().randomU32() >>> 0, n });
  };

  let body;
  if (all.length < 2) {
    body = <p>{NEED_TWO}</p>;
  } else if (picks.length < 2) {
    body = (
      <section class="stack">
        <h3>Player {picks.length + 1}, pick your pet</h3>
        <ul class="entrants">
          {all.filter((p) => !picks.includes(p)).map((p) => (
            <li key={p.key}>
              <button
                type="button"
                class="opponent notch duo-pick"
                onClick={() => {
                  sfx.play('tap');
                  setPicks([...picks, p]);
                }}
              >
                <PetStill pet={p.pet} size="tiny" />
                <span>
                  <strong>{p.pet.name}</strong>
                  {p.coopName && <span class="bracket-coop"> · {p.coopName}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {picks.length > 0 && (
          <PixelButton variant="plain" onClick={() => setPicks([])}>
            Pick again
          </PixelButton>
        )}
      </section>
    );
  } else {
    const players = [picks[0]!.pet, picks[1]!.pet] as const;
    const coopOf = (p: Player): string => p.coopName ?? c.coopName;
    const names = sideNames({ name: players[0].name, coopName: coopOf(picks[0]!) }, { name: players[1].name, coopName: coopOf(picks[1]!) });
    if (step.step === 'pick') {
      body = (
        <section class="stack duo-cover">
          <div class="live-row">
            <div class="live-pet"><PetStill pet={players[0]} /></div>
            <strong>vs</strong>
            <div class="live-pet"><PetStill pet={players[1]} /></div>
          </div>
          <p>{vsText(names[0], names[1])}</p>
          <PixelButton onClick={() => start(0)}>Start</PixelButton>
          <PixelButton variant="plain" onClick={() => setPicks([])}>
            Pick again
          </PixelButton>
        </section>
      );
    } else if (step.step === 'play') {
      body = (
        <View
          key={step.n}
          players={players}
          names={names}
          seed={step.seed}
          reducedMotion={reducedMotion}
          onEnd={(winner) => {
            sfx.play('win');
            setStep({ step: 'result', winner, n: step.n });
          }}
        />
      );
    } else {
      const w = step.winner;
      body = (
        <section class="stack duo-won game-result notch">
          {w === 'draw' ? (
            <>
              <div class="live-row">
                <div class="live-pet"><PetStill pet={players[0]} /></div>
                <span />
                <div class="live-pet"><PetStill pet={players[1]} /></div>
              </div>
              <h3>{DRAW}</h3>
            </>
          ) : (
            <>
              <PetStill pet={players[w]} size="large" />
              <h3>{winsText(names[w])}</h3>
            </>
          )}
          <PixelButton onClick={() => start(step.n + 1)}>Rematch</PixelButton>
          <PixelButton
            variant="plain"
            onClick={() => {
              sfx.play('tap');
              navigate('#/gamenight');
            }}
          >
            Back
          </PixelButton>
        </section>
      );
    }
  }

  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>{name}</h2>
          <p class="sub">Two players, one phone</p>
        </div>
      </header>
      {body}
      <a href="#/gamenight">Back to Game night</a>
      <NavBar current="duoGame" />
    </main>
  );
}
