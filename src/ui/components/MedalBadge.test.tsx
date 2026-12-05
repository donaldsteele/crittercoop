import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { MedalBadge } from './MedalBadge';

afterEach(cleanup);

describe('MedalBadge', () => {
  it('shows a hidden letter inside the named badge, so colour is not the only cue', () => {
    render(<><MedalBadge medal="silver" /><MedalBadge medal="gold" /></>);
    const silver = screen.getByRole('img', { name: 'Silver medal' });
    const gold = screen.getByRole('img', { name: 'Gold medal' });
    expect(silver.textContent).toBe('S');
    expect(gold.textContent).toBe('G');
    expect(silver.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
  });
  it('shows nothing for no medal', () => {
    const { container } = render(<MedalBadge medal="none" />);
    expect(container.textContent).toBe('');
  });
});
