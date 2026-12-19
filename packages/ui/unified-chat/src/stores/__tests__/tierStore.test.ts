import { beforeEach, describe, expect, it } from 'vitest';

import {
  useTierStore,
  selectTier,
  selectCanSwitchProvider,
  selectIsFreePlan,
  selectIsCrossProviderSwitch,
  selectProviderSwitchGate,
} from '../tierStore';
import { useModelStore } from '../modelStore';
import {
  getDefaultAutoRoutingProfile,
  getDefaultModelFor,
  getRoutingSlotModel,
} from '@agiworkforce/types';

function reset() {
  useTierStore.setState({ tier: 'byok', currentConversationProvider: null });
}

describe('tierStore', () => {
  beforeEach(reset);

  describe('selectTier / setTier', () => {
    it('starts at byok by default', () => {
      expect(selectTier(useTierStore.getState())).toBe('byok');
    });

    it('updates tier via setTier', () => {
      useTierStore.getState().setTier('max');
      expect(selectTier(useTierStore.getState())).toBe('max');
    });
  });

  describe('selectIsFreePlan', () => {
    it.each([
      ['local', true],
      ['byok', true],
      ['free', true],
      ['basic', false],
      ['premium', false],
      ['team', false],
      ['max', false],
      ['ultra', false],
      ['enterprise', false],
    ] as const)('%s → %s', (tier, expected) => {
      useTierStore.getState().setTier(tier);
      expect(selectIsFreePlan(useTierStore.getState())).toBe(expected);
    });
  });

  describe('selectCanSwitchProvider', () => {
    it.each([
      ['local', false],
      ['byok', false],
      ['free', false],
      ['basic', false],
      ['premium', false],
      ['team', false],
      ['max', true],
      ['ultra', true],
      ['enterprise', true],
    ] as const)('%s → %s', (tier, expected) => {
      useTierStore.getState().setTier(tier);
      expect(selectCanSwitchProvider(useTierStore.getState())).toBe(expected);
    });
  });

  describe('selectIsCrossProviderSwitch', () => {
    it('returns false when no conversation provider is set', () => {
      expect(selectIsCrossProviderSwitch(useTierStore.getState(), 'openai')).toBe(false);
    });

    it('returns false when nextProvider matches current', () => {
      useTierStore.getState().setCurrentConversationProvider('anthropic');
      expect(selectIsCrossProviderSwitch(useTierStore.getState(), 'anthropic')).toBe(false);
    });

    it('returns true when nextProvider differs (case-insensitive)', () => {
      useTierStore.getState().setCurrentConversationProvider('Anthropic');
      expect(selectIsCrossProviderSwitch(useTierStore.getState(), 'openai')).toBe(true);
      expect(selectIsCrossProviderSwitch(useTierStore.getState(), 'ANTHROPIC')).toBe(false);
    });
  });

  describe('selectProviderSwitchGate', () => {
    it('allows when no conversation active (first message)', () => {
      useTierStore.getState().setTier('byok');
      expect(selectProviderSwitchGate(useTierStore.getState(), 'openai')).toBe('allow');
    });

    it('allows when same provider', () => {
      useTierStore.setState({ tier: 'byok', currentConversationProvider: 'openai' });
      expect(selectProviderSwitchGate(useTierStore.getState(), 'openai')).toBe('allow');
    });

    it('upgrade-required for cross-provider below Max and for Team', () => {
      for (const tier of ['local', 'byok', 'free', 'basic', 'premium', 'team'] as const) {
        useTierStore.setState({ tier, currentConversationProvider: 'anthropic' });
        expect(selectProviderSwitchGate(useTierStore.getState(), 'openai')).toBe(
          'upgrade-required',
        );
      }
    });

    it.each(['max', 'ultra', 'enterprise'] as const)('allows cross-provider on %s', (tier) => {
      useTierStore.setState({ tier, currentConversationProvider: 'anthropic' });
      expect(selectProviderSwitchGate(useTierStore.getState(), 'openai')).toBe('allow');
    });
  });
});

describe('learning the plan reconciles a selection the plan cannot make', () => {
  beforeEach(() => {
    useTierStore.setState({ tier: 'byok', currentConversationProvider: null });
  });

  it('moves a persisted Auto selection to the free plan default', () => {
    useModelStore.setState({ selectedModelId: getDefaultAutoRoutingProfile().id });
    useTierStore.getState().setTier('free');
    expect(useModelStore.getState().selectedModelId).toBe(getDefaultModelFor('free', 'chat'));
  });

  it('leaves Auto alone on a plan that pays for it', () => {
    const auto = getDefaultAutoRoutingProfile().id;
    useModelStore.setState({ selectedModelId: auto });
    useTierStore.getState().setTier('premium');
    expect(useModelStore.getState().selectedModelId).toBe(auto);
  });

  it('leaves Auto alone for BYOK, which brings its own capacity', () => {
    const auto = getDefaultAutoRoutingProfile().id;
    useModelStore.setState({ selectedModelId: auto });
    useTierStore.getState().setTier('byok');
    expect(useModelStore.getState().selectedModelId).toBe(auto);
  });

  it('never rewrites an explicitly chosen model', () => {
    const explicit = getRoutingSlotModel('workhorse_general');
    useModelStore.setState({ selectedModelId: explicit });
    useTierStore.getState().setTier('free');
    expect(useModelStore.getState().selectedModelId).toBe(explicit);
  });
});
