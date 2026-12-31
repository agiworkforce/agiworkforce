import { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, RefreshControl } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AlertCircle, Brain } from 'lucide-react-native';
import { ScreenHeader } from '@/src/shared/components/cloud-screen';

import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { CloudAccountRequired, CloudSyncBlockedBanner } from '@/src/features/settings/Common';
import {
  bucketManagedCloudReflectActivity,
  isWeeklyReflectActivity,
} from '@agiworkforce/cloud-contracts';
import { getDeviceTimeZone } from '@/src/platform/deviceTimeZone';
import {
  REFLECT_RANGES,
  ReflectMemoryRequiredError,
  fetchReflectRecap,
  type ReflectRange,
  type ReflectRecap,
} from '@/src/features/reflect';
import { translatePlural } from '@/src/i18n/plural';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { formatDaysAgo } from '@agiworkforce/utils/format';

type ReflectRecapOngoingWork = NonNullable<ReflectRecap['ongoingWork']>[number];
type ReflectInsightDimension = ReflectRecap['insights'][number]['dimension'];

const INSIGHT_DIMENSION_LABELS: Record<ReflectInsightDimension, string> = {
  delegation: 'Delegation',
  description: 'Description',
  discernment: 'Discernment',
  diligence: 'Diligence',
};

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; recap: ReflectRecap }
  | { kind: 'memory-off' }
  | { kind: 'error'; message: string };

function describeOngoingWork(item: ReflectRecapOngoingWork): string {
  const span = item.spanDays > 1 ? `Active over ${item.spanDays} days` : 'Active on one day';
  const followUps = translatePlural('settings', 'counts.followUps', item.followUps, {
    one: '{{count}} follow-up',
    other: '{{count}} follow-ups',
  });
  return [item.projectName, span, followUps, `last active ${formatDaysAgo(item.lastActiveAt)}`]
    .filter(Boolean)
    .join(' · ');
}

