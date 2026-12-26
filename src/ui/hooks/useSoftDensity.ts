import { useEffect, useState } from 'preact/hooks';
import { softDensity } from '../../render/soft/softKit';

/**
 * The soft art's density on this screen (softDensity), kept current: when the device pixel ratio changes (the window
 * moved to another screen, the page zoomed) the component renders again at the new density. It listens with a
 * resolution media query for the ratio it saw, and listens again at the new ratio after each change.
 */
export function useSoftDensity(enabled = true): number {
  const [density, setDensity] = useState(softDensity);
  useEffect(() => {
    if (!enabled || typeof matchMedia !== 'function') return;
    let mq: MediaQueryList | undefined;
    const unlisten = (): void => {
      if (!mq) return;
      if (mq.removeEventListener) mq.removeEventListener('change', changed);
      else mq.removeListener?.(changed);
      mq = undefined;
    };
    const listen = (): void => {
      unlisten();
      mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      if (mq.addEventListener) mq.addEventListener('change', changed);
      else mq.addListener?.(changed); // older Safari
    };
    function changed(): void {
      setDensity(softDensity());
      listen();
    }
    listen();
    return unlisten;
  }, [enabled]);
  return density;
}
