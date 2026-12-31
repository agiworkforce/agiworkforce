import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const hookState = {
  usage: null as unknown,
  loading: false,
  error: null as string | null,
  lastUpdatedAt: null as Date | null,
  stale: false,
  refresh: vi.fn(),
};
vi.mock('@/lib/hooks/useManagedUsageSummary', () => ({
  useManagedUsageSummary: () => hookState,
}));
vi.mock('@shared/stores/web-auth-store', () => ({
  // The component selects, so the mock has to honour the selector.
  useBillingStore: (selector: (s: unknown) => unknown) =>
    selector({ subscription: { tier: 'premium' } }),
}));

import { UsageSection } from '../UsageSection';

beforeEach(() => {
  hookState.usage = null;
  hookState.loading = false;
  hookState.error = null;
  hookState.refresh.mockReset();
});

/**
 * Loading, failed and known are three different things, and the plan is unknown until the usage
 * that names it is read: neither a meter nor one plan's layout may show before that.
 */
describe('the usage page before the server figure is read', () => {
  function showsNoPlan() {
    expect(screen.queryByText(/% (left|used)/i)).toBeNull();
    expect(screen.queryByText('Unavailable')).toBeNull();
    expect(screen.queryByText('Plan usage limits')).toBeNull();
    expect(screen.queryByText('Upgrade for more models and features')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Billing history' })).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  }

  it.each([
    ['before the first read starts', false],
    ['while it runs', true],
  ])('says it is loading %s, and claims neither a failure nor a plan', (_when, loading) => {
    hookState.loading = loading;
    render(<UsageSection />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading your usage');
    expect(screen.queryByRole('alert')).toBeNull();
    showsNoPlan();
  });

  it('says it failed, claims no allowance and no plan, and tries again when asked', () => {
    hookState.error = "Couldn't load usage. Try again.";
    render(<UsageSection />);

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load usage. Try again.");
    showsNoPlan();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(hookState.refresh).toHaveBeenCalledTimes(1);
  });

  it('reads as loading again, not as failed, while it tries once more', () => {
    hookState.error = "Couldn't load usage. Try again.";
    hookState.loading = true;
    render(<UsageSection />);

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
