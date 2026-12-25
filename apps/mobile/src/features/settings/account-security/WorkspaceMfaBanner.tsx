import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShieldAlert } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { openWebAccountPage } from '@/src/platform/webContentPage';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { usePinnedSidebarWidth } from '@/src/shared/layout/pinnedSidebar';
import { WEB_SECURITY_PATH, fetchWorkspaceMfaRequirement } from './service';

const ACCOUNT_SECURITY_ROUTE = '/(app)/settings/account-security';
const OVERLAY_INSET = 12;
// usePathname() leaves out route groups such as (app).
const ACCOUNT_SECURITY_PATH = '/settings/account-security';

export function WorkspaceMfaBanner() {
  const colors = useThemeColors();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const sidebarWidth = usePinnedSidebarWidth();
  const isSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const appMode = useChatAppModeStore((state) => state.appMode);
  const [required, setRequired] = useState(false);

  useEffect(() => {
    if (!isSignedIn || appMode !== 'cloud') {
      setRequired(false);
      return;
    }
    const controller = new AbortController();
    const check = () => {
      fetchWorkspaceMfaRequirement(controller.signal)
        .then((next) => {
          if (!controller.signal.aborted) setRequired(next);
        })
        .catch(() => undefined);
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      controller.abort();
      subscription.remove();
    };
  }, [appMode, isSignedIn]);

  if (!required) return null;

  // App Store Guideline 4.8: the web security page can show the web sign-in, which offers Google
  // and GitHub without Sign in with Apple, so iOS sets up two-factor sign-in natively.
  const setUpInApp = Platform.OS === 'ios';
  const turnOn = setUpInApp
    ? () => router.push(ACCOUNT_SECURITY_ROUTE)
    : () => void openWebAccountPage(WEB_SECURITY_PATH);
  const offerTurnOn = !setUpInApp || pathname !== ACCOUNT_SECURITY_PATH;

  return (
    <View
      testID="workspace-mfa-overlay"
      pointerEvents="box-none"
      style={[styles.overlay, { top: insets.top + 8, start: OVERLAY_INSET + sidebarWidth }]}
    >
      <View
        accessibilityRole="alert"
        style={[styles.banner, { backgroundColor: colors.surfaceBase, borderColor: colors.border }]}
      >
        <ShieldAlert size={18} color={colors.agentWarning} />
        <Text style={[styles.message, { color: colors.textPrimary }]}>
          Your workspace requires two-factor authentication. Turn it on to keep using AGI.
        </Text>
        {offerTurnOn ? (
          <Button title="Turn on" size="sm" variant="outline" onPress={turnOn} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', end: OVERLAY_INSET, alignItems: 'center' },
  banner: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  message: { flex: 1, fontSize: typeScale.subhead, lineHeight: 20 },
});
