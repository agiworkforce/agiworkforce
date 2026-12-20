import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getMinimumRequiredTier, getProviderDefaultModel, PLAN_LABEL } from '@agiworkforce/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelSelector } from '../ModelSelector';
import { useChatStore } from '../../stores/chatStore';
import { CLOUD_FALLBACK_MODELS, useModelStore } from '../../stores/modelStore';
import { HostBridgeContext } from '../../lib/hostBridge';
import { createChatModelInfo } from '../../lib/modelInfo';
import { requireCatalogModel } from '../../test/modelCatalogFixtures';
import type { ChatExecutionMode } from '@agiworkforce/types';
import type { ModelInfo } from '../../lib/types';

const localModel: ModelInfo = {
  id: 'fixture-local-model',
  name: 'Local Model Fixture',
  provider: 'ollama',
  tier: 'standard',
  supportsThinking: false,
  supportsVision: true,
  supportsTools: true,
  contextWindow: 128_000,
  isLocal: true,
  isByok: false,
  metadataSource: 'runtime',
};

const byokModel: ModelInfo = {
  id: 'fixture-direct-model',
  name: 'Direct Provider Fixture',
  provider: 'openai',
  tier: 'standard',
  supportsThinking: true,
  supportsVision: true,
  supportsTools: true,
  contextWindow: 128_000,
  isLocal: false,
  isByok: true,
};

const switchableHighDefaultMetadata = requireCatalogModel(
  (model) =>
    model.reasoning?.canDisableThinking === true &&
    (model.reasoning.chatDefaultEffort ?? model.reasoning.defaultEffort) === 'high',
  'a switchable reasoning model whose chat default effort is high',
);
const switchableHighDefaultModel = createChatModelInfo({
  id: switchableHighDefaultMetadata.id,
  name: 'stale test host label',
  provider: switchableHighDefaultMetadata.provider,
  isLocal: false,
  isByok: true,
});

const mandatoryReasoningMetadata = requireCatalogModel(
  (model) =>
    model.reasoning?.canDisableThinking === false && model.reasoning.defaultEffort === 'high',
  'a mandatory reasoning model whose default effort is high',
);
const mandatoryReasoningModel = createChatModelInfo({
  id: mandatoryReasoningMetadata.id,
  name: 'stale test host label',
  provider: mandatoryReasoningMetadata.provider,
  isLocal: false,
  isByok: true,
});

const currentOpenAIModelId = getProviderDefaultModel('openai');
if (!currentOpenAIModelId) throw new Error('The catalog must expose a default OpenAI text model');
const currentOpenAIModel = createChatModelInfo({
  id: currentOpenAIModelId,
  name: 'stale test host label',
  provider: 'openai',
  isLocal: false,
  isByok: true,
});

const managedModel: ModelInfo = {
  id: 'auto-balanced',
  name: 'Auto Balanced',
  provider: 'managed_cloud',
  tier: 'standard',
  supportsThinking: true,
  supportsVision: true,
  supportsTools: true,
  contextWindow: 128_000,
  isLocal: false,
  isByok: false,
};

type TauriWindow = Window & { __TAURI_INTERNALS__?: unknown };

function seedDesktopShellWithoutPersistedMode() {
  window.localStorage.removeItem('app-mode-store');
  (window as TauriWindow).__TAURI_INTERNALS__ = {};
  useChatStore.setState({ activeConversationId: null, conversations: [] });
}

function seedConversation(executionMode: ChatExecutionMode, model?: string) {
  useChatStore.setState({
    activeConversationId: 'conversation-1',
    conversations: [
      {
        id: 'conversation-1',
        title: 'Trust boundary test',
        createdAt: '2026-07-14T00:00:00.000Z',
        updatedAt: '2026-07-14T00:00:00.000Z',
        pinned: false,
        executionMode,
        model,
      },
    ],
  });
}

