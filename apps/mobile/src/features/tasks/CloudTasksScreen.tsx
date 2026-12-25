import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  BackHandler,
  Platform,
  RefreshControl,
  ScrollView,
  SectionList,
  View,
  type AppStateStatus,
} from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BellOff,
  Bot,
  Clock3,
  Cloud,
  RefreshCw,
  Search,
  SquarePen,
} from 'lucide-react-native';
import { MOBILE_REMOTE_SCREEN_LABEL } from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { ErrorBanner } from '@/src/shared/components/cloud-screen';
import { FeatureUnavailable } from '@/src/shared/components/FeatureUnavailable';
import {
  FLOATING_PRIMARY_ACTION_STANDALONE_LIST_PADDING,
  FloatingPrimaryAction,
} from '@/src/shared/components/FloatingPrimaryAction';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { useChatStore } from '@/stores/chatStore';
import { clearNewChatProjectScope } from '@/stores/projects/newChatProjectScope';
import { useTierStore } from '@/src/features/billing/store';
import { useTheme, useThemeColors } from '@/src/ui/theme';
import { radii, typeScale } from '@/src/ui/theme/tokens';
import { CloudRunCard } from './components/CloudRunCard';
import { CloudRunDetailSheet } from './components/CloudRunDetailSheet';
import { CloudTasksSearchButton, CloudTasksSearchField } from './components/CloudTasksSearch';
import { StartWorkSheet, type StartWorkSubmission } from './components/StartWorkSheet';
import { WorkIntroCard } from './components/WorkIntroCard';
import { startCloudWorkRun, startWorkFailureMessage } from './startWork';
import {
  cloudRunTitle,
  groupCloudRunsByRecency,
  routineDraftFromRun,
  isCloudRunSteerable,
  CLOUD_RUN_FILTERS,
} from './runPresentation';
import { useCloudTaskStore } from './store';
import { useApprovalAlertsOff } from './useApprovalAlertsOff';
import { useCloudRunApprovalSignal } from './useApprovalSignal';
import { canRerunCloudRun, loadRerunGoal, shareCloudRun } from './taskActions';
import { contentColumn } from '@/src/shared/layout/contentColumn';

export const CLOUD_TASK_LIST_POLL_INTERVAL_MS = 15_000;
export const CLOUD_TASK_SEARCH_DEBOUNCE_MS = 300;

const SCREEN_TITLE = 'Tasks';
const SCREEN_SUBTITLE = 'AGI Cloud';
const SCOPE_NOTE = FEATURES.companion
  ? `Every agent run on your AGI Cloud account; paired desktops are in ${MOBILE_REMOTE_SCREEN_LABEL}.`
  : 'Every agent run on your AGI Cloud account.';
const BACKGROUND_ALERTS_OFF_NOTE =
  'Approval alerts are off. Paused tasks wait silently while the app is closed.';

