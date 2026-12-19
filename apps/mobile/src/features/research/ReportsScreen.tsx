import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  Share,
  View,
} from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  MoreHorizontal,
  Telescope,
  TriangleAlert,
} from 'lucide-react-native';

import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { Input } from '@/components/ui/Input';
import {
  researchReportFollowUpPrompt,
  researchReportToMarkdown,
} from '@agiworkforce/unified-chat/research-report';
import { prefillComposer } from '@/src/features/chat/store/composerPrefillStore';
import { FULL_SCREEN_TOUCH_TARGET } from '@/src/features/chat/chrome/fullScreenChrome';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { FeatureUnavailable } from '@/src/shared/components/FeatureUnavailable';
import { ResearchSourcesAppendix } from '@/src/features/chat/components/research/ResearchSourcesAppendix';
import { renderMarkdownContent } from '@/src/features/chat/components/MessageContentRenderer';
import { renderInlineMarkdown } from '@/src/features/chat/components/MarkdownInline';
import { ReportSheet, type ReportTarget } from '@/src/features/chat/components/ReportFlagButton';
import { ArtifactExportSheet } from '@/src/features/chat/components/ArtifactExportSheet';
import { ActionMenuSheet } from '@/src/features/conversation-actions/RenameConversationModal';
import { useActionMenu } from '@/src/shared/hooks/useActionMenu';
import { captureCloudAccountEpoch } from '@/src/features/auth/services/cloudAccountSession';
import { saveArtifactToLibrary } from '@/src/features/artifacts/libraryService';
import { getShortDisplayName, UNKNOWN_MODEL_LABEL } from '@/src/features/model-picker/service';
import { radii, useThemeColors } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';
import type { ToolSearchResult } from '@/types/chat';
import { extractReportSections } from './reportSections';
import { fetchResearchReports, researchReportLabel, type MobileResearchReport } from './service';
import { contentColumn } from '@/src/shared/layout/contentColumn';

function formatCreatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function reportModelName(modelId: string | null | undefined): string | null {
  if (!modelId) return null;
  const name = getShortDisplayName(modelId);
  return name === UNKNOWN_MODEL_LABEL ? null : name;
}

const REPORT_THIS_REPORT = 'Report this research report';

function researchReportTarget(report: MobileResearchReport): ReportTarget {
  const reference = `research-report:${report.id}`;
  return {
    messageId: reference,
    conversationId: report.conversationId ?? reference,
    subject: { kind: 'research-report', id: report.id },
    contentExcerpt: [researchReportLabel(report), report.summary, report.content]
      .filter((part) => part.trim().length > 0)
      .join('\n\n'),
  };
}

interface ScreenHeaderAction {
  text: string;
  onPress: () => void;
}

function ScreenHeader({
  title,
  onBack,
  actions,
}: {
  title: string;
  onBack: () => void;
  actions?: ScreenHeaderAction[];
}) {
  const colors = useThemeColors();
  const moreMenu = useActionMenu();
  return (
    <View
      style={{
        minHeight: 52,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <PressableBox
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={8}
        style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
      >
        <ArrowLeft size={21} color={colors.textSecondary} />
      </PressableBox>
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          color: colors.textPrimary,
          fontSize: typeScale.headline,
          fontWeight: '700',
        }}
      >
        {title}
      </Text>
      {actions && actions.length > 0 ? (
        <PressableBox
          onPress={() =>
            moreMenu.open(
              title,
              actions.map((action) => ({
                key: action.text,
                label: action.text,
                run: action.onPress,
              })),
            )
          }
          accessibilityRole="button"
          accessibilityLabel="More report actions"
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <MoreHorizontal size={20} color={colors.textSecondary} />
        </PressableBox>
      ) : null}
      <ActionMenuSheet menu={moreMenu.menu} dismissLabel="Dismiss report actions" />
    </View>
  );
}

