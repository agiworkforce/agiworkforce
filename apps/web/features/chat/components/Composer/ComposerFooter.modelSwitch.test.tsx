import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getModelMetadataById, isAutoModeModelId } from '@agiworkforce/types';
import { modelLock } from '@features/chat/lib/model-plan-admission';
import { ComposerFooter } from './ComposerFooter';
import { contextBudgetTokens, estimateMessageTokens } from './model-compatibility';
import { useModelStore, AVAILABLE_MODELS, type AIModel } from '@shared/stores/model-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@shared/stores/web-auth-store';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock('@features/chat/lib/use-model-catalogue', async () => {
  const { AVAILABLE_MODELS: models } = await import('@shared/stores/model-store');
  const entries = models
    .filter((model) => !isAutoModeModelId(model.id))
    .map((model) => ({
      id: model.id,
      displayName: model.name,
      provider: model.providerKey,
      providerLabel: model.provider,
      developer: 'all',
      developerLabel: 'All',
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
    }));
  return {
    useModelCatalogue: () => ({
      status: 'ready',
      entries,
      developers: [
        { key: 'all', label: 'All', admittedCount: entries.length, totalCount: entries.length },
      ],
      count: entries.length,
      planLabel: 'Premium',
      retry: () => undefined,
    }),
  };
});

interface Catalogued {
  model: AIModel;
  contextWindow: number;
  budget: number;
}

const PREMIUM_SUBSCRIPTION = {
  tier: 'premium',
  display_name: 'Premium',
  status: 'active',
  current_period_end: null,
  plan_name: 'Premium',
} as const;

function catalogued(model: AIModel): Catalogued | null {
  const meta = getModelMetadataById(model.id);
  if (!meta?.contextWindow) return null;
  return {
    model,
    contextWindow: meta.contextWindow,
    budget: contextBudgetTokens(meta.contextWindow, meta.maxOutputTokens ?? 0),
  };
}

function seedConversation(messages: unknown[]): void {
  useChatStore.setState({
    activeConversationId: 'conv-1',
    conversations: [
      { id: 'conv-1', title: 'T', createdAt: '', updatedAt: '', model: null },
    ] as never,
    messages: messages as never,
  });
}

function renderFooter() {
  return render(<ComposerFooter showModelSelector />);
}

async function openPicker(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('button', { name: /, change model$/ }));
  await screen.findByRole('button', { name: /More models/ });
}

/** Switching a model is a More models act: Auto and Fast change no model. */
async function openMoreModels(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('button', { name: /More models/ }));
}

function catalogueRows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
}

function rowFor(name: string): HTMLElement {
  const row = catalogueRows().find((element) => (element.textContent ?? '').includes(name));
  if (!row) throw new Error(`no catalogue row for ${name}`);
  return row;
}

/** Models the catalogue offers this plan, so the test drives the real control. */
let anchor: Catalogued;
let target: Catalogued;

beforeAll(async () => {
  useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION, unauthenticated: false });
  useModelStore.setState({ selectedModelId: AVAILABLE_MODELS[0]!.id });
  seedConversation([]);
  const offered = AVAILABLE_MODELS.filter(
    (model) => !isAutoModeModelId(model.id) && !modelLock(model, 'premium').locked,
  )
    .map(catalogued)
    .filter((entry): entry is Catalogued => entry !== null)
    .sort((a, b) => a.contextWindow - b.contextWindow);
  expect(offered.length).toBeGreaterThan(1);
  target = offered[0]!;
  anchor = offered[offered.length - 1]!;
});

const PROBE_CHARS = 10_000;

function tokensPerChar(model: AIModel): number {
  const probe = { id: 'probe', role: 'user', content: 'x'.repeat(PROBE_CHARS), createdAt: '' };
  return estimateMessageTokens(probe as never, model.id) / PROBE_CHARS;
}

/** Just long enough that the smallest offered window cannot hold it while the largest can. */
function overflowingTurn(): Record<string, unknown> {
  const chars = Math.ceil(target.budget / tokensPerChar(target.model)) + PROBE_CHARS;
  expect(chars * tokensPerChar(anchor.model)).toBeLessThan(anchor.budget);
  return { id: 'm1', role: 'user', content: 'x'.repeat(chars), createdAt: '' };
}

beforeEach(() => {
  useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION, unauthenticated: false });
  useModelStore.setState({ selectedModelId: anchor.model.id });
  seedConversation([]);
});

