import QRCode from 'qrcode';
import { useEffect, useRef } from 'preact/hooks';

const MIN_PX = 240;
const MARGIN = 2;

/** A crisp QR code (error correction M, margin 2), drawn at a whole number of pixels per module and at least 240 px wide. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules.size + MARGIN * 2;
    const scale = Math.ceil(MIN_PX / modules);
    QRCode.toCanvas(canvas, text, {
      errorCorrectionLevel: 'M',
      margin: MARGIN,
      scale,
      color: { dark: '#2a1d2e', light: '#fff4e0' },
    }).catch(() => {}); // no 2D canvas (tests): the link text below still works
    canvas.style.width = canvas.style.height = `${modules * scale}px`;
  }, [text]);
  return <canvas ref={ref} class="qr" role="img" aria-label={label} />;
}
