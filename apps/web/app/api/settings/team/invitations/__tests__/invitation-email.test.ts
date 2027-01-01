import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ResendClientModule = typeof import('@/lib/support/handoff/resend-client');
type QuotaModule = typeof import('@/lib/services/tier-unit-quota-service');

const mocks = vi.hoisted(() => ({ send: vi.fn(), query: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendClientModule>()),
  sendTransactionalEmail: mocks.send,
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<QuotaModule>()),
  assertFreeDailyAllowance: vi.fn(async () => undefined),
}));

import { sendInvitationEmail } from '../invitation-email';

async function sentInvitation(role = 'member') {
  await sendInvitationEmail({
    to: 'new.person@example.test',
    token: 'token-fixture',
    role,
    organizationName: 'Northwind',
    expiresAt: '2027-01-08T00:00:00.000Z',
    sender: { db: { query: mocks.query } as never, userId: 'user-admin' },
  });
  return mocks.send.mock.calls[0]![0] as { text: string; html: string };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RESEND_API_KEY', 'resend-key-fixture');
  vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', 'notify@example.test');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.test');
  mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'message' });
});

afterEach(() => vi.unstubAllEnvs());

describe('the invitation e-mail', () => {
  it('names the person who invited, with their address, on one line', async () => {
    mocks.query.mockResolvedValue([
      { display_name: 'Ana\nLima <b>', email: 'ana@northwind.example' },
    ]);

    const sent = await sentInvitation();

    expect(sent.text).toContain(
      'Ana Lima <b> (ana@northwind.example) invited you to join Northwind as a member.',
    );
    expect(sent.html).toContain('Ana Lima &lt;b&gt; (ana@northwind.example)');
  });

  it('uses the address alone when the inviter has no name', async () => {
    mocks.query.mockResolvedValue([{ display_name: null, email: 'ana@northwind.example' }]);

    expect((await sentInvitation('admin')).text).toContain(
      'ana@northwind.example invited you to join Northwind as an admin.',
    );
  });

  it('is still sent when the inviter cannot be read', async () => {
    mocks.query.mockRejectedValue(new Error('unreadable'));

    expect((await sentInvitation()).text).toContain(
      'You have been invited to join Northwind as a member.',
    );
  });
});
