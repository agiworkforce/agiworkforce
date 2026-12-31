import { Stack } from 'expo-router';
import { useTheme } from '@/src/ui/theme';

export { default as ErrorBoundary } from './error';

export default function AuthLayout() {
  const { colors, statusBarStyle } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        statusBarStyle,
        contentStyle: { backgroundColor: colors.background },
        animation: 'fade',
      }}
    />
  );
}
