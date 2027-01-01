// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_CREDIT, microusdFromCredits } from '@agiworkforce/types';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');
type AutoReloadModule = typeof import('@/lib/services/auto-reload-service');
type WebhookModule = typeof import('@/lib/services/developer-webhook-service');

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
  process.env['AGI_TEST_LIVE_RLS_WRITE_PATHS'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

const service = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));
const queueWebhook = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => service.db,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  resolvePromotionalCaps: async ({ caps }: { caps: unknown }) => caps,
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadModule>()),
  maybeTriggerAutoReload: vi.fn(),
}));
vi.mock('@/lib/services/developer-webhook-service', async (importOriginal) => ({
  ...(await importOriginal<WebhookModule>()),
  queueDeveloperWebhookEvent: queueWebhook,
}));

const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const { ApiKeyService } = await import('@/lib/services/api-key-service');
const { createDeveloperProject } = await import('@/lib/services/developer-project-service');
const { developerProjectSpendRefusal } = await import('@/lib/developer-api/project-spend');
const { developerUsageMonth, readDeveloperUsage } =
  await import('@/lib/services/developer-usage-service');
const { listDeveloperRequestLogs } = await import('@/lib/services/developer-request-log-service');
const { readManagedUsageTurnCost } = await import('@/lib/services/account-usage-history-service');
const { reserveSearchCharge } = await import('@/lib/web-search/search-budget');
const { settlePerplexitySearchCall } = await import('@/lib/web-search/perplexity-search-cost');
const { webSearchMode } = await import('@/lib/web-search/web-search-modes');
const { reserveSandboxComputeInterval } = await import('@/lib/e2b/compute-metering');
const usage = await import('@/lib/services/managed-usage-request-service');

const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
service.db = owner;

const LIMIT_CREDITS = 10;
const LIMIT_MICROUSD = microusdFromCredits(LIMIT_CREDITS);
const PLAN_MICROUSD = 50_000_000;
const BOUGHT_MICROUSD = 20_000_000;
const REQUEST_HASH = createHash('sha256').update('body').digest('hex');

const seeded: string[] = [];

interface Account {
  userId: string;
  personal: DatabaseAdapter;
  workspace: DatabaseAdapter;
  projectId: string;
}

/** An account on a plan with bought credits, one workspace and one capped project. */
async function newAccount(): Promise<Account> {
  const userId = `qa-project-cap-${randomUUID()}`;
  seeded.push(userId);
  await owner!.execute(
    'insert into public.profiles (id, email, usage_credits_enabled) values ($1, $2, true)',
    [userId, `${userId}@example.test`],
  );
  const [account] = await owner!.query<{ id: string }>(
    `insert into public.token_credits
       (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
     values ($1, now() - interval '1 day', now() + interval '29 days', $2, $3)
     returning id`,
    [userId, PLAN_MICROUSD / 10_000, PLAN_MICROUSD],
  );
  await owner!.query(`select add_credits_microusd($1, $2, $3, $4, 'purchase', '{}'::jsonb)`, [
    userId,
    account!.id,
    BOUGHT_MICROUSD,
    `Credit top-up purchase cs_${userId}`,
  ]);
  const [organization] = await owner!.query<{ id: string }>(
    `insert into public.organizations (name, slug, created_by, licensed_seats)
     values ('Cap test', $1, $2, 5) returning id`,
    [`cap-${randomUUID()}`, userId],
  );
  await owner!.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner')`,
    [organization!.id, userId],
  );
  const personal = createClaimedUserScopedDb(owner!, { userId, organizationId: null });
  const project = await createDeveloperProject(personal, userId, {
    name: 'Production',
    monthlyCreditLimit: LIMIT_CREDITS,
  });
  return {
    userId,
    personal,
    workspace: createClaimedUserScopedDb(owner!, { userId, organizationId: organization!.id }),
    projectId: project.id,
  };
}

async function newKey(account: Account, db: DatabaseAdapter): Promise<string> {
  const { apiKey } = await ApiKeyService.createApiKey(
    db,
    account.userId,
    'key',
    ['inference:write'],
    null,
    account.projectId,
  );
  return apiKey.id;
}