function Header({ onBack, onOpenSchedules }: { onBack: () => void; onOpenSchedules?: () => void }) {
  const colors = useThemeColors();

  return (
    <View
      style={{
        minHeight: 52,
        paddingHorizontal: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <PressableBox
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={8}
        style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
      >
        <ArrowLeft size={20} color={colors.textSecondary} />
      </PressableBox>
      <View style={{ flex: 1 }}>
        <Text variant="subheading" style={{ color: colors.textPrimary }}>
          {SCREEN_TITLE}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>
          {SCREEN_SUBTITLE}
        </Text>
      </View>
      <View
        style={{
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 5,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          backgroundColor: colors.accentSurface,
          borderWidth: 1,
          borderColor: colors.accentBorder,
        }}
      >
        <Cloud size={13} color={colors.textSecondary} />
        <Text
          style={{ color: colors.textSecondary, fontSize: typeScale.caption, fontWeight: '600' }}
        >
          Cloud
        </Text>
      </View>
      {onOpenSchedules ? (
        <PressableBox
          onPress={onOpenSchedules}
          accessibilityRole="button"
          accessibilityLabel="Scheduled tasks"
          hitSlop={8}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Clock3 size={20} color={colors.textPrimary} />
        </PressableBox>
      ) : null}
    </View>
  );
}

function CloudTasksGate({
  signedIn,
  onBack,
  onContinue,
}: {
  signedIn: boolean;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: pageBackground }}>
      <Header onBack={onBack} />
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}
      >
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: radii.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.accentSurface,
          }}
        >
          <Bot size={32} color={colors.textPrimary} />
        </View>
        <Text
          style={{
            marginTop: 20,
            color: colors.textPrimary,
            fontSize: typeScale.title3,
            fontWeight: '700',
            textAlign: 'center',
          }}
        >
          Tasks run in AGI Cloud
        </Text>
        <Text
          style={{
            marginTop: 9,
            color: colors.textSecondary,
            fontSize: typeScale.subhead,
            lineHeight: 21,
            textAlign: 'center',
          }}
        >
          Switch to AGI Cloud to see your runs; on-device chats stay local.
        </Text>
        <Button
          title={signedIn ? 'Switch to AGI Cloud' : 'Sign in to AGI Cloud'}
          onPress={onContinue}
          size="lg"
          style={{ marginTop: 24, minWidth: 210 }}
        />
      </View>
    </SafeAreaView>
  );
}

function ScopeNote({ onOpenRemote }: { onOpenRemote: () => void }) {
  const colors = useThemeColors();

  return (
    <View
      style={{
        borderRadius: 16,
        borderCurve: 'continuous',
        padding: 15,
        gap: 8,
        backgroundColor: colors.accentSurface,
        borderWidth: 1,
        borderColor: colors.accentBorder,
      }}
    >
      <Text style={{ color: colors.textSecondary, fontSize: typeScale.footnote, lineHeight: 19 }}>
        {SCOPE_NOTE}
      </Text>
      {FEATURES.companion ? (
        <PressableBox
          onPress={onOpenRemote}
          accessibilityRole="button"
          accessibilityLabel={`Open ${MOBILE_REMOTE_SCREEN_LABEL}`}
          hitSlop={6}
          style={{ minHeight: 32, justifyContent: 'center' }}
        >
          <Text
            style={{ color: colors.textPrimary, fontSize: typeScale.footnote, fontWeight: '700' }}
          >
            {`Open ${MOBILE_REMOTE_SCREEN_LABEL}`}
          </Text>
        </PressableBox>
      ) : null}
    </View>
  );
}

function BackgroundAlertsNote({ onOpenSettings }: { onOpenSettings: () => void }) {
  const colors = useThemeColors();

  return (
    <PressableBox
      onPress={onOpenSettings}
      accessibilityRole="button"
      accessibilityLabel="Open notification settings"
      style={{
        borderRadius: 14,
        borderCurve: 'continuous',
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: colors.warningSurface,
        borderWidth: 1,
        borderColor: colors.warningBorder,
      }}
    >
      <BellOff size={16} color={colors.agentWarning} />
      <Text
        style={{
          flex: 1,
          color: colors.textSecondary,
          fontSize: typeScale.caption,
          lineHeight: 18,
        }}
      >
        {BACKGROUND_ALERTS_OFF_NOTE}
      </Text>
    </PressableBox>
  );
}

