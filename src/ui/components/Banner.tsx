import type { ComponentChildren } from 'preact';

/** A persistent notice across the top of the screen. */
export function Banner({ children }: { children: ComponentChildren }) {
  return (
    <p class="banner notch" role="status">
      {children}
    </p>
  );
}
