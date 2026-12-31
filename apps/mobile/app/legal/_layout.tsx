import { Stack } from 'expo-router';
import { useTheme } from '@/src/ui/theme';

export default function LegalLayout() {
  const { colors, statusBarStyle } = useTheme();

  return (
    <Stack
      screenOptions={{
        statusBarStyle,
        headerStyle: { backgroundColor: colors.surfaceBase },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { color: colors.textPrimary },
        contentStyle: { backgroundColor: colors.surfaceBase },
      }}
    >
      <Stack.Screen name="article-50" options={{ title: 'EU AI Act Article 50' }} />
    </Stack>
  );
}