function formatDate(dateKey: string | null, year?: 'numeric'): string {
  if (!dateKey) return ', ';
  const date = new Date(`${dateKey}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return dateKey;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year });
}

function formatHour(hour: number | null): string {
  if (hour === null) return ', ';
  return new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' });
}

export default function ReflectScreen() {
  const router = useRouter();
  const { colors: c, statusBarStyle } = useTheme();
  const isClerkLoaded = useAuthStore((state) => state.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const appMode = useChatAppModeStore((state) => state.appMode);
  const setAppMode = useChatAppModeStore((state) => state.setAppMode);

  const [range, setRange] = useState<ReflectRange>('30d');
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);

  const latestRequest = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      const requestId = ++latestRequest.current;
      const isCurrent = () => requestId === latestRequest.current && !signal?.aborted;
      try {
        const recap = await fetchReflectRecap(range, signal);
        if (!isCurrent()) return false;
        setState({ kind: 'ready', recap });
      } catch (error) {
        if (!isCurrent()) return false;
        if (error instanceof ReflectMemoryRequiredError) {
          setState({ kind: 'memory-off' });
          return true;
        }
        setState({
          kind: 'error',
          message: "Couldn't load Reflect. Check your connection and try again.",
        });
      }
      return true;
    },
    [range],
  );

  useEffect(() => {
    if (!isClerkSignedIn || appMode !== 'cloud') return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setRefreshing(false);
    setState({ kind: 'loading' });
    void load(controller.signal);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
      latestRequest.current += 1;
    };
  }, [appMode, isClerkSignedIn, load]);

  const reload = useCallback(() => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    return load(controller.signal);
  }, [load]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(app)/settings' as Parameters<typeof router.replace>[0]);
  }, [router]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    if (await reload()) setRefreshing(false);
  }, [reload]);

  const header = <ScreenHeader title="Reflect" onBack={handleBack} />;

  if (!isClerkLoaded || !isClerkSignedIn) {
    return (
      <SafeAreaView className="flex-1" style={{ backgroundColor: c.surfaceBase }}>
        <StatusBar style={statusBarStyle} />
        {header}
        <View className="flex-1 px-4">
          <CloudAccountRequired
            isLoading={!isClerkLoaded}
            onSignIn={() => router.push(beginCloudPostAuthIntent('cloud-reflect'))}
          />
        </View>
      </SafeAreaView>
    );
  }

  const recap = state.kind === 'ready' ? state.recap : null;
  const activity = recap
    ? bucketManagedCloudReflectActivity(recap, getDeviceTimeZone() ?? 'UTC')
    : [];
  const maxBucketCount = Math.max(1, ...activity.map((bucket) => bucket.conversationCount));
  const weekly = isWeeklyReflectActivity(activity);
  const firstDate = activity[0]?.startDate ?? null;
  const lastDate = activity[activity.length - 1]?.endDate ?? null;
  const chartYear = firstDate?.slice(0, 4) === lastDate?.slice(0, 4) ? undefined : 'numeric';

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: c.surfaceBase }}>
      <StatusBar style={statusBarStyle} />
      {header}

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ ...contentColumn('reading'), paddingTop: 6, paddingBottom: 44 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={c.teal} />
        }
      >
        {appMode !== 'cloud' ? (
          <View style={{ marginBottom: 12 }}>
            <CloudSyncBlockedBanner onSwitchToCloud={() => setAppMode('cloud')} />
          </View>
        ) : null}

        <Text
          style={{
            color: c.textSecondary,
            fontSize: typeScale.footnote,
            lineHeight: 18,
            marginBottom: 14,
          }}
        >
          How you use AGI.
        </Text>

        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 16 }}>
          {REFLECT_RANGES.map((option) => {
            const selected = option.value === range;
            return (
              <Pressable
                hitSlop={{ top: 5, bottom: 5 }}
                key={option.value}
                onPress={() => setRange(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Show the past ${option.label}`}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 34,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: selected ? c.teal : c.border,
                  backgroundColor: selected ? c.teal : pressed ? c.surfaceHover : c.transparent,
                })}
              >
                <Text
                  style={{
                    fontSize: typeScale.caption,
                    fontWeight: '600',
                    color: selected ? c.accentText : c.textSecondary,
                  }}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {state.kind === 'loading' && appMode === 'cloud' && (
          <Text
            style={{ color: c.textSecondary, fontSize: typeScale.footnote, paddingVertical: 24 }}
          >
            Building your recap…
          </Text>
        )}

        {state.kind === 'memory-off' && (
          <Card>
            <View className="items-center py-8 gap-3">
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 14,
                  backgroundColor: c.accentSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Brain size={26} color={c.teal} strokeWidth={1.5} />
              </View>
              <Text
                style={{ fontSize: typeScale.headline, fontWeight: '600', color: c.textPrimary }}
              >
                Memory is off
              </Text>
              <Text
                style={{
                  fontSize: typeScale.footnote,
                  color: c.textSecondary,
                  textAlign: 'center',
                  lineHeight: 18,
                  maxWidth: 300,
                }}
              >
                Turn on memory to see your patterns here.
              </Text>
              <Pressable
                onPress={() =>
                  router.push('/(app)/settings/memory' as Parameters<typeof router.push>[0])
                }
                accessibilityRole="button"
                accessibilityLabel="Open memory settings"
              >
                <Text style={{ color: c.teal, fontSize: typeScale.footnote, fontWeight: '600' }}>
                  Open memory settings
                </Text>
              </Pressable>
            </View>
          </Card>
        )}

        {state.kind === 'error' && (
          <View
            style={{
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.warningBorder,
              backgroundColor: c.warningSurface,
              padding: 14,
            }}
            accessible
            accessibilityLabel={`Reflect could not load. ${state.message}`}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <AlertCircle size={14} color={c.agentWarning} />
              <Text
                style={{ color: c.agentWarning, fontSize: typeScale.footnote, fontWeight: '600' }}
              >
                Reflect could not load
              </Text>
            </View>
            <Text style={{ color: c.textSecondary, fontSize: typeScale.caption, lineHeight: 17 }}>
              {state.message}
            </Text>
            <Pressable
              onPress={() => void reload()}
              accessibilityRole="button"
              accessibilityLabel="Retry loading Reflect"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
            >
              <Text style={{ color: c.teal, fontSize: typeScale.footnote, fontWeight: '600' }}>
                Retry
              </Text>
            </Pressable>
          </View>
        )}

        {recap && (
          <>
            <Card>
              <View style={{ padding: 16, gap: 6 }}>
                <Text
                  style={{
                    fontSize: typeScale.caption,
                    fontWeight: '600',
                    color: c.textMuted,
                  }}
                >
                  {recap.period.label}
                </Text>
                <Text
                  style={{ fontSize: typeScale.title3, fontWeight: '700', color: c.textPrimary }}
                >
                  {recap.summary.headline}
                </Text>
                <Text
                  style={{ fontSize: typeScale.footnote, lineHeight: 19, color: c.textSecondary }}
                >
                  {recap.summary.body}
                </Text>
              </View>
            </Card>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {[
                { label: 'Conversations', value: String(recap.stats.totalConversations) },
                { label: 'Active days', value: String(recap.stats.activeDays) },
                { label: 'Most active day', value: formatDate(recap.stats.mostActiveDay) },
                { label: 'Peak start time', value: formatHour(recap.stats.peakHour) },
              ].map((stat) => (
                <View
                  key={stat.label}
                  style={{
                    flexGrow: 1,
                    flexBasis: '46%',
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surfaceElevated,
                    padding: 12,
                  }}
                >
                  <Text
                    style={{ fontSize: typeScale.title3, fontWeight: '700', color: c.textPrimary }}
                  >
                    {stat.value}
                  </Text>
                  <Text style={{ fontSize: typeScale.caption, color: c.textMuted, marginTop: 2 }}>
                    {stat.label}
                  </Text>
                </View>
              ))}
            </View>

            {recap.dailyActivity.length > 0 && (
              <View style={{ marginTop: 18 }}>
                <Text
                  style={{
                    fontSize: typeScale.body,
                    fontWeight: '600',
                    color: c.textPrimary,
                    marginBottom: 8,
                  }}
                >
                  Activity
                </Text>
                <View
                  accessible
                  accessibilityLabel={`Conversation activity across ${recap.dailyActivity.length} active ${recap.dailyActivity.length === 1 ? 'day' : 'days'}${weekly ? ', one bar per week' : ''}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    gap: 2,
                    height: 72,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surfaceElevated,
                    paddingHorizontal: 10,
                    paddingVertical: 10,
                  }}
                >
                  {activity.map((bucket) => (
                    <View
                      key={bucket.startDate}
                      style={
                        bucket.conversationCount === 0
                          ? { flex: 1, height: 0 }
                          : {
                              flex: 1,
                              minHeight: 3,
                              height: `${Math.max(6, (bucket.conversationCount / maxBucketCount) * 100)}%`,
                              borderRadius: 2,
                              backgroundColor: c.teal,
                            }
                      }
                    />
                  ))}
                </View>
                <View
                  style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}
                >
                  <Text style={{ fontSize: typeScale.caption, color: c.textMuted }}>
                    {formatDate(firstDate, chartYear)}
                  </Text>
                  {weekly && (
                    <Text style={{ fontSize: typeScale.caption, color: c.textMuted }}>
                      Chats per week
                    </Text>
                  )}
                  <Text style={{ fontSize: typeScale.caption, color: c.textMuted }}>
                    {formatDate(lastDate, chartYear)}
                  </Text>
                </View>
              </View>
            )}

            {recap.topics.length > 0 && (
              <View style={{ marginTop: 18 }}>
                <Text
                  style={{
                    fontSize: typeScale.body,
                    fontWeight: '600',
                    color: c.textPrimary,
                    marginBottom: 8,
                  }}
                >
                  What you worked on
                </Text>
                {recap.topics.map((topic) => (
                  <Card key={topic.id}>
                    <View style={{ padding: 14, gap: 6 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <Text
                          style={{
                            flex: 1,
                            fontSize: typeScale.subhead,
                            fontWeight: '600',
                            color: c.textPrimary,
                          }}
                        >
                          {topic.label}
                        </Text>
                        <Text
                          style={{ fontSize: typeScale.footnote, fontWeight: '700', color: c.teal }}
                        >
                          {topic.percentage}%
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: typeScale.caption,
                          lineHeight: 17,
                          color: c.textSecondary,
                        }}
                      >
                        {topic.description}
                      </Text>
                      <View
                        style={{
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: c.progressTrack,
                          overflow: 'hidden',
                        }}
                      >
                        <View
                          style={{
                            width: `${topic.percentage}%`,
                            height: '100%',
                            backgroundColor: c.teal,
                          }}
                        />
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            )}

            {recap.ongoingWork && recap.ongoingWork.length > 0 && (
              <View style={{ marginTop: 18 }}>
                <Text
                  style={{
                    fontSize: typeScale.body,
                    fontWeight: '600',
                    color: c.textPrimary,
                    marginBottom: 8,
                  }}
                >
                  Work in progress
                </Text>
                {recap.ongoingWork.map((item) => (
                  <Pressable
                    key={item.conversationId}
                    onPress={() =>
                      router.push(
                        `/(app)/chat/${item.conversationId}` as Parameters<typeof router.push>[0],
                      )
                    }
                    accessibilityRole="link"
                    accessibilityLabel={`Open ${item.title}`}
                  >
                    <Card>
                      <View style={{ padding: 14, gap: 4 }}>
                        <Text
                          style={{
                            fontSize: typeScale.subhead,
                            fontWeight: '600',
                            color: c.textPrimary,
                          }}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={{
                            fontSize: typeScale.caption,
                            lineHeight: 17,
                            color: c.textSecondary,
                          }}
                        >
                          {describeOngoingWork(item)}
                        </Text>
                      </View>
                    </Card>
                  </Pressable>
                ))}
              </View>
            )}

            {recap.insights.length > 0 && (
              <View style={{ marginTop: 18 }}>
                <Text style={{ fontSize: typeScale.body, fontWeight: '600', color: c.textPrimary }}>
                  Expanding your skills
                </Text>
                <Text
                  style={{
                    fontSize: typeScale.caption,
                    color: c.textMuted,
                    marginTop: 2,
                    marginBottom: 8,
                  }}
                >
                  Observations and optional next steps, not a performance score.
                </Text>
                {recap.insights.map((insight) => (
                  <Card key={insight.dimension}>
                    <View style={{ padding: 14, gap: 6 }}>
                      <Text
                        style={{
                          fontSize: typeScale.caption,
                          fontWeight: '600',
                          color: c.textMuted,
                        }}
                      >
                        {INSIGHT_DIMENSION_LABELS[insight.dimension]}
                      </Text>
                      <Text
                        style={{
                          fontSize: typeScale.subhead,
                          fontWeight: '600',
                          color: c.textPrimary,
                        }}
                      >
                        {insight.title}
                      </Text>
                      <Text
                        style={{
                          fontSize: typeScale.caption,
                          lineHeight: 17,
                          color: c.textSecondary,
                        }}
                      >
                        {insight.observation}
                      </Text>
                      <Text
                        style={{
                          fontSize: typeScale.caption,
                          lineHeight: 17,
                          color: c.textPrimary,
                        }}
                      >
                        {insight.nextStep}
                      </Text>
                    </View>
                  </Card>
                ))}
              </View>
            )}

            {recap.sampled && (
              <Text
                style={{
                  fontSize: typeScale.caption,
                  lineHeight: 16,
                  color: c.textMuted,
                  marginTop: 14,
                }}
              >
                Based on your {recap.sampledConversationCount} most recent chats. The total is
                exact.
              </Text>
            )}
          </>
        )}

        <Text
          style={{ fontSize: typeScale.caption, lineHeight: 16, color: c.textMuted, marginTop: 18 }}
        >
          Topics come from chat titles and your first few messages, worked out on our servers, never
          by an AI model. Leaves out temporary chats and tasks.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
