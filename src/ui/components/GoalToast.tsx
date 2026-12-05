import { useEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { goalToast } from '../state';

const TOAST_MS = 5000;

/** Shows the toast an op left in `goalToast` when it finished a goal, on any screen, then clears it. */
export function GoalToast() {
  const toast = goalToast.value;
  const id = toast?.id;
  useEffect(() => {
    if (id === undefined) return;
    sfx.play('love');
    const timer = setTimeout(() => (goalToast.value = null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div>
      {toast && (
        <p key={toast.id} class="toast goal notch" role="status">
          {toast.text}
        </p>
      )}
    </div>
  );
}
