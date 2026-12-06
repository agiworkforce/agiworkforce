import { useState } from 'react';
import { View } from 'react-native';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { CONTINUED_FROM_EARLIER_CHAT } from '@/src/features/chat/contextWindowFull';
import type { ConversationSummary } from '@/types/chat';

interface ContinuedFromDividerProps {
  continuedFrom: NonNullable<ConversationSummary['continuedFrom']>;
  summary: string | null | undefined;
  onOpenOriginal: (conversationId: string) => void;
}

/**
 * The head of a chat opened from a full one (spec plan-context-window R2):
 * a link back while the original is readable, and the summary the new chat
 * started from, readable so nothing hidden steers the model.
 */
export function ContinuedFromDivider({
  continuedFrom,
  summary,
  onOpenOriginal,
}: ContinuedFromDividerProps) {
  const colors = useThemeColors();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const originalId = continuedFrom.conversationId;
  const title = continuedFrom.title?.trim();
  const summaryText = summary?.trim();
  const Chevron = summaryOpen ? ChevronDown : ChevronRight;

  return (
    <View testID="continued-from-divider" style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        {originalId && title ? (
          <PressableBox
            onPress={() => onOpenOriginal(originalId)}
            accessibilityRole="link"
            accessibilityLabel={`Continued from ${title}`}
            hitSlop={8}
            style={{ flexShrink: 1 }}
          >
            <Text
              numberOfLines={1}
              style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}
            >
              Continued from{' '}
              <Text style={{ color: colors.textPrimary, textDecorationLine: 'underline' }}>
                {title}
              </Text>
            </Text>
          </PressableBox>
        ) : originalId ? (
          // An original with no title yet is still there: the whole line links to it.
          <PressableBox
            onPress={() => onOpenOriginal(originalId)}
            accessibilityRole="link"
            accessibilityLabel={CONTINUED_FROM_EARLIER_CHAT}
            hitSlop={8}
            style={{ flexShrink: 1 }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: typeScale.footnote,
                color: colors.textPrimary,
                textDecorationLine: 'underline',
              }}
            >
              {CONTINUED_FROM_EARLIER_CHAT}
            </Text>
          </PressableBox>
        ) : (
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1, fontSize: typeScale.footnote, color: colors.textSecondary }}
          >
            {CONTINUED_FROM_EARLIER_CHAT}
          </Text>
        )}
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>
      {summaryText ? (
        <View style={{ alignItems: 'center', marginTop: 4 }}>
          <PressableBox
            onPress={() => setSummaryOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel="Summary"
            accessibilityState={{ expanded: summaryOpen }}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}
          >
            <Text style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}>
              Summary
            </Text>
            <Chevron size={14} color={colors.textSecondary} strokeWidth={2} />
          </PressableBox>
          {summaryOpen ? (
            <Text
              testID="continued-from-summary"
              selectable
              style={{
                alignSelf: 'stretch',
                marginTop: 4,
                fontSize: typeScale.footnote,
                color: colors.textSecondary,
              }}
            >
              {summaryText}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
