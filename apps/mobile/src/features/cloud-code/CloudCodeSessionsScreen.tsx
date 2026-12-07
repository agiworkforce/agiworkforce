import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, SectionList, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, ArrowUpDown, Check, Code2, Plus, RefreshCw, Search } from 'lucide-react-native';
import { resolveCloudCodeAgentModel, type CloudCodeSession } from '@agiworkforce/types';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { BottomSearchBar } from '@/src/shared/components/BottomSearchBar';
import {
  FLOATING_PRIMARY_ACTION_LIST_PADDING,
  FloatingPrimaryAction,
} from '@/src/shared/components/FloatingPrimaryAction';
import { useCodePreferences } from '@/src/features/settings/code/store';
import { useTierStore } from '@/src/features/billing/store';
import { useModelStore } from '@/src/features/model-picker/store';
import { useTheme, useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { CloudCodeGate } from './components/CloudCodeGate';
import { CodeApprovalNotice } from './components/CodeApprovalNotice';
import { CodeDevicesSection, CodeListSectionHeading } from './components/CodeDevicesSection';
import { CodeSessionListRow } from './components/CodeSessionListRow';
import { useComputerCodeSessions } from './components/useComputerCodeSessions';
import { codeSessionHref } from '@/src/features/companion/components/CodeSessionsCard';
import { NewCloudCodeSessionSheet } from './components/NewCloudCodeSessionSheet';
import { useCloudCodeAccess } from './useCloudCodeAccess';
import { stageCloudCodeGoal } from './goalHandoff';
import { useCloudCodeSessions } from './useCloudCodeSessions';
import { useCloudCodeRequests } from './cloudCodeRequests';
import { startBackgroundCloudCodeGoal } from './backgroundCloudCodeGoal';
import {
  CLOUD_CODE_DEFAULT_SESSION_SORT,
  CLOUD_CODE_DEFAULT_SESSION_VIEW,
  CLOUD_CODE_GROUP_BY_REPOSITORY_LABEL,
  CLOUD_CODE_SCREEN_TITLE,
  CLOUD_CODE_SESSION_SORTS,
  CLOUD_CODE_SESSION_SORT_LABELS,
  CLOUD_CODE_SESSION_VIEWS,
  CLOUD_CODE_SESSION_VIEW_LABELS,
  cloudCodeViewStatusFilter,
  groupCodeListEntries,
  visibleCodeListEntries,
  type CodeListEntry,
  type CloudCodeSessionSort,
  type CloudCodeSessionView,
} from './presentation';
import { contentColumn } from '@/src/shared/layout/contentColumn';

function Header({
  onBack,
  sort,
  grouped,
  sortOpen,
  onToggleSort,
}: {
  onBack: () => void;
  sort: CloudCodeSessionSort;
  grouped: boolean;
  sortOpen: boolean;
  onToggleSort: () => void;
}) {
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
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <ArrowLeft size={20} color={colors.textSecondary} />
      </PressableBox>
      <Text
        variant="subheading"
        accessibilityRole="header"
        style={{ flex: 1, color: colors.textPrimary }}
      >
        {CLOUD_CODE_SCREEN_TITLE}
      </Text>
      <PressableBox
        onPress={onToggleSort}
        accessibilityRole="button"
        accessibilityLabel={`View and sort sessions: ${CLOUD_CODE_SESSION_SORT_LABELS[sort]}${
          grouped ? ', grouped by repository' : ''
        }`}
        accessibilityState={{ expanded: sortOpen }}
        hitSlop={8}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <ArrowUpDown size={20} color={sortOpen ? colors.textPrimary : colors.textSecondary} />
      </PressableBox>
    </View>
  );
}

function MenuHeading({ children }: { children: string }) {
  const colors = useThemeColors();

  return (
    <Text
      accessibilityRole="header"
      style={{
        color: colors.textMuted,
        fontSize: typeScale.caption,
        fontWeight: '600',
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 4,
      }}
    >
      {children}
    </Text>
  );
}

