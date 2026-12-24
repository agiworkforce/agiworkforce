import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  ROUTING_PROFILE_CHOICE_OPTIONS,
  autoAliasForRoutingProfile,
  getAutoRoutingProfileTiers,
  getDefaultAutoRoutingProfile,
  getMinimumRequiredTier,
  PLAN_LABEL,
  getModelMetadataById,
  listCanonicalModels,
} from '@agiworkforce/types';
import { modelWithFastTier } from '@agiworkforce/types/synthetic-traits';
import { ComposerFooter } from '../ComposerFooter';
import { useModelStore } from '@shared/stores/model-store';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useLocalModelSelection } from '@features/desktop-host';
import { getLastPick, resetLastPickedModelForTest } from '@features/chat/lib/last-picked-model';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const ABOVE_PLAN = listCanonicalModels().find((model) => {
  const minimum = getMinimumRequiredTier(model.id);
  return minimum !== null && minimum !== 'basic' && minimum !== 'free';
})!;
const ABOVE_PLAN_LABEL = PLAN_LABEL[getMinimumRequiredTier(ABOVE_PLAN.id)!];

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: [
      {
        id: ABOVE_PLAN.id,
        displayName: ABOVE_PLAN.name,
        provider: ABOVE_PLAN.provider,
        providerLabel: ABOVE_PLAN.provider,
        developer: 'fixture',
        developerLabel: 'Fixture',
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
        admitted: false,
        minimumPlanLabel: ABOVE_PLAN_LABEL,
        availability: 'live',
        requiresEnvironment: null,
      },
    ],
    developers: [{ key: 'fixture', label: 'Fixture', admittedCount: 0, totalCount: 1 }],
    count: 1,
    planLabel: 'Premium',
    retry: () => undefined,
  }),
}));

const AUTO = getDefaultAutoRoutingProfile().id;

function plan(tier: string): SubscriptionPlan {
  return {
    tier,
    display_name: tier,
    status: 'active',
    current_period_end: null,
    plan_name: tier,
  } as SubscriptionPlan;
}

function openPicker(props: { onUpgradeRequest?: () => void } = {}) {
  render(<ComposerFooter showModelSelector {...props} />);
  fireEvent.click(screen.getByRole('button', { name: /, change model$/ }));
  return screen.getByRole('dialog', { name: 'Models' });
}

const openFilters = (dialog: HTMLElement) => {
  fireEvent.click(within(dialog).getByRole('button', { name: /^Filters:/ }));
  return within(dialog).getByRole('group', { name: 'Filter models' });
};

const trigger = () => screen.getByRole('button', { name: /, change model$/ });

