import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { useThemeColors } from '@/src/ui/theme';
import { motion } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { useReduceMotion } from '@/src/ui/theme/useReduceMotion';

function SkeletonRow({ align }: { align: 'left' | 'right' }) {
  const colors = useThemeColors();
  const pulse = useSharedValue(0.4);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.8, { duration: motion.reveal, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.4, { duration: motion.reveal, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [pulse]);

  const shimmerStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const isRight = align === 'right';

  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: isRight ? 'flex-end' : 'flex-start',
        paddingHorizontal: 16,
        paddingVertical: 8,
        gap: 8,
      }}
    >
      {!isRight && (
        <Animated.View
          style={[
            { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceElevated },
            shimmerStyle,
          ]}
        />
      )}
      <Animated.View
        style={[
          {
            maxWidth: '72%',
            gap: 6,
            padding: 12,
            borderRadius: 14,
            backgroundColor: colors.surfaceElevated,
          },
          shimmerStyle,
        ]}
      >
        <View style={{ height: 10, width: 180, borderRadius: 5, backgroundColor: colors.border }} />
        <View style={{ height: 10, width: 120, borderRadius: 5, backgroundColor: colors.border }} />
      </Animated.View>
    </View>
  );
}

export function MessageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View
      testID="message-skeleton"
      style={{ flex: 1, ...contentColumn('reading'), paddingTop: 12 }}
      accessibilityLabel="Loading messages"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonRow key={i} align={i % 2 === 0 ? 'left' : 'right'} />
      ))}
    </View>
  );
}

export const REPLY_SKELETON_LABEL = 'AGI is responding';
const REPLY_SKELETON_LINES = ['92%', '78%', '54%'] as const;

/**
 * Stands in for a reply before its first word when nothing else is happening
 * (no reasoning, no tool, no research): three prose-width lines that pulse, or
 * hold still when the person asked for reduced motion.
 */
export function ReplySkeleton() {
  const colors = useThemeColors();
  const reduceMotion = useReduceMotion();
  const pulse = useSharedValue(reduceMotion ? 0.7 : 0.4);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0.7;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.9, { duration: motion.reveal, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.4, { duration: motion.reveal, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [pulse, reduceMotion]);

  const shimmerStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <View
      testID="reply-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={REPLY_SKELETON_LABEL}
      style={{ gap: 10, paddingVertical: 6 }}
    >
      {REPLY_SKELETON_LINES.map((width) => (
        <Animated.View
          key={width}
          style={[
            { height: 12, width, borderRadius: 6, backgroundColor: colors.surfaceHover },
            shimmerStyle,
          ]}
        />
      ))}
    </View>
  );
}
