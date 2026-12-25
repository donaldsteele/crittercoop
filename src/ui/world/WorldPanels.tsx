import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { petStatus } from '../../core/expeditionOps';
import { timeLeft } from '../../core/expedition';
import type { CoopState, PetEntry } from '../../core/types';
import { bedState, spotReadyAt, treeReadyAt } from '../../core/worldGather';
import type { AreaKey } from '../../world/area';
import { tileAt } from '../../world/grid';
import { MEADOW_BUSHES, STALL_THING } from '../../world/meadow';
import { TREE_THINGS } from '../../world/orchard';
import { BED_THINGS, BUSH_THINGS, POND_THING, POT_THING, TOYBOX_THING, type WorldThing } from '../../world/yard';
import { FestivalCard } from '../components/FestivalCard';
import { GoalsCard } from '../components/GoalsCard';
import { PixelButton } from '../components/PixelButton';
import { DECORATE } from '../decorText';
import { countdown } from '../screens/Onboarding';
import { now } from '../state';
import { useClock } from '../useClock';
import {
  BUSHES, CLOSE, GARDEN, GO_MEADOW, GO_ORCHARD, GO_YARD, NEST, NEST_EMPTY, NOTICEBOARD, NO_PETS, PETS, PLACES, POND, POT, RESTING, STALL, TOY_BOX, TREES,
  AREA_NAME, basketText,
} from '../worldText';
import { BOARD_THING, NEST_THING, area, goToArea, jumpBesidePet, jumpTo, panel, panelOf, petPose, say, worldReduced, type UseThing, type WorldPanel } from './worldState';

const close = (): void => {
  sfx.play('tap');
  panel.value = null;
};

/** Each open panel's opener, so a panel opened from inside another (Places → Nest) goes back to that one's opener. */
const openers = new WeakMap<Element, Element | null>();

/** The opener of the panel last clicked in: a panel opened from inside it finds its button already gone. */
let clickedIn: Element | null = null;

/**
 * What a panel opened from `active` returns focus to: `active`; inside another panel, that panel's opener; with focus
 * lost (the button that opened it went with its panel), the opener of the panel last clicked in.
 */
function openerFor(active: Element | null): Element | null {
  const host = active?.closest('.world-panel');
  if (host && openers.has(host)) return openers.get(host)!;
  if (!active || active === document.body || !active.isConnected) return clickedIn;
  return active;
}

/**
 * A panel over the yard: a heading and a Close button. Focus moves to the heading on open, and back to whatever had
 * it before (the button that opened it) on close, unless focus has moved on elsewhere meanwhile (a tap on the yard).
 * A panel opened from inside another panel (Places → Nest, a Pets chip) goes back to the button that opened that
 * one (the bar's Places or Pets); with that gone too, to the yard.
 */
