import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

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
  useStepUp: () => ({ withStepUp: stepUp.withStepUp, dialog: null }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
  getCsrfToken: async () => 'csrf',
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<ClientModule>()),
  useSession: () => ({ getToken: async () => 'session-token' }),
}));

import { StepUpCancelledError } from '@/features/auth/step-up-fetch';
import { CAPABILITIES, ROLE_CAPABILITIES } from '../lib/staff-capabilities';
import {
  flagOverrideResource,
  usageResetResource,
  spendBankedResetResource,
} from '../lib/step-up-resources';
import { formatDateTime } from '../lib/operator-format';
import AccountLookupPanel from './AccountLookupPanel';

type CsrfModule = typeof import('@/lib/client/csrf');
type ClientModule = typeof import('@/lib/identity/client');

const ACCOUNT = {
  id: 'user_1',
  email: 'ada@example.com',
  displayName: 'Ada',
  accountStatus: 'active',
  createdAt: '2026-11-01T00:00:00.000Z',
  plan: { tier: 'plus', seat: null } as {
    tier: string;
    seat: { workspaceName: string | null } | null;
  } | null,
  planTier: 'plus',
  subscriptionStatus: 'active',
  creditsAllocated: 1000,
  creditsUsed: 400,
  periodEnd: '2026-12-01T00:00:00.000Z',
  bankedResets: 1,
  resets: [],
  ledger: [
    {
      id: 'tx_2',
      type: 'bonus',
      credits: 20,
      description: 'Outage goodwill',
      source: null,
      at: '2026-11-21T00:00:00.000Z',
    },
    {
      id: 'tx_1',
      type: 'reset',
      credits: 400,
      description: null,
      source: 'operator_dashboard_reset',
      at: '2026-11-20T00:00:00.000Z',
    },
  ],
  feedbackCount: 2,
  openTickets: 1,
  workspaces: [],
  upgradeAccessOverride: false,
};

const CEO_VIEWER = { role: 'platform_admin', capabilities: [...CAPABILITIES] };

let viewer: { role: string; capabilities: string[] } = CEO_VIEWER;
let account: Record<string, unknown> = ACCOUNT;

type Call = [string, RequestInit | undefined];

function calls(): Call[] {
  return (fetch as unknown as { mock: { calls: Call[] } }).mock.calls;
}

function writes(): Array<{ url: string; method: string; body: Record<string, unknown> }> {
  return calls()
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([url, init]) => ({
      url,
      method: String(init?.method),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    }));
}

