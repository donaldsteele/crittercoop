import { useEffect, useState } from 'preact/hooks';
import type { View } from '../../world/grid';

const FALLBACK: View = { w: 360, h: 640 };

function read(): View {
  const w = typeof window === 'undefined' ? 0 : Math.floor(window.innerWidth);
  const h = typeof window === 'undefined' ? 0 : Math.floor(window.innerHeight);
  return w > 0 && h > 0 ? { w, h } : FALLBACK;
}

/** The window's size in CSS px (1 canvas px each), following resizes; 360 × 640 when the window reports 0. */
export function useViewSize(): View {
  const [size, setSize] = useState(read);
  useEffect(() => {
    const resize = (): void => {
      const next = read();
      setSize((cur) => (cur.w === next.w && cur.h === next.h ? cur : next));
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  return size;
}
