import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { canJoin } from '../../core/gameNightOps';
import { advance } from '../../core/needs';
import { encodeEntryCode } from '../../core/sharecode';
import type { CoopState, Pet, PetId } from '../../core/types';
import { getSpecies } from '../../data';
import { NavBar } from '../components/NavBar';
import { PetStill } from '../components/PetStill';
import { PixelButton } from '../components/PixelButton';
import { QrCode } from '../components/QrCode';
import { CANT_ENTER, JOIN_LINK, SHOW_THE_HOST } from '../gameNightText';
import { joinLink, useCopyLink } from '../sharing';
import { refusalText } from '../sparText';
import { gameEnv, now } from '../state';

type Entry = { pet: Pet; link: string };

function EntryPanel({ entry, onBack }: { entry: Entry; onBack: () => void }) {
  const { ref, status, copy } = useCopyLink<HTMLParagraphElement>(entry.link);
  return (
    <section class="panel notch stack">
      <PetStill pet={entry.pet} size="large" label={entry.pet.name} />
      <h3>{entry.pet.name}</h3>
      <p>
        <strong>{SHOW_THE_HOST}</strong>
      </p>
      <QrCode text={entry.link} label={`Game night entry for ${entry.pet.name}`} />
      <p class="share-link notch" data-testid="entry-link" ref={ref}>
        {entry.link}
      </p>
      <PixelButton variant="plain" onClick={() => void copy()}>
        Copy link
      </PixelButton>
      {status && <p role="status">{status}</p>}
      <PixelButton variant="plain" onClick={onBack}>
        Pick another pet
      </PixelButton>
    </section>
  );
}

/** `#/gamenight/join`: pick a pet and show its entry code for the host to scan. */
export function JoinGameNightScreen({ c }: { c: CoopState }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = now();

  const pick = (petId: PetId): void => {
    const stored = c.pets[petId];
    const ok = canJoin(c, petId, now());
    if (!stored || !ok.ok) {
      sfx.play('error');
      setError(refusalText(stored?.pet.name ?? '', ok.ok ? 'no-pet' : ok.reason));
      return;
    }
    try {
      const pet = advance(stored, now()).pet;
      // A fresh nonce each time, so a new entry is never mistaken for an old one.
      const code = encodeEntryCode({ pet, senderCoopId: c.coopId, senderCoopName: c.coopName, nonce: gameEnv().randomU32() >>> 0 });
      sfx.play('tap');
      setError(null);
      setEntry({ pet, link: joinLink(code) });
    } catch {
      sfx.play('error');
      setError(CANT_ENTER);
    }
  };

  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Game night</h2>
          <p class="sub">Join game night</p>
        </div>
      </header>
      {entry ? (
        <EntryPanel entry={entry} onBack={() => setEntry(null)} />
      ) : (
        <section class="panel notch stack" aria-label="Pick a pet">
          <h3>Pick a pet</h3>
          <ul class="opponents">
            {Object.values(c.pets).map((e) => {
              const ok = canJoin(c, e.pet.id, t);
              return (
                <li key={e.pet.id}>
                  <button type="button" class="opponent notch" disabled={!ok.ok} onClick={() => pick(e.pet.id)}>
                    <strong>{e.pet.name}</strong>
                    <span>{ok.ok ? getSpecies(e.pet.genes.speciesId)?.name ?? '' : refusalText(e.pet.name, ok.reason)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      <a href="#/gamenight">Back to Game night</a>
      <NavBar current="gameNightJoin" />
    </main>
  );
}

/** `#/join/<code>`: an entry link opened on a phone; it is for the host's tournament screen. */
export function JoinLinkScreen() {
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Game night</h2>
        </div>
      </header>
      <section class="panel notch stack">
        <p>{JOIN_LINK}</p>
        <a href="#/gamenight" class="pixel-btn notch primary">
          Open Game night
        </a>
      </section>
      <NavBar current="joinCode" />
    </main>
  );
}