beforeEach(() => {
  stepUp.withStepUp.mockReset();
  stepUp.withStepUp.mockImplementation(async (send) => send({}));
  viewer = CEO_VIEWER;
  account = ACCOUNT;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url.startsWith('/api/operator?')
        ? {
            account,
            viewer,
            resetPromotions: [
              {
                id: 'goodwill',
                description: 'Goodwill resets',
                plans: ['plus'],
                resetValidDays: 30,
              },
            ],
          }
        : url.startsWith('/api/admin/support-access')
          ? { grants: [] }
          : url.startsWith('/api/admin/security')
            ? {
                message: 'User account suspended',
                account_status: 'suspended',
                complete: true,
                plan_message: 'Their web plan no longer renews.',
              }
            : {
                reset: true,
                clearedCredits: 400,
                granted: 2,
                expiresAt: '2026-12-30T00:00:00.000Z',
              };
      return { ok: true, status: 200, json: async () => body } as unknown as Response;
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function openAccount() {
  render(<AccountLookupPanel />);
  fireEvent.change(screen.getByLabelText('Account email or id'), {
    target: { value: 'ada@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
  return screen.findByTestId('account-card');
}

describe('account actions in the founder console', () => {
  it('opens the account a link names without typing', async () => {
    window.history.replaceState(null, '', '/admin?account=user_1#accounts');
    render(<AccountLookupPanel />);
    expect(await screen.findByTestId('account-card')).toBeTruthy();
    expect(calls()[0]?.[0]).toBe('/api/operator?view=account&q=user_1');
  });

  it('names the consequence before a usage reset and writes nothing until confirmed', async () => {
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Reset usage' }));

    expect(await screen.findByText(/can['’]t be undone/)).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset usage' }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/operator',
        method: 'POST',
        body: { action: 'reset-usage', userId: 'user_1' },
      }),
    );
    expect(
      await screen.findByText('Cleared 400 credits of usage for ada@example.com.'),
    ).toBeTruthy();
  });

  it('banks resets from the chosen promotion with the reason', async () => {
    const card = await openAccount();
    const resetRow = within(card).getByRole('button', { name: 'Bank resets' })
      .parentElement as HTMLElement;
    fireEvent.change(within(resetRow).getByLabelText('Resets'), { target: { value: '2' } });
    fireEvent.change(within(resetRow).getByLabelText('Reason'), {
      target: { value: 'Outage on 29 November' },
    });
    fireEvent.click(within(resetRow).getByRole('button', { name: 'Bank resets' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Bank resets' }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/operator',
        method: 'POST',
        body: {
          action: 'grant-banked-reset',
          userId: 'user_1',
          promotionId: 'goodwill',
          count: 2,
          reason: 'Outage on 29 November',
        },
      }),
    );
  });

  it('gives upgrade access to this account alone through the flag override', async () => {
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Give upgrade access' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Give upgrade access',
      }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/admin/feature-flags/billing.upgrades_open/overrides',
        method: 'PUT',
        body: { subject: 'user', subjectId: 'user_1', variant: 'on' },
      }),
    );
  });

  it('suspends through the audited security route with the reason', async () => {
    const card = await openAccount();
    fireEvent.change(within(card).getByLabelText('Reason, recorded with the change'), {
      target: { value: 'Card testing' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Suspend' }));
    const dialog = await screen.findByRole('alertdialog');
    // suspend leaves sign-in alone (only a ban reaches the identity provider), so the dialog must not promise a sign-out
    expect(dialog.textContent).toMatch(/can still sign in/i);
    expect(dialog.textContent).not.toMatch(/session ends|cannot sign in/i);
    expect(dialog.textContent).toMatch(/web plan stops renewing and nothing is refunded/i);
    expect(dialog.textContent).not.toMatch(/everyone with a seat/i);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend account' }));

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/admin/security?action=suspend-user',
        method: 'POST',
        body: { userId: 'user_1', reason: 'Card testing' },
      }),
    );
    expect(
      await screen.findByText(/is suspended\. Their web plan no longer renews\./),
    ).toBeInTheDocument();
  });

  it('names everyone with a seat before suspending the person who pays for a team', async () => {
    account = { ...ACCOUNT, planTier: 'team' };
    const card = await openAccount();
    fireEvent.change(within(card).getByLabelText('Reason, recorded with the change'), {
      target: { value: 'Card testing' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Suspend' }));

    expect((await screen.findByRole('alertdialog')).textContent).toMatch(
      /everyone with a seat on it loses the plan when the current period ends/i,
    );
  });

  it('keeps the reasons for credits and resets wide enough to read beside fields of a fixed width', async () => {
    const card = await openAccount();
    const reasons = within(card).getAllByLabelText('Reason');
    expect(reasons).toHaveLength(2);
    for (const reason of reasons) {
      expect(reason.parentElement).toHaveClass('min-w-44', 'flex-1');
      expect(reason.parentElement?.parentElement).toHaveClass('flex-wrap');
    }
  });

  it('gives exactly the credits typed, odd and half credits included, never rounded to a cent', async () => {
    const card = await openAccount();
    const creditsRow = within(card).getByRole('button', { name: 'Give credits' })
      .parentElement as HTMLElement;
    for (const [typed, microusd] of [
      ['5', 25_000],
      ['0.5', 2_500],
    ] as const) {
      fireEvent.change(within(creditsRow).getByLabelText('Credits'), { target: { value: typed } });
      fireEvent.change(within(creditsRow).getByLabelText('Reason'), {
        target: { value: 'Goodwill' },
      });
      fireEvent.click(within(creditsRow).getByRole('button', { name: 'Give credits' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Give credits',
        }),
      );
      await waitFor(() =>
        expect(writes()).toContainEqual({
          url: '/api/operator',
          method: 'POST',
          body: {
            action: 'grant-credits',
            userId: 'user_1',
            amountMicrousd: microusd,
            reason: 'Goodwill',
          },
        }),
      );
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    }
  });

  it('links the refund to the refunds page for this account', async () => {
    const card = await openAccount();
    expect(within(card).getByRole('link', { name: 'Refund a payment' }).getAttribute('href')).toBe(
      '/admin/refunds?account=user_1',
    );
  });
});

describe('step-up on usage and credit changes', () => {
  const PROOF_HEADER = { 'x-step-up-token': 'proof-1' };

  function sentWith(url: string, action: string): RequestInit | undefined {
    return calls().find(
      ([target, init]) =>
        target === url && init?.method === 'POST' && String(init.body).includes(`"${action}"`),
    )?.[1];
  }

  it.each([
    ['Reset usage', 'Reset usage', 'reset-usage', usageResetResource('user_1')],
    ['Use a banked reset', 'Use a reset', 'use-banked-reset', spendBankedResetResource('user_1')],
  ])(
    'asks for a proof bound to the account and the action before %s',
    async (button, confirmLabel, action, resource) => {
      stepUp.withStepUp.mockImplementation(async (send) => send(PROOF_HEADER));
      const card = await openAccount();
      fireEvent.click(within(card).getByRole('button', { name: button }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: confirmLabel }),
      );
      await waitFor(() => expect(stepUp.withStepUp).toHaveBeenCalled());
      expect(stepUp.withStepUp.mock.calls[0]?.[1]).toBe(resource);
      const init = sentWith('/api/operator', action);
      expect((init?.headers as Record<string, string>)['x-step-up-token']).toBe('proof-1');
      expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    },
  );

  it('asks for a proof before giving credits and before banking resets', async () => {
    stepUp.withStepUp.mockImplementation(async (send) => send(PROOF_HEADER));
    const card = await openAccount();
    const creditsRow = within(card).getByRole('button', { name: 'Give credits' })
      .parentElement as HTMLElement;
    fireEvent.change(within(creditsRow).getByLabelText('Credits'), { target: { value: '5' } });
    fireEvent.change(within(creditsRow).getByLabelText('Reason'), {
      target: { value: 'Goodwill' },
    });
    fireEvent.click(within(creditsRow).getByRole('button', { name: 'Give credits' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Give credits' }),
    );
    await waitFor(() => expect(sentWith('/api/operator', 'grant-credits')).toBeTruthy());
    // Bound to the account and the exact amount, so it cannot be spent on another.
    expect(stepUp.withStepUp.mock.calls.at(-1)?.[1]).toMatch(/^credit-grant\|user_1\|\d+$/);
  });

  it('asks for a proof naming the flag before changing the upgrade override', async () => {
    stepUp.withStepUp.mockImplementation(async (send) => send(PROOF_HEADER));
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Give upgrade access' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Give upgrade access',
      }),
    );
    await waitFor(() => expect(stepUp.withStepUp).toHaveBeenCalled());
    expect(stepUp.withStepUp.mock.calls[0]?.[1]).toBe(
      flagOverrideResource('billing.upgrades_open', 'user', 'user_1'),
    );
  });

  it('leaves the page as it was, with no failure, when the person dismisses the proof', async () => {
    stepUp.withStepUp.mockRejectedValue(new StepUpCancelledError());
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Reset usage' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset usage' }),
    );
    expect(await screen.findByText(/Nothing was changed/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the server refusal when a limit stops the change', async () => {
    stepUp.withStepUp.mockImplementation(async () => {
      return {
        ok: false,
        status: 403,
        json: async () => ({
          error: { message: 'You have reached the daily limit for this action. It needs the CEO.' },
        }),
      } as unknown as Response;
    });
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Reset usage' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset usage' }),
    );
    expect((await screen.findByRole('alert')).textContent).toMatch(/needs the CEO/);
  });
});

