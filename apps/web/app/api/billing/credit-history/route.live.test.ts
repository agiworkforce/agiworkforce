// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { creditsFromMicrousd } from '@agiworkforce/types';
import { afterAll, describe, expect, it, vi } from 'vitest';

type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_BILLING_LEDGER'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null, userId: '' }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const { GET } = await import('./route');

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

const PLAN_AND_PURCHASED_MICROUSD = 30_000_000;
const PURCHASED_SHARE_MICROUSD = 12_000_000;

interface ListedTransaction {
  transaction_type: string;
  label: string;
  credits: number;
}

async function listedHistory(
  seed: (tx: DatabaseAdapter, accountId: string) => Promise<void>,
): Promise<ListedTransaction[]> {
  scope.userId = `qa-credit-history-${randomUUID()}`;
  let listed: ListedTransaction[] = [];
  await database!
    .transaction(async (tx) => {
      scope.db = tx;
      const [account] = await tx.query<{ id: string }>(
        `insert into public.token_credits (user_id, period_start, period_end)
         values ($1, now() - interval '1 day', now() + interval '29 days')
         returning id`,
        [scope.userId],
      );
      await seed(tx, account!.id);
      const response = await GET(
        new NextRequest('http://localhost:3000/api/billing/credit-history'),
      );
      expect(response.status).toBe(200);
      listed = ((await response.json()) as { transactions: ListedTransaction[] }).transactions;
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    })
    .finally(() => {
      scope.db = null;
    });
  return listed;
}

async function postAdjustment(
  tx: DatabaseAdapter,
  accountId: string,
  description: string,
  amountMicrousd: number,
  metadata: string,
  ageMinutes: number,
): Promise<void> {
  await tx.execute(
    `insert into public.credit_transactions
       (user_id, credit_account_id, transaction_type, amount_cents, amount_microusd,
        description, metadata, created_at)
     values ($1, $2::uuid, 'adjustment', $3, $4, $5, $6::jsonb, now() - make_interval(mins => $7))`,
    [
      scope.userId,
      accountId,
      Math.round(amountMicrousd / 10_000),
      amountMicrousd,
      description,
      metadata,
      ageMinutes,
    ],
  );
}

// No case stores a dispute row's metadata as an array: the two functions in migration 0299 are the
// only writers of these rows and insert jsonb_build_object, and the route's credits-only filter
// reads dispute_id from the raw column, so an array row is left out before the share is merged.
// llm-guardrail-allow: needs AGI_TEST_LIVE_BILLING_LEDGER=1 and a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml provides.
describe.skipIf(!live)('credit history read from Postgres', () => {
  it('gives a dispute restoration the purchased share its revocation recorded, so the two net', async () => {
    const disputeId = `dp_${randomUUID()}`;
    const listed = await listedHistory(async (tx, accountId) => {
      await postAdjustment(
        tx,
        accountId,
        `Dispute revocation ${disputeId}`,
        -PLAN_AND_PURCHASED_MICROUSD,
        JSON.stringify({ dispute_id: disputeId, top_up_microusd: PURCHASED_SHARE_MICROUSD }),
        2,
      );
      await postAdjustment(
        tx,
        accountId,
        `Dispute restoration ${disputeId}`,
        PLAN_AND_PURCHASED_MICROUSD,
        JSON.stringify({ dispute_id: disputeId }),
        1,
      );
    });

    expect(listed.map((entry) => entry.label)).toEqual([
      'Credits restored after a payment dispute',
      'Credits removed after a payment dispute',
    ]);
    expect(listed[0]!.credits).toBe(creditsFromMicrousd(PURCHASED_SHARE_MICROUSD));
    expect(listed[0]!.credits + listed[1]!.credits).toBe(0);
  });
});
