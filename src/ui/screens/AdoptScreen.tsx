import { useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { extractCode } from '../../core/sharecode';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { QrScanner } from '../components/QrScanner';
import { navigate } from '../router';

const NO_CAMERA = 'Camera not available. Paste the link instead.';
const NOT_A_LINK = "That doesn't look like a Critter Coop link.";

/** Adopt a friend's pet: scan their QR code or paste their link. */
export function AdoptScreen() {
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);

  const go = (raw: string): boolean => {
    const code = extractCode(raw);
    if (!code) return false;
    sfx.play('tap');
    navigate(`#/adopt/${code}`);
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
          }}
        />
        <PixelButton type="submit" disabled={text.trim() === ''}>
          Adopt from link
        </PixelButton>
      </form>
      {message && <p role="status">{message}</p>}
      <NavBar current="adopt" />
    </main>
  );
}
