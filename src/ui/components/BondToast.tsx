import { useEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { bondToast } from '../state';

const TOAST_MS = 5000;

/**
 * Shows the toast an op left in `bondToast` when a pet reached a new Bond step, on any screen, then clears it. The
 * status region is always mounted so screen readers announce text added to it; each new step-up has its own id, so
 * it restarts the timer even when the words are the same.
 */
export function BondToast() {
  const toast = bondToast.value;
  const id = toast?.id;
  useEffect(() => {
    if (id === undefined) return;
    sfx.play('love');
    const timer = setTimeout(() => (bondToast.value = null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div aria-live="polite">
      {toast && (
        <p key={toast.id} class="toast bond notch">
          {toast.text}
        </p>
      )}
    </div>
  );
}
