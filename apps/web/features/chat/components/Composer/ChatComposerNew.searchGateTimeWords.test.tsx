import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useModelStore } from '@shared/stores/model-store';
import { WEB_SEARCH_ALLOWANCE_PATH } from '@agiworkforce/cloud-contracts';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';

type MockedModule1 = typeof import('next/navigation');
type MockedModule2 = typeof import('@features/settings/components/SettingsModalProvider');
type MockedModule3 = typeof import('@features/chat/hooks/use-skills-list');
type MockedModule4 = typeof import('@features/chat/hooks/use-media-model-availability');
type MockedModule5 = typeof import('@features/connectors/hooks/use-connectors');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<MockedModule1>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<MockedModule2>()),
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', async (importOriginal) => ({
  ...(await importOriginal<MockedModule3>()),
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', async (importOriginal) => ({
  ...(await importOriginal<MockedModule4>()),
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<MockedModule5>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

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

const EXHAUSTED_BANNER = /Your Free plan has used its 20 web searches/;
const allowanceChecks = { count: 0 };

function input() {
  return screen.getByRole('textbox', { name: /message input/i });
}

function type(text: string) {
  fireEvent.change(input(), { target: { value: text } });
}

beforeEach(() => {
  allowanceChecks.count = 0;
  useChatStore.getState().reset();
  resetSendPendingFlagForTests();
  useModelStore.getState().setSelectedModelId(FREE_TRIAL_MODEL);
  useBillingStore.setState({
    user: { id: 'free-account' },
    subscription: {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
      plan_name: 'Free',
    },
    initialized: true,
    isLoading: false,
    unauthenticated: false,
    error: null,
    featureFlags: { generic_web_search: true, advanced_model_access: false },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (String(url) === WEB_SEARCH_ALLOWANCE_PATH) {
        allowanceChecks.count += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'exhausted', used: 20, limit: 20, windowDays: 1 })),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({})));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a Free account whose web-search allowance is spent', () => {
  it.each([
    'I have 3 apples today and ate 2 yesterday; how many do I have now?',
    'Tom has 3 apples today and ate 2 yesterday. How many does he have now?',
    "what is today's date?",
    'What time is it right now?',
    'Which AI model are you, who made you, and what is today’s date?',
    "what's on my calendar today",
    'I bought 5 pens today and lost 2 yesterday. How many pens do I still have?',
    'what happened in the US election today',
    'Can I fly to Israel right now?',
    'Do I need sunscreen today?',
  ])('can still send a message that does not ask for a search in words: %s', async (draft) => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    type(draft);
    fireEvent.keyDown(input(), { key: 'Enter' });

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe(draft);
    expect(allowanceChecks.count).toBe(0);
    expect(screen.queryByText(EXHAUSTED_BANNER)).toBeNull();
  });

  it.each([
    'search the internet and tell me the latest news',
    'Look it up: who won the Lakers game tonight?',
    'latest news on the US election',
  ])('still holds a message that asks for a search in words: %s', async (draft) => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="c1" />);

    type(draft);
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(await screen.findByText(EXHAUSTED_BANNER)).toBeTruthy();
    expect(allowanceChecks.count).toBeGreaterThan(0);
    expect(onSend).not.toHaveBeenCalled();
    expect(input()).toHaveValue(draft);
  });
});
