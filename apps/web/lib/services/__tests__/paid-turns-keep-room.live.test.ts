// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type LoggerModule = typeof import('@/lib/logger');
type PlatformLeversModule = typeof import('@/lib/feature-flags/platform-levers');
type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type CogsLedgerModule = typeof import('@/lib/services/cogs-ledger-service');
type Processed = import('@/app/api/llm/v1/chat/completions/lib/request-processor').ProcessedRequest;
type Request = Processed['llmRequest'];

/**
 * What a call holds, runs on and is charged, against real PostgreSQL: the ledger,
 * its admission and `run-hold.ts` are the real ones, the provider is a number.
 * `AGI_PAY_PER_USE_TEST_DATABASE_URL` holds the chain up to 0488.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_PAY_PER_USE_TEST_DATABASE_URL']);

const recorded = vi.hoisted(() => ({ costs: [] as Array<Record<string, unknown>> }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<PlatformLeversModule>()),
  platformLeverOn: async () => true,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: async ({ caps }: { caps: unknown }) => caps,
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<CogsLedgerModule>()),
  recordSettledProviderCost: async (event: Record<string, unknown>) => {
    recorded.costs.push(event);
  },
}));

const MODEL = getModelMetadataById(getDefaultModelFor('premium', 'chat')!)!;
const DEARER = getModelMetadataById(getDefaultModelFor('max', 'chat')!)!;
const OUTPUT_TOKENS = 8_000;
const FULL_MONTH = 10_000_000;

let db: DatabaseAdapter;
let usage: typeof import('@/lib/services/managed-usage-request-service');
let credits: typeof import('@/lib/services/prepaid-credit-service');
let scope: typeof import('@/lib/server/claimed-user-scope-db');
let life: typeof import('@/lib/services/credit-call-life');
let hold: typeof import('@/app/api/llm/v1/chat/completions/lib/run-hold');
let processor: typeof import('@/app/api/llm/v1/chat/completions/lib/request-processor');
let calculator: typeof import('@/lib/services/llm-cost-calculator');
let accounting: typeof import('@/lib/services/managed-usage-accounting-service');

let userId = '';

function pngOf(width: number, height: number): string {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

const text = (tokens: number): string =>
  'The committee will review the proposal on Thursday and send its answer by post. '.repeat(
    Math.ceil((tokens * 3.5) / 80),
  );
const ask = (content: string, extra: Partial<Request> = {}): Request =>
  ({
    model: MODEL.id,
    messages: [{ role: 'user', content }],
    max_tokens: OUTPUT_TOKENS,
    stream: true,
    ...extra,
  }) as unknown as Request;
const withParts = (parts: unknown[]): Request => {
  const request = ask('Compare these.');
  (request.messages[0] as unknown as Record<string, unknown>)['multimodal_content'] = [
    { type: 'text', text: 'Compare these.' },
    ...parts,
  ];
  return request;
};
const pictures = (count: number): Request =>
  withParts(
    Array.from({ length: count }, () => ({
      type: 'image_url',
      image_url: { url: pngOf(1_600, 1_200) },
    })),
  );
const pdf = (pages: number): Request =>
  withParts([
    {
      type: 'text',
      text: 'report.pdf',
      x_native_document: {
        filename: 'report.pdf',
        mediaType: 'application/pdf',
        data: 'JVBERi0='.repeat(20_000),
        pageCount: pages,
        extractedTextComplete: true,
        fallbackPartCount: 0,
      },
    },
  ]);
const functions = (count: number): unknown[] =>
  Array.from({ length: count }, (_, index) => ({
    type: 'function',
    function: {
      name: `tool_${index}`,
      description: 'Reads one record of the workspace by its number.',
      parameters: { type: 'object', properties: { id: { type: 'string' } } },
    },
  }));

/** The estimate the released code admits a turn on, and asks again for each step. */
function releasedEstimate(request: Request): number {
  return calculator.LLMCostCalculator.estimateListCostMicrousd(
    request.model,
    processor.estimateManagedPromptTokens(request as never),
    request.max_tokens,
  )!;
}

function turn(input: {
  request: Request;
  reservation: Processed['managedUsage'];
  estimate: number;
  creditFunded?: boolean;
}): Processed {
  return {
    provider: MODEL.provider,
    chatRequest: { model: MODEL.id },
    subscriptionTier: input.creditFunded ? credits.CREDIT_TURN_PLAN : 'premium',
    isFlagshipRequest: false,
    estimatedCostMicrousd: input.estimate,
    estimatedCostCents: 1,
    managedUsage: input.reservation,
    ...(input.creditFunded ? { creditFunded: true } : {}),
    llmRequest: input.request,
  } as unknown as Processed;
}

