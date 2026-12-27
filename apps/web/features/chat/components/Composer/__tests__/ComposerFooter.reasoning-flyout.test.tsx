import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/types');
type ScanModule1 = typeof import('@/features/chat/hooks/use-fast-mode-availability');
type ScanModule2 = typeof import('@shared/config/llm');
type ScanModule3 = typeof import('@agiworkforce/routing');
type ScanModule4 = typeof import('@agiworkforce/ui');
type ScanModule5 = typeof import('zustand/middleware');

type OriginalWebChatStoreModule = typeof import('@shared/stores/web-chat-store');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import {
  EFFORT_DESCRIPTION,
  EFFORT_LABEL,
  featureDefinition,
  featureMaturityLabel,
} from '@agiworkforce/types';

const sel = vi.hoisted(() => ({ id: 'fixture-six-level' }));

const MODELS = vi.hoisted(() => [
  {
    id: 'fixture-six-level',
    name: 'Six-Level Fixture',
    provider: 'OpenAI',
    providerKey: 'openai',
    description: 'Frontier',
  },
  {
    id: 'fixture-always-on',
    name: 'Always-On Fixture',
    provider: 'Anthropic',
    providerKey: 'anthropic',
    description: 'Adaptive reasoning',
  },
  {
    id: 'fixture-fast-mode',
    name: 'Fast Mode Fixture',
    provider: 'Anthropic',
    providerKey: 'anthropic',
    description: 'Adaptive reasoning',
  },
  {
    id: 'fixture-four-level',
    name: 'Four-Level Fixture',
    provider: 'Google',
    providerKey: 'google',
    description: 'Cheap',
  },
  {
    id: 'fixture-no-reasoning',
    name: 'Non-Reasoning Fixture',
    provider: 'Perplexity',
    providerKey: 'perplexity',
    description: 'Search',
  },
  {
    id: 'fixture-five-level',
    name: 'Five-Level Fixture',
    provider: 'Anthropic',
    providerKey: 'anthropic',
    description: 'Frontier',
  },
  {
    id: 'fixture-switch-only',
    name: 'Switch-Only Fixture',
    provider: 'Alibaba',
    providerKey: 'qwen',
    description: 'Thinks unless told not to',
  },
  {
    id: 'fixture-switch-and-levels',
    name: 'Switch-And-Levels Fixture',
    provider: 'DeepSeek',
    providerKey: 'deepseek',
    description: 'Thinks unless told not to',
  },
  {
    id: 'fixture-standard',
    name: 'Standard Fixture',
    provider: 'Anthropic',
    providerKey: 'anthropic',
    description: 'Fast',
  },
  {
    id: 'fixture-four-level-secondary',
    name: 'Four-Level Secondary Fixture',
    provider: 'Google',
    providerKey: 'google',
    description: 'Fast',
  },
  {
    id: 'future-preview-model',
    name: 'Future Preview Model',
    provider: 'OpenAI',
    providerKey: 'openai',
    description: 'Frontier',
    availability: 'coming_soon' as const,
    unavailableReason: 'GA announced 2026-07-09; 404 on our key.',
  },
]);

