import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ImprovementAttentionModule = typeof import('../components/ImprovementAttention');
type ModuleComponentsSupportTicketQueuePanel =
  typeof import('../components/SupportTicketQueuePanel');
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../components/OperatorCostsPanel', () => ({ default: () => <div /> }));
vi.mock('../components/RoutingHealthPanel', () => ({ default: () => <div /> }));
vi.mock('../components/RouteEconomicsPanel', () => ({ default: () => <div /> }));
vi.mock('../components/ContentTakedownPanel', () => ({
  default: () => <div data-testid="content-takedown-panel" />,
}));
vi.mock('../components/PrivacyRequestsPanel', () => ({
  default: () => <div data-testid="privacy-requests-panel" />,
}));
vi.mock('../components/FreeQuotaAttestationPanel', () => ({
  default: () => <div data-testid="free-quota-panel" />,
}));
vi.mock('../components/UpgradeAccessPanel', () => ({ default: () => <div /> }));
vi.mock('../components/WaitlistPanel', () => ({
  default: () => <div data-testid="waitlist-panel" />,
}));
vi.mock('../components/SecurityOperationsPanel', () => ({ default: () => <div /> }));
vi.mock('../components/ModelRolloutPanel', () => ({ default: () => <div /> }));
vi.mock('../components/ContentReportQueuePanel', () => ({ default: () => <div /> }));
vi.mock('../components/CopyrightNoticeQueuePanel', () => ({ default: () => <div /> }));
vi.mock('../components/ImprovementAttention', async (importOriginal) => ({
  ...(await importOriginal<ImprovementAttentionModule>()),
  default: () => <div data-testid="improvement-attention" />,
}));
vi.mock('../components/ImprovementSummaryPanel', () => ({
  default: () => <div data-testid="improvement-summary" />,
}));
vi.mock('../components/SupportTicketQueuePanel', async (importOriginal) => ({
  ...(await importOriginal<ModuleComponentsSupportTicketQueuePanel>()),
  default: () => <div data-testid="support-desk-entry" />,
}));
vi.mock('../components/AccountLookupPanel', () => ({
  default: () => <div data-testid="account-lookup-panel" />,
}));
vi.mock('../components/FeedbackInboxPanel', () => ({
  default: () => <div data-testid="feedback-inbox-panel" />,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: () => ({}),
}));

import { OperatorDashboardPage } from './OperatorDashboardPage';

type CsrfModule = typeof import('@/lib/client/csrf');

function setHash(hash: string) {
  window.history.replaceState(null, '', `/admin${hash}`);
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as unknown as Response),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  setHash('');
});

/**
 * The admin console lists content takedown and the privacy queues among its
 * controls and links straight at them. Before the tab was addressable, both
 * links landed on the overview tab and the reviewer had to find the control
 * themselves, which is what made the report queue's pointer read as broken.
 */
describe('founder console section addressing', () => {
  it('opens the content takedown tab when the link names it', async () => {
    setHash('#content');
    render(<OperatorDashboardPage />);

    expect(await screen.findByTestId('content-takedown-panel')).toBeTruthy();
  });

  it('opens the support tab, which leads into the support desk, when the link names it', async () => {
    setHash('#support');

    render(<OperatorDashboardPage />);

    expect(await screen.findByTestId('support-desk-entry')).toBeTruthy();
  });

  it('opens the free quota tab when the link names it', async () => {
    setHash('#quota');
    render(<OperatorDashboardPage />);

    expect(await screen.findByTestId('free-quota-panel')).toBeTruthy();
  });

  it('opens the waitlist tab when the link names it', async () => {
    setHash('#waitlist');
    render(<OperatorDashboardPage />);

    expect(await screen.findByTestId('waitlist-panel')).toBeTruthy();
  });

  it('opens the privacy queue tab when the link names it', async () => {
    setHash('#privacy');
    render(<OperatorDashboardPage />);

    expect(await screen.findByTestId('privacy-requests-panel')).toBeTruthy();
  });

  it('falls back to today for an unknown hash instead of a blank view', async () => {
    setHash('#not-a-tab');
    render(<OperatorDashboardPage />);

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Today' }).getAttribute('aria-selected')).toBe('true'),
    );
  });

  it('opens product improvement by its own name, and shows what needs the founder on today only', async () => {
    setHash('#improvement');
    render(<OperatorDashboardPage />);
    expect(await screen.findByTestId('improvement-summary')).toBeTruthy();
    expect(screen.queryByTestId('improvement-attention')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Today' }));
    expect(await screen.findByTestId('improvement-attention')).toBeTruthy();
    expect(screen.queryByTestId('improvement-summary')).toBeNull();
  });

  it('opens the feedback inbox and the account actions by their own names', async () => {
    setHash('#feedback');
    const { unmount } = render(<OperatorDashboardPage />);
    expect(await screen.findByTestId('feedback-inbox-panel')).toBeTruthy();
    unmount();

    setHash('#accounts');
    render(<OperatorDashboardPage />);
    expect(await screen.findByTestId('account-lookup-panel')).toBeTruthy();
  });

  it('sends the old users tab to the account actions', async () => {
    setHash('#users');
    render(<OperatorDashboardPage />);

    expect(await screen.findByTestId('account-lookup-panel')).toBeTruthy();
  });

  it('records the tab in the url so the view can be linked and reloaded', async () => {
    render(<OperatorDashboardPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Safety and trust' }));

    await waitFor(() => expect(window.location.hash).toBe('#safety'));
    expect(screen.getByTestId('privacy-requests-panel')).toBeTruthy();
  });

  it('follows a hash change without a reload, which is what an in-page link does', async () => {
    render(<OperatorDashboardPage />);

    setHash('#content');
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(await screen.findByTestId('content-takedown-panel')).toBeTruthy();
  });
});
