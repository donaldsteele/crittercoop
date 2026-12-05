import { useEffect, useRef } from 'preact/hooks';
import { moveScanRegion } from './scanRegion';

interface Props {
  /** Called with the text of the first QR code seen (or, with `continuous`, of every code seen). */
  onResult: (text: string) => void;
  /** Called when there is no camera or permission is denied. */
  onUnavailable: () => void;
  /** Keep scanning after a result, calling onResult for each code; the same text twice in a row is reported once. */
  continuous?: boolean;
}

/** Live camera view that scans for a QR code. qr-scanner is loaded only when this mounts. */
export function QrScanner({ onResult, onUnavailable, continuous = false }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const handlers = useRef({ onResult, onUnavailable });
  handlers.current = { onResult, onUnavailable };

  useEffect(() => {
    let last: string | null = null;
    let stopped = false;
    let destroy: (() => void) | undefined;
    void (async () => {
      try {
        // The one dynamic chunk in production. In a tab left outdated by an update its hashed file may 404; that
        // lands in the catch below (onUnavailable) until the player reloads.
        const { default: Scanner } = await import('qr-scanner');
        if (stopped || !video.current) return;
        if (!(await Scanner.hasCamera())) throw new Error('no camera');
        if (stopped) return;
        const scanner = new Scanner(
          video.current,
          (r) => {
            if (continuous) {
              if (r.data === last) return;
              last = r.data;
            } else {
              scanner.stop();
            }
            handlers.current.onResult(r.data);
          },
          {
            returnDetailedScanResult: true,
            preferredCamera: 'environment',
            maxScansPerSecond: 10,
            // Continuous (the move loop) reads the biggest centred square at 800 px; one-shot keeps qr-scanner's default.
            ...(continuous
              ? { calculateScanRegion: (v: HTMLVideoElement) => moveScanRegion(v.videoWidth, v.videoHeight) }
              : {}),
          },
        );
        destroy = () => scanner.destroy();
        if (stopped) return destroy();
        await scanner.start();
      } catch {
        if (!stopped) handlers.current.onUnavailable();
      }
    })();
    return () => {
      stopped = true;
      destroy?.();
    };
  }, []);

  return <video ref={video} class="scanner notch" muted playsInline aria-label="Camera view" />;
}
