import type React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onePixelPng } from '@features/chat/lib/__tests__/picture-fixtures';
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
    admissionFor: () => ({ state: 'enabled', supports_edit: true }),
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

type OnGenerateImage = NonNullable<React.ComponentProps<typeof ChatComposerNew>['onGenerateImage']>;

const CONVERSATION_ID = 'image-request-conversation';
const PROMPT = 'a red cube';

const box = () => screen.getByRole('textbox', { name: /message input/i });

function renderInImageMode(onGenerateImage: OnGenerateImage) {
  useChatStore.getState().setComposerToggles({ imageMode: true }, CONVERSATION_ID);
  render(
    <ChatComposerNew
      onSend={vi.fn()}
      onGenerateImage={onGenerateImage}
      conversationId={CONVERSATION_ID}
    />,
  );
}

function attach(...files: File[]) {
  fireEvent.change(screen.getByLabelText('File upload'), { target: { files } });
}

function submit(prompt: string) {
  fireEvent.change(box(), { target: { value: prompt } });
  fireEvent.keyDown(box(), { key: 'Enter' });
}

beforeEach(() => {
  window.localStorage.clear();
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

describe('a picture request the page did not take', () => {
  it('stays in the box', async () => {
    const onGenerateImage = vi.fn<OnGenerateImage>(() => false);
    renderInImageMode(onGenerateImage);
    submit(PROMPT);

    expect(onGenerateImage).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue(PROMPT);
  });

  it('comes back with its picture when it was refused after the picture was read', async () => {
    const onGenerateImage = vi.fn<OnGenerateImage>(() => false);
    renderInImageMode(onGenerateImage);
    const picture = onePixelPng('picture.png');
    attach(picture);
    await screen.findAllByText('picture.png');
    submit(PROMPT);
    expect(box()).toHaveValue('');

    await waitFor(() => expect(box()).toHaveValue(PROMPT));
    expect(onGenerateImage.mock.calls[0]?.[1].files).toEqual([picture]);
    expect(await screen.findAllByText('picture.png')).not.toHaveLength(0);
  });

  it('leaves the box when the page took it', async () => {
    renderInImageMode(vi.fn<OnGenerateImage>());
    submit(PROMPT);
    expect(box()).toHaveValue('');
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
