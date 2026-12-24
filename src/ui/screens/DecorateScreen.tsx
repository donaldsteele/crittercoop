import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { decorOwned, ownedDecor, yardPlacements } from '../../core/decor';
import { placeDecor } from '../../core/decorOps';
import { petStatus } from '../../core/expeditionOps';
import { festivalNow } from '../../core/festival';
import { seasonLook } from '../../core/season';
import type { CoopState, OpResult } from '../../core/types';
import { DECOR, TUNING, YARD_SLOTS, getDecor } from '../../data';
import type { DecorSpot } from '../../data';
import { drawDecor } from '../../render/decorArt';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { Scene } from '../components/Scene';
import {
  DECORATE_HEAD, DECORATE_HINT, DONE, NONE_FITS, REMOVE, STILL_TO_FIND, leftText, pickHead, refusalText, slotLabel, sourceText,
} from '../decorText';
import { navigate } from '../router';
import { now, runOp } from '../state';

const noop = (): void => {};

/** A piece's picture, 12 blocks square; decorative, as the text beside it names the piece. */
const DecorIcon = ({ id }: { id: number }) => (
  <PixelCanvas width={12} height={12} label="" class="decor-icon" draw={(ctx) => drawDecor(ctx, id, 0, 0, 1)} />
);

/**
 * Decorating the coop yard (v0.18.0): the yard in edit mode, a button per spot, the pieces that fit the chosen spot,
 * and the pieces still to find. Every change is one `placeDecor`; it is free and touches no pet.
 */
export function DecorateScreen({ c }: { c: CoopState }) {
  const [selected, setSelected] = useState<number | undefined>(undefined);
  /** Why the last placement was refused; cleared by the next thing that works. */
  const [note, setNote] = useState('');
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const home = inCoop.filter((e) => petStatus(e) === 'home');
  const notes = inCoop.filter((e) => petStatus(e) === 'ran-away');
  const awayCount = inCoop.filter((e) => e.life.away !== undefined).length;
  const t = now();
  const placed = yardPlacements(c);
  const here = (slot: number): number | undefined => placed.find((p) => p.slot === slot)?.decorId;
  const fits = selected === undefined ? [] : ownedDecor(c).filter((o) => o.def.spot === YARD_SLOTS[selected]);
  const current = selected === undefined ? undefined : here(selected);
  const toFind = DECOR.filter((d) => decorOwned(c, d.id) === 0);

  const choose = (slot: number): void => {
    sfx.play('tap');
    setSelected(slot);
    setNote('');
  };
  const run = async (op: (cur: CoopState) => OpResult, spot?: DecorSpot): Promise<void> => {
    sfx.play('tap');
    const r = await runOp(op);
    if (r.ok) {
      setNote('');
      return;
    }
    sfx.play('error');
    setNote(refusalText(r.error, spot));
  };
  const put = (slot: number, id: number | null): void => {
    void run((cur) => placeDecor(cur, slot, id, now()), id === null ? undefined : getDecor(id)?.spot);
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
      {selected !== undefined && (
        <section class="panel notch stack" aria-labelledby="decor-pick-head">
          <h3 id="decor-pick-head">{pickHead(selected)}</h3>
          {fits.length > 0 ? (
            <div class="decor-pick" role="group" aria-label={pickHead(selected)}>
              {fits.map(({ def, left }) => (
                <PixelButton
                  key={def.id}
                  variant="plain"
                  aria-pressed={current === def.id}
                  disabled={left === 0 && current !== def.id}
                  onClick={() => put(selected, def.id)}
                >
                  <DecorIcon id={def.id} />
                  {leftText(def.name, left)}
                </PixelButton>
              ))}
            </div>
          ) : (
            <p class="hint">{NONE_FITS}</p>
          )}
          <p role="status" class="hint">{note}</p>
          {current !== undefined && (
            <PixelButton variant="plain" onClick={() => put(selected, null)}>
              {REMOVE}
            </PixelButton>
          )}
        </section>
      )}
      {toFind.length > 0 && (
        <section class="panel notch stack">
          <h3 id="decor-find-head">{STILL_TO_FIND}</h3>
          <ul class="decor-find" aria-labelledby="decor-find-head">
            {toFind.map((d) => (
              <li key={d.id}>
                <strong>{d.name}</strong>
                <span class="hint">{sourceText(d)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PixelButton onClick={done}>{DONE}</PixelButton>
      <NavBar current="home" />
    </main>
  );
}