function EmptyState({
  filtered,
  searchQuery,
  scanning,
  canStartWork,
  onNewChat,
  onConnectSources,
}: {
  filtered: boolean;
  searchQuery: string;
  scanning: boolean;
  canStartWork: boolean;
  onNewChat: () => void;
  onConnectSources: () => void;
}) {
  const colors = useThemeColors();

  if (searchQuery && scanning) {
    return (
      <View
        style={{
          flex: 1,
          minHeight: 260,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 32,
        }}
      >
        <LoadingIndicator />
        <Text style={{ color: colors.textMuted }}>Searching Cloud tasks…</Text>
      </View>
    );
  }

  if (searchQuery) {
    return (
      <View
        style={{
          flex: 1,
          minHeight: 260,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 32,
        }}
      >
        <Search size={32} color={colors.textMuted} />
        <Text
          variant="subheading"
          accessibilityLiveRegion="polite"
          style={{ color: colors.textPrimary, textAlign: 'center', marginTop: 16 }}
        >
          {`No tasks match "${searchQuery}"`}
        </Text>
      </View>
    );
  }

  if (!filtered && canStartWork) {
    return <WorkIntroCard onNewChat={onNewChat} onConnectSources={onConnectSources} />;
  }

  return (
    <View
      style={{
        flex: 1,
        minHeight: 260,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
      }}
    >
      <Bot size={32} color={colors.textMuted} />
      <Text
        variant="subheading"
        style={{ color: colors.textPrimary, textAlign: 'center', marginTop: 16 }}
      >
        {filtered ? 'No tasks match this filter' : 'No Cloud tasks yet'}
      </Text>
      <Text style={{ color: colors.textMuted, textAlign: 'center', lineHeight: 20, marginTop: 7 }}>
        Tasks and research from any device show up here.
      </Text>
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const colors = useThemeColors();

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <RefreshCw size={28} color={colors.agentError} />
      <Text
        variant="subheading"
        style={{ color: colors.textPrimary, textAlign: 'center', marginTop: 16 }}
      >
        Tasks could not be loaded
      </Text>
      <Text
        selectable
        style={{ color: colors.textMuted, textAlign: 'center', lineHeight: 20, marginTop: 7 }}
      >
        {message}
      </Text>
      <Button title="Try again" variant="outline" onPress={onRetry} style={{ marginTop: 20 }} />
    </View>
  );
}

