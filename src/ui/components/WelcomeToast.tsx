import { useEffect } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { welcomeToast } from '../state';

const TOAST_MS = 6000;

/** Shows the "Welcome back" line the pet sitter's hand-back leaves in `welcomeToast`, in the shared toast stack. */
export function WelcomeToast() {
  const toast = welcomeToast.value;
  const id = toast?.id;
  useEffect(() => {
    if (id === undefined) return;
    sfx.play('love');
    const timer = setTimeout(() => (welcomeToast.value = null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div role="status">
      {toast && (
        <p key={toast.id} class="toast notch">
          {toast.text}
        </p>
      )}
    </div>
  );
}
