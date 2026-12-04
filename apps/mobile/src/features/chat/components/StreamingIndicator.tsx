import { View } from 'react-native';
import {
  formatWaitingLabel,
  WAITING_ACTIVITY_LABEL,
} from '@agiworkforce/unified-chat/thinking-duration';
import { AgiMark } from '@/components/ui/AgiMark';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useRunningClock } from './RunningAgentActivityTimeline';

/**
 * The turn's progress line. Waiting with no label of its own, it says what the
 * web says while nothing has arrived: "Thinking", and the time waited once the
 * wait stops reading as quick.
 */

export function StreamingIndicator({
  label,
  waiting = false,
  waitingSinceMs,
}: {
  label?: string;
  waiting?: boolean;
  waitingSinceMs?: number;
}) {
  const colors = useThemeColors();
  const counting = label === undefined && waiting && waitingSinceMs !== undefined;
  const nowMs = useRunningClock(counting);
  const shown =
    label ??
    (!waiting
      ? undefined
      : counting && nowMs !== undefined
        ? formatWaitingLabel(WAITING_ACTIVITY_LABEL, waitingSinceMs!, nowMs)
        : WAITING_ACTIVITY_LABEL);
  return (
    <View
      style={{
        marginLeft: 2,
        minHeight: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
      accessible={true}
      accessibilityLabel={shown ?? 'Generating response'}
      accessibilityRole="progressbar"
    >
      <AgiMark size={16} spinning={true} />
      {shown ? (
        <Text style={{ fontSize: typeScale.footnote, color: colors.textMuted }}>{shown}</Text>
      ) : null}
    </View>
  );
}