function ViewSortMenu({
  grouped,
  onGroupedChange,
  sort,
  onSortChange,
}: {
  grouped: boolean;
  onGroupedChange: (value: boolean) => void;
  sort: CloudCodeSessionSort;
  onSortChange: (value: CloudCodeSessionSort) => void;
}) {
  const colors = useThemeColors();

  return (
    <View
      style={{
        marginHorizontal: 16,
        marginBottom: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceElevated,
        overflow: 'hidden',
      }}
    >
      <MenuHeading>View</MenuHeading>
      <PressableBox
        onPress={() => onGroupedChange(!grouped)}
        accessibilityRole="checkbox"
        accessibilityLabel={CLOUD_CODE_GROUP_BY_REPOSITORY_LABEL}
        accessibilityState={{ checked: grouped }}
        style={{ minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' }}
      >
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: typeScale.body }}>
          {CLOUD_CODE_GROUP_BY_REPOSITORY_LABEL}
        </Text>
        {grouped ? <Check size={18} color={colors.textPrimary} /> : null}
      </PressableBox>
      <View accessibilityRole="radiogroup" accessibilityLabel="Sort sessions">
        <MenuHeading>Sort</MenuHeading>
        {CLOUD_CODE_SESSION_SORTS.map((key) => {
          const selected = key === sort;
          return (
            <PressableBox
              key={key}
              onPress={() => onSortChange(key)}
              accessibilityRole="radio"
              accessibilityLabel={CLOUD_CODE_SESSION_SORT_LABELS[key]}
              accessibilityState={{ checked: selected }}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Text style={{ flex: 1, color: colors.textPrimary, fontSize: typeScale.body }}>
                {CLOUD_CODE_SESSION_SORT_LABELS[key]}
              </Text>
              {selected ? <Check size={18} color={colors.textPrimary} /> : null}
            </PressableBox>
          );
        })}
      </View>
    </View>
  );
}

