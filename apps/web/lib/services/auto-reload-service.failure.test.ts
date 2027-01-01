import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { formatBillingMoney, formatCredits, quoteTopUp } from '@agiworkforce/types';
import type { NormalizedPayment } from '@/lib/server/payments/domain';
type NotificationServiceModule = typeof import('@/lib/services/notification-service');
type ResendClientModule = typeof import('@/lib/support/handoff/resend-client');
type EmailServiceModule = typeof import('@/lib/services/notification-email-service');

const mocks = vi.hoisted(() => ({ send: vi.fn(), record: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendClientModule>()),
  sendTransactionalEmail: mocks.send,
}));
vi.mock('@/lib/services/notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationServiceModule>()),
  recordNotification: mocks.record,
}));
vi.mock('@/lib/services/notification-email-service', async (importOriginal) => ({
  ...(await importOriginal<EmailServiceModule>()),
  isNotificationEmailConfigured: () => true,
}));

import { failAutoReloadPayment } from './auto-reload-service';

const TAX_CENTS = 190;
const quote = quoteTopUp(20, { autoReload: true })!;
const charged = formatBillingMoney(quote.priceCents + TAX_CENTS, 'USD', { trimWholeUnits: true });

function refused(overrides: Partial<NormalizedPayment> = {}): NormalizedPayment {
  return {
    reference: 'pi_refused',
    status: 'requires_payment_method',
    amountReceived: null,
    metadata: {
      user_id: 'user_reload',
      auto_reload_attempt_id: 'attempt_1',
      price_cents: String(quote.priceCents),
      tax_cents: String(TAX_CENTS),
      top_up_units: String(quote.credits),
    },
    failureCode: 'card_declined',
    declineCode: null,
    failedCard: { brand: 'visa', last4: '4242' },
    ...overrides,
  };
}

const db = {
  query: vi.fn(async (sql: string) =>
    sql.includes('update public.auto_reload_settings')
      ? [{ amount_usd: 20, last_attempt_at: '2027-01-05T09:00:00.000Z' }]
      : [{ email: 'owner@example.test' }],
  ),
  execute: vi.fn(),
} as unknown as DatabaseAdapter;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'message' });
  mocks.record.mockResolvedValue({ recorded: true });
});

describe('the failed auto-reload e-mail', () => {
  it('names the amount, the card and the day of the charge that was refused', async () => {
    await failAutoReloadPayment(db, refused());

    const { text } = mocks.send.mock.calls[0]![0] as { text: string };
    expect(text).toContain(
      `We tried to charge ${charged} to your Visa ending in 4242 on January 5, 2027 for ${formatCredits(quote.credits)}, and the payment did not go through. Your card was declined.`,
    );
  });

  it('leaves out a card the provider did not name', async () => {
    await failAutoReloadPayment(db, refused({ failedCard: null }));

    const { text } = mocks.send.mock.calls[0]![0] as { text: string };
    expect(text).toContain(`We tried to charge ${charged} on January 5, 2027 for`);
  });

  it('claims no charge when the payment carries no figures', async () => {
    await failAutoReloadPayment(
      db,
      refused({ metadata: { user_id: 'user_reload', auto_reload_attempt_id: 'attempt_1' } }),
    );

    const { text } = mocks.send.mock.calls[0]![0] as { text: string };
    expect(text).not.toContain('We tried to charge');
    expect(text).toContain(`We tried to add ${formatCredits(quote.credits)}`);
  });

  it('says how to confirm a payment the bank wants confirmed', async () => {
    await failAutoReloadPayment(db, refused({ failureCode: 'authentication_required' }));

    const { text } = mocks.send.mock.calls[0]![0] as { text: string };
    expect(text).toContain('sign in and buy credits in Settings > Billing');
  });
});