describe('what each role is offered', () => {
  function asRole(role: keyof typeof ROLE_CAPABILITIES, extra: Record<string, unknown>) {
    viewer = { role, capabilities: [...ROLE_CAPABILITIES[role]] };
    account = extra;
  }

  it('offers Support the resets and credits, and none of the CEO-only controls', async () => {
    asRole('support', ACCOUNT);
    const card = await openAccount();
    expect(within(card).getByRole('button', { name: 'Reset usage' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Give credits' })).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Suspend' })).toBeNull();
    expect(within(card).queryByText('Support access')).toBeNull();
    expect(within(card).queryByRole('link', { name: 'Refund a payment' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Give upgrade access' })).toBeNull();
  });

  it('shows Finance the grant and the ledger but no reset, and no profile fields it was not sent', async () => {
    const {
      id,
      email,
      plan,
      planTier,
      subscriptionStatus,
      creditsAllocated,
      creditsUsed,
      periodEnd,
      bankedResets,
      resets,
      ledger,
      upgradeAccessOverride,
    } = ACCOUNT;
    asRole('finance', {
      id,
      email,
      plan,
      planTier,
      subscriptionStatus,
      creditsAllocated,
      creditsUsed,
      periodEnd,
      bankedResets,
      resets,
      ledger,
      upgradeAccessOverride,
    });
    const card = await openAccount();
    expect(within(card).queryByRole('button', { name: 'Reset usage' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Use a banked reset' })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Give credits' })).toBeTruthy();
    expect(within(card).queryByText('Open tickets')).toBeNull();
    expect(within(card).queryByText('Joined')).toBeNull();
    expect(within(card).getByRole('link', { name: 'Refund a payment' })).toBeTruthy();
  });

  it('offers nothing before the server has said who is looking', async () => {
    viewer = { role: 'support', capabilities: [] };
    const card = await openAccount();
    expect(within(card).queryByRole('button', { name: 'Reset usage' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Give credits' })).toBeNull();
  });
});

describe('the credit ledger', () => {
  it('lists the account ledger newest first with each row labelled', async () => {
    const card = await openAccount();
    const ledger = within(card).getByRole('list', { name: 'Credit ledger' });
    const rows = within(ledger).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('bonus');
    expect(rows[0]?.textContent).toContain('Outage goodwill');
    expect(rows[1]?.textContent).toContain('operator_dashboard_reset');
  });
});

describe('what the second operator sees before approving', () => {
  const CASE_ID = '33333333-3333-4333-8333-333333333333';
  const GRANT = {
    id: 'grant-1',
    organization_id: 'org-a',
    requested_by: 'user_operator_1',
    requested_by_name: 'Olga (olga@example.com)' as string | null,
    requested_by_viewer: false,
    requested_at: new Date().toISOString(),
    reason: 'The member asked us to look at a failed import.',
    ticket_ref: CASE_ID,
    status: 'pending',
    purpose: 'customer_consent',
    scopes: ['background_jobs'],
    expires_at: null as string | null,
    revoked_at: null as string | null,
  };

  // What the server holds, which another operator can change while this page is open.
  let stored: typeof GRANT;

  async function openGrant(grant: typeof GRANT) {
    stored = grant;
    account = { ...ACCOUNT, workspaces: [{ id: 'org-a', name: 'Acme', role: 'owner' }] };
    const answer = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        url.includes('organizationId=org-a')
          ? ({
              ok: true,
              status: 200,
              json: async () => ({ grants: [stored] }),
            } as unknown as Response)
          : answer(url, init),
      ),
    );
    await openAccount();
    const row = (await screen.findByText(/Asked .* by/)).closest('li');
    return within(row as HTMLElement);
  }

  it('shows the reason and who asked, and links the case to check', async () => {
    const row = await openGrant(GRANT);
    expect(row.getByText(/The member asked us to look at a failed import\./)).toBeInTheDocument();
    expect(row.getByRole('link', { name: 'Olga (olga@example.com)' })).toHaveAttribute(
      'href',
      '/admin?account=user_operator_1#accounts',
    );
    expect(row.getByRole('link', { name: 'Open the case' })).toHaveAttribute(
      'href',
      `/admin/support?case=${CASE_ID}`,
    );
  });

  const askedAgo = (minutes: number) => ({
    ...GRANT,
    requested_at: new Date(Date.now() - minutes * 60_000 + 30_000).toISOString(),
  });

  it('shows when it was asked for', async () => {
    const grant = askedAgo(90);
    const row = await openGrant(grant);
    expect(row.getByText(/Asked .* by/)).toHaveTextContent(
      `Asked ${formatDateTime(grant.requested_at)} by Olga (olga@example.com)`,
    );
  });

  it.each([
    ['the whole hour', 60, 'for the next hour.'],
    ['what is left of the eight hours', 7 * 60 + 40, 'for the next 20 min.'],
  ])('promises %s before approving', async (_what, minutes, promised) => {
    const row = await openGrant(askedAgo(minutes));
    fireEvent.click(row.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(promised);
  });

  it('offers no approval after eight hours, and says why', async () => {
    const row = await openGrant(askedAgo(8 * 60 + 1));
    expect(row.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(
      row.getByText(/Asked more than 8 hours ago, so it can['’]t be approved\./),
    ).toHaveTextContent('hours ago, so it can’t be approved. Deny it and ask again.');
  });

  it('says statuses, purposes and data as words', async () => {
    const row = await openGrant(GRANT);
    expect(row.getByText(/Waiting for approval/)).toHaveTextContent(
      'Waiting for approval, customer consent, background jobs',
    );
    expect(document.body.textContent).not.toMatch(/customer_consent|background_jobs|break-glass/);
  });

  it('asks the one who requested it for no approval, and says whose it needs', async () => {
    const row = await openGrant({ ...GRANT, requested_by_viewer: true });
    expect(row.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(row.getByText(/another operator has to approve it/)).toBeInTheDocument();
    expect(row.getByRole('link', { name: 'you' })).toBeInTheDocument();
  });

  it.each([
    [['background_jobs'], /It shows why this workspace's background jobs failed/, /No page/],
    [['conversations'], /No page of the console shows conversations yet/, /It shows/],
  ])('promises for %s only what the console opens', async (scopes, promised, not) => {
    const row = await openGrant({ ...GRANT, scopes });
    fireEvent.click(row.getByRole('button', { name: 'Approve' }));
    const question = await screen.findByRole('alertdialog');
    expect(question).toHaveTextContent(/Olga \(olga@example.com\) asked .* and alone can use it/);
    expect(question).toHaveTextContent(promised);
    expect(question).not.toHaveTextContent(not);
  });

  it('shows the answer to a decision at the request it was about', async () => {
    const row = await openGrant(GRANT);
    stepUp.withStepUp.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: 'That person must be an active member.' } }),
    } as unknown as Response);
    fireEvent.click(row.getByRole('button', { name: 'Approve' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await row.findByRole('alert')).toHaveTextContent('must be an active member');

    stepUp.withStepUp.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ grant: { ...GRANT, status: 'approved' } }),
    } as unknown as Response);
    fireEvent.click(row.getByRole('button', { name: 'Approve' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await row.findByText('Support access approved.')).toHaveAttribute('role', 'status');
    expect(row.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
  });

  const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

  it('shows an access as ended once the server says so, on a page that was open before', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const grant = { ...GRANT, status: 'approved', expires_at: minutesFromNow(1) };
      const row = await openGrant(grant);
      expect(row.getByText(/^Approved/)).toHaveTextContent(
        `Approved, customer consent, background jobs, until ${formatDateTime(grant.expires_at)}`,
      );
      expect(row.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();

      stored = { ...grant, status: 'expired' };
      act(() => vi.advanceTimersByTime(60_000));

      expect(await row.findByText(/^Ended/)).toHaveTextContent(
        `Ended, customer consent, background jobs, until ${formatDateTime(grant.expires_at)}`,
      );
      expect(row.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps Revoke on an access the server calls approved, when this clock runs ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const row = await openGrant({
        ...GRANT,
        status: 'approved',
        expires_at: minutesFromNow(-50),
      });
      const reads = () => calls().filter(([url]) => url.includes('organizationId=org-a')).length;
      await waitFor(() => expect(reads()).toBe(2));
      await act(async () => vi.advanceTimersByTime(30_000));
      expect(reads()).toBe(3);
      expect(row.getByText(/^Approved/)).toBeInTheDocument();
      expect(row.getByRole('button', { name: 'Revoke' })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says when an access was revoked, not until when it would have run', async () => {
    const grant = {
      ...GRANT,
      status: 'revoked',
      expires_at: minutesFromNow(30),
      revoked_at: minutesFromNow(-10),
    };
    const row = await openGrant(grant);
    expect(row.getByText(/^Revoked/)).toHaveTextContent(
      `Revoked, customer consent, background jobs, on ${formatDateTime(grant.revoked_at)}`,
    );
    expect(row.queryByText(/until/)).not.toBeInTheDocument();
  });

  it('says until when an access ran that somebody revoked after its end', async () => {
    const grant = {
      ...GRANT,
      status: 'expired',
      expires_at: minutesFromNow(-30),
      revoked_at: minutesFromNow(-10),
    };
    const row = await openGrant(grant);
    expect(row.getByText(/^Ended/)).toHaveTextContent(
      `Ended, customer consent, background jobs, until ${formatDateTime(grant.expires_at)}`,
    );
  });

  it('says that an access had ended by itself when Revoke came too late', async () => {
    const live = { ...GRANT, status: 'approved', expires_at: minutesFromNow(30) };
    const row = await openGrant(live);
    const answer = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        init?.method === 'POST'
          ? ({
              ok: true,
              status: 200,
              json: async () => ({
                grant: { ...live, status: 'expired', expires_at: minutesFromNow(-1) },
              }),
            } as unknown as Response)
          : answer(url, init),
      ),
    );
    fireEvent.click(row.getByRole('button', { name: 'Revoke' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Revoke' }),
    );
    expect(
      await row.findByText('This support access had already ended by itself.'),
    ).toBeInTheDocument();
    expect(row.getByText(/^Ended/)).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
  });

  it('shows what is true now after a refused decision, with the refusal at its line', async () => {
    const row = await openGrant(GRANT);
    stepUp.withStepUp.mockImplementation(async () => {
      stored = { ...GRANT, status: 'denied' };
      return {
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'This support access is already denied.' } }),
      } as unknown as Response;
    });
    fireEvent.click(row.getByRole('button', { name: 'Approve' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );

    expect(await row.findByRole('alert')).toHaveTextContent('already denied');
    expect(await row.findByText(/^Denied/)).toBeInTheDocument();
    expect(row.getByRole('alert')).toHaveTextContent('already denied');
    expect(row.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Deny' })).not.toBeInTheDocument();
  });

  it('keeps a decision that a slower read from before it does not know yet', async () => {
    const row = await openGrant(GRANT);
    const answer = fetch;
    let slowRead: (() => void) | undefined;
    let refuse = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          if (refuse) {
            refuse = false;
            return {
              ok: false,
              status: 503,
              json: async () => ({ error: { message: 'Database temporarily unavailable' } }),
            } as unknown as Response;
          }
          stored = { ...GRANT, status: 'denied' };
          return {
            ok: true,
            status: 200,
            json: async () => ({ grant: stored }),
          } as unknown as Response;
        }
        if (url.includes('organizationId=org-a') && !slowRead) {
          const before = await answer(url, init);
          const body: unknown = await before.json();
          await new Promise<void>((resolve) => (slowRead = resolve));
          return { ok: true, status: 200, json: async () => body } as unknown as Response;
        }
        return answer(url, init);
      }),
    );
    const deny = async () => {
      fireEvent.click(row.getByRole('button', { name: 'Deny' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Deny' }),
      );
    };
    await deny();
    await row.findByRole('alert');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await deny();
    expect(await row.findByText('Support access denied.')).toBeInTheDocument();

    await act(async () => slowRead?.());

    expect(row.getByText(/^Denied/)).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Deny' })).not.toBeInTheDocument();
  });

  it('asks for access with an ordinary button, because a request opens nothing yet', async () => {
    await openGrant(GRANT);
    fireEvent.change(screen.getByLabelText('Ticket reference'), { target: { value: CASE_ID } });
    fireEvent.change(screen.getByLabelText(/^Reason, at least/), {
      target: { value: 'The member asked us to look at a failed import.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Request access' }));
    const question = await screen.findByRole('alertdialog');
    expect(within(question).getByRole('button', { name: 'Request access' })).not.toHaveClass(
      'bg-destructive',
    );
  });

  it('says beside the form why a request was refused, and what ticket it wants', async () => {
    await openGrant(GRANT);
    fireEvent.change(screen.getByLabelText('Purpose'), { target: { value: 'customer_consent' } });
    expect(screen.getByLabelText('Ticket reference')).toHaveAccessibleDescription(
      /Ticket: the reference \(AGI-…\) or id of the support case where a signed-in member agreed to it\./,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Request access' }));
    const form = screen.getByRole('button', { name: 'Request access' }).parentElement;
    expect(screen.getByRole('alert')).toHaveTextContent('a ticket reference are required');
    expect(form?.parentElement).toContainElement(screen.getByRole('alert'));
    expect(screen.getByRole('alert').compareDocumentPosition(form!)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
  });

  it('says beside the reason who reads it and whom it must not name', async () => {
    await openGrant(GRANT);
    expect(screen.getByLabelText(/^Reason, at least/)).toHaveAccessibleDescription(
      /The workspace['’]s owners and admins read this\. Name no other customer, colleague or member\./,
    );
  });

  it('shows a reference that is no support case as it was typed', async () => {
    const row = await openGrant({ ...GRANT, purpose: 'support', ticket_ref: 'SUP-4821' });
    expect(row.getByText(/SUP-4821/)).toBeInTheDocument();
    expect(row.queryByRole('link', { name: 'Open the case' })).not.toBeInTheDocument();
  });
});

describe('the answer to a press', () => {
  const REFUSED = 'You have reached the daily limit for this action.';
  const sectionOf = (title: string) =>
    within(
      screen.getByRole('heading', { name: title, hidden: true }).closest('section') as HTMLElement,
    );

  async function press(button: string, confirmLabel = button) {
    fireEvent.click(screen.getByRole('button', { name: button }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: confirmLabel }),
    );
  }

  it('stands in the section of the button, whether it worked or was refused', async () => {
    await openAccount();
    await press('Reset usage');
    expect(await sectionOf('Usage and credits').findByText(/^Cleared 400 credits/)).toHaveAttribute(
      'role',
      'status',
    );

    stepUp.withStepUp.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: REFUSED } }),
    } as unknown as Response);
    await press('Give upgrade access');
    expect(await sectionOf('Upgrade access and refunds').findByRole('alert')).toHaveTextContent(
      REFUSED,
    );
    expect(screen.queryByText(/^Cleared 400 credits/)).not.toBeInTheDocument();
  });

  it('comes into view when it appears, whether it worked or was refused', async () => {
    const intoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, how) {
      intoView(this.textContent, how);
    };
    try {
      await openAccount();
      expect(intoView).not.toHaveBeenCalled();
      await press('Reset usage');
      await sectionOf('Usage and credits').findByText(/^Cleared 400 credits/);
      expect(intoView).toHaveBeenLastCalledWith(expect.stringMatching(/^Cleared 400 credits/), {
        block: 'nearest',
      });
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Give credits' }));
      expect(intoView).toHaveBeenLastCalledWith(
        expect.stringMatching(/^Enter a positive number of credits/),
        { block: 'nearest' },
      );
      expect(intoView).toHaveBeenCalledTimes(2);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });

  it('reads the account again after a refusal, which may tell of a change made elsewhere', async () => {
    await openAccount();
    fireEvent.change(screen.getByLabelText('Reason, recorded with the change'), {
      target: { value: 'Card testing' },
    });
    const answer = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!url.startsWith('/api/admin/security')) return answer(url, init);
        account = { ...ACCOUNT, accountStatus: 'suspended' };
        return {
          ok: false,
          status: 409,
          json: async () => ({ error: { message: REFUSED } }),
        } as unknown as Response;
      }),
    );
    await press('Suspend', 'Suspend account');
    expect(await sectionOf('Account status').findByRole('alert')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Restore' })).toBeInTheDocument();
  });

  /** The answer of the server from now on: every change is refused, and reads go to `read`. */
  function refuseChanges(read: () => Promise<void> | void = () => undefined) {
    const answer = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          return {
            ok: false,
            status: 403,
            json: async () => ({ error: { message: REFUSED } }),
          } as unknown as Response;
        }
        await read();
        return answer(url, init);
      }),
    );
  }

  it('shows a refusal without waiting for the account to be read again', async () => {
    await openAccount();
    refuseChanges(() => new Promise(() => undefined));
    await press('Reset usage');
    expect(await sectionOf('Usage and credits').findByRole('alert')).toHaveTextContent(REFUSED);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Reset usage' })).toBeEnabled();
  });

  it('never puts the account of a refused change back over the next one looked up', async () => {
    await openAccount();
    let slowRead: (() => void) | undefined;
    refuseChanges(async () => {
      if (!slowRead) await new Promise<void>((resolve) => (slowRead = resolve));
    });
    await press('Reset usage');
    await sectionOf('Usage and credits').findByRole('alert');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    account = { ...ACCOUNT, id: 'user_2', email: 'grace@example.com' };
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByRole('heading', { name: 'grace@example.com' })).toBeInTheDocument();
    account = ACCOUNT;
    await act(async () => slowRead?.());

    expect(screen.getByRole('heading', { name: 'grace@example.com' })).toBeInTheDocument();
  });

  it('keeps a refusal readable when the role no longer has that section', async () => {
    await openAccount();
    refuseChanges(() => {
      viewer = { role: 'finance', capabilities: [] };
    });
    await press('Reset usage');
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Usage and credits' })).toBeNull(),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(REFUSED);
  });

  it('keeps a refusal readable when the account has left its only workspace', async () => {
    account = { ...ACCOUNT, workspaces: [{ id: 'org-a', name: 'Acme', role: 'owner' }] };
    await openAccount();
    fireEvent.change(screen.getByLabelText('Ticket reference'), { target: { value: 'SUP-4821' } });
    fireEvent.change(screen.getByLabelText(/^Reason, at least/), {
      target: { value: 'The member asked us to look at a failed import.' },
    });
    refuseChanges(() => {
      account = ACCOUNT;
    });
    await press('Request access');
    expect(
      await screen.findByText(/This account is in no workspace, so there['’]s nothing to grant\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(REFUSED);
  });

  it('stands beside a form that was sent half filled', async () => {
    await openAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(sectionOf('Account status').getByRole('alert')).toHaveTextContent('Give a reason');
    fireEvent.click(screen.getByRole('button', { name: 'Bank resets' }));
    expect(sectionOf('Usage and credits').getByRole('alert')).toHaveTextContent('number of resets');
    expect(sectionOf('Account status').queryByRole('alert')).not.toBeInTheDocument();
  });

  it('survives a card that cannot be read again, and says so', async () => {
    await openAccount();
    const answer = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        url.startsWith('/api/operator?')
          ? ({ ok: false, status: 500, json: async () => ({}) } as unknown as Response)
          : answer(url, init),
      ),
    );
    await press('Reset usage');
    expect(
      await sectionOf('Usage and credits').findByText(/Cleared 400 .* could not be read again/),
    ).toBeInTheDocument();
  });
});