describe('ComposerFooter model switch compatibility', () => {
  it('leaves the selected model unchanged when the menu is opened and closed', async () => {
    const user = userEvent.setup();
    const before = useModelStore.getState().selectedModelId;
    renderFooter();

    await openPicker(user);
    await user.keyboard('{Escape}');

    expect(useModelStore.getState().selectedModelId).toBe(before);
    expect(screen.queryByRole('button', { name: /More models/ })).toBeNull();
  });

  it('shows the selected model name and keeps that label when the menu closes', async () => {
    const user = userEvent.setup();
    const before = useModelStore.getState().selectedModelId;
    renderFooter();

    const button = screen.getByRole('button', { name: /, change model$/ });
    expect(button).toHaveTextContent(anchor.model.name);

    await openPicker(user);
    await user.keyboard('{Escape}');

    expect(useModelStore.getState().selectedModelId).toBe(before);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      anchor.model.name,
    );
  });

  it('gates a switch whose context window cannot hold the conversation', async () => {
    const user = userEvent.setup();
    seedConversation([overflowingTurn()]);
    renderFooter();
    await openPicker(user);
    await openMoreModels(user);

    await user.click(rowFor(target.model.name));

    const finding = await screen.findByText(/Older messages will be left out/i);
    expect(finding.getAttribute('data-compatibility-code')).toBe('context_overflow');
    expect(finding.textContent).toContain(target.model.name);
    expect(useModelStore.getState().selectedModelId).toBe(anchor.model.id);
  });

  it('commits the switch only after the warning is acknowledged', async () => {
    const user = userEvent.setup();
    seedConversation([overflowingTurn()]);
    renderFooter();
    await openPicker(user);
    await openMoreModels(user);
    await user.click(rowFor(target.model.name));
    await screen.findByText(/Older messages will be left out/i);

    await user.click(screen.getByRole('button', { name: 'Switch anyway' }));

    await waitFor(() => {
      expect(useModelStore.getState().selectedModelId).toBe(target.model.id);
    });
  });

  it('keeps the current model when the warning is declined', async () => {
    const user = userEvent.setup();
    seedConversation([overflowingTurn()]);
    renderFooter();
    await openPicker(user);
    await openMoreModels(user);
    await user.click(rowFor(target.model.name));
    await user.click(await screen.findByRole('button', { name: `Keep ${anchor.model.name}` }));

    expect(useModelStore.getState().selectedModelId).toBe(anchor.model.id);
    expect(screen.queryByText(/Older messages will be left out/i)).toBeNull();
  });

  it('switches without a gate when the conversation fits the target window', async () => {
    const user = userEvent.setup();
    seedConversation([{ id: 'm1', role: 'user', content: 'hi', createdAt: '' }]);
    renderFooter();
    await openPicker(user);
    await openMoreModels(user);

    await user.click(rowFor(target.model.name));

    await waitFor(() => {
      expect(useModelStore.getState().selectedModelId).toBe(target.model.id);
    });
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(
      target.model.name,
    );
    expect(screen.queryByRole('button', { name: 'Switch anyway' })).toBeNull();
  });

  it('returns focus to the message box after a model is chosen', async () => {
    const user = userEvent.setup();
    seedConversation([{ id: 'm1', role: 'user', content: 'hi', createdAt: '' }]);
    render(
      <>
        <textarea data-composer-textarea aria-label="Message" />
        <ComposerFooter showModelSelector />
      </>,
    );
    await openPicker(user);
    await openMoreModels(user);

    await user.click(rowFor(target.model.name));

    await waitFor(() => {
      expect(screen.getByLabelText('Message')).toHaveFocus();
    });
  });

  it('keeps focus on the model button when the menu closes with Escape', async () => {
    const user = userEvent.setup();
    render(
      <>
        <textarea data-composer-textarea aria-label="Message" />
        <ComposerFooter showModelSelector />
      </>,
    );
    await openPicker(user);

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /, change model$/ })).toHaveFocus();
    });
  });

  it('repeats the server substitution disclosure in the picker', async () => {
    const user = userEvent.setup();
    seedConversation([
      { id: 'm1', role: 'user', content: 'hi', createdAt: '' },
      {
        id: 'm2',
        role: 'assistant',
        content: 'hello',
        createdAt: '',
        model: target.model.id,
        fallbackReason: 'managed_failover',
      },
    ]);
    renderFooter();
    await openPicker(user);

    const notice = await screen.findByRole('status', { name: 'Model compatibility' });
    expect(notice.textContent).toContain(target.model.name);
    expect(notice.textContent).toMatch(/unavailable/i);
  });

  it('shows no compatibility notice when the conversation fits and asks for nothing extra', async () => {
    const user = userEvent.setup();
    seedConversation([{ id: 'm1', role: 'user', content: 'hi', createdAt: '' }]);
    renderFooter();
    await openPicker(user);

    expect(screen.queryByRole('status', { name: 'Model compatibility' })).toBeNull();
  });
});
