import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType1 = typeof import('@/lib/client/csrf');
type ImportedModuleType0 = typeof import('@/features/auth/step-up-fetch');
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@agiworkforce/ui';

/**
 * The confirmation (`useConfirmAction`) and the step-up challenge (`useStepUp`)
 * are both real here. A confirmation stays open while its action runs, so the
 * challenge opens above it: this proves the person can still operate the
 * challenge, with real pointer events, and that the replay carries the proof.
 */

const grant = vi.hoisted(() => ({ requestStepUpGrant: vi.fn() }));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));
vi.mock('@/features/auth/step-up-fetch', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  requestStepUpGrant: grant.requestStepUpGrant,
}));
vi.mock('@/features/auth/StepUpDialog', () => ({
  StepUpDialog: (props: {
    consequence: string;
    onSatisfied: (token: string) => void;
    onCancel: () => void;
  }) => (
    <Dialog open onOpenChange={(open) => !open && props.onCancel()}>
      <DialogContent>
        <DialogTitle>Confirm it is you</DialogTitle>
        <DialogDescription>{props.consequence}</DialogDescription>
        <button type="button" onClick={() => props.onSatisfied('fresh-proof')}>
          Verify
        </button>
      </DialogContent>
    </Dialog>
  ),
}));

import RefundOperationsPage from './RefundOperationsPage';

const REQUEST = {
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

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  } as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  grant.requestStepUpGrant.mockResolvedValue({
    kind: 'verify',
    level: 'first_factor',
    message: 'Confirm it is you.',
  });
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return jsonResponse({ pending: [REQUEST] });
    const headers = (init.headers ?? {}) as Record<string, string>;
    if (!headers['x-step-up-token']) {
      return jsonResponse(
        {
          error: {
            code: 'STEP_UP_REQUIRED',
            message: 'Confirm it is you before completing this action.',
            details: {
              action: 'admin.refund',
              consequence: 'Money is returned to a customer and cannot be recalled.',
              freshnessSeconds: 300,
            },
          },
        },
        403,
      );
    }
    return jsonResponse({ request: { ...REQUEST, status: 'refunded' }, customerNotified: true });
  });
});

afterEach(() => vi.unstubAllGlobals());

function posts() {
  return fetchMock.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
    .map(([, init]) => ({
      headers: (init as RequestInit).headers as Record<string, string>,
      body: JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>,
    }));
}

describe('a refund decision behind a confirmation and a step-up challenge', () => {
  it('lets the person verify above the open confirmation, then sends the same body with the proof', async () => {
    const user = userEvent.setup();
    render(<RefundOperationsPage />);

    await user.click(await screen.findByRole('button', { name: 'Record App Store refund' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Record refund' }),
    );

    const challenge = await screen.findByRole('dialog', { name: 'Confirm it is you' });
    expect(challenge).toHaveTextContent('cannot be recalled');
    await user.click(within(challenge).getByRole('button', { name: 'Verify' }));

    await waitFor(() => expect(posts()).toHaveLength(2));
    const [first, replay] = posts();
    expect(first?.headers['x-step-up-token']).toBeUndefined();
    expect(replay?.headers['x-step-up-token']).toBe('fresh-proof');
    expect(replay?.body).toEqual(first?.body);
    expect(replay?.body).toMatchObject({ action: 'store_refund', requestId: REQUEST.id });
    expect(await screen.findByRole('status')).toHaveTextContent('closed as refunded');
  });

  it('shows no error when the person closes the challenge without verifying', async () => {
    grant.requestStepUpGrant.mockResolvedValue({
      kind: 'verify',
      level: 'first_factor',
      message: 'Confirm it is you.',
    });
    const user = userEvent.setup();
    render(<RefundOperationsPage />);

    await user.click(await screen.findByRole('button', { name: 'Record App Store refund' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Record refund' }),
    );
    await screen.findByRole('dialog', { name: 'Confirm it is you' });
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).toBeNull(),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(posts()).toHaveLength(1);
  });
});
