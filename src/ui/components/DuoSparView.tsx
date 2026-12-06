import { useMemo, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { duoResult, duoScore, duoWinner, turnOf } from '../../core/duoSpar';
import type { DuoSpar } from '../../core/duoSpar';
import { MOVES } from '../../core/sharecode';
import type { Move, SparPayload } from '../../core/sharecode';
import { sideOf } from '../../core/spar';
import type { SparResult } from '../../core/spar';
import { duoFor, finishMatch, nextMatch, savePick } from '../../core/tournament';
import type { Tournament } from '../../core/tournament';
import { imPlayerText, passText, pickPrompt, vsText, winsText } from '../gameNightText';
import { MOVE_NAMES } from '../sparText';
import { PetStill } from './PetStill';
import { PixelButton } from './PixelButton';
import { SparFight } from './SparFight';
import { MoveIcon } from './sparParts';

// One tournament match on one phone. Each pick is saved (onSave) before the next screen shows, so a closed app
// resumes at the next pick. A resumed match never shows a pick made before: the screen only ever holds the move
// being picked now, and a round's moves are only shown once both are in, by its fight.
// Screens: pick (side) -> cover (other side) -> pick -> fight (round) -> pick ... -> after round 3, the winner.

type Round = 1 | 2 | 3;
type Side = 0 | 1;
type Phase = { step: 'pick'; side: Side } | { step: 'cover'; side: Side } | { step: 'fight'; round: Round } | { step: 'won' };

const padded = (picks: readonly Move[]): [Move, Move, Move] => [picks[0] ?? 'guard', picks[1] ?? 'guard', picks[2] ?? 'guard'];

/** Round k's fight for SparFight: rounds 1..k, starting at round k's first beat; round 3 also plays the finale and result. */
export function roundView(d: DuoSpar, round: Round): { result: SparResult; mySide: 'a' | 'b'; from: number } {
  const full = duoResult(d);
  const x: SparPayload = { ...d.x, plan: padded(d.picks[0]) };
  const mySide = sideOf(full, x);
  const result: SparResult =
    round === 3
      ? full
      : { ...full, rounds: full.rounds.slice(0, round), log: full.log.filter((b) => b.round >= 1 && b.round <= round), finale: false };
  return { result, mySide, from: Math.max(0, result.log.findIndex((b) => b.round === round)) };
}

/**
 * Where a match picks up. With both picks of the last round in and none of the next, that round's reveal may not
 * have played (the app closed during it), so it plays again; otherwise the next pick. Round 3 always replays.
 */
export function startPhase(d: DuoSpar): Phase {
  const done = Math.min(d.picks[0].length, d.picks[1].length);
  const turn = turnOf(d);
  if (!turn || (done > 0 && d.picks[0].length === d.picks[1].length)) return { step: 'fight', round: done as Round };
  return { step: 'pick', side: turn.side };
}

/** Names for the two sides; two pets with the same name are told apart by their coop. */
function sideNames(t: Tournament, a: number, b: number): [string, string] {
  const ea = t.entrants[a]!, eb = t.entrants[b]!;
  if (ea.name.toLowerCase() !== eb.name.toLowerCase()) return [ea.name, eb.name];
  return [`${ea.name} (${ea.coopName})`, `${eb.name} (${eb.coopName})`];
}

function MovePicker({ onDone }: { onDone: (move: Move) => void }) {
  const [move, setMove] = useState<Move | null>(null);
  return (
    <>
      <div class="plan-slots" role="group" aria-label="Your move">
        {MOVES.map((m) => (
          <button
            key={m}
            type="button"
            class="plan-slot notch"
            aria-pressed={move === m}
            onClick={() => {
              sfx.play('tap');
              setMove(m);
            }}
          >
            <MoveIcon move={m} label="" />
            <span class="plan-move">{MOVE_NAMES[m]}</span>
          </button>
        ))}
      </div>
      <PixelButton disabled={move === null} onClick={() => move && onDone(move)}>
        Done
      </PixelButton>
    </>
  );
}

interface Props {
  /** A started tournament with a match to play. */
  t: Tournament;
  /** Save and show the tournament after a pick or a finished match. */
  onSave: (t: Tournament) => void;
}

/** The next match of the tournament, played by two people on one phone. */
export function DuoSparView({ t, onSave }: Props) {
  const m = nextMatch(t)!;
  const d = duoFor(t, m.round, m.match);
  const [phase, setPhase] = useState<Phase>(() => startPhase(d));
  const finishing = useRef(false); // a double tap on Next match finishes the match once
  const names = sideNames(t, m.a, m.b);
  const pets = useMemo(() => [d.x.pet, d.y.pet] as const, [m.a, m.b]);
  const fight = useMemo(() => (phase.step === 'fight' ? roundView(d, phase.round) : null), [phase, t]);
  const [scoreX, scoreY] = duoScore(d);

  const picked = (side: Side, move: Move): void => {
    sfx.play('tap');
    const next = savePick(t, side, move);
    onSave(next);
    const nd = duoFor(next, m.round, m.match);
    const before = Math.min(d.picks[0].length, d.picks[1].length);
    const after = Math.min(nd.picks[0].length, nd.picks[1].length);
    // Both picks of a round are in: play it. Otherwise hand the phone over.
    setPhase(after > before ? { step: 'fight', round: after as Round } : { step: 'cover', side: turnOf(nd)!.side });
  };

  const roundOver = (): void => {
    const turn = turnOf(d);
    setPhase(turn ? { step: 'pick', side: turn.side } : { step: 'won' });
  };

  const next = (): void => {
    if (finishing.current) return;
    finishing.current = true;
    sfx.play('tap');
    onSave(finishMatch(t));
  };

  let body;
  if (phase.step === 'fight' && fight) {
    body = <SparFight key={phase.round} result={fight.result} mySide={fight.mySide} from={fight.from} onDone={roundOver} />;
  } else if (phase.step === 'cover') {
    const name = names[phase.side];
    body = (
      <div class="stack duo-cover">
        <PetStill pet={pets[phase.side]} />
        <h3>{passText(name)}</h3>
        <PixelButton
          onClick={() => {
            sfx.play('tap');
            setPhase({ step: 'pick', side: phase.side });
          }}
        >
          {imPlayerText(name)}
        </PixelButton>
      </div>
    );
  } else if (phase.step === 'won') {
    const w = duoWinner(d);
    const isFinal = m.round === t.rounds.length - 1;
    body = (
      <div class="stack duo-won">
        <PetStill pet={pets[w]} />
        <div role="status">
          <h3>{winsText(names[w])}</h3>
        </div>
        <p>
          {scoreX} – {scoreY}
        </p>
        <PixelButton onClick={next}>{isFinal ? 'See the champion' : 'Next match'}</PixelButton>
      </div>
    );
  } else if (phase.step === 'pick') {
    const side = phase.side;
    const round = turnOf(d)!.round;
    body = (
      <div class="stack">
        <h3>Round {round} of 3</h3>
        <p class="live-score" aria-label={`Score ${scoreX} to ${scoreY}`}>
          {scoreX} – {scoreY}
        </p>
        <p class="live-tell">{pickPrompt(names[side], names[1 - side]!)}</p>
        <MovePicker key={`${round}-${side}`} onDone={(move) => picked(side, move)} />
      </div>
    );
  }

  return (
    <section class="panel notch stack live-spar" aria-label={vsText(names[0], names[1])}>
      <div class="live-row">
        <div class="live-pet">
          <PetStill pet={pets[0]} />
          <strong>{names[0]}</strong>
        </div>
        <p class="live-score">vs</p>
        <div class="live-pet">
          <PetStill pet={pets[1]} />
          <strong>{names[1]}</strong>
        </div>
      </div>
      {body}
    </section>
  );
}
