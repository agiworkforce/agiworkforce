import { StyleSheet, View } from 'react-native';
import { Pressable } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

// Shown when the encrypted store cannot be opened. Running on the unavailable
// store instead reads every key as empty and drops every write, which reads to
// the user as a wiped app: onboarding restarts and open chats disappear.
export function SecureStorageUnavailable({
  onRetry,
  startupTimedOut = false,
  restarting = false,
}: {
  onRetry: () => void;
  startupTimedOut?: boolean;
  restarting?: boolean;
}) {
  const { colors } = useTheme();
  const retryLabel = restarting ? 'Restarting' : 'Try again';
  const startupDetail = restarting
    ? 'If the restart stalls, close and reopen the app.'
    : 'Try again to restart the app.';

  return (
    <View
      testID="secure-storage-unavailable"
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <ShieldAlert size={44} color={colors.agentError} />
      <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {startupTimedOut ? 'The app is taking longer to open' : 'Secure storage unavailable'}
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        {startupTimedOut
          ? startupDetail
          : 'Nothing has been deleted; unlock this device and try again.'}
      </Text>
      <Pressable
        testID="secure-storage-retry"
        onPress={onRetry}
        disabled={restarting}
        accessibilityRole="button"
        accessibilityLabel={retryLabel}
        accessibilityState={{ disabled: restarting, busy: restarting }}
        style={[styles.button, { backgroundColor: colors.teal }]}
      >
        <Text style={[styles.buttonLabel, { color: colors.accentText }]}>{retryLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  title: { fontSize: typeScale.headline, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: typeScale.subhead, lineHeight: 20, textAlign: 'center' },
  button: {
    marginTop: 12,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  buttonLabel: { fontWeight: '600' },
});
