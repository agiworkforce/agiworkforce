import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
type OriginalModule2 = typeof import('@features/settings/components/SettingsModalProvider');
type OriginalModule1 = typeof import('@features/connectors/hooks/use-connectors');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: () => ({ state: 'enabled' }),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

const CONVERSATION_ID = 'media-chip-type-conversation';

const TYPE_TOKENS = ['h-7', 'text-[13px]', 'leading-5'];

beforeEach(() => {
  useChatStore.getState().reset();
  useModelStore.getState().setSelectedModelId('auto');
  resetSendPendingFlagForTests();
  useBillingStore.setState({
    subscription: {
      tier: 'premium',
      display_name: 'Premium',
      status: 'active',
      current_period_end: null,
      plan_name: 'Premium',
    },
    featureFlags: { generic_web_search: true, advanced_model_access: true },
  });
});

describe('the image-mode chips read at the size of the Project chip beside them', () => {
  it('sets the exit pill and every option chip in the same type steps as Project', () => {
    useChatStore.getState().setComposerToggles({ imageMode: true }, CONVERSATION_ID);
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onGenerateImage={vi.fn()}
        emptyState
        conversationId={CONVERSATION_ID}
        projectPicker={{
          projects: [],
          activeProjectId: null,
          onSelectProject: vi.fn(),
          onCreateProject: vi.fn(),
        }}
      />,
    );

    const project = screen.getByRole('button', { name: /project/i });
    const exit = screen.getByRole('button', { name: /exit image generation mode/i });
    const aspect = screen.getByRole('button', { name: /select aspect ratio/i });
    for (const chip of [project, exit, aspect]) {
      for (const token of TYPE_TOKENS) expect(chip.className).toContain(token);
    }

    // In a narrow composer the two groups take a line each, so neither is squeezed over the other.
    const row = exit.closest('.chat-composer-controls');
    const group = exit.closest('.chat-composer-leading-end');
    expect(row).toHaveClass('@max-md/composer:flex-wrap');
    expect(group).toHaveClass('@max-md/composer:basis-full');
    expect(group).toContainElement(project);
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
