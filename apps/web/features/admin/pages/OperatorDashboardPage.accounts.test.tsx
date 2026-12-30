import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const stepUp = vi.hoisted(() => ({
  withStepUp:
    vi.fn<
      (
        send: (headers: Record<string, string>) => Promise<Response>,
        resourceId?: string,
      ) => Promise<Response>
    >(),
}));
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: stepUp.withStepUp, dialog: <div data-testid="step-up" /> }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSession: () => ({ getToken: async () => 'session-token' }),
}));

import { StepUpCancelledError } from '@/features/auth/step-up-fetch';
import { BULK_RESET_CONFIRMATION, RESET_ALL_STEP_UP_RESOURCE } from '../lib/operator-actions';
import { creditGrantResource, usageResetResource } from '../lib/step-up-resources';
import { OperatorDashboardPage } from './OperatorDashboardPage';

const USER = {
  id: 'user-1',
  email: 'ada@example.com',
  displayName: 'Ada',
  plan: { tier: 'plus', seat: null },
  planTier: 'plus',
  status: 'active',
  creditsAllocated: 1000,
  creditsUsed: 400,
  createdAt: '2026-11-01T00:00:00.000Z',
};

type Call = [string, RequestInit | undefined];

function calls(): Call[] {
  return (fetch as unknown as { mock: { calls: Call[] } }).mock.calls;
}

function postedActions(): string[] {
  return calls()
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => (JSON.parse(String(init?.body)) as { action: string }).action);
}

function response(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
    clone: () => response(body, ok, status),
  } as Response;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/admin#accounts');
  stepUp.withStepUp.mockReset();
  stepUp.withStepUp.mockImplementation(async (send) => send({ 'x-step-up-token': 'proof' }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const { action } = JSON.parse(String(init.body)) as { action: string };
        if (action === 'preview-reset-all') {
          return response({ affectedUsers: 2, clearedCredits: 10 });
        }
        if (action === 'reset-all-usage') return response({ affectedUsers: 2, clearedCredits: 10 });
        if (action === 'grant-credits') {
          return response({
            granted: true,
            grantId: 'g1',
            credits: 5,
            expiresAt: '2026-12-26T00:00:00.000Z',
          });
        }
        return response({ reset: true, clearedCredits: 400 });
      }
      return response({ users: [USER] });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/admin');
});

async function openRow(): Promise<HTMLElement> {
  render(<OperatorDashboardPage />);
  const cell = await screen.findByText('ada@example.com');
  return cell.closest('tr') as HTMLElement;
}

describe('account actions on the founder console accounts tab', () => {
  it('asks before giving credits, naming the consequence, and writes nothing until confirmed', async () => {
    const row = await openRow();
    fireEvent.click(within(row).getByRole('button', { name: 'Grant credit' }));
    fireEvent.change(screen.getByLabelText('Amount in credits'), { target: { value: '5' } });
    expect(screen.getByLabelText('Reason, recorded on the grant').parentElement).toHaveClass(
      'min-w-44',
    );
    fireEvent.change(screen.getByLabelText('Reason, recorded on the grant'), {
      target: { value: 'Outage' },
    });
    const form = screen.getByLabelText('Amount in credits').closest('form') as HTMLElement;
    fireEvent.click(within(form).getByRole('button', { name: 'Grant credit' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toMatch(/can['’]t be taken back/);
    expect(postedActions()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Give credits' }));
    await waitFor(() => expect(postedActions()).toContain('grant-credits'));
    expect(stepUp.withStepUp.mock.calls[0]?.[1]).toBe(creditGrantResource('user-1', 25000));
  });

  it('puts both buttons of an account in one row that wraps without pushing the second one in', async () => {
    const row = within(await openRow());
    const reset = row.getByRole('button', { name: 'Reset usage' });
    const grant = row.getByRole('button', { name: 'Grant credit' });
    expect(grant.parentElement).toBe(reset.parentElement);
    expect(grant.parentElement).toHaveClass('flex', 'flex-wrap', 'gap-2');
    expect(grant.className).toBe(reset.className);
  });

  it('asks for a proof bound to the account before resetting its usage', async () => {
    const row = await openRow();
    fireEvent.click(within(row).getByRole('button', { name: 'Reset usage' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(postedActions()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset usage' }));
    await waitFor(() => expect(postedActions()).toContain('reset-usage'));
    expect(stepUp.withStepUp.mock.calls[0]?.[1]).toBe(usageResetResource('user-1'));
  });

  it('asks for a proof bound to the whole fleet before clearing everyone', async () => {
    await openRow();
    fireEvent.change(screen.getByPlaceholderText(BULK_RESET_CONFIRMATION), {
      target: { value: BULK_RESET_CONFIRMATION },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reset all usage' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(postedActions()).toEqual(['preview-reset-all']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear usage' }));
    await waitFor(() => expect(postedActions()).toContain('reset-all-usage'));
    expect(stepUp.withStepUp.mock.calls[0]?.[1]).toBe(RESET_ALL_STEP_UP_RESOURCE);
  });

  it('reports nothing wrong when the proof is dismissed', async () => {
    stepUp.withStepUp.mockRejectedValue(new StepUpCancelledError());
    const row = await openRow();
    fireEvent.click(within(row).getByRole('button', { name: 'Reset usage' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset usage' }),
    );
    expect(await screen.findByText(/Nothing was changed/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('answers a press at its row or its form', async () => {
    const row = await openRow();
    fireEvent.click(within(row).getByRole('button', { name: 'Reset usage' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset usage' }),
    );
    const cleared = await screen.findByText(/^Cleared 400 credits/);
    expect(cleared).toHaveAttribute('role', 'status');
    expect(cleared.closest('tr')?.previousElementSibling).toBe(row);

    fireEvent.click(within(row).getByRole('button', { name: 'Grant credit' }));
    const form = screen.getByLabelText('Amount in credits').closest('form') as HTMLElement;
    fireEvent.change(screen.getByLabelText('Amount in credits'), { target: { value: '-1' } });
    fireEvent.change(screen.getByLabelText('Reason, recorded on the grant'), {
      target: { value: 'Outage' },
    });
    fireEvent.submit(form);
    expect(within(form).getByRole('alert')).toHaveTextContent('positive number of credits');
    expect(screen.queryByText(/^Cleared 400 credits/)).not.toBeInTheDocument();
  });

  it('shows the plan of a seat, not the free row its holder owns', async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      response({
        users: [
          {
            ...USER,
            plan: { tier: 'team', seat: { workspaceName: 'Acme' } },
            planTier: null,
            status: null,
          },
        ],
      }),
    );
    expect(within(await openRow()).getByText('Team, through Acme')).toBeInTheDocument();
  });

  it('says so when there is no account to list', async () => {
    vi.mocked(fetch).mockImplementation(async () => response({ users: [] }));
    render(<OperatorDashboardPage />);
    expect(await screen.findByText('No account to show.')).toBeInTheDocument();
  });
});
