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
