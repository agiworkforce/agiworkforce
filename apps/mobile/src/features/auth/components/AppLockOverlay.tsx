import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Fingerprint } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTheme, zIndex } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useStatusBarCover } from '@/src/ui/SceneStatusBar';
import { usePromptHold } from '@/src/features/onboarding/promptCoordinator';

// Renders ABOVE the mounted app instead of replacing it. Swapping the tree for
// a lock screen unmounted the navigator, so every resume through the gate threw
// away the open conversation and restarted routing at the root.
// The surface lives in its own native window because every React Native Modal
// already open (the message editor, sheets, viewers) is a separate window that
// a view in the activity cannot cover; a window created later sits above them.
// It is drawn in the app's own window as well: an iPhone does not open a second
// window over one that is already open, and never tries again, so when that one
// closes the lock has to be there already.
export function AppLockOverlay({
  onUnlock,
  onReset,
  variant = 'locked',
}: {
  onUnlock: () => void;
  // A user whose device lock no longer works can never satisfy the gate again.
  // Anyone who can pass the device lock would unlock instead, so the reset turns
  // App Lock off only after erasing Local data, unless the device has no lock.
  onReset?: () => void;
  variant?: 'locked' | 'cover';
}) {
  const { colors } = useTheme();
  usePromptHold(true, 'app-lock');

  // While the app is merely leaving the foreground there is nothing to ask the
  // user for, so the cover is the background and nothing else.
  if (variant === 'cover') {
    return (
      <LockWindow>
        <View
          testID="app-screen-cover"
          style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: colors.background }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </LockWindow>
    );
  }

  return (
    <LockWindow>
      <View
        testID="app-lock-overlay"
        style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: colors.background }]}
        accessibilityViewIsModal
        accessibilityLabel="AGI Mobile is locked"
      >
        <Fingerprint size={48} color={colors.teal} />
        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          Locked
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>Authenticate to continue</Text>
        <Pressable
          testID="app-lock-unlock"
          onPress={onUnlock}
          accessibilityRole="button"
          accessibilityLabel="Unlock"
          style={[styles.button, { backgroundColor: colors.teal }]}
        >
          <Text style={[styles.buttonLabel, { color: colors.accentText }]}>Unlock</Text>
        </Pressable>
        {onReset ? (
          <Pressable
            testID="app-lock-reset"
            onPress={onReset}
            accessibilityRole="button"
            accessibilityLabel="Reset app lock"
            style={styles.resetButton}
          >
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Can&apos;t unlock? Reset app lock
            </Text>
          </Pressable>
        ) : null}
      </View>
    </LockWindow>
  );
}

function LockWindow({ children }: { children: ReactNode }) {
  const { statusBarStyle } = useTheme();
  useStatusBarCover();
  return (
    <>
      {/* The page behind may have asked for light text; the lock has the theme's colours. */}
      <StatusBar style={statusBarStyle} />
      <View
        testID="app-lock-in-app"
        accessibilityViewIsModal
        style={[StyleSheet.absoluteFill, styles.inApp]}
      >
        {children}
      </View>
      <Modal
        visible
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={dismissNothing}
      >
        {children}
      </Modal>
    </>
  );
}

function dismissNothing() {}

const styles = StyleSheet.create({
  inApp: { zIndex: zIndex.fullscreen },
  root: { alignItems: 'center', justifyContent: 'center', gap: 16, zIndex: zIndex.fullscreen },
  title: { fontSize: typeScale.headline, fontWeight: '600' },
  subtitle: { fontSize: typeScale.subhead },
  button: {
    marginTop: 8,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  buttonLabel: { fontWeight: '600' },
  resetButton: {
    marginTop: 16,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
});
