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

const firstLevel = (dialog: HTMLElement) =>
  Array.from(dialog.querySelectorAll<HTMLElement>('[data-picker-row]')).map(
    (row) => row.getAttribute('aria-label') ?? row.textContent,
  );

describe('the model picker offers Auto, Fast and More models', () => {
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

  it('shows exactly Auto, Fast and More models on a paid plan', () => {
    const dialog = openPicker();

    expect(firstLevel(dialog)).toEqual(['Auto', 'Fast', 'More models']);
    expect(within(dialog).getByText('Picks a model for each message')).toBeInTheDocument();
    expect(within(dialog).getByText('Quickest model on your plan')).toBeInTheDocument();
  });

  it('shows Auto and More models on Free, where Fast would route the same as Auto', () => {
    useBillingStore.setState({ subscription: plan('free') });
    const dialog = openPicker();

    expect(firstLevel(dialog)).toEqual(['Auto', 'More models']);
  });

  it('shows a stored Fast choice on Free as Auto, since Free has no Fast row', () => {
    useBillingStore.setState({ subscription: plan('free') });
    useModelStore.setState({ selectedModelId: AUTO, routingProfile: 'speed' });
    const dialog = openPicker();

    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent('Auto');
    expect(within(dialog).getByRole('button', { name: 'Auto' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sends Fast as the registry quickest-model profile and labels it Fast', () => {
    const dialog = openPicker();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Fast' }));

    const state = useModelStore.getState();
    expect(state.selectedModelId).toBe(AUTO);
    expect(state.routingProfile).toBe('speed');
    const economy = getAutoRoutingProfileTiers().find((tier) => tier.profile === 'economy');
    expect(autoAliasForRoutingProfile(state.routingProfile)).toBe(economy?.id);
    expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent('Fast');
  });

  it('is the only change a person makes by choosing Auto again after Fast', () => {
    useModelStore.setState({ routingProfile: 'speed' });
    const dialog = openPicker();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Auto' }));

    expect(useModelStore.getState().routingProfile).toBe('auto');
    expect(autoAliasForRoutingProfile(useModelStore.getState().routingProfile)).toBeNull();
  });

  it.each(['quality', 'cost'] as const)(
    'keeps a stored %s choice working, labelled on the trigger and on More models',
    (choice) => {
      const label = ROUTING_PROFILE_CHOICE_OPTIONS.find(
        (option) => option.choice === choice,
      )!.label;
      useModelStore.setState({ selectedModelId: AUTO, routingProfile: choice });

      const dialog = openPicker();

      expect(screen.getByRole('button', { name: /, change model$/ })).toHaveTextContent(label);
      expect(firstLevel(dialog)).toEqual(['Auto', 'Fast', `More models, ${label} selected`]);
      expect(useModelStore.getState().routingProfile).toBe(choice);
      expect(autoAliasForRoutingProfile(choice)).toBe(
        getAutoRoutingProfileTiers().find(
          (tier) => tier.profile === (choice === 'quality' ? 'premium' : 'economy'),
        )?.id,
      );
    },
  );

  it('lists a model above the plan under More models with the plan to upgrade to, and selects nothing', () => {
    const onUpgradeRequest = vi.fn();
    const dialog = openPicker({ onUpgradeRequest });

    fireEvent.click(within(dialog).getByRole('button', { name: 'More models' }));
    const row = within(dialog).getByRole('option', { name: new RegExp(ABOVE_PLAN.name) });
    expect(row).toHaveTextContent(`Upgrade to use · ${ABOVE_PLAN_LABEL}`);
    fireEvent.click(row);

    expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
    expect(useModelStore.getState().selectedModelId).toBe(AUTO);
  });

  describe('the Fast mode pill beside the picker', () => {
    const FAST_TIER_MODEL = listCanonicalModels().find(
      (model) => getModelMetadataById(model.id)?.fastTier,
    )!;

    it.each(['auto', 'speed'] as const)(
      'is absent while the picker choice is Auto or Fast (%s), which route and have no fast tier of their own',
      (profile) => {
        useModelStore.setState({ selectedModelId: AUTO, routingProfile: profile });
        openPicker();

        expect(screen.queryByRole('button', { name: 'Fast mode' })).toBeNull();
      },
    );

    it('reads Fast mode, never a bare Fast, so it cannot be mistaken for the picker choice', () => {
      useBillingStore.setState({ subscription: plan('max') });
      useModelStore.setState({ selectedModelId: FAST_TIER_MODEL.id, routingProfile: 'auto' });
      const dialog = openPicker();

      const pill = screen.getByRole('button', { name: 'Fast mode' });
      expect(pill).toHaveTextContent('Fast mode');
      expect(within(dialog).getByRole('button', { name: 'Fast' })).toBeInTheDocument();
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
      fireEvent.click(screen.getByRole('button', { name: /, change model$/ }));
      return screen.getByRole('dialog', { name: 'Models' });
    };

    it.each([
      ['Auto', 'auto', AUTO],
      ['Fast', 'speed', FAST_ALIAS],
    ] as const)('saves %s with the chat, then applies it', async (name, choice, savedAs) => {
      const onModelChange = vi.fn(async () => true);
      const dialog = open(onModelChange);

      fireEvent.click(within(dialog).getByRole('button', { name }));

      await waitFor(() => expect(useModelStore.getState().routingProfile).toBe(choice));
      expect(onModelChange).toHaveBeenCalledWith(savedAs);
      expect(getLastPick()).toEqual({ modelId: AUTO, routingProfile: choice });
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

  it('leaves a local model when Fast is chosen, rather than looking like it did nothing', async () => {
    useLocalModelSelection.getState().select({
      id: 'local:ollama/tiny-chat:1b',
      serverId: 'ollama',
      serverLabel: 'Ollama',
      name: 'tiny-chat:1b',
      sizeBillion: 1.2,
    });
    const dialog = openPicker();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Fast' }));

    await waitFor(() => expect(useLocalModelSelection.getState().selected).toBeNull());
    expect(useModelStore.getState().routingProfile).toBe('speed');
    useLocalModelSelection.getState().select(null);
  });
});
