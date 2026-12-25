/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert, Modal, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  actionMenuLabels,
  actionMenuMessage,
  actionMenuTitle,
  chooseActionMenuItem,
  selectedActionMenuLabels,
} from '@/test-utils/actionMenu';
import { PRIVACY_MODE_DISPLAY } from '@agiworkforce/types';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockOpenDrawer = jest.fn();
let mockSearchParams: Record<string, string> = {};
const mockLoadConversations = jest.fn().mockResolvedValue(undefined);
const mockLoadMoreConversations = jest.fn().mockResolvedValue(undefined);
let mockAppMode: 'local' | 'cloud' = 'local';
let mockIsDark = false;
const mockSearchConversations = jest.fn();
const mockPinConversation = jest.fn();
const mockDeleteConversation = jest.fn().mockResolvedValue(true);
const mockRenameConversation = jest.fn();
const mockForkConversation = jest.fn();
const mockLoadMessages = jest.fn().mockResolvedValue(undefined);

const mockConversations = Array.from({ length: 10 }, (_, index) => ({
  id: `chat-${index + 1}`,
  title: index === 0 ? 'Launch checklist' : `Local chat ${index + 1}`,
  lastMessage: index === 0 ? 'Ready for release' : `Message ${index + 1}`,
  createdAt: `2026-07-${String(30 - index).padStart(2, '0')}T10:00:00.000Z`,
  updatedAt: `2026-07-${String(30 - index).padStart(2, '0')}T10:00:00.000Z`,
  messageCount: 1,
  pinned: index === 1,
  unread: index === 2,
  executionMode: 'local' as const,
}));

const mockChatState = {
  conversations: mockConversations,
  messages: {
    'chat-1': [
      {
        id: 'message-1',
        conversationId: 'chat-1',
        role: 'user',
        content: 'Review the launch brief',
        createdAt: '2026-07-30T10:00:00.000Z',
        attachments: [
          {
            url: 'file:///documents/launch-brief.pdf',
            mimeType: 'application/pdf',
            fileName: 'launch-brief.pdf',
          },
        ],
      },
    ],
  },
  loadConversations: mockLoadConversations,
  loadMoreConversations: mockLoadMoreConversations,
  isLoadingConversations: false,
  isLoadingMoreConversations: false,
  hasMoreCloudConversations: false,
  conversationLoadError: null as string | null,
  pinConversation: mockPinConversation,
  deleteConversation: mockDeleteConversation,
  renameConversation: mockRenameConversation,
  forkConversation: mockForkConversation,
  loadMessages: mockLoadMessages,
};
const mockViewState = {
  searchConversations: mockSearchConversations,
  searchQuery: 'launch',
  searchResults: [{ conversationId: 'chat-4', messageId: 'message-4', snippet: 'launch detail' }],
  searchFailed: false,
  isSearching: false,
};
const mockLocalProjects = [
  { id: 'project-1', name: 'Launch project', description: 'Release planning' },
];
const mockArtifacts = [
  {
    id: 'artifact-1',
    title: 'Launch runbook',
    kind: 'document' as const,
    content: 'Deployment checklist',
    ageLabel: 'just now',
    sourceLabel: 'Release chat',
    accentColor: '#fff',
    previewLines: ['Deployment checklist'],
    provenance: { scope: 'local' as const },
  },
];
const mockLibraryImages = [
  {
    id: 'image-1',
    assetId: '11111111-1111-4111-8111-111111111111',
    conversationId: 'chat-1',
    imageUrl: '/api/files/11111111-1111-4111-8111-111111111111',
    prompt: 'Launch poster',
    createdAt: '2026-07-30T10:00:00.000Z',
    sourceLabel: 'Design chat',
  },
];

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useNavigation: () => ({ openDrawer: jest.fn(), navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = require('react');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => cb(), []);
  },
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useLocalSearchParams: () => mockSearchParams,
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ openDrawer: mockOpenDrawer }),
}));

jest.mock('../src/navigation/openNearestDrawer', () => ({
  openNearestDrawer: () => mockOpenDrawer(),
}));

jest.mock('react-native-safe-area-context', () => {
  const RN = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: Record<string, unknown>) => (
      <RN.View testID="chats-page-root" {...props}>
        {children as React.ReactNode}
      </RN.View>
    ),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const Icon = (props: Record<string, unknown>) => <RN.View {...props} />;
  return new Proxy(
    {},
    {
      get: (_target, name) => (name === '__esModule' ? true : Icon),
    },
  );
});

