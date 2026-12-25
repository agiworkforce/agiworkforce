import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, RefreshControl, Alert, ScrollView } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HelpArticleLink } from '@/src/features/support/HelpArticleLink';
import { useRouter } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ArrowLeft, Plus, Calendar, Clock, ListFilter } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  CloudSchedulesGate,
  ScheduleCard,
  QuickSchedule,
  SCHEDULE_TEMPLATES,
  useScheduleStore,
  scheduledTasksLockedTitle,
  type ScheduleTemplate,
} from '@/src/features/schedules';
import { useSettingsStore } from '@/stores/settingsStore';
import { useThemeColors, motion } from '@/src/ui/theme';
import { typeScale, HEADER_TEXT_SCALE_LIMIT } from '@/src/ui/theme/tokens';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { FeatureUnavailable } from '@/src/shared/components/FeatureUnavailable';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { useTierStore } from '@/src/features/billing/store';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import { getPlanMaxScheduledTasks } from '@agiworkforce/types';
import {
  matchesScheduleFilter,
  sortSchedules,
  type ScheduleSort,
  type ScheduleStatusFilter,
} from '@/src/features/schedules/sort';
import { MOBILE_SCHEDULES_EMPTY_NOTE } from '@/src/features/schedules/policy';
import { confirmScheduleDeletion } from '@/src/features/schedules/deleteConfirmation';
import { contentColumn } from '@/src/shared/layout/contentColumn';

const SCHEDULE_FILTERS: readonly { key: ScheduleStatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'paused', label: 'Paused' },
  { key: 'completed', label: 'Completed' },
];

const LOCKED_TITLE = scheduledTasksLockedTitle(NATIVE_PURCHASES_AVAILABLE);