const REASONING_BY_MODEL = vi.hoisted(
  () =>
    ({
      'fixture-six-level': {
        capable: true,
        control: 'effort_levels',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
        defaultEffort: 'medium',
        canDisableThinking: true,
      },
      'fixture-always-on': {
        capable: true,
        control: 'always_on',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['low', 'medium', 'high'],
        defaultEffort: 'medium',
        canDisableThinking: false,
      },
      'fixture-fast-mode': {
        capable: true,
        control: 'always_on',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['low', 'medium', 'high'],
        defaultEffort: 'medium',
        canDisableThinking: false,
      },
      'fixture-four-level': {
        capable: true,
        control: 'always_on',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['minimal', 'low', 'medium', 'high'],
        defaultEffort: 'medium',
        canDisableThinking: false,
      },
      'fixture-no-reasoning': {
        capable: false,
        control: 'none',
        supportedEfforts: [],
        canDisableThinking: false,
      },
      'fixture-five-level': {
        capable: true,
        control: 'effort_levels',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        defaultEffort: 'medium',
        canDisableThinking: true,
      },
      'fixture-switch-only': {
        capable: true,
        control: 'thinking_toggle',
        request: { api: 'chat', effortPath: null, togglePath: 'enable_thinking' },
        canDisableThinking: true,
        chatThinkingDefault: 'on',
      },
      'fixture-switch-and-levels': {
        capable: true,
        control: 'thinking_toggle',
        request: { api: 'chat', effortPath: 'reasoning_effort', togglePath: 'thinking.type' },
        supportedEfforts: ['low', 'high', 'max'],
        defaultEffort: 'high',
        canDisableThinking: true,
        chatThinkingDefault: 'on',
      },
      'fixture-standard': {
        capable: true,
        control: 'effort_levels',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['low', 'medium', 'high'],
        defaultEffort: 'medium',
        canDisableThinking: true,
      },
      'fixture-four-level-secondary': {
        capable: true,
        control: 'always_on',
        request: { api: 'chat', effortPath: 'reasoning_effort' },
        supportedEfforts: ['minimal', 'low', 'medium', 'high'],
        defaultEffort: 'medium',
        canDisableThinking: false,
      },
    }) as Record<string, Record<string, unknown>>,
);

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  const { modelWithFastTier } = await import('@agiworkforce/types/synthetic-traits');
  const fastModel = modelWithFastTier();
  return {
    ...actual,
    getModelMetadataById: (id: string) =>
      id === 'fixture-fast-mode' ? { ...fastModel, id } : actual.getModelMetadataById(id),
  };
});

vi.mock('@/features/chat/hooks/use-fast-mode-availability', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  useFastModeAvailability: () => ({ allowed: true, reason: null }),
}));

vi.mock('@shared/stores/model-store', () => ({
  useModelStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      selectedModelId: sel.id,
      setSelectedModelId: (id: string) => {
        sel.id = id;
      },
      getSelectedModel: () => MODELS.find((m) => m.id === sel.id) ?? MODELS[0],
    }),
  AVAILABLE_MODELS: MODELS,
  findSelectableModel: (id: string) =>
    MODELS.find(
      (model) =>
        model.id === id && (model as { availability?: string }).availability !== 'coming_soon',
    ) ?? null,
  isSelectableModelId: (id: string) =>
    MODELS.some(
      (model) =>
        model.id === id && (model as { availability?: string }).availability !== 'coming_soon',
    ),
}));

const billing = vi.hoisted(() => ({ tier: 'max' }));
vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      subscription: { tier: billing.tier },
      dailyUsage_cents: 0,
      dailyLimit_cents: 0,
    }),
}));

vi.mock('@shared/config/llm', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return {
    ...actual,
    getModelReasoning: (modelId: string) =>
      REASONING_BY_MODEL[modelId] ?? {
        capable: false,
        control: 'none',
        supportedEfforts: [],
      },
    getAllowedAutoModesForTier: () => ['auto-economy', 'auto-balanced', 'auto-premium'],
    getBestAutoModeForTier: () => 'fixture-six-level',
    isModelAllowedForTier: () => true,
  };
});

vi.mock('@/lib/free-trial-config', () => ({
  FREE_TRIAL_MODELS: [],
  FREE_TRIAL_MODEL: 'fixture-four-level',
}));

const thinking = vi.hoisted((): { enabled: boolean | null; effort: string | null } => ({
  enabled: true,
  effort: 'medium',
}));
const fastState = vi.hoisted(() => ({ on: false }));
const setFast = vi.hoisted(() => vi.fn());
vi.mock('@shared/stores/thinking-store', () => ({
  useThinkingStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      enabled: thinking.enabled,
      effort: thinking.effort,
      fast: fastState.on,
      setFast,
      setEnabled: (v: boolean) => {
        thinking.enabled = v;
      },
      setEffort: (v: string) => {
        thinking.effort = v;
        thinking.enabled = true;
      },
    }),
}));

