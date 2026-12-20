import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAllowedModelsForTier,
  getDefaultAutoRoutingProfile,
  getDefaultModelFor,
} from '@agiworkforce/types';

type DefaultModelPreferenceModule = typeof import('@features/chat/lib/default-model-preference');

const state = vi.hoisted(() => ({
  tier: 'max' as string | null,
  savedDefault: null as string | null,
}));

vi.mock('@features/chat/lib/default-model-preference', async (importOriginal) => ({
  ...(await importOriginal<DefaultModelPreferenceModule>()),
  useKnownPlanTier: () => state.tier,
  useDefaultModelPreference: () => ({
    modelId: state.savedDefault,
    status: 'ready',
    error: null,
    saving: false,
    save: async () => undefined,
    retry: () => undefined,
  }),
}));
vi.mock('@features/chat/hooks/use-free-model-promotion', () => ({
  useFreeModelPromotion: () => ({ ready: true, promotion: null }),
}));

import {
  resolveNewChatModelId,
  useDefaultRoutingProfile,
  useNewChatDefaultModel,
} from '../use-new-chat-default-model';
import {
  recordPickedModel,
  resetLastPickedModelForTest,
  selectWithoutPicking,
} from '@features/chat/lib/last-picked-model';
import { AVAILABLE_MODELS, isSelectableModelId, useModelStore } from '@shared/stores/model-store';

const AUTO = getDefaultAutoRoutingProfile().id;
const FREE_MODEL = getDefaultModelFor('free', 'chat');
const OTHER_MODEL = AVAILABLE_MODELS.find(
  (model) => model.providerKey === 'anthropic' && model.id !== FREE_MODEL,
)!.id;
const SAVED_DEFAULT = AVAILABLE_MODELS.find(
  (model) => model.providerKey === 'openai' && model.id !== FREE_MODEL,
)!.id;

const ABOVE_FREE_MODEL = getAllowedModelsForTier('premium_additions').find(isSelectableModelId)!;

const selected = () => useModelStore.getState().selectedModelId;
const select = (id: string) => useModelStore.getState().setSelectedModelId(id);
// A selection the store holds without the person having chosen it, as a stored one.
const persist = (id: string) => selectWithoutPicking(() => select(id));

function openNewChat() {
  return renderHook(({ id }) => useNewChatDefaultModel(id), {
    initialProps: { id: null as string | null },
  });
}

