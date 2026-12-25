import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GlobalSearchDialog } from './GlobalSearchDialog';

const search = vi.hoisted(() => vi.fn());

vi.mock('@/features/chat/services/global-search-service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  globalSearchService: {
    search: (...args: unknown[]) => search(...args),
    getRecentSearches: async () => [],
    getPopularSearches: async () => [],
    clearSearchHistory: async () => 0,
  },
}));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAuthStore: () => ({ user: { id: 'user-search' } }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const EMPTY = {
  results: [],
  stats: {
    totalResults: 0,
    sessionMatches: 0,
    messageMatches: 0,
    projectMatches: 0,
    fileMatches: 0,
    documentMatches: 0,
    searchTime: 0,
  },
};

describe('GlobalSearchDialog before it has searched', () => {
  beforeEach(() => {
    search.mockReset().mockResolvedValue(EMPTY);
  });

  it('says nothing was found only after a search answered', async () => {
    render(<GlobalSearchDialog open onOpenChange={vi.fn()} />);
    const field = screen.getByRole('textbox', { name: 'Search your workspace' });

    fireEvent.change(field, { target: { value: 'lantern' } });

    expect(screen.queryByText('No results found')).toBeNull();
    expect(await screen.findByText('No results found')).toBeInTheDocument();
    expect(search).toHaveBeenCalled();
  });

  it('does not claim one unsearched letter found nothing', () => {
    render(<GlobalSearchDialog open onOpenChange={vi.fn()} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Search your workspace' }), {
      target: { value: 'a' },
    });

    expect(screen.queryByText('No results found')).toBeNull();
    expect(search).not.toHaveBeenCalled();
  });
});
