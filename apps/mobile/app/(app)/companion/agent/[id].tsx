import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useState } from 'react';
import { View, ScrollView, Alert } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  ArrowLeft,
  Bot,
  Pause,
  Play,
  Square,
  Timer,
  Zap,
  FilePlus,
  FileEdit,
  AlertCircle,
  Terminal,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { HEADER_TEXT_SCALE_LIMIT } from '@/src/features/chat/components/WorkModeSwitch';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Separator } from '@/components/ui/Separator';
import {
  ToolCallLog,
  ProgressBar,
  getTimeElapsed,
  estimateTimeRemaining,
} from '@/src/features/companion/components/AgentDashboard';
import { useAgentStore } from '@/stores/agentStore';
import { getDisplayName } from '@/src/features/model-picker/service';
import { useSettingsStore } from '@/stores/settingsStore';
import { useThemeColors, motion } from '@/src/ui/theme';
import {
  AGENT_COMMAND_NOT_SENT_MESSAGES,
  sendAgentCommand,
  requestAgentRefresh,
} from '@/services/companion';
import { useConnectionStore } from '@/stores/connectionStore';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { FeatureUnavailable } from '@/src/shared/components/FeatureUnavailable';

function AgentStatusIcon({ status }: { status: 'running' | 'completed' | 'failed' | 'waiting' }) {
  const colors = useThemeColors();
  switch (status) {
    case 'running':
      return <LoadingIndicator accessible={false} size={20} />;
    case 'completed':
      return <CheckCircle2 size={20} color={colors.agentSuccess} />;
    case 'failed':
      return <XCircle size={20} color={colors.agentError} />;
    case 'waiting':
      return <Clock size={20} color={colors.agentWarning} />;
    default:
      return <Bot size={20} color={colors.textMuted} />;
  }
}

function getStatusBadgeColor(
  status: 'running' | 'completed' | 'failed' | 'waiting',
): 'blue' | 'green' | 'red' | 'yellow' {
  switch (status) {
    case 'running':
      return 'blue';
    case 'completed':
      return 'green';
    case 'failed':
      return 'red';
    case 'waiting':
      return 'yellow';
    default:
      return 'blue';
  }
}

