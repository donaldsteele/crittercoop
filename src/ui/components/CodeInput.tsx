import { useRef, useState } from 'preact/hooks';
import { PixelButton } from './PixelButton';
import { QrScanner } from './QrScanner';

const NO_CAMERA = 'Camera not available. Paste the link instead.';

interface Props {
  /** Called with the scanned or pasted text, as it is. */
  onCode: (text: string) => void;
  /** The button that opens the camera. */
  scanLabel?: string;
  /** The button under the paste box. */
  submitLabel?: string;
  /** The paste box's id (one per page). */
  pasteId?: string;
}

/** Scan a code with the in-app camera, or paste a link; hands the scanned or pasted text on. */
export function CodeInput({ onCode, scanLabel = 'Scan friend', submitLabel = 'Spar from link', pasteId = 'spar-paste' }: Props) {
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <section class="panel notch stack">
        {scanning ? (
          <>
            <QrScanner
              onResult={(raw) => {
                setScanning(false);
                onCode(raw);
              }}
              onUnavailable={() => {
                setScanning(false);
                setNote(NO_CAMERA);
                pasteRef.current?.focus();
              }}
            />
            <PixelButton variant="plain" onClick={() => setScanning(false)}>
              Stop
            </PixelButton>
          </>
        ) : (
          <PixelButton
            onClick={() => {
              setNote(null);
              setScanning(true);
            }}
          >
            {scanLabel}
          </PixelButton>
        )}
        {note && <p role="status">{note}</p>}
      </section>
      <form
        class="panel notch stack"
        onSubmit={(e) => {
          e.preventDefault();
          onCode(text);
        }}
      >
        <label class="field" for={pasteId}>
          Paste link
        </label>
        <textarea
          id={pasteId}
          ref={pasteRef}
          class="pixel-input notch"
          rows={3}
          value={text}
          autocomplete="off"
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <PixelButton type="submit" disabled={text.trim() === ''}>
          {submitLabel}
        </PixelButton>
      </form>
    </>
  );
}
