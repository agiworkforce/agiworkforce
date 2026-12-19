import { useWindowDimensions } from 'react-native';
import { RotateCw, Zap } from 'lucide-react-native';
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
import {
  isPlanKnown,
  retryPlanLoad,
  usePlanLoadFailed,
} from '@/src/features/model-picker/planLoad';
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
  const planKnown = useTierStore(isPlanKnown);
  const planRefreshing = useTierStore((s) => s.isRefreshing);
  const planLoadFailed = usePlanLoadFailed();
  const conversationModelShown = useModelStore((s) => s.conversationModelShown);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  // Until the plan is known, the new-chat default is the Free one and would
  // change once the plan arrives, so no model is named rather than one the
  // account may not end up with. A plan request that failed offers a retry.
  const planUnknown =
    appMode === 'cloud' && isClerkSignedIn && !planKnown && !conversationModelShown;
  const planNotLoaded = planUnknown && planLoadFailed && !planRefreshing;
  const planPending = planUnknown && !planNotLoaded;

  const label = getShortDisplayName(selectedModel, subscriptionTier);
  const fastMode = useMobileFastMode(selectedModel);
  const fastOn = fastMode.offersFast && fastMode.enabled && fastMode.allowed;

  const handlePress = () => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (planNotLoaded) {
      void retryPlanLoad();
      return;
    }
    onPress();
  };

  const planState = planNotLoaded || planPending;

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
        planNotLoaded
          ? 'Plan not loaded, retry'
          : planPending
            ? 'Model: loading your plan'
            : fastOn
              ? `Model: ${label}, fast mode on`
              : `Model: ${label}`
      }
      accessibilityState={{ disabled: planPending, busy: planPending }}
      accessibilityRole="button"
      accessibilityHint={planNotLoaded ? 'Loads your plan again' : 'Opens the model picker'}
    >
      {planPending ? (
        <LoadingIndicator size="small" testID="chat.composer.model-loading" />
      ) : planNotLoaded ? (
        <>
          <RotateCw
            testID="chat.composer.model-retry"
            size={16}
            color={colors.textSecondary}
            accessible={false}
          />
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
            Plan not loaded
          </Text>
        </>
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
      {fastOn && compact && !planState ? (
        <Zap
          testID="chat.composer.fast-icon"
          size={16}
          color={colors.textMuted}
          fill={colors.textMuted}
          accessible={false}
        />
      ) : null}
      {fastOn && !compact && !planState ? (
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
