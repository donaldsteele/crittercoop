import { useEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { festivalToast } from '../state';

const TOAST_MS = 5000;

/** Shows the toast an op left in `festivalToast` when it finished a festival, on any screen, then clears it. */
export function FestivalToast() {
  const toast = festivalToast.value;
  const id = toast?.id;
  useEffect(() => {
    if (id === undefined) return;
    sfx.play('love');
    const timer = setTimeout(() => (festivalToast.value = null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div role="status">
      {toast && (
        <p key={toast.id} class="toast festival notch">
          {toast.text}
        </p>
      )}
    </div>
  );
}
