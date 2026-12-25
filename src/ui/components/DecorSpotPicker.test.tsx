import { cleanup, render } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { DecorIcon } from './DecorSpotPicker';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('a decor icon is drawn at screen sharpness: 12 canvas px shown at 24 CSS px, backed by 24 × the soft density', () => {
  for (const [dpr, backing] of [[1, 24], [2, 48], [3, 48]] as const) {
    vi.stubGlobal('devicePixelRatio', dpr);
    const { container, unmount } = render(<DecorIcon id={3} />);
    const canvas = container.querySelector('canvas.decor-icon') as HTMLCanvasElement;
    expect([canvas.width, canvas.height], `dpr ${dpr}`).toEqual([backing, backing]);
    expect(canvas.classList.contains('soft-canvas')).toBe(true);
    // decorative: the text beside it names the piece
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    unmount();
  }
});