describe('the one place a new chat takes its model from', () => {
  beforeEach(() => {
    state.tier = 'max';
    state.savedDefault = null;
    resetLastPickedModelForTest();
    window.localStorage.removeItem('chat-model-store');
    useModelStore.setState({ routingProfile: 'auto' });
    persist(AUTO);
  });

  afterEach(() => {
    resetLastPickedModelForTest();
    window.localStorage.removeItem('chat-model-store');
  });

  it('is Auto for a person who never chose, whatever the persisted selection says', async () => {
    persist(OTHER_MODEL);

    openNewChat();

    await waitFor(() => expect(selected()).toBe(AUTO));
  });

  it('is Auto on a new chat after a chat the person only opened, never chose', async () => {
    const { rerender } = openNewChat();
    rerender({ id: 'conversation-1' });
    selectWithoutPicking(() => select(OTHER_MODEL));
    expect(selected()).toBe(OTHER_MODEL);

    rerender({ id: null });

    await waitFor(() => expect(selected()).toBe(AUTO));
  });

  it('is the last choice, ignoring the selection another store and the persisted one hold', async () => {
    window.localStorage.setItem(
      'chat-model-store',
      JSON.stringify({ state: { selectedModelId: SAVED_DEFAULT }, version: 0 }),
    );
    selectWithoutPicking(() => select(OTHER_MODEL));
    recordPickedModel(FREE_MODEL);

    openNewChat();

    await waitFor(() => expect(selected()).toBe(FREE_MODEL));
  });

  it('is Auto, not the other store, when the person never chose and the stores disagree', async () => {
    window.localStorage.setItem(
      'chat-model-store',
      JSON.stringify({ state: { selectedModelId: SAVED_DEFAULT }, version: 0 }),
    );
    persist(OTHER_MODEL);

    openNewChat();

    await waitFor(() => expect(selected()).toBe(AUTO));
  });

  it('carries a choice made in a chat to the next new chat, and past a reload', async () => {
    const first = openNewChat();
    select(FREE_MODEL);
    first.rerender({ id: 'conversation-1' });
    selectWithoutPicking(() => select(OTHER_MODEL));
    first.rerender({ id: null });
    await waitFor(() => expect(selected()).toBe(FREE_MODEL));

    first.unmount();
    selectWithoutPicking(() => select(OTHER_MODEL));
    openNewChat();

    await waitFor(() => expect(selected()).toBe(FREE_MODEL));
  });

  it('does not take a default the app applied for itself as the last choice', async () => {
    const { rerender } = openNewChat();
    selectWithoutPicking(() => select(OTHER_MODEL));
    rerender({ id: 'conversation-1' });
    rerender({ id: null });

    await waitFor(() => expect(selected()).toBe(AUTO));
  });

  it('lets a saved default decide only until the person has chosen', async () => {
    state.savedDefault = SAVED_DEFAULT;
    const { rerender } = openNewChat();
    await waitFor(() => expect(selected()).toBe(SAVED_DEFAULT));

    select(OTHER_MODEL);
    rerender({ id: 'conversation-1' });
    rerender({ id: null });

    await waitFor(() => expect(selected()).toBe(OTHER_MODEL));
  });

  it('keeps Auto when the person chose Auto or Fast while already on Auto, over a saved default', async () => {
    state.savedDefault = null;
    const { rerender } = openNewChat();
    await waitFor(() => expect(selected()).toBe(AUTO));
    recordPickedModel(AUTO);

    state.savedDefault = SAVED_DEFAULT;
    rerender({ id: null });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(selected()).toBe(AUTO);
  });

  it('falls back to Auto when the last choice is above the plan', async () => {
    state.tier = 'free';
    selectWithoutPicking(() => select(ABOVE_FREE_MODEL));
    recordPickedModel(ABOVE_FREE_MODEL);

    openNewChat();

    await waitFor(() => expect(selected()).toBe(AUTO));
  });

  it('puts the last choice back after a plan correction the app made while the plan was unknown', async () => {
    state.tier = null;
    recordPickedModel(OTHER_MODEL);
    const { rerender } = openNewChat();
    await waitFor(() => expect(selected()).toBe(OTHER_MODEL));

    selectWithoutPicking(() => select(FREE_MODEL));
    state.tier = 'max';
    rerender({ id: null });

    await waitFor(() => expect(selected()).toBe(OTHER_MODEL));
  });

  it('leaves the model to a project that names its own default', async () => {
    recordPickedModel(OTHER_MODEL);
    selectWithoutPicking(() => select(SAVED_DEFAULT));

    renderHook(() => useNewChatDefaultModel(null, { projectOwnsModel: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(selected()).toBe(SAVED_DEFAULT);
  });

  it('keeps a model chosen on another page, with no chat page mounted yet', async () => {
    // What Models Try, Compare's Chat with and the command palette do before
    // they send the person to /chat on a cold page load.
    select(OTHER_MODEL);

    openNewChat();

    await waitFor(() => expect(selected()).toBe(OTHER_MODEL));
  });

  it('brings back the routing choice with the last pick, and Auto for someone who never chose', async () => {
    recordPickedModel(AUTO);
    useModelStore.getState().setRoutingProfile('speed');
    const first = openNewChat();
    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
    first.unmount();

    selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('quality'));
    openNewChat();
    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));

    resetLastPickedModelForTest();
    persist(OTHER_MODEL);
    selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('cost'));
    openNewChat();
    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('auto'));
  });

  it('keeps a Free person on a promoted model they chose, and drops it once the promotion ends', () => {
    const chose = (promotionModelId: string | null) =>
      resolveNewChatModelId({
        lastPickedModelId: ABOVE_FREE_MODEL,
        promotionModelId,
        savedDefaultModelId: null,
        tier: 'free',
      });

    expect(chose(ABOVE_FREE_MODEL)).toBe(ABOVE_FREE_MODEL);
    expect(chose(null)).toBe(AUTO);
  });

  it('keeps a model the person re-chooses on another page that the app had already loaded', async () => {
    // The last choice is OTHER_MODEL; a chat opened later loads SAVED_DEFAULT
    // as the app's own write, and then the person presses Try on it.
    recordPickedModel(OTHER_MODEL);
    persist(SAVED_DEFAULT);

    select(SAVED_DEFAULT);
    openNewChat();

    await waitFor(() => expect(selected()).toBe(SAVED_DEFAULT));
  });

  it('starts a new chat in a project from the last choice, not the routing the previous chat left', async () => {
    useModelStore.getState().setRoutingProfile('speed');
    selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('quality'));

    renderHook(() => useNewChatDefaultModel(null, { projectOwnsModel: true }));

    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
  });

  it('starts a new chat in a project on Auto routing for someone who never chose', async () => {
    selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('quality'));

    renderHook(() => useNewChatDefaultModel(null, { projectOwnsModel: true }));

    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('auto'));
  });

  it('keeps a routing choice made in voice settings by someone who never picked a model', async () => {
    useModelStore.getState().setRoutingProfile('speed');

    const first = openNewChat();
    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
    first.unmount();
    openNewChat();

    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
    expect(selected()).toBe(AUTO);
  });

  it('shows a project box or the Code page the routing choice a new chat starts with, not the one the last chat left', async () => {
    useModelStore.getState().setRoutingProfile('speed');
    selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('quality'));

    renderHook(() => useDefaultRoutingProfile());

    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
  });

  it('shows Auto routing there for someone who never chose', async () => {
    selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('quality'));

    renderHook(() => useDefaultRoutingProfile());

    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('auto'));
  });

  it('opens a new chat on Auto with Fast after Try Auto replaced an older Fast pick', async () => {
    useModelStore.getState().setRoutingProfile('speed');

    select(AUTO);
    openNewChat();

    await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('auto'));
    expect(selected()).toBe(AUTO);
  });
});
