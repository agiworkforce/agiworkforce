import { useCallback, useEffect } from 'react';
import { Alert, Keyboard, Modal, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ACCOUNT_DENIAL_HELP_PATH,
  accountDenialNotice,
  type AccountUnavailableRefusal,
} from '@agiworkforce/cloud-contracts';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { deviceAccountErrorMessage } from '@/src/features/accounts/deviceAccounts';
import { useAccountAccessNoticeStore } from '@/src/features/auth/services/accountAccessNotice';
import { useAuthStore } from '@/src/features/auth/store';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

export const SUSPENSION_TERMS_PATH = '/terms#s-11';
const SUSPENSION_TERMS_LABEL = 'When accounts are suspended';

export type AccountNoticeAction = { kind: 'sign-out' } | { kind: 'open'; path: string };

/**
 * A deleted account has nowhere to recover to, so its action is the way back to
 * sign-in. Every other reason opens the web page the server named, or help.
 */
export function accountNoticeAction(denial: AccountUnavailableRefusal): AccountNoticeAction {
  if (denial.reason === 'deleted') return { kind: 'sign-out' };
  return { kind: 'open', path: denial.recoveryPath ?? ACCOUNT_DENIAL_HELP_PATH };
}

function TextAction({
  testID,
  label,
  onPress,
}: {
  testID: string;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.textAction}
    >
      <Text style={[styles.textActionLabel, { color: colors.teal }]}>{label}</Text>
    </Pressable>
  );
}

export function AccountAccessNotice({
  denial,
  onSignOut,
  onOpenPage,
}: {
  denial: AccountUnavailableRefusal;
  onSignOut: () => void;
  onOpenPage: (path: string) => void;
}) {
  const { colors } = useTheme();
  const { title, action } = accountDenialNotice(denial.reason);
  const primary = accountNoticeAction(denial);
  const onPrimary = primary.kind === 'sign-out' ? onSignOut : () => onOpenPage(primary.path);

  return (
    <SafeAreaView
      testID="account-access-notice"
      style={[styles.root, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          {title}
        </Text>
        <Text
          testID="account-access-notice-message"
          accessibilityLiveRegion="polite"
          style={[styles.message, { color: colors.textSecondary }]}
        >
          {denial.message}
        </Text>
        <Pressable
          testID="account-access-notice-primary"
          onPress={onPrimary}
          accessibilityRole="button"
          accessibilityLabel={action}
          style={[styles.primary, { backgroundColor: colors.teal }]}
        >
          <Text style={[styles.primaryLabel, { color: colors.accentText }]}>{action}</Text>
        </Pressable>
        {denial.reason === 'suspended' ? (
          <TextAction
            testID="account-access-notice-terms"
            label={SUSPENSION_TERMS_LABEL}
            onPress={() => onOpenPage(SUSPENSION_TERMS_PATH)}
          />
        ) : null}
        {primary.kind === 'sign-out' ? null : (
          <TextAction
            testID="account-access-notice-sign-out"
            label="Sign out"
            onPress={onSignOut}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Covers the app in its own native window, above any open sheet, without
 * unmounting the navigator: the open conversation and the routing state survive
 * the notice, and the Modal swallows the Android back press.
 */
export function AccountAccessNoticeHost() {
  const denial = useAccountAccessNoticeStore((state) => state.denial);
  const signOut = useAuthStore((state) => state.signOut);

  useEffect(() => {
    if (denial) Keyboard.dismiss();
  }, [denial]);

  const handleSignOut = useCallback(() => {
    signOut().catch((error: unknown) => {
      Alert.alert('Log out failed', deviceAccountErrorMessage(error, 'sign-out'));
    });
  }, [signOut]);

  const handleOpenPage = useCallback((path: string) => {
    void openWebContentPage(path);
  }, []);

  if (!denial) return null;
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <AccountAccessNotice denial={denial} onSignOut={handleSignOut} onOpenPage={handleOpenPage} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    ...contentColumn('form'),
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 32,
  },
  title: {
    fontSize: typeScale.title2,
    lineHeight: 30,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 12,
  },
  message: {
    fontSize: typeScale.body,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
  },
  primary: {
    minHeight: 52,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    marginBottom: 8,
  },
  primaryLabel: { fontWeight: '600', fontSize: typeScale.headline },
  textAction: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  textActionLabel: { fontSize: typeScale.body, fontWeight: '600', textAlign: 'center' },
});
