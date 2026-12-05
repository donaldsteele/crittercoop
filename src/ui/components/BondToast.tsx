import { useEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { bondToast } from '../state';

const TOAST_MS = 5000;

/** Shows the toast an op left in `bondToast` when a pet reached a new Bond step, on any screen, then clears it. */
export function BondToast() {
  const message = bondToast.value;
  useEffect(() => {
    if (!message) return;
    sfx.play('love');
    const timer = setTimeout(() => (bondToast.value = null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message]);
  return message ? (
    <p class="toast notch" role="status">
      {message}
    </p>
  ) : null;
}
