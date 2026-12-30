import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<ClientModule>()),
  useSession: () => ({ getToken: async () => 'session-token' }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
  getCsrfToken: async () => 'csrf',
}));
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: async () => undefined, dialog: null }),
}));

import { OperatorDashboardPage } from '../pages/OperatorDashboardPage';
import RefundOperationsPage from '../pages/RefundOperationsPage';
import WorkspaceDeletionPage from '../pages/WorkspaceDeletionPage';
import BackgroundJobsPanel from './BackgroundJobsPanel';
import ContentReportQueuePanel from './ContentReportQueuePanel';
import FeatureFlagsPanel from './FeatureFlagsPanel';
import FeedbackInboxPanel from './FeedbackInboxPanel';
import PrivacyRequestsPanel from './PrivacyRequestsPanel';
import SecurityOperationsPanel from './SecurityOperationsPanel';

type CsrfModule = typeof import('@/lib/client/csrf');
type ClientModule = typeof import('@/lib/identity/client');

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;
const posted = () => fetchMock.mock.calls.some(([, init]) => init?.method === 'POST');

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/admin');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => json({}, 500));
});

describe('console panels whose read failed', () => {
  it('offers to read the feedback inbox again instead of counting none', async () => {
    render(<FeedbackInboxPanel accounts={null} />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });

  it('offers to read the flags again instead of reading them for good', async () => {
    render(<FeatureFlagsPanel />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('Reading flag definitions…')).not.toBeInTheDocument();
  });

  it('does not call the report queue empty or count it as zero', async () => {
    render(<ContentReportQueuePanel />);
    await screen.findByRole('alert');
    expect(screen.queryByText('No content report is waiting for review.')).not.toBeInTheDocument();
    expect(screen.getAllByText('Unknown')).toHaveLength(4);
  });

  it('does not report no security events and no alerts', async () => {
    render(<SecurityOperationsPanel />);
    await screen.findByRole('alert');
    expect(screen.queryByText('No security events found.')).not.toBeInTheDocument();
    expect(
      screen.queryByText('No alert threshold is currently triggered.'),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('Unknown')).toHaveLength(4);
  });

  it('offers to read today again instead of loading for good', async () => {
    render(<OperatorDashboardPage />);
    // What needs the founder and the numbers are read apart, so each offers its own.
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(2),
    );
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.queryByText('Nothing needs you right now.')).not.toBeInTheDocument();
  });

  it('does not tell an owner they have no workspace', async () => {
    render(<WorkspaceDeletionPage />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(
      screen.queryByText(/You aren['’]t in a workspace\. Choose one from the account menu\./),
    ).not.toBeInTheDocument();
  });

  it('does not say no refund is waiting when the queue could not be read', async () => {
    render(<RefundOperationsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone may be waiting for a refund.',
    );
    expect(screen.queryByText('No refund request is waiting.')).not.toBeInTheDocument();

    fetchMock.mockImplementation(async () => json({ pending: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No refund request is waiting.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not say nothing has given up when the queues could not be read', async () => {
    render(<BackgroundJobsPanel />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('Reading the queues…')).not.toBeInTheDocument();
    expect(
      screen.getByText(/No failed jobs\. One appears here when it runs out of attempts\./),
    ).not.toBeVisible();
  });
});

describe('console actions that ask first', () => {
  it('asks before running a dead job again', async () => {
    fetchMock.mockImplementation(async () =>
      json({
        queues: [],
        dead: [
          {
            id: 'job-1',
            kind: 'account-erasure',
            userId: 'user_1',
            organizationId: null,
            attempts: 5,
            maxAttempts: 5,
            deadLetteredAt: null,
            deadReason: 'gave up',
            lastError: null,
          },
        ],
      }),
    );
    render(<BackgroundJobsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Run again' }));

    expect(screen.getByText('Run this account-erasure job again?')).toBeInTheDocument();
    expect(posted()).toBe(false);
  });

  it('names the address an erasure is about to delete', async () => {
    fetchMock.mockImplementation(async () => json({ requests: [], total: 0 }));
    render(<PrivacyRequestsPanel />);
    fireEvent.change(screen.getByLabelText('Subject email'), {
      target: { value: 'ada@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Reason, recorded on the audit entry'), {
      target: { value: 'asked' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Erase subject' }));

    await waitFor(() =>
      expect(
        screen.getByText('Erase every record held against ada@example.com?'),
      ).toBeInTheDocument(),
    );
  });
});
