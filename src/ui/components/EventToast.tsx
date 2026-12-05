import { createPortal } from 'preact/compat';
import type { ComponentChildren } from 'preact';

export const TOAST_STACK_ID = 'toast-stack';

/**
 * A screen's own toast (coop events, a Meadow error). It goes into the one toast stack App renders, below the Bond
 * and goal toasts, so they never overlap; without a stack (a screen on its own) it stays where it is rendered.
 */
export function EventToast({ role, children }: { role: 'status' | 'alert'; children: ComponentChildren }) {
  const toast = (
    <p class="toast notch" role={role}>
      {children}
    </p>
  );
  const stack = typeof document === 'undefined' ? null : document.getElementById(TOAST_STACK_ID);
  return stack ? createPortal(toast, stack) : toast;
}
