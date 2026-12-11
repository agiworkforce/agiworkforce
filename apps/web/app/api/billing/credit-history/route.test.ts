import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockGetUserScopedDb, mockQuery } = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { GET } from './route';
import { MfaRequiredError } from '@/lib/mfa-policy-gate';
import { listCanonicalModels } from '@agiworkforce/types';

function req(url = 'http://localhost:3000/api/billing/credit-history') {
  return new Request(url) as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUserScopedDb.mockResolvedValue({
    db: { query: mockQuery },
    userId: 'user-1',
    organizationId: null,
  });
});

describe('GET /api/billing/credit-history', () => {
  it('scopes the ledger query to the caller through the rls-scoped connection', async () => {
    mockQuery.mockResolvedValue([
      {
        id: 'tx-1',
        transaction_type: 'purchase',
        amount_cents: 1000,
        description: null,
        metadata: null,
        created_at: '2026-06-01T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(mockGetUserScopedDb).toHaveBeenCalledWith(expect.anything());
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1', 50, 0]);
    const body = (await response.json()) as { transactions: unknown[]; has_more: boolean };
    expect(body.transactions).toHaveLength(1);
    expect(body.has_more).toBe(false);
  });

  it('lists only credits: no spending the plan paid for and no revoked plan allowance', async () => {
    mockQuery.mockResolvedValue([]);

    await GET(req());

    const sql = String(mockQuery.mock.calls[0]?.[0]);
    expect(sql).toContain(`transaction_type <> 'deduction' or metadata->>'is_overage' = 'true'`);
    expect(sql).toContain(`transaction_type <> 'refund' or metadata->>'top_up_refund' = 'true'`);
  });

  it('labels a usage debit by the model and hides the route it was reserved against', async () => {
    const model = listCanonicalModels()[0];
    if (!model) throw new Error('The registry must list a canonical model');
    mockQuery.mockResolvedValue([
      {
        id: 'tx-2',
        transaction_type: 'deduction',
        amount_cents: 3,
        description: `Managed usage reservation: ${model.provider}/${model.id}`,
        metadata: null,
        created_at: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'tx-3',
        transaction_type: 'deduction',
        amount_cents: 1,
        description: 'Managed usage actual-cost reconciliation',
        metadata: null,
        created_at: '2026-06-01T00:00:01.000Z',
      },
      {
        id: 'tx-4',
        transaction_type: 'purchase',
        amount_cents: 1000,
        description: null,
        metadata: null,
        created_at: '2026-06-01T00:00:02.000Z',
      },
    ]);

    const response = await GET(req());
    const body = (await response.json()) as { transactions: Array<{ label: string | null }> };

    expect(body.transactions.map((row) => row.label)).toEqual([
      `Usage: ${model.name}`,
      'Usage adjustment',
      'Credits purchased',
    ]);
  });

  it('rejects when authentication fails', async () => {
    mockGetUserScopedDb.mockRejectedValue(new Error('unauthorized'));

    const response = await GET(req());

    expect(response.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('surfaces an mfa policy denial as a 403 instead of a generic 401', async () => {
    mockGetUserScopedDb.mockRejectedValue(
      new MfaRequiredError('Your workspace requires two-factor authentication.'),
    );

    const response = await GET(req());

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('MFA_REQUIRED');
    expect(body.error.message).toBe('Your workspace requires two-factor authentication.');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('states every row in credits and names what it was spent on', async () => {
    const model = listCanonicalModels()[0];
    if (!model) throw new Error('The registry must list a canonical model');
    mockQuery.mockResolvedValue([
      {
        id: 'tx-2',
        transaction_type: 'deduction',
        amount_cents: 3,
        description: `Managed usage reservation: openai/${model.id}`,
        metadata: {
          quotaFeature: 'chat',
          reservedModel: model.id,
          servedProvider: 'a-gateway',
          servedModel: 'a-route-model',
        },
        created_at: '2026-06-02T00:00:00.000Z',
      },
      {
        id: 'tx-3',
        transaction_type: 'purchase',
        amount_cents: 1000,
        description: null,
        metadata: null,
        created_at: '2026-06-01T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());
    const body = (await response.json()) as {
      transactions: { credits: number; feature: string | null; model: string | null }[];
    };

    expect(body.transactions[0]?.credits).toBe(-6);
    expect(body.transactions[0]?.feature).toBe('chat');
    expect(body.transactions[0]?.model).toBe(model.name);
    expect(body.transactions[1]?.credits).toBe(2_000);
    expect(body.transactions[1]?.feature).toBeNull();
    expect(JSON.stringify(body)).not.toContain('a-gateway');
    expect(JSON.stringify(body)).not.toContain('a-route-model');
  });

  it('lists a reservation and its reconciliation as one charge worth its exact credits', async () => {
    const model = listCanonicalModels()[0];
    if (!model) throw new Error('The registry must list a canonical model');
    mockQuery.mockResolvedValue([
      {
        id: 'reserve-1',
        transaction_type: 'deduction',
        amount_cents: 0,
        amount_microusd: '1000',
        description: `Managed usage reservation: openai/${model.id}`,
        metadata: { managed_usage_request_id: 'req-1' },
        created_at: '2026-11-26T04:28:33.961Z',
      },
    ]);

    const response = await GET(req());
    const body = (await response.json()) as {
      transactions: { label: string | null; credits: number }[];
    };

    const sql = String(mockQuery.mock.calls[0]?.[0]);
    expect(sql).toContain("metadata->>'managed_usage_request_id'");
    expect(sql).toContain('group by entry_key');
    expect(body.transactions).toHaveLength(1);
    expect(body.transactions[0]?.label).toBe(`Usage: ${model.name}`);
    expect(body.transactions[0]?.credits).toBeCloseTo(-0.2);
  });

  it('projects each row as its effect on the balance, so a released reservation reads as credit back', async () => {
    const row = (id: string, transaction_type: string, amount_cents: number) => ({
      id,
      transaction_type,
      amount_cents,
      description: null,
      metadata: null,
      created_at: '2026-11-10T00:00:00.000Z',
    });
    mockQuery.mockResolvedValue([
      row('reserve', 'deduction', 10),
      row('release', 'deduction', -10),
      row('settled-even', 'deduction', 0),
      row('purchase', 'purchase', 500),
      row('bonus', 'bonus', 50),
      row('revoked', 'refund', -200),
      row('correction', 'adjustment', -7),
    ]);

    const response = await GET(req());
    const body = (await response.json()) as {
      transactions: {
        id: string;
        amount_cents: number;
        balance_effect_cents: number;
        credits: number;
      }[];
    };

    expect(
      body.transactions.map(({ id, amount_cents, balance_effect_cents, credits }) => ({
        id,
        amount_cents,
        balance_effect_cents,
        credits,
      })),
    ).toEqual([
      { id: 'reserve', amount_cents: 10, balance_effect_cents: -10, credits: -20 },
      { id: 'release', amount_cents: -10, balance_effect_cents: 10, credits: 20 },
      { id: 'settled-even', amount_cents: 0, balance_effect_cents: 0, credits: 0 },
      { id: 'purchase', amount_cents: 500, balance_effect_cents: 500, credits: 1_000 },
      { id: 'bonus', amount_cents: 50, balance_effect_cents: 50, credits: 100 },
      { id: 'revoked', amount_cents: -200, balance_effect_cents: -200, credits: -400 },
      { id: 'correction', amount_cents: -7, balance_effect_cents: -7, credits: -14 },
    ]);
  });

  it('admits an adjustment only when it moves bought or given credits, never a plan allowance', async () => {
    mockQuery.mockResolvedValue([]);

    await GET(req());

    const sql = String(mockQuery.mock.calls[0]?.[0]);
    expect(sql).toContain(
      `transaction_type <> 'adjustment' or (metadata->>'bonus_credit_event' is not null or metadata->>'purchased_credit_event' is not null or metadata->>'dispute_id' is not null)`,
    );
  });

  it('gives every kind of entry the history can list one plain line and never the ledger text', async () => {
    const internal = 'plan allowance reconcile';
    const row = (
      transaction_type: string,
      amount_cents: number,
      metadata: Record<string, unknown> | null,
      description: string | null = internal,
    ) => ({
      id: `${transaction_type}-${JSON.stringify(metadata)}`,
      transaction_type,
      amount_cents,
      description,
      metadata,
      created_at: '2026-06-01T00:00:00.000Z',
    });
    mockQuery.mockResolvedValue([
      row('purchase', 1000, { source: 'web' }, 'Credit top-up cs_test_123'),
      row('purchase', 500, null, 'Mobile ios refund reversed 2000000123'),
      row('refund', -500, null),
      row('bonus', 200, null, 'Referral bonus credits for joining'),
      row('bonus', 200, null, 'Promotional bonus credits'),
      row('adjustment', -200, { bonus_credit_event: 'revoke:g1' }),
      row('adjustment', -200, { bonus_credit_event: 'expire:g1' }),
      row('adjustment', -200, { purchased_credit_event: 'expire:p1' }),
      row('adjustment', -200, { purchased_credit_event: 'managed_usage_prior_period_carry:a' }),
      row('adjustment', 200, { purchased_credit_event: 'managed_usage_prior_period_carry:b' }),
      row(
        'adjustment',
        -900,
        { dispute_id: 'dp_1', top_up_microusd: 9_000_000 },
        'Dispute revocation dp_1',
      ),
      row(
        'adjustment',
        900,
        { dispute_id: 'dp_1', same_period: false },
        'Dispute restoration dp_1',
      ),
      row('deduction', 3, { is_overage: 'true' }, 'Managed usage reservation release'),
    ]);

    const response = await GET(req());
    const body = (await response.json()) as {
      transactions: Array<{ label: string; description?: unknown }>;
    };

    expect(body.transactions.map((entry) => entry.label)).toEqual([
      'Credits purchased',
      'Credits restored after a store refund was reversed',
      'Credits removed after a refund',
      'Bonus credits for joining through a referral',
      'Bonus credits added',
      'Bonus credits removed',
      'Bonus credits expired',
      'Purchased credits expired',
      'Purchased credits moved to the next billing period',
      'Purchased credits carried over from the previous billing period',
      'Credits removed after a payment dispute',
      'Credits restored after a payment dispute',
      'Usage credits returned',
    ]);
    expect(JSON.stringify(body)).not.toContain(internal);
    expect(body.transactions.every((entry) => !('description' in entry))).toBe(true);
  });

  it('lists a dispute revocation at its purchased share, never the whole balance it revoked', async () => {
    mockQuery.mockResolvedValue([
      {
        id: 'dispute-1',
        transaction_type: 'adjustment',
        amount_cents: -4500,
        amount_microusd: -45_000_000,
        description: 'Dispute revocation dp_1',
        metadata: { dispute_id: 'dp_1', top_up_microusd: 5_000_000 },
        created_at: '2026-06-01T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());
    const [entry] = (await response.json()).transactions;

    expect(entry).toMatchObject({
      label: 'Credits removed after a payment dispute',
      credits: -1000,
      amount_cents: -500,
      balance_effect_cents: -500,
    });
  });

  it('leaves out a dispute that moved plan allowance only, as it does a plan refund', async () => {
    mockQuery.mockResolvedValue([
      {
        id: 'dispute-2',
        transaction_type: 'adjustment',
        amount_cents: -4500,
        amount_microusd: -45_000_000,
        description: 'Dispute revocation dp_2',
        metadata: { dispute_id: 'dp_2', top_up_microusd: 0 },
        created_at: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'dispute-3',
        transaction_type: 'adjustment',
        amount_cents: 4500,
        amount_microusd: 45_000_000,
        description: 'Dispute restoration dp_2',
        metadata: { dispute_id: 'dp_2', same_period: true },
        created_at: '2026-06-02T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());
    const { transactions } = await response.json();

    expect(transactions).toEqual([]);
  });

  it('takes direction from the exact amount, so a sub-cent posting is not read as zero', async () => {
    const row = (microusd: number, metadata: Record<string, unknown>) => ({
      id: `sub-cent-${microusd}`,
      transaction_type: 'adjustment',
      amount_cents: 0,
      amount_microusd: microusd,
      description: null,
      metadata,
      created_at: '2026-06-01T00:00:00.000Z',
    });
    mockQuery.mockResolvedValue([
      row(-2_000, { purchased_credit_event: 'managed_usage_prior_period_carry:a' }),
      row(2_000, { purchased_credit_event: 'managed_usage_prior_period_carry:b' }),
    ]);

    const response = await GET(req());
    const { transactions } = await response.json();

    expect(transactions.map((entry: { label: string }) => entry.label)).toEqual([
      'Purchased credits moved to the next billing period',
      'Purchased credits carried over from the previous billing period',
    ]);
  });

  it('lists a restoration into a later period at its amount, because only purchased credits went back', async () => {
    mockQuery.mockResolvedValue([
      {
        id: 'restore-later',
        transaction_type: 'adjustment',
        amount_cents: 500,
        amount_microusd: 5_000_000,
        description: 'Dispute restoration dp_1',
        metadata: { dispute_id: 'dp_1', same_period: false },
        created_at: '2026-06-02T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());
    const [entry] = (await response.json()).transactions;

    expect(entry).toMatchObject({
      label: 'Credits restored after a payment dispute',
      credits: 1000,
      amount_cents: 500,
    });
  });

  it('reads the direction of a dispute entry from the exact amount, not the rounded cents', async () => {
    mockQuery.mockResolvedValue([
      {
        id: 'dispute-sub-cent-out',
        transaction_type: 'adjustment',
        amount_cents: 0,
        amount_microusd: -3000,
        description: 'Dispute revocation dp_9',
        metadata: { dispute_id: 'dp_9', top_up_microusd: 3000 },
        created_at: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'dispute-sub-cent-back',
        transaction_type: 'adjustment',
        amount_cents: 0,
        amount_microusd: 3000,
        description: 'Dispute restoration dp_9',
        metadata: { dispute_id: 'dp_9', same_period: false },
        created_at: '2026-06-02T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());
    const [removed, restored] = (await response.json()).transactions;

    expect(removed).toMatchObject({ label: 'Credits removed after a payment dispute' });
    expect(removed.credits).toBeLessThan(0);
    expect(restored).toMatchObject({ label: 'Credits restored after a payment dispute' });
    expect(restored.credits).toBeGreaterThan(0);
    expect(restored.credits).toBe(-removed.credits);
  });

  it('nets a dispute won in the same period: the restoration lists the share the revocation recorded', async () => {
    mockQuery.mockResolvedValue([
      {
        id: 'out',
        transaction_type: 'adjustment',
        amount_cents: -2250,
        amount_microusd: -22_500_000,
        description: 'Dispute revocation dp_5',
        metadata: { dispute_id: 'dp_5', top_up_microusd: 12_500_000 },
        created_at: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'back',
        transaction_type: 'adjustment',
        amount_cents: 2250,
        amount_microusd: 22_500_000,
        description: 'Dispute restoration dp_5',
        metadata: { dispute_id: 'dp_5', same_period: true, revoked_top_up_microusd: '12500000' },
        created_at: '2026-06-02T00:00:00.000Z',
      },
    ]);

    const response = await GET(req());
    const [removed, restored] = (await response.json()).transactions;

    expect(removed.credits).toBe(-2500);
    expect(restored.credits).toBe(2500);
    expect(removed.credits + restored.credits).toBe(0);
  });

  it('gives a restoration the purchased share its revocation recorded', async () => {
    mockQuery.mockResolvedValue([]);

    await GET(req());

    const sql = String(mockQuery.mock.calls[0]?.[0]);
    expect(sql).toContain(`description like 'Dispute restoration %'`);
    expect(sql).toContain(`revoked.description like 'Dispute revocation %'`);
    expect(sql).toContain(`'revoked_top_up_microusd'`);
  });
});
