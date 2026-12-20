import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { LOCALIZED_PRICING_PATH } from '@agiworkforce/cloud-contracts';
import {
  getDefaultAutoRoutingProfile,
  getMinimumRequiredTier,
  getPublishedPlanPriceCents,
  listCanonicalModels,
  PLAN_LABEL,
  type SelfServePaidPlanTier,
} from '@agiworkforce/types';

const checkoutMocks = vi.hoisted(() => ({
  upgradeToBasicPlan: vi.fn(async () => undefined),
  upgradeToProPlan: vi.fn(async () => undefined),
  upgradeToMaxPlan: vi.fn(async () => undefined),
  upgradeToMax15xPlan: vi.fn(async () => undefined),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-i18next', async (importOriginal) => {
  const { createInstance } = await import('i18next');
  const { resources } = await import('@agiworkforce/i18n');
  const instance = createInstance();
  await instance.init({
    lng: 'en',
    fallbackLng: false,
    resources,
    ns: ['pricing', 'models'],
    defaultNS: 'pricing',
    interpolation: { escapeValue: false },
  });
  const t = instance.getFixedT('en', 'pricing');
  return { ...(await importOriginal<ReactI18nextModule>()), useTranslation: () => ({ t }) };
});
vi.mock('sonner', () => ({
  toast: { loading: vi.fn(() => 'toast'), dismiss: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock('@features/billing/services/stripe-payments', async (importOriginal) => ({
  ...(await importOriginal<StripePaymentsModule>()),
  ...checkoutMocks,
}));
vi.mock('@features/billing/components/UpgradeConfirmDialog', () => ({
  UpgradeConfirmDialog: () => null,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));
vi.mock('@shared/stores/authentication-store', () => ({
  applyCacheScope: vi.fn(),
  cleanupAllStores: vi.fn(),
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { id: 'user-1', email: 'ada@example.com' } }),
}));

const ABOVE_PLAN = listCanonicalModels().find((model) => {
  const minimum = getMinimumRequiredTier(model.id);
  return minimum !== null && minimum !== 'basic' && minimum !== 'free';
})!;
const ABOVE_PLAN_LABEL = PLAN_LABEL[getMinimumRequiredTier(ABOVE_PLAN.id)!];

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: [
      {
        id: ABOVE_PLAN.id,
        displayName: ABOVE_PLAN.name,
        provider: ABOVE_PLAN.provider,
        providerLabel: ABOVE_PLAN.provider,
        developer: 'fixture',
        developerLabel: 'Fixture',
        routes: [],
        family: null,
        isRouter: false,
        releasedOn: null,
        stage: null,
        openWeight: false,
        contextTokens: null,
        maxOutputTokens: null,
        inputPerMillion: 0,
        outputPerMillion: 0,
        priceBand: null,
        capabilities: {},
        admitted: false,
        minimumPlanLabel: ABOVE_PLAN_LABEL,
        availability: 'live',
        requiresEnvironment: null,
      },
    ],
    developers: [{ key: 'fixture', label: 'Fixture', admittedCount: 0, totalCount: 1 }],
    count: 1,
    planLabel: 'Premium',
    retry: () => undefined,
  }),
}));

import { queryClient } from '@shared/stores/query-client';
import { useUpgradePlanFlow } from '@features/billing/hooks/useUpgradePlanFlow';
import { ComposerFooter } from '../ComposerFooter';
import { useModelStore } from '@shared/stores/model-store';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';

type ReactI18nextModule = typeof import('react-i18next');
type StripePaymentsModule = typeof import('@features/billing/services/stripe-payments');
type CsrfModule = typeof import('@/lib/client/csrf');

const AUTO = getDefaultAutoRoutingProfile().id;
const FREE: SubscriptionPlan = {
  tier: 'free',
  display_name: 'Free',
  status: 'active',
  current_period_end: null,
  plan_name: 'Free',
};
const PAID_PLANS: readonly SelfServePaidPlanTier[] = ['basic', 'premium', 'max', 'ultra', 'team'];
const LOCALIZED_PRICING = {
  country: 'US',
  requestedCurrency: 'usd',
  plans: Object.fromEntries(
    PAID_PLANS.map((plan) => [
      plan,
      {
        monthly: {
          amountMinor: getPublishedPlanPriceCents(plan, 'monthly'),
          currency: 'usd',
          localized: false,
          checkoutReady: true,
        },
      },
    ]),
  ),
};

function serve(upgrades: { upgradeGateEnabled: boolean; accessGranted: boolean }) {
  vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url === LOCALIZED_PRICING_PATH) {
      return { ok: true, status: 200, json: async () => LOCALIZED_PRICING } as Response;
    }
    if (url.includes('/api/status/notices')) {
      return { ok: true, json: async () => ({ notices: [] }) } as Response;
    }
    if (url.endsWith('/api/waitlist')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ joinedPlans: [], ...upgrades }),
      } as Response;
    }
    return new Response(null, { status: 404 });
  });
}

function Harness() {
  const { openUpgradeDialog, upgradeDialogs } = useUpgradePlanFlow({
    user: { id: 'user-1', email: 'ada@example.com' },
    subscription: FREE,
    currentTier: 'free',
    billingPolicyReady: true,
    openSettings: vi.fn(),
  });
  return (
    <>
      <ComposerFooter showModelSelector onUpgradeRequest={() => openUpgradeDialog(null)} />
      {upgradeDialogs}
    </>
  );
}

async function chooseAboveFreeModel() {
  render(
    <QueryClientProvider client={queryClient}>
      <Harness />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /, change model$/ }));
  const dialog = screen.getByRole('dialog', { name: 'Models' });
  fireEvent.click(within(dialog).getByRole('button', { name: /^All models/ }));
  fireEvent.click(within(dialog).getByRole('option', { name: new RegExp(ABOVE_PLAN.name) }));
}

describe('choosing a model above the plan while paid upgrades are not open', () => {
  beforeEach(() => {
    queryClient.clear();
    vi.clearAllMocks();
    useBillingStore.setState({ subscription: FREE, unauthenticated: false });
    useModelStore.setState({ selectedModelId: AUTO, routingProfile: 'auto' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('offers the waitlist and no purchase, and keeps the model', async () => {
    serve({ upgradeGateEnabled: true, accessGranted: false });

    await chooseAboveFreeModel();

    expect(
      (await screen.findAllByRole('button', { name: /^Join the .+ waitlist$/ })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryAllByRole('button', { name: /^Get / })).toHaveLength(0);
    expect(checkoutMocks.upgradeToProPlan).not.toHaveBeenCalled();
    expect(useModelStore.getState().selectedModelId).toBe(AUTO);
  });

  it('offers the purchase once upgrades are open to the account', async () => {
    serve({ upgradeGateEnabled: true, accessGranted: true });

    await chooseAboveFreeModel();

    await waitFor(() =>
      expect(screen.queryAllByRole('button', { name: /^Get / }).length).toBeGreaterThan(0),
    );
    expect(screen.queryAllByRole('button', { name: /waitlist$/ })).toHaveLength(0);
    expect(useModelStore.getState().selectedModelId).toBe(AUTO);
  });
});
