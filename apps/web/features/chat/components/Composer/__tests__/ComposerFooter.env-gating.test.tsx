import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/ui');
type ScanModule1 = typeof import('zustand/middleware');
type LastPickedModelModule = typeof import('@features/chat/lib/last-picked-model');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

const FIXTURE_AVAILABLE_MODELS = vi.hoisted(
  () =>
    [
      {
        id: 'fixture-standard-model',
        name: 'Standard Model',
        provider: 'OpenAI',
        providerKey: 'openai',
        description: 'Fast and capable',
        // requiresEnvironment absent
      },
      {
        id: 'hypothetical-e2b-model',
        name: 'E2B Sandbox Model',
        provider: 'Anthropic',
        providerKey: 'anthropic',
        description: 'Requires E2B sandbox',
        requiresEnvironment: 'e2b' as const,
      },
    ] as Record<string, unknown>[],
);

vi.mock('@features/chat/lib/last-picked-model', async (importOriginal) => ({
  ...(await importOriginal<LastPickedModelModule>()),
  selectWithoutPicking: (select: () => void) => select(),
  recordPickedModel: () => undefined,
}));

vi.mock('@shared/stores/model-store', () => ({
  useModelStore: (
    selector: (s: {
      selectedModelId: string;
      setSelectedModelId: () => void;
      getSelectedModel: () => {
        id: string;
        name: string;
        provider: string;
        providerKey: string;
        description: string;
        requiresEnvironment?: 'e2b' | 'local-runtime';
      };
    }) => unknown,
  ) => {
    const state = {
      selectedModelId: 'hypothetical-e2b-model',
      setSelectedModelId: vi.fn(),
      getSelectedModel: () => ({
        id: 'hypothetical-e2b-model',
        name: 'E2B Sandbox Model',
        provider: 'Anthropic',
        providerKey: 'anthropic',
        description: 'Requires E2B sandbox',
        requiresEnvironment: 'e2b' as const,
      }),
    };
    return selector(state);
  },
  AVAILABLE_MODELS: FIXTURE_AVAILABLE_MODELS,
  findSelectableModel: (id: string) =>
    FIXTURE_AVAILABLE_MODELS.find((model) => model['id'] === id) ?? null,
  isSelectableModelId: (id: string) => FIXTURE_AVAILABLE_MODELS.some((model) => model['id'] === id),
}));

const CATALOGUE_ENTRIES = vi.hoisted(() => [
  {
    id: 'hypothetical-e2b-model',
    displayName: 'E2B Sandbox Model',
    provider: 'anthropic',
    providerLabel: 'anthropic',
    developer: 'anthropic',
    developerLabel: 'anthropic',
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
    admitted: true,
    minimumPlanLabel: null,
    availability: 'live',
    requiresEnvironment: 'e2b' as const,
  },
  {
    id: 'fixture-standard-model',
    displayName: 'Standard Model',
    provider: 'anthropic',
    providerLabel: 'anthropic',
    developer: 'anthropic',
    developerLabel: 'anthropic',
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
    admitted: true,
    minimumPlanLabel: null,
    availability: 'live',
    requiresEnvironment: null,
  },
]);

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: CATALOGUE_ENTRIES,
    developers: [{ key: 'anthropic', label: 'anthropic', admittedCount: 2, totalCount: 2 }],
    count: CATALOGUE_ENTRIES.length,
    planLabel: 'Ultra',
  }),
}));

vi.mock('@features/chat/lib/use-model-favourites', () => ({
  useModelFavourites: () => ({ favouriteModelIds: [], toggleFavourite: vi.fn() }),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (
    selector: (s: {
      subscription: { tier: string } | null;
      dailyUsage_cents: number;
      dailyLimit_cents: number;
    }) => unknown,
  ) => {
    const state = {
      subscription: { tier: 'max' },
      dailyUsage_cents: 0,
      dailyLimit_cents: 0,
    };
    return selector(state);
  },
}));

vi.mock('@shared/config/llm', async (importOriginal) => ({
  ...(await importOriginal()),
  getAllowedAutoModesForTier: () => ['auto-economy', 'auto-balanced', 'auto-premium'],
  getBestAutoModeForTier: () => 'auto-premium',
  getModelMetadata: (id: string) => {
    if (id === 'fixture-standard-model') {
      return {
        id: 'fixture-standard-model',
        name: 'Standard Model',
        capabilities: { thinking: true },
      };
    }
    if (id === 'hypothetical-e2b-model') {
      return {
        id: 'hypothetical-e2b-model',
        name: 'E2B Sandbox Model',
        capabilities: { thinking: false },
        requiresEnvironment: 'e2b',
      };
    }
    return null;
  },
  isModelAllowedForTier: (_id: string, _tier: string) => true,
  splitEffortsByEntitlement: () => ({ allowed: [], gated: [] }),
  getModelReasoning: (_id: string) => ({ capable: false, control: 'none' }),
  FREE_TRIAL_MODELS: [],
  normalizeModelId: (id: string) => id,
}));

vi.mock('@/lib/free-trial-config', () => ({
  FREE_TRIAL_MODELS: [],
  FREE_TRIAL_MODEL: 'fixture-free-trial-model',
}));

vi.mock('../StyleSelector', () => ({
  StyleSelector: () => <div data-testid="style-selector" />,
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

vi.mock('@agiworkforce/provider-protocol', () => ({
  supportsOpenAIReasoningEffort: () => false,
}));

vi.mock('zustand/middleware', async () => {
  const actual = await vi.importActual<ScanModule1>('zustand/middleware');
  return {
    ...actual,
    persist: (config: (set: unknown) => unknown) => config,
  };
});

import { ComposerFooter } from '../ComposerFooter';

describe('ComposerFooter · environment gating (Phase A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('(a) normal model without requiresEnvironment is selectable, no env-lock indicator', () => {
    render(<ComposerFooter />);
    fireEvent.click(screen.getByRole('button', { name: /More models/i }));

    const gptRow = screen.getByRole('option', { name: /Standard Model/ });
    expect(gptRow).toBeInTheDocument();
    expect(gptRow).not.toBeDisabled();
    expect(gptRow.getAttribute('aria-label')).toBe('Standard Model');
  });

  it('(b) env-gated model is locked in the catalogue and carries the environment reason', () => {
    render(<ComposerFooter />);
    fireEvent.click(screen.getByRole('button', { name: /More models/i }));

    const envLockedRow = screen.getByRole('option', {
      name: /e2b sandbox model.*requires managed compute/i,
    });
    expect(envLockedRow).toBeInTheDocument();
    expect(envLockedRow).toBeDisabled();
  });

  it('(b) env-gated model shows "Beta", not a plan name', () => {
    render(<ComposerFooter />);
    fireEvent.click(screen.getByRole('button', { name: /More models/i }));

    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(screen.queryByText(/^Upgrade to use/)).not.toBeInTheDocument();
  });

  it('(b) env-gated row uses native disabled semantics, not an upgrade path', () => {
    render(<ComposerFooter />);
    fireEvent.click(screen.getByRole('button', { name: /More models/i }));

    expect(screen.getByRole('option', { name: /e2b sandbox model/i })).toBeDisabled();
  });
});
