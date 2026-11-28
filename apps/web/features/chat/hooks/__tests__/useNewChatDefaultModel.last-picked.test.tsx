import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultAutoRoutingProfile, getDefaultModelFor } from '@agiworkforce/types';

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

import { useNewChatDefaultModel } from '../use-new-chat-default-model';
import {
  resetLastPickedModelForTest,
  selectWithoutPicking,
} from '@features/chat/lib/last-picked-model';
import { useModelStore } from '@shared/stores/model-store';

const AUTO = getDefaultAutoRoutingProfile().id;
const FREE_MODEL = getDefaultModelFor('free', 'chat');

function select(id: string) {
  useModelStore.getState().setSelectedModelId(id);
}

describe('the model a new chat opens on', () => {
  beforeEach(() => {
    state.tier = 'max';
    state.savedDefault = null;
    resetLastPickedModelForTest();
    select(AUTO);
  });

  afterEach(() => {
    resetLastPickedModelForTest();
  });

  it('is the model the person last picked, not the model of the chat they just left', async () => {
    const { rerender } = renderHook(({ id }) => useNewChatDefaultModel(id), {
      initialProps: { id: null as string | null },
    });
    select(FREE_MODEL);

    rerender({ id: 'conversation-1' });
    selectWithoutPicking(() => select(AUTO));
    expect(useModelStore.getState().selectedModelId).toBe(AUTO);
    rerender({ id: null });

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(FREE_MODEL));
  });

  it('restores the pick when New chat remounts the page, over a saved default', async () => {
    state.savedDefault = AUTO;
    const first = renderHook(({ id }) => useNewChatDefaultModel(id), {
      initialProps: { id: null as string | null },
    });
    select(FREE_MODEL);
    first.rerender({ id: 'conversation-1' });
    selectWithoutPicking(() => select(AUTO));
    first.unmount();

    renderHook(() => useNewChatDefaultModel(null));

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(FREE_MODEL));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useModelStore.getState().selectedModelId).toBe(FREE_MODEL);
  });

  it('keeps Auto on a Free account when Auto was the last pick', async () => {
    state.tier = 'free';
    const { rerender } = renderHook(({ id }) => useNewChatDefaultModel(id), {
      initialProps: { id: null as string | null },
    });
    select(AUTO);

    rerender({ id: 'conversation-1' });
    selectWithoutPicking(() => select(FREE_MODEL));
    rerender({ id: null });

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(AUTO));
  });

  it('does not put the saved default back after a chat was opened', async () => {
    state.savedDefault = AUTO;
    const { rerender } = renderHook(({ id }) => useNewChatDefaultModel(id), {
      initialProps: { id: null as string | null },
    });
    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(AUTO));
    select(FREE_MODEL);

    rerender({ id: 'conversation-1' });
    rerender({ id: null });

    await waitFor(() => expect(useModelStore.getState().selectedModelId).toBe(FREE_MODEL));
  });
});
