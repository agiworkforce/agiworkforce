import { describe, expect, it } from 'vitest';
import { MAX_ATTACHMENT_BYTES } from '../chat';
import { MAX_PROJECT_KNOWLEDGE_FILES } from '../suite-contracts';
import {
  BILLING_PLAN_CAPABILITY_TIERS,
  BILLING_PERIOD_NOT_RENEWED_CODE,
  classifyManagedQuotaErrorCode,
  FREE_ACCOUNT_CAP_REFUSAL_REASON,
  billingPlanCapabilityUpgradeMessage,
  BILLING_PLAN_PRICING,
  getBillingPlanPricing,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  SELF_SERVE_PAID_PLAN_TIERS,
  getNextUpgradeTier,
  hasSelfServeUpgradePath,
  isPerSeatBillingPlan,
  normalizePurchasableSeats,
  MAX_PURCHASABLE_SEATS,
  MIN_PURCHASABLE_SEATS,
  billingIntervalsForPlan,
  getPlanPriceCents,
  BILLING_BASE_CURRENCY,
  BILLING_BASE_PRICE_TAX_BEHAVIOR,
  getPlanPriceUsd,
  getPublishedMonthlyPriceUsd,
  getPublishedPlanPricePerMonthUsd,
  getPublishedPlanPriceUsd,
  planOffersBillingInterval,
  isContractPricedPlan,
  BILLING_PLAN_PRODUCT_LIMITS,
  MAX_PLAN_ATTACHMENT_BYTES,
  MAX_PLAN_CHAT_FILE_BYTES,
  getPlanDailyChatFileUploadBytes,
  getPlanMaxChatFileBytes,
  getPlanMaxConcurrentChatFileIntakes,
  getBillingPlanProductLimits,
  getPlanMaxConcurrentTurns,
  getPlanMaxConnectorTools,
  billingPlanCapabilityPartOfLine,
  lowestSelfServePlanWith,
  getPlanMaxSandboxes,
  getPlanMaxScheduledTasks,
  getPlanMaxAttachmentsPerMessage,
  getPlanCodeHarnessDailyCeilingCents,
  planIncludesAgiCode,
  agiCodeMinimumPlan,
  scheduledTasksMinimumPlan,
  ENTERPRISE_CODE_HARNESS_DAILY_CEILING_CENTS,
  getPlanSandboxTtlMs,
  PLATFORM_SCHEDULE_RUNS_PER_SWEEP,
  canUseBillingPlanCapability,
  billingPlanCapabilityPlanLabels,
  isSelfServePaidPlanTier,
  isPlanSelectableOnSurface,
  PLAN_SURFACE_VISIBILITY,
  isFreeBillingPlanTier,
  isBasicPlanTier,
  isPremiumPlanTier,
  isMaxPlanTier,
  isUltraPlanTier,
  isEnterprisePlanTier,
  isLocalOnlyPlanTier,
  isByokPlanTier,
  isFreeOfChargePlanTier,
  type BillingPlanTier,
  MANAGED_SANDBOX_LONGEST_RUN_MS,
  MAX_MANAGED_SANDBOXES_PER_USER,
} from '../billing-catalog';

