import { beforeEach, describe, expect, it } from 'vitest';
import {
  conversationModelForRoutingChoice,
  getAutoRoutingProfileTiers,
  getDefaultAutoRoutingProfile,
} from '@agiworkforce/types';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { AVAILABLE_MODELS, useModelStore } from '@shared/stores/model-store';
import { applyRoutingChoice, savedModelForNewChat } from '../routing-choice';
import {
  getLastPick,
  recordPickedModel,
  resetLastPickedModelForTest,
  selectWithoutPicking,
} from '../last-picked-model';

const AUTO = getDefaultAutoRoutingProfile().id;
const ECONOMY = getAutoRoutingProfileTiers().find((tier) => tier.profile === 'economy')!.id;
const NAMED = AVAILABLE_MODELS.find(
  (model) => model.id !== AUTO && model.providerKey !== 'managed_cloud',
)!.id;

const plan = (tier: string | null) =>
  useBillingStore.setState({
    subscription: tier ? ({ tier, status: 'active' } as never) : null,
    initialized: tier !== null,
    isLoading: tier === null,
    error: null,
    unauthenticated: false,
  });

describe('the one owner of a routing choice', () => {
  beforeEach(() => {
    resetLastPickedModelForTest();
    useModelStore.setState({ selectedModelId: AUTO, routingProfile: 'auto' });
    plan('premium');
  });

  it('records a routing choice as Auto with that choice, even after a named model was picked', () => {
    recordPickedModel(NAMED);

    applyRoutingChoice('speed');

    expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: 'speed' });
    expect(useModelStore.getState().routingProfile).toBe('speed');
  });

  it('makes choosing Auto by its id plain Auto, in the store and in the last pick', () => {
    applyRoutingChoice('speed');

    useModelStore.getState().setSelectedModelId(AUTO);

    expect(useModelStore.getState().routingProfile).toBe('auto');
    expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: 'auto' });
  });

  it('does not take what the app sets for a chat as a choice', () => {
    applyRoutingChoice('speed');

    selectWithoutPicking(() => {
      useModelStore.getState().setSelectedModelId(AUTO);
      useModelStore.getState().setRoutingProfile('quality');
    });

    expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: 'speed' });
  });

  it('sees a choice another tab recorded', () => {
    expect(getLastPick()).toBeNull();

    window.localStorage.setItem('agi-last-picked-model', NAMED);
    window.dispatchEvent(new StorageEvent('storage', { key: 'agi-last-picked-model' }));

    expect(getLastPick()?.modelId).toBe(NAMED);
  });

  describe('the model a new chat is saved with', () => {
    it('is the economy alias for Fast and the umbrella id for Auto, whichever path creates the chat', () => {
      useModelStore.setState({ routingProfile: 'speed' });
      expect(savedModelForNewChat(AUTO)).toBe(ECONOMY);
      expect(conversationModelForRoutingChoice('speed')).toBe(ECONOMY);

      useModelStore.setState({ routingProfile: 'auto' });
      expect(savedModelForNewChat(AUTO)).toBe(AUTO);
    });

    it('is the named model untouched', () => {
      useModelStore.setState({ routingProfile: 'speed' });

      expect(savedModelForNewChat(NAMED)).toBe(NAMED);
    });

    it('is Auto on Free, which has no Fast row', () => {
      plan('free');
      useModelStore.setState({ routingProfile: 'speed' });

      expect(savedModelForNewChat(AUTO)).toBe(AUTO);
    });

    it("keeps the person's own choice while the plan is still unread", () => {
      plan(null);
      useModelStore.setState({ routingProfile: 'speed' });

      expect(savedModelForNewChat(AUTO)).toBe(ECONOMY);
    });
  });
});
