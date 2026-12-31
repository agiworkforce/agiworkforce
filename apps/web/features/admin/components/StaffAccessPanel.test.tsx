import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/client/csrf');
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import StaffAccessPanel from './StaffAccessPanel';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), withStepUp: vi.fn() }));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({
    withStepUp: mocks.withStepUp,
    dialog: <div data-testid="step-up-dialog" />,
  }),
}));

const ROLES = {
  emailDomainsConfigured: true,
  roles: [
    {
      id: 'r1',
      userId: 'user_support_1',
      email: 'sam@company.test',
      role: 'support',
      grantedBy: 'user_ceo',
      grantedAt: '2026-12-08T10:00:00.000Z',
      revokedAt: null,
      revokedBy: null,
    },
    {
      id: 'r0',
      userId: 'user_old',
      email: 'old@company.test',
      role: 'finance',
      grantedBy: 'user_ceo',
      grantedAt: '2026-12-01T10:00:00.000Z',
      revokedAt: '2026-12-05T10:00:00.000Z',
      revokedBy: 'user_ceo',
    },
  ],
};

const LIMITS = {
  limits: {
    support_grant_max_microusd: 50_000_000,
    support_usage_resets_per_day: 20,
    finance_grant_max_microusd: 500_000_000,
    finance_refund_max_microusd: 100_000_000,
  },
  lastChange: null,
  rollback: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  } as Response;
}

function writes() {
  return mocks.fetch.mock.calls
    .filter((call: unknown[]) => (call[1] as RequestInit | undefined)?.method)
    .map((call: unknown[]) => ({
      path: call[0] as string,
      method: (call[1] as RequestInit).method,
      body: JSON.parse(String((call[1] as RequestInit).body)),
      headers: (call[1] as RequestInit).headers as Record<string, string>,
    }));
}

function serve(options: { roles?: unknown; limits?: unknown; write?: Response } = {}) {
  mocks.fetch.mockImplementation(async (path: string, init: RequestInit = {}) => {
    if (init.method && options.write) return options.write;
    return path.endsWith('/limits')
      ? jsonResponse(options.limits ?? LIMITS)
      : jsonResponse(options.roles ?? ROLES);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.withStepUp.mockImplementation(
    async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({ 'x-step-up-token': 'fresh-proof' }),
  );
});

describe('StaffAccessPanel', () => {
  it('lists current roles and recently revoked ones with the limits', async () => {
    serve();
    render(<StaffAccessPanel />);

    expect(await screen.findByText('sam@company.test')).toBeInTheDocument();
    expect(screen.getByText(/old@company.test, Finance, revoked/)).toBeInTheDocument();
    expect(screen.getByLabelText('Support, credits per grant')).toHaveValue('50');
    expect(screen.getByLabelText('Finance, per refund')).toHaveValue('100');
    expect(screen.getByLabelText('Support, usage resets per day')).toHaveValue('20');
  });

  it('warns when no company domain is configured', async () => {
    serve({ roles: { ...ROLES, emailDomainsConfigured: false } });
    render(<StaffAccessPanel />);
    expect(
      await screen.findByText(/No company email domain is set, so no one can have a role yet\./),
    ).toBeInTheDocument();
  });

  it('does not grant until the consequence is confirmed, then sends it with a step-up for that account', async () => {
    serve();
    render(<StaffAccessPanel />);
    fireEvent.change(await screen.findByLabelText('Account id'), {
      target: { value: ' user_new_hire ' },
    });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'finance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Grant role' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Give user_new_hire the Finance role?');
    expect(dialog).toHaveTextContent(
      'console now and do what the role allows, including changes that cost money or affect customers. Needs a verified company email. You can revoke it at any time.',
    );
    expect(writes()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant role' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: '/api/admin/staff-roles',
      method: 'POST',
      body: { userId: 'user_new_hire', role: 'finance', confirm: true },
      headers: { 'x-step-up-token': 'fresh-proof', 'x-csrf-token': 'csrf-token' },
    });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'user_new_hire');
    expect(await screen.findByText('Finance role granted.')).toBeInTheDocument();
  });

  it('shows the reason when the server refuses a grant', async () => {
    serve({
      write: jsonResponse(
        {
          error: {
            message:
              'The account has no verified primary email address, so it cannot be given a role.',
          },
        },
        400,
      ),
    });
    render(<StaffAccessPanel />);
    fireEvent.change(await screen.findByLabelText('Account id'), {
      target: { value: 'user_x' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Grant role' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Grant role' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('no verified primary email');
  });

  it('shows nothing alarming when the person closes the step-up dialog', async () => {
    const { StepUpCancelledError } = await import('@/features/auth/step-up-fetch');
    mocks.withStepUp.mockRejectedValue(new StepUpCancelledError());
    serve();
    render(<StaffAccessPanel />);
    fireEvent.change(await screen.findByLabelText('Account id'), {
      target: { value: 'user_x' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Grant role' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Grant role' }),
    );

    await waitFor(() => expect(mocks.withStepUp).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('revokes only after a confirmation that names the consequence, with a step-up for that account', async () => {
    serve();
    render(<StaffAccessPanel />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Revoke the Support role from sam@company.test' }),
    );

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('They lose the staff console now. What they changed stays.');
    expect(writes()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke role' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'DELETE',
      body: { userId: 'user_support_1', confirm: true },
    });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'user_support_1');
  });

  it('saves a changed limit in micro-dollars after a confirmation that shows old and new', async () => {
    serve();
    render(<StaffAccessPanel />);
    const save = await screen.findByRole('button', { name: 'Save limits' });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Support, credits per grant'), {
      target: { value: '75' },
    });
    expect(save).toBeEnabled();
    fireEvent.click(save);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Support, credits per grant: $50 to $75');
    expect(writes()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save limits' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: '/api/admin/staff-roles/limits',
      method: 'POST',
      body: { action: 'set', limits: { support_grant_max_microusd: 75_000_000 }, confirm: true },
    });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'staff_limits');
  });

  it('keeps Save disabled for a value that is not a number', async () => {
    serve();
    render(<StaffAccessPanel />);
    fireEvent.change(await screen.findByLabelText('Support, usage resets per day'), {
      target: { value: 'many' },
    });
    expect(screen.getByRole('button', { name: 'Save limits' })).toBeDisabled();
  });

  it('offers a rollback only when the last change can be undone, and confirms it', async () => {
    serve({ limits: { ...LIMITS, rollback: { support_grant_max_microusd: 25_000_000 } } });
    render(<StaffAccessPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Roll back the last change' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Restores the previous amounts for every role now.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Roll back' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toEqual({ action: 'rollback', confirm: true });
  });

  it('has no rollback button when there is nothing to roll back to', async () => {
    serve();
    render(<StaffAccessPanel />);
    await screen.findByText('sam@company.test');
    expect(screen.queryByRole('button', { name: 'Roll back the last change' })).toBeNull();
  });
});
