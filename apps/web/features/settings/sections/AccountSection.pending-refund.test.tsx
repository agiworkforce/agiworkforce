/**
 * Account deletion tells the customer what happens to a pending refund request,
 * and never waits on that read.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AccountSection } from './AccountSection';
import { PENDING_REFUND_DELETION_NOTICE } from '@/features/support/hooks/usePendingRefundRequest';

type ImportedModule0 = typeof import('@/lib/identity/useSessionSnapshot');

const { mockRouterReplace, mockSignOut, mockLogout, mockAddCsrfHeaders } = vi.hoisted(() => ({
  mockRouterReplace: vi.fn(),
  mockSignOut: vi.fn(),
  mockLogout: vi.fn(),
  mockAddCsrfHeaders: vi.fn(async (headers: HeadersInit = {}) => ({
    ...(headers as Record<string, string>),
    'x-csrf-token': 'csrf',
  })),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockRouterReplace }),
}));

vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({ signOut: mockSignOut }),
}));

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useSessionSnapshot: () => () => ({
    userId: 'native-user-1',
    sessionId: 'session-1',
    isCurrent: () => true,
    getToken: async () => 'captured-token',
  }),
}));

vi.mock('@shared/stores/authentication-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { id: 'user-1' }, logout: mockLogout }),
  applyCacheScope: vi.fn(),
  cleanupAllStores: vi.fn(),
}));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: mockAddCsrfHeaders,
}));

vi.mock('../components/Settings/ApiKeys', () => ({
  ApiKeysManager: () => <div>Scoped API key manager</div>,
  ApiKeysPanel: () => null,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function renderAccountSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AccountSection />
    </QueryClientProvider>,
  );
}

function serve(refunds: () => Response | Promise<Response>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === '/api/settings/sessions') return jsonResponse({ sessions: [], totalCount: 0 });
    if (url === '/api/user/delete-account' && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({
        pending: false,
        canCancel: false,
        requestedAt: null,
        scheduledFor: null,
      });
    }
    if (url === '/api/billing/refund-requests') return refunds();
    return jsonResponse({}, 404);
  });
}

async function openDelete() {
  await waitFor(() => expect(screen.getByTestId('delete-account-trigger')).toBeEnabled());
  fireEvent.click(screen.getByTestId('delete-account-trigger'));
  return screen.findByRole('alertdialog');
}

const REQUEST = {
  id: 'r-1',
  chargeId: 'ch_1',
  chargeKind: 'plan',
  chargeAmountCents: 800,
  chargeCurrency: 'usd',
  chargeCreatedAt: '2026-12-13T10:00:00.000Z',
  reason: 'accidental_purchase',
  details: null,
  assessment: 'needs_review',
  assessedRefundCents: 800,
  refundAmountCents: null,
  decisionNote: null,
  decidedAt: null,
  createdAt: '2026-12-13T10:01:00.000Z',
};

describe('AccountSection · delete account with a pending refund request (D-2026-12-13-12)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('names what happens to a pending refund request', async () => {
    serve(() => jsonResponse({ requests: [{ ...REQUEST, status: 'pending' }], charges: [] }));
    renderAccountSection();
    const dialog = await openDelete();
    await waitFor(() => expect(dialog).toHaveTextContent(PENDING_REFUND_DELETION_NOTICE));
    expect(PENDING_REFUND_DELETION_NOTICE).toBe(
      'Your pending refund request will be closed and can no longer be reviewed after your account is deleted.',
    );
  });

  it.each([
    [
      'there is no pending request',
      () => jsonResponse({ requests: [{ ...REQUEST, status: 'refunded' }], charges: [] }),
    ],
    ['the read fails', () => jsonResponse({ error: 'unavailable' }, 503)],
    ['the request never answers', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('adds nothing and still lets deletion go ahead when %s', async (_label, refunds) => {
    serve(refunds);
    renderAccountSection();
    const dialog = await openDelete();
    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/billing/refund-requests',
        expect.anything(),
      ),
    );
    expect(dialog).not.toHaveTextContent(PENDING_REFUND_DELETION_NOTICE);
    fireEvent.change(screen.getByTestId('delete-confirm-input'), { target: { value: 'DELETE' } });
    expect(screen.getByTestId('delete-account-confirm')).toBeEnabled();
  });
});