export function CloudTasksScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const appMode = useChatAppModeStore((state) => state.appMode);
  const setAppMode = useChatAppModeStore((state) => state.setAppMode);
  const cloudUnlocked = useWaitlistStore((state) => state.cloudUnlocked);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const conversations = useChatStore((state) => state.conversations);
  const approvalAlertsOff = useApprovalAlertsOff();

  const filter = useCloudTaskStore((state) => state.filter);
  const searchQuery = useCloudTaskStore((state) => state.searchQuery);
  const searchAvailable = useCloudTaskStore((state) => state.searchAvailable);
  const runs = useCloudTaskStore((state) => state.runs);
  const status = useCloudTaskStore((state) => state.status);
  const refreshing = useCloudTaskStore((state) => state.refreshing);
  const loadingMore = useCloudTaskStore((state) => state.loadingMore);
  const nextCursor = useCloudTaskStore((state) => state.nextCursor);
  const error = useCloudTaskStore((state) => state.error);
  const detail = useCloudTaskStore((state) => state.detail);
  const setFilter = useCloudTaskStore((state) => state.setFilter);
  const setSearchQuery = useCloudTaskStore((state) => state.setSearchQuery);
  const load = useCloudTaskStore((state) => state.load);
  const loadMore = useCloudTaskStore((state) => state.loadMore);
  const openRun = useCloudTaskStore((state) => state.openRun);
  const closeRun = useCloudTaskStore((state) => state.closeRun);
  const resolveApproval = useCloudTaskStore((state) => state.resolveApproval);
  const stopRun = useCloudTaskStore((state) => state.stopRun);
  const reset = useCloudTaskStore((state) => state.reset);

  const grantedCapabilities = useTierStore((state) => state.grantedCapabilities);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [startWorkVisible, setStartWorkVisible] = useState(false);
  const [startWorkSubmitting, setStartWorkSubmitting] = useState(false);
  const [startWorkError, setStartWorkError] = useState<string | null>(null);
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState ?? 'active');
  const isForeground = appState === 'active';
  const canLoad = FEATURES.cloudTasks && appMode === 'cloud' && cloudUnlocked;

  const titles = useMemo(
    () => new Map(conversations.map((conversation) => [conversation.id, conversation.title])),
    [conversations],
  );
  const sections = useMemo(() => groupCloudRunsByRecency(runs), [runs]);
  const hasSteerableRuns = useMemo(() => runs.some(isCloudRunSteerable), [runs]);
  const detailTitle = detail?.run
    ? cloudRunTitle(
        detail.run,
        detail.run.conversationId ? titles.get(detail.run.conversationId) : undefined,
      )
    : SCREEN_TITLE;
  const listedRun = useMemo(
    () => (detail ? runs.find((run) => run.id === detail.runId) : undefined),
    [detail, runs],
  );
  const canRerun = useMemo(() => {
    const source = listedRun ?? detail?.run;
    return source ? canRerunCloudRun(source) : false;
  }, [detail, listedRun]);
  const [rerunning, setRerunning] = useState(false);
  const [rerunGoal, setRerunGoal] = useState<string | undefined>(undefined);
  const routineDraft = useMemo(() => {
    const source = listedRun ?? detail?.run;
    return source ? routineDraftFromRun(source) : null;
  }, [detail, listedRun]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    setAppState(AppState.currentState ?? 'active');
    return () => subscription.remove();
  }, []);

  useEffect(() => reset, [clerkUserId, reset]);

  useFocusEffect(
    useCallback(() => {
      if (!canLoad || !clerkUserId || !isForeground) return;
      void load('initial');
    }, [canLoad, clerkUserId, isForeground, load]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!canLoad || !isForeground || !hasSteerableRuns || detail !== null) return undefined;
      const timer = setInterval(() => void load('background'), CLOUD_TASK_LIST_POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [canLoad, detail, hasSteerableRuns, isForeground, load]),
  );

  useEffect(() => {
    if (!searchOpen) return undefined;
    const timer = setTimeout(
      () => setSearchQuery(searchText.trim()),
      CLOUD_TASK_SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [searchOpen, searchText, setSearchQuery]);

  useEffect(() => {
    if (searchAvailable) return;
    setSearchOpen(false);
    setSearchText('');
  }, [searchAvailable]);

  const handleOpenSearch = useCallback(() => setSearchOpen(true), []);

  const handleCancelSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchText('');
    setSearchQuery('');
  }, [setSearchQuery]);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handleCancelSearch();
      return true;
    });
    return () => subscription.remove();
  }, [handleCancelSearch, searchOpen]);

  const scanningForMatches =
    searchQuery !== '' && runs.length === 0 && nextCursor !== null && status === 'loaded' && !error;

  useEffect(() => {
    if (!scanningForMatches || loadingMore) return;
    void loadMore();
  }, [loadMore, loadingMore, scanningForMatches]);

  const searchAnnouncement = useMemo(() => {
    if (!searchQuery || status !== 'loaded' || scanningForMatches || loadingMore) return null;
    if (runs.length === 0) return `No tasks match "${searchQuery}"`;
    return `${runs.length} ${runs.length === 1 ? 'task' : 'tasks'} found`;
  }, [loadingMore, runs.length, scanningForMatches, searchQuery, status]);

  useEffect(() => {
    if (searchAnnouncement && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(searchAnnouncement);
    }
  }, [searchAnnouncement]);

  const handleApprovalSignal = useCallback(() => {
    if (!canLoad) return;
    void load('background');
  }, [canLoad, load]);

  useCloudRunApprovalSignal(handleApprovalSignal);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)' as Parameters<typeof router.replace>[0]);
  }, [router]);

  const handleActivateCloud = useCallback(() => {
    if (!cloudUnlocked) {
      router.push(beginCloudPostAuthIntent('cloud-tasks'));
      return;
    }
    setAppMode('cloud');
  }, [cloudUnlocked, router, setAppMode]);

  const handleOpenRemote = useCallback(() => {
    router.push('/(app)/companion' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleOpenNotificationSettings = useCallback(() => {
    router.push('/(app)/settings/notifications' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleOpenSchedules = useCallback(() => {
    router.push('/(app)/schedules' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleOpenCustomize = useCallback(() => {
    router.push('/(app)/customize' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleNewChat = useCallback(() => {
    clearNewChatProjectScope();
    router.push({ pathname: '/(app)/(tabs)/chat' as const });
  }, [router]);

  const handleCloseStartWork = useCallback(() => {
    setStartWorkVisible(false);
    setStartWorkError(null);
    setRerunGoal(undefined);
  }, []);

  const handleStartWork = useCallback(
    (submission: StartWorkSubmission) => {
      setStartWorkSubmitting(true);
      setStartWorkError(null);
      void startCloudWorkRun(submission, (runId) => {
        void load('refresh');
        void openRun(runId);
      })
        .then(() => {
          setStartWorkSubmitting(false);
          setStartWorkVisible(false);
          setRerunGoal(undefined);
          void load('refresh');
        })
        .catch((error: unknown) => {
          setStartWorkSubmitting(false);
          setStartWorkError(startWorkFailureMessage(error));
        });
    },
    [load, openRun],
  );

  const handleOpenConversation = useCallback(
    (conversationId: string) => {
      closeRun();
      router.push({ pathname: '/(app)/chat/[id]' as const, params: { id: conversationId } });
    },
    [closeRun, router],
  );

  const handleRerun = useCallback(() => {
    const run = listedRun ?? detail?.run;
    if (!run || rerunning) return;
    const runId = run.id;
    setRerunning(true);
    void loadRerunGoal(run)
      .then((goal) => {
        if (useCloudTaskStore.getState().detail?.runId !== runId) return;
        if (!goal) {
          Alert.alert('Could not run it again', 'The original request could not be found.');
          return;
        }
        closeRun();
        setRerunGoal(goal);
        setStartWorkError(null);
        setStartWorkVisible(true);
      })
      .catch(() => {
        Alert.alert(
          'Could not run it again',
          'The original request could not be loaded. Check your connection and try again.',
        );
      })
      .finally(() => setRerunning(false));
  }, [closeRun, detail, listedRun, rerunning]);

  const handleConfirmStop = useCallback(() => {
    Alert.alert(
      'Stop this task?',
      'AGI stops working on it now and this run cannot be resumed. You can run it again from the start.',
      [
        { text: 'Keep it running', style: 'cancel' },
        { text: 'Stop task', style: 'destructive', onPress: () => void stopRun() },
      ],
    );
  }, [stopRun]);

  const handleShareRun = useCallback(() => {
    const run = listedRun ?? detail?.run;
    if (!run?.conversationId) return;
    const runId = run.id;
    shareCloudRun(run, detailTitle, () => useCloudTaskStore.getState().detail?.runId === runId);
  }, [detail, detailTitle, listedRun]);

  const handleMakeRoutine = useCallback(() => {
    if (!routineDraft) return;
    closeRun();
    router.push({
      pathname: '/(app)/schedules/create' as const,
      params: routineDraft.model
        ? { prompt: routineDraft.prompt, model: routineDraft.model }
        : { prompt: routineDraft.prompt },
    });
  }, [closeRun, routineDraft, router]);

  if (!FEATURES.cloudTasks) return <FeatureUnavailable feature="Cloud tasks" />;

  if (appMode !== 'cloud' || !cloudUnlocked) {
    return (
      <CloudTasksGate
        signedIn={cloudUnlocked}
        onBack={handleBack}
        onContinue={handleActivateCloud}
      />
    );
  }

  const canStartWork = grantedCapabilities.includes('canUseAgiWork');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: pageBackground }}>
      <Header onBack={handleBack} onOpenSchedules={handleOpenSchedules} />

      {searchOpen ? (
        <CloudTasksSearchField
          value={searchText}
          onChangeText={setSearchText}
          onCancel={handleCancelSearch}
        />
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ ...contentColumn('reading'), flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 14, gap: 8 }}
      >
        {CLOUD_RUN_FILTERS.map((item) => {
          const selected = item.key === filter;
          return (
            <PressableBox
              hitSlop={{ top: 4, bottom: 4 }}
              key={item.key}
              onPress={() => setFilter(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`Filter Cloud tasks: ${item.label}`}
              accessibilityState={{ selected }}
              style={{
                height: 36,
                borderRadius: 18,
                paddingHorizontal: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? colors.textPrimary : colors.surfaceElevated,
                borderWidth: 1,
                borderColor: selected ? colors.textPrimary : colors.border,
              }}
            >
              <Text
                style={{
                  color: selected ? colors.accentText : colors.textSecondary,
                  fontSize: typeScale.footnote,
                  fontWeight: '600',
                }}
              >
                {item.label}
              </Text>
            </PressableBox>
          );
        })}
      </ScrollView>

      {(status === 'idle' || status === 'loading') && runs.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <LoadingIndicator />
          <Text style={{ color: colors.textMuted }}>Loading Cloud tasks…</Text>
        </View>
      ) : error && runs.length === 0 ? (
        <ErrorState message={error} onRetry={() => void load('initial')} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(run) => run.id}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            ...contentColumn('reading'),
            paddingHorizontal: 16,
            paddingBottom: FLOATING_PRIMARY_ACTION_STANDALONE_LIST_PADDING,
            gap: 10,
            flexGrow: 1,
          }}
          ListHeaderComponent={
            <View style={{ gap: 10, paddingBottom: 12 }}>
              <ScopeNote onOpenRemote={handleOpenRemote} />
              {approvalAlertsOff ? (
                <BackgroundAlertsNote onOpenSettings={handleOpenNotificationSettings} />
              ) : null}
              {error && runs.length > 0 ? (
                <ErrorBanner
                  message={`${error}. Check your connection and try again.`}
                  onRetry={() => void load('refresh')}
                />
              ) : null}
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Text
              style={{
                color: colors.textMuted,
                fontSize: typeScale.caption,
                fontWeight: '700',
                marginTop: 6,
              }}
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <CloudRunCard
              run={item}
              title={cloudRunTitle(
                item,
                item.conversationId ? titles.get(item.conversationId) : undefined,
              )}
              onPress={(runId) => void openRun(runId)}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              filtered={filter !== CLOUD_RUN_FILTERS[0].key}
              searchQuery={searchQuery}
              scanning={scanningForMatches}
              canStartWork={canStartWork}
              onNewChat={handleNewChat}
              onConnectSources={handleOpenCustomize}
            />
          }
          ListFooterComponent={
            nextCursor && !scanningForMatches ? (
              <PressableBox
                onPress={() => void loadMore()}
                disabled={loadingMore}
                accessibilityRole="button"
                accessibilityLabel="Load more Cloud tasks"
                style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                {loadingMore ? (
                  <LoadingIndicator />
                ) : (
                  <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>Load more</Text>
                )}
              </PressableBox>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load('refresh')}
              tintColor={colors.textPrimary}
              progressBackgroundColor={colors.surfaceElevated}
            />
          }
        />
      )}

      {searchAvailable && !searchOpen && runs.length > 0 ? (
        <CloudTasksSearchButton onPress={handleOpenSearch} />
      ) : null}

      {canStartWork ? (
        <FloatingPrimaryAction
          label="New chat"
          icon={SquarePen}
          tone="ink"
          aboveSearchBar={false}
          onPress={handleNewChat}
        />
      ) : null}

      <StartWorkSheet
        visible={startWorkVisible}
        submitting={startWorkSubmitting}
        error={startWorkError}
        initialGoal={rerunGoal}
        onClose={handleCloseStartWork}
        onSubmit={handleStartWork}
      />

      <CloudRunDetailSheet
        detail={detail}
        title={detailTitle}
        onClose={closeRun}
        onResolveApproval={(decision) => void resolveApproval(decision)}
        onStop={handleConfirmStop}
        onOpenConversation={handleOpenConversation}
        onMakeRoutine={routineDraft ? handleMakeRoutine : undefined}
        onRerun={canRerun ? handleRerun : undefined}
        rerunning={rerunning}
        onPause={() => void useCloudTaskStore.getState().pauseRun()}
        onResume={() => void useCloudTaskStore.getState().resumeRun()}
        onShare={
          (listedRun ?? detail?.run)?.conversationId && canRerun ? handleShareRun : undefined
        }
      />
    </SafeAreaView>
  );
}