const CATALOGUE_ENTRIES = vi.hoisted(() => [
  {
    id: 'future-preview-model',
    displayName: 'Future Preview Model',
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
    admitted: true,
    minimumPlanLabel: null,
    availability: 'coming_soon',
    requiresEnvironment: null,
  },
]);

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: CATALOGUE_ENTRIES,
    developers: [{ key: 'openai', label: 'openai', admittedCount: 1, totalCount: 1 }],
    count: CATALOGUE_ENTRIES.length,
    planLabel: 'Ultra',
  }),
}));

vi.mock('@features/chat/lib/use-model-favourites', () => ({
  useModelFavourites: () => ({ favouriteModelIds: [], toggleFavourite: vi.fn() }),
}));

vi.mock('@shared/stores/web-chat-store', async (importOriginal) => ({
  ...(await importOriginal<OriginalWebChatStoreModule>()),
  useChatStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ activeConversationId: null, conversations: [], messages: [] }),
}));
vi.mock('@agiworkforce/routing', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  assessModelSwitchCache: () => ({ warn: false, resetsCache: false }),
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  useConfirmAction: () => ({ confirm: () => undefined, dialog: null }),
  useMenuKeyboard: () => undefined,
  Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children, asChild }: { children: React.ReactNode; asChild?: boolean }) =>
    asChild ? <>{children}</> : <div>{children}</div>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="popover-content">{children}</div>
  ),
  Switch: (props: { checked?: boolean }) => (
    <div data-testid="switch" data-checked={props.checked ? 'true' : 'false'} />
  ),
  Slider: (props: {
    value?: number[];
    min?: number;
    max?: number;
    step?: number;
    valueLabel?: string;
    thumbAriaLabel?: string;
    thumbAriaDescribedBy?: string;
    rangeClassName?: string;
    onValueChange?: (value: number[]) => void;
    onValueCommit?: (value: number[]) => void;
  }) => (
    <input
      type="range"
      data-fill={props.rangeClassName}
      value={props.value?.[0] ?? 0}
      min={props.min}
      max={props.max}
      step={props.step}
      aria-label={props.thumbAriaLabel}
      aria-describedby={props.thumbAriaDescribedBy}
      aria-valuetext={props.valueLabel}
      onChange={(event) => {
        const next = [Number(event.currentTarget.value)];
        props.onValueChange?.(next);
        props.onValueCommit?.(next);
      }}
    />
  ),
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
vi.mock('@shared/components/agi/AgiMark', () => ({ AgiMark: () => null }));
vi.mock('zustand/middleware', async () => {
  const actual = await vi.importActual<ScanModule5>('zustand/middleware');
  return { ...actual, persist: (config: (set: unknown) => unknown) => config };
});

import { ComposerFooter } from '../ComposerFooter';

const effortTrigger = () => screen.getByRole('button', { name: /^Reasoning effort/ });
const effortSlider = () => screen.getByRole('slider', { name: 'Reasoning effort' });
const effortLevel = () => effortSlider().getAttribute('aria-valuetext')?.split(',')[0];
const moveEffort = (index: number) =>
  fireEvent.change(effortSlider(), { target: { value: String(index) } });

