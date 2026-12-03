import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { makeShare } from '../../core/coop';
import type { ShareKind } from '../../core/sharecode';
import type { CoopState, Pet } from '../../core/types';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrCode } from '../components/QrCode';
import { adoptLink, copyText } from '../sharing';
import { runOp } from '../state';

type Made = { kind: ShareKind; link: string };

function Choices({ pet, onPick }: { pet: Pet; onPick: (kind: ShareKind) => void }) {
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
    </div>
  );
}

function ShareLink({ pet, made, onBack }: { pet: Pet; made: Made; onBack: () => void }) {
  const linkRef = useRef<HTMLParagraphElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const what = made.kind === 'egg' ? `an egg from ${pet.name}` : pet.name;
  const copy = async (): Promise<void> => {
    const ok = await copyText(made.link, linkRef.current);
    sfx.play(ok ? 'tap' : 'error');
    setStatus(ok ? 'Link copied!' : 'Copy the selected link.');
  };
  const share = (): void => {
    navigator.share({ title: 'Critter Coop', text: `Adopt ${what} in Critter Coop!`, url: made.link }).catch(() => {});
  };
  return (
    <div class="stack">
      <QrCode text={made.link} label={`QR code for ${what}`} />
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
  const pick = async (kind: ShareKind): Promise<void> => {
    sfx.play('tap');
    let code = '';
    const r = await runOp((s, env) => {
      try {
        const out = makeShare(s, id, kind, env);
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
    setMade({ kind, link: adoptLink(code) });
  };
  return (
    <main class="screen">
      {entry ? (
        <>
          <header class="screen-head">
            <h2>Share {entry.pet.name}</h2>
          </header>
          {made ? (
            <ShareLink pet={entry.pet} made={made} onBack={() => setMade(null)} />
          ) : (
            <Choices pet={entry.pet} onPick={(k) => void pick(k)} />
          )}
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
