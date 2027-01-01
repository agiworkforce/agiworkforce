import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type SettingsQueriesModule = typeof import('@/features/settings/hooks/use-settings-queries');
type CsrfModule = typeof import('@/lib/client/csrf');

const workspacePolicy = vi.hoisted(() => ({
  data: null as { policy: { monthlySpendCapCents: number | null } } | null,
}));

vi.mock('@/features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<SettingsQueriesModule>()),
  useWorkspacePolicy: () => ({ data: workspacePolicy.data }),
}));
vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: vi.fn(async () => 'token') }));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));

import { creditCostHint } from '@/features/billing/lib/credit-cost';
import { MAX_MONTHLY_CAP_CREDITS } from '@/lib/spend-limit-bounds';
import { WorkspaceSpendLimit } from '../WorkspaceSpendLimit';

const fetchMock = vi.fn();

function response(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

function spendLimit(state: Record<string, unknown> = {}) {
  return {
    canManageLimit: true,
    state: {
      configured: false,
      monthlyCapCredits: null,
      enforcement: 'notify',
      alertThresholdPct: 80,
      spentCredits: 0,
      usedPct: null,
      overCap: false,
      overThreshold: false,
      ...state,
    },
  };
}

const escaped = (text: string) => text.replace(/[.$]/g, '\\$&');

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <WorkspaceSpendLimit />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  workspacePolicy.data = null;
  vi.stubGlobal('fetch', fetchMock);
});

describe('WorkspaceSpendLimit', () => {
  it('shows a retryable load error without a raw HTTP status', async () => {
    fetchMock.mockResolvedValue(response({}, 500));
    renderPanel();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The spend limit could not be loaded');
    expect(alert).not.toHaveTextContent(/HTTP|500/i);

    fetchMock.mockResolvedValue(response(spendLimit()));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Monthly spend limit' })).toBeVisible();
  });

  it('shows a save failure without exposing transport details', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PUT' ? response({}, 429) : response(spendLimit()),
    );
    renderPanel();

    fireEvent.change(await screen.findByLabelText('Cap (credits)'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      monthlyCapCredits: 25,
      enforcement: 'notify',
      alertThresholdPct: 80,
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The spend limit could not be saved');
    expect(alert).not.toHaveTextContent(/HTTP|429/i);
  });

  it('states the cap and this month use in credits, and what the cap would cost to buy', async () => {
    fetchMock.mockResolvedValue(
      response(
        spendLimit({
          configured: true,
          monthlyCapCredits: 2_000,
          spentCredits: 500,
          usedPct: 25,
        }),
      ),
    );
    renderPanel();

    const used = await screen.findByText(/500 credits of 2,000 credits used/);
    expect(used).toBeVisible();
    expect(used).not.toHaveTextContent('$');
    expect(screen.getByLabelText('Cap (credits)')).toHaveValue(2_000);
    expect(screen.getByText(new RegExp(escaped(creditCostHint(2_000)!)))).toBeVisible();
  });

  it('never says work cannot stop while the policy cap can stop it', async () => {
    workspacePolicy.data = { policy: { monthlySpendCapCents: 5_000 } };
    fetchMock.mockResolvedValue(
      response(spendLimit({ configured: true, monthlyCapCredits: 2_000, enforcement: 'notify' })),
    );
    const view = renderPanel();

    expect(
      await screen.findByText(
        'Policy also caps the month at 10,000 credits, and that cap stops work.',
      ),
    ).toBeVisible();
    expect(view.container).not.toHaveTextContent('no turn is refused');

    fireEvent.change(screen.getByLabelText('Spend limit enforcement'), {
      target: { value: 'block' },
    });
    expect(screen.getByText(/This limit is lower, so it stops work first\./)).toBeVisible();
  });

  it('keeps Set limit disabled for values the server would refuse', async () => {
    fetchMock.mockResolvedValue(response(spendLimit()));
    renderPanel();

    const cap = await screen.findByLabelText('Cap (credits)');
    const alertAt = screen.getByLabelText('Alert at');
    const submit = screen.getByRole('button', { name: 'Set limit' });

    fireEvent.change(cap, { target: { value: '25' } });
    expect(submit).toBeEnabled();

    fireEvent.change(alertAt, { target: { value: '150' } });
    expect(submit).toBeDisabled();
    fireEvent.change(alertAt, { target: { value: '0' } });
    expect(submit).toBeDisabled();
    fireEvent.change(alertAt, { target: { value: '100' } });
    expect(submit).toBeEnabled();

    fireEvent.change(cap, { target: { value: String(MAX_MONTHLY_CAP_CREDITS + 1) } });
    expect(submit).toBeDisabled();
    fireEvent.change(cap, { target: { value: String(MAX_MONTHLY_CAP_CREDITS) } });
    expect(submit).toBeEnabled();
  });

  it('renders nothing for a caller who cannot administer the limit', async () => {
    fetchMock.mockResolvedValue(response({}, 403));
    const view = renderPanel();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await waitFor(() => expect(view.container).toBeEmptyDOMElement());
  });
});
