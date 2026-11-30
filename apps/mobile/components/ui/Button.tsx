import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type Insets,
  type PressableStateCallbackType,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from './Text';
import { useSettingsStore } from '@/stores/settingsStore';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

interface ButtonProps extends Omit<PressableProps, 'children'> {
  title: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

const MINIMUM_TOUCH_TARGET = 44;

const sizeStyles: Record<NonNullable<ButtonProps['size']>, ViewStyle & { minHeight: number }> = {
  sm: { minHeight: 36, paddingHorizontal: 12, borderRadius: 8 },
  md: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10 },
  lg: { minHeight: 52, paddingHorizontal: 24, borderRadius: 14 },
};

function touchTargetSlop(size: NonNullable<ButtonProps['size']>): Insets | undefined {
  const missing = MINIMUM_TOUCH_TARGET - sizeStyles[size].minHeight;
  return missing > 0 ? { top: missing / 2, bottom: missing / 2 } : undefined;
}

const baseStyle: ViewStyle = {
  minWidth: MINIMUM_TOUCH_TARGET,
  alignItems: 'center',
  justifyContent: 'center',
  flexDirection: 'row',
};

export function Button({
  title,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  onPress,
  className,
  ...props
}: ButtonProps) {
  const colors = useThemeColors();
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const [pressed, setPressed] = useState(false);
  const isDisabled = Boolean(disabled || loading);

  const handlePress = (e: Parameters<NonNullable<PressableProps['onPress']>>[0]) => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress?.(e);
  };

  const { style, onPressIn, onPressOut, ...rest } = props;

  const handlePressIn: NonNullable<PressableProps['onPressIn']> = (event) => {
    setPressed(true);
    onPressIn?.(event);
  };

  const handlePressOut: NonNullable<PressableProps['onPressOut']> = (event) => {
    setPressed(false);
    onPressOut?.(event);
  };

  const variantStyle = (pressed: boolean): ViewStyle => {
    switch (variant) {
      case 'secondary':
        return {
          backgroundColor: pressed ? colors.textPrimary : colors.terraCotta,
        };
      case 'outline':
        return {
          backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
          borderWidth: 1,
          borderColor: colors.border,
        };
      case 'ghost':
        return {
          backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
        };
      case 'destructive':
        return {
          backgroundColor: pressed ? colors.surfaceHover : colors.dangerSurface,
          borderWidth: 1,
          borderColor: colors.dangerBorder,
        };
      case 'primary':
      default:
        return {
          backgroundColor: pressed ? colors.textPrimary : colors.teal,
        };
    }
  };

  const textColor = {
    primary: colors.accentText,
    secondary: colors.accentText,
    outline: colors.textPrimary,
    ghost: colors.textSecondary,
    destructive: colors.agentError,
  }[variant];

  return (
    <Pressable
      className={className || undefined}
      style={StyleSheet.flatten([
        baseStyle,
        sizeStyles[size],
        variantStyle(pressed),
        isDisabled ? { opacity: 0.5 } : null,
        typeof style === 'function' ? style({ pressed } as PressableStateCallbackType) : style,
      ])}
      hitSlop={touchTargetSlop(size)}
      disabled={isDisabled}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled }}
      {...rest}
    >
      <Text style={{ color: textColor, fontSize: typeScale.subhead, fontWeight: '500' }}>
        {loading ? 'Loading...' : title}
      </Text>
    </Pressable>
  );
}
