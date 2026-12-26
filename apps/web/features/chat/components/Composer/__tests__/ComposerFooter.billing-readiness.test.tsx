import { describe, it, expect, beforeEach, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/ui');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';

interface BillingState {
  subscription: { tier: string } | null;
  initialized: boolean;
  isLoading: boolean;
  error: string | null;
  unauthenticated?: boolean;
  dailyUsage_cents: number;
  dailyLimit_cents: number;
  refreshUser: () => Promise<void>;
}

const refreshUser = vi.fn(async () => undefined);

const billingState: BillingState = {
  subscription: null,
  initialized: true,
  isLoading: false,
  error: null,
  dailyUsage_cents: 0,
  dailyLimit_cents: 0,
  refreshUser,
};

const CATALOGUE_ENTRIES = vi.hoisted(() => [
  {
    id: 'fixture-premium-model',
    displayName: 'Premium Model',
    provider: 'openai',
    providerLabel: 'openai',
    developer: 'openai',
    developerLabel: 'openai',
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
    minimumPlanLabel: 'Premium',
    availability: 'live',
    requiresEnvironment: null,
  },
]);
const CATALOGUE_PROVIDERS = vi.hoisted(() => [
  { key: 'openai', label: 'openai', admittedCount: 0, totalCount: 1 },
]);

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: CATALOGUE_ENTRIES,
    developers: CATALOGUE_PROVIDERS,
    count: CATALOGUE_ENTRIES.length,
    planLabel: 'Free',
  }),
}));

vi.mock('@features/chat/lib/use-model-favourites', () => ({
  useModelFavourites: () => ({ favouriteModelIds: [], toggleFavourite: vi.fn() }),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (s: BillingState) => unknown) => selector(billingState),
}));

const FIXTURE_AVAILABLE_MODELS = vi.hoisted(
  () =>
    [
      {
        id: 'fixture-free-router',
        name: 'Free Router',
        provider: 'OpenRouter',
        providerKey: 'open_router',
        description: 'Free community models',
      },
      {
        id: 'fixture-premium-model',
        name: 'Premium Model',
        provider: 'OpenAI',
        providerKey: 'openai',
        description: 'Paid plans only',
      },
    ] as Record<string, unknown>[],
);

vi.mock('@shared/stores/model-store', () => ({
  useModelStore: (
    selector: (s: {
      selectedModelId: string;
      setSelectedModelId: () => void;
      getSelectedModel: () => unknown;
    }) => unknown,
  ) =>
    selector({
      selectedModelId: 'fixture-free-router',
      setSelectedModelId: vi.fn(),
      getSelectedModel: () => ({
        id: 'fixture-free-router',
        name: 'Free Router',
        provider: 'OpenRouter',
        providerKey: 'open_router',
        description: 'Free community models',
      }),
    }),
  AVAILABLE_MODELS: FIXTURE_AVAILABLE_MODELS,
  findSelectableModel: (id: string) =>
    FIXTURE_AVAILABLE_MODELS.find((model) => model['id'] === id) ?? null,
  isSelectableModelId: (id: string) => FIXTURE_AVAILABLE_MODELS.some((model) => model['id'] === id),
}));

vi.mock('@shared/config/llm', async (importOriginal) => ({
  ...(await importOriginal()),
  getAllowedAutoModesForTier: () => ['fixture-economy-auto'],
  getBestAutoModeForTier: () => 'fixture-free-router',
  getModelMetadata: () => null,
  getModelReasoning: () => ({ capable: false, control: 'none' }),
  isModelAllowedForTier: (_modelId: string, tier: string) => tier !== 'free',
  splitEffortsByEntitlement: () => ({ allowed: [], gated: [] }),
  normalizeModelId: (id: string) => id,
  FREE_TRIAL_MODELS: [],
}));

vi.mock('@/lib/free-trial-config', () => ({
  FREE_TRIAL_MODELS: [],
  FREE_TRIAL_MODEL: 'fixture-free-router',
}));

vi.mock('@shared/stores/thinking-store', () => ({
  useThinkingStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      enabled: false,
      effort: 'medium',
      fast: false,
      setFast: () => undefined,
    }),
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  useConfirmAction: () => ({ confirm: () => undefined, dialog: null }),
  useMenuKeyboard: () => undefined,
  Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children, asChild }: { children: React.ReactNode; asChild?: boolean }) =>
    asChild ? <>{children}</> : <div>{children}</div>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="popover-content">{children}</div>
  ),
  Slider: () => <div data-testid="slider" />,
  Switch: () => <div data-testid="switch" />,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children, asChild }: { children: React.ReactNode; asChild?: boolean }) =>
    asChild ? <>{children}</> : <div>{children}</div>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AlertDialog: ({ children, open }: { children: React.ReactNode; open?: boolean }) =>
    open ? <>{children}</> : null,
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogAction: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  AlertDialogCancel: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
}));