export function WorldPanelFrame({ title, onClose = close, children }: { title: string; onClose?: () => void; children?: ComponentChildren }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(typeof document === 'undefined' ? null : openerFor(document.activeElement));
  const section = useRef<HTMLElement | null>(null);
  const keep = (el: HTMLElement | null): void => {
    section.current = el;
    if (el) openers.set(el, opener.current); // at once, not after paint: a panel may open from this one straight away
  };
  useEffect(() => {
    heading.current?.focus();
    const from = opener.current;
    const self = section.current;
    return () => {
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected || (self?.contains(active) ?? false);
      if (!lost) return;
      const back = from instanceof HTMLElement && from !== document.body && from.isConnected
        ? from
        : document.querySelector<HTMLElement>('canvas.world-canvas');
      back?.focus();
    };
  }, []);
  return (
    <section ref={keep} class="panel notch world-panel stack" aria-labelledby={id} onClickCapture={() => (clickedIn = opener.current)}>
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

/**
 * The Coop's pet chips, in coop order: a home pet's jumps the keeper into the Yard beside it; an away pet's opens
 * without a jump. Then the pets resting in the Meadow: each chip jumps the keeper into the Meadow beside it.
 */
export function PetsList({ c }: { c: CoopState }) {
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const resting = Object.values(c.pets).filter((e) => e.life.place === 'meadow');
  const groupId = useId();
  const t = useClock(Math.min(...inCoop.map((e) => e.life.away?.endsAt ?? Infinity)));
  const pick = (e: PetEntry): void => {
    if (e.life.away || jumpBesidePet(tileAt(petPose(e, now(), worldReduced(c)).pos), 'yard')) open({ kind: 'pet', id: e.pet.id });
  };
  const pickResting = (e: PetEntry): void => {
    if (jumpBesidePet(tileAt(petPose(e, now(), worldReduced(c), 'meadow').pos), 'meadow')) open({ kind: 'meadow-pet', id: e.pet.id });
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
      {resting.length > 0 && (
        <div class="stack world-group" role="group" aria-labelledby={groupId}>
          <h4 id={groupId}>{RESTING}</h4>
          <div class="pet-chips">
            {resting.map((e) => (
              <button key={e.pet.id} type="button" class="pet-chip notch" onClick={() => pickResting(e)}>
                {e.pet.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </WorldPanelFrame>
  );
}

const GO_TO: readonly (readonly [AreaKey, string])[] = [['yard', GO_YARD], ['meadow', GO_MEADOW], ['orchard', GO_ORCHARD]];

/**
 * The places in the current area: each jumps the keeper to it and opens its panel. In the Yard, Garden goes to the first
 * ripe bed, else the first dry bed, else the first empty bed, else bed 0, and Bushes to the first bush with food (else
 * bush 0); the Meadow's Bushes likewise among its own, and the Orchard's Fruit trees to the first tree with fruit (else
 * tree 0). The Yard's ends its own places with Decorate, the list of decor spots. Each list ends with the other two
 * areas' Go to buttons, which put the keeper on that area's arrival tile.
 */
export function PlacesList({ c }: { c: CoopState }) {
  const here = area.value;
  const go = (thing: WorldThing): void => {
    if (jumpTo(thing)) open(panelOf(thing as UseThing)); // every place has a use
  };
  const garden = (): WorldThing => {
    const t = now();
    const first = (kind: string) => BED_THINGS.find((b) => bedState(c, b.slot!, t).kind === kind);
    return first('ripe') ?? first('dry') ?? first('empty') ?? BED_THINGS[0]!;
  };
  const bushes = (among: readonly WorldThing[]) => (): WorldThing => {
    const t = now();
    return among.find((b) => spotReadyAt(c, b.slot!) <= t) ?? among[0]!;
  };
  const trees = (): WorldThing => {
    const t = now();
    return TREE_THINGS.find((b) => treeReadyAt(c, b.slot!) <= t) ?? TREE_THINGS[0]!;
  };
  const places: readonly [string, () => WorldThing][] = here === 'yard' ? [
    [NEST, () => NEST_THING],
    [NOTICEBOARD, () => BOARD_THING],
    [GARDEN, garden],
    [POND, () => POND_THING],
    [BUSHES, bushes(BUSH_THINGS)],
    [POT, () => POT_THING],
    [TOY_BOX, () => TOYBOX_THING],
  ] : here === 'meadow' ? [
    [BUSHES, bushes(MEADOW_BUSHES)],
    [STALL, () => STALL_THING],
  ] : [
    [TREES, trees],
  ];
  const goTo = (to: AreaKey): void => {
    sfx.play('tap');
    goToArea(to);
    say(AREA_NAME[to]); // the canvas label's area name, so a screen reader hears where the keeper went
  };
  return (
    <WorldPanelFrame title={PLACES}>
      <div class="world-places">
        {places.map(([name, thing]) => (
          <PixelButton key={name} variant="plain" onClick={() => go(thing())}>
            {name}
          </PixelButton>
        ))}
        {here === 'yard' && (
          <PixelButton variant="plain" onClick={() => open({ kind: 'decorate' })}>
            {DECORATE}
          </PixelButton>
        )}
        {GO_TO.filter(([to]) => to !== here).map(([to, name]) => (
          <PixelButton key={to} variant="plain" onClick={() => goTo(to)}>
            {name}
          </PixelButton>
        ))}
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
      {incubating.length > 0 || waiting > 0 ? (
        <div class="egg-status">
          {incubating.map((e) => (
            <p key={e.id}>Egg hatches in {countdown((e.hatchAt ?? t) - t)}</p>
          ))}
          {waiting > 0 && <span class="badge notch">{basketText(waiting)}</span>}
        </div>
      ) : (
        <p class="hint">{NEST_EMPTY}</p>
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
