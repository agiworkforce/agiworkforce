import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  SectionList,
  TextInput,
  View,
  type SectionListData,
} from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Code2,
  Compass,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  MessageSquare,
  Pin,
  ChevronRight,
  MoreHorizontal,
  Search,
  SlidersHorizontal,
  Star,
  SquarePen,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { PRIVACY_MODE_DISPLAY } from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { PressableBox } from '@/components/ui/PressableBox';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { BottomSearchBar } from '@/src/shared/components/BottomSearchBar';
import { DrawerButton } from '@/src/shared/components/DrawerButton';
import {
  FloatingPrimaryAction,
  FLOATING_PRIMARY_ACTION_LIST_PADDING,
} from '@/src/shared/components/FloatingPrimaryAction';
import { openNearestDrawer } from '@/src/navigation/openNearestDrawer';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useChatStore } from '@/stores/chatStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatViewStore } from '@/stores/chat/chatViewStore';
import {
  ActionMenuSheet,
  InlineRenameField,
  RenameConversationModal,
  useConversationActions,
} from '@/src/features/conversation-actions';
import { useActionMenu } from '@/src/shared/hooks/useActionMenu';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useAuthStore } from '@/src/features/auth/store';
import {
  executionModeForConversation,
  isHistoryVisibleConversation,
} from '@/src/features/chat/utils/conversationMode';
import { useProjectStore } from '@/src/features/projects/store';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import {
  accentColorForKind,
  formatAgeLabel,
  mergeMobileArtifactsForGallery,
  useArtifactStore,
} from '@/src/features/artifacts/store';
import { collectGeneratedImages } from '@/src/features/library/collectGeneratedImages';
import { contentColumn, contentColumnInset } from '@/src/shared/layout/contentColumn';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import { useHeaderWindowInsets } from '@/src/platform/windowControls';
import {
  RECENT_SEARCH_LIMIT,
  buildMobileGlobalSearchGroups,
  clearRecentSearches,
  collectSearchableMobileFiles,
  readRecentSearches,
  recordRecentSearch,
  searchMobileDestinations,
  type MobileGlobalSearchResult,
  type RecentSearchScope,
} from '@/src/features/search';
import type { ConversationGroup, ConversationSummary } from '@/types/chat';
import { TIME_GROUPS } from '@/lib/constants';

type ChatListFilter = 'all' | 'pinned' | 'unread';
type SearchKind =
  'chat' | 'destination' | 'project' | 'file' | 'library' | 'artifact' | 'recentSearch';

const SEARCH_KIND_ICONS: Record<SearchKind, LucideIcon> = {
  chat: MessageSquare,
  destination: Compass,
  project: FolderOpen,
  file: FileText,
  library: ImageIcon,
  artifact: Code2,
  recentSearch: Search,
};

interface ChatsListItem extends MobileGlobalSearchResult {
  kind: SearchKind;
  pinned?: boolean;
  starred?: boolean;
  unread?: boolean;
}

type ChatsListSection = SectionListData<ChatsListItem, { title: string }>;

const RECENT_SEARCHES_TITLE = 'Recent searches';
const RECENT_CHATS_TITLE = 'Recent chats';

const FILTER_LABELS: Record<ChatListFilter, string> = {
  all: 'All chats',
  pinned: 'Pinned',
  unread: 'Unread',
};

function toChatItem(conversation: ConversationSummary): ChatsListItem {
  return {
    kind: 'chat',
    id: conversation.id,
    title: conversation.title || 'Untitled chat',
    subtitle: formatAgeLabel(conversation.updatedAt),
    pinned: conversation.pinned,
    starred: conversation.starred === true,
    unread: conversation.unread,
  };
}