describe('ComposerFooter · reasoning/effort flyout', () => {
  beforeEach(() => {
    thinking.enabled = true;
    thinking.effort = 'medium';
    billing.tier = 'max';
  });

  it('registers Fast mode as a governed beta feature', () => {
    expect(featureDefinition('fast_mode')).toMatchObject({
      maturity: 'beta',
      governance: { userFacing: true, killSwitch: 'fast_mode' },
    });
  });

  it('shows the canonical Beta label beside Fast mode in the effort panel', () => {
    sel.id = 'fixture-fast-mode';
    render(<ComposerFooter />);

    const panel = effortSlider().closest('[data-testid="popover-content"]') as HTMLElement;
    const label = within(panel).getByText('Fast mode');
    expect(label.parentElement).toHaveTextContent(featureMaturityLabel('beta') ?? '');
    expect(screen.getByText(featureMaturityLabel('beta') ?? '')).toHaveClass(
      'text-muted-foreground',
    );
  });

  it('puts Fast mode on its own pill beside the effort control', () => {
    sel.id = 'fixture-fast-mode';
    setFast.mockClear();
    render(<ComposerFooter />);

    const pill = screen.getByRole('button', { name: 'Fast mode' });
    expect(pill).toHaveTextContent('Fast');
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: /fast mode on/ })).not.toBeInTheDocument();

    fireEvent.click(pill);
    expect(setFast).toHaveBeenCalledWith(true);
  });

  it('draws Fast as text and as a lightning icon that the footer container query swaps', () => {
    sel.id = 'fixture-fast-mode';
    render(<ComposerFooter />);

    const pill = screen.getByRole('button', { name: 'Fast mode' });
    const word = within(pill).getByText('Fast mode');
    const icon = pill.querySelector('svg');

    expect(word).toHaveClass('@max-[32.5rem]:hidden');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveClass('hidden', '@max-[32.5rem]:block');
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    expect(pill.getAttribute('title')).toContain('Fast mode');
  });

  it('presses the pill and fills the lightning icon while Fast is on', () => {
    sel.id = 'fixture-fast-mode';
    fastState.on = true;
    try {
      render(<ComposerFooter />);

      const pill = screen.getByRole('button', { name: 'Fast mode' });
      expect(pill).toHaveAttribute('aria-pressed', 'true');
      expect(pill.querySelector('svg')).toHaveClass('fill-current');
    } finally {
      fastState.on = false;
    }
  });

  it('shows no Fast pill for a model without a fast tier', () => {
    sel.id = 'fixture-six-level';
    render(<ComposerFooter />);
    expect(screen.queryByRole('button', { name: 'Fast mode' })).not.toBeInTheDocument();
  });

  it('(a) Six-Level Fixture exposes its six exact levels on the effort slider', () => {
    sel.id = 'fixture-six-level';
    render(<ComposerFooter />);
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.medium);
    expect(effortTrigger()).toHaveClass('pointer-coarse:min-h-11');
    expect(effortSlider()).toHaveAttribute('min', '0');
    expect(effortSlider()).toHaveAttribute('max', '5');
    expect(effortLevel()).toBe(EFFORT_LABEL.medium);
    expect(screen.getByRole('button', { name: /, change model$/ })).not.toHaveTextContent(
      EFFORT_LABEL.medium,
    );
  });

  it('fills the effort slider with the one blue of the app, the blue of Send', () => {
    sel.id = 'fixture-six-level';
    render(<ComposerFooter />);
    expect(effortSlider()).toHaveAttribute('data-fill', 'bg-[var(--chat-accent-primary)]');
  });

  it('names each level by its API value and describes it in one plain line', () => {
    sel.id = 'fixture-six-level';
    render(<ComposerFooter />);
    expect(effortTrigger()).toHaveTextContent('medium');
    expect(effortSlider()).toHaveAttribute('aria-valuetext', 'medium, 3 of 6');
    const description = screen.getByTestId('effort-description');
    expect(description).toHaveTextContent(EFFORT_DESCRIPTION.medium);
    expect(effortSlider()).toHaveAttribute('aria-describedby', description.id);
  });

  it('(b) non-reasoning Non-Reasoning Fixture shows NO effort control', () => {
    sel.id = 'fixture-no-reasoning';
    render(<ComposerFooter />);
    expect(screen.queryByRole('button', { name: /^Reasoning effort/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('Four-Level Fixture exposes its catalog-backed minimal/low/medium/high slider', () => {
    sel.id = 'fixture-four-level';
    thinking.effort = 'low';
    render(<ComposerFooter />);

    expect(screen.getByText('Always on for this model')).toBeInTheDocument();
    expect(effortSlider()).toHaveAttribute('max', '3');
    expect(effortLevel()).toBe(EFFORT_LABEL.low);
  });

  it('(c) Five-Level Fixture exposes five catalog levels through the slider', () => {
    sel.id = 'fixture-five-level';
    render(<ComposerFooter />);
    expect(effortSlider()).toHaveAttribute('max', '4');
  });

  it('(c2) Five-Level Fixture hides the slider while extended thinking is off', () => {
    sel.id = 'fixture-five-level';
    thinking.enabled = false;
    render(<ComposerFooter />);
    expect(screen.getByTestId('switch')).toHaveAttribute('data-checked', 'false');
    expect(effortTrigger()).toHaveTextContent('Off');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('shows the switch on for a model that thinks unless told not to, before anyone picks', () => {
    sel.id = 'fixture-switch-only';
    thinking.enabled = null;
    thinking.effort = null;
    render(<ComposerFooter />);
    expect(screen.getByTestId('switch')).toHaveAttribute('data-checked', 'true');
    expect(effortTrigger()).toHaveTextContent('Thinking');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByText(/Extended thinking is off/u)).not.toBeInTheDocument();
  });

  it('shows Off on that model once the person turns it off', () => {
    sel.id = 'fixture-switch-only';
    thinking.enabled = false;
    thinking.effort = null;
    render(<ComposerFooter />);
    expect(screen.getByTestId('switch')).toHaveAttribute('data-checked', 'false');
    expect(effortTrigger()).toHaveTextContent('Off');
  });

  it('starts a model with both a switch and levels on, at its own default level', () => {
    sel.id = 'fixture-switch-and-levels';
    thinking.enabled = null;
    thinking.effort = null;
    render(<ComposerFooter />);
    expect(screen.getByTestId('switch')).toHaveAttribute('data-checked', 'true');
    expect(effortLevel()).toBe(EFFORT_LABEL.high);
  });

  it('(a2) Four-Level Secondary Fixture exposes its exact minimal/low/medium/high slider', () => {
    sel.id = 'fixture-four-level-secondary';
    thinking.effort = 'minimal';
    render(<ComposerFooter />);
    expect(effortSlider()).toHaveAttribute('max', '3');
    expect(effortLevel()).toBe(EFFORT_LABEL.minimal);
    moveEffort(3);
    expect(thinking.effort).toBe('high');
  });

  it('changes reasoning effort on the public composer and keeps the model', () => {
    sel.id = 'fixture-standard';
    thinking.enabled = true;
    thinking.effort = 'medium';
    const view = render(<ComposerFooter />);

    expect(screen.getByText('Effort')).toBeInTheDocument();
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.medium);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      'Standard Fixture',
    );

    moveEffort(2);
    expect(thinking.effort).toBe('high');
    view.rerender(<ComposerFooter />);
    expect(effortLevel()).toBe(EFFORT_LABEL.high);
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.high);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      'Standard Fixture',
    );
  });

  it('sets Extended from the public composer effort slider and keeps the model', () => {
    sel.id = 'fixture-five-level';
    thinking.enabled = true;
    thinking.effort = 'medium';
    const view = render(<ComposerFooter />);

    expect(screen.getByText('Effort')).toBeInTheDocument();
    expect(effortLevel()).toBe(EFFORT_LABEL.medium);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      'Five-Level Fixture',
    );

    moveEffort(3);
    expect(thinking.effort).toBe('xhigh');
    view.rerender(<ComposerFooter />);
    expect(effortLevel()).toBe(EFFORT_LABEL.xhigh);
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.xhigh);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      'Five-Level Fixture',
    );
  });

  it('sets Maximum from the public composer effort slider and keeps the model', () => {
    sel.id = 'fixture-five-level';
    thinking.enabled = true;
    thinking.effort = 'medium';
    const view = render(<ComposerFooter />);

    expect(screen.getByText('Effort')).toBeInTheDocument();
    expect(effortLevel()).toBe(EFFORT_LABEL.medium);

    moveEffort(4);
    expect(thinking.effort).toBe('max');
    view.rerender(<ComposerFooter />);
    expect(effortLevel()).toBe(EFFORT_LABEL.max);
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.max);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      'Five-Level Fixture',
    );
  });

  it('keeps effort as its own control beside the model trigger, not inside the picker', () => {
    sel.id = 'fixture-four-level-secondary';
    thinking.effort = 'medium';
    render(<ComposerFooter />);

    const modelTrigger = screen.getByRole('button', { name: /, change model$/ });
    expect(
      modelTrigger.compareDocumentPosition(effortTrigger()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Effort$/ })).not.toBeInTheDocument();

    const panel = effortSlider().closest('[data-testid="popover-content"]') as HTMLElement;
    expect(within(panel).getByText('Always on for this model')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /all models/i })).not.toBeInTheDocument();
  });

  it('(e) Always-On Fixture shows mandatory reasoning without an off switch', () => {
    sel.id = 'fixture-always-on';
    thinking.enabled = false;
    render(<ComposerFooter />);

    expect(screen.getByText('Always on for this model')).toBeInTheDocument();
    expect(screen.queryByText(/Off is not supported/)).not.toBeInTheDocument();
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.medium);
    expect(thinking.enabled).toBe(false);
    expect(screen.queryByTestId('switch')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Toggle extended thinking')).not.toBeInTheDocument();
  });

  it('maps global Off to Direct only when the provider supports none', () => {
    sel.id = 'fixture-six-level';
    thinking.enabled = false;
    thinking.effort = 'high';
    render(<ComposerFooter />);
    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.none);
    expect(effortLevel()).toBe(EFFORT_LABEL.none);
    expect(screen.queryByText(/default/i)).not.toBeInTheDocument();
    expect(thinking).toEqual({ enabled: false, effort: 'high' });
  });

  it('(f) Six-Level Fixture is live, selected, and has no stale availability badge', () => {
    sel.id = 'fixture-six-level';
    render(<ComposerFooter />);

    const row = screen.getByRole('button', { name: 'Six-Level Fixture' });
    expect(row).not.toBeDisabled();
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(within(row).queryByText('Coming soon')).not.toBeInTheDocument();
  });

  it('runs the slider across the gated levels and locks them for an unentitled tier', () => {
    sel.id = 'fixture-six-level';
    billing.tier = 'free';
    const onUpgradeRequest = vi.fn();
    render(<ComposerFooter onUpgradeRequest={onUpgradeRequest} />);

    expect(effortSlider()).toHaveAttribute('max', '5');
    expect(effortLevel()).toBe(EFFORT_LABEL.medium);
    moveEffort(4);
    expect(thinking.effort).toBe('medium');
    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Locked levels need a higher plan.')).toBeInTheDocument();
    expect(effortSlider()).toHaveAttribute('aria-valuetext', `${EFFORT_LABEL.medium}, 3 of 6`);

    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    expect(onUpgradeRequest).toHaveBeenCalledTimes(2);
  });

  it('does not present a persisted gated effort as active for an unentitled tier', () => {
    sel.id = 'fixture-six-level';
    billing.tier = 'free';
    thinking.effort = 'max';
    render(<ComposerFooter />);

    expect(effortTrigger()).toHaveTextContent(EFFORT_LABEL.medium);
    expect(effortLevel()).toBe(EFFORT_LABEL.medium);
  });

  it('keeps a synthetic future preview non-selectable and non-focusable', () => {
    sel.id = 'fixture-six-level';
    render(<ComposerFooter />);
    fireEvent.click(screen.getByRole('button', { name: /all models/i }));
    const row = screen.getByRole('option', {
      name: /future preview model.*coming soon/i,
    });
    expect(row).toBeDisabled();
    expect(screen.getByText('Coming soon')).toBeInTheDocument();
  });
});
