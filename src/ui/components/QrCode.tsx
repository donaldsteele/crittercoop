import QRCode from 'qrcode';
import { useEffect, useRef } from 'preact/hooks';

const MIN_PX = 240;
const MARGIN = 2;

/** A crisp QR code (error correction M unless `level` says otherwise; `dataFrame` is put on the canvas as data-frame; margin 2, margin 2), drawn at a whole number of pixels per module and at least 240 px wide. */
export function QrCode({ text, label, level = 'M', dataFrame }: { text: string; label: string; level?: 'L' | 'M'; dataFrame?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas?.getContext('2d')) return; // no 2D canvas (tests): the link text beside it still works
    const modules = QRCode.create(text, { errorCorrectionLevel: level }).modules.size + MARGIN * 2;
    const scale = Math.ceil(MIN_PX / modules);
    QRCode.toCanvas(canvas, text, {
      errorCorrectionLevel: level,
      margin: MARGIN,
      scale,
      color: { dark: '#2a1d2e', light: '#fff4e0' },
    }).catch((err: unknown) => console.error(err));
    canvas.style.width = `${modules * scale}px`; // CSS caps it at the column width and keeps it square
  }, [text, level]);
  return <canvas ref={ref} class="qr" role="img" aria-label={label} data-frame={dataFrame} />;
}