async function plan(tier: string, monthLeft: number): Promise<void> {
  const [subscription] = await db.query<{ id: string }>(
    `insert into public.subscriptions
       (user_id, plan_tier, status, current_period_start, current_period_end)
     values ($1, $2, 'active', now() - interval '1 day', now() + interval '29 days')
     returning id`,
    [userId, tier],
  );
  await db.execute(
    `insert into public.token_credits
       (user_id, subscription_id, period_start, period_end, credits_allocated_cents,
        credits_allocated_microusd)
     values ($1, $2, now() - interval '1 day', now() + interval '29 days', $3, $4)`,
    [userId, subscription!.id, Math.ceil(monthLeft / 10_000), monthLeft],
  );
}

async function balance(microusd: number): Promise<void> {
  await db.execute('update public.profiles set usage_credits_enabled = true where id = $1', [
    userId,
  ]);
  const accountId = await credits.openPrepaidCreditPeriod(db, userId);
  await db.query(`select add_credits_microusd($1, $2, $3, $4, 'purchase', '{}'::jsonb)`, [
    userId,
    accountId,
    microusd,
    `Credit top-up purchase cs_${randomUUID()}`,
  ]);
}

async function buyBesidePlan(microusd: number, extraUsage: boolean): Promise<void> {
  await db.execute('update public.profiles set usage_credits_enabled = $2 where id = $1', [
    userId,
    extraUsage,
  ]);
  const [account] = await db.query<{ id: string }>(
    'select id from public.token_credits where user_id = $1',
    [userId],
  );
  await db.query(`select add_credits_microusd($1, $2, $3, $4, 'purchase', '{}'::jsonb)`, [
    userId,
    account!.id,
    microusd,
    `Credit top-up purchase cs_${randomUUID()}`,
  ]);
}

async function alreadyUsed(microusd: number): Promise<void> {
  await db.execute(
    `insert into public.credit_transactions
       (user_id, credit_account_id, transaction_type, amount_microusd, metadata)
     select user_id, id, 'deduction', $2, '{}'::jsonb
       from public.token_credits where user_id = $1`,
    [userId, microusd],
  );
}

let turns = 0;
async function admit(estimate: number, creditFunded = false) {
  turns += 1;
  const reservation = await usage.reserveManagedUsageRequest({
    db: scope.createClaimedUserScopedDb(db, { userId, organizationId: null }),
    userId,
    organizationId: null,
    idempotencyKey: `turn-${turns}-${userId}`,
    requestHash: 'd'.repeat(64),
    provider: MODEL.provider,
    model: MODEL.id,
    estimatedCostMicrousd: estimate,
    planTier: creditFunded ? credits.CREDIT_TURN_PLAN : 'premium',
    isFlagship: false,
    leaseSeconds: 3_600,
    ...(creditFunded ? { funding: 'extra_usage' as const, countsAsCreditTurn: true } : {}),
  });
  await usage.markManagedUsageProviderStarted(reservation);
  return reservation;
}

const answered = (inputTokens: number, outputTokens = 1_000) => ({
  ...accounting.createObservedProviderUsage(),
  providerCalls: 1,
  inputTokens,
  outputTokens,
  providerCallObservations: [
    {
      inputTokens,
      outputTokens,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
      provider: MODEL.provider,
      model: MODEL.id,
    },
  ],
});
const priceOf = (inputTokens: number, outputTokens?: number): number =>
  Math.ceil(
    accounting.observedManagedUsageChargeMicrousd(answered(inputTokens, outputTokens), {
      provider: MODEL.provider,
      model: MODEL.id,
    }),
  );

/** One answer from admission to settlement: held, sent when covered, charged what it cost. */
async function answer(input: {
  request: Request;
  billedInputTokens: number;
  creditFunded?: boolean;
}): Promise<{ held: number; cost: number }> {
  const estimate = releasedEstimate(input.request);
  const reservation = await admit(estimate, input.creditFunded);
  const processed = turn({ ...input, reservation, estimate });
  const run = hold.createRunHold({
    processed,
    usage: accounting.createObservedProviderUsage(),
  });
  try {
    await run.cover({ step: 1, serving: processed, request: input.request });
  } catch (error) {
    await usage.finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'failed',
      actualCostMicrousd: 0,
    });
    throw error;
  }
  const held = reservation.estimatedCostMicrousd ?? 0;
  const cost = priceOf(input.billedInputTokens);
  await usage.finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'completed',
    actualCostMicrousd: cost,
  });
  return { held, cost };
}

