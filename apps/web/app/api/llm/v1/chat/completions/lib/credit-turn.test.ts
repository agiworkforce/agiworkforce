import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CREDIT_OPEN_CAPABILITIES,
  canAccessModelForSubscriptionTier,
  canUseBillingPlanCapability,
  canUseCapabilityWithCredits,
  getDefaultModelFor,
  isAutoModeModelId,
  listCanonicalModels,
} from '@agiworkforce/types';

type FreeTrialServiceModule = typeof import('@/lib/services/free-trial-service');
type PrepaidCreditServiceModule = typeof import('@/lib/services/prepaid-credit-service');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ access: vi.fn(), released: vi.fn(), freeUsage: vi.fn() }));
vi.mock('@/lib/services/prepaid-credit-service', async (importOriginal) => ({
  ...(await importOriginal<PrepaidCreditServiceModule>()),
  readCreditAccess: mocks.access,
  payPerUseReleased: mocks.released,
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialServiceModule>()),
  getFreeTrialPublicUsage: mocks.freeUsage,
}));

import { canAccessModel } from '@/lib/model-tiers';
import { creditsPayForTurn, turnNeedsCredits, type CreditTurnAsk } from './credit-turn';

const FREE_MODEL = getDefaultModelFor('free', 'chat')!;
const PAID_MODEL = listCanonicalModels().find(
  ({ id }) =>
    !isAutoModeModelId(id) &&
    canAccessModel(id, 'max') &&
    !canAccessModelForSubscriptionTier(id, 'free'),
)!.id;
const db = vi.fn(async () => ({}) as never);

function pays(ask: CreditTurnAsk, overrides: Record<string, unknown> = {}) {
  return creditsPayForTurn({
    db,
    userId: 'user-1',
    planTier: 'free',
    surface: 'web',
    ask,
    ...overrides,
  } as Parameters<typeof creditsPayForTurn>[0]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ open: true, availableMicrousd: 1_000_000 });
  mocks.released.mockResolvedValue(true);
  mocks.freeUsage.mockResolvedValue({ hasUsageRemaining: true });
});

describe('what credits are asked to pay for on Free', () => {
  it('is a model, a feature or an image that Free lacks, never what Free includes', () => {
    expect(turnNeedsCredits('free', { model: PAID_MODEL })).toBe(true);
    expect(turnNeedsCredits('free', { workMode: 'agiwork' })).toBe(true);
    expect(turnNeedsCredits('free', { research: true })).toBe(true);
    expect(turnNeedsCredits('free', { imageAsked: true })).toBe(true);
    expect(turnNeedsCredits('free', { model: FREE_MODEL })).toBe(false);
    expect(turnNeedsCredits('free', { model: 'auto', workMode: 'chat' })).toBe(false);
  });

  it('is nothing on a plan, whose own rules decide', () => {
    for (const plan of ['premium', 'max', 'ultra', 'team', 'enterprise', 'byok']) {
      expect(turnNeedsCredits(plan, { model: PAID_MODEL, research: true }), plan).toBe(false);
    }
  });
});

describe('creditsPayForTurn', () => {
  it('pays for a model Free lacks while the balance may pay', async () => {
    await expect(pays({ model: PAID_MODEL })).resolves.toBe(true);
    mocks.access.mockResolvedValue({ open: false, availableMicrousd: 0 });
    await expect(pays({ model: PAID_MODEL })).resolves.toBe(false);
  });

  it('leaves a turn Free serves to Free, and takes it over only once Free’s usage is spent', async () => {
    await expect(pays({ model: FREE_MODEL })).resolves.toBe(false);
    mocks.freeUsage.mockResolvedValue({ hasUsageRemaining: false });
    await expect(pays({ model: FREE_MODEL })).resolves.toBe(true);
  });

  it('reads nothing for a Free turn while the release switch is off', async () => {
    mocks.released.mockResolvedValue(false);
    await expect(pays({ model: FREE_MODEL })).resolves.toBe(false);
    expect(db).not.toHaveBeenCalled();
    expect(mocks.access).not.toHaveBeenCalled();
  });

  it.each(['mobile', 'cli', 'vscode', 'api', 'unknown'])(
    'never pays on %s, which credits do not open',
    async (surface) => {
      await expect(pays({ model: PAID_MODEL, research: true }, { surface })).resolves.toBe(false);
      expect(mocks.access).not.toHaveBeenCalled();
    },
  );
});

describe('the capabilities credits open', () => {
  it('are images, deep research and multi-step tasks, and nothing a plan sells as its own', () => {
    expect([...CREDIT_OPEN_CAPABILITIES].sort()).toEqual([
      'agi_work',
      'deep_research',
      'image_generation',
    ]);
    for (const capability of ['developer_surfaces', 'managed_api', 'video_generation'] as const) {
      expect(canUseCapabilityWithCredits('free', capability, true), capability).toBe(false);
    }
  });

  it('open only on Free and only while credits pay', () => {
    expect(canUseCapabilityWithCredits('free', 'deep_research', true)).toBe(true);
    expect(canUseCapabilityWithCredits('free', 'deep_research', false)).toBe(false);
    expect(canUseCapabilityWithCredits('byok', 'deep_research', true)).toBe(false);
    expect(canUseCapabilityWithCredits('premium', 'deep_research', false)).toBe(
      canUseBillingPlanCapability('premium', 'deep_research'),
    );
  });
});
