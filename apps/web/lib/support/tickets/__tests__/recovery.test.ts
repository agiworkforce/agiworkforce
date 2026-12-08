import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  readEnrolledAt: vi.fn(),
  emitIdentitySecurityEvent: vi.fn(),
  insertTicket: vi.fn(),
  resolveSupportPriority: vi.fn(),
  sendSupportEmail: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: mocks.query }),
}));
vi.mock('@/lib/server/account-security/store', async (importOriginal) => ({
  ...(await importOriginal<StoreModule2>()),
  readEnrolledAt: mocks.readEnrolledAt,
}));
vi.mock('@/lib/services/identity-events', async (importOriginal) => ({
  ...(await importOriginal<IdentityEventsModule>()),
  emitIdentitySecurityEvent: mocks.emitIdentitySecurityEvent,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: vi.fn(),
}));
vi.mock('@/lib/server/session-revocation', async (importOriginal) => ({
  ...(await importOriginal<SessionRevocationModule>()),
  finishIntentRevocation: vi.fn(),
  revokeEveryOtherSession: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(),
}));
vi.mock('@/lib/server/incident/dispatch', async (importOriginal) => ({
  ...(await importOriginal<DispatchModule>()),
  notifyIncident: vi.fn(),
}));
vi.mock('@/lib/support/handoff/priority', async (importOriginal) => ({
  ...(await importOriginal<PriorityModule>()),
  resolveSupportPriority: mocks.resolveSupportPriority,
}));
vi.mock('../store', async (importOriginal) => ({
  ...(await importOriginal<StoreModule>()),
  insertTicket: mocks.insertTicket,
}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendClientModule>()),
  sendSupportEmail: mocks.sendSupportEmail,
}));

import { RECOVERY_TICKET_SUBJECT } from '@agiworkforce/cloud-contracts/support';
import { submitAccountRecoveryRequest } from '../recovery';
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type StoreModule2 = typeof import('@/lib/server/account-security/store');
type IdentityEventsModule = typeof import('@/lib/services/identity-events');
type IdentityModule = typeof import('@/lib/server/identity');
type SessionRevocationModule = typeof import('@/lib/server/session-revocation');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type DispatchModule = typeof import('@/lib/server/incident/dispatch');
type PriorityModule = typeof import('@/lib/support/handoff/priority');
type StoreModule = typeof import('../store');
type ResendClientModule = typeof import('@/lib/support/handoff/resend-client');

const CONTACT = 'stranger@mail.example';

function recoveryRequest(accountEmail: string) {
  return {
    accountEmail,
    contactEmail: CONTACT,
    lost: 'password' as const,
    details: 'The reset email never arrives.',
    request: new Request('https://app.test/api/support/recovery', { method: 'POST' }),
  };
}

function mailedAddresses(): unknown[] {
  return mocks.sendSupportEmail.mock.calls.map(([input]) => (input as { to: unknown }).to);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readEnrolledAt.mockResolvedValue(null);
  mocks.resolveSupportPriority.mockResolvedValue({ priority: 'normal', supportTier: null });
  mocks.sendSupportEmail.mockResolvedValue({ delivered: true, messageId: 'm-1' });
  mocks.insertTicket.mockImplementation(async (input: { subject: string; message: string }) => ({
    id: 'ticket-1',
    subject: input.subject,
    message: input.message,
    status: 'open',
    priority: 'normal',
    supportTier: null,
    handoffSessionId: null,
    diagnostics: null,
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    resolvedAt: null,
  }));
});

describe('submitAccountRecoveryRequest', () => {
  it('files a ticket for a live account without mailing the caller-chosen address', async () => {
    mocks.query.mockResolvedValue([{ id: 'user_1', account_status: 'active' }]);

    await submitAccountRecoveryRequest(recoveryRequest('owner@example.com'));

    expect(mocks.insertTicket).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user_1', subject: RECOVERY_TICKET_SUBJECT }),
    );
    expect(mailedAddresses()).not.toContain(CONTACT);
  });

  it('mails the caller-chosen address nothing when no account matches', async () => {
    mocks.query.mockResolvedValue([]);

    await submitAccountRecoveryRequest(recoveryRequest('nobody@example.com'));

    expect(mocks.insertTicket).not.toHaveBeenCalled();
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
  });
});
