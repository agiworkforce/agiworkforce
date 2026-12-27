import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Pencil, Trash2, Pin, PinOff } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { SwipeAction } from '@/src/shared/components/SwipeAction';
import { useThemeColors, motion } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import type { MemoryEntry } from '@/src/features/memory/store';
import { memoryFactOrigin } from '@/src/features/memory/services/consolidation';
import { formatDaysAgo } from '@agiworkforce/utils/format';

// A 14 pt icon in 6 pt of padding is 26 pt; the slop makes the touch area 44.
const ICON_BUTTON_HIT_SLOP = 9;
// A caption-sized link is about 16 pt tall; the slop makes the touch area 44.
const ORIGIN_LINK_HIT_SLOP = { top: 14, bottom: 14 };

const EDIT_GRACE_MS = 60_000;

function formatRelativeTime(ts: number): string {
  const diffMs = Date.now() - ts;
  if (diffMs < 0) return 'just now';

  const seconds = Math.floor(diffMs / 1_000);
  if (seconds < 60) return 'just now';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return formatDaysAgo(ts);
}

function describeMemoryTime(memory: MemoryEntry): string {
  const updatedAt = memory.updated_at ?? memory.created_at;
  return updatedAt - memory.created_at > EDIT_GRACE_MS
    ? `Edited ${formatRelativeTime(updatedAt)}`
    : `Added ${formatRelativeTime(memory.created_at)}`;
}

function describeMemoryOrigin(memory: MemoryEntry, conversationTitle: string | null): string {
  const origin = memoryFactOrigin(memory);
  const base =
    origin === 'imported'
      ? 'Imported'
      : origin === 'typed'
        ? 'Added by you'
        : conversationTitle
          ? `Learned from “${conversationTitle}”`
          : 'Learned from a chat';
  if (memory.project_id) {
    return `${base}, only in project “${memory.project_name ?? 'a project'}”`;
  }
  return base;
}

interface MemoryItemProps {
  memory: MemoryEntry;
  conversationTitle?: string | null;
  onEdit: (memory: MemoryEntry) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onOpenConversation?: (conversationId: string) => void;
}

export function MemoryItem({
  memory,
  conversationTitle = null,
  onEdit,
  onDelete,
  onTogglePin,
  onOpenConversation,
}: MemoryItemProps) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);

  const animOpacity = useSharedValue(0);

  const toggleExpand = useCallback(() => {
    const next = !expanded;
    setExpanded(next);
    animOpacity.value = withTiming(next ? 1 : 0, { duration: motion.quick });
  }, [expanded, animOpacity]);

  const expandStyle = useAnimatedStyle(() => ({
    opacity: animOpacity.value,
  }));

  const originLabel = describeMemoryOrigin(memory, conversationTitle);
  const linkedConversationId =
    memoryFactOrigin(memory) === 'learned' && conversationTitle
      ? memory.source_conversation_id
      : null;

  const renderRightActions = useCallback(
    (progress: SharedValue<number>) => (
      <SwipeAction progress={progress}>
        <Pressable
          onPress={() => onDelete(memory.id)}
          className="items-center justify-center px-6 rounded-r-xl"
          style={{ backgroundColor: colors.dangerSurface }}
          accessibilityLabel="Delete memory"
          accessibilityRole="button"
        >
          <Trash2 size={20} color={colors.agentError} />
        </Pressable>
      </SwipeAction>
    ),
    [memory.id, onDelete, colors.agentError, colors.dangerSurface],
  );

  return (
    <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(motion.quick)}>
      <Swipeable renderRightActions={renderRightActions} overshootRight={false}>
        <Card variant="default" className="mb-2">
          <View className="flex-row items-start gap-2">
            <Pressable
              onPress={toggleExpand}
              className="flex-1"
              accessibilityLabel={`Memory: ${memory.fact.slice(0, 80)}`}
              accessibilityRole="button"
              accessibilityHint={expanded ? 'Tap to collapse' : 'Tap to expand'}
            >
              <Text
                className="text-sm leading-5"
                style={{ color: colors.textPrimary }}
                numberOfLines={expanded ? undefined : 3}
              >
                {memory.fact}
              </Text>

              {!expanded && memory.fact.length > 150 && (
                <Text className="text-sm mt-1" style={{ color: colors.teal }}>
                  Tap to expand
                </Text>
              )}
            </Pressable>

            <View className="flex-row gap-1 items-center">
              <Pressable
                onPress={() => onTogglePin(memory.id)}
                hitSlop={ICON_BUTTON_HIT_SLOP}
                className="p-1.5 rounded-md"
                style={({ pressed }) => ({
                  backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                })}
                accessibilityLabel={memory.pinned ? 'Unpin memory' : 'Pin memory'}
                accessibilityRole="button"
              >
                {memory.pinned ? (
                  <PinOff size={14} color={colors.teal} />
                ) : (
                  <Pin size={14} color={colors.textMuted} />
                )}
              </Pressable>

              <Pressable
                onPress={() => onEdit(memory)}
                hitSlop={ICON_BUTTON_HIT_SLOP}
                className="p-1.5 rounded-md"
                style={({ pressed }) => ({
                  backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                })}
                accessibilityLabel="Edit memory"
                accessibilityRole="button"
              >
                <Pencil size={14} color={colors.textMuted} />
              </Pressable>
            </View>
          </View>

          {expanded && <Animated.View style={expandStyle} className="mt-1" />}

          <View className="flex-row items-center mt-2.5 gap-2">
            {memory.pinned && <Badge label="Pinned" color="teal" />}
            {linkedConversationId && onOpenConversation ? (
              <Pressable
                onPress={() => onOpenConversation(linkedConversationId)}
                hitSlop={ORIGIN_LINK_HIT_SLOP}
                className="flex-1"
                accessibilityRole="link"
                accessibilityLabel={`${originLabel}. Open the chat`}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.caption,
                    textDecorationLine: 'underline',
                  }}
                >
                  {originLabel}
                </Text>
              </Pressable>
            ) : (
              <Text
                numberOfLines={1}
                className="flex-1"
                style={{ color: colors.textMuted, fontSize: typeScale.caption }}
              >
                {originLabel}
              </Text>
            )}
            <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>
              {describeMemoryTime(memory)}
            </Text>
          </View>
        </Card>
      </Swipeable>
    </Animated.View>
  );
}
