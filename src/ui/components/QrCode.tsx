import QRCode from 'qrcode';
import { useEffect, useRef } from 'preact/hooks';

const MIN_PX = 240;
const MARGIN = 2;

/** A crisp QR code (error correction M, margin 2), drawn at a whole number of pixels per module and at least 240 px wide. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas?.getContext('2d')) return; // no 2D canvas (tests): the link text beside it still works
    const modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules.size + MARGIN * 2;
    const scale = Math.ceil(MIN_PX / modules);
    QRCode.toCanvas(canvas, text, {
      errorCorrectionLevel: 'M',
      margin: MARGIN,
      scale,
      color: { dark: '#2a1d2e', light: '#fff4e0' },
    }).catch((err: unknown) => console.error(err));
    canvas.style.width = `${modules * scale}px`; // CSS caps it at the column width and keeps it square
  }, [text]);
  return <canvas ref={ref} class="qr" role="img" aria-label={label} />;
}
