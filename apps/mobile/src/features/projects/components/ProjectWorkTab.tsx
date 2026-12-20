import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { useRouter } from 'expo-router';
import { Bot } from 'lucide-react-native';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import { canUseBillingPlanCapability, PRODUCT_NAMES } from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { useTierStore } from '@/src/features/billing/store';
import { createMobileCloudAgentRunClient } from '@/services/streaming';
import { describeCloudRunError } from '@/src/features/tasks/service';
import {
  ALL_CLOUD_RUN_STATES,
  CLOUD_RUN_STATE_LABELS,
  cloudRunStateColor,
  cloudRunTimeLabel,
} from '@/src/features/tasks/runPresentation';
import { contentColumn } from '@/src/shared/layout/contentColumn';

const PROJECT_WORK_PAGE_LIMIT = 50;

interface ProjectWorkTabProps {
  projectId: string;
  projectName: string;
}

interface WorkState {
  runs: CloudAgentRun[];
  status: 'loading' | 'loaded' | 'error';
  error: string | null;
}

export function ProjectWorkTab({ projectId, projectName }: ProjectWorkTabProps) {
  const colors = useThemeColors();
  const router = useRouter();
  const workExcluded = useTierStore(
    (s) => s.lastRefreshedAt !== null && !canUseBillingPlanCapability(s.tier, 'agi_work'),
  );
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<WorkState>({ runs: [], status: 'loading', error: null });

  useEffect(() => {
    if (workExcluded) return;
    const controller = new AbortController();
    setState({ runs: [], status: 'loading', error: null });
    createMobileCloudAgentRunClient()
      .listRuns({
        projectId,
        states: [...ALL_CLOUD_RUN_STATES],
        limit: PROJECT_WORK_PAGE_LIMIT,
        signal: controller.signal,
      })
      .then((page) => {
        if (controller.signal.aborted) return;
        setState({ runs: page.runs, status: 'loaded', error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          runs: [],
          status: 'error',
          error: describeCloudRunError(error, 'Could not load this project’s work'),
        });
      });
    return () => controller.abort();
  }, [projectId, attempt, workExcluded]);

  const handleOpen = useCallback(
    (conversationId: string) => {
      router.push({ pathname: '/(app)/chat/[id]' as const, params: { id: conversationId } });
    },
    [router],
  );

  if (workExcluded) {
    return (
      <View className="items-center justify-center py-16 px-6" style={contentColumn('reading')}>
        <View
          className="w-16 h-16 rounded-2xl items-center justify-center mb-4"
          style={{ backgroundColor: `${colors.textMuted}14` }}
        >
          <Bot size={28} color={colors.textMuted} />
        </View>
        <Text
          className="text-[15px] font-semibold text-center"
          style={{ color: colors.textPrimary }}
          testID="project-work-not-included"
        >
          {`${PRODUCT_NAMES.work} isn’t included in your plan.`}
        </Text>
      </View>
    );
  }

  if (state.status === 'loading') {
    return (
      <View className="items-center justify-center py-16" accessibilityLabel="Loading work">
        <LoadingIndicator size="small" />
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View className="items-center justify-center py-16 px-6" style={contentColumn('reading')}>
        <Text
          className="text-sm text-center leading-[19px] mb-4"
          style={{ color: colors.textSecondary }}
          accessibilityRole="alert"
        >
          {state.error}
        </Text>
        <PressableBox
          onPress={() => setAttempt((value) => value + 1)}
          className="px-5 py-2.5 rounded-xl"
          style={{
            backgroundColor: `${colors.teal}18`,
            borderWidth: 1,
            borderColor: `${colors.teal}35`,
          }}
          accessibilityRole="button"
          accessibilityLabel="Try again"
        >
          <Text className="text-sm font-semibold" style={{ color: colors.teal }}>
            Try again
          </Text>
        </PressableBox>
      </View>
    );
  }

  if (state.runs.length === 0) {
    return (
      <View className="items-center justify-center py-16 px-6" style={contentColumn('reading')}>
        <View
          className="w-16 h-16 rounded-2xl items-center justify-center mb-4"
          style={{ backgroundColor: `${colors.textMuted}14` }}
        >
          <Bot size={28} color={colors.textMuted} />
        </View>
        <Text
          className="text-[15px] font-semibold text-center mb-2"
          style={{ color: colors.textPrimary }}
        >
          No work yet
        </Text>
        <Text
          className="text-sm text-center leading-[19px]"
          style={{ color: colors.textSecondary }}
        >
          {`Switch a chat in ${projectName} to ${PRODUCT_NAMES.work} and its runs will be listed here.`}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{
        ...contentColumn('reading'),
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 40,
      }}
      showsVerticalScrollIndicator={false}
    >
      {state.runs.map((run) => {
        const title = run.conversationTitle?.trim() || 'Untitled run';
        const runState = run.workState ?? run.state;
        const timeLabel = cloudRunTimeLabel(run);
        const conversationId = run.conversationId;
        return (
          <PressableBox
            key={run.id}
            disabled={!conversationId}
            onPress={() => {
              if (conversationId) handleOpen(conversationId);
            }}
            className="flex-row items-center gap-3 px-4 py-3 rounded-xl mb-2 active:opacity-75"
            style={{
              minHeight: 44,
              backgroundColor: colors.surfaceElevated,
              borderWidth: 1,
              borderColor: colors.border,
            }}
            accessibilityRole="button"
            accessibilityLabel={`${title}, ${CLOUD_RUN_STATE_LABELS[runState]}`}
            accessibilityState={{ disabled: !conversationId }}
          >
            <Bot size={16} color={colors.textMuted} />
            <View className="flex-1">
              <Text
                className="text-[14px] font-medium"
                style={{ color: colors.textPrimary }}
                numberOfLines={1}
              >
                {title}
              </Text>
              {timeLabel ? (
                <Text className="text-sm mt-0.5" style={{ color: colors.textMuted }}>
                  {timeLabel}
                </Text>
              ) : null}
            </View>
            <Text className="text-sm" style={{ color: cloudRunStateColor(runState, colors) }}>
              {CLOUD_RUN_STATE_LABELS[runState]}
            </Text>
          </PressableBox>
        );
      })}
    </ScrollView>
  );
}
