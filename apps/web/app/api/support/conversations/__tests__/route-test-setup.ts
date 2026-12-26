/**
 * Shared mocks and fixtures for the support conversation route tests. Importing
 * this module registers the mocks, so import it before any route module.
 */
import { vi, type Mock } from 'vitest';
import { NextRequest } from 'next/server';

type AccessTokenModule = typeof import('@/lib/support/conversation/access-token');
type StoreModule = typeof import('@/lib/support/conversation/store');
type NextServerModule = typeof import('next/server');
type RateLimitModule = typeof import('@/lib/rate-limit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

type MockName =
  | 'getOptionalAuthUser'
  | 'requireCsrfToken'
  | 'withRateLimit'
  | 'requireHumanCaller'
  | 'after'
  | 'claimAnonymousConversation'
  | 'listClaimableConversations'
  | 'listOwnedConversations'
  | 'createConversation'
  | 'expireStaleAssistantTurn'
  | 'claimAssistantTurn'
  | 'listMessageRows'
  | 'ownerKeyFromAccessToken'
  | 'sendCustomerMessage'
  | 'recordFeedback'
  | 'escalateConversation'
  | 'closeCustomerConversation'
  | 'requireOwnedConversation'
  | 'resolveTurnViewer'
  | 'runAssistantTurns'
  | 'dispatchSupportNotificationsAfterResponse';
type RouteMock = Mock<(...args: unknown[]) => unknown>;

const hoisted = vi.hoisted(
  () =>
    ({
      getOptionalAuthUser: vi.fn(async () => null as { userId: string } | null),
      requireCsrfToken: vi.fn(async () => null as unknown),
      withRateLimit: vi.fn(async () => null as unknown),
      requireHumanCaller: vi.fn(async () => undefined),
      after: vi.fn(),
      claimAnonymousConversation: vi.fn(async () => 'claimed' as 'claimed' | 'already' | null),
      listClaimableConversations: vi.fn(async () => [] as unknown[]),
      listOwnedConversations: vi.fn(async () => [] as unknown[]),
      createConversation: vi.fn(),
      expireStaleAssistantTurn: vi.fn(async () => false),
      claimAssistantTurn: vi.fn(async () => null),
      listMessageRows: vi.fn(async () => [] as unknown[]),
      ownerKeyFromAccessToken: vi.fn(async () => null as string | null),
      sendCustomerMessage: vi.fn(),
      recordFeedback: vi.fn(async () => undefined),
      escalateConversation: vi.fn(),
      closeCustomerConversation: vi.fn(),
      requireOwnedConversation: vi.fn(),
      resolveTurnViewer: vi.fn(async () => ({
        isSignedIn: false,
        userId: null,
        organizationId: null,
      })),
      runAssistantTurns: vi.fn(async () => undefined),
      dispatchSupportNotificationsAfterResponse: vi.fn(),
    }) as unknown as Record<MockName, RouteMock>,
);

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: hoisted.after,
}));
vi.mock('@/lib/api-auth', () => ({ getOptionalAuthUser: hoisted.getOptionalAuthUser }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: hoisted.requireCsrfToken }));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: hoisted.withRateLimit,
}));
vi.mock('@/lib/rate-limit-network', () => ({
  clientNetworkRateLimitIdentifier: () => 'ip:203.0.113.0',
  networkOf: (ip: string) => ip,
}));
vi.mock('@/lib/security/bot-challenge', () => ({ requireHumanCaller: hoisted.requireHumanCaller }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ transaction: (fn: (tx: unknown) => unknown) => fn({}) }),
}));
vi.mock('@/lib/support/conversation/store', async (importOriginal) => ({
  ...(await importOriginal<StoreModule>()),
  claimAnonymousConversation: hoisted.claimAnonymousConversation,
  listClaimableConversations: hoisted.listClaimableConversations,
  listOwnedConversations: hoisted.listOwnedConversations,
  createConversation: hoisted.createConversation,
  expireStaleAssistantTurn: hoisted.expireStaleAssistantTurn,
  claimAssistantTurn: hoisted.claimAssistantTurn,
  listMessageRows: hoisted.listMessageRows,
  recordFeedback: hoisted.recordFeedback,
}));
vi.mock('@/lib/support/conversation/access-token', async (importOriginal) => ({
  ...(await importOriginal<AccessTokenModule>()),
  ownerKeyFromAccessToken: hoisted.ownerKeyFromAccessToken,
}));
vi.mock('@/lib/support/conversation/service', () => ({
  sendCustomerMessage: hoisted.sendCustomerMessage,
  escalateConversation: hoisted.escalateConversation,
  closeCustomerConversation: hoisted.closeCustomerConversation,
  requireOwnedConversation: hoisted.requireOwnedConversation,
}));
vi.mock('@/lib/support/notifications/after-response', () => ({
  dispatchSupportNotificationsAfterResponse: hoisted.dispatchSupportNotificationsAfterResponse,
}));
vi.mock('@/lib/support/conversation/assistant-turn', () => ({
  resolveTurnViewer: hoisted.resolveTurnViewer,
  runAssistantTurns: hoisted.runAssistantTurns,
}));

export const ID = '7d3c1f9e-2b4a-4c8e-9f1d-5a6b7c8d9e0f';
export const ANON = 'anon-1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b';
export const context = { params: Promise.resolve({ conversationId: ID }) };

export function conversationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    reference_id: 'AGI-20261213-ABCDEFGH',
    owner_user_id: null,
    owner_session_key: ANON,
    title: 'Refund question',
    status: 'active',
    handler: 'ai',
    message_seq: 1,
    surface: 'web-app',
    page_path: '/help',
    product_surface: 'web',
    contact_email: null,
    created_at: '2026-12-13T10:00:00.000Z',
    last_activity_at: '2026-12-13T10:00:00.000Z',
    assistant_pending: false,
    assistant_turn_stale: false,
    assistant_due: false,
    ticket_id: null,
    ticket_status: null,
    ticket_assigned: null,
    assignee_display_name: null,
    ticket_category: null,
    ticket_waiting_on: null,
    ticket_response_due_at: null,
    ticket_created_at: null,
    ticket_resolved_at: null,
    ticket_closed_at: null,
    ...overrides,
  };
}

export const STORED = {
  seq: 1,
  author: 'user',
  kind: 'message',
  eventType: null,
  authorDisplayName: null,
  clientMessageId: 'client-0001',
  payload: {},
  body: 'hello',
  createdAt: '2026-12-13T10:00:00.000Z',
};

export function request(
  path: string,
  init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
): NextRequest {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.body !== undefined) headers.set('content-type', 'application/json');
  return new NextRequest(`https://agiworkforce.com${path}`, {
    method: init.method ?? 'GET',
    headers,
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
}

export async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

/** The route tests' mocks, typed loosely so each test sets the values its case needs. */
export const mocks: Record<MockName, RouteMock> = hoisted;