jest.mock('../src/ui/theme', () => {
  const actual = jest.requireActual('../src/ui/theme/tokens');
  return {
    useThemeColors: () => (mockIsDark ? actual.colors : actual.lightColors),
    useTheme: () => ({
      colors: mockIsDark ? actual.colors : actual.lightColors,
      isDark: mockIsDark,
    }),
  };
});

jest.mock('../lib/v1FeatureFlags', () => ({
  FEATURES: { projects: true },
}));

jest.mock('../stores/chatStore', () => ({
  useChatStore: (selector: (state: typeof mockChatState) => unknown) => selector(mockChatState),
}));

jest.mock('../stores/chat/chatCloudMessageStore', () => ({
  useChatCloudMessageStore: (
    selector: (state: { conversations: never[]; messages: Record<string, never[]> }) => unknown,
  ) => selector({ conversations: [], messages: {} }),
}));

jest.mock('../stores/chat/chatViewStore', () => ({
  useChatViewStore: (selector: (state: typeof mockViewState) => unknown) => selector(mockViewState),
}));

jest.mock('../src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: (
    selector: (state: { appMode: 'local' | 'cloud'; setAppMode: jest.Mock }) => unknown,
  ) => selector({ appMode: mockAppMode, setAppMode: jest.fn() }),
}));

jest.mock('../src/features/auth/store', () => ({
  useAuthStore: (
    selector: (state: { isClerkSignedIn: boolean; clerkUserId: string | null }) => unknown,
  ) =>
    selector({
      isClerkSignedIn: mockAppMode === 'cloud',
      clerkUserId: mockAppMode === 'cloud' ? 'account-a' : null,
    }),
}));

jest.mock('../src/features/projects/store', () => ({
  useProjectStore: (selector: (state: { projects: typeof mockLocalProjects }) => unknown) =>
    selector({ projects: mockLocalProjects }),
}));

jest.mock('../stores/projects/cloudProjectStore', () => ({
  useCloudProjectStore: (selector: (state: { projects: never[] }) => unknown) =>
    selector({ projects: [] }),
}));

jest.mock('../src/features/artifacts/store', () => ({
  useArtifactStore: (
    selector: (state: {
      artifacts: typeof mockArtifacts;
      cloudArtifacts: never[];
      cloudArtifactsOwnerId: null;
    }) => unknown,
  ) =>
    selector({
      artifacts: mockArtifacts,
      cloudArtifacts: [],
      cloudArtifactsOwnerId: null,
    }),
  mergeMobileArtifactsForGallery: () => mockArtifacts,
  accentColorForKind: () => '#fff',
  formatAgeLabel: () => '2h ago',
}));

jest.mock('../src/features/library/collectGeneratedImages', () => ({
  collectGeneratedImages: () => mockLibraryImages,
}));

import '../src/i18n';
import ChatsListScreen from '../src/features/chat/ChatsListScreen';

