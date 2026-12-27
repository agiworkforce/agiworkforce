import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { useGlobalSearchParams, useNavigation, usePathname } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { Text } from '@/components/ui/Text';
import { ACCOUNT_PICKER_VIEW } from '@/src/features/accounts/accountNavigation';
import { AccountHiddenContext } from '@/src/features/auth/hooks/useAccountHidden';
import { useAppModeSwitch } from '@/src/features/chat/hooks/useAppModeSwitch';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { executionModeForConversation } from '@/src/features/chat/utils/conversationMode';
import { usePromptHold } from '@/src/features/onboarding/promptCoordinator';
import { useProjectSourceTarget } from '@/src/features/projects/store';
import { closeActionMenu } from '@/src/shared/components/ActionMenuHost';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatMessageStore } from '@/stores/chat/chatMessageStore';

/** Pages seen to show nothing of the account in Local. Any other page counts as showing it. */
const LOCAL_PAGES: ReadonlySet<string> = new Set([
  '/',
  '/about',
  '/camera',
  '/chat',
  '/chats',
  '/legal/licenses',
  '/models',
  '/projects',
  '/reminder-review',
  '/scan',
  '/search',
  '/settings',
  '/settings/accent-color',
  '/settings/app-language',
  '/settings/appearance',
  '/settings/general',
  '/settings/map-provider',
  '/settings/performance',
  '/settings/permissions',
  '/settings/storage',
  '/settings/voice',
  '/settings/voice-language',
  '/share-preview',
  '/translate',
  '/voice',
  '/widget-setup',
]);
const CHAT_OR_PROJECT = /^\/(chat|projects)\/([^/]+)$/;

function usePageShowsAccount(): boolean {
  const inCloud = useChatAppModeStore((state) => state.appMode === 'cloud');
  const pathname = usePathname();
  const { view } = useGlobalSearchParams<{ view?: string }>();
  const [, kind, id = ''] = CHAT_OR_PROJECT.exec(pathname) ?? [];
  const isCloudProject = useProjectSourceTarget(id) === 'cloud';
  const isCloudChat = useChatCloudMessageStore((state) =>
    state.conversations.some((conversation) => conversation.id === id),
  );
  const isCloudChatOnDevice = useChatMessageStore((state) =>
    state.conversations.some(
      (conversation) =>
        conversation.id === id && executionModeForConversation(conversation) === 'cloud',
    ),
  );
  if (inCloud || view === ACCOUNT_PICKER_VIEW) return true;
  if (kind === 'chat') return isCloudChat || isCloudChatOnDevice;
  if (kind === 'projects') return isCloudProject;
  return !LOCAL_PAGES.has(pathname);
}

interface IdleAccountGateProps {
  hidden: 'leaving' | 'failed' | null;
  onRetry: () => void;
  children: ReactNode;
}

/**
 * Hides the account from the moment its inactivity limit is up until it is logged out: whoever
 * picks the phone up next need not be its owner. Local has no account, so its pages stay open.
 *
 * The pages are taken away, not covered. An iPhone opens one window at a time, so a cover in a
 * window of its own would not show over an open sheet or App Lock, nor App Lock over the cover.
 * The way out is a fresh chat home, never the page the account was open on.
 */
export function IdleAccountGate({ hidden, onRetry, children }: IdleAccountGateProps) {
  const navigation = useNavigation();
  const pageShowsAccount = usePageShowsAccount();
  const [covered, setCovered] = useState(false);
  const mustCover = hidden !== null && pageShowsAccount;
  if (mustCover && !covered) setCovered(true);

  // The router drops a reset that does not carry the whole state, and says so only in development.
  const openChatHome = useCallback(() => {
    const state = navigation.getState();
    if (!state) return;
    navigation.dispatch(CommonActions.reset({ ...state, index: 0, routes: [{ name: '(app)' }] }));
  }, [navigation]);

  useEffect(() => {
    if (covered && hidden === null) openChatHome();
  }, [covered, hidden, openChatHome]);

  if (covered || mustCover) {
    return (
      <IdleAccountCover failed={hidden === 'failed'} onRetry={onRetry} onLeave={openChatHome} />
    );
  }
  return (
    <AccountHiddenContext.Provider value={hidden !== null}>
      {children}
    </AccountHiddenContext.Provider>
  );
}

interface IdleAccountCoverProps {
  failed: boolean;
  onRetry: () => void;
  onLeave: () => void;
}

function IdleAccountCover({ failed, onRetry, onLeave }: IdleAccountCoverProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { switchToLocal } = useAppModeSwitch();
  usePromptHold(true, 'app-lock');

  useEffect(() => {
    Keyboard.dismiss();
    closeActionMenu();
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, []);

  return (
    <View
      testID="idle-account-cover"
      accessibilityViewIsModal
      style={[styles.root, { backgroundColor: colors.background }]}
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
      <Button
        title={t('auth:idleContinueLocal')}
        variant="ghost"
        onPress={() => {
          switchToLocal();
          onLeave();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  title: { fontSize: typeScale.title2, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: typeScale.body, lineHeight: 22, textAlign: 'center' },
});