function EmptyState({ searching, filtered }: { searching: boolean; filtered: boolean }) {
  const colors = useThemeColors();
  const narrowed = searching || filtered;
  const Icon = searching ? Search : Code2;

  return (
    <View style={{ minHeight: 260, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <Icon size={32} color={colors.textMuted} />
      <Text
        variant="subheading"
        style={{ color: colors.textPrimary, textAlign: 'center', marginTop: 16 }}
      >
        {searching
          ? 'No sessions match your search'
          : filtered
            ? 'No sessions match this filter'
            : 'No sessions yet'}
      </Text>
      <Text style={{ color: colors.textMuted, textAlign: 'center', lineHeight: 20, marginTop: 7 }}>
        {narrowed ? 'Try a different title, repository or branch.' : 'Start one with New session.'}
      </Text>
    </View>
  );
}

const CLOUD_LIST_FAILED = 'Cloud sessions could not be loaded';

function computerWaitingLine(computerName: string | null): string {
  return `Asking ${computerName ?? 'your computer'} for its sessions`;
}

function CloudListFailedLine({ message, onRetry }: { message: string; onRetry: () => void }) {
  const colors = useThemeColors();

  return (
    <PressableBox
      onPress={onRetry}
      accessibilityRole="button"
      accessibilityLabel={`${message} Try again`}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
    >
      <Text
        accessibilityRole="alert"
        style={{ color: colors.agentError, fontSize: typeScale.footnote, lineHeight: 19 }}
      >
        {`${message} `}
        <Text
          style={{ color: colors.textPrimary, fontSize: typeScale.footnote, fontWeight: '700' }}
        >
          Try again
        </Text>
      </Text>
    </PressableBox>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const colors = useThemeColors();

  return (
    <View style={{ minHeight: 260, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <RefreshCw size={28} color={colors.agentError} />
      <Text
        variant="subheading"
        style={{ color: colors.textPrimary, textAlign: 'center', marginTop: 16 }}
      >
        {CLOUD_LIST_FAILED}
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

function SessionList({ accountKey, onBack }: { accountKey: string; onBack: () => void }) {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const [view, setView] = useState<CloudCodeSessionView>(CLOUD_CODE_DEFAULT_SESSION_VIEW);
  const [sort, setSort] = useState<CloudCodeSessionSort>(CLOUD_CODE_DEFAULT_SESSION_SORT);
  const [sortOpen, setSortOpen] = useState(false);
  const grouped = useCodePreferences((state) => state.groupSessionsByRepository);
  const setGrouped = useCodePreferences((state) => state.setGroupSessionsByRepository);
  const [query, setQuery] = useState('');
  const { status, sessions, availability, runtimes, error, refreshing, load } =
    useCloudCodeSessions(cloudCodeViewStatusFilter(view));
  const { pending: requests, refused } = useCloudCodeRequests();
  const previousRequests = useRef(requests);
  const computer = useComputerCodeSessions();
  const visibleSessions = useMemo(
    () =>
      visibleCodeListEntries(
        sessions.map((session) =>
          requests.has(session.id) && session.state === 'ready' && !session.archivedAt
            ? { ...session, state: 'running' }
            : session,
        ),
        computer.sessions,
        { view, sort, query },
      ),
    [sessions, requests, computer.sessions, view, sort, query],
  );
  const sections = useMemo(
    () => (grouped ? groupCodeListEntries(visibleSessions) : []),
    [grouped, visibleSessions],
  );
  const searching = query.trim().length > 0;
  const loadRef = useRef(load);
  loadRef.current = load;
  const refreshComputerRef = useRef(computer.refresh);
  refreshComputerRef.current = computer.refresh;
  const focusedOnce = useRef(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const previous = previousRequests.current;
    previousRequests.current = requests;
    if (focused && [...previous.keys()].some((sessionId) => !requests.has(sessionId))) {
      void loadRef.current('background');
    }
  }, [focused, requests]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      if (focusedOnce.current) {
        void loadRef.current('background');
        refreshComputerRef.current();
      } else {
        focusedOnce.current = true;
      }
      return () => setFocused(false);
    }, []),
  );

  const handleOpen = useCallback(
    (entry: CodeListEntry) => {
      if (entry.kind === 'computer') {
        router.push(
          codeSessionHref(entry.session.rootId, entry.session.threadId) as Parameters<
            typeof router.push
          >[0],
        );
        return;
      }
      router.push({
        pathname: '/(app)/cloud-code/[sessionId]',
        params: { sessionId: entry.session.id },
      } as Parameters<typeof router.push>[0]);
    },
    [router],
  );

  const [newSessionOpen, setNewSessionOpen] = useState(false);

  const handleCreated = useCallback(
    (session: CloudCodeSession, goal: string) => {
      setNewSessionOpen(false);
      void load('background');
      stageCloudCodeGoal({ accountKey, sessionId: session.id, goal });
      router.push({
        pathname: '/(app)/cloud-code/[sessionId]',
        params: { sessionId: session.id },
      } as Parameters<typeof router.push>[0]);
    },
    [accountKey, load, router],
  );

  const handleCreatedInBackground = useCallback(() => {
    void load('background');
  }, [load]);

  const handleSendAndStay = useCallback(
    (session: CloudCodeSession, goal: string) => {
      const model = resolveCloudCodeAgentModel(
        useModelStore.getState().selectedModel,
        useTierStore.getState().tier,
      );
      void startBackgroundCloudCodeGoal(session, goal, model);
      void load('background');
    },
    [load],
  );

  const handleStartedOnComputer = useCallback(
    (rootId: string, threadId: string) => {
      setNewSessionOpen(false);
      router.push(codeSessionHref(rootId, threadId) as Parameters<typeof router.push>[0]);
    },
    [router],
  );

  const refreshComputer = computer.refresh;
  const handleRefresh = useCallback(() => {
    void load('refresh');
    refreshComputer();
  }, [load, refreshComputer]);

  const listProps = {
    keyboardShouldPersistTaps: 'handled' as const,
    keyExtractor: (entry: CodeListEntry) => entry.id,
    renderItem: ({ item }: { item: CodeListEntry }) => (
      <CodeSessionListRow
        entry={item}
        computerName={computer.computerName}
        computerConnected={computer.connected}
        taskNotSent={item.kind === 'cloud' && refused.has(item.session.id)}
        onOpen={handleOpen}
      />
    ),
    contentContainerStyle: {
      ...contentColumn('reading'),
      paddingHorizontal: 4,
      paddingBottom: FLOATING_PRIMARY_ACTION_LIST_PADDING,
      flexGrow: 1,
    },
    ListHeaderComponent: (
      <View style={{ paddingTop: 4, paddingBottom: 8, gap: 8 }}>
        <CodeDevicesSection />
        <CodeListSectionHeading>Sessions</CodeListSectionHeading>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 4 }}
        >
          {CLOUD_CODE_SESSION_VIEWS.map((key) => {
            const selected = key === view;
            return (
              <PressableBox
                key={key}
                onPress={() => setView(key)}
                accessibilityRole="button"
                accessibilityLabel={`Filter sessions: ${CLOUD_CODE_SESSION_VIEW_LABELS[key]}`}
                accessibilityState={{ selected }}
                hitSlop={4}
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
                  {CLOUD_CODE_SESSION_VIEW_LABELS[key]}
                </Text>
              </PressableBox>
            );
          })}
        </ScrollView>
        {error && status !== 'error' ? (
          <Text
            accessibilityRole="alert"
            style={{
              color: colors.agentError,
              fontSize: typeScale.footnote,
              lineHeight: 19,
              paddingHorizontal: 12,
            }}
          >
            {error}
          </Text>
        ) : null}
        {status === 'error' && visibleSessions.length > 0 ? (
          <CloudListFailedLine
            message={error ?? CLOUD_LIST_FAILED}
            onRetry={() => void load('initial')}
          />
        ) : null}
        {computer.waiting ? (
          <Text
            style={{
              color: colors.textMuted,
              fontSize: typeScale.footnote,
              lineHeight: 19,
              paddingHorizontal: 12,
            }}
          >
            {computerWaitingLine(computer.computerName)}
          </Text>
        ) : null}
      </View>
    ),
    ListEmptyComponent:
      status === 'loading' ? (
        <View style={{ minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <LoadingIndicator />
          <Text style={{ color: colors.textMuted }}>Loading cloud sessions</Text>
        </View>
      ) : status === 'error' ? (
        <ErrorState message={error ?? CLOUD_LIST_FAILED} onRetry={() => void load('initial')} />
      ) : (
        <EmptyState searching={searching} filtered={view !== CLOUD_CODE_DEFAULT_SESSION_VIEW} />
      ),
    refreshControl: (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={handleRefresh}
        tintColor={colors.textPrimary}
        progressBackgroundColor={colors.surfaceElevated}
      />
    ),
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: pageBackground }}>
      <Header
        onBack={onBack}
        sort={sort}
        grouped={grouped}
        sortOpen={sortOpen}
        onToggleSort={() => setSortOpen((open) => !open)}
      />
      {sortOpen ? (
        <ViewSortMenu
          grouped={grouped}
          onGroupedChange={(next) => {
            setGrouped(next);
            setSortOpen(false);
          }}
          sort={sort}
          onSortChange={(next) => {
            setSort(next);
            setSortOpen(false);
          }}
        />
      ) : null}
      <NewCloudCodeSessionSheet
        visible={newSessionOpen}
        availability={availability}
        runtimes={runtimes}
        onClose={() => setNewSessionOpen(false)}
        onCreated={handleCreated}
        onCreatedInBackground={handleCreatedInBackground}
        onSendAndStay={handleSendAndStay}
        onStartedOnComputer={handleStartedOnComputer}
      />
      {newSessionOpen || !focused ? null : <CodeApprovalNotice accountKey={accountKey} />}

      {grouped ? (
        <SectionList
          sections={sections}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={{ paddingTop: 12, paddingBottom: 4 }}>
              <CodeListSectionHeading>{section.title}</CodeListSectionHeading>
            </View>
          )}
          {...listProps}
        />
      ) : (
        <FlatList data={visibleSessions} {...listProps} />
      )}

      <FloatingPrimaryAction
        testID="cloud-code-new-session"
        label="New session"
        icon={Plus}
        accessibilityLabel="New cloud session"
        tone="ink"
        onPress={() => setNewSessionOpen(true)}
      />

      <BottomSearchBar
        testID="cloud-code-search"
        value={query}
        onChangeText={setQuery}
        placeholder="Search sessions"
        accessibilityLabel="Search sessions"
        clearAccessibilityLabel="Clear session search"
      />
    </SafeAreaView>
  );
}

export function CloudCodeSessionsScreen() {
  const router = useRouter();
  const access = useCloudCodeAccess();

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)' as Parameters<typeof router.replace>[0]);
  }, [router]);

  if (!access.ready) {
    return (
      <CloudCodeGate
        signedIn={access.signedIn}
        onBack={access.returnToChat}
        onContinue={access.activate}
      />
    );
  }

  return <SessionList key={access.accountKey} accountKey={access.accountKey} onBack={handleBack} />;
}
