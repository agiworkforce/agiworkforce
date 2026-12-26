import { Modal, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { Text } from '@/components/ui/Text';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { usePromptHold } from '@/src/features/onboarding/promptCoordinator';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

const ACCOUNT_PAGE = /^\/settings\/(account|cloud-)/;

interface IdleAccountCoverProps {
  failed: boolean;
  onRetry: () => void;
}

/**
 * Hides the account from the moment its inactivity limit is up until it is logged out: whoever
 * picks the phone up next need not be its owner. It cannot be closed. Local has no account, so it
 * stays open, except on the pages there that show the account.
 */
export function IdleAccountCover(props: IdleAccountCoverProps) {
  const inCloud = useChatAppModeStore((state) => state.appMode === 'cloud');
  const onAccountPage = ACCOUNT_PAGE.test(usePathname());
  return inCloud || onAccountPage ? <Cover {...props} inCloud={inCloud} /> : null;
}

function Cover({ failed, onRetry, inCloud }: IdleAccountCoverProps & { inCloud: boolean }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  usePromptHold(true, 'app-lock');

  return (
    <Modal
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => undefined}
    >
      <View
        testID="idle-account-cover"
        accessibilityViewIsModal
        style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: colors.background }]}
      >
        <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
          {t(failed ? 'auth:idleLogOutFailedTitle' : 'auth:idleLogOutTitle')}
        </Text>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.message, { color: colors.textSecondary }]}
        >
          {t(failed ? 'auth:idleLogOutFailedMessage' : 'auth:idleLogOutMessage')}
        </Text>
        {failed ? (
          <Button title={t('common:retry')} onPress={onRetry} />
        ) : (
          <LoadingIndicator size="small" />
        )}
        {inCloud ? (
          <Button
            title={t('auth:idleContinueLocal')}
            variant="ghost"
            onPress={() => useChatAppModeStore.getState().setAppMode('local')}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  title: { fontSize: typeScale.title2, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: typeScale.body, lineHeight: 22, textAlign: 'center' },
});
