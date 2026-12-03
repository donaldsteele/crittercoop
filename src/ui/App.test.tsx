import { render, screen } from '@testing-library/preact';
import { test, expect } from 'vitest';
import { App } from './App';

test('renders the game title', () => {
  render(<App />);
  expect(screen.getByText('Critter Coop')).toBeTruthy();
});