describe('ModelSelector execution-boundary admission', () => {
  beforeEach(() => {
    window.localStorage.setItem('app-mode-store', JSON.stringify({ state: { mode: 'local' } }));
    useModelStore.setState({
      models: [localModel, byokModel, managedModel],
      selectedModelId: localModel.id,
      modelCatalogStatus: 'ready',
      modelCatalogError: null,
      recentModelIds: [],
      lastRoutingDecision: null,
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    delete (window as TauriWindow).__TAURI_INTERNALS__;
  });

  it('shows only local models for a local-only conversation', () => {
    seedConversation('local_only');
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.getAllByText(localModel.name).length).toBeGreaterThan(0);
    expect(screen.queryByText('Direct Provider Fixture')).toBeNull();
    expect(screen.queryByText('Auto Balanced')).toBeNull();
  });

  it('shows only runtime-reported capabilities for an uncatalogued local model', () => {
    seedConversation('local_only');
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    const row = screen.getByRole('button', { name: /Local Model Fixture/i });
    expect(row.textContent).toContain('Vision');
    expect(row.textContent).toContain('Function tools');
    expect(row.textContent).not.toContain('Balanced');
    expect(row.textContent).not.toContain('standard');
    expect(row.textContent).not.toContain('premium');
  });

  it('stays on the local catalog in the desktop shell with no persisted mode', () => {
    seedDesktopShellWithoutPersistedMode();
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.getAllByText('Local').length).toBeGreaterThan(0);
    expect(screen.getAllByText(localModel.name).length).toBeGreaterThan(0);
    expect(screen.queryByText('Direct Provider Fixture')).toBeNull();
    expect(screen.queryByText('Auto Balanced')).toBeNull();
  });

  it('never substitutes the cloud fallback catalog for an empty local catalog', () => {
    seedDesktopShellWithoutPersistedMode();
    useModelStore.setState({ models: [], selectedModelId: '' });
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.getByText('No local models detected')).toBeTruthy();
    for (const fallback of CLOUD_FALLBACK_MODELS) {
      expect(screen.queryByText(fallback.name)).toBeNull();
    }
  });

  it('shows an honest discovery state instead of a final empty diagnosis while loading', () => {
    seedDesktopShellWithoutPersistedMode();
    useModelStore.setState({
      models: [],
      selectedModelId: '',
      modelCatalogStatus: 'loading',
      modelCatalogError: null,
    });
    render(<ModelSelector onSettingsClick={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Select model' }).textContent).toContain(
      'Detecting models',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.getByRole('status').textContent).toContain('Looking for available local models');
    expect(screen.queryByText('No local models detected')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set up a local model' })).toBeNull();
  });

  it('keeps the last verified Local selection stable during a same-boundary refresh', () => {
    seedConversation('local_only', localModel.id);
    useModelStore.setState({
      models: [localModel],
      selectedModelId: localModel.id,
      modelCatalogStatus: 'loading',
      modelCatalogError: null,
    });
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.getByTestId('model-catalog-refreshing')).toBeTruthy();
    expect(screen.getAllByText(localModel.name).length).toBeGreaterThan(0);
    expect(useModelStore.getState().selectedModelId).toBe(localModel.id);
  });

  it('routes the explicit local setup action through the host settings callback', () => {
    const onSettingsClick = vi.fn();
    seedDesktopShellWithoutPersistedMode();
    useModelStore.setState({ models: [], selectedModelId: '' });
    render(<ModelSelector onSettingsClick={onSettingsClick} />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set up a local model' }));

    expect(onSettingsClick).toHaveBeenCalledOnce();
  });

  it('shows only direct-provider models for a BYOK conversation', () => {
    seedConversation('byok');
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.getAllByText('Direct Provider Fixture').length).toBeGreaterThan(0);
    expect(screen.queryByText(localModel.name)).toBeNull();
    expect(screen.queryByText('Auto Balanced')).toBeNull();
  });

  it('restores the conversation model when switching into a BYOK conversation', async () => {
    seedConversation('byok', byokModel.id);
    render(<ModelSelector />);

    await waitFor(() => {
      expect(useModelStore.getState().selectedModelId).toBe(byokModel.id);
    });
  });

  it('clears an inadmissible selection when the active boundary has no models', async () => {
    useModelStore.setState({ models: [byokModel], selectedModelId: byokModel.id });
    seedConversation('local_only');
    render(<ModelSelector />);

    await waitFor(() => {
      expect(useModelStore.getState().selectedModelId).toBe('');
    });
  });

  it('does not silently choose the first reachable local model', async () => {
    useModelStore.setState({ models: [localModel], selectedModelId: '' });
    seedConversation('local_only');
    render(<ModelSelector />);

    await waitFor(() => {
      expect(useModelStore.getState().selectedModelId).toBe('');
    });
    expect(screen.getByRole('button', { name: 'Select model' }).textContent).toContain(
      'Select model',
    );
  });

  it('persists a manual model choice through the host conversation seam', async () => {
    const setConversationModel = vi.fn();
    seedConversation('byok');
    useModelStore.setState({ selectedModelId: byokModel.id });
    render(
      <HostBridgeContext.Provider
        value={
          {
            getSnapshot: () => ({ activeConversationId: 'conversation-1', conversations: [] }),
            setConversationModel,
          } as never
        }
      >
        <ModelSelector />
      </HostBridgeContext.Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    fireEvent.click(screen.getByRole('button', { name: /Direct Provider Fixture/i }));

    await waitFor(() => {
      expect(setConversationModel).toHaveBeenCalledWith('conversation-1', byokModel.id);
    });
  });

  it('shows but never auto-selects or permits a non-live registry model', async () => {
    const comingSoonModel: ModelInfo = {
      ...managedModel,
      id: 'fixture-future-preview-model',
      name: 'Future Preview Model Fixture',
      provider: 'openai',
      availability: 'coming_soon',
    };
    window.localStorage.setItem('app-mode-store', JSON.stringify({ state: { mode: 'cloud' } }));
    useModelStore.setState({
      models: [comingSoonModel, managedModel],
      selectedModelId: comingSoonModel.id,
    });
    seedConversation('cloud_managed', comingSoonModel.id);
    render(<ModelSelector />);

    await waitFor(() => {
      expect(useModelStore.getState().selectedModelId).toBe(managedModel.id);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    expect(
      screen
        .getByRole('button', { name: /Future Preview Model Fixture/i })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByText('Coming soon')).toBeTruthy();
  });

  it('shows the current catalog OpenAI model as live and selectable', () => {
    useModelStore.setState({
      models: [currentOpenAIModel],
      selectedModelId: currentOpenAIModel.id,
    });
    seedConversation('byok', currentOpenAIModel.id);
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    const row = screen.getByRole('button', {
      name: (accessibleName) => accessibleName.includes(currentOpenAIModel.name),
    });
    expect(row.hasAttribute('disabled')).toBe(false);
    expect(row.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('Coming soon')).toBeNull();
  });

  it('labels an unknown dynamic-model context window honestly', () => {
    const unknownByokModel: ModelInfo = {
      ...byokModel,
      id: 'fixture-private-gateway-model',
      name: 'Custom Model Fixture',
      contextWindow: 0,
      metadataSource: 'unknown',
    };
    useModelStore.setState({ models: [unknownByokModel], selectedModelId: unknownByokModel.id });
    seedConversation('byok', unknownByokModel.id);
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    expect(screen.getByText('Unknown ctx')).toBeTruthy();
    expect(screen.getByText('Capabilities unverified')).toBeTruthy();
  });

  it('does not render a dead thinking toggle when the host has no effort handler', () => {
    seedConversation('byok', byokModel.id);
    useModelStore.setState({ selectedModelId: byokModel.id });
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.queryByRole('button', { name: 'Enable thinking mode' })).toBeNull();
  });

  it('enables a current model at its catalog default effort', () => {
    const onEffortChange = vi.fn();
    seedConversation('byok', switchableHighDefaultModel.id);
    useModelStore.setState({
      models: [switchableHighDefaultModel],
      selectedModelId: switchableHighDefaultModel.id,
    });
    render(<ModelSelector effort={null} onEffortChange={onEffortChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enable thinking mode' }));

    expect(onEffortChange).toHaveBeenCalledWith('high');
  });

  it('represents mandatory catalog reasoning without an off toggle', async () => {
    const onEffortChange = vi.fn();
    seedConversation('byok', mandatoryReasoningModel.id);
    useModelStore.setState({
      models: [mandatoryReasoningModel],
      selectedModelId: mandatoryReasoningModel.id,
    });
    render(<ModelSelector effort={null} onEffortChange={onEffortChange} />);

    await waitFor(() => expect(onEffortChange).toHaveBeenCalledWith('high'));
    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.queryByRole('button', { name: /thinking mode/i })).toBeNull();
    expect(screen.getByText('Always')).toBeTruthy();
  });
});

describe('ModelSelector BYOK entry from a Local conversation', () => {
  beforeEach(() => {
    window.localStorage.setItem('app-mode-store', JSON.stringify({ state: { mode: 'local' } }));
    useModelStore.setState({
      models: [localModel, byokModel],
      selectedModelId: localModel.id,
      modelCatalogStatus: 'ready',
      modelCatalogError: null,
      recentModelIds: [],
      lastRoutingDecision: null,
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  function renderWithBridge(requestByokConversation?: (id: string | null) => void) {
    return render(
      <HostBridgeContext.Provider
        value={
          {
            getSnapshot: () => ({ activeConversationId: 'conversation-1', conversations: [] }),
            ...(requestByokConversation ? { requestByokConversation } : {}),
          } as never
        }
      >
        <ModelSelector />
      </HostBridgeContext.Provider>,
    );
  }

  it('offers a separate BYOK chat and hands the Local conversation id to the host', () => {
    seedConversation('local_only');
    const requestByokConversation = vi.fn();
    renderWithBridge(requestByokConversation);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    expect(screen.queryByText('Direct Provider Fixture')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Use a model with your API key/i }));

    expect(requestByokConversation).toHaveBeenCalledWith('conversation-1');
  });

  it('hides the entry when the host cannot start a BYOK chat', () => {
    seedConversation('local_only');
    renderWithBridge();

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.queryByText(/Use a model with your API key/i)).toBeNull();
  });

  it('hides the entry when no provider key is configured', () => {
    useModelStore.setState({ models: [localModel] });
    seedConversation('local_only');
    renderWithBridge(vi.fn());

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    expect(screen.queryByText(/Use a model with your API key/i)).toBeNull();
  });

  it('labels a BYOK conversation with the provider whose key it uses', () => {
    seedConversation('byok');
    useModelStore.setState({ selectedModelId: byokModel.id });
    renderWithBridge(vi.fn());

    expect(screen.getByRole('button', { name: 'Select model' }).textContent).toContain(
      'OpenAI key',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
    expect(screen.queryByText(/Use a model with your API key/i)).toBeNull();
  });
});

describe('ModelSelector top-plan badge', () => {
  const topPlanMetadata = requireCatalogModel(
    (model) => model.modelType !== 'image' && getMinimumRequiredTier(model.id) === 'max',
    'a chat model that needs the top plan',
  );
  const lowerPlanMetadata = requireCatalogModel(
    (model) => model.modelType !== 'image' && getMinimumRequiredTier(model.id) === 'premium',
    'a chat model a lower plan reaches',
  );
  const topPlanModel = createChatModelInfo({
    id: topPlanMetadata.id,
    name: topPlanMetadata.name,
    provider: topPlanMetadata.provider,
    isLocal: false,
    isByok: true,
  });
  const lowerPlanModel = createChatModelInfo({
    id: lowerPlanMetadata.id,
    name: lowerPlanMetadata.name,
    provider: lowerPlanMetadata.provider,
    isLocal: false,
    isByok: true,
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('marks only the model the top plan unlocks with that plan', () => {
    useModelStore.setState({
      models: [topPlanModel, lowerPlanModel],
      selectedModelId: lowerPlanModel.id,
      modelCatalogStatus: 'ready',
      modelCatalogError: null,
      recentModelIds: [],
      lastRoutingDecision: null,
    });
    seedConversation('byok', lowerPlanModel.id);
    render(<ModelSelector />);

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));

    const badges = screen.getAllByTestId('model-plan-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toBe(PLAN_LABEL.max);
    const topRow = screen.getByRole('button', {
      name: (accessibleName) => accessibleName.includes(topPlanModel.name),
    });
    expect(topRow.contains(badges[0] ?? null)).toBe(true);
  });
});

describe('ModelSelector new badge', () => {
  const newMetadata = requireCatalogModel(
    (model) => model.modelType !== 'image' && model.newUntil !== undefined,
    'a chat model the catalog marks as new',
  );
  const plainMetadata = requireCatalogModel(
    (model) =>
      model.modelType !== 'image' && model.newUntil === undefined && model.id !== newMetadata.id,
    'a chat model the catalog does not mark as new',
  );
  const newModel = createChatModelInfo({
    id: newMetadata.id,
    name: newMetadata.name,
    provider: newMetadata.provider,
    isLocal: false,
    isByok: true,
  });
  const plainModel = createChatModelInfo({
    id: plainMetadata.id,
    name: plainMetadata.name,
    provider: plainMetadata.provider,
    isLocal: false,
    isByok: true,
  });

  const openWithBothModels = () => {
    useModelStore.setState({
      models: [newModel, plainModel],
      selectedModelId: plainModel.id,
      modelCatalogStatus: 'ready',
      modelCatalogError: null,
      recentModelIds: [],
      lastRoutingDecision: null,
    });
    seedConversation('byok', plainModel.id);
    render(<ModelSelector />);
    fireEvent.click(screen.getByRole('button', { name: 'Select model' }));
  };

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    window.localStorage.clear();
  });

  it('marks only the model the catalog lists as new while its date holds', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${newMetadata.newUntil}T12:00:00Z`));
    openWithBothModels();

    const badges = screen.getAllByTestId('model-new-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toBe('New');
    const newRow = screen.getByRole('button', {
      name: (accessibleName) => accessibleName.includes(newModel.name),
    });
    expect(newRow.contains(badges[0] ?? null)).toBe(true);
  });

  it('drops the badge once the date has passed', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const dayAfter = new Date(`${newMetadata.newUntil}T12:00:00Z`);
    dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
    vi.setSystemTime(dayAfter);
    openWithBothModels();

    expect(screen.queryByTestId('model-new-badge')).toBeNull();
  });
});