function reserve(
  account: Account,
  db: DatabaseAdapter,
  apiKeyId: string,
  microusd: number,
  options: { key?: string; hash?: string; funding?: 'plan' | 'extra_usage' } = {},
) {
  return usage.reserveManagedUsageRequest({
    db,
    userId: account.userId,
    idempotencyKey: options.key ?? `turn-${randomUUID()}`,
    requestHash: options.hash ?? REQUEST_HASH,
    provider: 'openai',
    model: 'project-cap-model',
    estimatedCostMicrousd: microusd,
    planTier: 'premium',
    isFlagship: false,
    apiKeyId,
    funding: options.funding ?? 'extra_usage',
  });
}

async function spend(...input: Parameters<typeof reserve>): Promise<void> {
  const reservation = await reserve(...input);
  await usage.markManagedUsageProviderStarted(reservation);
  await usage.finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'completed',
    actualCostMicrousd: input[3],
    usage: {},
  });
}

async function fail(reservation: Awaited<ReturnType<typeof reserve>>): Promise<void> {
  await usage.markManagedUsageProviderStarted(reservation);
  await usage.finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'failed',
    actualCostMicrousd: 0,
    usage: {},
  });
}

const refusal = (account: Account, apiKeyId: string) =>
  developerProjectSpendRefusal({ userId: account.userId, apiKeyId });

afterEach(async () => {
  if (!live) return;
  queueWebhook.mockClear();
  for (const userId of seeded.splice(0)) {
    for (const table of [
      'managed_usage_requests',
      'credit_settlement_jobs',
      'credit_idempotency_keys',
      'expiring_credit_purchases',
      'credit_transactions',
      'token_credits',
      'api_keys',
      'developer_projects',
    ]) {
      await owner!.execute(`delete from public.${table} where user_id = $1`, [userId]);
    }
    await owner!.execute('delete from public.organizations where created_by = $1', [userId]);
    await owner!.execute('delete from public.profiles where id = $1', [userId]);
  }
});

