import { useEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { titleToast } from '../state';

const TOAST_MS = 5000;

/** Shows the toast an op left in `titleToast` when it earned a title, on any screen, then clears it. */
export function TitleToast() {
  const toast = titleToast.value;
  const id = toast?.id;
  useEffect(() => {
    if (id === undefined) return;
    sfx.play('love');
    const timer = setTimeout(() => (titleToast.value = null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div role="status">
      {toast && (
        <p key={toast.id} class="toast title notch">
          {toast.text}
        </p>
      )}
    </div>
  );
}