describe('the model picker offers Auto with Quick as its fast routing', () => {
  beforeEach(() => {
    resetLastPickedModelForTest();
    useBillingStore.setState({ subscription: plan('premium'), unauthenticated: false });
    useModelStore.setState({ selectedModelId: AUTO, routingProfile: 'auto' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('offers Auto as a row and Quick as a filter on a paid plan, with no Fast row', () => {
    const dialog = openPicker();

    expect(within(dialog).getByRole('button', { name: 'Auto' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).queryByRole('button', { name: 'Fast' })).toBeNull();
    expect(within(openFilters(dialog)).getByRole('button', { name: 'Quick' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('offers no Quick filter on Free, where it would route the same as Auto', () => {
    useBillingStore.setState({ subscription: plan('free') });
    const dialog = openPicker();

    expect(within(openFilters(dialog)).queryByRole('button', { name: 'Quick' })).toBeNull();
  });

  it('shows a stored Quick choice on Free as Auto, since Free has no Quick choice', () => {
    useBillingStore.setState({ subscription: plan('free') });
    useModelStore.setState({ selectedModelId: AUTO, routingProfile: 'speed' });
    const dialog = openPicker();

    expect(trigger()).toHaveTextContent('Auto');
    expect(within(dialog).getByRole('button', { name: 'Auto' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sends Quick as the registry quickest-model profile, labels it Quick and keeps the picker open', () => {
    const dialog = openPicker();

    fireEvent.click(within(openFilters(dialog)).getByRole('button', { name: 'Quick' }));

    const state = useModelStore.getState();
    expect(state.selectedModelId).toBe(AUTO);
    expect(state.routingProfile).toBe('speed');
    const economy = getAutoRoutingProfileTiers().find((tier) => tier.profile === 'economy');
    expect(autoAliasForRoutingProfile(state.routingProfile)).toBe(economy?.id);
    expect(trigger()).toHaveTextContent('Quick');
    expect(screen.getByRole('dialog', { name: 'Models' })).toBeInTheDocument();
    expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: 'speed' });
  });

  it('turns Quick off back to plain Auto', () => {
    useModelStore.setState({ routingProfile: 'speed' });
    const dialog = openPicker();

    fireEvent.click(within(openFilters(dialog)).getByRole('button', { name: 'Quick' }));

    expect(useModelStore.getState().routingProfile).toBe('auto');
    expect(autoAliasForRoutingProfile(useModelStore.getState().routingProfile)).toBeNull();
  });

  it('keeps Quick on when Auto is chosen again, since Quick is a filter on Auto', () => {
    useModelStore.setState({ routingProfile: 'speed' });
    const dialog = openPicker();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Auto' }));

    expect(useModelStore.getState().routingProfile).toBe('speed');
  });

  it.each(['quality', 'cost'] as const)(
    'keeps a stored %s choice working and labelled on the trigger',
    (choice) => {
      const label = ROUTING_PROFILE_CHOICE_OPTIONS.find(
        (option) => option.choice === choice,
      )!.label;
      useModelStore.setState({ selectedModelId: AUTO, routingProfile: choice });

      openPicker();

      expect(trigger()).toHaveTextContent(label);
      expect(useModelStore.getState().routingProfile).toBe(choice);
      expect(autoAliasForRoutingProfile(choice)).toBe(
        getAutoRoutingProfileTiers().find(
          (tier) => tier.profile === (choice === 'quality' ? 'premium' : 'economy'),
        )?.id,
      );
    },
  );

  it('lists a model above the plan under All models with the plan to upgrade to, and selects nothing', () => {
    const onUpgradeRequest = vi.fn();
    const dialog = openPicker({ onUpgradeRequest });

    fireEvent.click(within(dialog).getByRole('button', { name: /^All models/ }));
    const row = within(dialog).getByRole('option', { name: new RegExp(ABOVE_PLAN.name) });
    expect(row).toHaveTextContent(`Upgrade to use · ${ABOVE_PLAN_LABEL}`);
    fireEvent.click(row);

    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
    expect(useModelStore.getState().selectedModelId).toBe(AUTO);
  });

  describe('the Fast mode pill beside the picker', () => {
    const FAST_TIER_MODEL = modelWithFastTier();

    it.each(['auto', 'speed'] as const)(
      'is absent while the picker choice is Auto, plain or Quick (%s), which route and have no fast tier of their own',
      (profile) => {
        useModelStore.setState({ selectedModelId: AUTO, routingProfile: profile });
        openPicker();

        expect(screen.queryByRole('button', { name: 'Fast mode' })).toBeNull();
      },
    );

    it('reads Fast mode, never a bare Fast', () => {
      useBillingStore.setState({ subscription: plan('max') });
      useModelStore.setState({ selectedModelId: FAST_TIER_MODEL.id, routingProfile: 'auto' });
      openPicker();

      const pill = screen.getByRole('button', { name: 'Fast mode' });
      expect(pill).toHaveTextContent('Fast mode');
      expect(within(pill).queryByText(/^Fast$/)).toBeNull();
    });
  });

  describe('a choice made in a chat saved on a Best alias', () => {
    const CHAT = 'chat-saved-on-best';
    const BEST_ALIAS = getAutoRoutingProfileTiers().find((tier) => tier.profile === 'premium')!.id;
    const FAST_ALIAS = getAutoRoutingProfileTiers().find((tier) => tier.profile === 'economy')!.id;

    beforeEach(() => {
      useChatStore.setState({
        activeConversationId: CHAT,
        conversations: [
          { id: CHAT, title: 'T', createdAt: '', updatedAt: '', model: BEST_ALIAS },
        ] as never,
        messages: [] as never,
      });
      useModelStore.setState({ selectedModelId: AUTO, routingProfile: 'quality' });
    });

    const open = (onModelChange: (id: string) => Promise<boolean>) => {
      render(
        <ComposerFooter showModelSelector conversationId={CHAT} onModelChange={onModelChange} />,
      );
      fireEvent.click(trigger());
      return screen.getByRole('dialog', { name: 'Models' });
    };

    it('saves Auto with the chat, then applies it', async () => {
      const onModelChange = vi.fn(async () => true);
      const dialog = open(onModelChange);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Auto' }));

      await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('auto'));
      expect(onModelChange).toHaveBeenCalledWith(AUTO);
      expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: 'auto' });
    });

    it('saves Quick with the chat, then applies it', async () => {
      const onModelChange = vi.fn(async () => true);
      const dialog = open(onModelChange);

      fireEvent.click(within(openFilters(dialog)).getByRole('button', { name: 'Quick' }));

      await waitFor(() => expect(useModelStore.getState().routingProfile).toBe('speed'));
      expect(onModelChange).toHaveBeenCalledWith(FAST_ALIAS);
      expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: 'speed' });
      const picker = screen.getByRole('dialog', { name: 'Models' });
      expect(within(picker).getByRole('button', { name: 'Quick' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('leaves the routing choice and the last pick alone when the chat could not be saved', async () => {
      const onModelChange = vi.fn(async () => false);
      const dialog = open(onModelChange);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Auto' }));

      await waitFor(() => expect(onModelChange).toHaveBeenCalledTimes(1));
      expect(useModelStore.getState().routingProfile).toBe('quality');
      expect(getLastPick()).toBeNull();
    });
  });

  it('leaves a local model when Quick is chosen, rather than looking like it did nothing', async () => {
    useLocalModelSelection.getState().select({
      id: 'local:ollama/tiny-chat:1b',
      serverId: 'ollama',
      serverLabel: 'Ollama',
      name: 'tiny-chat:1b',
      sizeBillion: 1.2,
    });
    const dialog = openPicker();

    fireEvent.click(within(openFilters(dialog)).getByRole('button', { name: 'Quick' }));

    await waitFor(() => expect(useLocalModelSelection.getState().selected).toBeNull());
    expect(useModelStore.getState().routingProfile).toBe('speed');
    useLocalModelSelection.getState().select(null);
  });
});