afterAll(async () => {
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_RLS_WRITE_PATHS=1 and a loopback AGI_LIVE_DATABASE_URL pointing at a migrated Postgres.
describe.skipIf(!live)('a developer project at its monthly credit limit', () => {
  it.each([
    ['a workspace key', 'workspace', 'workspace'],
    ['a personal key used while a workspace is open', 'personal', 'workspace'],
    ['a personal key', 'personal', 'personal'],
  ] as const)('refuses %s', async (_name, createdIn, usedIn) => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account[createdIn]);
    expect(await refusal(account, apiKeyId)).toBeNull();

    await spend(account, account[usedIn], apiKeyId, LIMIT_MICROUSD);

    const response = await refusal(account, apiKeyId);
    expect(response?.status).toBe(429);
    expect((await response!.json()).error.code).toBe('project_spend_limit_reached');
    expect(queueWebhook).toHaveBeenCalledTimes(1);
  });

  it('never counts what another account spent', async () => {
    const [spender, other] = [await newAccount(), await newAccount()];
    const spenderKey = await newKey(spender, spender.workspace);
    const otherKey = await newKey(other, other.workspace);
    await spend(spender, spender.workspace, spenderKey, LIMIT_MICROUSD);

    expect(await refusal(other, otherKey)).toBeNull();
    expect(await refusal(other, spenderKey)).toBeNull();
  });

  it('counts credits only, and the console shows the figure the limit is held against', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    await spend(account, account.personal, apiKeyId, LIMIT_MICROUSD * 2, { funding: 'plan' });
    expect(await refusal(account, apiKeyId)).toBeNull();

    const shown = async () =>
      (await readDeveloperUsage(owner!, account.userId, developerUsageMonth())).projects[0];
    expect(await shown()).toMatchObject({ requests: 1, credits: 0 });

    await spend(account, account.workspace, apiKeyId, LIMIT_MICROUSD);
    expect(await shown()).toMatchObject({ requests: 2, credits: LIMIT_CREDITS });
    expect((await refusal(account, apiKeyId))?.status).toBe(429);
  });

  it('admits only what the limit has room for when requests arrive together', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.workspace);
    const answers = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        reserve(account, account.workspace, apiKeyId, LIMIT_MICROUSD),
      ),
    );
    expect(answers.filter((answer) => answer.status === 'fulfilled')).toHaveLength(1);
    for (const answer of answers) {
      if (answer.status === 'fulfilled') continue;
      expect(answer.reason).toMatchObject({ status: 429, code: 'project_spend_limit_held' });
    }
    expect((await refusal(account, apiKeyId))?.status).toBe(429);
  });

  it('says what is still running holds the rest, and announces only a limit that was spent', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    const running = await reserve(account, account.personal, apiKeyId, LIMIT_MICROUSD * 2);

    const held = await refusal(account, apiKeyId);
    expect(held?.status).toBe(429);
    expect(held!.headers.get('retry-after')).toMatch(/^[1-9]\d*$/);
    const { error } = await held!.json();
    expect(error).toMatchObject({
      code: 'project_spend_limit_held',
      project_id: account.projectId,
    });
    expect(error).not.toHaveProperty('reset_at');
    expect(error.message).not.toContain('has reached');
    expect(queueWebhook).not.toHaveBeenCalled();
    await expect(reserve(account, account.personal, apiKeyId, 1_000)).rejects.toMatchObject({
      status: 429,
      message: expect.not.stringContaining('has reached'),
    });

    await usage.markManagedUsageProviderStarted(running);
    await usage.finalizeManagedUsageRequest({
      ...running,
      outcome: 'completed',
      actualCostMicrousd: 10,
      usage: {},
    });
    expect(await refusal(account, apiKeyId)).toBeNull();

    await spend(account, account.personal, apiKeyId, LIMIT_MICROUSD);
    const reached = await refusal(account, apiKeyId);
    expect((await reached!.json()).error.code).toBe('project_spend_limit_reached');
    expect(queueWebhook).toHaveBeenCalledTimes(1);
  });

  it('counts what a request whose server died had cost, not what it was held at', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    const lost = await reserve(account, account.personal, apiKeyId, LIMIT_MICROUSD * 2);
    await usage.markManagedUsageProviderStarted(lost);
    await owner!.execute(
      `update public.managed_usage_requests
          set lease_expires_at = now() - interval '1 minute', observed_cost_microusd = $2
        where user_id = $1`,
      [account.userId, MICROUSD_PER_CREDIT],
    );
    await owner!.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [account.userId]);
      await tx.query('select public.recover_stale_managed_usage_requests()');
    });

    expect(await refusal(account, apiKeyId)).toBeNull();
    const [shown] = (await readDeveloperUsage(owner!, account.userId, developerUsageMonth()))
      .projects;
    expect(shown).toMatchObject({ credits: 1 });
    await spend(account, account.personal, apiKeyId, LIMIT_MICROUSD - MICROUSD_PER_CREDIT);
    expect((await (await refusal(account, apiKeyId))!.json()).error.code).toBe(
      'project_spend_limit_reached',
    );
  });

  it.each(['personal', 'workspace'] as const)(
    'ties what a request starts to its key in the %s scope',
    async (scope) => {
      const account = await newAccount();
      const db = account[scope];
      const apiKeyId = await newKey(account, db);
      const turn = await reserve(account, db, apiKeyId, LIMIT_MICROUSD);

      const search = await reserveSearchCharge({
        userId: account.userId,
        planTier: 'premium',
        requestId: turn.idempotencyKey,
        callRef: 1,
        feature: 'web_search_perplexity',
        provider: 'perplexity',
        chargeMicrousd: 5_000,
        db,
      });
      expect(search.outcome).toBe('admitted');
      const sandbox = await reserveSandboxComputeInterval({
        userId: account.userId,
        planTier: 'premium',
        microusdPerSecond: 50,
        ttlMs: 60_000,
        parentIdempotencyKey: turn.idempotencyKey,
      });
      expect(sandbox.outcome).toBe('reserved');

      const rows = await owner!.query<{ api_key_id: string | null }>(
        'select api_key_id from public.managed_usage_requests where user_id = $1',
        [account.userId],
      );
      expect(rows.map((row) => row.api_key_id)).toEqual([apiKeyId, apiKeyId, apiKeyId]);

      const [key] = (await readDeveloperUsage(owner!, account.userId, developerUsageMonth())).keys;
      expect(key).toMatchObject({ apiKeyId, unsettledRequests: 1 });
      expect((await listDeveloperRequestLogs(db, account.userId, null)).logs).toHaveLength(1);
    },
  );
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_RLS_WRITE_PATHS=1 and a loopback AGI_LIVE_DATABASE_URL pointing at a migrated Postgres.
describe.skipIf(!live)('an Idempotency-Key sent again', () => {
  const attemptKey = (account: Account, key: string, hash = REQUEST_HASH) =>
    usage.managedUsageAttemptKey(account.userId, key, hash);

  it('starts a new attempt after one that failed and cost nothing', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    const key = `retry-${randomUUID()}`;
    expect(await attemptKey(account, key)).toBe(key);
    await fail(await reserve(account, account.personal, apiKeyId, 1_000, { key }));

    const second = await attemptKey(account, key);
    await fail(await reserve(account, account.personal, apiKeyId, 1_000, { key: second }));
    const third = await attemptKey(account, key);
    expect(new Set([key, second, third]).size).toBe(3);
    await spend(account, account.personal, apiKeyId, 1_000, { key: third });

    expect(await readManagedUsageTurnCost(account.personal, account.userId, key)).toMatchObject({
      requestId: key,
      status: 'settled',
      credits: 0.2,
    });
    await expect(
      reserve(account, account.personal, apiKeyId, 1_000, { key: await attemptKey(account, key) }),
    ).rejects.toMatchObject({ status: 409, code: 'idempotency_replay' });
  });

  it('starts a new attempt after one that failed while another workspace was open', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    for (const [failedIn, retriedIn] of [
      ['personal', 'workspace'],
      ['workspace', 'personal'],
    ] as const) {
      const key = `retry-${randomUUID()}`;
      await fail(await reserve(account, account[failedIn], apiKeyId, 1_000, { key }));

      const second = await attemptKey(account, key);
      expect(second).not.toBe(key);
      await spend(account, account[retriedIn], apiKeyId, 1_000, { key: second });

      expect(await readManagedUsageTurnCost(account[failedIn], account.userId, key)).toMatchObject({
        status: 'settled',
        credits: 0.2,
      });
    }
  });

  it('charges a search that ran before the answer failed, outside the request it ran in', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    const key = `retry-${randomUUID()}`;
    const turn = await reserve(account, account.personal, apiKeyId, 1_000, { key });
    const search = await reserveSearchCharge({
      userId: account.userId,
      planTier: 'premium',
      requestId: turn.idempotencyKey,
      callRef: 1,
      feature: 'web_search_perplexity',
      provider: 'perplexity',
      chargeMicrousd: 5_000,
      db: account.personal,
    });
    if (search.outcome !== 'admitted') throw search.error;
    await settlePerplexitySearchCall({
      userId: account.userId,
      admission: search.admission,
      mode: webSearchMode('perplexity-standard'),
      billableCalls: 1,
      answered: true,
      turnRef: key,
      callRef: '1',
      db: account.personal,
    });
    await fail(turn);

    expect(
      await owner!.query(
        `select status, actual_cost_microusd::int as cost
           from public.managed_usage_requests where user_id = $1 order by created_at`,
        [account.userId],
      ),
    ).toEqual([
      { status: 'released', cost: 0 },
      { status: 'completed', cost: 5_000 },
    ]);
    expect(await readManagedUsageTurnCost(account.personal, account.userId, key)).toMatchObject({
      credits: 0,
    });
  });

  it('lets one of two simultaneous retries run', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    const key = `retry-${randomUUID()}`;
    await fail(await reserve(account, account.personal, apiKeyId, 1_000, { key }));

    const answers = await Promise.allSettled(
      [1, 2].map(async () =>
        reserve(account, account.personal, apiKeyId, 1_000, {
          key: await attemptKey(account, key),
        }),
      ),
    );
    expect(answers.filter((answer) => answer.status === 'fulfilled')).toHaveLength(1);
    expect(answers.find((answer) => answer.status === 'rejected')).toMatchObject({
      reason: { status: 409, code: 'idempotency_in_progress' },
    });
  });

  it('still refuses another body, and a request that is running or was charged', async () => {
    const account = await newAccount();
    const apiKeyId = await newKey(account, account.personal);
    const key = `retry-${randomUUID()}`;
    const first = await reserve(account, account.personal, apiKeyId, 1_000, { key });
    expect(await attemptKey(account, key)).toBe(key);
    await fail(first);
    const otherHash = createHash('sha256').update('another body').digest('hex');
    await expect(
      reserve(account, account.personal, apiKeyId, 1_000, {
        key: await attemptKey(account, key, otherHash),
        hash: otherHash,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'idempotency_conflict' });
  });
});
