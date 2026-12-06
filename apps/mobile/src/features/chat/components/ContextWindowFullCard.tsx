import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import {
  contextWindowFullText,
  type ContextWindowFullState,
} from '@/src/features/chat/contextWindowFull';

interface ContextWindowFullCardProps {
  state: ContextWindowFullState;
  /** The New chat request is running. */
  pending: boolean;
  /** Why the last New chat failed; the button then reads Try again. */
  failure: string | null;
  onNewChat: () => void;
  onUpgrade: () => void;
}

/**
 * Above the composer when the plan's context cap refused a turn
 * (spec plan-context-window R2). Bare like the leaders' chat controls: one
 * sentence and its actions, no meter, count or reset time.
 */
export function ContextWindowFullCard({
  state,
  pending,
  failure,
  onNewChat,
  onUpgrade,
}: ContextWindowFullCardProps) {
  const colors = useThemeColors();
  const text = failure ?? contextWindowFullText(state);

  return (
    <View
      testID="context-window-full-card"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        ...contentColumn('reading'),
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        paddingHorizontal: 16,
        paddingVertical: 8,
        columnGap: 8,
        rowGap: 6,
      }}
    >
      <Text
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 200,
          fontSize: typeScale.footnote,
          color: failure ? colors.agentError : colors.textSecondary,
        }}
      >
        {text}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
        {state.showUpgrade ? (
          <Button
            testID="context-window-full-upgrade"
            title="Upgrade"
            variant="ghost"
            size="sm"
            disabled={pending}
            onPress={onUpgrade}
          />
        ) : null}
        {state.holdsLocalOrOwnKey ? null : (
          <Button
            testID="context-window-full-new-chat"
            title={failure ? 'Try again' : 'New chat'}
            variant="primary"
            size="sm"
            loading={pending}
            onPress={onNewChat}
          />
        )}
      </View>
    </View>
  );
}
