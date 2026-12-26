import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { hideoutOf, runawayNote } from '../../core/expedition';
import { petStatus, startSearch } from '../../core/expeditionOps';
import type { CoopState, Pet, PetEntry } from '../../core/types';
import { drawExpeditionIcon } from '../../render/expeditionArt';
import { AwayPanel } from '../components/AwayPanel';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { PixelCanvas } from '../components/PixelCanvas';
import { placeName } from '../questText';
import { navigate } from '../router';
import { runOp } from '../state';

const SEARCH_FAILED = "Couldn't set out just now. Give it another go in a moment.";

/** The note and hideout; a pet with content ids this build doesn't know (a restored or edited save) gets a plain line. */
function safeNote(pet: Pet, ranAwayAt: number): { text: string; placeId: number } {
  try {
    return runawayNote(pet, ranAwayAt);
  } catch {
    return { text: `${pet.name} left a note.`, placeId: hideoutOf(pet, ranAwayAt) };
  }
}

/** The paper note a runaway left, and the button that goes looking at the hideout it names. */
function NoteCard({ entry, ranAwayAt }: { entry: PetEntry; ranAwayAt: number }) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const { pet } = entry;
  const note = safeNote(pet, ranAwayAt);
  const go = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(false);
    const r = await runOp((c, env) => startSearch(c, pet.id, env));
    setBusy(false);
    if (!r.ok) {
      sfx.play('error');
      setError(true);
      return;
    }
    sfx.play('depart');
    navigate('#/');
  };
  return (
    <section class="note-paper notch stack" aria-label={`${pet.name}'s note`}>
      <PixelCanvas soft width={64} height={64} label="A folded note" class="note-icon" draw={(ctx) => drawExpeditionIcon(ctx, 'note', 0, 0, 4)} />
      <p class="note-text">{note.text}</p>
      <PixelButton disabled={busy} onClick={() => void go()}>
        Go looking in {placeName(note.placeId)}
      </PixelButton>
      {error && <p role="alert">{SEARCH_FAILED}</p>}
    </section>
  );
}

function NoteView({ entry }: { entry: PetEntry }) {
  const { pet, life } = entry;
  const status = petStatus(entry);
  if (status === 'ran-away' && life.ranAwayAt !== undefined) return <NoteCard entry={entry} ranAwayAt={life.ranAwayAt} />;
  if ((status === 'searching' || status === 'away') && life.away) return <AwayPanel petId={pet.id} name={pet.name} trip={life.away} />;
  return (
    <>
      <p>{pet.name} is home.</p>
      <a href={`#/pet/${pet.id}`}>See {pet.name}</a>
    </>
  );
}

/** What a runaway left behind: the note, then the search, or a line saying the pet is home after all. */
export function NoteScreen({ c, id }: { c: CoopState; id: string }) {
  const entry = c.pets[id];
  return (
    <main class="screen">
      {entry ? (
        <NoteView entry={entry} />
      ) : (
        <>
          <p>That pet isn't here.</p>
          <a href="#/">Back to the coop</a>
        </>
      )}
      <NavBar current="note" />
    </main>
  );
}
