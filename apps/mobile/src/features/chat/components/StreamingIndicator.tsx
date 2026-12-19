import { View } from 'react-native';
import { AgiMark } from '@/components/ui/AgiMark';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { ReplySkeleton } from './MessageSkeleton';

/**
 * The turn's progress line. A turn that is waiting with nothing happening yet
 * (no reasoning, no tool, no research, no label of its own) shows a skeleton of
 * the reply instead of a word: it is not thinking, so it does not say so.
 */

export function StreamingIndicator({
  label,
  waiting = false,
}: {
  label?: string;
  waiting?: boolean;
}) {
  const colors = useThemeColors();
  if (label === undefined && waiting) return <ReplySkeleton />;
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
      accessibilityLabel={label ?? 'Generating response'}
      accessibilityRole="progressbar"
    >
      <AgiMark size={16} spinning={true} />
      {label ? (
        <Text style={{ fontSize: typeScale.footnote, color: colors.textMuted }}>{label}</Text>
      ) : null}
    </View>
  );
}
