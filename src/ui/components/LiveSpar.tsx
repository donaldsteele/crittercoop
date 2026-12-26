import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { MOVES } from '../../core/sharecode';
import type { Move, SparPayload } from '../../core/sharecode';
import { sideOf } from '../../core/spar';
import type { SparBeat, SparResult } from '../../core/spar';
import { finalMine, liveResult, liveScore, pickMove, readOf, roundBeats, tellFor } from '../../core/sparLive';
import type { LiveSpar as Live } from '../../core/sparLive';
import type { Pet } from '../../core/types';
import { drawPetStill, spriteSize } from '../../render/petRenderer';
import { PET_CANVASES, feetY, petBase } from '../layout';
import { MOVE_NAMES, readText, tellText } from '../sparText';
import { PixelButton } from './PixelButton';
import { PixelCanvas } from './PixelCanvas';
import { SparFight, displayEntry } from './SparFight';
import { MoveIcon } from './sparParts';

// A League or Sparring partner fight played one round at a time. The opponent's plan is never shown or
// handed on before its round is picked: until the third pick this reads only tellFor, readOf, roundBeats
// and liveScore, and the one liveResult call (in `view`) is scrubbed before it reaches SparFight.
// Stages: pick -> play (that round's beats) -> pick ... -> after round 3, `onComplete(finalMine)` once.

type Round = 1 | 2 | 3;
type Stage = 'pick' | 'play' | 'done';

/** The fight so far for SparFight: rounds 1..k from roundBeats, pets and arena from the padded sim, the opponent's plan scrubbed. */
function view(live: Live): { result: SparResult; mySide: 'a' | 'b'; from: number } {
  const k = live.picks.length as Round;
  const full = liveResult(live);
  const mine: SparPayload = { ...live.mine, plan: [live.picks[0] ?? 'guard', live.picks[1] ?? 'guard', live.picks[2] ?? 'guard'] };
  const mySide = sideOf(full, mine);
  const theirSide = mySide === 'a' ? 'b' : 'a';
  const perRound: SparBeat[][] = ([1, 2, 3] as Round[]).slice(0, k).map((r) => roundBeats(live, r));
  const log = perRound.flat();
  const from = log.length - perRound[k - 1]!.length;
  const result: SparResult = {
    ...full,
    [theirSide]: { ...full[theirSide], plan: ['guard', 'guard', 'guard'] },
    rounds: full.rounds.slice(0, k),
    log,
    finale: false,
    winner: mySide,
  };
  return { result, mySide, from };
}

const { w: SW, h: SH } = PET_CANVASES.preview;

/** A pet's still sprite, small. Decorative: its name is written beside it. */
function Still({ pet }: { pet: Pet }) {
  const draw = (ctx: CanvasRenderingContext2D): void => {
    const base = petBase(pet, 'preview');
    const size = spriteSize(pet, base);
    drawPetStill(ctx, displayEntry(pet), Math.round((SW - size) / 2), feetY('preview') - size, base);
  };
  return (
    <span aria-hidden="true" class="still-wrap">
      <PixelCanvas soft width={SW} height={SH} label="" class="live-sprite" draw={draw} />
    </span>
  );
}

interface Props {
  live: Live;
  /** Called once, with all three moves, when round 3 has played. */
  onComplete: (mine: SparPayload) => void;
  /** Called when the player confirms leaving. Nothing has been applied. */
  onLeave: () => void;
}

