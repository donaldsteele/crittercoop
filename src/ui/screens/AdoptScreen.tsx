import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { extractLink } from '../../core/sharecode';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrScanner } from '../components/QrScanner';
import { SparCodeNotice } from '../components/sparParts';
import { navigate } from '../router';

const NO_CAMERA = 'Camera not available. Paste the link instead.';
const NOT_A_LINK = "That doesn't look like a Critter Coop link.";

/** Adopt a friend's pet: scan their QR code or paste their link. */
export function AdoptScreen() {
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [sparCode, setSparCode] = useState<string | null>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);

  const go = (raw: string): boolean => {
    const link = extractLink(raw);
    if (!link) return false;
    if (link.route === 'spar') {
      sfx.play('error');
      setSparCode(link.code);
      return true;
    }
    if (link.route === 'gift' || link.route === 'team') {
      sfx.play('tap');
      navigate(`#/${link.route}/${link.code}`);
      return true;
    }
    sfx.play('tap');
    // A trophy link opens the trophy; a join link stays on adopt, which says it's a Game night code.
    navigate(link.route === 'trophy' ? `#/trophy/${link.code}` : `#/adopt/${link.code}`);
    return true;
  };
  const scanned = (raw: string): void => {
    setScanning(false);
    if (!go(raw)) {
      sfx.play('error');
      setMessage(NOT_A_LINK);
    }
  };
  const noCamera = (): void => {
    setScanning(false);
    setMessage(NO_CAMERA);
    pasteRef.current?.focus();
  };
  const paste = (e: Event): void => {
    e.preventDefault();
    if (!go(text)) {
      sfx.play('error');
      setMessage(NOT_A_LINK);
    }
  };

  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Adopt</h2>
      </header>
      <section class="panel notch stack">
        {scanning ? (
          <>
            <QrScanner onResult={scanned} onUnavailable={noCamera} />
            <PixelButton variant="plain" onClick={() => setScanning(false)}>
              Stop
            </PixelButton>
          </>
        ) : (
          <PixelButton
            onClick={() => {
              setMessage(null);
              setSparCode(null);
              setScanning(true);
            }}
          >
            Scan
          </PixelButton>
        )}
      </section>
      <form class="panel notch stack" onSubmit={paste}>
        <label class="field" for="paste-link">
          Paste link
        </label>
        <textarea
          id="paste-link"
          ref={pasteRef}
          class="pixel-input notch"
          rows={3}
          value={text}
          autocomplete="off"
          onInput={(e) => {
            setText(e.currentTarget.value);
            setMessage(null);
            setSparCode(null);
          }}
        />
        <PixelButton type="submit" disabled={text.trim() === ''}>
          Adopt from link
        </PixelButton>
      </form>
      {message && <p role="status">{message}</p>}
      {sparCode && <SparCodeNotice code={sparCode} />}
      <NavBar current="adopt" />
    </main>
  );
}
