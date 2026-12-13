import { useEffect, useState } from 'react';
import {
  I18nManager,
  Switch as NativeSwitch,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutRectangle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { motion, motionCurves, useThemeColors } from '@/src/ui/theme';
import { useReduceMotion } from '@/src/ui/theme/useReduceMotion';

interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

const DISABLED_OPACITY = 0.65;
const IOS_TRACK_EDGE = 1;

const MATERIAL = {
  trackWidth: 52,
  trackHeight: 32,
  outline: 2,
  thumbOff: 16,
  thumbOn: 24,
  thumbPressed: 28,
  target: 48,
} as const;

export function Switch(props: SwitchProps) {
  return Platform.OS === 'android' ? <MaterialSwitch {...props} /> : <IosSwitch {...props} />;
}

function IosSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: SwitchProps) {
  const colors = useThemeColors();
  const [frame, setFrame] = useState<LayoutRectangle | null>(null);

  return (
    <View style={{ alignItems: 'flex-start', opacity: disabled ? DISABLED_OPACITY : 1 }}>
      <NativeSwitch
        testID={testID}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: colors.switchTrackOffIos, true: colors.switchTrackOn }}
        thumbColor={colors.switchThumb}
        ios_backgroundColor={colors.switchTrackOffIos}
        onLayout={(event) => setFrame(event.nativeEvent.layout)}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ checked: value, disabled }}
      />
      {frame ? (
        <View
          testID={testID ? `${testID}-edge` : undefined}
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: 'absolute',
            top: frame.y,
            left: 0,
            width: frame.width,
            height: frame.height,
            borderRadius: frame.height / 2,
            borderWidth: IOS_TRACK_EDGE,
            borderColor: value ? colors.switchTrackOn : colors.switchOutline,
          }}
        />
      ) : null}
    </View>
  );
}

function MaterialSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: SwitchProps) {
  const colors = useThemeColors();
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(value ? 1 : 0);
  const pressed = useSharedValue(0);

  useEffect(() => {
    const target = value ? 1 : 0;
    progress.value = reduceMotion
      ? target
      : withTiming(target, {
          duration: motion.quick,
          easing: Easing.bezier(...motionCurves.standard),
        });
  }, [progress, reduceMotion, value]);

  const edge = MATERIAL.trackHeight / 2;
  const startCenter = edge;
  const endCenter = MATERIAL.trackWidth - edge;
  const offCenter = I18nManager.isRTL ? endCenter : startCenter;
  const onCenter = I18nManager.isRTL ? startCenter : endCenter;

  const onLayerStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const offThumbStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const thumbStyle = useAnimatedStyle(() => {
    const resting = MATERIAL.thumbOff + (MATERIAL.thumbOn - MATERIAL.thumbOff) * progress.value;
    const size = resting + (MATERIAL.thumbPressed - resting) * pressed.value;
    const center = offCenter + (onCenter - offCenter) * progress.value;
    return {
      transform: [
        { translateX: center - MATERIAL.thumbPressed / 2 },
        { scale: size / MATERIAL.thumbPressed },
      ],
    };
  });

  const setPressed = (next: number) => {
    pressed.value = reduceMotion ? next : withTiming(next, { duration: motion.instant });
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      onPressIn={() => setPressed(1)}
      onPressOut={() => setPressed(0)}
      style={{
        minWidth: MATERIAL.target,
        minHeight: MATERIAL.target,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? DISABLED_OPACITY : 1,
      }}
    >
      <View
        style={{
          direction: 'ltr',
          width: MATERIAL.trackWidth,
          height: MATERIAL.trackHeight,
          borderRadius: edge,
          overflow: 'hidden',
        }}
      >
        <View
          testID={testID ? `${testID}-track-off` : undefined}
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: edge,
              borderWidth: MATERIAL.outline,
              borderColor: colors.switchOutline,
              backgroundColor: colors.switchTrackOff,
            },
          ]}
        />
        <Animated.View
          testID={testID ? `${testID}-track-on` : undefined}
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: edge, backgroundColor: colors.switchTrackOn },
            onLayerStyle,
          ]}
        />
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: (MATERIAL.trackHeight - MATERIAL.thumbPressed) / 2,
              left: 0,
              width: MATERIAL.thumbPressed,
              height: MATERIAL.thumbPressed,
              borderRadius: MATERIAL.thumbPressed / 2,
              backgroundColor: colors.switchThumb,
            },
            thumbStyle,
          ]}
          testID={testID ? `${testID}-thumb` : undefined}
        >
          <Animated.View
            testID={testID ? `${testID}-thumb-off` : undefined}
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: MATERIAL.thumbPressed / 2,
                backgroundColor: colors.switchOutline,
              },
              offThumbStyle,
            ]}
          />
        </Animated.View>
      </View>
    </Pressable>
  );
}