export function LiveSpar({ live: start, onComplete, onLeave }: Props) {
  const [live, setLive] = useState(start);
  const [stage, setStage] = useState<Stage>('pick');
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');
  // Set at once, so a double tap, a double Skip or a re-render cannot pick or finish twice.
  const stageRef = useRef<Stage>('pick');
  const confirmingRef = useRef(false);
  const held = useRef(false); // a round ended while the leave question was open
  const head = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLElement>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const complete = useRef(onComplete);
  complete.current = onComplete;

  // A Sparring partner can share my pet's name; in this screen only, call it "the other <name>".
  const same = start.mine.pet.name.toLowerCase() === start.theirs.pet.name.toLowerCase();
  const names = { mine: start.mine.pet.name, theirs: same ? `the other ${start.theirs.pet.name}` : start.theirs.pet.name };
  const theirsCap = names.theirs.charAt(0).toUpperCase() + names.theirs.slice(1);
  const picking = stage === 'pick';
  const round = (picking ? live.picks.length + 1 : live.picks.length) as Round;
  const tell = picking ? tellText(theirsCap, tellFor(live, round)) : '';
  const read = picking ? readText(readOf(live)) : '';

  const goto = (s: Stage): void => {
    stageRef.current = s;
    setStage(s);
  };

  // Before each pick: announce the score so far (if any), the tell and the read; keep focus on the heading.
  useEffect(() => {
    if (picking) head.current?.focus();
  }, [picking, round]);

  // Focus follows the screen: to Skip once a move is picked, to the safe choice when asked to leave, back to Leave on cancel.
  const asked = useRef(false);
  useEffect(() => {
    if (stage === 'play') root.current?.querySelector<HTMLElement>('.spar-fight button')?.focus();
  }, [stage, live.picks.length]);
  useEffect(() => {
    if (confirming) root.current?.querySelector<HTMLElement>('[role="alertdialog"] button')?.focus();
    else if (asked.current) root.current?.querySelector<HTMLElement>('[data-leave]')?.focus();
    asked.current = confirming;
  }, [confirming]);

  const pick = (move: Move): void => {
    if (stageRef.current !== 'pick' || confirmingRef.current) return;
    sfx.play('tap');
    setNote('');
    setLive((l) => pickMove(l, move));
    goto('play');
  };

  const advance = (): void => {
    const l = liveRef.current;
    if (l.picks.length >= 3) {
      goto('done');
      complete.current(finalMine(l));
      return;
    }
    const s = liveScore(l);
    // Round k is picked, so its reveal is safe to say.
    const r = l.picks.length as Round;
    const reveal = roundBeats(l, r).find((b) => b.kind === 'reveal');
    const side = sideOf(liveResult(l), { ...l.mine, plan: [l.picks[0] ?? 'guard', l.picks[1] ?? 'guard', l.picks[2] ?? 'guard'] });
    const theirMove = reveal?.moves?.[side === 'a' ? 1 : 0] as Move | undefined;
    const played = theirMove ? ` ${theirsCap} played ${MOVE_NAMES[theirMove]}.` : '';
    setNote(`Round ${r} done.${played} Score ${s.mine} to ${s.theirs}.`);
    goto('pick');
  };

  const roundOver = (): void => {
    if (stageRef.current !== 'play') return;
    if (confirmingRef.current) {
      held.current = true;
      return;
    }
    advance();
  };

  const ask = (open: boolean): void => {
    confirmingRef.current = open;
    setConfirming(open);
    if (!open && held.current) {
      held.current = false;
      advance();
    }
  };

  // Said after mount, so a screen reader announces it (text present at mount is not spoken).
  const message = picking ? `${note} Round ${round} of 3. ${tell} ${read}.`.trim() : '';
  const [said, setSaid] = useState('');
  useEffect(() => {
    setSaid(message);
  }, [message]);

  const score = liveScore(live);
  const showing = useMemo(() => (picking ? null : view(live)), [picking, live.picks.length]);

  return (
    <section ref={root} class="panel notch stack live-spar" aria-label={`${names.mine} spars ${names.theirs}`}>
      <p class="visually-hidden" aria-live="polite">
        {said}
      </p>
      {showing && <SparFight key={live.picks.length} result={showing.result} mySide={showing.mySide} from={showing.from} announce={false} onDone={roundOver} />}
      {picking && (
        <>
          <h3 ref={head} tabIndex={-1}>
            Round {round} of 3
          </h3>
          <div class="live-row">
            <div class="live-pet">
              <Still pet={start.mine.pet} />
              <strong>{names.mine}</strong>
            </div>
            <p class="live-score" aria-label={`Score ${score.mine} to ${score.theirs}`}>
              {score.mine} – {score.theirs}
            </p>
            <div class="live-pet">
              <Still pet={start.theirs.pet} />
              <strong>{names.theirs}</strong>
            </div>
          </div>
          <p class="live-tell">{tell}</p>
          <p class="live-read hint">{read}</p>
          <div class="plan-slots" role="group" aria-label="Your move">
            {MOVES.map((m) => (
              <button key={m} type="button" class="plan-slot notch" disabled={confirming} onClick={() => pick(m)}>
                <MoveIcon move={m} label="" />
                <span class="plan-move">{MOVE_NAMES[m]}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {confirming ? (
        <div class="confirm stack" role="alertdialog" aria-label="Leave the fight">
          <p>Leave the fight? Nothing is saved.</p>
          <div class="actions two">
            <PixelButton onClick={() => ask(false)}>Keep fighting</PixelButton>
            <PixelButton variant="plain" onClick={onLeave}>
              Leave
            </PixelButton>
          </div>
        </div>
      ) : (
        <PixelButton
          variant="plain"
          data-leave
          disabled={stage === 'done' || live.picks.length === 3}
          onClick={() => {
            sfx.play('tap');
            ask(true);
          }}
        >
          Leave fight
        </PixelButton>
      )}
    </section>
  );
}
