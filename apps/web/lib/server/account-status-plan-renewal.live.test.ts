// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

type SecurityAuditModule = typeof import('@/lib/security-audit');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');

const provider = vi.hoisted(() => ({ stop: vi.fn(), restore: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  stopStripeRenewalForSuspension: provider.stop,
  restoreStripeRenewalAfterSuspension: provider.restore,
}));

import { settlePlanRenewalForAccountStatus } from './account-status-plan-renewal';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

class RollBack extends Error {}

afterAll(async () => {
  await database?.dispose();
});

beforeEach(() => {
  vi.clearAllMocks();
  provider.stop.mockResolvedValue({
    outcome: 'stopped',
    changeRemoved: false,
    retriesStopped: false,
    canceledAt: '2026-12-01T00:00:00.000Z',
  });
  provider.restore.mockResolvedValue({ outcome: 'restored', unpaid: false, canceledAt: null });
});

interface Fixture {
  tx: DatabaseAdapter;
  userId: string;
  act(action: 'suspend-user' | 'reactivate-user', minutesAgo: number): Promise<unknown>;
  storedFlag(): Promise<boolean | undefined>;
}

async function inRolledBackTransaction(run: (fixture: Fixture) => Promise<void>): Promise<void> {
  const userId = `qa-plan-status-${randomUUID()}`;
  await database!
    .transaction(async (tx) => {
      await tx.execute('insert into public.profiles (id, email) values ($1, $2)', [
        userId,
        `${userId}@example.test`,
      ]);
      await tx.execute(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id,
            cancel_at_period_end)
         values ($1, 'premium', 'active', $2, 'sub_live1', false)`,
        [userId, `cus_${userId}`],
      );
      await run({
        tx,
        userId,
        act: async (action, minutesAgo) => {
          const status = action === 'suspend-user' ? 'suspended' : 'active';
          await tx.execute('update public.profiles set account_status = $2 where id = $1', [
            userId,
            status,
          ]);
          const [row] = await tx.query<{ id: string }>(
            `insert into public.admin_account_actions
               (user_id, action, account_status, provider_status, requested_by_user_id, created_at)
             values ($1, $2, $3, 'not_required', 'operator', now() - make_interval(mins => $4))
             returning id`,
            [userId, action, status, minutesAgo],
          );
          return settlePlanRenewalForAccountStatus(tx, userId, status, row!.id);
        },
        storedFlag: async () =>
          (
            await tx.query<{ flag: boolean }>(
              'select cancel_at_period_end as flag from public.subscriptions where user_id = $1',
              [userId],
            )
          )[0]?.flag,
      });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('the stored plan of a suspended account on Postgres', () => {
  it('follows the suspension and the reactivation', async () => {
    await inRolledBackTransaction(async ({ act, storedFlag }) => {
      await act('suspend-user', 2);
      expect(await storedFlag()).toBe(true);
      await act('reactivate-user', 1);
      expect(await storedFlag()).toBe(false);
    });
  });

  it('keeps the flag that marks a dispute hold until the dispute has closed', async () => {
    await inRolledBackTransaction(async ({ tx, userId, act, storedFlag }) => {
      await tx.execute(
        `insert into public.billing_disputes
           (id, user_id, stripe_customer_id, charge_id, amount_cents, currency, stripe_status,
            opened_at)
         values ($1, $2, $3, 'ch_1', 100, 'usd', 'needs_response', now())`,
        [`dp_${userId}`, userId, `cus_${userId}`],
      );
      await tx.execute(
        `update public.subscriptions set status = 'past_due', cancel_at_period_end = true
          where user_id = $1`,
        [userId],
      );

      await act('suspend-user', 2);
      expect(await act('reactivate-user', 1)).toMatchObject({
        status: 'restored',
        message: expect.stringContaining('card dispute'),
      });
      expect(await storedFlag()).toBe(true);
    });
  });

  it('drops an earlier tag only when the account was open again before', async () => {
    await inRolledBackTransaction(async ({ act }) => {
      await act('suspend-user', 4);
      await act('suspend-user', 3);
      await act('reactivate-user', 2);
      await act('suspend-user', 1);
      expect(provider.stop.mock.calls.map((call) => call[2])).toEqual([false, false, true]);
    });
  });
});
