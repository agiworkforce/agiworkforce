import { useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { LucideIcon } from 'lucide-react-native';
import { PressableBox, type PressableBoxProps } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors, type ColorScheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

/** What a camera screen shows until the person lets it use the camera. */
export function CameraAccessPage({
  icon: Icon,
  description,
  onAllow,
  close,
}: {
  icon: LucideIcon;
  description: string;
  onAllow: () => void;
  close: PressableBoxProps;
}) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.content}>
        <View style={styles.icon}>
          <Icon size={36} color={colors.textMuted} />
        </View>
        <Text style={styles.title}>Camera access required</Text>
        <Text style={styles.description}>{description}</Text>
        <View style={styles.buttons}>
          <PressableBox
            onPress={onAllow}
            style={styles.primaryButton}
            accessibilityRole="button"
            accessibilityLabel="Allow camera access"
          >
            <Text style={styles.primaryButtonText}>Allow Access</Text>
          </PressableBox>
          <PressableBox
            onPress={() => Linking.openSettings()}
            style={styles.outlineButton}
            accessibilityRole="button"
            accessibilityLabel="Open device settings"
          >
            <Text style={styles.outlineButtonText}>Open Settings</Text>
          </PressableBox>
          <PressableBox {...close} className="items-center py-3">
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </PressableBox>
        </View>
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: ColorScheme) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    icon: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.neutralSurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      color: colors.textPrimary,
      textAlign: 'center',
      fontSize: typeScale.callout,
      fontWeight: '600',
      marginTop: 16,
    },
    description: {
      color: colors.textSecondary,
      textAlign: 'center',
      fontSize: typeScale.subhead,
      lineHeight: 20,
      marginTop: 8,
    },
    buttons: { width: '100%', gap: 12, marginTop: 24 },
    primaryButton: {
      backgroundColor: colors.teal,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    primaryButtonText: {
      color: colors.accentText,
      fontSize: typeScale.subhead,
      fontWeight: '600',
    },
    outlineButton: {
      borderWidth: 1,
      borderColor: colors.neutralBorder,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    outlineButtonText: { color: colors.textSecondary, fontSize: typeScale.subhead },
    cancelButtonText: { color: colors.textMuted, fontSize: typeScale.subhead },
  });
}
