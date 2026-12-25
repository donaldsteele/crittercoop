// The yard's gathering spots (v0.20.0): the garden beds, the bushes, the pond, the cooking pot and the toy box.
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { petStatus } from '../../core/expeditionOps';
import { advance } from '../../core/needs';
import type { CoopState, OpResult } from '../../core/types';
import { bedState, pickBed, plantBed, searchSpot, spotReadyAt, waterBed } from '../../core/worldGather';
import { TUNING } from '../../data';
import type { GatherKey } from '../../data';
import { Cookbook, KitchenStash, TreatsOnHand } from '../components/Pantry';
import { PixelButton } from '../components/PixelButton';
import { kitchenExit } from '../kitchenReturn';
import { foundText } from '../kitchenText';
import { navigate } from '../router';
import { now, runOp } from '../state';
import { useClock } from '../useClock';
import {
  BED_DRY, BED_EMPTY, BED_RIPE, BUSH, BUSH_READY, GARDEN_BED, NO_PETS, PICK, PLANT, PLAY_BERRY_PATCH, PLAY_FORAGE,
  PLAY_POND, POND, POND_IDLE, POT, SEARCH, TOY_BOX, TOY_BOX_HINT, TOY_BOX_NAPPING, WATER, bedGrowingText, bushBareText,
} from '../worldText';
import { WorldPanelFrame } from './WorldPanels';

type SpotOp = (c: CoopState, slot: number, now: number) => OpResult<{ found?: Record<number, number> }>;
type Action = { label: string; op: SpotOp };

/** Opens a spot's scored game; leaving it comes back to the yard, this panel still open. */
const play = (game: GatherKey): void => {
  sfx.play('tap');
  kitchenExit.value = '#/';
  navigate(`#/kitchen/${game}`);
};

/**
 * A spot's line, its one action and its result: the action runs `op` on `slot`. A find is said in the status line
 * (always rendered, so it is announced) with 'win'; a refusal plays 'error'. When the action button goes (the bed is
 * now growing, the bush bare), focus moves to the line saying so.
 */
function Spot({ title, line, action, slot, game, playLabel }: {
  title: string; line: string; action?: Action; slot: number; game: GatherKey; playLabel: string;
}) {
  const [result, setResult] = useState('');
  const lineRef = useRef<HTMLParagraphElement>(null);
  const [acted, setActed] = useState(0);
  useEffect(() => {
    if (acted === 0) return;
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) lineRef.current?.focus();
  }, [acted]);
  const run = async (op: SpotOp): Promise<void> => {
    const r = await runOp((s, env) => op(s, slot, env.now()));
    if (!r.ok) {
      sfx.play('error');
      return;
    }
    if (r.found) {
      sfx.play('win');
      setResult(foundText(r.found));
    } else {
      sfx.play('tap');
      setResult('');
    }
    setActed((n) => n + 1);
  };
  return (
    <WorldPanelFrame title={title}>
      <p ref={lineRef} tabIndex={-1}>
        {line}
      </p>
      <div class="actions">
        {action && <PixelButton onClick={() => void run(action.op)}>{action.label}</PixelButton>}
        <PixelButton variant="plain" onClick={() => play(game)}>
          {playLabel}
        </PixelButton>
      </div>
      <Result text={result} />
    </WorldPanelFrame>
  );
}

/** A panel's result line: always rendered (hidden while empty), so filling it in is announced. */
function Result({ text }: { text: string }) {
  return (
    <p class={text ? 'hint' : 'visually-hidden'} role="status" aria-live="polite">
      {text}
    </p>
  );
}

/** A garden bed: Plant berries, Water, the wait while it grows, then Pick. */
export function BedPanel({ c, slot }: { c: CoopState; slot: number }) {
  const due = bedState(c, slot, now());
  const t = Math.max(useClock(due.kind === 'growing' ? due.ripeAt : Infinity), now());
  const bed = bedState(c, slot, t);
  const [line, action]: [string, Action | undefined] = bed.kind === 'empty' ? [BED_EMPTY, { label: PLANT, op: plantBed }]
    : bed.kind === 'dry' ? [BED_DRY, { label: WATER, op: waterBed }]
    : bed.kind === 'growing' ? [bedGrowingText(bed.ripeAt - t), undefined]
    : [BED_RIPE, { label: PICK, op: pickBed }];
  return <Spot title={GARDEN_BED} line={line} action={action} slot={slot} game="berry-patch" playLabel={PLAY_BERRY_PATCH} />;
}

/** A bush: Search while it has food, else when it grows back. */
export function BushPanel({ c, slot }: { c: CoopState; slot: number }) {
  const readyAt = spotReadyAt(c, slot);
  const t = Math.max(useClock(readyAt > now() ? readyAt : Infinity), now());
  const ready = readyAt <= t;
  return (
    <Spot
      title={BUSH}
      line={ready ? BUSH_READY : bushBareText(readyAt - t)}
      action={ready ? { label: SEARCH, op: searchSpot } : undefined}
      slot={slot}
      game="forage"
      playLabel={PLAY_FORAGE}
    />
  );
}

/** The pond: fishing comes with the cast (Task 6); for now its line and its scored game. */
export function PondPanel() {
  return (
    <WorldPanelFrame title={POND}>
      <p>{POND_IDLE}</p>
      <div class="actions">
        <PixelButton variant="plain" onClick={() => play('pond')}>
          {PLAY_POND}
        </PixelButton>
      </div>
      <Result text="" />
    </WorldPanelFrame>
  );
}

/** The cooking pot: the Kitchen's pantry. Cook comes back to the yard. */
export function PotPanel({ c }: { c: CoopState }) {
  return (
    <WorldPanelFrame title={POT}>
      <KitchenStash c={c} />
      <Cookbook c={c} exitTo="#/" />
      <TreatsOnHand c={c} />
    </WorldPanelFrame>
  );
}

/** The toy box: a chip per home, awake pet in the yard, each opening its Play screen; with all of them asleep, a nap line. */
export function ToyBoxPanel({ c }: { c: CoopState }) {
  const t = now();
  const home = Object.values(c.pets)
    .filter((e) => e.life.place === 'coop' && petStatus(e) === 'home')
    .slice(0, TUNING.coopSlots);
  const awake = home.filter((e) => !advance(e, t).life.sleeping);
  return (
    <WorldPanelFrame title={TOY_BOX}>
      {awake.length > 0 ? (
        <>
          <p class="hint">{TOY_BOX_HINT}</p>
          <div class="pet-chips">
            {awake.map((e) => (
              <button
                key={e.pet.id}
                type="button"
                class="pet-chip notch"
                onClick={() => {
                  sfx.play('tap');
                  navigate(`#/play/${e.pet.id}`);
                }}
              >
                {e.pet.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p class="hint">{home.length > 0 ? TOY_BOX_NAPPING : NO_PETS}</p>
      )}
    </WorldPanelFrame>
  );
}