export default function SchedulesScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const setAppMode = useChatAppModeStore((s) => s.setAppMode);
  const cloudUnlocked = useWaitlistStore((s) => s.cloudUnlocked);
  const tier = useTierStore((s) => s.tier);
  const isCloudMode = appMode === 'cloud';
  const scheduledTaskLimit = getPlanMaxScheduledTasks(tier);
  const canCreateSchedule = scheduledTaskLimit === null || scheduledTaskLimit > 0;

  const {
    schedules,
    loading,
    loadFailed,
    error,
    fetchSchedules,
    toggleSchedule,
    deleteSchedule,
    clearError,
  } = useScheduleStore();

  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<ScheduleStatusFilter>('all');
  const [sort, setSort] = useState<ScheduleSort>('next-run');
  const [sortOpen, setSortOpen] = useState(false);

  const visibleSchedules = useMemo(
    () =>
      sortSchedules(
        schedules.filter((schedule) => matchesScheduleFilter(schedule, filter)),
        sort,
      ),
    [filter, schedules, sort],
  );

  useEffect(() => {
    if (FEATURES.schedules && isCloudMode && cloudUnlocked) void fetchSchedules();
  }, [cloudUnlocked, fetchSchedules, isCloudMode]);

  const handleRefresh = useCallback(async () => {
    if (!FEATURES.schedules || !isCloudMode || !cloudUnlocked) return;
    setRefreshing(true);
    try {
      await fetchSchedules();
    } finally {
      setRefreshing(false);
    }
  }, [cloudUnlocked, fetchSchedules, isCloudMode]);

  const openCreate = useCallback(
    (templateId?: ScheduleTemplate['id']) => {
      if (!canCreateSchedule) {
        if (NATIVE_PURCHASES_AVAILABLE) {
          router.push('/(app)/settings/cloud-billing' as Parameters<typeof router.push>[0]);
        }
        return;
      }
      if (hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      if (templateId) {
        router.push({
          pathname: '/(app)/schedules/create' as const,
          params: { template: templateId },
        });
        return;
      }
      router.push({ pathname: '/(app)/schedules/create' as const });
    },
    [canCreateSchedule, hapticsEnabled, router],
  );

  const handleCreate = useCallback(() => {
    openCreate();
  }, [openCreate]);

  const handleUseTemplate = useCallback(
    (templateId: ScheduleTemplate['id']) => {
      openCreate(templateId);
    },
    [openCreate],
  );

  const handleOpenRuns = useCallback(() => {
    router.push('/(app)/schedules/runs' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)' as Parameters<typeof router.replace>[0]);
  }, [router]);

  const handleActivateCloud = useCallback(() => {
    if (!cloudUnlocked) {
      router.push(beginCloudPostAuthIntent('cloud-schedules'));
      return;
    }
    setAppMode('cloud');
  }, [cloudUnlocked, router, setAppMode]);

  const handlePress = useCallback(
    (id: string) => {
      router.push({ pathname: '/(app)/schedules/create' as const, params: { id } });
    },
    [router],
  );

  const handleToggle = useCallback(
    (id: string) => {
      const schedule = schedules.find((item) => item.id === id);
      if (schedule && !schedule.isActive && !canCreateSchedule) {
        if (NATIVE_PURCHASES_AVAILABLE) {
          router.push('/(app)/settings/cloud-billing' as Parameters<typeof router.push>[0]);
        } else {
          Alert.alert(LOCKED_TITLE);
        }
        return;
      }
      toggleSchedule(id);
    },
    [canCreateSchedule, router, schedules, toggleSchedule],
  );

  const handleDelete = useCallback(
    (id: string) => {
      const schedule = schedules.find((s) => s.id === id);
      confirmScheduleDeletion(schedule?.name, () => {
        void deleteSchedule(id);
      });
    },
    [schedules, deleteSchedule],
  );

  if (!FEATURES.schedules) return <FeatureUnavailable feature="Scheduled tasks" />;
  if (!isCloudMode || !cloudUnlocked) {
    return (
      <CloudSchedulesGate
        signedIn={cloudUnlocked}
        onBack={handleBack}
        onContinue={handleActivateCloud}
      />
    );
  }

  if (loading && schedules.length === 0) {
    return (
      <SafeAreaView className="flex-1" style={{ backgroundColor: colors.surfaceBase }}>
        <Header
          onBackPress={handleBack}
          onRunsPress={handleOpenRuns}
          onCreatePress={canCreateSchedule ? handleCreate : undefined}
        />
        <View className="px-4 gap-3 mt-2">
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              className="rounded-xl p-4"
              style={{ backgroundColor: colors.surfaceOverlay }}
            >
              <Skeleton width="60%" height={18} className="mb-3" />
              <Skeleton width="100%" height={14} className="mb-2" />
              <Skeleton width="45%" height={12} className="mb-2" />
              <View className="flex-row gap-2">
                <Skeleton width={70} height={18} borderRadius={9999} />
                <Skeleton width={60} height={18} borderRadius={9999} />
              </View>
            </View>
          ))}
        </View>
      </SafeAreaView>
    );
  }

  if (loadFailed && schedules.length === 0) {
    return (
      <SafeAreaView className="flex-1" style={{ backgroundColor: colors.surfaceBase }}>
        <Header
          onBackPress={handleBack}
          onRunsPress={handleOpenRuns}
          onCreatePress={canCreateSchedule ? handleCreate : undefined}
        />
        <View className="flex-1 items-center justify-center px-8">
          <Text variant="heading" className="text-center">
            Scheduled tasks could not be loaded
          </Text>
          <Text className="mt-2 text-center text-sm leading-5 text-white/50">
            Check your connection and try again.
          </Text>
          <Button
            title="Try Again"
            onPress={() => void fetchSchedules()}
            className="mt-6 min-w-[180px]"
            accessibilityLabel="Retry loading scheduled tasks"
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: colors.surfaceBase }}>
      <Header
        onBackPress={handleBack}
        onRunsPress={handleOpenRuns}
        onCreatePress={canCreateSchedule ? handleCreate : undefined}
        onSortPress={schedules.length > 0 ? () => setSortOpen((open) => !open) : undefined}
        sortOpen={sortOpen}
      />

      {!canCreateSchedule ? (
        NATIVE_PURCHASES_AVAILABLE ? (
          <PressableBox
            onPress={handleCreate}
            className="mx-4 mb-3 rounded-xl border p-3"
            style={{ backgroundColor: colors.warningSurface, borderColor: colors.warningBorder }}
            accessibilityRole="button"
            accessibilityLabel="View plans for scheduled tasks"
          >
            <Text className="text-sm font-medium" style={{ color: colors.agentWarning }}>
              {LOCKED_TITLE}
            </Text>
            <Text className="mt-1 text-sm leading-5 text-white/50">
              Upgrade to run unattended Cloud work. You can still pause or delete tasks.
            </Text>
          </PressableBox>
        ) : (
          <View
            className="mx-4 mb-3 rounded-xl border p-3"
            style={{ backgroundColor: colors.warningSurface, borderColor: colors.warningBorder }}
          >
            <Text className="text-sm font-medium" style={{ color: colors.agentWarning }}>
              {LOCKED_TITLE}
            </Text>
            <Text className="mt-1 text-sm leading-5 text-white/50">
              Existing tasks remain visible so you can pause or delete them.
            </Text>
          </View>
        )
      ) : null}

      {error && (
        <View className="mx-4 mb-3 bg-red-500/10 rounded-lg p-3 flex-row items-center justify-between">
          <Text className="text-sm text-red-400 flex-1">{error}</Text>
          <PressableBox onPress={clearError} className="ml-2 p-1">
            <Text className="text-sm text-red-400/70">Dismiss</Text>
          </PressableBox>
        </View>
      )}

      {schedules.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ ...contentColumn('reading'), flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}
        >
          {SCHEDULE_FILTERS.map((item) => {
            const selected = item.key === filter;
            const count = schedules.filter((schedule) =>
              matchesScheduleFilter(schedule, item.key),
            ).length;
            return (
              <PressableBox
                hitSlop={{ top: 5, bottom: 5 }}
                key={item.key}
                onPress={() => setFilter(item.key)}
                accessibilityRole="button"
                accessibilityLabel={`Filter schedules: ${item.label}`}
                accessibilityState={{ selected }}
                style={{
                  height: 34,
                  borderRadius: 17,
                  paddingHorizontal: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  backgroundColor: selected ? colors.teal : colors.surfaceOverlay,
                  borderColor: selected ? colors.teal : colors.border,
                }}
              >
                <Text
                  style={{
                    color: selected ? colors.accentText : colors.textSecondary,
                    fontSize: typeScale.footnote,
                    fontWeight: '600',
                  }}
                >
                  {`${item.label} (${count})`}
                </Text>
              </PressableBox>
            );
          })}
        </ScrollView>
      ) : null}

      {schedules.length > 0 && sortOpen ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
          <Text
            style={{ color: colors.textSecondary, fontSize: typeScale.footnote, fontWeight: '600' }}
          >
            Sort by
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                ['next-run', 'Next run'],
                ['recently-created', 'Recently created'],
              ] as const
            ).map(([key, label]) => (
              <PressableBox
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Sort schedules by ${label}`}
                accessibilityState={{ selected: sort === key }}
                onPress={() => {
                  setSort(key);
                  setSortOpen(false);
                }}
                style={{
                  minHeight: 44,
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  backgroundColor: sort === key ? colors.teal : colors.surfaceOverlay,
                  borderColor: sort === key ? colors.teal : colors.border,
                }}
              >
                <Text style={{ color: sort === key ? colors.white : colors.textSecondary }}>
                  {label}
                </Text>
              </PressableBox>
            ))}
          </View>
        </View>
      ) : null}

      {schedules.length === 0 ? (
        <EmptyState
          onCreatePress={handleCreate}
          onUseTemplate={handleUseTemplate}
          canCreateSchedule={canCreateSchedule}
        />
      ) : visibleSchedules.length === 0 ? (
        <View className="flex-1 items-center px-8 pt-10">
          <Text className="text-center text-sm text-white/50">
            {filter === 'active'
              ? 'No active schedules. Resume one to run it again.'
              : filter === 'completed'
                ? 'No completed schedules.'
                : 'No paused schedules.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={visibleSchedules}
          contentContainerStyle={{
            ...contentColumn('reading'),
            paddingHorizontal: 16,
            paddingBottom: 100,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.teal}
              progressBackgroundColor={colors.surfaceElevated}
            />
          }
          renderItem={({ item }) => (
            <ScheduleCard
              schedule={item}
              onPress={handlePress}
              onToggle={handleToggle}
              onDelete={handleDelete}
            />
          )}
          keyExtractor={(item) => item.id}
          ListFooterComponent={
            <>
              {canCreateSchedule ? <TemplateGallery onUseTemplate={handleUseTemplate} /> : null}
              <HelpArticleLink docId="schedules-and-triggers" label="How schedules work" />
            </>
          }
        />
      )}

      {canCreateSchedule ? (
        <QuickSchedule onCreated={handleRefresh} onDetailedCreate={handleCreate} />
      ) : null}
    </SafeAreaView>
  );
}

function Header({
  onBackPress,
  onRunsPress,
  onCreatePress,
  onSortPress,
  sortOpen = false,
}: {
  onBackPress: () => void;
  onRunsPress: () => void;
  onCreatePress?: () => void;
  onSortPress?: () => void;
  sortOpen?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <View testID="schedules-header" className="flex-row items-center px-3 min-h-12">
      <PressableBox
        onPress={onBackPress}
        className="p-2 rounded-lg active:bg-white/5"
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <ArrowLeft size={20} color={colors.textSecondary} />
      </PressableBox>
      <Text
        variant="subheading"
        accessibilityRole="header"
        maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ flex: 1, textAlign: 'center' }}
      >
        Scheduled
      </Text>
      <PressableBox
        onPress={onRunsPress}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel="Scheduled runs"
        accessibilityRole="button"
      >
        <Clock size={20} color={colors.textSecondary} />
      </PressableBox>
      {onSortPress ? (
        <PressableBox
          onPress={onSortPress}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          accessibilityLabel="Sort schedules"
          accessibilityRole="button"
          accessibilityState={{ expanded: sortOpen }}
        >
          <ListFilter size={20} color={colors.textSecondary} />
        </PressableBox>
      ) : null}
      {onCreatePress ? (
        <PressableBox
          onPress={onCreatePress}
          className="p-2 rounded-lg active:bg-white/5"
          accessibilityLabel="Create schedule"
        >
          <Plus size={20} color={colors.teal} />
        </PressableBox>
      ) : null}
    </View>
  );
}

function EmptyState({
  onCreatePress,
  onUseTemplate,
  canCreateSchedule,
}: {
  onCreatePress: () => void;
  onUseTemplate: (templateId: ScheduleTemplate['id']) => void;
  canCreateSchedule: boolean;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-1">
      <ScrollView
        testID="schedules-empty-scroll"
        className="flex-1"
        contentContainerStyle={{
          ...contentColumn('reading'),
          paddingHorizontal: 24,
          paddingBottom: 24,
        }}
      >
        <Animated.View entering={FadeIn.duration(motion.moved)} className="items-center pt-6">
          <View
            className="w-20 h-20 rounded-xl items-center justify-center mb-5"
            style={{ backgroundColor: `${colors.teal}15` }}
          >
            <Calendar size={36} color={colors.teal} />
          </View>

          <Text variant="heading" className="text-center mb-2">
            {canCreateSchedule ? 'No Schedules' : LOCKED_TITLE}
          </Text>
          <Text className="text-white/50 text-center text-sm leading-5">
            {canCreateSchedule
              ? MOBILE_SCHEDULES_EMPTY_NOTE
              : NATIVE_PURCHASES_AVAILABLE
                ? 'Upgrade to create unattended Cloud tasks. Free Cloud chat remains available.'
                : 'Free Cloud chat remains available.'}
          </Text>
          <View className="mt-2">
            <HelpArticleLink docId="schedules-and-triggers" label="How schedules work" />
          </View>
        </Animated.View>

        {canCreateSchedule ? <TemplateGallery onUseTemplate={onUseTemplate} /> : null}
      </ScrollView>

      {canCreateSchedule || NATIVE_PURCHASES_AVAILABLE ? (
        <View testID="schedules-empty-action" className="px-6 pt-3 pb-2">
          <Button
            title={canCreateSchedule ? 'Create Schedule' : 'View Plans'}
            variant="primary"
            size="lg"
            onPress={onCreatePress}
            className="w-full"
          />
        </View>
      ) : null}
    </View>
  );
}

function TemplateGallery({
  onUseTemplate,
}: {
  onUseTemplate: (templateId: ScheduleTemplate['id']) => void;
}) {
  return (
    <Animated.View entering={FadeIn.delay(80).duration(motion.moved)} className="mt-8">
      <Text variant="subheading">Try a template</Text>
      <Text className="mb-3 mt-1 text-sm leading-5 text-white/45">
        Pick a starting point, then confirm the prompt, time, and model.
      </Text>
      <View className="gap-3">
        {SCHEDULE_TEMPLATES.map((template) => (
          <TemplateCard key={template.id} template={template} onPress={onUseTemplate} />
        ))}
      </View>
    </Animated.View>
  );
}

function TemplateCard({
  template,
  onPress,
}: {
  template: ScheduleTemplate;
  onPress: (templateId: ScheduleTemplate['id']) => void;
}) {
  const colors = useThemeColors();
  return (
    <PressableBox
      onPress={() => onPress(template.id)}
      className="min-h-[76px] flex-row items-center rounded-xl border border-white/20 bg-white/[0.03] px-4 py-3 active:bg-white/[0.06]"
      style={{ borderStyle: 'dashed' }}
      accessibilityRole="button"
      accessibilityLabel={`Use ${template.title} template`}
      accessibilityHint="Opens a new scheduled task with this template filled in"
    >
      <View className="flex-1 pr-3">
        <Text className="font-semibold text-white">{template.title}</Text>
        <Text className="mt-1 text-sm leading-5 text-white/50">{template.description}</Text>
      </View>
      <View
        className="h-8 w-8 items-center justify-center rounded-full"
        style={{ backgroundColor: `${colors.teal}20` }}
      >
        <Plus size={17} color={colors.teal} />
      </View>
    </PressableBox>
  );
}
