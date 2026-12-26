import type { ButtonHTMLAttributes } from 'preact';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'plain' };

/** A soft, rounded button (its class names are the pixel game's), at least 44 px tall. */
export function PixelButton({ variant = 'primary', class: cls, type = 'button', ...rest }: Props) {
  return <button type={type} class={`pixel-btn notch ${variant}${cls ? ` ${String(cls)}` : ''}`} {...rest} />;
}