function groupHistory(conversations: ReadonlyArray<ConversationSummary>): ChatsListSection[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const groups: Record<'Pinned' | ConversationGroup, ChatsListItem[]> = {
    Pinned: [],
    Today: [],
    Yesterday: [],
    'This Week': [],
    Older: [],
  };

  const sorted = [...conversations].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  for (const conversation of sorted) {
    const item = toChatItem(conversation);
    if (conversation.pinned) {
      groups.Pinned.push(item);
      continue;
    }
    const age = todayMs - new Date(conversation.updatedAt).getTime();
    if (age < 0) groups.Today.push(item);
    else if (age < TIME_GROUPS.YESTERDAY) groups.Yesterday.push(item);
    else if (age < TIME_GROUPS.THIS_WEEK) groups['This Week'].push(item);
    else groups.Older.push(item);
  }

  return (['Pinned', 'Today', 'Yesterday', 'This Week', 'Older'] as const)
    .filter((title) => groups[title].length > 0)
    .map((title) => ({ title, data: groups[title] }));
}

function searchSection(
  title: string,
  kind: SearchKind,
  results: MobileGlobalSearchResult[],
): ChatsListSection | null {
  if (results.length === 0) return null;
  return {
    title,
    data: results.map((result) => ({ ...result, kind })),
  };
}

function SearchKindIcon({ kind, color }: { kind: SearchKind; color: string }) {
  const Icon = SEARCH_KIND_ICONS[kind];
  return <Icon size={18} color={color} />;
}

