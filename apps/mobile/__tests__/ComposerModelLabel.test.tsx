import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

const mockWindowWidth = { current: 750 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWindowWidth.current, height: 900, scale: 2, fontScale: 1 }),
}));

const mockFetchUsageSnapshot = jest.fn();
jest.mock('@/services/usage', () => ({
  fetchUsageSnapshot: (...args: unknown[]) => mockFetchUsageSnapshot(...args),
}));
jest.mock('@/services/api', () => ({
  api: {
    get: jest.fn().mockResolvedValue({
      organizationId: null,
      governed: false,
      revision: 0,
      controls: null,
      code: null,
    }),
  },
}));

import { act, waitFor } from '@testing-library/react-native';
import { EFFORT_LABEL, getModelEffortOptions, getModelMetadataById } from '@agiworkforce/types';
import { requireCatalogModel } from '@/test-utils/modelFixtures';
import { useFastModeStore } from '@/src/features/model-picker/fastMode';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { ModelSelectorButton } from '@/src/features/chat/components/ModelSelectorButton';
import { HEADER_TEXT_SCALE_LIMIT } from '@/src/ui/theme/tokens';
import {
  getModelListForCloudAccess,
  getShortDisplayName,
} from '@/src/features/model-picker/service';
import { useModelStore } from '@/src/features/model-picker/store';
import { useAgentControlStore, type PickerEffort } from '@/stores/agentControlStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTierStore } from '@/src/features/billing/store';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';

const tier = useTierStore.getState().tier;
const catalog = getModelListForCloudAccess(true, tier);

function isNamed(id: string): boolean {
  return getShortDisplayName(id, tier) !== id;
}

const effortModel = catalog.find(
  (model) => isNamed(model.id) && getModelEffortOptions(model.id).length > 1,
);

const fastModel = requireCatalogModel(
  (model) => model.provider === 'anthropic' && model.fastTier !== undefined,
  'Anthropic model with a fast tier',
);

function setPlan(planTier: 'free' | 'max') {
  useTierStore.setState({ tier: planTier, lastRefreshedAt: '2026-10-22T00:00:00.000Z' });
}

function renderLabel(onPress = jest.fn()) {
  return { onPress, ...render(<ModelSelectorButton onPress={onPress} />) };
}

