// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getDefaultModelFor } from '@agiworkforce/types';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { researchNextRoundMicrousd } from '@/lib/billing/credit-estimates';
import {
  getPlanFlagshipWeeklyUsageCapMicrousd,
  getPlanSessionUsageCapMicrousd,
  getPlanUsageBudgetMicrousd,
  getPlanWeeklyUsageCapMicrousd,
} from '@/lib/server/managed-usage-policy';

type LoggerModule = typeof import('@/lib/logger');
type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');
type Processed = import('@/app/api/llm/v1/chat/completions/lib/request-processor').ProcessedRequest;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  readSummaryPromotions: vi.fn(async () => null),
}));

const { buildResearchRunOptions } =
  await import('@/app/api/llm/v1/chat/completions/lib/research-run-options');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const live = /^postgres(?:ql)?:\/\/[^@]*@(?:localhost|127\.0\.0\.1)[:/]/u.test(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

const MODEL = getDefaultModelFor('premium', 'chat')!;
const ROUND = researchNextRoundMicrousd(MODEL)!;
const PLAN = 'ultra';
const MONTH = getPlanUsageBudgetMicrousd(PLAN);
const WEEK = getPlanWeeklyUsageCapMicrousd(PLAN)!;

class RollBack extends Error {}

interface Account {
  userId: string;
  /** Plan usage charged `hoursAgo`, as admission writes it. */
  uses: (microusd: number, hoursAgo?: number, flagship?: boolean) => Promise<void>;
  buys: (microusd: number) => Promise<void>;
  switchesCreditsOn: () => Promise<void>;
  limitsCreditsTo: (microusd: number) => Promise<void>;
  /** What stands in the way of another round of a research run of this account. */
  shortfall: (turn?: Partial<Processed>) => Promise<'plan' | 'credits' | null>;
}

async function withAccount(run: (account: Account) => Promise<void>): Promise<void> {
  await database!
    .transaction(async (tx) => {
      const userId = `qa-spend-${randomUUID()}`;
      await tx.execute('insert into public.profiles (id, email) values ($1, $2)', [
        userId,
        `${userId}@example.com`,
      ]);
      const [subscription] = await tx.query<{ id: string }>(
        `insert into public.subscriptions
           (user_id, plan_tier, status, current_period_start, current_period_end)
         values ($1, $2, 'active', now() - interval '20 days', now() + interval '10 days')
         returning id`,
        [userId, PLAN],
      );
      const [period] = await tx.query<{ id: string }>(
        `insert into public.token_credits
           (user_id, subscription_id, period_start, period_end, credits_allocated_cents,
            credits_allocated_microusd)
         values ($1, $2, now() - interval '20 days', now() + interval '10 days', $3, $4)
         returning id`,
        [userId, subscription!.id, MONTH / 10_000, MONTH],
      );
      await run({
        userId,
        uses: async (microusd, hoursAgo = 1, flagship = false) => {
          await tx.execute(
            `insert into public.credit_transactions
               (user_id, credit_account_id, transaction_type, amount_cents, amount_microusd,
                description, metadata, created_at)
             values ($1, $2, 'deduction', $3, $4, 'plan usage',
                     jsonb_build_object('is_flagship', $5::boolean),
                     now() - make_interval(hours => $6))`,
            [userId, period!.id, Math.round(microusd / 10_000), microusd, flagship, hoursAgo],
          );
          await tx.execute(
            `update public.token_credits
                set credits_used_microusd = credits_used_microusd + $2,
                    credits_used_cents = (credits_used_microusd + $2) / 10000
              where id = $1`,
            [period!.id, microusd],
          );
        },
        buys: async (microusd) => {
          await tx.query(`select add_credits_microusd($1, $2, $3, $4, 'purchase', '{}'::jsonb)`, [
            userId,
            period!.id,
            microusd,
            `Credit top-up purchase cs_${userId}`,
          ]);
        },
        switchesCreditsOn: async () => {
          await tx.execute(
            'update public.profiles set usage_credits_enabled = true where id = $1',
            [userId],
          );
        },
        limitsCreditsTo: async (microusd) => {
          await tx.execute(
            'insert into public.personal_spend_limits (user_id, monthly_cap_microusd) values ($1, $2)',
            [userId, microusd],
          );
        },
        shortfall: async (turn = {}) => {
          const options = buildResearchRunOptions({
            processed: {
              chatRequest: { model: MODEL },
              subscriptionTier: PLAN,
              isFlagshipRequest: false,
              ...turn,
            } as unknown as Processed,
            userId,
            runId: randomUUID(),
            db: tx as DatabaseAdapter,
            connectorIds: [],
            fileSources: [],
            connectorPermissions: {} as never,
            toolApprovalPolicy: {} as never,
            signal: new AbortController().signal,
            failover: { next: () => null },
            onReportStored: () => undefined,
          });
          return options.nextRoundShortfall!();
        },
      });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

afterAll(async () => {
  await database?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('whether a research run may search another round', () => {
  it('goes on for a plan without bought credits while its windows have room', async () => {
    await withAccount(async (account) => {
      expect(await account.shortfall()).toBeNull();
      await account.uses(WEEK / 4, 30);
      expect(await account.shortfall()).toBeNull();
    });
  });

  it.each([
    ['the week', async ({ uses }: Account) => uses(WEEK - ROUND / 2, 30)],
    ['the month', async ({ uses }: Account) => uses(MONTH - ROUND / 2, 24 * 15)],
  ])('stops a plan without bought credits that used up %s', async (_window, use) => {
    await withAccount(async (account) => {
      await use(account);
      expect(await account.shortfall()).toBe('plan');
    });
  });

  it('stops a plan with a five-hour window once that one is used up', async () => {
    const turn = { subscriptionTier: 'max' };
    await withAccount(async (account) => {
      expect(await account.shortfall(turn)).toBeNull();
      await account.uses(getPlanSessionUsageCapMicrousd('max')! - ROUND / 2, 1);
      expect(await account.shortfall(turn)).toBe('plan');
    });
  });

  it('counts the share of the strongest models only for one of them', async () => {
    await withAccount(async (account) => {
      await account.uses(getPlanFlagshipWeeklyUsageCapMicrousd(PLAN)!, 30, true);
      expect(await account.shortfall()).toBeNull();
      expect(await account.shortfall({ isFlagshipRequest: true })).toBe('plan');
    });
  });

  it('goes on with bought credits past the limit, once they are switched on', async () => {
    await withAccount(async (account) => {
      await account.uses(WEEK, 30);
      await account.buys(ROUND * 2);
      expect(await account.shortfall()).toBe('plan');
      await account.switchesCreditsOn();
      expect(await account.shortfall()).toBeNull();
    });
  });

  it('says credits when they are what is short', async () => {
    await withAccount(async (account) => {
      await account.uses(WEEK, 30);
      await account.switchesCreditsOn();
      expect(await account.shortfall()).toBe('plan');
      await account.buys(ROUND / 2);
      expect(await account.shortfall()).toBe('credits');
    });
  });

  it('pays a run on credits from credits alone, and gives Free no plan usage', async () => {
    await withAccount(async (account) => {
      expect(await account.shortfall({ creditFunded: true })).toBe('credits');
      expect(await account.shortfall({ subscriptionTier: 'free' })).toBe('plan');
      await account.switchesCreditsOn();
      await account.buys(ROUND * 2);
      expect(await account.shortfall({ creditFunded: true })).toBeNull();
    });
  });

  it('keeps to the limit the person set on their credits', async () => {
    await withAccount(async (account) => {
      await account.uses(WEEK, 30);
      await account.switchesCreditsOn();
      await account.buys(ROUND * 4);
      expect(await account.shortfall()).toBeNull();
      await account.limitsCreditsTo(Math.floor(ROUND / 2));
      expect(await account.shortfall()).toBe('credits');
    });
  });
});
