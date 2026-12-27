import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
const account = vi.hoisted(() => ({ user: null, isLoading: false }));
vi.mock('@shared/stores/authentication-store', () => ({
  useAuthStore: () => account,
}));

import { GlobalSearchDialog } from '../GlobalSearchDialog';
import { findShortcutDoc, formatShortcutKeys } from '../../../hooks/use-keyboard-shortcuts';

afterEach(cleanup);

describe('GlobalSearchDialog keyboard shortcut hint', () => {
  it('leaves the keys to the Search row that opens it', () => {
    render(<GlobalSearchDialog open onOpenChange={() => {}} />);

    const keys = formatShortcutKeys(findShortcutDoc('open-search')!, false);
    expect(keys).toEqual(['Ctrl', 'Shift', 'F']);
    for (const key of keys) expect(screen.queryByText(key)).not.toBeInTheDocument();
  });

  it.each([
    [true, 'Searching workspace…'],
    [false, 'Sign in to search your workspace'],
  ])('answers a typed word without an account (account still loading: %s)', (loading, words) => {
    account.isLoading = loading;
    render(<GlobalSearchDialog open onOpenChange={() => {}} />);

    fireEvent.change(screen.getByRole('textbox', { name: /search your workspace/i }), {
      target: { value: 'invoice' },
    });

    expect(loading ? screen.getByLabelText(words) : screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/two letters/)).not.toBeInTheDocument();
    account.isLoading = false;
  });

  it('clears the typed query from the field', () => {
    render(<GlobalSearchDialog open onOpenChange={() => {}} />);
    const input = screen.getByRole('textbox', { name: /search your workspace/i });

    fireEvent.change(input, { target: { value: 'quarterly plan' } });
    expect(input).toHaveValue('quarterly plan');

    fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

    expect(input).toHaveValue('');
  });
});
