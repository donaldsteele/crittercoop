import type { ComponentChildren } from 'preact';

/**
 * A persistent notice across the top of the screen. `quiet` drops the status role, for a banner whose news is
 * announced by an always-mounted live region instead.
 */
export function Banner({ children, quiet = false }: { children: ComponentChildren; quiet?: boolean }) {
  return (
    <p class="banner notch" role={quiet ? undefined : 'status'}>
      {children}
    </p>
  );
}