describe('the plan on the card', () => {
  it.each([
    [
      'a seat',
      {
        plan: { tier: 'team', seat: { workspaceName: 'Acme' } },
        planTier: null,
        subscriptionStatus: null,
      },
      'Team, through Acme',
    ],
    [
      'a seat in a workspace this role may not read',
      {
        plan: { tier: 'team', seat: { workspaceName: null } },
        planTier: 'free',
        subscriptionStatus: 'active',
      },
      'Team, through a workspace',
    ],
    [
      'its own plan that no longer counts',
      { plan: { tier: 'free', seat: null }, planTier: 'premium', subscriptionStatus: 'past_due' },
      'Free, Premium is past due',
    ],
    [
      'a store plan whose period is over while its row still says active',
      {
        plan: { tier: 'free', seat: null, status: 'expired' },
        planTier: 'premium',
        subscriptionStatus: 'active',
      },
      'Free, Premium is expired',
    ],
    [
      'an Enterprise plan held back over unpaid invoices',
      {
        plan: { tier: 'free', seat: null, status: 'active' },
        planTier: 'enterprise',
        subscriptionStatus: 'active',
      },
      'Free, Enterprise is on hold',
    ],
    [
      'its own plan',
      { plan: { tier: 'premium', seat: null }, planTier: 'premium', subscriptionStatus: 'active' },
      'Premium, active',
    ],
    [
      'a plan that could not be read',
      { plan: null, planTier: null, subscriptionStatus: null },
      'Unknown',
    ],
  ])('is right for %s', async (_what, fields, shown) => {
    account = { ...ACCOUNT, ...fields };
    const card = await openAccount();
    expect(within(card).getByText('Plan').nextElementSibling).toHaveTextContent(
      new RegExp(`^${shown}$`),
    );
  });

  it('does not take a seat for a plan the person pays for', async () => {
    account = {
      ...ACCOUNT,
      plan: { tier: 'team', seat: { workspaceName: 'Acme' } },
      planTier: null,
    };
    const card = await openAccount();
    fireEvent.change(within(card).getByLabelText('Reason, recorded with the change'), {
      target: { value: 'Card testing' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByRole('alertdialog')).not.toHaveTextContent(/everyone with a seat/i);
  });
});

describe('the address of the accounts page', () => {
  const TWO_WORKSPACES = [
    { id: 'org-a', name: 'Acme', role: 'owner' },
    { id: 'org-b', name: 'Borealis', role: 'member' },
  ];

  it('keeps the account that was looked up by its id, never by its email', async () => {
    window.history.replaceState(null, '', '/admin#accounts');
    await openAccount();
    expect(window.location.href).toMatch(/\/admin\?account=user_1#accounts$/);
    expect(window.location.href).not.toMatch(/ada/i);
  });

  it('forgets the last account when another one is not found', async () => {
    window.history.replaceState(null, '', '/admin?account=user_1#accounts');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }) as Response),
    );
    render(<AccountLookupPanel />);
    await screen.findByRole('alert');
    expect(window.location.search).toBe('?account=user_1');
    fireEvent.change(screen.getByLabelText('Account email or id'), {
      target: { value: 'nobody@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('keeps the workspace whose request was being checked', async () => {
    account = { ...ACCOUNT, workspaces: TWO_WORKSPACES };
    await openAccount();
    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'org-b' } });
    expect(window.location.search).toBe('?account=user_1&workspace=org-b');
  });

  it('opens the account and the workspace it names', async () => {
    account = { ...ACCOUNT, workspaces: TWO_WORKSPACES };
    window.history.replaceState(null, '', '/admin?account=user_1&workspace=org-b#accounts');
    render(<AccountLookupPanel />);
    expect(await screen.findByLabelText('Workspace')).toHaveValue('org-b');
    await waitFor(() =>
      expect(calls().map(([url]) => url)).toContain(
        '/api/admin/support-access?organizationId=org-b',
      ),
    );
  });
});

describe('support access grants of another workspace', () => {
  it('drops the listed grants when the next workspace cannot be read', async () => {
    account = {
      ...ACCOUNT,
      workspaces: [
        { id: 'org-a', name: 'Acme', role: 'owner' },
        { id: 'org-b', name: 'Borealis', role: 'member' },
      ],
    };
    const answer = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('organizationId=org-a')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              grants: [
                {
                  id: 'grant-1',
                  organization_id: 'org-a',
                  requested_by: 'user_operator_1',
                  requested_by_name: 'Olga (olga@example.com)',
                  requested_by_viewer: false,
                  requested_at: new Date().toISOString(),
                  reason: 'Reported missing messages.',
                  ticket_ref: 'SUP-4821',
                  status: 'pending',
                  purpose: 'support',
                  scopes: ['conversations'],
                  expires_at: null,
                },
              ],
            }),
          } as unknown as Response;
        }
        if (url.includes('organizationId=org-b')) {
          return { ok: false, status: 500, json: async () => ({}) } as unknown as Response;
        }
        return answer(url, init);
      }),
    );
    await openAccount();
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'org-b' } });

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });
});