describe('composer model label', () => {
  beforeEach(() => {
    useAgentControlStore.setState({ byConversation: {}, byProject: {} });
    useSettingsStore.setState({ hapticsEnabled: false });
  });

  it('has a catalog model with effort steps to exercise', () => {
    expect(effortModel).toBeDefined();
  });

  it('renders the display name and never the wire id', () => {
    useModelStore.setState({ selectedModel: effortModel!.id });

    const { getByText, queryByText, getByTestId } = renderLabel();

    expect(getByText(getShortDisplayName(effortModel!.id, tier))).toBeTruthy();
    expect(queryByText(effortModel!.id)).toBeNull();
    expect(getByTestId('chat.composer.model').props.accessibilityLabel).toContain(
      `Model: ${getShortDisplayName(effortModel!.id, tier)}`,
    );
    expect(getByTestId('chat.composer.model')).toHaveStyle({ minHeight: 44, minWidth: 44 });
  });

  describe('before the plan of a signed-in Cloud account is known', () => {
    afterEach(() => {
      useChatAppModeStore.setState({ appMode: 'local' });
      useAuthStore.setState({ isClerkSignedIn: false });
      useTierStore.setState({ lastRefreshedAt: '2026-10-22T00:00:00.000Z' });
    });

    it('names no model until the plan arrives, then names the one chosen for that plan', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useAuthStore.setState({ isClerkSignedIn: true });
      useModelStore.setState({ selectedModel: effortModel!.id, conversationModelShown: false });
      useTierStore.setState({ lastRefreshedAt: null, capabilityHandshakeReceived: false });

      const view = renderLabel();

      expect(view.getByTestId('chat.composer.model-loading')).toBeTruthy();
      expect(view.queryByText(getShortDisplayName(effortModel!.id, tier))).toBeNull();
      expect(view.getByTestId('chat.composer.model')).toHaveAccessibleName(
        'Model: loading your plan',
      );
      expect(view.getByTestId('chat.composer.model')).toBeDisabled();

      act(() => useTierStore.setState({ lastRefreshedAt: '2026-12-13T00:00:00.000Z' }));

      expect(view.queryByTestId('chat.composer.model-loading')).toBeNull();
      expect(view.getByText(getShortDisplayName(effortModel!.id, tier))).toBeTruthy();
    });

    it('names no model once a plan request fails and offers to load the plan again', async () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useAuthStore.setState({ isClerkSignedIn: true });
      useModelStore.setState({ selectedModel: effortModel!.id, conversationModelShown: false });
      useTierStore.setState({
        lastRefreshedAt: null,
        capabilityHandshakeReceived: false,
        isRefreshing: true,
      });
      const onPress = jest.fn();
      const view = renderLabel(onPress);
      expect(view.getByTestId('chat.composer.model-loading')).toBeTruthy();

      act(() => useTierStore.setState({ isRefreshing: false }));

      expect(view.queryByTestId('chat.composer.model-loading')).toBeNull();
      expect(view.queryByText(getShortDisplayName(effortModel!.id, tier))).toBeNull();
      expect(view.getByText('Plan not loaded')).toBeTruthy();
      expect(view.getAllByTestId('chat.composer.model-retry').length).toBeGreaterThan(0);
      expect(view.getByTestId('chat.composer.model')).toHaveAccessibleName(
        'Plan not loaded, retry',
      );
      expect(view.getByTestId('chat.composer.model')).toBeEnabled();

      let finishRefresh!: (loaded: boolean) => void;
      const refreshTier = jest.fn(() => {
        useTierStore.setState({ isRefreshing: true });
        return new Promise<boolean>((resolve) => {
          finishRefresh = (loaded) => {
            useTierStore.setState({
              isRefreshing: false,
              lastRefreshedAt: loaded ? '2026-12-13T00:00:00.000Z' : null,
            });
            resolve(loaded);
          };
        });
      });
      const realRefreshTier = useTierStore.getState().refreshTier;
      useTierStore.setState({ refreshTier });
      try {
        fireEvent.press(view.getByTestId('chat.composer.model'));
        expect(onPress).not.toHaveBeenCalled();
        expect(refreshTier).toHaveBeenCalledTimes(1);
        expect(view.getByTestId('chat.composer.model-loading')).toBeTruthy();

        await act(async () => finishRefresh(true));

        expect(view.queryByText('Plan not loaded')).toBeNull();
        expect(view.getByText(getShortDisplayName(effortModel!.id, tier))).toBeTruthy();
      } finally {
        useTierStore.setState({ refreshTier: realRefreshTier });
      }
    });

    it('offers the retry in a composer that opens after the plan request failed', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useAuthStore.setState({ isClerkSignedIn: true });
      useModelStore.setState({ selectedModel: effortModel!.id, conversationModelShown: false });
      useTierStore.setState({
        lastRefreshedAt: null,
        capabilityHandshakeReceived: false,
        isRefreshing: true,
      });
      const newChat = renderLabel();
      act(() => useTierStore.setState({ isRefreshing: false }));
      newChat.unmount();

      const thread = renderLabel();

      expect(thread.queryByTestId('chat.composer.model-loading')).toBeNull();
      expect(thread.getByText('Plan not loaded')).toBeTruthy();
    });

    it('still names the model a conversation already uses', () => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      useAuthStore.setState({ isClerkSignedIn: true });
      useModelStore.setState({ selectedModel: effortModel!.id, conversationModelShown: true });
      useTierStore.setState({ lastRefreshedAt: null, capabilityHandshakeReceived: false });

      const view = renderLabel();

      expect(view.getByText(getShortDisplayName(effortModel!.id, tier))).toBeTruthy();
    });
  });

  it('caps the label at the header text scale so the action row stays on screen', () => {
    useModelStore.setState({ selectedModel: effortModel!.id });

    const { getByText } = renderLabel();

    expect(getByText(getShortDisplayName(effortModel!.id, tier)).props.maxFontSizeMultiplier).toBe(
      HEADER_TEXT_SCALE_LIMIT,
    );
  });

  it('names the model only and leaves reasoning effort to the effort button', () => {
    const options = getModelEffortOptions(effortModel!.id);
    const chosen = options[options.length - 1] as PickerEffort;
    useModelStore.setState({ selectedModel: effortModel!.id });
    useAgentControlStore.getState().setProjectDefault('__default__', { effort: chosen });

    const { queryByText, getByTestId } = renderLabel();

    expect(queryByText(EFFORT_LABEL[chosen])).toBeNull();
    expect(getByTestId('chat.composer.model').props.accessibilityLabel).toBe(
      `Model: ${getShortDisplayName(effortModel!.id, tier)}`,
    );
  });

  describe('fast mode token', () => {
    beforeEach(() => {
      mockWindowWidth.current = 750;
      __resetCloudAccountSessionForTests();
      activateCloudAccount('user-1');
      mockFetchUsageSnapshot.mockReset().mockResolvedValue({
        prepaidCredits: { purchased: { remaining: 0, overage_enabled: true } },
      });
      useFastModeStore.setState({ enabled: false, accountState: null, checking: false });
      setPlan('max');
      useModelStore.setState({ selectedModel: fastModel.id });
    });

    it('shows Fast once fast mode is on and allowed for the selected model', async () => {
      useFastModeStore.setState({ enabled: true });

      const { getByText, getByTestId } = renderLabel();

      await waitFor(() => expect(getByText('Fast')).toBeTruthy());
      expect(getByTestId('chat.composer.model').props.accessibilityLabel).toContain('fast mode on');
      expect(getByText('Fast').props.maxFontSizeMultiplier).toBe(HEADER_TEXT_SCALE_LIMIT);
    });

    it('swaps the Fast word for a lightning icon on a narrow screen', async () => {
      useFastModeStore.setState({ enabled: true });
      mockWindowWidth.current = 390;

      const { queryByText, getByTestId, getAllByTestId } = renderLabel();

      await waitFor(() =>
        expect(getAllByTestId('chat.composer.fast-icon').length).toBeGreaterThan(0),
      );
      expect(queryByText('Fast')).toBeNull();
      expect(getByTestId('chat.composer.model').props.accessibilityLabel).toContain('fast mode on');
    });

    it('keeps the Fast word on a wide screen', async () => {
      useFastModeStore.setState({ enabled: true });

      const { getByText, queryAllByTestId } = renderLabel();

      await waitFor(() => expect(getByText('Fast')).toBeTruthy());
      expect(queryAllByTestId('chat.composer.fast-icon')).toHaveLength(0);
    });

    it('shows no Fast token while fast mode is off', async () => {
      const { queryByText, getByTestId } = renderLabel();

      await act(async () => {
        await Promise.resolve();
      });
      expect(queryByText('Fast')).toBeNull();
      expect(getByTestId('chat.composer.model').props.accessibilityLabel).not.toContain('fast');
    });

    it('shows no Fast token on a plan that cannot use it', () => {
      setPlan('free');
      useFastModeStore.setState({ enabled: true });

      const { queryByText } = renderLabel();

      expect(queryByText('Fast')).toBeNull();
    });

    it('shows no Fast token for a model without a fast tier', () => {
      const standard = catalog.find(
        (model) => isNamed(model.id) && !getModelMetadataById(model.id)?.fastTier,
      );
      useFastModeStore.setState({ enabled: true });
      useModelStore.setState({ selectedModel: standard!.id });

      const { queryByText } = renderLabel();

      expect(queryByText('Fast')).toBeNull();
    });

    it('shows no Fast token while usage credits are off', async () => {
      mockFetchUsageSnapshot.mockResolvedValue({
        prepaidCredits: { purchased: { remaining: 0, overage_enabled: false } },
      });
      useFastModeStore.setState({ enabled: true });

      const { queryByText } = renderLabel();

      await waitFor(() => expect(useFastModeStore.getState().accountState).not.toBeNull());
      expect(queryByText('Fast')).toBeNull();
    });
  });

  it('opens the model picker when tapped', () => {
    useModelStore.setState({ selectedModel: effortModel!.id });

    const { onPress, getByTestId } = renderLabel();
    fireEvent.press(getByTestId('chat.composer.model'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