function ReportRow({ report, onOpen }: { report: MobileResearchReport; onOpen: () => void }) {
  const colors = useThemeColors();
  const incomplete = report.status !== 'completed';
  const meta = [
    formatCreatedAt(report.createdAt),
    `${report.sourcesConsulted} ${report.sourcesConsulted === 1 ? 'source' : 'sources'}`,
    reportModelName(report.model),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <PressableBox
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${researchReportLabel(report)}. ${meta}`}
      testID="research-report-row"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        padding: 12,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.surfaceHover : colors.surfaceBase,
      })}
    >
      <Telescope size={16} color={colors.agentActive} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={2}
          style={{ fontSize: typeScale.subhead, fontWeight: '600', color: colors.textPrimary }}
        >
          {researchReportLabel(report)}
        </Text>
        <Text
          numberOfLines={1}
          style={{ fontSize: typeScale.caption, color: colors.textMuted, marginTop: 2 }}
        >
          {meta}
        </Text>
      </View>
      {incomplete ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 6,
            paddingVertical: 3,
            borderRadius: radii.sm,
            backgroundColor: colors.neutralSurface,
          }}
        >
          <TriangleAlert size={11} color={colors.textMuted} />
          <Text style={{ fontSize: typeScale.caption, color: colors.textMuted }}>
            {report.status}
          </Text>
        </View>
      ) : null}
    </PressableBox>
  );
}

function ReportFollowUp({ onAsk }: { onAsk: (question: string) => void }) {
  const colors = useThemeColors();
  const [question, setQuestion] = useState('');
  const canSend = question.trim().length > 0;
  const send = () => {
    if (!canSend) return;
    onAsk(question.trim());
    setQuestion('');
  };
  return (
    <SafeAreaView
      edges={['bottom']}
      style={{
        backgroundColor: colors.background,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <View
        testID="research-report-follow-up"
        style={{
          ...contentColumn('reading'),
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
        }}
      >
        <View style={{ flex: 1 }}>
          <Input
            testID="research-report-follow-up-input"
            accessibilityLabel="Ask a follow-up about this report"
            placeholder="Ask a follow-up about this report"
            value={question}
            onChangeText={setQuestion}
            returnKeyType="send"
            onSubmitEditing={send}
          />
        </View>
        <PressableBox
          testID="research-report-follow-up-send"
          accessibilityRole="button"
          accessibilityLabel="Ask"
          accessibilityHint="Opens the report's chat with your question and the report in the message box"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={send}
          style={{
            width: FULL_SCREEN_TOUCH_TARGET,
            height: FULL_SCREEN_TOUCH_TARGET,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ArrowUp size={20} color={canSend ? colors.textPrimary : colors.textMuted} />
        </PressableBox>
      </View>
    </SafeAreaView>
  );
}

function ReportDetail({ report, onBack }: { report: MobileResearchReport; onBack: () => void }) {
  const colors = useThemeColors();
  const router = useRouter();
  const markdown = useMemo(() => researchReportToMarkdown(report), [report]);
  const conversationId = report.conversationId;
  const askFollowUp = useCallback(
    (question: string) => {
      if (!conversationId) return;
      prefillComposer(conversationId, researchReportFollowUpPrompt(report, question));
      router.push({ pathname: '/(app)/chat/[id]' as const, params: { id: conversationId } });
    },
    [conversationId, report, router],
  );
  const sections = useMemo(() => extractReportSections(report.content), [report.content]);
  const sources = useMemo<ToolSearchResult[]>(
    () =>
      report.citations.map((citation) => ({
        url: citation.url,
        title: citation.title || citation.url,
        ...(citation.snippet ? { snippet: citation.snippet } : {}),
        ...(citation.publishedDate ? { publishedDate: citation.publishedDate } : {}),
      })),
    [report.citations],
  );
  const retrievedOn = useMemo(() => {
    const times = report.citations
      .map((citation) => Date.parse(citation.accessedAt))
      .filter((time) => Number.isFinite(time));
    return times.length > 0
      ? new Date(Math.max(...times)).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : null;
  }, [report.citations]);
  const [reporting, setReporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const title = researchReportLabel(report);
  const libraryOwnerId = captureCloudAccountEpoch()?.ownerId ?? null;
  const saveToLibrary = useCallback(
    async (ownerId: string) => {
      try {
        await saveArtifactToLibrary({
          id: `research-report:${report.id}`,
          title,
          kind: 'research',
          content: markdown,
          ageLabel: '',
          sourceLabel: '',
          accentColor: colors.teal,
          previewLines: [],
          provenance: { scope: 'cloud', ownerId },
        });
        Alert.alert('Saved to Library', `“${title}” is in your Library.`);
      } catch {
        Alert.alert('Could not save to Library', 'Try again.');
      }
    },
    [colors.teal, markdown, report.id, title],
  );
  const hasContent = report.content.trim().length > 0;
  const actions: ScreenHeaderAction[] = [
    ...(hasContent
      ? [
          { text: 'Download', onPress: () => setExportOpen(true) },
          {
            text: 'Share',
            onPress: () => void Share.share({ title, message: markdown }),
          },
        ]
      : []),
    ...(hasContent && libraryOwnerId
      ? [{ text: 'Save to Library', onPress: () => void saveToLibrary(libraryOwnerId) }]
      : []),
    { text: REPORT_THIS_REPORT, onPress: () => setReporting(true) },
  ];
  const scrollRef = useRef<ScrollView>(null);
  const contentTop = useRef(0);
  const headingTops = useRef(new Map<string, number>());
  const handleHeadingLayout = useCallback((sectionId: string, y: number) => {
    headingTops.current.set(sectionId, y);
  }, []);
  const jumpToSection = useCallback((sectionId: string) => {
    const top = headingTops.current.get(sectionId);
    if (top === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, contentTop.current + top - 8), animated: true });
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScreenHeader title={title} onBack={onBack} actions={actions} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={keyboardAvoidingBehavior('screen')}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{
            ...contentColumn('reading'),
            paddingHorizontal: 16,
            paddingBottom: 32,
            gap: 12,
          }}
          keyboardShouldPersistTaps="handled"
          testID="research-report-detail"
        >
          {report.summary ? (
            <Text
              testID="research-report-summary"
              style={{ fontSize: typeScale.subhead, lineHeight: 21, color: colors.textSecondary }}
            >
              {renderInlineMarkdown(report.summary, 'report-summary', colors, sources)}
            </Text>
          ) : null}

          {report.error ? (
            <View
              style={{
                flexDirection: 'row',
                gap: 8,
                padding: 10,
                borderRadius: radii.md,
                borderWidth: 1,
                borderColor: colors.dangerBorder,
                backgroundColor: colors.dangerSurface,
              }}
            >
              <AlertCircle size={14} color={colors.agentError} />
              <Text style={{ flex: 1, fontSize: typeScale.caption, color: colors.textSecondary }}>
                {report.error}
              </Text>
            </View>
          ) : null}

          {report.keyFindings.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Text
                style={{ fontSize: typeScale.caption, fontWeight: '600', color: colors.textMuted }}
              >
                Key findings
              </Text>
              {report.keyFindings.map((finding, index) => (
                <Text
                  key={`${index}-${finding.slice(0, 16)}`}
                  style={{
                    fontSize: typeScale.footnote,
                    lineHeight: 20,
                    color: colors.textPrimary,
                  }}
                >
                  {'• '}
                  {renderInlineMarkdown(finding, `report-finding-${index}`, colors, sources)}
                </Text>
              ))}
            </View>
          ) : null}

          {sections.length >= 3 ? (
            <View
              style={{
                gap: 2,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radii.md,
                padding: 10,
              }}
              testID="research-report-detail-sections"
            >
              <Text
                style={{ fontSize: typeScale.caption, fontWeight: '600', color: colors.textMuted }}
              >
                {`Sections · ${sections.length}`}
              </Text>
              {sections.map((section) => (
                <PressableBox
                  key={section.id}
                  onPress={() => jumpToSection(section.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Go to ${section.text}`}
                  hitSlop={4}
                  style={{
                    minHeight: 32,
                    justifyContent: 'center',
                    paddingLeft: Math.max(0, section.level - (sections[0]?.level ?? 1)) * 12,
                  }}
                >
                  <Text
                    style={{
                      fontSize: typeScale.caption,
                      lineHeight: 19,
                      color: colors.textSecondary,
                    }}
                  >
                    {section.text}
                  </Text>
                </PressableBox>
              ))}
            </View>
          ) : null}

          <View
            onLayout={(event) => {
              contentTop.current = event.nativeEvent.layout.y;
            }}
          >
            {renderMarkdownContent(report.content, colors, {
              citations: sources,
              onHeadingLayout: handleHeadingLayout,
            })}
          </View>

          <ResearchSourcesAppendix sources={sources} />
          {retrievedOn ? (
            <Text
              style={{ fontSize: typeScale.caption, color: colors.textMuted }}
              testID="research-report-sources-retrieved"
            >
              {`Sources retrieved ${retrievedOn}`}
            </Text>
          ) : null}
        </ScrollView>
        {conversationId ? <ReportFollowUp onAsk={askFollowUp} /> : null}
      </KeyboardAvoidingView>
      <ArtifactExportSheet
        artifact={{ type: 'research', title }}
        content={markdown}
        visible={exportOpen}
        onClose={() => setExportOpen(false)}
      />
      {reporting ? (
        <ReportSheet
          visible
          onClose={() => setReporting(false)}
          title={REPORT_THIS_REPORT}
          target={researchReportTarget(report)}
        />
      ) : null}
    </SafeAreaView>
  );
}