vi.mock('@shared/components/ProviderMark', () => ({
  ProviderMark: () => null,
  hasProviderMark: () => false,
}));

vi.mock('@shared/components/agi/AgiMark', () => ({
  AgiMark: () => null,
}));

import { ComposerFooter } from '../ComposerFooter';

/**
 * The short list only ever offers models the plan admits, so an upgrade claim
 * against a paying subscriber is structurally impossible there. This reads
 * whichever surface carries the claim once the plan is known: a short list
 * row, or the catalogue row once the disclosure is open.
 */
function shortListUpgradeClaims(): string[] {
  const picker = within(screen.getByTestId('popover-content'));
  return picker
    .queryAllByRole('button')
    .map((row) => `${row.getAttribute('aria-label') ?? ''} ${row.textContent ?? ''}`)
    .filter((text) => /upgrade/i.test(text));
}

function premiumRowLabel(): string {
  const shortListRow = screen.queryByRole('button', { name: /Premium Model/i });
  if (shortListRow) return shortListRow.getAttribute('aria-label') ?? '';
  const allModels = screen.queryByRole('button', { name: /All models/i });
  if (allModels) fireEvent.click(allModels);
  const row = screen.queryByRole('option', { name: /Premium Model/i });
  return row?.getAttribute('aria-label') ?? '';
}

describe('ComposerFooter · plan claims wait for billing readiness', () => {
  beforeEach(() => {
    billingState.subscription = null;
    billingState.initialized = true;
    billingState.isLoading = false;
    billingState.error = null;
    billingState.unauthenticated = undefined;
    refreshUser.mockClear();
  });

  it('does not claim an upgrade is required while /api/me is still loading', () => {
    billingState.initialized = false;
    billingState.isLoading = true;

    render(<ComposerFooter />);

    expect(shortListUpgradeClaims()).toEqual([]);
  });

  it('does not claim an upgrade is required when the account request failed', () => {
    billingState.error = 'Network request failed';

    render(<ComposerFooter />);

    expect(shortListUpgradeClaims()).toEqual([]);
  });

  it('offers no paid routing rows while the plan is still loading', () => {
    billingState.initialized = false;
    billingState.isLoading = true;

    render(<ComposerFooter />);

    const picker = within(screen.getByTestId('popover-content'));
    expect(picker.getByText("Loading your plan's models…")).toBeVisible();
    expect(picker.queryByRole('button', { name: /Premium Model/ })).toBeNull();
    for (const name of ['Auto', 'Auto: Instant', 'Auto: Best', 'Auto: Economy']) {
      expect(picker.queryByRole('button', { name })).toBeNull();
    }
  });

  it('offers a retry instead of paid routing rows when the account request failed', () => {
    billingState.error = 'Network request failed';

    render(<ComposerFooter />);

    const picker = within(screen.getByTestId('popover-content'));
    fireEvent.click(picker.getByRole('button', { name: /Could not load your plan's models/ }));
    expect(refreshUser).toHaveBeenCalledTimes(1);
    expect(picker.queryByRole('button', { name: /Premium Model/ })).toBeNull();
    for (const name of ['Auto', 'Auto: Instant', 'Auto: Best', 'Auto: Economy']) {
      expect(picker.queryByRole('button', { name })).toBeNull();
    }
  });

  it('keeps the retry in place and shows it as busy while the account is asked again', () => {
    billingState.error = 'Network request failed';
    billingState.isLoading = true;

    render(<ComposerFooter />);

    const picker = within(screen.getByTestId('popover-content'));
    const retry = picker.getByRole('button', { name: /Could not load your plan's models/ });
    expect(retry).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(retry);
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it('offers a paid plan its models with no claim and no loading line once the plan is known', () => {
    billingState.subscription = { tier: 'premium' };

    render(<ComposerFooter />);

    const picker = within(screen.getByTestId('popover-content'));
    expect(picker.getByRole('button', { name: 'Premium Model' })).toBeVisible();
    expect(picker.queryByText("Loading your plan's models…")).toBeNull();
    expect(shortListUpgradeClaims()).toEqual([]);
  });

  it('expands the Free section and marks paid models Upgrade to use for a signed-out visitor', () => {
    billingState.unauthenticated = true;

    render(<ComposerFooter />);

    expect(screen.getByRole('button', { name: 'Free models' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      within(screen.getByTestId('popover-content')).getByRole('button', { name: /Free Router/i }),
    ).toBeVisible();
    expect(premiumRowLabel()).toBe('Premium Model - Upgrade to use, Premium');
  });

  it('expands the Free section and marks paid models Upgrade to use on the free plan', () => {
    billingState.subscription = { tier: 'free' };

    render(<ComposerFooter />);

    expect(screen.getByRole('button', { name: 'Free models' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      within(screen.getByTestId('popover-content')).getByRole('button', { name: /Free Router/i }),
    ).toBeVisible();
    expect(premiumRowLabel()).toBe('Premium Model - Upgrade to use, Premium');
  });
});