export default function AgentDetailScreen() {
  const colors = useThemeColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const agent = useAgentStore((s) => s.agents.find((a) => a.id === id));
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const connected = useConnectionStore((s) => s.status === 'connected');
  const [commandError, setCommandError] = useState<string | null>(null);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/companion' as Parameters<typeof router.replace>[0]);
  }, [router]);

  const handleCommand = useCallback(
    async (command: 'pause' | 'resume' | 'cancel') => {
      if (!agent) return;
      if (hapticsEnabled) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      const result = await sendAgentCommand(agent.id, command);
      setCommandError(result === 'sent' ? null : AGENT_COMMAND_NOT_SENT_MESSAGES[result]);
    },
    [agent, hapticsEnabled],
  );

  const handleReconnect = useCallback(() => {
    router.push('/(app)/companion' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleCancelWithConfirm = useCallback(() => {
    if (!agent) return;
    Alert.alert('Cancel Task', `Are you sure you want to cancel "${agent.name}"?`, [
      { text: 'Keep Running', style: 'cancel' },
      {
        text: 'Cancel Task',
        style: 'destructive',
        onPress: () => void handleCommand('cancel'),
      },
    ]);
  }, [agent, handleCommand]);

  const handleRefresh = useCallback(() => {
    requestAgentRefresh();
  }, []);

  if (!FEATURES.companion) return <FeatureUnavailable feature="Remote" reason="coming_soon" />;

  if (!agent) {
    return (
      <SafeAreaView className="flex-1" style={{ backgroundColor: colors.surfaceBase }}>
        <View className="flex-row items-center px-3 min-h-12">
          <PressableBox
            onPress={handleBack}
            className="p-2 rounded-lg active:bg-white/5"
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <ArrowLeft size={20} color={colors.textSecondary} />
          </PressableBox>
          <Text
            variant="subheading"
            className="ml-2 flex-1"
            maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
          >
            Agent Detail
          </Text>
        </View>
        <View className="flex-1 items-center justify-center px-8">
          <Bot size={40} color={colors.textMuted} />
          <Text className="text-white/50 text-center text-sm mt-4">
            This agent is no longer running.
          </Text>
          <PressableBox
            onPress={handleBack}
            className="mt-4 px-5 py-2.5 rounded-xl"
            style={({ pressed }) => ({
              backgroundColor: pressed ? colors.accentBorder : colors.accentSurface,
            })}
            accessibilityRole="button"
          >
            <Text className="text-sm font-medium" style={{ color: colors.teal }}>
              Back to Dashboard
            </Text>
          </PressableBox>
        </View>
      </SafeAreaView>
    );
  }

  const timeElapsed = getTimeElapsed(agent.startedAt);
  const eta =
    agent.status === 'running'
      ? estimateTimeRemaining(
          agent.startedAt,
          agent.progress,
          agent.stepsCompleted,
          agent.totalSteps,
        )
      : null;

  const isControllable = agent.status === 'running' || agent.status === 'waiting';

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: colors.surfaceBase }}>
      <View className="flex-row items-center px-3 min-h-12">
        <PressableBox
          onPress={handleBack}
          className="p-2 rounded-lg active:bg-white/5"
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <ArrowLeft size={20} color={colors.textSecondary} />
        </PressableBox>
        <Text
          variant="subheading"
          className="ml-2 flex-1"
          numberOfLines={1}
          maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
        >
          {agent.name}
        </Text>
        <PressableBox
          onPress={handleRefresh}
          className="p-2 rounded-lg active:bg-white/5"
          accessibilityLabel="Refresh agent status"
          accessibilityRole="button"
        >
          <RefreshCw size={18} color={colors.textSecondary} />
        </PressableBox>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeIn.duration(motion.quick)}>
          <Card variant="elevated" className="mb-4">
            <View className="flex-row items-center gap-3 mb-3">
              <View className="w-10 h-10 rounded-xl bg-white/5 items-center justify-center">
                <AgentStatusIcon status={agent.status} />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-semibold text-white" numberOfLines={1}>
                  {agent.name}
                </Text>
                <Text className="text-sm text-white/40">{getDisplayName(agent.model)}</Text>
              </View>
              <Badge label={agent.status} color={getStatusBadgeColor(agent.status)} />
            </View>

            <Separator className="mb-3" />

            <View className="flex-row items-center gap-4 mb-3">
              <View className="flex-row items-center gap-1.5">
                <Clock size={12} color={colors.textMuted} />
                <Text className="text-sm text-white/50">Elapsed: {timeElapsed}</Text>
              </View>
              {eta && (
                <View className="flex-row items-center gap-1.5">
                  <Timer size={12} color={colors.textMuted} />
                  <Text className="text-sm text-white/50">{eta}</Text>
                </View>
              )}
            </View>

            {(agent.status === 'running' || agent.status === 'waiting') && (
              <View className="mb-3">
                <ProgressBar progress={agent.progress} />
                <View className="flex-row items-center justify-between mt-1.5">
                  {agent.totalSteps != null && agent.stepsCompleted != null ? (
                    <Text className="text-sm text-white/40">
                      Step {agent.stepsCompleted} of {agent.totalSteps}
                    </Text>
                  ) : (
                    <View />
                  )}
                  <Text className="text-sm text-white/40">{agent.progress}%</Text>
                </View>
              </View>
            )}

            {agent.currentAction ? (
              <View className="flex-row items-center gap-1.5 px-2 py-1.5 rounded-lg bg-blue-500/8">
                <Zap size={11} color={colors.agentActive} />
                <Text className="text-sm text-blue-400 flex-1" numberOfLines={2}>
                  {agent.currentAction}
                </Text>
              </View>
            ) : agent.currentStep ? (
              <Text className="text-sm text-white/60" numberOfLines={3}>
                {agent.currentStep}
              </Text>
            ) : null}
          </Card>
        </Animated.View>

        {isControllable && (
          <Animated.View entering={FadeIn.duration(motion.quick).delay(60)} className="mb-4">
            <Text className="text-sm text-white/40 uppercase tracking-wider mb-2">Controls</Text>
            {!connected ? (
              <View
                testID="agent-controls-offline"
                className="mb-3 flex-row items-center gap-3 rounded-xl px-3 py-2.5"
                style={{ backgroundColor: colors.accentSurface }}
              >
                <Text className="flex-1 text-sm" style={{ color: colors.textSecondary }}>
                  Your computer isn’t connected, so you can’t control this agent.
                </Text>
                <PressableBox
                  onPress={handleReconnect}
                  accessibilityRole="button"
                  accessibilityLabel="Reconnect to your computer"
                  className="px-3 py-1.5 rounded-lg"
                >
                  <Text className="text-sm font-medium" style={{ color: colors.teal }}>
                    Reconnect
                  </Text>
                </PressableBox>
              </View>
            ) : null}
            {commandError ? (
              <Text
                accessibilityRole="alert"
                className="mb-3 text-sm"
                style={{ color: colors.agentError }}
              >
                {commandError}
              </Text>
            ) : null}
            <View className="flex-row gap-3" style={{ opacity: connected ? 1 : 0.5 }}>
              {agent.status === 'running' ? (
                <PressableBox
                  onPress={() => void handleCommand('pause')}
                  disabled={!connected}
                  className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl bg-amber-500/10 active:bg-amber-500/20"
                  accessibilityLabel="Pause agent"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !connected }}
                >
                  <Pause size={14} color={colors.agentWarning} />
                  <Text className="text-sm text-amber-400 font-medium">Pause</Text>
                </PressableBox>
              ) : (
                <PressableBox
                  onPress={() => void handleCommand('resume')}
                  disabled={!connected}
                  className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl"
                  style={({ pressed }) => ({
                    backgroundColor: pressed ? colors.accentBorder : colors.accentSurface,
                  })}
                  accessibilityLabel="Resume agent"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !connected }}
                >
                  <Play size={14} color={colors.teal} />
                  <Text className="text-sm font-medium" style={{ color: colors.teal }}>
                    Resume
                  </Text>
                </PressableBox>
              )}
              <PressableBox
                onPress={handleCancelWithConfirm}
                disabled={!connected}
                className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl bg-red-500/10 active:bg-red-500/20"
                accessibilityLabel="Cancel agent"
                accessibilityRole="button"
                accessibilityState={{ disabled: !connected }}
              >
                <Square size={14} color={colors.agentError} />
                <Text className="text-sm text-red-400 font-medium">Cancel</Text>
              </PressableBox>
            </View>
          </Animated.View>
        )}

        {agent.artifacts && agent.artifacts.length > 0 && (
          <Animated.View entering={FadeIn.duration(motion.quick).delay(80)} className="mb-4">
            <Text className="text-sm text-white/40 uppercase tracking-wider mb-2">
              Run Artifacts ({agent.artifacts.length})
            </Text>
            <Card variant="default">
              {agent.artifacts.map((artifact, index) => {
                const isLast = index === agent.artifacts!.length - 1;
                return (
                  <View key={artifact.id}>
                    <View className="flex-row items-start gap-2 py-2">
                      <ArtifactTypeIcon type={artifact.type} />
                      <View className="flex-1">
                        <Text className="text-sm text-white/80" numberOfLines={1}>
                          {artifact.label}
                        </Text>
                        {artifact.detail && (
                          <Text className="text-sm text-white/40 mt-0.5" numberOfLines={2}>
                            {artifact.detail}
                          </Text>
                        )}
                        <Text className="text-sm text-white/30 mt-0.5">
                          {formatArtifactTime(artifact.timestamp)}
                        </Text>
                      </View>
                    </View>
                    {!isLast && <Separator />}
                  </View>
                );
              })}
            </Card>
          </Animated.View>
        )}

        {agent.toolCalls && agent.toolCalls.length > 0 && (
          <Animated.View entering={FadeIn.duration(motion.quick).delay(100)} className="mb-4">
            <Text className="text-sm text-white/40 uppercase tracking-wider mb-2">
              Tool Calls ({agent.toolCalls.length})
            </Text>
            <Card variant="default">
              <ToolCallLog toolCalls={agent.toolCalls} maxVisible={10} />
            </Card>
          </Animated.View>
        )}

        {agent.steps && agent.steps.length > 0 && (
          <Animated.View entering={FadeIn.duration(motion.quick).delay(120)}>
            <Text className="text-sm text-white/40 uppercase tracking-wider mb-2">
              Steps ({agent.steps.length})
            </Text>
            <Card variant="default">
              {agent.steps.map((step, index) => {
                const isLast = index === agent.steps.length - 1;
                return (
                  <View key={step.id}>
                    <View className="flex-row items-start gap-2.5 py-2">
                      <View
                        className="w-2 h-2 rounded-full mt-1.5"
                        style={{
                          backgroundColor:
                            step.status === 'completed'
                              ? colors.agentSuccess
                              : step.status === 'failed'
                                ? colors.agentError
                                : colors.agentActive,
                        }}
                      />
                      <View className="flex-1">
                        <Text className="text-sm text-white/80">{step.message}</Text>
                        {step.detail && (
                          <Text className="text-sm text-white/50 mt-0.5" numberOfLines={2}>
                            {step.detail}
                          </Text>
                        )}
                      </View>
                      <View
                        className="px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor:
                            step.status === 'completed'
                              ? `${colors.agentSuccess}20`
                              : step.status === 'failed'
                                ? `${colors.agentError}20`
                                : `${colors.agentActive}20`,
                        }}
                      >
                        <Text
                          className="text-sm uppercase"
                          style={{
                            color:
                              step.status === 'completed'
                                ? colors.agentSuccess
                                : step.status === 'failed'
                                  ? colors.agentError
                                  : colors.agentActive,
                          }}
                        >
                          {step.status}
                        </Text>
                      </View>
                    </View>
                    {!isLast && <Separator />}
                  </View>
                );
              })}
            </Card>
          </Animated.View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ArtifactTypeIcon({ type }: { type: string }) {
  const colors = useThemeColors();
  switch (type) {
    case 'file_created':
      return (
        <View
          className="w-7 h-7 rounded-lg items-center justify-center"
          style={{ backgroundColor: `${colors.agentSuccess}20` }}
        >
          <FilePlus size={13} color={colors.agentSuccess} />
        </View>
      );
    case 'file_modified':
      return (
        <View
          className="w-7 h-7 rounded-lg items-center justify-center"
          style={{ backgroundColor: `${colors.agentActive}20` }}
        >
          <FileEdit size={13} color={colors.agentActive} />
        </View>
      );
    case 'command_run':
      return (
        <View className="w-7 h-7 rounded-lg items-center justify-center bg-white/5">
          <Terminal size={13} color={colors.textMuted} />
        </View>
      );
    case 'error':
      return (
        <View
          className="w-7 h-7 rounded-lg items-center justify-center"
          style={{ backgroundColor: `${colors.agentError}20` }}
        >
          <AlertCircle size={13} color={colors.agentError} />
        </View>
      );
    default:
      return (
        <View className="w-7 h-7 rounded-lg items-center justify-center bg-white/5">
          <Terminal size={13} color={colors.textMuted} />
        </View>
      );
  }
}

function formatArtifactTime(timestamp: string): string {
  try {
    const d = new Date(timestamp);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
