export type Role = 'outline' | 'main' | 'light' | 'accent' | 'eye' | 'shine' | 'pattern' | 'extra';

/** Index + 1 = sprite role index (0 = transparent). */
export const ROLE_ORDER: readonly Role[] = ['outline', 'main', 'light', 'accent', 'eye', 'shine', 'pattern', 'extra'];

/** Key colours used in source sprite art to mark each role. */
export const ROLE_KEY_RGB: Record<Role, readonly [number, number, number]> = {
  outline: [0x00, 0x00, 0x00],
  main: [0xff, 0x00, 0x00],
  light: [0x00, 0xff, 0x00],
  accent: [0x00, 0x00, 0xff],
  eye: [0xff, 0xff, 0x00],
  shine: [0xff, 0xff, 0xff],
  pattern: [0xff, 0x00, 0xff],
  extra: [0x00, 0xff, 0xff],
};