export function ReportsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const appMode = useChatAppModeStore((s) => s.appMode);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const [reports, setReports] = useState<MobileResearchReport[]>([]);
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [openReport, setOpenReport] = useState<MobileResearchReport | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const listGenerationRef = useRef(0);

  const signedInCloud = appMode === 'cloud' && isClerkSignedIn;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!signedInCloud) return;
      setError(null);
      try {
        const loaded = await fetchResearchReports({ ...(signal ? { signal } : {}) });
        if (signal?.aborted) return;
        listGenerationRef.current += 1;
        setReports(loaded.reports);
        setNextCursor(loaded.nextCursor);
        setLoadingMore(false);
        setMoreFailed(false);
        setState('loaded');
      } catch (loadError) {
        if (signal?.aborted) return;
        setError('Could not load reports. Check your connection and try again.');
        setState('error');
      }
    },
    [signedInCloud],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!signedInCloud || !nextCursor || loadingMore) return;
    const generation = listGenerationRef.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const older = await fetchResearchReports({ cursor: nextCursor });
      if (generation !== listGenerationRef.current) return;
      setReports((current) => {
        const known = new Set(current.map((report) => report.id));
        return [...current, ...older.reports.filter((report) => !known.has(report.id))];
      });
      setNextCursor(older.nextCursor);
    } catch {
      if (generation === listGenerationRef.current) setMoreFailed(true);
    } finally {
      if (generation === listGenerationRef.current) setLoadingMore(false);
    }
  }, [loadingMore, nextCursor, signedInCloud]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/chats');
  }, [router]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (!FEATURES.research) {
    return <FeatureUnavailable feature="Deep research" />;
  }

  if (!signedInCloud) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
        <ScreenHeader title="Reports" onBack={handleBack} />
        <View
          testID="research-reports-signed-out"
          style={{ ...contentColumn('reading'), paddingHorizontal: 16, gap: 6 }}
        >
          <Text
            style={{ fontSize: typeScale.subhead, fontWeight: '600', color: colors.textPrimary }}
          >
            Sign in to read your reports
          </Text>
          <Text style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}>
            Research reports are saved to your Managed Cloud account.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (openReport) {
    return <ReportDetail report={openReport} onBack={() => setOpenReport(null)} />;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScreenHeader title="Reports" onBack={handleBack} />
      {state === 'loading' ? (
        <View
          testID="research-reports-loading"
          style={{ ...contentColumn('reading'), paddingHorizontal: 16, gap: 10 }}
        >
          <Skeleton height={64} borderRadius={radii.lg} />
          <Skeleton height={64} borderRadius={radii.lg} />
          <Skeleton height={64} borderRadius={radii.lg} />
        </View>
      ) : state === 'error' ? (
        <View
          testID="research-reports-error"
          style={{
            ...contentColumn('reading'),
            paddingHorizontal: 16,
            gap: 12,
            alignItems: 'flex-start',
          }}
        >
          <Text style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}>
            {error ?? 'Could not load reports.'}
          </Text>
          <Button
            title="Try again"
            size="sm"
            onPress={() => void load()}
            accessibilityLabel="Try loading reports again"
          />
        </View>
      ) : reports.length === 0 ? (
        <View
          testID="research-reports-empty"
          style={{ ...contentColumn('reading'), paddingHorizontal: 16, gap: 6 }}
        >
          <Text
            style={{ fontSize: typeScale.subhead, fontWeight: '600', color: colors.textPrimary }}
          >
            No reports yet
          </Text>
          <Text style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}>
            Turn on Research in the composer and ask. Reports appear here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(report) => report.id}
          contentContainerStyle={{
            ...contentColumn('reading'),
            paddingHorizontal: 16,
            paddingBottom: 24,
            gap: 8,
          }}
          renderItem={({ item }) => <ReportRow report={item} onOpen={() => setOpenReport(item)} />}
          onEndReached={() => {
            if (!moreFailed) void loadMore();
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            moreFailed ? (
              <View style={{ gap: 8, alignItems: 'flex-start', paddingVertical: 8 }}>
                <Text style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}>
                  Could not load older reports.
                </Text>
                <Button
                  title="Try again"
                  size="sm"
                  onPress={() => void loadMore()}
                  accessibilityLabel="Try loading older reports again"
                />
              </View>
            ) : loadingMore ? (
              <View style={{ paddingVertical: 12 }}>
                <Skeleton height={64} borderRadius={radii.lg} />
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={colors.textMuted}
            />
          }
        />
      )}
    </SafeAreaView>
  );
}
