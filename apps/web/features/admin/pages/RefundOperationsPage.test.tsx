import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));

import RefundOperationsPage from './RefundOperationsPage';

const STORE_REQUEST = {
  id: '5d1f7a52-3a4c-4f4e-9c61-2f7d8f0c1a11',
  userId: 'user_1',
  chargeId: 'mobile_iap:ios:2000000123',
  chargeKind: 'plan',
  chargeAmountCents: 2_000,
  chargeCurrency: 'usd',
  chargeCreatedAt: '2026-10-01T00:00:00.000Z',
  reason: 'technical_problem',
  details: null,
  assessment: 'needs_review',
  assessedRefundCents: null,
  status: 'pending',
  refundAmountCents: null,
  decisionNote: null,
  decidedAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  billingCountry: null,
  statutoryWithdrawal: false,
  statutory: null,
};

const TEAM_WITHDRAWAL = {
  ...STORE_REQUEST,
  id: '7a2c9e41-1b3d-4c5e-8f60-0a1b2c3d4e5f',
  chargeId: 'ch_teamplan001',
  chargeAmountCents: 10_000,
  chargeCurrency: 'eur',
  reason: 'statutory_withdrawal',
  billingCountry: 'DE',
  statutoryWithdrawal: true,
  statutory: {
    minimumCents: 6_667,
    floorCents: 6_667,
    repayment: { dueAt: '2026-11-03T12:00:00.000Z', daysRemaining: -2, overdue: true },
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const fetchMock = vi.fn();

function serveQueue(decision: { customerNotified: boolean }) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return jsonResponse({ request: STORE_REQUEST, ...decision });
    return jsonResponse({ pending: [STORE_REQUEST] });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

async function confirmStoreRefund() {
  render(<RefundOperationsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Record App Store refund' }));
  fireEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Record refund' }),
  );
}

async function confirmDecline() {
  render(<RefundOperationsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
  fireEvent.change(screen.getByLabelText(/Reason, sent to the customer/), {
    target: { value: 'Outside the refund window' },
  });
  fireEvent.click(screen.getAllByRole('button', { name: 'Decline' }).at(-1) as Element);
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Decline' }));
}

describe('the decision receipts', () => {
  it('says the customer was told after a store refund whose notification was saved', async () => {
    serveQueue({ customerNotified: true });
    await confirmStoreRefund();

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('The request is closed as refunded by App Store.');
    expect(notice).toHaveTextContent('The customer was told.');
  });

  it('does not say the customer was told after a store refund whose notification was not saved', async () => {
    serveQueue({ customerNotified: false });
    await confirmStoreRefund();

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('The request is closed as refunded by App Store.');
    expect(notice).toHaveTextContent(
      "Decision saved, but the customer wasn't told. Write to them yourself.",
    );
    expect(notice).not.toHaveTextContent('The customer was told');
  });

  it('says the customer was told why after a decline whose notification was saved', async () => {
    serveQueue({ customerNotified: true });
    await confirmDecline();

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('The customer was told why.');
  });

  it('does not say the customer was told why after a decline whose notification was not saved', async () => {
    serveQueue({ customerNotified: false });
    await confirmDecline();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('The request was declined.'),
    );
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent(
      "Decision saved, but the customer wasn't told. Write to them yourself.",
    );
    expect(notice).not.toHaveTextContent('told why');
  });
});

type ImportedModule0 = typeof import('@/lib/client/csrf');

describe('arriving from the founder console', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('looks up the account the console linked, so the refund starts from it', async () => {
    serveQueue({ customerNotified: true });
    window.history.replaceState(null, '', '/admin/refunds?account=user_1');

    render(<RefundOperationsPage />);

    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain(
        '/api/admin/billing-refunds?q=user_1',
      ),
    );
  });
});

describe('a reviewed 14-day withdrawal', () => {
  function serveWithdrawal() {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return jsonResponse({
          refundId: 're_1',
          refundStatus: 'succeeded',
          amountCents: 1_000,
          currency: 'eur',
          planEnded: true,
          request: null,
          customerNotified: true,
        });
      }
      return jsonResponse({ pending: [TEAM_WITHDRAWAL] });
    });
  }

  function posted(): Record<string, unknown>[] {
    return fetchMock.mock.calls
      .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>);
  }

  it('shows what is owed, the repayment date and that it is overdue', async () => {
    serveWithdrawal();
    render(<RefundOperationsPage />);

    const clock = await screen.findByText(/14-day withdrawal: owed/);
    expect(clock.closest('[data-overdue]')).toHaveAttribute('data-overdue', 'true');
    expect(clock).toHaveTextContent('€66.67');
    expect(screen.getByText('2 days overdue')).toBeInTheDocument();
  });

  it('will not send a refund below the owed amount until the reviewer records why', async () => {
    serveWithdrawal();
    render(<RefundOperationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Refund' }));
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Reason, recorded on the audit entry/), {
      target: { value: 'Partial refund agreed.' },
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Refund' }).at(-1) as Element);

    expect(await screen.findByRole('alert')).toHaveTextContent('is owed €66.67');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Why you refund less than is owed/), {
      target: { value: 'The buyer is a business, not a consumer.' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Refund' }).at(-1) as Element);
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Refund' }),
    );

    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]).toMatchObject({
      action: 'refund',
      amountCents: 1_000,
      statutoryOverride: 'The buyer is a business, not a consumer.',
    });
  });

  it('will not decline it until the reviewer records why it gets nothing', async () => {
    serveWithdrawal();
    render(<RefundOperationsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    fireEvent.change(screen.getByLabelText(/Reason, sent to the customer/), {
      target: { value: 'Not eligible.' },
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Decline' }).at(-1) as Element);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This 14-day withdrawal is owed a refund. Record why you decline it.',
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Why this 14-day withdrawal gets nothing/), {
      target: { value: 'The buyer is a business, not a consumer.' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Decline' }).at(-1) as Element);
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Decline' }),
    );

    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]).toMatchObject({
      action: 'decline',
      statutoryOverride: 'The buyer is a business, not a consumer.',
    });
  });
});
