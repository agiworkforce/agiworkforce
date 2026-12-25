import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubscriptionPlan } from '@shared/stores/web-auth-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { ChatComposerNew, resetSendPendingFlagForTests } from './Composer/ChatComposerNew';
import { WORK_USAGE_COPY } from '@agiworkforce/types';
import { WorkUsageCard } from './WorkUsageCard';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

vi.mock('@/features/billing/services/stripe-payments', () => ({
  startTopUpCheckout: vi.fn(),
}));

const CONVERSATION_ID = 'work-usage-conversation';
const REASON = 'Usage budget exhausted for this billing period.';
const PREMIUM_SUBSCRIPTION: SubscriptionPlan = {
  tier: 'premium',
  display_name: 'Premium',
  status: 'active',
  current_period_end: null,
  plan_name: 'Premium',
};

let originalSubscription: SubscriptionPlan | null;

beforeEach(() => {
  useChatStore.getState().reset();
  resetSendPendingFlagForTests();
  originalSubscription = useBillingStore.getState().subscription;
  useBillingStore.setState({ subscription: PREMIUM_SUBSCRIPTION });
});

afterEach(() => {
  useBillingStore.setState({ subscription: originalSubscription });
});

describe('DEF-2332 work usage card', () => {
  it('names the spent usage and opens the credit packs from Add credits', () => {
    render(<WorkUsageCard creditTopUpTier="premium" resetLabel="Resets in 2 hours" />);

    const card = screen.getByTestId('work-usage-card');
    expect(within(card).getByRole('heading', { name: WORK_USAGE_COPY.title })).toBeVisible();
    expect(card).toHaveTextContent('Resets in 2 hours.');
    expect(card.textContent).not.toMatch(/\d+%|\$/);

    fireEvent.click(within(card).getByRole('button', { name: WORK_USAGE_COPY.addCredits }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Buy credits' })).toBeVisible();
    expect(within(dialog).getByRole('group', { name: 'Credit pack' })).toBeVisible();
  });

  it('offers the plan recovery instead of credits when credits cannot clear the block', () => {
    const onSelect = vi.fn();
    render(<WorkUsageCard action={{ label: 'Upgrade to Max', onSelect }} />);

    expect(screen.queryByRole('button', { name: WORK_USAGE_COPY.addCredits })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Max' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('replaces the composer strip with the card while a past task is loaded to run again', () => {
    useChatStore
      .getState()
      .setComposerToggles(
        { taskRerun: { constraints: '', deliverable: '', excludedTools: [] } },
        CONVERSATION_ID,
      );
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{
          reason: REASON,
          actionLabel: 'Buy credits',
          onRecover: vi.fn(),
          creditTopUpTier: 'premium',
        }}
      />,
    );

    expect(screen.getByTestId('work-usage-card')).toBeInTheDocument();
    expect(screen.queryByTestId('composer-usage-block')).toBeNull();
    expect(screen.getByRole('button', { name: WORK_USAGE_COPY.addCredits })).toBeVisible();
  });

  it('keeps the compact strip for every other draft', () => {
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId={CONVERSATION_ID}
        usageBlock={{ reason: REASON, creditTopUpTier: 'premium' }}
      />,
    );

    expect(screen.getByTestId('composer-usage-block')).toHaveTextContent(REASON);
    expect(screen.queryByTestId('work-usage-card')).toBeNull();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));