describe('ChatsListScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = {};
    mockAppMode = 'local';
    mockIsDark = false;
    mockChatState.isLoadingConversations = false;
    mockChatState.isLoadingMoreConversations = false;
    mockChatState.hasMoreCloudConversations = false;
    mockChatState.conversationLoadError = null;
    mockViewState.searchQuery = 'launch';
    mockViewState.searchFailed = false;
    mockViewState.isSearching = false;
    jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
  });

  describe('when the Cloud search cannot be completed', () => {
    const searchLabel = 'Search chats, projects, files, library, and artifacts';

    beforeEach(() => {
      mockAppMode = 'cloud';
      mockViewState.searchQuery = 'zzzunmatched';
      mockViewState.searchResults = [];
    });

    afterEach(() => {
      mockViewState.searchResults = [
        { conversationId: 'chat-4', messageId: 'message-4', snippet: 'launch detail' },
      ];
    });

    it('says the search failed and offers Retry instead of reporting no matches', () => {
      mockViewState.searchFailed = true;
      const screen = render(<ChatsListScreen />);
      fireEvent.changeText(screen.getByLabelText(searchLabel), 'zzzunmatched');

      expect(
        screen.getByText('Search could not be completed. Check your connection and try again.'),
      ).toBeTruthy();
      expect(screen.queryByText('No matches')).toBeNull();
      expect(screen.queryByText(/Nothing in/)).toBeNull();
      mockSearchConversations.mockClear();
      fireEvent.press(screen.getByLabelText('Retry search'));
      expect(mockSearchConversations).toHaveBeenCalledWith('zzzunmatched');
    });

    it('shows Searching, not No matches, while the Cloud search is still running', () => {
      mockViewState.isSearching = true;
      const screen = render(<ChatsListScreen />);
      fireEvent.changeText(screen.getByLabelText(searchLabel), 'zzzunmatched');

      expect(screen.getByText('Searching')).toBeTruthy();
      expect(screen.queryByText('No matches')).toBeNull();
      expect(screen.queryByText(/Nothing in/)).toBeNull();
    });

    it('reports no matches only when the search succeeded and found nothing', () => {
      const screen = render(<ChatsListScreen />);
      fireEvent.changeText(screen.getByLabelText(searchLabel), 'zzzunmatched');

      expect(screen.getByText('No matches')).toBeTruthy();
      expect(screen.queryByLabelText('Retry search')).toBeNull();
    });

    it('keeps device matches visible and labels them when the Cloud search failed', () => {
      mockViewState.searchFailed = true;
      mockViewState.searchQuery = 'connectors';
      const screen = render(<ChatsListScreen />);
      fireEvent.changeText(screen.getByLabelText(searchLabel), 'connectors');

      expect(screen.getByText('Connectors')).toBeTruthy();
      expect(
        screen.getByText('Search could not be completed. Showing matches already on this device.'),
      ).toBeTruthy();
      expect(screen.getByLabelText('Retry search')).toBeTruthy();
    });
  });

  it('paints the pure black background token on the dark page root and keeps surfaceBase in light', () => {
    const { colors, lightColors } = jest.requireActual('../src/ui/theme/tokens');
    const root = (screen: ReturnType<typeof render>) =>
      StyleSheet.flatten(screen.getByTestId('chats-page-root').props.style).backgroundColor;

    mockIsDark = true;
    expect(root(render(<ChatsListScreen />))).toBe(colors.background);
    expect(colors.background).toBe('#000000');

    mockIsDark = false;
    expect(root(render(<ChatsListScreen />))).toBe(lightColors.surfaceBase);
  });

  it('labels only the Local history: Cloud is the default and needs no subtitle (mobile/VQ-7)', () => {
    mockAppMode = 'cloud';
    const screen = render(<ChatsListScreen />);

    expect(screen.queryByText(PRIVACY_MODE_DISPLAY.managed.label)).toBeNull();
    expect(screen.queryByText('Local on this device')).toBeNull();
  });

  it('shows a retryable Cloud history error instead of an empty-account message', () => {
    mockAppMode = 'cloud';
    mockChatState.conversationLoadError =
      'Chats could not be refreshed. Check your connection and try again.';
    const screen = render(<ChatsListScreen />);

    expect(screen.getByText(mockChatState.conversationLoadError)).toBeTruthy();
    expect(screen.queryByText('No chats yet')).toBeNull();
    fireEvent.press(screen.getByLabelText('Retry loading chats'));
    expect(mockLoadConversations).toHaveBeenCalledTimes(2);
  });

  it('refreshes Cloud chats when the list is pulled', () => {
    mockAppMode = 'cloud';
    const screen = render(<ChatsListScreen />);

    act(() => {
      screen.getByTestId('chats-list').props.refreshControl.props.onRefresh();
    });

    expect(mockLoadConversations).toHaveBeenCalledTimes(2);
    expect(mockLoadConversations).toHaveBeenCalledWith({ firstPageOnly: true });
  });

  it('loads older Cloud chats only when the list reaches the end', () => {
    mockAppMode = 'cloud';
    mockChatState.hasMoreCloudConversations = true;
    const screen = render(<ChatsListScreen />);

    expect(mockLoadConversations).toHaveBeenCalledWith({ firstPageOnly: true });
    expect(mockLoadMoreConversations).not.toHaveBeenCalled();
    act(() => {
      screen.getByTestId('chats-list').props.onEndReached();
    });
    expect(mockLoadMoreConversations).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Load older chats')).toBeTruthy();
  });

  it('shows an older-page failure at the list end without automatic retry loops', () => {
    mockAppMode = 'cloud';
    mockChatState.hasMoreCloudConversations = true;
    mockChatState.conversationLoadError = 'Older chats could not be loaded.';
    const screen = render(<ChatsListScreen />);

    expect(screen.getByText('Older chats could not be loaded.')).toBeTruthy();
    act(() => {
      screen.getByTestId('chats-list').props.onEndReached();
    });
    expect(mockLoadMoreConversations).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Load older chats'));
    expect(mockLoadMoreConversations).toHaveBeenCalledTimes(1);
  });

  it('focuses the search field when opened with the drawer search param', () => {
    const unfocused = render(<ChatsListScreen />);
    expect(
      unfocused.getByLabelText('Search chats, projects, files, library, and artifacts').props
        .autoFocus,
    ).toBe(false);
    unfocused.unmount();

    mockSearchParams = { focusSearch: '1' };
    const focused = render(<ChatsListScreen />);
    expect(
      focused.getByLabelText('Search chats, projects, files, library, and artifacts').props
        .autoFocus,
    ).toBe(true);
  });

  it('shows search guidance without chat history on the dedicated search screen', () => {
    const savedConversations = mockChatState.conversations;
    mockChatState.conversations = [];
    const screen = render(<ChatsListScreen searchOnly />);
    mockChatState.conversations = savedConversations;

    expect(screen.getByText('Search your workspace')).toBeTruthy();
    expect(screen.getByText(/Search chats, projects, files/)).toBeTruthy();
    expect(screen.queryByText('Launch checklist')).toBeNull();
    expect(screen.queryByLabelText('New chat')).toBeNull();
    expect(screen.queryByLabelText('Filter chats. All chats')).toBeNull();
    expect(
      screen.getByLabelText('Search chats, projects, files, library, and artifacts').props
        .autoFocus,
    ).toBe(true);

    fireEvent.changeText(
      screen.getByLabelText('Search chats, projects, files, library, and artifacts'),
      'launch',
    );
    expect(screen.getByText('Launch project')).toBeTruthy();
    expect(screen.getByText('Launch poster')).toBeTruthy();
    expect(screen.queryByText('Search your workspace')).toBeNull();

    fireEvent.press(screen.getByLabelText('Close search'));
    expect(mockReplace).toHaveBeenCalledWith('/(app)/chats');
  });

  it('renders an unbounded mode-scoped history with filter and New chat controls', () => {
    const { getByLabelText, getByText } = render(<ChatsListScreen />);

    expect(getByText('Chats')).toBeTruthy();
    expect(getByText('Local on this device')).toBeTruthy();
    expect(getByText('Local chat 10')).toBeTruthy();
    expect(getByLabelText('Filter chats. All chats')).toBeTruthy();

    fireEvent.press(getByLabelText('New chat'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/(tabs)/chat');
  });

  it('filters the history to pinned chats', () => {
    const { getByLabelText, getByText, queryByText } = render(<ChatsListScreen />);
    fireEvent.press(getByLabelText('Filter chats. All chats'));

    expect(actionMenuTitle()).toBe('Filter chats');
    expect(actionMenuMessage()).toBe('Choose which chats appear in this list and in search.');
    expect(actionMenuLabels()).toEqual(['All chats', 'Pinned', 'Unread']);
    expect(selectedActionMenuLabels()).toEqual(['All chats']);
    chooseActionMenuItem('Pinned');

    expect(getByText('Local chat 2')).toBeTruthy();
    expect(queryByText('Launch checklist')).toBeNull();
  });

  it.each([
    ['Pinned', 'No pinned chats yet'],
    ['Unread', 'No unread chats'],
  ])('says in a sentence that the %s filter has nothing', (label, sentence) => {
    const conversations = mockChatState.conversations;
    mockChatState.conversations = [];
    try {
      const { getByLabelText, getByText, queryByText } = render(<ChatsListScreen />);
      fireEvent.press(getByLabelText('Filter chats. All chats'));
      chooseActionMenuItem(label);

      expect(getByText(sentence)).toBeTruthy();
      expect(queryByText(/in this mode/)).toBeNull();
    } finally {
      mockChatState.conversations = conversations;
    }
  });

  it('groups global results and opens the exact Library item', () => {
    const { getAllByText, getByLabelText, getByText } = render(<ChatsListScreen />);

    fireEvent.changeText(
      getByLabelText('Search chats, projects, files, library, and artifacts'),
      'launch',
    );

    expect(getAllByText('Chats')).toHaveLength(2);
    expect(getByText('Projects')).toBeTruthy();
    expect(getByText('Files')).toBeTruthy();
    expect(getByText('Library')).toBeTruthy();
    expect(getByText('Artifacts')).toBeTruthy();
    expect(getByText('Launch project')).toBeTruthy();
    expect(getByText('launch-brief.pdf')).toBeTruthy();
    expect(getByText('Launch poster')).toBeTruthy();
    expect(getByText('Launch runbook')).toBeTruthy();

    fireEvent.press(getByLabelText('Open library: Launch poster'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(app)/library',
      params: { imageId: '11111111-1111-4111-8111-111111111111' },
    });
  });

  it('says which part of a chat matched: the title alone, or the message it found', () => {
    mockViewState.searchResults = [
      { conversationId: 'chat-1', messageId: '', snippet: 'Launch checklist' },
      { conversationId: 'chat-4', messageId: 'message-4', snippet: '...the launch detail...' },
    ];
    try {
      const { getByLabelText, getByText, queryByText } = render(<ChatsListScreen />);

      fireEvent.changeText(
        getByLabelText('Search chats, projects, files, library, and artifacts'),
        'launch',
      );

      expect(getByText('Launch checklist')).toBeTruthy();
      expect(getByText('Ready for release')).toBeTruthy();
      expect(getByText('...the launch detail...')).toBeTruthy();
      expect(queryByText('Matched message content')).toBeNull();
    } finally {
      mockViewState.searchResults = [
        { conversationId: 'chat-4', messageId: 'message-4', snippet: 'launch detail' },
      ];
    }
  });

  // mobile/VQ-7: every chat was a bordered card with a ⋯ button, and a blue New chat pill
  // floated over the last row.
  it('draws plain chat rows, with actions on long press and as a screen-reader action', () => {
    const { getByLabelText, queryByLabelText, getAllByTestId } = render(<ChatsListScreen />);
    const row = getByLabelText('Open chat: Launch checklist');
    const style = StyleSheet.flatten(
      typeof row.props.style === 'function' ? row.props.style({ pressed: false }) : row.props.style,
    );
    expect(style.borderWidth).toBeUndefined();
    expect(queryByLabelText(/^More actions for /)).toBeNull();
    expect(row.props.accessibilityActions).toEqual([{ name: 'longpress', label: 'More actions' }]);

    fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(getAllByTestId(/^conversation-action-/).length).toBeGreaterThan(0);
  });

  it('puts New chat in the header, not in a button floating over the list', () => {
    const { getByLabelText, getAllByLabelText } = render(<ChatsListScreen />);
    expect(getAllByLabelText('New chat')).toHaveLength(1);
    expect(getByLabelText('New chat').props.style).not.toHaveProperty('position');
  });

  it('offers the same rename, pin and delete actions the drawer has, on a long press', () => {
    const screen = render(<ChatsListScreen />);
    const { getAllByTestId, getByLabelText, getByTestId, getByText } = screen;

    // The sheet defers each action to the modal's `onDismiss` so an Alert never
    // races a dismissing modal on iOS; nothing fires that prop without a host.
    const dismissSheet = () => {
      const sheet = screen.UNSAFE_getAllByType(Modal).find((node) => node.props.onDismiss);
      act(() => (sheet?.props.onDismiss as () => void)());
    };

    fireEvent(getByLabelText('Open chat: Launch checklist'), 'longPress');

    expect(getAllByTestId(/^conversation-action-/).map((node) => node.props.accessibilityLabel)) //
      .toEqual([
        'Rename',
        'Pin',
        'Move to project',
        'Duplicate',
        'Mark as unread',
        'Delete',
        'Cancel',
      ]);

    fireEvent.press(getByTestId('conversation-action-pin'));
    dismissSheet();
    expect(mockPinConversation).toHaveBeenCalledWith('chat-1');

    fireEvent(getByLabelText('Open chat: Launch checklist'), 'longPress');
    fireEvent.press(getByTestId('conversation-action-rename'));
    dismissSheet();

    fireEvent.changeText(getByLabelText('Chat title'), 'Launch checklist v2');
    fireEvent(getByLabelText('Chat title'), 'submitEditing');

    expect(mockRenameConversation).toHaveBeenCalledWith('chat-1', 'Launch checklist v2');
    expect(getByText('Launch checklist')).toBeTruthy();
  });

  it('duplicates a chat into a new one and opens it', async () => {
    mockForkConversation.mockResolvedValueOnce('chat-copy');
    const screen = render(<ChatsListScreen />);
    const sheet = () => screen.UNSAFE_getAllByType(Modal).find((node) => node.props.onDismiss);

    fireEvent(screen.getByLabelText('Open chat: Launch checklist'), 'longPress');
    fireEvent.press(screen.getByTestId('conversation-action-duplicate'));
    act(() => (sheet()?.props.onDismiss as () => void)());

    await waitFor(() => expect(mockForkConversation).toHaveBeenCalledWith('chat-1'));
    expect(mockLoadMessages).toHaveBeenCalledWith('chat-1');
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(app)/chat/[id]',
        params: { id: 'chat-copy' },
      }),
    );
  });

  it('does not offer chat actions on a non-chat search result', () => {
    const { getByLabelText, queryAllByTestId } = render(<ChatsListScreen />);
    fireEvent.changeText(
      getByLabelText('Search chats, projects, files, library, and artifacts'),
      'launch',
    );

    fireEvent(getByLabelText('Open project: Launch project'), 'longPress');

    expect(queryAllByTestId(/^conversation-action-/)).toEqual([]);
  });
});
