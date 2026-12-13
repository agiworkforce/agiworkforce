import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { Zap } from 'lucide-react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/ui/Text';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useModelStore } from '@/src/features/model-picker/store';
import { useSettingsStore } from '@/stores/settingsStore';
import { useMobileFastMode } from '@/src/features/model-picker/fastMode';
import { getShortDisplayName } from '@/src/features/model-picker/service';
import { useTierStore } from '@/src/features/billing/store';
import { useThemeColors, radii } from '@/src/ui/theme';
import { typeScale, HEADER_TEXT_SCALE_LIMIT } from '@/src/ui/theme/tokens';

export const COMPACT_FAST_MAX_WIDTH = 400;

interface ModelSelectorButtonProps {
  onPress: () => void;
}

/**
 * The Fast token shows only when fast mode is on and allowed for this model,
 * which is when the send path attaches the fast speed. Reasoning effort is not
 * named here: the composer's effort button owns it.
 */
export function ModelSelectorButton({ onPress }: ModelSelectorButtonProps) {
  const colors = useThemeColors();
  const { width: windowWidth } = useWindowDimensions();
  const compact = windowWidth < COMPACT_FAST_MAX_WIDTH;
  const selectedModel = useModelStore((s) => s.selectedModel);
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const subscriptionTier = useTierStore((s) => s.tier);
  const planKnown = useTierStore(
    (s) => s.lastRefreshedAt !== null || s.capabilityHandshakeReceived,
  );
  const planRefreshing = useTierStore((s) => s.isRefreshing);
  const [planRefreshFailed, setPlanRefreshFailed] = useState(false);
  const wasRefreshing = useRef(planRefreshing);
  useEffect(() => {
    if (wasRefreshing.current && !planRefreshing && !planKnown) setPlanRefreshFailed(true);
    if (planKnown) setPlanRefreshFailed(false);
    wasRefreshing.current = planRefreshing;
  }, [planKnown, planRefreshing]);
  const conversationModelShown = useModelStore((s) => s.conversationModelShown);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  // Until the plan is known (no cached plan for this account yet), the new-chat
  // default is the Free one and would change once the plan arrives, so no model
  // is named rather than one the account may not end up with. A plan request
  // that fails leaves the plan unknown; the chip then names the model in use
  // rather than spinning with no way to pick one.
  const planPending =
    appMode === 'cloud' &&
    isClerkSignedIn &&
    !planKnown &&
    !planRefreshFailed &&
    !conversationModelShown;

  const label = getShortDisplayName(selectedModel, subscriptionTier);
  const fastMode = useMobileFastMode(selectedModel);
  const fastOn = fastMode.offersFast && fastMode.enabled && fastMode.allowed;

  const handlePress = () => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={planPending}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        minHeight: 44,
        minWidth: 44,
        flexShrink: 1,
        paddingHorizontal: 6,
        borderRadius: radii.full,
        backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
      })}
      testID="chat.composer.model"
      accessibilityLabel={
        planPending
          ? 'Model: loading your plan'
          : fastOn
            ? `Model: ${label}, fast mode on`
            : `Model: ${label}`
      }
      accessibilityState={{ disabled: planPending, busy: planPending }}
      accessibilityRole="button"
      accessibilityHint="Opens the model picker"
    >
      {planPending ? (
        <LoadingIndicator size="small" testID="chat.composer.model-loading" />
      ) : (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
          style={{
            color: colors.textSecondary,
            fontSize: typeScale.body,
            lineHeight: 20,
            fontWeight: '500',
            flexShrink: 1,
            includeFontPadding: false,
          }}
        >
          {label}
        </Text>
      )}
      {fastOn && compact && !planPending ? (
        <Zap
          testID="chat.composer.fast-icon"
          size={16}
          color={colors.textMuted}
          fill={colors.textMuted}
          accessible={false}
        />
      ) : null}
      {fastOn && !compact && !planPending ? (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
          style={{
            color: colors.textMuted,
            fontSize: typeScale.body,
            lineHeight: 20,
            includeFontPadding: false,
          }}
        >
          Fast
        </Text>
      ) : null}
    </Pressable>
  );
}
