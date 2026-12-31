import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/client/csrf');
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import TestAccountsPanel from './TestAccountsPanel';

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

const ENTRY = {
  id: 't1',
  userId: 'user_qa_1',
  email: 'qa@example.test',
  reason: 'Checkout QA',
  createdBy: 'user_ceo',
  createdAt: '2026-12-08T10:00:00.000Z',
  removedAt: null,
  removedBy: null,
  planOverride: null as string | null,
  overrideExpiresAt: null as string | null,
};

const FUTURE = '2099-01-01T00:00:00.000Z';

const PLAN_OPTIONS = [{ tier: 'premium', label: 'Premium' }];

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
    }));
}

function serve(write?: Response) {
  mocks.fetch.mockImplementation(async (_path: string, init: RequestInit = {}) =>
    init.method
      ? (write ??
        jsonResponse({ testAccounts: [ENTRY], planOptions: PLAN_OPTIONS, canSetPlan: true }))
      : jsonResponse({ testAccounts: [ENTRY], planOptions: PLAN_OPTIONS, canSetPlan: true }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.withStepUp.mockImplementation(
    async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({ 'x-step-up-token': 'fresh-proof' }),
  );
});

describe('TestAccountsPanel', () => {
  it('lists the registered accounts with their reason', async () => {
    serve();
    render(<TestAccountsPanel />);
    expect(await screen.findByText('qa@example.test')).toBeInTheDocument();
    expect(screen.getByText(/Checkout QA, registered/)).toBeInTheDocument();
  });

  it('keeps Register disabled until both an account and a reason are given', async () => {
    serve();
    render(<TestAccountsPanel />);
    const register = await screen.findByRole('button', { name: 'Register' });
    expect(register).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Account id'), {
      target: { value: 'user_a' },
    });
    expect(register).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'QA' } });
    expect(register).toBeEnabled();
  });

  it('registers only after a confirmation, with a step-up for that account and a reason', async () => {
    serve();
    render(<TestAccountsPanel />);
    fireEvent.change(await screen.findByLabelText('Account id'), {
      target: { value: 'user_new' },
    });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Premium plan QA ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Register user_new as a test account?');
    expect(dialog).toHaveTextContent(
      'Only test accounts can have a plan or model override. Accounts that paid or bought credits are refused. You can remove it later.',
    );
    expect(writes()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Register test account' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: '/api/admin/test-accounts',
      method: 'POST',
      body: { userId: 'user_new', reason: 'Premium plan QA', confirm: true },
    });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'user_new');
  });

  it('shows the reason a real customer is refused', async () => {
    serve(
      jsonResponse(
        {
          error: {
            message:
              'That account has a paid plan or a payment-provider record, so it is a real customer and cannot be a test account.',
          },
        },
        400,
      ),
    );
    render(<TestAccountsPanel />);
    fireEvent.change(await screen.findByLabelText('Account id'), {
      target: { value: 'user_c' },
    });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'QA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Register test account',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('real customer');
  });

  it('removes only after a confirmation that says what stops, with a step-up for that account', async () => {
    serve();
    render(<TestAccountsPanel />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove qa@example.test from the test accounts' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      "It's no longer a test account, and its overrides end. The account isn't deleted.",
    );
    expect(writes()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove test account' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'DELETE',
      body: { userId: 'user_qa_1', confirm: true },
    });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'user_qa_1');
  });

  it('sets a plan only after a confirmation that names the consequence, with a step-up for that plan', async () => {
    serve(
      jsonResponse({
        testAccounts: [{ ...ENTRY, planOverride: 'premium', overrideExpiresAt: FUTURE }],
        planOptions: PLAN_OPTIONS,
        canSetPlan: true,
      }),
    );
    render(<TestAccountsPanel />);
    const select = await screen.findByLabelText('Plan for qa@example.test');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Own plan (Free)', 'Premium']);

    fireEvent.change(select, { target: { value: 'premium' } });
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Serve qa@example.test as Premium?');
    expect(dialog).toHaveTextContent(
      'plan on every app without payment, until the override expires or you clear it. Setting it again renews it.',
    );
    expect(dialog).toHaveTextContent('until the override expires');
    expect(writes()).toEqual([]);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Serve as Premium' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: '/api/admin/test-accounts',
      method: 'PATCH',
      body: { userId: 'user_qa_1', planOverride: 'premium', confirm: true },
    });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'user_qa_1:plan:premium');
    expect(await screen.findByText('Test account plan set.')).toBeInTheDocument();
  });

  it('shows when a plan override ends, and reads an ended one as the own plan', async () => {
    mocks.fetch.mockImplementation(async () =>
      jsonResponse({
        testAccounts: [
          { ...ENTRY, planOverride: 'premium', overrideExpiresAt: FUTURE },
          {
            ...ENTRY,
            id: 't2',
            userId: 'user_qa_2',
            email: 'old@example.test',
            planOverride: 'premium',
            overrideExpiresAt: '2020-01-01T00:00:00.000Z',
          },
        ],
        planOptions: PLAN_OPTIONS,
        canSetPlan: true,
      }),
    );
    render(<TestAccountsPanel />);
    expect(await screen.findByText(/Plan override ends /)).toBeInTheDocument();
    expect(screen.getByText(/Plan override ended /)).toBeInTheDocument();
    expect(screen.getByLabelText('Plan for qa@example.test')).toHaveValue('premium');
    expect(screen.getByLabelText('Plan for old@example.test')).toHaveValue('');
  });

  it('offers no plan control to a viewer who may not set one, and still shows the plan', async () => {
    mocks.fetch.mockImplementation(async () =>
      jsonResponse({
        testAccounts: [{ ...ENTRY, planOverride: 'premium', overrideExpiresAt: FUTURE }],
        planOptions: PLAN_OPTIONS,
        canSetPlan: false,
      }),
    );
    render(<TestAccountsPanel />);
    expect(await screen.findByText('Premium')).toBeInTheDocument();
    expect(screen.queryByLabelText('Plan for qa@example.test')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Remove qa@example.test from the test accounts' }),
    ).toBeEnabled();
  });

  it('clears a plan after a confirmation that says the account goes back to Free', async () => {
    mocks.fetch.mockImplementation(async (_path: string, init: RequestInit = {}) =>
      jsonResponse({
        testAccounts: [
          {
            ...ENTRY,
            planOverride: init.method ? null : 'premium',
            overrideExpiresAt: init.method ? null : FUTURE,
          },
        ],
        planOptions: PLAN_OPTIONS,
        canSetPlan: true,
      }),
    );
    render(<TestAccountsPanel />);
    const select = await screen.findByLabelText('Plan for qa@example.test');
    await waitFor(() => expect(select).toHaveValue('premium'));
    fireEvent.change(select, { target: { value: '' } });
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('The account goes back to Free on every app now.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear plan' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'PATCH', body: { planOverride: null } });
    expect(mocks.withStepUp).toHaveBeenCalledWith(expect.any(Function), 'user_qa_1:plan:none');
  });
});