async function ledger() {
  const [row] = await db.query<{ left: string; bought: string; counted: string }>(
    `select coalesce(sum(credits_allocated_microusd - credits_used_microusd), 0)::text as left,
            coalesce(sum(top_up_allocated_microusd), 0)::text as bought,
            (select coalesce(sum(amount_microusd), 0) from public.credit_transactions
              where user_id = $1 and transaction_type = 'deduction'
                and metadata->>'is_overage' is distinct from 'true')::text as counted
       from public.token_credits where user_id = $1`,
    [userId],
  );
  return {
    left: Number(row!.left),
    bought: Number(row!.bought),
    windowsCount: Number(row!.counted),
  };
}

const codeOf = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'served',
    (error: { code?: string }) => error.code ?? String(error),
  );

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('a paid turn keeps its room', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 6,
    });
    usage = await import('@/lib/services/managed-usage-request-service');
    credits = await import('@/lib/services/prepaid-credit-service');
    scope = await import('@/lib/server/claimed-user-scope-db');
    life = await import('@/lib/services/credit-call-life');
    hold = await import('@/app/api/llm/v1/chat/completions/lib/run-hold');
    processor = await import('@/app/api/llm/v1/chat/completions/lib/request-processor');
    calculator = await import('@/lib/services/llm-cost-calculator');
    accounting = await import('@/lib/services/managed-usage-accounting-service');
  }, 180_000);

  async function newAccount(): Promise<void> {
    userId = `keeps-room-${randomUUID()}`;
    await db.execute('insert into public.profiles (id, email) values ($1, $2)', [
      userId,
      `${userId}@example.com`,
    ]);
  }
  async function removeAccount(): Promise<void> {
    for (const table of [
      'managed_usage_requests',
      'credit_settlement_jobs',
      'credit_idempotency_keys',
      'expiring_credit_purchases',
      'credit_transactions',
      'token_credits',
      'personal_spend_limits',
      'subscriptions',
    ]) {
      await db.execute(`delete from public.${table} where user_id = $1`, [userId]);
    }
    await db.execute('delete from public.profiles where id = $1', [userId]);
  }
  beforeEach(async () => {
    recorded.costs.length = 0;
    await newAccount();
  });
  afterEach(removeAccount);
  afterAll(async () => {
    await db?.dispose();
  });

  const search = (type: string, uses?: number) => ({
    type,
    name: 'web_search',
    ...(uses === undefined ? {} : { max_uses: uses }),
  });
  const REQUESTS: Array<[string, () => Request, (Processed | null)?]> = [
    ['a short question', () => ask('What is the capital of Peru?')],
    ['100,000 tokens of text', () => ask(text(100_000))],
    ['200,000 tokens of text', () => ask(text(200_000))],
    ['1 picture', () => pictures(1)],
    ['4 pictures', () => pictures(4)],
    ['10 pictures', () => pictures(10)],
    ['14 pictures', () => pictures(14)],
    ['a PDF of 40 pages', () => pdf(40)],
    ['30 tools', () => ask('Find the record.', { tools: functions(30) })],
    ['a prompt that is cached', () => ask(text(30_000), { usePromptCache: true })],
    ['searches the provider runs', () => ask('Who won?', { tools: [search('web_search')] })],
  ];

  it('is never refused what the released code served, whatever the request and the room', async () => {
    const table: string[] = [];
    for (const [name, build] of REQUESTS) {
      const estimate = releasedEstimate(build());
      for (const [room, monthLeft, used] of [
        ['a full month', FULL_MONTH, 0],
        ['half', FULL_MONTH / 2, 0],
        ['just the released estimate', estimate, 0],
        ['less than that', estimate - 1, 0],
        ['a cent of the five-hour window', FULL_MONTH, 1_240_000],
        ['no window left', FULL_MONTH, 1_250_000],
      ] as const) {
        for (const route of ['its model', 'a dearer fallback'] as const) {
          await removeAccount();
          await newAccount();
          await plan('premium', monthLeft);
          await alreadyUsed(used);
          const released = await codeOf(admit(estimate));
          await removeAccount();
          await newAccount();
          await plan('premium', monthLeft);
          await alreadyUsed(used);
          const now = await codeOf(
            (async () => {
              const request = build();
              const processed = turn({
                request,
                estimate,
                reservation: await admit(estimate),
              });
              const run = hold.createRunHold({
                processed,
                usage: accounting.createObservedProviderUsage(),
              });
              await run.cover({ step: 1, serving: processed, request });
              if (route === 'its model') return;
              const serving = { ...processed, provider: DEARER.provider } as Processed;
              await run.cover({ step: 1, serving, request: { ...request, model: DEARER.id } });
            })(),
          );
          table.push(`${name} | ${room} | ${route} | ${released} | ${now}`);
          if (released === 'served') expect(now, `${name}, ${room}, ${route}`).toBe('served');
        }
      }
    }
    expect(table.filter((row) => row.includes('| served |'))).toHaveLength(4 * 2 * REQUESTS.length);
    const report = process.env['PAID_TURN_TABLE'];
    if (report) await writeFile(report, table.join('\n'));
  }, 180_000);

  it('holds what pictures cost, not the most they could', async () => {
    await plan('premium', FULL_MONTH);
    const request = pictures(10);
    const cost = priceOf(10 * 2_280 + 20);
    const { held } = await answer({ request, billedInputTokens: 10 * 2_280 + 20 });
    expect(held).toBeGreaterThanOrEqual(cost);
    expect(held).toBeLessThan(200_000);
  });

  it('lets a small chat run beside one with pictures and one with a long text', async () => {
    await plan('premium', FULL_MONTH);
    for (const request of [pictures(4), ask(text(100_000))]) {
      const estimate = releasedEstimate(request);
      const processed = turn({ request, estimate, reservation: await admit(estimate) });
      await hold
        .createRunHold({ processed, usage: accounting.createObservedProviderUsage() })
        .cover({ step: 1, serving: processed, request });
    }
    expect(await codeOf(admit(50_000))).toBe('served');
  });

  it('leaves an admitted turn on its plan when another chat fills the window before it is sent', async () => {
    await plan('premium', FULL_MONTH);
    await buyBesidePlan(4_000_000, true);
    const request = pictures(10);
    const estimate = releasedEstimate(request);
    const reservation = await admit(estimate);
    await alreadyUsed(1_250_000);
    const processed = turn({ request, estimate, reservation });
    await hold
      .createRunHold({ processed, usage: accounting.createObservedProviderUsage() })
      .cover({ step: 1, serving: processed, request });
    expect(reservation.estimatedCostMicrousd).toBeGreaterThan(estimate);
    const cost = priceOf(23_000);
    await usage.finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'completed',
      actualCostMicrousd: cost,
    });
    expect(await ledger()).toMatchObject({
      bought: 4_000_000,
      windowsCount: 1_250_000 + cost,
    });
  });

  it('counts a call in full although it passes the window, and refuses the next one', async () => {
    await plan('premium', FULL_MONTH);
    await alreadyUsed(1_240_000);
    const { cost } = await answer({ request: ask('Short.'), billedInputTokens: 300_000 });
    expect(cost).toBeGreaterThan(500_000);
    expect((await ledger()).windowsCount).toBe(1_240_000 + cost);
    expect(await codeOf(admit(1))).toBe('rolling_five_hour_limit_reached');
  });

  it('takes a nearly empty month to zero, counts the whole call, and records what was not paid', async () => {
    await plan('premium', 100_000);
    const { cost } = await answer({ request: ask('Short.'), billedInputTokens: 300_000 });
    expect(await ledger()).toMatchObject({ left: 0, windowsCount: cost });
    expect(await codeOf(admit(10_000))).toBe('insufficient_credits');
    expect(JSON.stringify(recorded.costs)).toContain(`"uncollectedMicrousd":${cost - 100_000}`);
  });

  it.each([1_200_000, 4_000_000])(
    'lets a prompt that costs more than expected pass %d of credits once, not again and again',
    async (microusd) => {
      await balance(microusd);
      let cost = 0;
      let calls = 0;
      for (; calls < 60; calls += 1) {
        try {
          cost += (
            await answer({
              request: ask('Short.'),
              billedInputTokens: 300_000,
              creditFunded: true,
            })
          ).cost;
        } catch (error) {
          expect(['usage_credits_spent', 'extra_usage_required']).toContain(
            (error as { code: string }).code,
          );
          break;
        }
      }
      expect(await ledger()).toMatchObject({ left: 0, bought: 0 });
      expect(cost - microusd).toBeLessThan(priceOf(300_000));
      expect(calls).toBeLessThanOrEqual(Math.ceil(microusd / priceOf(300_000)));
    },
    60_000,
  );

  describe('a plan call that costs more than expected, with credits bought', () => {
    const BOUGHT = 4_000_000;
    const EXTRA_USAGE_LIMIT = 300_000;
    const accountWith = async (extraUsage: 'off' | 'on' | 'at its limit', monthLeft: number) => {
      await plan('premium', monthLeft);
      await buyBesidePlan(BOUGHT, extraUsage !== 'off');
      if (extraUsage === 'at its limit') {
        await db.execute(
          'insert into public.personal_spend_limits (user_id, monthly_cap_microusd) values ($1, $2)',
          [userId, EXTRA_USAGE_LIMIT],
        );
      }
    };
    const boughtLeft = async () => {
      const { left, bought } = await ledger();
      return Math.min(bought, Math.max(0, left));
    };

    it.each([
      ['off', BOUGHT],
      ['on', null],
      ['at its limit', BOUGHT - EXTRA_USAGE_LIMIT],
    ] as const)(
      'at the end of the month, extra usage %s, takes only what may pay for it',
      async (extraUsage, expected) => {
        await accountWith(extraUsage, 100_000);
        const { cost } = await answer({ request: ask('Short.'), billedInputTokens: 300_000 });
        expect(await boughtLeft()).toBe(expected ?? BOUGHT + 100_000 - cost);
        expect((await ledger()).windowsCount).toBe(cost);
      },
    );

    it.each([
      ['the week', 'off', 2_490_000],
      ['the week', 'on', 2_490_000],
      ['the week', 'at its limit', 2_490_000],
      ['the five hours', 'off', 1_240_000],
      ['the five hours', 'on', 1_240_000],
      ['the five hours', 'at its limit', 1_240_000],
    ] as const)(
      'at the end of %s, extra usage %s, is paid by the month and by nothing bought',
      async (window, extraUsage, used) => {
        await accountWith(extraUsage, FULL_MONTH);
        await alreadyUsed(used);
        if (window === 'the week') {
          await db.execute(
            `update public.credit_transactions set created_at = now() - interval '6 hours'
              where user_id = $1 and transaction_type = 'deduction'`,
            [userId],
          );
        }
        const { cost } = await answer({ request: ask('Short.'), billedInputTokens: 300_000 });
        expect(await boughtLeft()).toBe(BOUGHT);
        expect(await ledger()).toMatchObject({
          left: FULL_MONTH + BOUGHT - cost,
          windowsCount: used + cost,
        });
      },
    );
  });

  describe('the places of the turns on credits', () => {
    const seen = async (secondsAgo: number) =>
      db.execute(
        `update public.managed_usage_requests
            set credit_call_seen_at = now() - make_interval(secs => $2) where user_id = $1`,
        [userId, secondsAgo],
      );

    it('come back a few minutes after two turns were lost, however long their leases are', async () => {
      await balance(4_000_000);
      await admit(10_000, true);
      await admit(10_000, true);
      await seen(120);
      expect(await codeOf(admit(10_000, true))).toBe('usage_credits_busy');
      await seen(life.CREDIT_CALL_ALIVE_SECONDS + 1);
      expect(await codeOf(admit(10_000, true))).toBe('served');
    });

    it('are kept by a long turn for as long as it runs', async () => {
      await balance(4_000_000);
      const running = [await admit(10_000, true), await admit(10_000, true)];
      const stops = running.map((reservation) => life.keepCreditCallAlive(reservation, 20));
      const bothSigned = async () => {
        const [row] = await db.query<{ signed: string }>(
          `select count(*)::text as signed from public.managed_usage_requests
            where user_id = $1 and credit_call_seen_at > now() - interval '1 minute'`,
          [userId],
        );
        expect(row!.signed).toBe('2');
      };
      for (let hour = 0; hour < 3; hour += 1) {
        await seen(3_600);
        await vi.waitFor(bothSigned);
        expect(await codeOf(admit(10_000, true))).toBe('usage_credits_busy');
      }
      for (const stop of stops) stop();
      await new Promise((resolve) => setTimeout(resolve, 200));
      await seen(3_600);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(await codeOf(admit(10_000, true))).toBe('served');
    });

    it('come back at once when the server that held them starts again, and a resumed turn retakes its own', async () => {
      await balance(4_000_000);
      const resumed = await admit(10_000, true);
      await admit(10_000, true);
      await seen(30);
      expect(await life.freeCreditCallsOfThisServer(db, 60)).toBe(0);
      expect(await life.freeCreditCallsOfThisServer(db, 5)).toBe(2);
      const stop = life.keepCreditCallAlive(resumed);
      await vi.waitFor(async () => {
        const [row] = await db.query<{ running: boolean }>(
          `select credit_call_seen_at > now() - interval '1 minute' as running
             from public.managed_usage_requests where user_id = $1 and idempotency_key = $2`,
          [userId, resumed.idempotencyKey],
        );
        expect(row!.running).toBe(true);
      });
      expect(await codeOf(admit(10_000, true))).toBe('served');
      expect(await codeOf(admit(10_000, true))).toBe('usage_credits_busy');
      stop();
    });

    it('are not taken by pictures, nor needed for them', async () => {
      await balance(4_000_000);
      const picture = async (name: string) =>
        usage.reserveManagedUsageRequest({
          db: scope.createClaimedUserScopedDb(db, { userId, organizationId: null }),
          userId,
          idempotencyKey: `${name}-${userId}`,
          requestHash: 'e'.repeat(64),
          provider: MODEL.provider,
          model: MODEL.id,
          estimatedCostMicrousd: 50_000,
          planTier: credits.CREDIT_TURN_PLAN,
          isFlagship: false,
          funding: 'extra_usage',
        });
      expect(await codeOf(picture('picture-1'))).toBe('served');
      expect(await codeOf(picture('picture-2'))).toBe('served');
      expect(await codeOf(admit(10_000, true))).toBe('served');
      expect(await codeOf(admit(10_000, true))).toBe('served');
      expect(await codeOf(picture('picture-3'))).toBe('served');
    });

    it('are two as well while the period of an ended plan still runs', async () => {
      await plan('premium', 0);
      await buyBesidePlan(4_000_000, true);
      const codes = await Promise.all(Array.from({ length: 6 }, () => codeOf(admit(10_000, true))));
      expect(codes.filter((code) => code === 'served')).toHaveLength(2);
      expect(codes.filter((code) => code === 'usage_credits_busy')).toHaveLength(4);
    });
  });

  it('runs two calls at once on credits alone, and leaves a plan its own limits', async () => {
    await balance(4_000_000);
    const first = await admit(10_000, true);
    await admit(10_000, true);
    expect(await codeOf(admit(10_000, true))).toBe('usage_credits_busy');
    await usage.finalizeManagedUsageRequest({
      ...first,
      outcome: 'completed',
      actualCostMicrousd: 10_000,
    });
    expect(await codeOf(admit(10_000, true))).toBe('served');

    await removeAccount();
    await newAccount();
    await plan('premium', FULL_MONTH);
    for (let running = 0; running < 5; running += 1) {
      expect(await codeOf(admit(10_000))).toBe('served');
    }
  });

  it('leaves what another call holds alone when one passes the balance', async () => {
    await balance(1_000_000);
    const other = await admit(400_000, true);
    await answer({ request: ask('Short.'), billedInputTokens: 600_000, creditFunded: true });
    expect((await ledger()).left).toBe(0);
    await usage.finalizeManagedUsageRequest({
      ...other,
      outcome: 'completed',
      actualCostMicrousd: 100_000,
    });
    expect(await ledger()).toMatchObject({ left: 300_000, bought: 300_000 });
    expect((await credits.readCreditAccess(db, userId, 'free')).availableMicrousd).toBe(300_000);
  });

  it('sends as many searches as the room pays for, and says when there are fewer', async () => {
    const request = ask('Who won?', { tools: [search('web_search')] });
    const limitsWith = async (microusd: number) => {
      await removeAccount();
      await newAccount();
      await balance(microusd);
      const estimate = releasedEstimate(request);
      const processed = turn({
        request,
        estimate,
        reservation: await admit(estimate, true),
        creditFunded: true,
      });
      return hold
        .createRunHold({ processed, usage: accounting.createObservedProviderUsage() })
        .cover({ step: 1, serving: processed, request, hostedSearches: 5 });
    };
    expect(await limitsWith(4_000_000)).toBeNull();
    const call = releasedEstimate(request);
    const fewer = await limitsWith(call + 60_000);
    expect(fewer?.search).toBeGreaterThan(0);
    expect(fewer?.search).toBeLessThan(5);
    expect(hold.fewerSearchesNotice(fewer!).detail).toContain(`covers ${fewer!.search} more web`);
    expect((await limitsWith(call + 200))?.search).toBe(0);
  });
});
