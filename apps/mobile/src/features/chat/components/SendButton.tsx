import { ActivityIndicator, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { ArrowUp, AudioLines, Square, Clock } from 'lucide-react-native';
import { useThemeColors, radii } from '@/src/ui/theme';
import { COMPOSER_ACTION_CIRCLE_SIZE, COMPOSER_CONTROL_SIZE } from './composerMetrics';

export type SendButtonState = 'idle' | 'streaming' | 'queued' | 'voice' | 'sending';

interface SendButtonProps {
  state: SendButtonState;
  onPress: () => void;
  onPressIn?: () => void;
  disabled?: boolean;
  stopPending?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

const LABEL_FOR_STATE: Record<SendButtonState, string> = {
  idle: 'Send message',
  streaming: 'Stop generating',
  queued: 'Queued',
  voice: 'Start voice mode',
  sending: 'Sending',
};

function iconForState(state: SendButtonState) {
  if (state === 'streaming') return Square;
  if (state === 'queued') return Clock;
  if (state === 'voice') return AudioLines;
  return ArrowUp;
}

function fillForState(state: SendButtonState, color: string) {
  return state === 'streaming' ? color : undefined;
}

export function SendButton({
  state,
  onPress,
  onPressIn,
  disabled,
  stopPending,
  accessibilityLabel,
  accessibilityHint,
}: SendButtonProps) {
  const colors = useThemeColors();
  const isStopping = state === 'streaming' && stopPending === true;
  const isSending = state === 'sending';
  const busy = isStopping || isSending;
  const isDisabled = busy || Boolean(disabled && state === 'idle');
  const iconColor = isDisabled ? colors.textSecondary : colors.surfaceBase;
  const Icon = iconForState(state);

  return (
    <PressableBox
      onPress={onPress}
      onPressIn={onPressIn}
      disabled={isDisabled}
      style={{
        width: COMPOSER_CONTROL_SIZE,
        height: COMPOSER_CONTROL_SIZE,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessibilityLabel={accessibilityLabel ?? LABEL_FOR_STATE[state]}
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, ...(busy ? { busy: true } : {}) }}
    >
      {({ pressed }) => (
        <View
          testID="send-button-circle"
          style={{
            width: COMPOSER_ACTION_CIRCLE_SIZE,
            height: COMPOSER_ACTION_CIRCLE_SIZE,
            borderRadius: radii.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isDisabled
              ? colors.neutralSurface
              : pressed
                ? colors.textSecondary
                : colors.textPrimary,
          }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={iconColor} accessible={false} />
          ) : (
            <Icon
              size={state === 'voice' ? 18 : 16}
              color={state === 'voice' ? colors.surfaceElevated : iconColor}
              fill={fillForState(state, iconColor)}
            />
          )}
        </View>
      )}
    </PressableBox>
  );
}
