import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { decorOwned, yardPlacements } from '../../core/decor';
import { petStatus } from '../../core/expeditionOps';
import { festivalNow } from '../../core/festival';
import { seasonLook } from '../../core/season';
import type { CoopState } from '../../core/types';
import { DECOR, TUNING, YARD_SLOTS, getDecor } from '../../data';
import { DecorSpotPicker, StillToFind } from '../components/DecorSpotPicker';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { Scene } from '../components/Scene';
import { DECORATE_HEAD, DECORATE_HINT, DONE, slotLabel } from '../decorText';
import { navigate } from '../router';
import { now } from '../state';

const noop = (): void => {};

/**
 * Decorating the coop yard (v0.18.0): the yard in edit mode, a button per spot, the pieces that fit the chosen spot,
 * and the pieces still to find. Every change is one `placeDecor`; it is free and touches no pet.
 */
export function DecorateScreen({ c }: { c: CoopState }) {
  const [selected, setSelected] = useState<number | undefined>(undefined);
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const home = inCoop.filter((e) => petStatus(e) === 'home');
  const notes = inCoop.filter((e) => petStatus(e) === 'ran-away');
  const awayCount = inCoop.filter((e) => e.life.away !== undefined).length;
  const t = now();
  const placed = yardPlacements(c);
  const here = (slot: number): number | undefined => placed.find((p) => p.slot === slot)?.decorId;

  const choose = (slot: number): void => {
    sfx.play('tap');
    setSelected(slot);
  };
  const done = (): void => {
    sfx.play('tap');
    navigate('#/');
  };

  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>{DECORATE_HEAD}</h2>
        </div>
      </header>
      <p class="hint">{DECORATE_HINT}</p>
      <div class="panel notch scene-panel">
        <Scene
          pets={home.slice(0, TUNING.coopSlots)}
          eggs={c.eggs.filter((e) => e.incubating)}
          notes={notes}
          awayCount={awayCount}
          festival={festivalNow(c, t).def.key}
          season={seasonLook(c.settings, t)}
          decor={placed}
          edit={{ selected, onSlot: choose }}
          onPet={noop}
          onNote={noop}
        />
      </div>
      <section class="panel notch stack">
        <div class="decor-slots" role="group" aria-label="Spots">
          {YARD_SLOTS.map((_, slot) => {
            const id = here(slot);
            return (
              <PixelButton key={slot} variant="plain" aria-pressed={selected === slot} onClick={() => choose(slot)}>
                {slotLabel(slot, id === undefined ? undefined : getDecor(id)?.name)}
              </PixelButton>
            );
          })}
        </div>
      </section>
      {/* key: a refusal never carries over to another spot. */}
      {(selected !== undefined || DECOR.some((d) => decorOwned(c, d.id) === 0)) && (
        <section class="panel notch stack">
          {selected !== undefined ? <DecorSpotPicker key={selected} c={c} slot={selected} /> : <StillToFind c={c} />}
        </section>
      )}
      <PixelButton onClick={done}>{DONE}</PixelButton>
      <NavBar current="home" />
    </main>
  );
}
