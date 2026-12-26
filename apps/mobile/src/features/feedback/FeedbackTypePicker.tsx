import { View } from 'react-native';
import { Bug, Lightbulb, MessageCircle } from 'lucide-react-native';
import type { FeedbackReportType } from '@agiworkforce/cloud-contracts';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

const FEEDBACK_TYPES: Array<{ type: FeedbackReportType; label: string; icon: typeof Bug }> = [
  { type: 'bug', label: 'Bug', icon: Bug },
  { type: 'feature', label: 'Feature request', icon: Lightbulb },
  { type: 'general', label: 'General feedback', icon: MessageCircle },
];

interface FeedbackTypePickerProps {
  value: FeedbackReportType;
  onChange: (type: FeedbackReportType) => void;
}

export function FeedbackTypePicker({ value, onChange }: FeedbackTypePickerProps) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text
        style={{
          color: colors.textMuted,
          fontSize: typeScale.caption,
          fontWeight: '700',
          letterSpacing: 0,
        }}
      >
        Type
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {FEEDBACK_TYPES.map(({ type, label, icon: Icon }) => {
          const selected = value === type;
          return (
            <Pressable
              key={type}
              onPress={() => onChange(type)}
              style={{
                flex: 1,
                minHeight: 70,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingHorizontal: 6,
                paddingVertical: 10,
                borderRadius: 14,
                backgroundColor: selected ? `${colors.teal}20` : colors.surfaceElevated,
                borderWidth: 1,
                borderColor: selected ? `${colors.teal}40` : colors.border,
              }}
              accessibilityLabel={label}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Icon size={18} color={selected ? colors.teal : colors.textMuted} />
              <Text
                numberOfLines={2}
                style={{
                  color: selected ? colors.teal : colors.textSecondary,
                  fontSize: typeScale.caption,
                  lineHeight: 15,
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
