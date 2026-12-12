import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@shared/config/llm');
type ScanModule1 = typeof import('@agiworkforce/ui');
type ScanModule2 = typeof import('zustand/middleware');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

const toastErrorMock = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastErrorMock } }));

const FIXTURE_AVAILABLE_MODELS = vi.hoisted(
  () =>
    [
      {
        id: 'fixture-primary-model',
        name: 'Primary Model',
        provider: 'OpenAI',
        providerKey: 'openai',
      },
      {
        id: 'fixture-secondary-model',
        name: 'Secondary Model',
        provider: 'Anthropic',
        providerKey: 'anthropic',
      },
      {
        id: 'fixture-locked-model',
        name: 'Locked Model',
        provider: 'Fixture Provider',
        providerKey: 'fixture-provider',
      },
    ] as Record<string, unknown>[],
);

vi.mock('@shared/stores/model-store', () => ({
  useModelStore: (
    selector: (s: {
      selectedModelId: string;
      setSelectedModelId: () => void;
      getSelectedModel: () => { id: string; name: string; provider: string };
    }) => unknown,
  ) => {
    const state = {
      selectedModelId: 'fixture-primary-model',
      setSelectedModelId: vi.fn(),
      getSelectedModel: () => ({
        id: 'fixture-primary-model',
        name: 'Primary Model',
        provider: 'OpenAI',
      }),
    };
    return selector(state);
  },
  AVAILABLE_MODELS: FIXTURE_AVAILABLE_MODELS,
  findSelectableModel: (id: string) =>
    FIXTURE_AVAILABLE_MODELS.find((model) => model['id'] === id) ?? null,
  isSelectableModelId: (id: string) => FIXTURE_AVAILABLE_MODELS.some((model) => model['id'] === id),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: unknown) => unknown) =>
    selector({
      subscription: { tier: 'max_15x' },
      initialized: true,
      isLoading: false,
      error: null,
    }),
}));

vi.mock('@shared/config/llm', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  isModelAllowedForTier: (modelId: string) => modelId !== 'fixture-locked-model',
}));

vi.mock('../StyleSelector', () => ({
  StyleSelector: () => <div data-testid="style-selector" />,
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children, asChild }: { children: React.ReactNode; asChild?: boolean }) =>
    asChild ? <>{children}</> : <div>{children}</div>,
  PopoverContent: ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLDivElement> & { children: React.ReactNode }) => (
    <div role="dialog" data-testid="popover-content" {...props}>
      {children}
    </div>
  ),
}));

vi.mock('zustand/middleware', async () => {
  const actual = await vi.importActual<ScanModule2>('zustand/middleware');
  return {
    ...actual,
    persist: (config: (set: unknown) => unknown) => config,
  };
});

import { ComposerFooter } from '../ComposerFooter';

describe('ComposerFooter · model selector integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the current model name in the selector button', () => {
    render(<ComposerFooter />);
    expect(screen.getByRole('button', { name: /change model/i })).toHaveTextContent(
      'Primary Model',
    );
  });

  it('renders the model selector button with aria-label', () => {
    render(<ComposerFooter />);
    expect(screen.getByRole('button', { name: /change model/i })).toHaveClass(
      'pointer-coarse:min-h-11',
    );
  });

  it('hides model selector when showModelSelector=false', () => {
    render(<ComposerFooter showModelSelector={false} />);
    expect(screen.queryByRole('button', { name: /change model/i })).not.toBeInTheDocument();
  });

  it('renders grouped model options (an All models section) when the selector is opened', async () => {
    render(<ComposerFooter />);
    await userEvent.click(screen.getByRole('button', { name: /change model/i }));
    expect(await screen.findByRole('button', { name: /^All models/ })).toBeInTheDocument();
  });

  it('names the selector dialog and titles it, as on AGI Mobile', () => {
    render(<ComposerFooter />);
    const dialog = screen.getByRole('dialog', { name: 'Models' });
    expect(dialog).toHaveAttribute('aria-label', 'Models');
    expect(within(dialog).getByRole('heading', { name: 'Models' })).toBeInTheDocument();
  });

  it('shows a saving state and keeps the prior model when durable persistence fails', async () => {
    let finishSave: ((saved: boolean) => void) | undefined;
    const onModelChange = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishSave = resolve;
        }),
    );
    render(<ComposerFooter onModelChange={onModelChange} />);

    await userEvent.click(screen.getByRole('button', { name: /change model/i }));
    await userEvent.click(screen.getByRole('button', { name: /secondary model/i }));

    expect(onModelChange).toHaveBeenCalledWith('fixture-secondary-model');
    expect(screen.getByRole('button', { name: /saving model selection/i })).toBeDisabled();

    finishSave?.(false);
    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: /change model/i })).toHaveTextContent(
      'Primary Model',
    );
  });
});

describe('ComposerFooter · layout', () => {
  it('does NOT render a persistent keyboard-send hint (founder directive, claude.ai parity)', () => {
    const { container } = render(<ComposerFooter />);
    expect(container.textContent).not.toMatch(/Cmd\+Enter|Enter to send|newline/i);
  });

  it('does NOT render BudgetTrackerDisplay on the composer face', () => {
    render(<ComposerFooter />);
    expect(screen.queryByTestId('budget-tracker-display')).not.toBeInTheDocument();
  });

  it('renders StyleSelector', () => {
    render(<ComposerFooter />);
    expect(screen.getByTestId('style-selector')).toBeInTheDocument();
  });

  it('renders model selector and style selector in the same row', () => {
    render(<ComposerFooter />);
    const styleSelector = screen.getByTestId('style-selector');
    const modelBtn = screen.getByRole('button', { name: /change model/i });
    expect(styleSelector).toBeInTheDocument();
    expect(modelBtn).toBeInTheDocument();
  });
});