describe('billing catalog', () => {
  it('publishes Ultra while preserving its stored identifier and existing economics', () => {
    expect(getBillingPlanPricing('ultra')).toMatchObject({
      id: 'ultra',
      label: 'Ultra',
      monthlyPriceUsd: 200,
    });
    expect(isUltraPlanTier('ultra')).toBe(true);
    expect(canUseBillingPlanCapability('ultra', 'video_generation')).toBe(true);
  });

  it('admits Team to self-serve checkout while Enterprise stays sales-assisted', () => {
    expect(SELF_SERVE_PAID_PLAN_TIERS).toEqual(['basic', 'premium', 'max', 'ultra', 'team']);
    expect(SELF_SERVE_PAID_PLAN_TIERS).not.toContain('enterprise');
  });

  it('keeps Team off the individual upgrade ladder because it is per seat', () => {
    expect(SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER).toEqual(['basic', 'premium', 'max', 'ultra']);
    expect(SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER).not.toContain('team');

    expect(getNextUpgradeTier('premium')).toBe('max');
    expect(getNextUpgradeTier('max')).toBe('ultra');
    expect(getNextUpgradeTier('ultra')).toBeNull();
    expect(getNextUpgradeTier('free')).toBe('basic');
    expect(getNextUpgradeTier('team')).toBeNull();
    expect(getNextUpgradeTier('enterprise')).toBeNull();
  });

  it('offers no generic upgrade affordance on Team, whose only "more" is seats', () => {
    expect(hasSelfServeUpgradePath('free')).toBe(true);
    expect(hasSelfServeUpgradePath('basic')).toBe(true);
    expect(hasSelfServeUpgradePath('max')).toBe(true);
    expect(hasSelfServeUpgradePath('ultra')).toBe(false);
    expect(hasSelfServeUpgradePath('enterprise')).toBe(false);
    expect(hasSelfServeUpgradePath('team')).toBe(false);
  });

  it('recognizes only plans that may enter self-serve checkout', () => {
    expect(isSelfServePaidPlanTier('max')).toBe(true);
    expect(isSelfServePaidPlanTier('ultra')).toBe(true);
    expect(isSelfServePaidPlanTier('team')).toBe(true);
    expect(isSelfServePaidPlanTier('enterprise')).toBe(false);
    expect(isSelfServePaidPlanTier('local-only')).toBe(false);
  });

  it('marks Team as per-seat so no surface renders its price as an account price', () => {
    expect(isPerSeatBillingPlan('team')).toBe(true);
    for (const plan of ['free', 'basic', 'premium', 'max', 'ultra', 'enterprise']) {
      expect(isPerSeatBillingPlan(plan)).toBe(false);
    }
  });

  it('bounds a purchasable seat count so an unvalidated integer never reaches Stripe', () => {
    expect(normalizePurchasableSeats(1)).toBeNull();
    expect(normalizePurchasableSeats(MIN_PURCHASABLE_SEATS)).toBe(MIN_PURCHASABLE_SEATS);
    expect(normalizePurchasableSeats(25)).toBe(25);
    expect(normalizePurchasableSeats(MIN_PURCHASABLE_SEATS - 1)).toBeNull();
    expect(normalizePurchasableSeats(MAX_PURCHASABLE_SEATS + 1)).toBeNull();
    expect(normalizePurchasableSeats(2.5)).toBeNull();
    expect(normalizePurchasableSeats('4')).toBeNull();
    expect(normalizePurchasableSeats(Number.NaN)).toBeNull();
  });

  it('keeps the public catalog limited to customer-facing prices', () => {
    expect(getPlanPriceCents('premium')).toBe(2000);
    expect(getPlanPriceCents('premium', 'yearly')).toBeNull();
    expect(getPlanPriceCents('max')).toBe(10000);
    expect(getPlanPriceCents('ultra')).toBe(20000);
    expect(getPlanPriceCents('basic')).toBe(800);
    expect(getPlanPriceCents('team')).toBe(2500);
    expect(getPlanPriceCents('team', 'yearly')).toBe(24000);
    for (const plan of Object.values(BILLING_PLAN_PRICING)) {
      expect(plan).not.toHaveProperty('monthlyUsageBudgetUsd');
      expect(plan).not.toHaveProperty('weeklyUsageBudgetUsd');
      expect(plan).not.toHaveProperty('dailyUsageBudgetUsd');
    }
  });

  it('bills individual plans monthly only and Team monthly or yearly', () => {
    for (const plan of SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER) {
      expect(billingIntervalsForPlan(plan)).toEqual(['monthly']);
      expect(planOffersBillingInterval(plan, 'yearly')).toBe(false);
      expect(getPublishedPlanPriceUsd(plan, 'yearly')).toBeNull();
    }
    expect(billingIntervalsForPlan('team')).toEqual(['monthly', 'yearly']);
    expect(getPublishedPlanPriceUsd('team', 'yearly')).toBe(240);
  });

  it('prices a yearly seat by its monthly equivalent and a monthly seat as sold', () => {
    expect(getPublishedPlanPricePerMonthUsd('team', 'yearly')).toBe(20);
    expect(getPublishedPlanPricePerMonthUsd('team', 'monthly')).toBe(
      getPublishedMonthlyPriceUsd('team'),
    );
    expect(getPublishedPlanPricePerMonthUsd('premium', 'monthly')).toBe(20);
    expect(getPublishedPlanPricePerMonthUsd('premium', 'yearly')).toBeNull();
  });

  describe('contract-priced plans publish no amount', () => {
    it('reports Enterprise as contract-priced with no USD or cents figure', () => {
      expect(isContractPricedPlan('enterprise')).toBe(true);
      expect(getPlanPriceUsd('enterprise')).toBeNull();
      expect(getPlanPriceUsd('enterprise', 'yearly')).toBeNull();
      expect(getPlanPriceCents('enterprise')).toBeNull();
      expect(getPlanPriceCents('enterprise', 'yearly')).toBeNull();
      expect(BILLING_PLAN_PRICING.enterprise).not.toHaveProperty('monthlyPriceUsd');
      expect(BILLING_PLAN_PRICING.enterprise).not.toHaveProperty('yearlyPriceUsd');
    });

    it('keeps published and contract pricing mutually exclusive for every plan', () => {
      for (const [tier, plan] of Object.entries(BILLING_PLAN_PRICING)) {
        const publishes =
          typeof (plan as { monthlyPriceUsd?: number }).monthlyPriceUsd === 'number' ||
          typeof (plan as { yearlyPriceUsd?: number }).yearlyPriceUsd === 'number';
        const contract = (plan as { contractPriced?: true }).contractPriced === true;
        expect(publishes && contract, `${tier} claims both a list price and a contract`).toBe(
          false,
        );
        expect(publishes || contract, `${tier} declares no pricing state at all`).toBe(true);
        expect(isContractPricedPlan(tier)).toBe(contract);
      }
    });

    it('does not treat a genuinely free plan as contract-priced', () => {
      for (const tier of ['free', 'local-only', 'byok'] as const) {
        expect(isContractPricedPlan(tier)).toBe(false);
        expect(getPlanPriceUsd(tier)).toBe(0);
      }
    });
  });

  it('sells one tax-exclusive USD base price per plan and no regional price', () => {
    expect(BILLING_BASE_CURRENCY).toBe('usd');
    expect(BILLING_BASE_PRICE_TAX_BEHAVIOR).toBe('exclusive');
    for (const pricing of Object.values(BILLING_PLAN_PRICING)) {
      expect(Object.keys(pricing).filter((key) => /inr|eur|gbp/i.test(key))).toEqual([]);
    }
  });

  describe('plan surface visibility', () => {
    it('offers Basic on web, desktop, and mobile', () => {
      expect(isPlanSelectableOnSurface('basic', 'web')).toBe(true);
      expect(isPlanSelectableOnSurface('basic', 'desktop')).toBe(true);
      expect(isPlanSelectableOnSurface('basic', 'mobile')).toBe(true);
    });

    it('shows every other tier on every surface', () => {
      const others: BillingPlanTier[] = [
        'local-only',
        'byok',
        'free',
        'premium',
        'max',
        'ultra',
        'team',
        'enterprise',
      ];
      for (const tier of others) {
        expect(isPlanSelectableOnSurface(tier, 'web')).toBe(true);
        expect(isPlanSelectableOnSurface(tier, 'desktop')).toBe(true);
        expect(isPlanSelectableOnSurface(tier, 'mobile')).toBe(true);
      }
    });

    it('normalizes unknown/empty tiers to free (visible everywhere)', () => {
      expect(isPlanSelectableOnSurface('nonsense', 'web')).toBe(true);
      expect(isPlanSelectableOnSurface(null, 'web')).toBe(true);
      expect(isPlanSelectableOnSurface(undefined, 'desktop')).toBe(true);
    });

    it('keeps Basic in every customer app plan selector', () => {
      expect(PLAN_SURFACE_VISIBILITY.basic).toEqual(['web', 'desktop', 'mobile']);
      expect(getPlanPriceCents('basic')).toBe(800);
    });
  });

  describe('server-enforced capability entitlements', () => {
    it('keeps normal chat tools available on Free while paid work surfaces start at Premium', () => {
      expect(canUseBillingPlanCapability('free', 'chat_tools')).toBe(true);
      expect(canUseBillingPlanCapability('basic', 'agi_work')).toBe(false);
      expect(canUseBillingPlanCapability('premium', 'agi_work')).toBe(true);
      expect(canUseBillingPlanCapability('free', 'managed_api')).toBe(false);
      expect(canUseBillingPlanCapability('premium', 'managed_api')).toBe(true);
    });

    it('offers images from Premium and reserves video for Ultra and Enterprise', () => {
      expect(canUseBillingPlanCapability('premium', 'image_generation')).toBe(true);
      expect(canUseBillingPlanCapability('premium', 'video_generation')).toBe(false);
      expect(canUseBillingPlanCapability('max', 'video_generation')).toBe(false);
      expect(canUseBillingPlanCapability('ultra', 'video_generation')).toBe(true);
      expect(canUseBillingPlanCapability('team', 'video_generation')).toBe(false);
      expect(canUseBillingPlanCapability('enterprise', 'video_generation')).toBe(true);
    });

    it('names the plans that include a capability with their customer-facing labels', () => {
      expect(billingPlanCapabilityPlanLabels('video_generation')).toBe('Ultra and Enterprise');
      expect(billingPlanCapabilityPlanLabels('enterprise_controls')).toBe('Enterprise');
      expect(billingPlanCapabilityPlanLabels('agi_work')).toBe(
        'Premium, Max, Ultra, Team, and Enterprise',
      );
    });

    it('keeps Remote Control to paid plans, and connectors and past-chat memory on every plan', () => {
      const paid = ['basic', 'premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise'];
      expect(canUseBillingPlanCapability('free', 'remote_control')).toBe(false);
      expect(canUseBillingPlanCapability('byok', 'remote_control')).toBe(false);
      expect(BILLING_PLAN_CAPABILITY_TIERS.remote_control).toEqual(paid);
      // D-2026-12-07-04: connectors on every cloud plan, Free included; Local and own-key stay out.
      expect(BILLING_PLAN_CAPABILITY_TIERS.connectors).toEqual(['free', ...paid]);
      expect(canUseBillingPlanCapability('free', 'connectors')).toBe(true);
      expect(canUseBillingPlanCapability('byok', 'connectors')).toBe(false);
      expect(canUseBillingPlanCapability('local-only', 'connectors')).toBe(false);
      expect(canUseBillingPlanCapability('free', 'memory_personalization')).toBe(true);
      expect(canUseBillingPlanCapability('free', 'skills')).toBe(true);
      expect(BILLING_PLAN_CAPABILITY_TIERS.enterprise_controls).toEqual(['enterprise']);
      expect(billingPlanCapabilityUpgradeMessage('remote_control')).toBe(
        'Your plan does not include Remote Control. Upgrade to Basic, Premium, Max, Ultra, Team, or Enterprise to use it.',
      );
    });

    it('names where a capability starts in one line, from the catalog', () => {
      expect(lowestSelfServePlanWith('image_generation')).toBe('basic');
      expect(billingPlanCapabilityPartOfLine('image_generation')).toBe(
        'Image generation is part of Basic and higher plans.',
      );
      expect(billingPlanCapabilityPartOfLine('deep_research')).toBe(
        'Deep Research is part of Basic and higher plans.',
      );
      expect(lowestSelfServePlanWith('video_generation')).toBe('ultra');
      expect(billingPlanCapabilityPartOfLine('video_generation')).toBe(
        'Video generation is part of Ultra and Enterprise.',
      );
      expect(lowestSelfServePlanWith('team_admin')).toBeNull();
    });

    it('fails closed for removed or unknown tier names', () => {
      expect(canUseBillingPlanCapability('hobby', 'managed_api')).toBe(false);
      expect(canUseBillingPlanCapability('pro_plus', 'video_generation')).toBe(false);
      expect(canUseBillingPlanCapability(undefined, 'chat_tools')).toBe(false);
    });
  });

  describe('managed product limits', () => {
    it('uses the founder-set project and custom MCP limits', () => {
      expect(getBillingPlanProductLimits('free')).toMatchObject({
        projects: 5,
        customMcpServers: 1,
        maxConnectorTools: 25,
      });
      const free = getBillingPlanProductLimits('free')!;
      const basic = getBillingPlanProductLimits('basic')!;
      expect(free.customMcpServers).toBeLessThan(basic.customMcpServers as number);
      expect(free.maxConnectorTools).toBeLessThan(basic.maxConnectorTools as number);
      expect(getPlanMaxConnectorTools('free')).toBe(25);
      expect(getBillingPlanProductLimits('basic')).toMatchObject({
        projects: 'unlimited',
        customMcpServers: 5,
      });
      expect(getBillingPlanProductLimits('premium')).toMatchObject({
        projects: 'unlimited',
        customMcpServers: 25,
      });
      expect(getBillingPlanProductLimits('team')).toMatchObject({
        projects: 'unlimited',
        customMcpServers: 25,
      });
      expect(getBillingPlanProductLimits('max')).toMatchObject({
        projects: 'unlimited',
        customMcpServers: 'unlimited',
      });
      expect(getBillingPlanProductLimits('ultra')).toMatchObject({
        projects: 'unlimited',
        customMcpServers: 'unlimited',
      });
    });

    it('fails unknown cloud tiers closed instead of giving Free limits', () => {
      expect(getBillingPlanProductLimits('hobby')).toBeNull();
      expect(getBillingPlanProductLimits(undefined)).toBeNull();
    });

    it('gives every plan twenty files per message and an unknown plan none', () => {
      for (const [tier, limits] of Object.entries(BILLING_PLAN_PRODUCT_LIMITS)) {
        expect(limits.maxAttachmentsPerMessage, tier).toBe(20);
        expect(getPlanMaxAttachmentsPerMessage(tier), tier).toBe(20);
      }
      expect(getPlanMaxAttachmentsPerMessage('hobby')).toBe(0);
    });

    it('sets how many scheduled tasks each plan may keep', () => {
      expect(
        Object.fromEntries(
          (['free', 'basic', 'premium', 'max', 'ultra', 'team', 'team_premium'] as const).map(
            (tier) => [tier, getPlanMaxScheduledTasks(tier)],
          ),
        ),
      ).toEqual({
        free: 0,
        basic: 0,
        premium: 10,
        max: 50,
        ultra: 50,
        team: 10,
        team_premium: 50,
      });
    });

    it('lets one project hold forty knowledge files', () => {
      expect(MAX_PROJECT_KNOWLEDGE_FILES).toBe(40);
    });

    it('scales compute dimensions across paid tiers without exceeding the per-user sandbox ceiling', () => {
      const tiers = ['free', 'basic', 'premium', 'max', 'ultra'] as const;
      const turns = tiers.map((tier) => getPlanMaxConcurrentTurns(tier) ?? Number.MAX_SAFE_INTEGER);
      const sandboxes = tiers.map((tier) => getPlanMaxSandboxes(tier) ?? Number.MAX_SAFE_INTEGER);
      const ttls = tiers.map((tier) => getPlanSandboxTtlMs(tier));
      const tools = tiers.map((tier) => getPlanMaxConnectorTools(tier) ?? Number.MAX_SAFE_INTEGER);
      const tasks = tiers.map((tier) => getPlanMaxScheduledTasks(tier) ?? Number.MAX_SAFE_INTEGER);

      expect(turns).toEqual([1, 1, 4, 20, 40]);
      for (let index = 1; index < tools.length; index += 1) {
        expect(tools[index]!).toBeGreaterThan(tools[index - 1]!);
      }
      // Scheduled tasks start at Premium (owner decision 2026-12-01) and grow to
      // Max; Ultra holds at the per-user sweep ceiling Max already reaches.
      expect(tasks.slice(0, 2)).toEqual([0, 0]);
      expect(tasks[2]!).toBeGreaterThan(0);
      expect(tasks[3]!).toBeGreaterThan(tasks[2]!);
      expect(tasks[4]!).toBeGreaterThanOrEqual(tasks[3]!);
      expect(Math.max(...tasks)).toBeLessThanOrEqual(PLATFORM_SCHEDULE_RUNS_PER_SWEEP);

      expect(sandboxes[0]).toBeGreaterThan(0);
      expect(ttls[0]).toBeGreaterThan(0);
      for (let index = 1; index < ttls.length; index += 1) {
        expect(ttls[index]!).toBeGreaterThanOrEqual(ttls[index - 1]!);
      }
      expect(Math.max(...ttls)).toBeLessThanOrEqual(MANAGED_SANDBOX_LONGEST_RUN_MS);

      for (let index = 1; index < sandboxes.length; index += 1) {
        expect(sandboxes[index]!).toBeGreaterThanOrEqual(sandboxes[index - 1]!);
      }
      expect(Math.max(...sandboxes)).toBe(MAX_MANAGED_SANDBOXES_PER_USER);
    });

    it('includes AGI Code only where the plan gives its coding agent a sandbox and a daily budget', () => {
      for (const plan of Object.keys(BILLING_PLAN_PRICING)) {
        expect(planIncludesAgiCode(plan), plan).toBe(
          getPlanMaxSandboxes(plan) > 0 && getPlanCodeHarnessDailyCeilingCents(plan) > 0,
        );
      }
      expect(getPlanMaxSandboxes('free')).toBeGreaterThan(0);
      expect(planIncludesAgiCode('free')).toBe(false);
      expect(planIncludesAgiCode('hobby')).toBe(false);
      expect(planIncludesAgiCode(null)).toBe(false);
      for (const plan of [...SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER, 'team', 'enterprise']) {
        expect(planIncludesAgiCode(plan), plan).toBe(true);
      }
    });

    it('names the first plan on the upgrade ladder that includes AGI Code', () => {
      const minimum = agiCodeMinimumPlan();

      expect(minimum).toBe(SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find(planIncludesAgiCode));
      expect(minimum).not.toBeNull();
    });

    it('names the first plan on the upgrade ladder that includes scheduled tasks', () => {
      const minimum = scheduledTasksMinimumPlan();

      expect(minimum).not.toBeNull();
      expect(getPlanMaxScheduledTasks(minimum)).not.toBe(0);
      const ladder: readonly string[] = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER;
      for (const lower of ladder.slice(0, ladder.indexOf(minimum!))) {
        expect(getPlanMaxScheduledTasks(lower), lower).toBe(0);
      }
    });

    it('fails unknown tiers closed and keeps Enterprise at the per-user sandbox ceiling', () => {
      expect(getPlanMaxConcurrentTurns('hobby')).toBe(0);
      expect(getPlanMaxSandboxes(undefined)).toBe(0);
      expect(getPlanMaxScheduledTasks(null)).toBe(0);
      expect(getPlanSandboxTtlMs('hobby')).toBe(0);

      expect(getPlanMaxConcurrentTurns('enterprise')).toBeNull();
      expect(getPlanMaxSandboxes('enterprise')).toBe(MAX_MANAGED_SANDBOXES_PER_USER);
      expect(getPlanMaxConnectorTools('enterprise')).toBeNull();
      expect(getPlanMaxScheduledTasks('enterprise')).toBeNull();
      expect(getPlanSandboxTtlMs('enterprise')).toBeGreaterThan(0);
    });

    it('gives the coding harness a daily ceiling that rises with the plan and is zero off managed cloud', () => {
      const paid = ['basic', 'premium', 'max', 'ultra'] as const;
      const ceilings = paid.map((tier) => getPlanCodeHarnessDailyCeilingCents(tier));
      for (let index = 1; index < ceilings.length; index += 1) {
        expect(ceilings[index]!).toBeGreaterThan(ceilings[index - 1]!);
      }
      expect(getPlanCodeHarnessDailyCeilingCents('team')).toBe(
        getPlanCodeHarnessDailyCeilingCents('premium'),
      );
      expect(getPlanCodeHarnessDailyCeilingCents('enterprise')).toBe(
        ENTERPRISE_CODE_HARNESS_DAILY_CEILING_CENTS,
      );
      for (const tier of ['free', 'local-only', 'byok', 'hobby', undefined, null] as const) {
        expect(getPlanCodeHarnessDailyCeilingCents(tier)).toBe(0);
      }
    });

    it('denies managed sandboxes and scheduled tasks to the local trust boundary', () => {
      for (const tier of ['local-only', 'byok'] as const) {
        expect(getPlanMaxSandboxes(tier)).toBe(0);
        expect(getPlanSandboxTtlMs(tier)).toBe(0);
        expect(getPlanMaxScheduledTasks(tier)).toBe(0);
        expect(getPlanMaxConcurrentTurns(tier)).toBeNull();
      }
    });
  });

  describe('single-tier identity predicates', () => {
    const PREDICATE_BY_TIER: Readonly<
      Record<
        Exclude<BillingPlanTier, 'team' | 'team_premium'>,
        (value: string | null | undefined) => boolean
      >
    > = {
      'local-only': isLocalOnlyPlanTier,
      byok: isByokPlanTier,
      free: isFreeBillingPlanTier,
      basic: isBasicPlanTier,
      premium: isPremiumPlanTier,
      max: isMaxPlanTier,
      ultra: isUltraPlanTier,
      enterprise: isEnterprisePlanTier,
    };

    it('matches only its own tier and rejects every other one, null and undefined', () => {
      const allTiers = Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[];
      for (const [tier, predicate] of Object.entries(PREDICATE_BY_TIER)) {
        expect(predicate(tier)).toBe(true);
        for (const other of allTiers) {
          if (other === tier) continue;
          expect(predicate(other)).toBe(false);
        }
        expect(predicate(null)).toBe(false);
        expect(predicate(undefined)).toBe(false);
      }
    });

    it('reports the three tiers with no possible managed spend as free of charge', () => {
      expect(isFreeOfChargePlanTier('local-only')).toBe(true);
      expect(isFreeOfChargePlanTier('byok')).toBe(true);
      expect(isFreeOfChargePlanTier('free')).toBe(true);
      for (const tier of ['basic', 'premium', 'max', 'ultra', 'team', 'enterprise'] as const) {
        expect(isFreeOfChargePlanTier(tier)).toBe(false);
      }
      expect(isFreeOfChargePlanTier(null)).toBe(false);
      expect(isFreeOfChargePlanTier(undefined)).toBe(false);
    });
  });

  describe('attachment size limits', () => {
    it('keeps every plan within the size the upload scanner accepts', () => {
      for (const [tier, limits] of Object.entries(BILLING_PLAN_PRODUCT_LIMITS)) {
        expect(limits.maxAttachmentBytes, tier).toBeLessThanOrEqual(MAX_ATTACHMENT_BYTES);
      }
      expect(MAX_PLAN_ATTACHMENT_BYTES).toBeLessThanOrEqual(MAX_ATTACHMENT_BYTES);
    });
  });

  describe('large chat file limits', () => {
    const MIB = 1024 ** 2;
    const GIB = 1024 ** 3;
    const tiers = Object.keys(BILLING_PLAN_PRODUCT_LIMITS) as BillingPlanTier[];
    const INLINE_ONLY: readonly BillingPlanTier[] = ['local-only', 'byok', 'free'];

    const expectedByTier: Record<
      Exclude<BillingPlanTier, 'local-only' | 'byok' | 'free'>,
      { daily: number; intakes: number }
    > = {
      basic: { daily: 2 * GIB, intakes: 3 },
      premium: { daily: 10 * GIB, intakes: 3 },
      max: { daily: 25 * GIB, intakes: 5 },
      ultra: { daily: 50 * GIB, intakes: 5 },
      team: { daily: 25 * GIB, intakes: 5 },
      team_premium: { daily: 25 * GIB, intakes: 5 },
      enterprise: { daily: 50 * GIB, intakes: 5 },
    };

    it('defines every field on every tier as a whole number of bytes or intakes', () => {
      for (const tier of tiers) {
        const limits = BILLING_PLAN_PRODUCT_LIMITS[tier];
        for (const value of [
          limits.maxChatFileBytes,
          limits.dailyChatFileUploadBytes,
          limits.maxConcurrentChatFileIntakes,
        ]) {
          expect(Number.isSafeInteger(value), tier).toBe(true);
          expect(value, tier).toBeGreaterThanOrEqual(0);
        }
      }
    });

    it('keeps Free, BYOK and Local at the inline limit with no budget and no intakes', () => {
      for (const tier of INLINE_ONLY) {
        const limits = BILLING_PLAN_PRODUCT_LIMITS[tier];
        expect(limits.maxChatFileBytes, tier).toBe(MAX_ATTACHMENT_BYTES);
        expect(limits.dailyChatFileUploadBytes, tier).toBe(0);
        expect(limits.maxConcurrentChatFileIntakes, tier).toBe(0);
      }
    });

    it('gives every paid tier 500 MiB per file and its budget and intakes', () => {
      for (const [tier, expected] of Object.entries(expectedByTier)) {
        const limits = BILLING_PLAN_PRODUCT_LIMITS[tier as BillingPlanTier];
        expect(limits.maxChatFileBytes, tier).toBe(500 * MIB);
        expect(limits.dailyChatFileUploadBytes, tier).toBe(expected.daily);
        expect(limits.maxConcurrentChatFileIntakes, tier).toBe(expected.intakes);
      }
    });

    it('leaves no paid tier below Free on any of the three fields', () => {
      const free = BILLING_PLAN_PRODUCT_LIMITS.free;
      for (const tier of tiers) {
        const limits = BILLING_PLAN_PRODUCT_LIMITS[tier];
        expect(limits.maxChatFileBytes, tier).toBeGreaterThanOrEqual(free.maxChatFileBytes);
        expect(limits.dailyChatFileUploadBytes, tier).toBeGreaterThanOrEqual(
          free.dailyChatFileUploadBytes,
        );
        expect(limits.maxConcurrentChatFileIntakes, tier).toBeGreaterThanOrEqual(
          free.maxConcurrentChatFileIntakes,
        );
      }
    });

    it('lets one day of uploads hold at least one file of the plan size', () => {
      for (const tier of tiers) {
        const limits = BILLING_PLAN_PRODUCT_LIMITS[tier];
        if (limits.maxConcurrentChatFileIntakes === 0) continue;
        expect(limits.dailyChatFileUploadBytes, tier).toBeGreaterThanOrEqual(
          limits.maxChatFileBytes,
        );
      }
    });

    it('answers each getter from the tier and gives an unknown plan nothing', () => {
      for (const tier of tiers) {
        const limits = BILLING_PLAN_PRODUCT_LIMITS[tier];
        expect(getPlanMaxChatFileBytes(tier), tier).toBe(limits.maxChatFileBytes);
        expect(getPlanDailyChatFileUploadBytes(tier), tier).toBe(limits.dailyChatFileUploadBytes);
        expect(getPlanMaxConcurrentChatFileIntakes(tier), tier).toBe(
          limits.maxConcurrentChatFileIntakes,
        );
      }
      for (const unknown of ['enterprise-plus', '', null, undefined]) {
        expect(getPlanMaxChatFileBytes(unknown)).toBe(0);
        expect(getPlanDailyChatFileUploadBytes(unknown)).toBe(0);
        expect(getPlanMaxConcurrentChatFileIntakes(unknown)).toBe(0);
      }
    });

    it('exports the largest plan file size and leaves the inline attachment size alone', () => {
      expect(MAX_PLAN_CHAT_FILE_BYTES).toBe(500 * MIB);
      expect(MAX_PLAN_CHAT_FILE_BYTES).toBe(
        Math.max(...tiers.map((tier) => BILLING_PLAN_PRODUCT_LIMITS[tier].maxChatFileBytes)),
      );
      expect(MAX_ATTACHMENT_BYTES).toBe(25 * MIB);
      for (const tier of tiers) {
        expect(BILLING_PLAN_PRODUCT_LIMITS[tier].maxAttachmentBytes, tier).toBe(
          MAX_ATTACHMENT_BYTES,
        );
      }
      expect(MAX_PLAN_ATTACHMENT_BYTES).toBe(MAX_ATTACHMENT_BYTES);
    });
  });
});

describe('billing period not renewed', () => {
  it('is a known quota block, so the chat shows a notice instead of a raw error', () => {
    const block = classifyManagedQuotaErrorCode(BILLING_PERIOD_NOT_RENEWED_CODE);
    expect(block).not.toBeNull();
    expect(block?.kind).toBe('billing_period');
    expect(block?.showUpgradeCta).toBe(false);
    expect(block?.showResetTime).toBe(false);
    expect(block?.reason).toContain('has not renewed');
    expect(BILLING_PERIOD_NOT_RENEWED_CODE).toBe('billing_period_not_renewed');
  });
});

describe('Free refusal reasons', () => {
  it('names the account cap with one stable value both the server and the clients read', () => {
    expect(FREE_ACCOUNT_CAP_REFUSAL_REASON).toBe('account_cap');
    // The refusal it tags is the Free token cap, whose catalog line is the client's sentence.
    expect(classifyManagedQuotaErrorCode('free_trial_token_budget_reached')).toMatchObject({
      kind: 'free_trial',
      feature: 'token_cap',
    });
  });
});
