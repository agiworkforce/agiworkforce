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
  getRecoveryCase: vi.fn(),
  moveBillingEmail: vi.fn(),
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
vi.mock('@/lib/server/refresh-token-family', async (importOriginal) => ({
  ...(await importOriginal<RefreshTokenFamilyModule>()),
  revokeEveryDeviceRefreshCredential: vi.fn(async () => 0),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(),
  logSecurityEvent: vi.fn(),
}));
vi.mock('@/lib/server/incident/dispatch', async (importOriginal) => ({
  ...(await importOriginal<DispatchModule>()),
  notifyIncident: vi.fn(),
}));
vi.mock('@/lib/support/handoff/priority', async (importOriginal) => ({
  ...(await importOriginal<PriorityModule>()),
  resolveSupportPriority: mocks.resolveSupportPriority,
}));
vi.mock('@/lib/services/billing-account-email', () => ({
  moveBillingEmail: mocks.moveBillingEmail,
}));
vi.mock('../store', async (importOriginal) => ({
  ...(await importOriginal<StoreModule>()),
  getRecoveryCase: mocks.getRecoveryCase,
}));
vi.mock('../intake', async (importOriginal) => ({
  ...(await importOriginal<IntakeModule>()),
  openCaseFromIntake: mocks.insertTicket,
}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendClientModule>()),
  sendSupportEmail: mocks.sendSupportEmail,
}));

import { RECOVERY_TICKET_SUBJECT } from '@agiworkforce/cloud-contracts/support';
import { getIdentityProvider } from '@/lib/server/identity';
import { finishIntentRevocation, revokeEveryOtherSession } from '@/lib/server/session-revocation';
import { completeAccountRecovery, submitAccountRecoveryRequest } from '../recovery';
type StoreModule = typeof import('../store');
type RefreshTokenFamilyModule = typeof import('@/lib/server/refresh-token-family');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type StoreModule2 = typeof import('@/lib/server/account-security/store');
type IdentityEventsModule = typeof import('@/lib/services/identity-events');
type IdentityModule = typeof import('@/lib/server/identity');
type SessionRevocationModule = typeof import('@/lib/server/session-revocation');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type DispatchModule = typeof import('@/lib/server/incident/dispatch');
type PriorityModule = typeof import('@/lib/support/handoff/priority');
type IntakeModule = typeof import('../intake');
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
  mocks.insertTicket.mockResolvedValue({
    ticketId: 'ticket-1',
    conversationId: 'conversation-1',
    reference: 'AGI-20261205-ABCDEF12',
    created: true,
    commitment: null,
  });
});

describe('submitAccountRecoveryRequest', { timeout: 20_000 }, () => {
  it('opens a case about the account that whoever is signed in to it cannot read, without mailing the caller-chosen address', async () => {
    mocks.query.mockResolvedValue([{ id: 'user_1', account_status: 'active' }]);

    await submitAccountRecoveryRequest(recoveryRequest('owner@example.com'));

    expect(mocks.insertTicket).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        owner: {
          ownerSessionKey: expect.stringMatching(/^recovery:[0-9a-f]{64}$/),
          ownerUserId: null,
        },
        subjectUserId: 'user_1',
        via: 'signed_out',
        contactEmail: CONTACT,
        title: RECOVERY_TICKET_SUBJECT,
        escalationReason: 'recovery',
        category: 'account_access',
      }),
    );
    expect(mailedAddresses()).not.toContain(CONTACT);
  });

  it('returns once the case is stored, and tells the owner only when the caller runs it', async () => {
    mocks.query.mockResolvedValue([{ id: 'user_1', account_status: 'active' }]);

    const tellTheOwner = await submitAccountRecoveryRequest(recoveryRequest('owner@example.com'));
    expect(mocks.emitIdentitySecurityEvent).not.toHaveBeenCalled();

    await tellTheOwner?.();
    expect(mocks.emitIdentitySecurityEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: 'user_1',
        event: 'recovery_requested',
        subjectRef: 'ticket-1',
      }),
    );
  });

  it('fails when the case cannot be stored, so the caller never answers "received"', async () => {
    mocks.query.mockResolvedValue([{ id: 'user_1', account_status: 'active' }]);
    mocks.insertTicket.mockRejectedValue(new Error('database down'));

    await expect(
      submitAccountRecoveryRequest(recoveryRequest('owner@example.com')),
    ).rejects.toThrow('database down');
  });

  it('mails the caller-chosen address nothing when no account matches', async () => {
    mocks.query.mockResolvedValue([]);

    await expect(
      submitAccountRecoveryRequest(recoveryRequest('nobody@example.com')),
    ).resolves.toBeNull();

    expect(mocks.insertTicket).not.toHaveBeenCalled();
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
  });
});

describe('completeAccountRecovery', () => {
  it('moves the billing address along with the sign-in address', async () => {
    mocks.query.mockResolvedValue([]);
    mocks.getRecoveryCase.mockResolvedValue({
      id: 'ticket-1',
      userId: 'user_1',
      status: 'open',
      subject: RECOVERY_TICKET_SUBJECT,
      escalationReason: 'recovery',
      conversationId: null,
    });
    const identity = {
      getUser: vi.fn(async () => ({
        primaryEmailAddressId: 'email_old',
        linkedAccounts: [],
        emailAddresses: [
          { id: 'email_old', emailAddress: 'lost@example.com', verified: true },
          { id: 'email_new', emailAddress: 'New@example.com', verified: true },
        ],
      })),
      setPrimaryEmailAddress: vi.fn(async () => undefined),
      removeEmailAddress: vi.fn(async () => undefined),
    };
    vi.mocked(getIdentityProvider).mockReturnValue(identity as never);
    vi.mocked(revokeEveryOtherSession).mockResolvedValue({
      ended: [],
      failed: [],
      incomplete: false,
    } as never);
    vi.mocked(finishIntentRevocation).mockResolvedValue(true);

    await completeAccountRecovery({
      ticketId: 'ticket-1',
      staffUserId: 'staff_1',
      action: 'replace_email',
      email: 'New@example.com',
      request: new Request('https://app.test/api/admin/recovery', { method: 'POST' }),
    });

    expect(identity.setPrimaryEmailAddress).toHaveBeenCalledWith('user_1', 'email_new');
    expect(mocks.moveBillingEmail).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      userId: 'user_1',
      previousEmail: 'lost@example.com',
      nextEmail: 'new@example.com',
    });
  });
});
