import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Drawer } from 'expo-router/drawer';
import { router } from 'expo-router';

let mockOnSend: ((text: string) => Promise<unknown>) | undefined;

jest.unmock('expo-router');
jest.mock('@clerk/expo', () => ({
  useSession: () => ({ session: null }),
  useUser: () => ({ user: null }),
}));
jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isReconnecting: false, queueSize: 0 }),
}));
jest.mock('@/services/usage', () => ({
  fetchUsageSnapshot: jest.fn(() => new Promise(() => undefined)),
}));
jest.mock('@/src/features/voice/hooks/useVoiceOutputOwner', () => ({
  useVoiceOutputOwner: () => ({
    stop: async () => undefined,
    dispose: async () => undefined,
  }),
}));
jest.mock('@/src/features/settings/notifications/TimeFocusReminder', () => ({
  TimeFocusReminder: () => null,
}));
jest.mock('@/src/features/team/useNewChatWorkspace', () => ({ useNewChatWorkspace: () => null }));
jest.mock('@/src/features/chat/components/ChatInput', () => ({
  ChatInput: ({ onSend }: { onSend?: typeof mockOnSend }) => {
    mockOnSend = onSend;
    return null;
  },
}));
jest.mock('@/src/features/chat/components/Composer/Composer', () => ({ Composer: () => null }));
jest.mock('@/src/features/chat/components/AddToChatSheet', () => ({ AddToChatSheet: () => null }));
jest.mock('@/src/features/chat/components/ProjectSelectorBar', () => ({
  ProjectSelectorBar: () => null,
}));
jest.mock('@/src/features/chat/components/PaywallBottomSheet', () => ({
  PaywallBottomSheet: () => null,
}));
jest.mock('@/src/features/chat/components/StyleSelector', () => ({ StyleSelector: () => null }));
jest.mock('@/src/features/chat/components/MessageList', () => ({ MessageList: () => null }));
jest.mock('@/src/features/model-picker/components/ModelPickerSheet', () => ({
  ModelPickerSheet: () => null,
}));
jest.mock('@/src/features/chat/services/artifactPublishing', () => ({
  ...jest.requireActual('@/src/features/chat/services/artifactPublishing'),
  refreshPublishedArtifactAudiences: async () => undefined,
}));
jest.mock('@/services/llmGate', () => ({
  ...jest.requireActual('@/services/llmGate'),
  ensureCloudSendConsent: async () => undefined,
}));

import TabsLayout from '@/app/(app)/(tabs)/_layout';
import ChatTabScreen from '@/app/(app)/(tabs)/chat';
import ChatScreen from '@/app/(app)/chat/[id]';
import { useAuthStore } from '@/src/features/auth/store';
import { useTierStore } from '@/src/features/billing/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useModelStore } from '@/src/features/model-picker/store';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { useChatStore } from '@/stores/chatStore';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import { requireMobileCloudModel } from '@/test-utils/modelFixtures';

type Href = Parameters<typeof router.push>[0];

const PROJECT = {
  id: 'garden',
  name: 'Garden',
  description: null,
  instructions: null,
  color: null,
  isArchived: false,
  metadata: null,
  source: 'mobile' as const,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  deletedAt: null,
};

function openProjectByLink() {
  renderRouter(
    {
      _layout: () => (
        <Drawer backBehavior="history">
          <Drawer.Screen name="(app)/(tabs)" />
          <Drawer.Screen name="(app)/chat/[id]" />
          <Drawer.Screen name="(app)/projects/[id]" />
        </Drawer>
      ),
      '(app)/(tabs)/_layout': TabsLayout,
      '(app)/(tabs)/chat': ChatTabScreen,
      '(app)/(tabs)/projects': () => null,
      '(app)/(tabs)/index': () => null,
      '(app)/chat/[id]': ChatScreen,
      '(app)/projects/[id]': () => <Text>The project page</Text>,
    },
    { initialUrl: '/projects/garden' },
  );
}

beforeEach(() => {
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useWaitlistStore.setState({ cloudUnlocked: true });
  useTierStore.setState({ tier: 'max', billingTier: 'max' });
  useAuthStore.setState({
    isClerkLoaded: true,
    isClerkSignedIn: true,
    clerkUserId: 'project-owner',
  });
  useModelStore.setState({ selectedModel: requireMobileCloudModel().id });
  useCloudProjectStore.setState({ projects: [PROJECT], activeProjectId: PROJECT.id });
  useChatStore.setState({
    conversations: [
      {
        id: 'conv-1',
        title: 'Quarterly plan',
        createdAt: PROJECT.createdAt,
        updatedAt: PROJECT.updatedAt,
        messageCount: 0,
        pinned: false,
        executionMode: 'cloud',
        projectId: PROJECT.id,
      },
    ],
    messages: { 'conv-1': [] },
    createConversation: jest.fn(async () => 'conv-1'),
    sendMessage: jest.fn(async () => true),
    loadConversations: jest.fn(async () => undefined),
    loadMessages: jest.fn(async () => undefined),
  } as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('a project that a link opened, so nothing is behind it', () => {
  it('is what Back leads to from a chat started in it', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    openProjectByLink();
    await act(async () =>
      router.push({ pathname: '/(app)/(tabs)/chat', params: { from: 'project' } } as Href),
    );
    expect(screen.getByRole('button', { name: 'Back to Garden' })).toBeOnTheScreen();

    await act(async () => void (await mockOnSend?.('hello')));
    expect(screen).toHavePathname('/chat/conv-1');

    await act(async () => router.back());
    expect(screen.getByText('The project page')).toBeOnTheScreen();
    // What the router answers while a page renders is from before the page was opened.
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('called during render'));
  });

  it('has a way back from a chat opened in it, at once', async () => {
    openProjectByLink();
    await act(async () =>
      router.push({
        pathname: '/(app)/chat/[id]',
        params: { id: 'conv-1', from: 'project' },
      } as Href),
    );

    fireEvent.press(screen.getByRole('button', { name: 'Back to Garden' }));
    await act(async () => undefined);
    expect(screen.getByText('The project page')).toBeOnTheScreen();
  });
});
