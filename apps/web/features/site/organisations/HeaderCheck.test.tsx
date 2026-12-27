import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { HeaderCheck } from './HeaderCheck';

afterEach(() => vi.unstubAllGlobals());

const places = () => [...document.querySelectorAll('dd')];

it('shows a wait only while the answers are on their way', async () => {
  let answer = (_: Response) => {};
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
  );
  render(<HeaderCheck />);
  expect(places().length).toBeGreaterThan(1);
  for (const place of places()) {
    expect(place).toHaveAttribute('data-empty');
    expect(place).not.toHaveAttribute('data-waiting');
  }

  fireEvent.click(screen.getByRole('button', { name: 'Run this check now' }));
  for (const place of places()) expect(place).toHaveAttribute('data-waiting');

  await act(async () => answer(new Response(null)));
  await act(async () => answer(new Response(null)));
  for (const place of places()) {
    expect(place).not.toHaveAttribute('data-empty');
    expect(place).not.toHaveAttribute('data-waiting');
  }
});
