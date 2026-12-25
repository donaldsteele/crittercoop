import type { ComponentChildren } from 'preact';
import { useId, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { titleOf } from '../../core/achievements';
import type { CoopState } from '../../core/types';
import { TUNING } from '../../data';
import { BACKPACK_LINKS, DIARIES, PANTRY, SPARRING, petsText } from '../backpackText';
import { InstallCard } from '../components/InstallCard';
import { tabTap } from '../components/NavBar';
import { Cookbook, KitchenBests, KitchenStash, TreatsOnHand } from '../components/Pantry';
import { PixelButton } from '../components/PixelButton';
import { SoundToggle } from '../components/SoundToggle';
import { showTab } from '../router';
import { now } from '../state';
import { BACKPACK, PETS, PLACES } from '../worldText';
import { WorldPanelFrame } from './WorldPanels';
import { panel } from './worldState';

const LINK_CLASS = 'pixel-btn notch plain';

/** A button that shows or hides what it controls. */
function Disclosure({ label, children }: { label: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div class="backpack-part">
      <PixelButton
        variant="plain"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          sfx.play('tap');
          setOpen(!open);
        }}
      >
        {label}
      </PixelButton>
      {open && (
        <div id={id} class="backpack-open stack">
          {children}
        </div>
      )}
    </div>
  );
}

/** A tab-style link: it switches the screen in memory, as the nav bar does. */
const TabLink = ({ hash, children }: { hash: string; children: ComponentChildren }) => (
  <a class={LINK_CLASS} href={hash} onClick={tabTap(hash)}>
    {children}
  </a>
);

/**
 * `#/backpack`: a panel over the yard with what the Coop screen's header held and what the tab bar led to. Closing it
 * returns to the yard in memory.
 */
export function Backpack({ c }: { c: CoopState }) {
  const inCoop = Object.values(c.pets).filter((e) => e.life.place === 'coop');
  const title = titleOf(c);
  const close = (): void => {
    sfx.play('tap');
    showTab('#/');
  };
  const openList = (kind: 'pets' | 'places') => (): void => {
    sfx.play('tap');
    showTab('#/');
    panel.value = { kind };
  };
  return (
    <WorldPanelFrame title={BACKPACK} onClose={close}>
      <div class="backpack stack">
        <div class="backpack-head">
          <div>
            <p class="backpack-name">{c.coopName}</p>
            {title && <p class="coop-title">{title.title}</p>}
            <p class="sub">{petsText(inCoop.length, TUNING.coopSlots)}</p>
          </div>
          <SoundToggle muted={c.settings.muted} />
        </div>
        <InstallCard where="coop" now={now()} />
        <div class="backpack-links">
          <PixelButton variant="plain" onClick={openList('pets')}>
            {PETS}
          </PixelButton>
          <PixelButton variant="plain" onClick={openList('places')}>
            {PLACES}
          </PixelButton>
        </div>
        <div class="backpack-links">
          {BACKPACK_LINKS.map((l) => (
            <TabLink key={l.hash} hash={l.hash}>
              {l.label}
            </TabLink>
          ))}
        </div>
        <Disclosure label={DIARIES}>
          <div class="backpack-links">
            {inCoop.map((e) => (
              <TabLink key={e.pet.id} hash={`#/pet/${e.pet.id}/diary`}>
                {e.pet.name}
              </TabLink>
            ))}
          </div>
        </Disclosure>
        <Disclosure label={SPARRING}>
          <div class="backpack-links">
            {inCoop.map((e) => (
              <TabLink key={e.pet.id} hash={`#/spar/pet/${e.pet.id}`}>
                {e.pet.name}
              </TabLink>
            ))}
          </div>
        </Disclosure>
        <Disclosure label={PANTRY}>
          <KitchenStash c={c} />
          <TreatsOnHand c={c} />
          <KitchenBests c={c} />
          <Cookbook c={c} />
        </Disclosure>
      </div>
    </WorldPanelFrame>
  );
}
