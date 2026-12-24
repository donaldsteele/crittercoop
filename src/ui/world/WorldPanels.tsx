import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { petStatus } from '../../core/expeditionOps';
import { timeLeft } from '../../core/expedition';
import type { CoopState, PetEntry } from '../../core/types';
import { tileAt } from '../../world/grid';
import { YARD_THINGS, useTileOf } from '../../world/yard';
import { FestivalCard } from '../components/FestivalCard';
import { GoalsCard } from '../components/GoalsCard';
import { PixelButton } from '../components/PixelButton';
import { countdown } from '../screens/Onboarding';
import { now } from '../state';
import { useClock } from '../useClock';
import { CLOSE, NEST, NOTICEBOARD, NO_PETS, PETS, PLACES, basketText } from '../worldText';
import { jumpBeside, panel, petPose, worldReduced, type WorldPanel } from './worldState';

const close = (): void => {
  sfx.play('tap');
  panel.value = null;
};

/**
 * A panel over the yard: a heading and a Close button. Focus moves to the heading on open, and back to whatever had
 * it before (the button that opened it) on close, unless focus has moved on elsewhere meanwhile (a tap on the yard).
 */
export function WorldPanelFrame({ title, onClose = close, children }: { title: string; onClose?: () => void; children?: ComponentChildren }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(typeof document === 'undefined' ? null : document.activeElement);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    heading.current?.focus();
    const from = opener.current;
    const self = section.current;
    return () => {
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected || (self?.contains(active) ?? false);
      if (lost && from instanceof HTMLElement && from !== document.body && from.isConnected) from.focus();
    };
  }, []);
  return (
    <section ref={section} class="panel notch world-panel stack" aria-labelledby={id}>
      <div class="world-panel-head">
        <h3 id={id} ref={heading} tabIndex={-1}>
          {title}
        </h3>
        <PixelButton variant="plain" class="head-btn" onClick={onClose}>
          {CLOSE}
        </PixelButton>
      </div>
      {children}
    </section>
  );
}

const open = (next: WorldPanel): void => {
  sfx.play('tap');
  panel.value = next;
};

/** The Coop's pet chips, in coop order: a home pet's jumps the keeper beside it; an away pet's opens without a jump. */
export function PetsList({ c }: { c: CoopState }) {
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const t = useClock(Math.min(...inCoop.map((e) => e.life.away?.endsAt ?? Infinity)));
  const pick = (e: PetEntry): void => {
    if (!e.life.away) jumpBeside(tileAt(petPose(e, now(), worldReduced(c)).pos));
    open({ kind: 'pet', id: e.pet.id });
  };
  return (
    <WorldPanelFrame title={PETS}>
      {inCoop.length > 0 ? (
        <div class="pet-chips">
          {inCoop.map((e) => {
            const status = petStatus(e);
            if (status === 'ran-away') {
              return (
                <a key={e.pet.id} href={`#/note/${e.pet.id}`} class="pet-chip note-chip notch">
                  {e.pet.name}'s note
                </a>
              );
            }
            return (
              <button key={e.pet.id} type="button" class={`pet-chip notch${e.life.away ? ' away' : ''}`} onClick={() => pick(e)}>
                {e.life.away ? `${e.pet.name} · back in ${countdown(timeLeft(e.life.away, t))}` : e.pet.name}
              </button>
            );
          })}
        </div>
      ) : (
        <p class="hint">{NO_PETS}</p>
      )}
    </WorldPanelFrame>
  );
}

const NEST_THING = YARD_THINGS.find((t) => t.use === 'nest')!;
const BOARD_THING = YARD_THINGS.find((t) => t.use === 'board')!;

/** Beside a thing, in front of it: on its use tile, facing it. */
function jumpTo(thing: typeof NEST_THING): void {
  const use = useTileOf(thing);
  jumpBeside({ tx: use.tx, ty: use.ty - 1 });
}

/** The places in the yard: each jumps the keeper to it and opens its panel. */
export function PlacesList() {
  return (
    <WorldPanelFrame title={PLACES}>
      <div class="world-places">
        <PixelButton variant="plain" onClick={() => { jumpTo(NEST_THING); open({ kind: 'nest' }); }}>
          {NEST}
        </PixelButton>
        <PixelButton variant="plain" onClick={() => { jumpTo(BOARD_THING); open({ kind: 'board' }); }}>
          {NOTICEBOARD}
        </PixelButton>
      </div>
    </WorldPanelFrame>
  );
}

/** The nest: each incubating egg's countdown and the eggs waiting in the basket. */
export function NestPanel({ c }: { c: CoopState }) {
  const incubating = c.eggs.filter((e) => e.incubating);
  const waiting = c.eggs.length - incubating.length;
  const t = useClock(Math.min(...incubating.map((e) => e.hatchAt ?? Infinity)));
  return (
    <WorldPanelFrame title={NEST}>
      {(incubating.length > 0 || waiting > 0) && (
        <div class="egg-status">
          {incubating.map((e) => (
            <p key={e.id}>Egg hatches in {countdown((e.hatchAt ?? t) - t)}</p>
          ))}
          {waiting > 0 && <span class="badge notch">{basketText(waiting)}</span>}
        </div>
      )}
    </WorldPanelFrame>
  );
}

/** The noticeboard: this week's festival and today's goals. */
export function BoardPanel({ c }: { c: CoopState }) {
  return (
    <WorldPanelFrame title={NOTICEBOARD}>
      <FestivalCard c={c} now={now()} />
      <GoalsCard c={c} now={now()} />
    </WorldPanelFrame>
  );
}
