import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { makeShare, makeTeamCode } from '../../core/coop';
import type { ShareKind } from '../../core/sharecode';
import type { CoopState, Pet } from '../../core/types';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrCode } from '../components/QrCode';
import { adoptLink, teamLink, useCopyLink } from '../sharing';
import { runOp } from '../state';
import { HATS_STAY_HOME } from '../hatText';

type PickKind = ShareKind | 'team';
type Made = { kind: PickKind; link: string };

function Choices({ pet, onPick }: { pet: Pet; onPick: (kind: PickKind) => void }) {
  return (
    <div class="stack">
      <button type="button" class="choice notch" onClick={() => onPick('copy')}>
        <strong>Send a copy</strong>
        <span>Your friend gets {pet.name} exactly as they are now</span>
      </button>
      <button type="button" class="choice notch" onClick={() => onPick('egg')}>
        <strong>Send an egg</strong>
        <span>Your friend gets an egg with {pet.name}'s genes</span>
      </button>
      <button type="button" class="choice notch" onClick={() => onPick('team')}>
        <strong>Send a team trip code</strong>
        <span>Your friend's pet takes {pet.name} along on a trip</span>
      </button>
    </div>
  );
}

function ShareLink({ pet, made, onBack }: { pet: Pet; made: Made; onBack: () => void }) {
  const { ref: linkRef, status, copy } = useCopyLink<HTMLParagraphElement>(made.link);
  const what = made.kind === 'egg' ? `an egg from ${pet.name}` : pet.name;
  const text = made.kind === 'team' ? `Take ${pet.name} on a team trip in Critter Coop!` : `Adopt ${what} in Critter Coop!`;
  const share = (): void => {
    navigator.share({ title: 'Critter Coop', text, url: made.link }).catch(() => {});
  };
  return (
    <div class="stack">
      <QrCode text={made.link} label={made.kind === 'team' ? `QR code for a team trip with ${pet.name}` : `QR code for ${what}`} />
      <p class="share-link notch" data-testid="share-link" ref={linkRef}>
        {made.link}
      </p>
      <div class="share-actions">
        <PixelButton onClick={() => void copy()}>Copy link</PixelButton>
        {typeof navigator.share === 'function' && <PixelButton onClick={share}>Share…</PixelButton>}
      </div>
      {status && <p role="status">{status}</p>}
      <PixelButton variant="plain" onClick={onBack}>
        Pick again
      </PixelButton>
    </div>
  );
}

/** Share a pet as an exact copy or as an egg with its genes, by QR code or link. */
export function ShareScreen({ c, id }: { c: CoopState; id: string }) {
  const entry = c.pets[id];
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState(false);
  const pick = async (kind: PickKind): Promise<void> => {
    sfx.play('tap');
    let code = '';
    const r = await runOp((s, env) => {
      try {
        const out = kind === 'team' ? makeTeamCode(s, id, env) : makeShare(s, id, kind, env);
        code = out.code;
        return { ok: true, coop: out.coop };
      } catch {
        return { ok: false, error: 'cannot-share' }; // unknown pet, or a name that can't be encoded
      }
    });
    if (!r.ok) {
      sfx.play('error');
      setError(true);
      return;
    }
    setError(false);
    setMade({ kind, link: kind === 'team' ? teamLink(code) : adoptLink(code) });
  };
  return (
    <main class="screen">
      {entry ? (
        <>
          <header class="screen-head">
            <h2>Share {entry.pet.name}</h2>
          </header>
          {entry.life.ranAwayAt !== undefined ? (
            <p>{entry.pet.name} ran away.</p>
          ) : made ? (
            <ShareLink pet={entry.pet} made={made} onBack={() => setMade(null)} />
          ) : (
            <Choices pet={entry.pet} onPick={(k) => void pick(k)} />
          )}
          {entry.life.hat !== undefined && entry.life.ranAwayAt === undefined && <p class="hint">{HATS_STAY_HOME}</p>}
          {error && <p role="alert">Couldn't make a link for {entry.pet.name}. Try renaming them first.</p>}
          <a href={`#/pet/${id}`}>Back to {entry.pet.name}</a>
        </>
      ) : (
        <>
          <p>That pet isn't here.</p>
          <a href="#/">Back to the coop</a>
        </>
      )}
      <NavBar current="share" />
    </main>
  );
}
