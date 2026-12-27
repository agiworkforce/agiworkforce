import type { ReactNode } from 'react';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

interface SwipeActionProps {
  /** How far the row is open; the gesture library hands it to `renderLeftActions` and its twin. */
  progress: SharedValue<number>;
  children: ReactNode;
}

/** The library draws a closed row's action under the row, so a row without a ground shows it. */
export function SwipeAction({ progress, children }: SwipeActionProps) {
  const shownWhileOpen = useAnimatedStyle(() => ({ opacity: progress.value === 0 ? 0 : 1 }));
  return (
    <Animated.View style={[{ flexDirection: 'row' }, shownWhileOpen]}>{children}</Animated.View>
  );
}
