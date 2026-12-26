import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SecurityOperationsPanel from './SecurityOperationsPanel';
type ScanModule0 = typeof import('@agiworkforce/ui');
type ScanModule1 = typeof import('../services/admin-security-client');

const mocks = vi.hoisted(() => ({
  getToken: vi.fn(),
  fetchOperations: vi.fn(),
  performAction: vi.fn(),
  withStepUp: vi.fn(async (send: (headers: Record<string, string>) => unknown) => send({})),
}));

type ConfirmRequest = { title: string; description: string; onConfirm: () => unknown };

const confirmStub = vi.hoisted(() => ({
  confirm: vi.fn((_request: ConfirmRequest) => undefined as void),
  dialog: null as React.ReactNode,
}));

function acceptConfirmations(): void {
  confirmStub.confirm.mockImplementation((request: ConfirmRequest) => {
    void request.onConfirm();
  });
}

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  useConfirmAction: () => confirmStub,
}));

vi.mock('@clerk/nextjs', () => ({
  useAuth: () => ({ getToken: mocks.getToken }),
}));

vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: mocks.withStepUp, dialog: null }),
}));

vi.mock('../services/admin-security-client', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    fetchAdminSecurityOperations: mocks.fetchOperations,
    performAdminAccountAction: mocks.performAction,
  };
});

const OPERATIONS = {
  dashboard: {
    metrics: {
      total_events_24h: 17,
      total_events_7d: 40,
      unique_ips_24h: 4,
      unique_users_24h: 6,
      critical_events_24h: 2,
      high_severity_events_24h: 3,
    },
    alerts: [
      {
        alert_name: 'Critical Events Spike',
        triggered: true,
        current_count: 6,
        threshold: 5,
        window_minutes: 60,
        severity: 'critical' as const,
      },
    ],
    recent_critical: [],
    top_ips: [{ ip_address: '203.0.113.7', event_count: 9 }],
  },
  events: [
    {
      id: 'event-1',
      user_id: 'user-target',
      event_type: 'authorization_failed',
      severity: 'high' as const,
      ip_address: '203.0.113.7',
      endpoint: '/api/private',
      created_at: '2026-07-31T12:00:00.000Z',
    },
  ],
};

describe('SecurityOperationsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirmStub.confirm.mockReset();
    acceptConfirmations();
    mocks.getToken.mockResolvedValue('session-token');
    mocks.fetchOperations.mockResolvedValue(OPERATIONS);
    mocks.performAction.mockResolvedValue({
      message: 'User user-target has been suspended',
      account_status: 'suspended',
      complete: true,
      provider_status: 'not_required',
      retry_queued: false,
      action_id: 'action-1',
    });
  });

  it('keeps the target and reason when reactivation is only partly done', async () => {
    const partial = 'User user-target is active here, but the sign-in provider still blocks them.';
    mocks.performAction.mockResolvedValue({
      message: partial,
      account_status: 'active',
      complete: false,
      provider_status: 'failed',
      retry_queued: true,
      action_id: 'action-2',
    });
    render(<SecurityOperationsPanel />);
    await screen.findByText('authorization_failed');

    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'reactivate-user' } });
    fireEvent.change(screen.getByLabelText('Target user ID'), {
      target: { value: 'user-target' },
    });
    fireEvent.change(screen.getByLabelText('Audit reason'), {
      target: { value: 'Appeal upheld' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate account' }));

    expect(await screen.findByText(partial)).toBeInTheDocument();
    expect(screen.getByLabelText('Target user ID')).toHaveValue('user-target');
    expect(screen.getByLabelText('Audit reason')).toHaveValue('Appeal upheld');
  });

  it('renders live metrics, alerts, events, and source IP data', async () => {
    render(<SecurityOperationsPanel />);

    expect(await screen.findByText('authorization_failed')).toBeInTheDocument();
    expect(screen.getByText('Critical Events Spike')).toBeInTheDocument();
    expect(screen.getByText('203.0.113.7')).toBeInTheDocument();
    expect(screen.getByText('17')).toBeInTheDocument();
    expect(mocks.fetchOperations).toHaveBeenCalledWith('session-token');
  });

  it('submits an audited account action and refreshes live state', async () => {
    render(<SecurityOperationsPanel />);
    await screen.findByText('authorization_failed');

    fireEvent.change(screen.getByLabelText('Target user ID'), {
      target: { value: 'user-target' },
    });
    fireEvent.change(screen.getByLabelText('Audit reason'), {
      target: { value: 'Confirmed abuse' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspend account' }));

    await waitFor(() => {
      expect(mocks.performAction).toHaveBeenCalledWith(
        'session-token',
        'suspend-user',
        'user-target',
        'Confirmed abuse',
        mocks.withStepUp,
      );
    });
    expect(await screen.findByText('User user-target has been suspended')).toBeInTheDocument();
    expect(mocks.fetchOperations).toHaveBeenCalledTimes(2);
  });

  it('names the account and the consequence before locking anyone out', async () => {
    render(<SecurityOperationsPanel />);
    await screen.findByText('authorization_failed');

    fireEvent.change(screen.getByLabelText('Target user ID'), {
      target: { value: 'user-target' },
    });
    fireEvent.change(screen.getByLabelText('Audit reason'), {
      target: { value: 'Confirmed abuse' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspend account' }));

    await waitFor(() => expect(confirmStub.confirm).toHaveBeenCalled());
    const options = confirmStub.confirm.mock.lastCall?.[0];
    expect(options?.title).toContain('user-target');
    expect(options?.description).toMatch(/refuses their requests/i);
    expect(options?.description).toMatch(/web plan stops renewing and nothing is refunded/i);
    expect(options?.description).toMatch(/everyone with a seat on it loses the plan/i);
    expect(options?.description).not.toMatch(/signed out/i);
  });

  it('names the seats a ban ends before it asks', async () => {
    render(<SecurityOperationsPanel />);
    await screen.findByText('authorization_failed');
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'ban-user' } });
    fireEvent.change(screen.getByLabelText('Target user ID'), {
      target: { value: 'user-target' },
    });
    fireEvent.change(screen.getByLabelText('Audit reason'), {
      target: { value: 'Confirmed abuse' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ban account' }));

    await waitFor(() => expect(confirmStub.confirm).toHaveBeenCalled());
    expect(confirmStub.confirm.mock.lastCall?.[0]?.description).toMatch(
      /everyone with a seat on it loses the plan/i,
    );
  });

  it('does not suspend anyone when the operator backs out of the confirmation', async () => {
    confirmStub.confirm.mockImplementation(() => undefined);
    render(<SecurityOperationsPanel />);
    await screen.findByText('authorization_failed');

    fireEvent.change(screen.getByLabelText('Target user ID'), {
      target: { value: 'user-target' },
    });
    fireEvent.change(screen.getByLabelText('Audit reason'), {
      target: { value: 'Confirmed abuse' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspend account' }));

    await waitFor(() => expect(confirmStub.confirm).toHaveBeenCalled());
    expect(mocks.performAction).not.toHaveBeenCalled();
  });
});