export function ChatsListScreen({ searchOnly = false }: { searchOnly?: boolean }) {
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const headerWindowInsets = useHeaderWindowInsets();
  const { contentWidth } = useResponsiveLayout();
  // The header row is centred in the reading column, whose own margin already
  // keeps it clear of the window controls on a wide window.
  const headerLeadingClearance = Math.max(
    0,
    headerWindowInsets.leading - contentColumnInset('reading', contentWidth),
  );
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ focusSearch?: string | string[] }>();
  const autoFocusSearch =
    searchOnly ||
    (Array.isArray(params.focusSearch) ? params.focusSearch[0] : params.focusSearch) === '1';
  const searchInputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ChatListFilter>('all');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const filterMenu = useActionMenu();
  const openFilterMenu = filterMenu.open;
  const appMode = useChatAppModeStore((state) => state.appMode);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);

  const conversations = useChatStore((state) => state.conversations);
  const messages = useChatStore((state) => state.messages);
  const loadConversations = useChatStore((state) => state.loadConversations);
  const loadMoreConversations = useChatStore((state) => state.loadMoreConversations);
  const isLoadingConversations = useChatStore((state) => state.isLoadingConversations);
  const isLoadingMoreConversations = useChatStore((state) => state.isLoadingMoreConversations);
  const hasMoreCloudConversations = useChatStore((state) => state.hasMoreCloudConversations);
  const conversationLoadError = useChatStore((state) => state.conversationLoadError);
  const cloudConversations = useChatCloudMessageStore((state) => state.conversations);
  const cloudMessages = useChatCloudMessageStore((state) => state.messages);
  const searchConversations = useChatViewStore((state) => state.searchConversations);
  const searchResultQuery = useChatViewStore((state) => state.searchQuery);
  const searchResults = useChatViewStore((state) => state.searchResults);
  const { openActions, rename } = useConversationActions();
  const serverChatMatches = useChatViewStore((state) => state.remoteSearchChats);
  const serverProjectMatches = useChatViewStore((state) => state.remoteSearchProjects);
  const searchFailed = useChatViewStore((state) => state.searchFailed);
  const searchInFlight = useChatViewStore((state) => state.isSearching);
  const localProjects = useProjectStore((state) => state.projects);
  const cloudProjects = useCloudProjectStore((state) => state.projects);
  const storedArtifacts = useArtifactStore((state) => state.artifacts);
  const cloudArtifacts = useArtifactStore((state) => state.cloudArtifacts);
  const cloudArtifactsOwnerId = useArtifactStore((state) => state.cloudArtifactsOwnerId);

  useFocusEffect(
    useCallback(() => {
      if (appMode === 'cloud' && (!isClerkSignedIn || !clerkUserId)) return;
      void loadConversations({ firstPageOnly: appMode === 'cloud' });
    }, [appMode, clerkUserId, isClerkSignedIn, loadConversations]),
  );

  useEffect(() => {
    searchConversations(query);
  }, [query, searchConversations]);

  useEffect(() => {
    if (!autoFocusSearch) return;
    searchInputRef.current?.focus();
  }, [autoFocusSearch]);

  const modeConversations = useMemo(() => {
    const source = appMode === 'cloud' ? cloudConversations : conversations;
    return source.filter(
      (conversation) =>
        executionModeForConversation(conversation) === appMode &&
        isHistoryVisibleConversation(conversation),
    );
  }, [appMode, cloudConversations, conversations]);

  const recentScope = useMemo<RecentSearchScope | null>(() => {
    if (appMode !== 'cloud') return { mode: 'local' };
    return clerkUserId ? { mode: 'cloud', ownerId: clerkUserId } : null;
  }, [appMode, clerkUserId]);

  useFocusEffect(
    useCallback(() => {
      if (searchOnly) setRecentSearches(readRecentSearches(recentScope));
    }, [recentScope, searchOnly]),
  );

  const recentChats = useMemo(
    () =>
      [...modeConversations]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, RECENT_SEARCH_LIMIT)
        .map(toChatItem),
    [modeConversations],
  );

  const filteredHistory = useMemo(() => {
    if (filter === 'pinned') return modeConversations.filter((conversation) => conversation.pinned);
    if (filter === 'unread') return modeConversations.filter((conversation) => conversation.unread);
    return modeConversations;
  }, [filter, modeConversations]);

  const projects = useMemo(() => {
    if (!FEATURES.projects) return [];
    if (appMode === 'cloud') {
      return cloudProjects
        .filter((project) => project.deletedAt === null && !project.isArchived)
        .map((project) => ({
          id: project.id,
          name: project.name,
          description: project.description,
        }));
    }
    return localProjects.map((project) => ({
      id: project.id,
      name: project.name,
      description: project.description,
    }));
  }, [appMode, cloudProjects, localProjects]);

  const artifacts = useMemo(
    () =>
      mergeMobileArtifactsForGallery(storedArtifacts, cloudArtifacts, colors, cloudArtifactsOwnerId)
        .filter((artifact) => artifact.provenance?.scope === appMode)
        .map((artifact) => ({
          ...artifact,
          accentColor: accentColorForKind(artifact.kind, colors),
        })),
    [appMode, cloudArtifacts, cloudArtifactsOwnerId, colors, storedArtifacts],
  );

  const libraryImages = useMemo(() => {
    if (appMode === 'cloud') return collectGeneratedImages(cloudConversations, cloudMessages);
    return collectGeneratedImages(modeConversations, messages);
  }, [appMode, cloudConversations, cloudMessages, messages, modeConversations]);
  const files = useMemo(
    () =>
      collectSearchableMobileFiles(
        modeConversations,
        appMode === 'cloud' ? cloudMessages : messages,
      ),
    [appMode, cloudMessages, messages, modeConversations],
  );

  const contentMatchSnippets = useMemo(() => {
    const snippets = new Map<string, string>();
    if (searchResultQuery !== query.trim()) return snippets;
    for (const result of searchResults) {
      if (!result.messageId || snippets.has(result.conversationId)) continue;
      snippets.set(result.conversationId, result.snippet);
    }
    return snippets;
  }, [query, searchResultQuery, searchResults]);
  const contentMatchIds = useMemo(
    () => new Set(contentMatchSnippets.keys()),
    [contentMatchSnippets],
  );
  const searchIsCurrent = searchResultQuery === query.trim();
  const remoteSearchChats = useMemo(
    () => (searchIsCurrent ? serverChatMatches : []),
    [searchIsCurrent, serverChatMatches],
  );
  const remoteSearchProjects = useMemo(
    () => (searchIsCurrent ? serverProjectMatches : []),
    [searchIsCurrent, serverProjectMatches],
  );
  const globalResults = useMemo(
    () =>
      buildMobileGlobalSearchGroups({
        query,
        conversations: filteredHistory,
        conversationContentMatchIds: contentMatchIds,
        conversationContentSnippets: contentMatchSnippets,
        projects,
        files,
        libraryImages,
        artifacts,
        remoteChats: remoteSearchChats,
        remoteProjects: remoteSearchProjects,
        remoteChatsOnlyFromConversations: filter !== 'all',
      }),
    [
      artifacts,
      contentMatchIds,
      contentMatchSnippets,
      files,
      filter,
      filteredHistory,
      libraryImages,
      projects,
      query,
      remoteSearchChats,
      remoteSearchProjects,
    ],
  );

  const isSearching = query.trim().length > 0;
  const searchPending = isSearching && (!searchIsCurrent || searchInFlight);
  const cloudSearchFailed = isSearching && searchIsCurrent && searchFailed && appMode === 'cloud';
  const sections = useMemo<ChatsListSection[]>(() => {
    if (!isSearching) {
      if (!searchOnly) return groupHistory(filteredHistory);
      const recent: ChatsListSection[] = [];
      if (recentSearches.length > 0) {
        recent.push({
          title: RECENT_SEARCHES_TITLE,
          data: recentSearches.map<ChatsListItem>((entry) => ({
            kind: 'recentSearch',
            id: entry,
            title: entry,
            subtitle: '',
          })),
        });
      }
      if (recentChats.length > 0) recent.push({ title: RECENT_CHATS_TITLE, data: recentChats });
      return recent;
    }
    return [
      searchSection('Chats', 'chat', globalResults.chats),
      searchSection('Go to', 'destination', searchMobileDestinations(query, appMode)),
      searchSection('Projects', 'project', globalResults.projects),
      searchSection('Files', 'file', globalResults.files),
      searchSection('Library', 'library', globalResults.library),
      searchSection('Artifacts', 'artifact', globalResults.artifacts),
    ].filter((section): section is ChatsListSection => section !== null);
  }, [
    appMode,
    filteredHistory,
    globalResults,
    isSearching,
    query,
    recentChats,
    recentSearches,
    searchOnly,
  ]);

  const rememberQuery = useCallback(
    (value: string) => {
      if (useSettingsStore.getState().isTemporaryChat) return;
      setRecentSearches(recordRecentSearch(recentScope, value));
    },
    [recentScope],
  );

  const clearRecents = useCallback(() => {
    Alert.alert(
      'Clear recent searches?',
      'Your recent searches in this mode will be removed from this device. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            clearRecentSearches(recentScope);
            setRecentSearches([]);
          },
        },
      ],
    );
  }, [recentScope]);

  const rememberSubmittedQuery = useCallback(() => rememberQuery(query), [query, rememberQuery]);

  const rerunRecentSearch = useCallback(
    (value: string) => {
      setQuery(value);
      rememberQuery(value);
      searchInputRef.current?.focus();
    },
    [rememberQuery],
  );

  const openFilter = useCallback(() => {
    const option = (value: ChatListFilter) => ({
      key: `filter-${value}`,
      label: FILTER_LABELS[value],
      selected: filter === value,
      run: () => setFilter(value),
    });
    openFilterMenu(
      'Filter chats',
      [option('all'), option('pinned'), option('unread')],
      'Choose which chats appear in this list and in search.',
    );
  }, [filter, openFilterMenu]);

  const openItem = useCallback(
    (item: ChatsListItem) => {
      if (item.kind === 'recentSearch') {
        rerunRecentSearch(item.title);
        return;
      }
      if (isSearching && searchOnly) {
        const openedTemporaryChat =
          item.kind === 'chat' &&
          (appMode === 'cloud' ? cloudConversations : conversations).some(
            (conversation) => conversation.id === item.id && conversation.temporary === true,
          );
        if (!openedTemporaryChat) rememberQuery(query);
      }
      if (item.kind === 'chat') {
        router.push({
          pathname: '/(app)/chat/[id]',
          params: { id: item.id },
        });
        return;
      }
      if (item.kind === 'destination') {
        router.push((item.targetId ?? item.id) as Parameters<typeof router.push>[0]);
        return;
      }
      if (item.kind === 'project') {
        router.push({
          pathname: '/(app)/projects/[id]',
          params: { id: item.id },
        });
        return;
      }
      if (item.kind === 'file') {
        router.push({
          pathname: '/(app)/chat/[id]',
          params: { id: item.targetId ?? item.id },
        });
        return;
      }
      if (item.kind === 'library') {
        router.push({
          pathname: '/(app)/library',
          params: { imageId: item.targetId ?? item.id },
        });
        return;
      }
      router.push({
        pathname: '/(app)/artifacts',
        params: { artifactId: item.id },
      });
    },
    [
      appMode,
      cloudConversations,
      conversations,
      isSearching,
      query,
      rememberQuery,
      rerunRecentSearch,
      router,
      searchOnly,
    ],
  );

  const renderItem = useCallback(
    ({ item }: { item: ChatsListItem }) =>
      item.kind === 'recentSearch' ? (
        <PressableBox
          onPress={() => openItem(item)}
          accessibilityRole="button"
          accessibilityLabel={`Search for ${item.title}`}
          style={({ pressed }) => ({
            minHeight: 52,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: pressed ? colors.surfaceHover : colors.surfaceElevated,
            paddingHorizontal: 14,
            paddingVertical: 8,
            marginHorizontal: 16,
            marginBottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          })}
        >
          <SearchKindIcon kind="recentSearch" color={colors.textMuted} />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: colors.textPrimary,
              fontSize: typeScale.body,
              fontWeight: '600',
            }}
          >
            {item.title}
          </Text>
        </PressableBox>
      ) : (
        <PressableBox
          onPress={() => openItem(item)}
          onLongPress={item.kind === 'chat' ? () => openActions(item.id, item.title) : undefined}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.kind}: ${item.title}${
            item.kind === 'destination' && item.subtitle ? `, ${item.subtitle}` : ''
          }${item.unread ? ', unread' : ''}`}
          accessibilityHint={item.kind === 'chat' ? 'Long press for more actions' : undefined}
          style={({ pressed }) => ({
            minHeight: 66,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: pressed ? colors.surfaceHover : colors.surfaceElevated,
            paddingHorizontal: 14,
            paddingVertical: 11,
            marginHorizontal: 16,
            marginBottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          })}
        >
          {item.unread ? (
            <View
              style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textPrimary }}
            />
          ) : null}
          {item.pinned ? <Pin size={15} color={colors.textMuted} fill={colors.textMuted} /> : null}
          {item.starred ? (
            <Star
              size={15}
              color={colors.textMuted}
              fill={colors.textMuted}
              accessibilityLabel="Starred"
            />
          ) : null}
          {isSearching ? <SearchKindIcon kind={item.kind} color={colors.textMuted} /> : null}
          {item.kind === 'chat' && rename.conversationId === item.id ? (
            <InlineRenameField rename={rename} />
          ) : (
            <View style={{ flex: 1, gap: 3 }}>
              <Text
                numberOfLines={1}
                style={{ color: colors.textPrimary, fontSize: typeScale.body, fontWeight: '600' }}
              >
                {item.title}
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: colors.textMuted, fontSize: typeScale.caption }}
              >
                {item.subtitle}
              </Text>
            </View>
          )}
          {isSearching ? (
            <ChevronRight size={16} color={colors.textMuted} />
          ) : item.kind === 'chat' ? (
            <PressableBox
              onPress={() => openActions(item.id, item.title)}
              accessibilityRole="button"
              accessibilityLabel={`More actions for ${item.title}`}
              hitSlop={8}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                marginEnd: -10,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
              })}
            >
              <MoreHorizontal size={18} color={colors.textMuted} />
            </PressableBox>
          ) : (
            <ChevronRight size={16} color={colors.textMuted} />
          )}
        </PressableBox>
      ),
    [colors, isSearching, openActions, openItem, rename],
  );

  const hasResults = sections.some((section) => section.data.length > 0);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: pageBackground }}>
      <View
        style={{
          ...contentColumn('reading'),
          minHeight: 52,
          paddingVertical: 4,
          paddingHorizontal: 12,
          ...(headerLeadingClearance > 0 ? { paddingStart: 12 + headerLeadingClearance } : null),
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        {searchOnly ? (
          <Pressable
            onPress={() => router.replace('/(app)/chats')}
            accessibilityRole="button"
            accessibilityLabel="Close search"
            hitSlop={8}
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={21} color={colors.textSecondary} />
          </Pressable>
        ) : (
          <DrawerButton
            onPress={() => openNearestDrawer(navigation)}
            clearsWindowControls={false}
          />
        )}
        <View style={{ flex: 1 }}>
          <Text
            maxFontSizeMultiplier={2}
            style={{ color: colors.textPrimary, fontSize: typeScale.title3, fontWeight: '700' }}
          >
            {searchOnly ? 'Search' : 'Chats'}
          </Text>
          <Text
            maxFontSizeMultiplier={2}
            style={{ color: colors.textMuted, fontSize: typeScale.caption }}
          >
            {appMode === 'cloud' ? PRIVACY_MODE_DISPLAY.managed.label : 'Local on this device'}
          </Text>
        </View>
        {!searchOnly && (
          <Pressable
            onPress={openFilter}
            accessibilityRole="button"
            accessibilityLabel={`Filter chats. ${FILTER_LABELS[filter]}`}
            hitSlop={8}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: filter === 'all' ? colors.transparent : colors.accentSurface,
            }}
          >
            <SlidersHorizontal
              size={19}
              color={filter === 'all' ? colors.textSecondary : colors.teal}
            />
          </Pressable>
        )}
      </View>

      <SectionList
        testID="chats-list"
        refreshControl={
          appMode === 'cloud' ? (
            <RefreshControl
              refreshing={isLoadingConversations}
              onRefresh={() => void loadConversations({ firstPageOnly: true })}
              tintColor={colors.textMuted}
            />
          ) : undefined
        }
        initialNumToRender={20}
        sections={sections}
        onEndReached={() => {
          if (
            appMode === 'cloud' &&
            hasMoreCloudConversations &&
            !searchOnly &&
            !isSearching &&
            !conversationLoadError
          ) {
            void loadMoreConversations();
          }
        }}
        onEndReachedThreshold={0.4}
        keyExtractor={(item) => `${item.kind}-${item.id}`}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => (
          <View
            style={{
              paddingHorizontal: 18,
              paddingTop: 14,
              paddingBottom: 7,
              backgroundColor: pageBackground,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text
              style={{
                flexShrink: 1,
                color: colors.textMuted,
                fontSize: typeScale.caption,
                fontWeight: '700',
                letterSpacing: 0.7,
                textTransform: 'uppercase',
              }}
            >
              {section.title}
            </Text>
            {section.title === RECENT_SEARCHES_TITLE ? (
              <Pressable
                onPress={clearRecents}
                accessibilityRole="button"
                accessibilityLabel="Clear recent searches"
                hitSlop={14}
                style={{ flexShrink: 0, marginStart: 12 }}
              >
                <Text
                  style={{ color: colors.teal, fontSize: typeScale.footnote, fontWeight: '600' }}
                >
                  Clear
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}
        contentContainerStyle={{
          ...contentColumn('reading'),
          paddingBottom: FLOATING_PRIMARY_ACTION_LIST_PADDING,
          flexGrow: hasResults ? 0 : 1,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          cloudSearchFailed ? (
            <View
              accessibilityRole="alert"
              style={{ paddingHorizontal: 18, paddingVertical: 14, gap: 8 }}
            >
              <Text style={{ color: colors.agentError, fontSize: typeScale.footnote }}>
                {hasResults
                  ? 'Search could not be completed. Showing matches already on this device.'
                  : 'Search could not be completed. Check your connection and try again.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retry search"
                onPress={() => searchConversations(query)}
              >
                <Text
                  style={{ color: colors.teal, fontSize: typeScale.footnote, fontWeight: '600' }}
                >
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : appMode === 'cloud' && conversationLoadError && !hasMoreCloudConversations ? (
            <View
              accessibilityRole="alert"
              style={{ paddingHorizontal: 18, paddingVertical: 14, gap: 8 }}
            >
              <Text style={{ color: colors.agentError, fontSize: typeScale.footnote }}>
                {conversationLoadError}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retry loading chats"
                onPress={() => void loadConversations({ firstPageOnly: true })}
              >
                <Text
                  style={{ color: colors.teal, fontSize: typeScale.footnote, fontWeight: '600' }}
                >
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : null
        }
        ListFooterComponent={
          appMode === 'cloud' && hasMoreCloudConversations && !isSearching && !searchOnly ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Load older chats"
              disabled={isLoadingMoreConversations}
              onPress={() => void loadMoreConversations()}
              style={{ alignItems: 'center', paddingVertical: 18, gap: 8 }}
            >
              {conversationLoadError ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.agentError, fontSize: typeScale.footnote }}
                >
                  {conversationLoadError}
                </Text>
              ) : null}
              {isLoadingMoreConversations ? (
                <LoadingIndicator accessibilityLabel="Loading older chats" />
              ) : (
                <Text
                  style={{ color: colors.teal, fontSize: typeScale.footnote, fontWeight: '600' }}
                >
                  Load older chats
                </Text>
              )}
            </Pressable>
          ) : null
        }
        ListEmptyComponent={
          (appMode === 'cloud' && conversationLoadError) || cloudSearchFailed ? null : (
            <View
              style={{
                flex: 1,
                minHeight: 360,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 36,
                gap: 10,
              }}
            >
              {searchOnly && !isSearching ? (
                <Search size={34} color={colors.textMuted} />
              ) : searchPending ? (
                <LoadingIndicator accessibilityLabel="Searching" />
              ) : appMode === 'cloud' && isLoadingConversations ? (
                <LoadingIndicator accessibilityLabel="Loading chats" />
              ) : (
                <MessageSquare size={34} color={colors.textMuted} />
              )}
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.headline,
                  fontWeight: '600',
                }}
              >
                {searchOnly && !isSearching
                  ? 'Search your workspace'
                  : searchPending
                    ? 'Searching'
                    : appMode === 'cloud' && isLoadingConversations
                      ? 'Loading chats'
                      : isSearching
                        ? 'No matches'
                        : filter === 'all'
                          ? 'No chats yet'
                          : 'No chats here'}
              </Text>
              {searchPending || (appMode === 'cloud' && isLoadingConversations) ? null : (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: typeScale.footnote,
                    textAlign: 'center',
                  }}
                >
                  {searchOnly && !isSearching
                    ? 'Search chats, projects, files, images and artifacts in this mode.'
                    : isSearching
                      ? `Nothing in ${appMode === 'cloud' ? PRIVACY_MODE_DISPLAY.managed.label : 'Local Mode'} matches “${query.trim()}”.`
                      : filter === 'all'
                        ? 'Start a new chat to begin your history.'
                        : `No ${FILTER_LABELS[filter].toLocaleLowerCase()} are available in this mode.`}
                </Text>
              )}
            </View>
          )
        }
      />

      {!searchOnly && (
        <FloatingPrimaryAction
          label="New chat"
          icon={SquarePen}
          onPress={() => router.push('/(app)/(tabs)/chat')}
        />
      )}

      <BottomSearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Search"
        accessibilityLabel="Search chats, projects, files, library, and artifacts"
        inputRef={searchInputRef}
        autoFocus={autoFocusSearch}
        onSubmitEditing={searchOnly ? rememberSubmittedQuery : undefined}
      />
      <RenameConversationModal rename={rename} inline />
      <ActionMenuSheet menu={filterMenu.menu} dismissLabel="Dismiss chat filter" />
    </SafeAreaView>
  );
}

export default ChatsListScreen;
