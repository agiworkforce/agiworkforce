import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  View,
  type ScrollView,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useUser } from '@clerk/expo';
import { useTranslation } from 'react-i18next';
import { formatSessionTimeout } from '@agiworkforce/cloud-contracts/account-security';
import {
  ExternalLink,
  Fingerprint,
  History,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
  Timer,
} from 'lucide-react-native';

import { openWebAccountPage } from '@/src/platform/webContentPage';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  subscribeCloudAccountEpochChange,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import {
  CloudAccountRequired,
  CloudSyncBlockedBanner,
  SettingsGroup,
  SettingsInfo,
  SettingsRow,
  SettingsScreenShell,
  SettingsSwitchRow,
} from '@/src/features/settings/Common';
import { useStepUp } from '@/src/features/auth/hooks/useStepUp';
import { clearUnsentCloudWork } from '@/src/features/auth/services/cloudAccountTeardown';
import { isStepUpCancelled, StepUpCancelledError } from '@/src/features/auth/services/stepUp';
import { ChangePasswordModal } from './ChangePasswordModal';
import { PasskeysSection } from './PasskeysSection';
import { SecurityRecommendation, hasOtherSignedInDevice } from './SecurityRecommendation';
import { TwoFactorSection } from './TwoFactorSection';
import {
  useSecurityPreferences,
  isSecuritySettingsOwnerCurrent,
  type SecuritySettingsOwner,
} from './useSecurityPreferences';
import { AskFromSiriSetting } from '@/src/features/siri';
import { SECURITY_LOGIN_SCREEN_TITLE } from '@/src/features/settings/screenTitles';
import {
  WEB_SECURITY_PATH,
  changeAccountPassword,
  fetchAccountSecurityStatus,
  fetchAccountSessions,
  fetchAuditLog,
  fetchSignInKeys,
  fetchSignInMethods,
  groupAuditEntries,
  revokeAccountSession,
  revokeAllAccountSessions,
  type AccountSecurityStatus,
  type AccountSessionRow,
  type AccountSessions,
  type AuditLogEntry,
  type PasswordChange,
  type SignInKey,
  type SignInMethods,
} from './service';
import { appSessionLabel, isAppSession } from '@agiworkforce/types';
import { ApiHttpError, CloudCredentialUnavailableError } from '@/services/apiErrors';
import { toUserMessage } from '@/services/userMessage';
import { logOutOrReport } from '@/src/features/accounts/confirmSignOut';
import {
  activeDeviceSessionId,
  deviceSessionIsOver,
  getDeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';
import { formatDaysAgo } from '@agiworkforce/utils/format';

const AGI_ACCOUNT_SIGN_IN = 'AGI account';

const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  clerk: AGI_ACCOUNT_SIGN_IN,
  workos: AGI_ACCOUNT_SIGN_IN,
  google: 'Google',
  github: 'GitHub',
  apple: 'Apple',
  microsoft: 'Microsoft',
  email: 'Email and password',
};

// App Store Guideline 4.8: signed out, these pages show the web sign-in, which offers Google
// and GitHub without Sign in with Apple, so iOS never opens them inside the app.
function webAccountPagesInApp(): boolean {
  return Platform.OS !== 'ios';
}

function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);
}

function formatAuditAction(action: string): string {
  const spaced = action.replace(/[._]/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function formatAuditTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

function formatLastActive(value: string | null): string {
  const time = value === null ? Number.NaN : Date.parse(value);
  if (Number.isNaN(time)) return 'Unknown';
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return 'Active now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function formatSessionLabel(row: AccountSessionRow): string {
  const parts = (
    isAppSession(row)
      ? [appSessionLabel(row), row.location]
      : [row.device, row.browser, row.location]
  ).filter((part): part is string => Boolean(part));
  return row.isCurrent ? `${parts.join(' · ')} (this device)` : parts.join(' · ');
}

const WEB_ACCOUNT_PATH = '/settings/account';

export default function AccountSecurityScreen() {
  const router = useRouter();
  const isClerkLoaded = useAuthStore((state) => state.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const appMode = useChatAppModeStore((state) => state.appMode);
  const setAppMode = useChatAppModeStore((state) => state.setAppMode);
  const { user: clerkUser } = useUser();
  const [ownedStatus, setOwnedStatus] = useState<{
    account: CloudAccountEpoch;
    value: AccountSecurityStatus;
  } | null>(null);
  const status =
    ownedStatus &&
    isCloudAccountEpochCurrent(ownedStatus.account) &&
    ownedStatus.account.ownerId === clerkUserId
      ? ownedStatus.value
      : null;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preferences = useSecurityPreferences();
  const {
    owner: settingsOwner,
    timeout: sessionTimeout,
    savingTimeout,
    lockdown,
    savingLockdown,
  } = preferences;
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[] | null>(null);
  const [auditFailed, setAuditFailed] = useState(false);
  const auditRequest = useRef(0);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordAccount, setPasswordAccount] = useState<CloudAccountEpoch | null>(null);
  const [accountRevision, setAccountRevision] = useState(0);
  const [passkeysOpen, setPasskeysOpen] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const devicesOffset = useRef(0);
  const passwordRequest = useRef(0);
  const revokeRequest = useRef(0);
  const passwordModalOpen =
    isCloudAccountEpochCurrent(passwordAccount) &&
    passwordAccount.ownerId === clerkUserId &&
    clerkUser?.id === passwordAccount.ownerId;
  const closePassword = useCallback(() => {
    passwordRequest.current += 1;
    setPasswordAccount(null);
    setChangingPassword(false);
  }, []);
  useEffect(() => {
    const invalidate = () => {
      closePassword();
      setPasskeysOpen(false);
      revokeRequest.current += 1;
      setRevokingAll(false);
      setOwnedStatus(null);
      setAccountRevision((revision) => revision + 1);
    };
    const unsubscribe = subscribeCloudAccountEpochChange(invalidate);
    return () => {
      unsubscribe();
      passwordRequest.current += 1;
      revokeRequest.current += 1;
    };
  }, [closePassword]);
  const { withStepUp, modal: stepUpModal } = useStepUp();
  const hasPassword = clerkUser?.id === clerkUserId && clerkUser?.passwordEnabled === true;
  const [ownedSessions, setOwnedSessions] = useState<{
    owner: SecuritySettingsOwner;
    value: AccountSessions;
  } | null>(null);
  const sessions =
    ownedSessions &&
    ownedSessions.owner === settingsOwner &&
    isSecuritySettingsOwnerCurrent(ownedSessions.owner)
      ? ownedSessions.value
      : null;
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const singleRevokeIntent = useRef<{
    owner: SecuritySettingsOwner;
    phase: 'prompt' | 'request';
  } | null>(null);
  const sessionsRequest = useRef(0);
  const signOut = useAuthStore((state) => state.signOut);
  const { t } = useTranslation();

  const loadStatus = useCallback(
    async (signal?: AbortSignal) => {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== clerkUserId) return;

      setLoading(true);
      setError(null);
      try {
        const nextStatus = await fetchAccountSecurityStatus(signal);
        if (!isCloudAccountEpochCurrent(account)) return;
        setOwnedStatus({ account, value: nextStatus });
      } catch {
        if (signal?.aborted) return;
        if (!isCloudAccountEpochCurrent(account)) return;
        setError('Could not load account security. Retry.');
      } finally {
        if (isCloudAccountEpochCurrent(account)) setLoading(false);
      }
    },
    [clerkUserId],
  );

  const loadAudit = useCallback(
    async (signal?: AbortSignal) => {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== clerkUserId) return;
      const request = ++auditRequest.current;
      const current = () =>
        request === auditRequest.current && !signal?.aborted && isCloudAccountEpochCurrent(account);
      setAuditEntries(null);
      setAuditFailed(false);
      try {
        const entries = await fetchAuditLog(20, signal);
        if (current()) setAuditEntries(entries);
      } catch {
        if (current()) setAuditFailed(true);
      }
    },
    [clerkUserId],
  );

  const reloadSecurity = useCallback(() => {
    void loadStatus();
    void loadAudit();
  }, [loadAudit, loadStatus]);

  const loadSessions = useCallback(
    async (signal?: AbortSignal) => {
      const owner = settingsOwner;
      if (!isSecuritySettingsOwnerCurrent(owner)) return;
      const request = ++sessionsRequest.current;
      const current = () =>
        request === sessionsRequest.current && isSecuritySettingsOwnerCurrent(owner);
      try {
        const next = await fetchAccountSessions(signal ?? owner.controller.signal, owner.account);
        if (!current() || signal?.aborted) return;
        setOwnedSessions({ owner, value: next });
        setSessionsError(null);
      } catch {
        if (signal?.aborted || !current()) return;
        setOwnedSessions(null);
        setSessionsError('Could not load your devices. Retry.');
      }
    },
    [settingsOwner],
  );

  const confirmRevokeSession = useCallback(
    (row: AccountSessionRow) => {
      const owner = settingsOwner;
      if (!isSecuritySettingsOwnerCurrent(owner) || !sessions?.sessions.includes(row)) return;
      if (
        singleRevokeIntent.current &&
        isSecuritySettingsOwnerCurrent(singleRevokeIntent.current.owner)
      )
        return;
      const intent = { owner, phase: 'prompt' as 'prompt' | 'request' };
      singleRevokeIntent.current = intent;
      const current = () =>
        singleRevokeIntent.current === intent && isSecuritySettingsOwnerCurrent(owner);
      const cancel = () => {
        if (singleRevokeIntent.current === intent && intent.phase === 'prompt') {
          singleRevokeIntent.current = null;
        }
      };
      Alert.alert(
        'Sign out this device?',
        `${formatSessionLabel(row)} will lose access to your AGI account immediately.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: cancel },
          {
            text: 'Sign out',
            style: 'destructive',
            onPress: () => {
              if (!current() || intent.phase !== 'prompt') return;
              intent.phase = 'request';
              const active = current;
              void (async () => {
                setRevokingSessionId(row.id);
                try {
                  await revokeAccountSession(row.id, owner.account, owner.controller.signal);
                  if (active()) await loadSessions();
                } catch {
                  if (!active()) return;
                  Alert.alert(
                    'Could not confirm device sign-out',
                    'The server may have received the request. The device list will be refreshed.',
                  );
                  await loadSessions();
                } finally {
                  if (active()) setRevokingSessionId(null);
                  if (singleRevokeIntent.current === intent) singleRevokeIntent.current = null;
                }
              })();
            },
          },
        ],
        { cancelable: true, onDismiss: cancel },
      );
    },
    [loadSessions, sessions, settingsOwner],
  );

  const confirmRevokeAllSessions = useCallback(() => {
    const account = captureCloudAccountEpoch();
    if (!account || account.ownerId !== clerkUserId) return;
    const request = ++revokeRequest.current;
    const current = () => request === revokeRequest.current && isCloudAccountEpochCurrent(account);
    const clerk = getDeviceAccountsClerk();
    const sessionHere = clerk ? activeDeviceSessionId(clerk) : null;

    const revokeEverySession = async () => {
      let request: 'unsent' | 'sent' | 'answered' = 'unsent';
      let endedHere: boolean;
      setRevokingAll(true);
      try {
        endedHere = await withStepUp('session.revoke_all', null, async (headers) => {
          if (!current()) throw new StepUpCancelledError();
          request = 'sent';
          try {
            return await revokeAllAccountSessions(headers, account);
          } catch (error) {
            if (error instanceof ApiHttpError) request = 'answered';
            else if (error instanceof CloudCredentialUnavailableError) request = 'unsent';
            throw error;
          }
        });
      } catch (revokeError) {
        if (!isStepUpCancelled(revokeError)) await sayNotEveryDevice(revokeError, request);
        return;
      } finally {
        if (current()) setRevokingAll(false);
      }
      clearUnsentCloudWork(account.ownerId);
      if (current()) await logOutOrReport(signOut({ endedByServer: endedHere !== false }));
    };

    const sayNotEveryDevice = async (error: unknown, request: 'unsent' | 'sent' | 'answered') => {
      // The session here can be over for a reason of its own, which says nothing about the others.
      const overHere =
        request !== 'answered' &&
        clerk !== null &&
        sessionHere !== null &&
        (await deviceSessionIsOver(clerk, sessionHere));
      if (overHere) {
        if (current()) await logOutOrReport(signOut({ endedByServer: true }));
        Alert.alert(
          t('auth:otherDevicesTitle'),
          t(request === 'sent' ? 'auth:otherDevicesUnconfirmed' : 'auth:otherDevicesStillSignedIn'),
        );
        return;
      }
      if (!current()) return;
      if (request !== 'sent') {
        Alert.alert('Could not log out of all devices', toUserMessage(error, 'Please try again.'));
        return;
      }
      Alert.alert(t('auth:everywhereUnconfirmedTitle'), t('auth:everywhereUnconfirmed'), [
        { text: 'Not now', style: 'cancel' },
        { text: 'Try again', onPress: () => void revokeEverySession() },
      ]);
      await loadSessions();
    };

    Alert.alert(
      'Log out of all devices?',
      'Every signed-in device, including this one, is signed out. You will need to sign in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log out everywhere',
          style: 'destructive',
          onPress: () => {
            if (!current()) return;
            void revokeEverySession();
          },
        },
      ],
    );
  }, [clerkUserId, loadSessions, signOut, t, withStepUp]);

  const openOwnedWebPage = useCallback(
    (url: string, browser: 'in-app' | 'system' = 'in-app') => {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== clerkUserId) return;
      void openWebAccountPage(url, browser);
    },
    [clerkUserId],
  );

  const passwordIntentVersion = passwordRequest.current;
  const handleChangePassword = useCallback(
    (change: PasswordChange) => {
      const account = passwordAccount;
      if (
        passwordIntentVersion !== passwordRequest.current ||
        !isCloudAccountEpochCurrent(account) ||
        account.ownerId !== clerkUserId ||
        clerkUser?.id !== account.ownerId
      )
        return;
      const request = ++passwordRequest.current;
      const current = () =>
        request === passwordRequest.current && isCloudAccountEpochCurrent(account);
      void (async () => {
        setChangingPassword(true);
        try {
          await withStepUp('password.change', null, (headers) => {
            if (!current()) throw new StepUpCancelledError();
            return changeAccountPassword(change, headers, account);
          });
          if (!current()) return;
          setPasswordAccount(null);
          Alert.alert(
            'Password changed',
            'Your account password has been updated and your other sessions were signed out.',
          );
          if (current() && clerkUser?.id === account.ownerId)
            await clerkUser.reload().catch(() => undefined);
        } catch (changeError) {
          if (!current() || isStepUpCancelled(changeError)) return;
          Alert.alert('Could not change password', toUserMessage(changeError, 'Please try again.'));
        } finally {
          if (current()) setChangingPassword(false);
        }
      })();
    },
    [clerkUser, clerkUserId, passwordAccount, passwordIntentVersion, withStepUp],
  );

  useEffect(() => {
    setOwnedStatus(null);
    setLoading(false);
    setError(null);
    auditRequest.current += 1;
    setAuditEntries(null);
    setAuditFailed(false);
    setOwnedSessions(null);
    setSessionsError(null);
    setRevokingSessionId(null);
  }, [clerkUserId, settingsOwner]);

  const [signInMethods, setSignInMethods] = useState<SignInMethods | null>(null);
  const [signInMethodsError, setSignInMethodsError] = useState(false);
  const signInRequest = useRef(0);
  const signInKeysRequest = useRef(0);

  const loadSignInMethods = useCallback((signal?: AbortSignal) => {
    const request = ++signInRequest.current;
    const current = () => request === signInRequest.current && !signal?.aborted;
    setSignInMethods(null);
    setSignInMethodsError(false);
    fetchSignInMethods(signal)
      .then((methods) => {
        if (current()) setSignInMethods(methods);
      })
      .catch(() => {
        if (current()) setSignInMethodsError(true);
      });
  }, []);

  const refreshSignInKeys = useCallback(async () => {
    const account = captureCloudAccountEpoch();
    if (!account || account.ownerId !== clerkUserId) return;
    const request = ++signInKeysRequest.current;
    const keys = await fetchSignInKeys();
    if (request !== signInKeysRequest.current || !isCloudAccountEpochCurrent(account)) return;
    setSignInMethods((methods) => (methods ? { ...methods, keys } : methods));
  }, [clerkUserId]);

  const retrySignInKeys = useCallback(() => {
    if (signInMethodsError) loadSignInMethods();
    else void refreshSignInKeys();
  }, [loadSignInMethods, refreshSignInKeys, signInMethodsError]);

  useEffect(() => {
    if (!isClerkSignedIn || appMode !== 'cloud') return;
    const controller = new AbortController();
    void loadStatus(controller.signal);
    void loadAudit(controller.signal);
    void loadSessions(controller.signal);
    loadSignInMethods(controller.signal);
    return () => controller.abort();
  }, [
    accountRevision,
    appMode,
    isClerkSignedIn,
    loadAudit,
    loadSessions,
    loadSignInMethods,
    loadStatus,
  ]);

  const passkeysPageOpen =
    passkeysOpen && appMode === 'cloud' && signInMethods?.keys.state !== 'unavailable';
  useEffect(() => {
    if (passkeysOpen && !passkeysPageOpen) setPasskeysOpen(false);
  }, [passkeysOpen, passkeysPageOpen]);

  const webPasskeys = useMemo<SignInKey[]>(() => {
    const passkeys = clerkUser?.id === clerkUserId ? clerkUser?.passkeys : undefined;
    if (!Array.isArray(passkeys)) return [];
    return passkeys.map((passkey): SignInKey => ({
      id: passkey.id,
      name: passkey.name?.trim() || 'Passkey',
      kind: 'passkey',
    }));
  }, [clerkUser, clerkUserId]);

  const scrollToDevices = useCallback(() => {
    scrollRef.current?.scrollTo({ y: Math.max(devicesOffset.current - 8, 0), animated: true });
  }, []);
  const trackDevicesOffset = useCallback((event: LayoutChangeEvent) => {
    devicesOffset.current = event.nativeEvent.layout.y;
  }, []);

  const groupedAuditEntries = useMemo(
    () => (auditEntries ? groupAuditEntries(auditEntries) : []),
    [auditEntries],
  );

  const twoFactorValue =
    appMode !== 'cloud'
      ? 'Cloud mode required'
      : loading || (!status && !error)
        ? 'Checking…'
        : error
          ? 'Unavailable'
          : status?.twoFactorEnabled
            ? 'On'
            : 'Off';

  const webPagesInApp = webAccountPagesInApp();
  const signInMethodRows =
    appMode !== 'cloud' || signInMethodsError || !signInMethods
      ? 1
      : signInMethods.identities.length;
  const showSignInMethods = webPagesInApp || signInMethodRows > 0;

  if (!isClerkLoaded || !isClerkSignedIn) {
    return (
      <SettingsScreenShell
        title={SECURITY_LOGIN_SCREEN_TITLE}
        help={{ docId: 'account-security', label: 'How account security works' }}
      >
        <CloudAccountRequired
          isLoading={!isClerkLoaded}
          onSignIn={() => router.push(beginCloudPostAuthIntent('cloud-account-security'))}
        />
      </SettingsScreenShell>
    );
  }

  return (
    <SettingsScreenShell
      title={SECURITY_LOGIN_SCREEN_TITLE}
      help={{ docId: 'account-security', label: 'How account security works' }}
      scrollRef={scrollRef}
    >
      {passwordModalOpen || passkeysPageOpen ? null : stepUpModal}
      <ChangePasswordModal
        key={
          passwordAccount
            ? `password:${passwordAccount.ownerId}:${passwordAccount.epoch}`
            : 'closed'
        }
        visible={passwordModalOpen}
        hasPassword={hasPassword}
        saving={changingPassword}
        onCancel={() => {
          if (passwordIntentVersion === passwordRequest.current) closePassword();
        }}
        onSubmit={handleChangePassword}
      >
        {passwordModalOpen ? stepUpModal : null}
      </ChangePasswordModal>
      {appMode !== 'cloud' ? (
        <CloudSyncBlockedBanner onSwitchToCloud={() => setAppMode('cloud')} />
      ) : null}

      {appMode === 'cloud' && hasOtherSignedInDevice(sessions) ? (
        <SecurityRecommendation onPress={scrollToDevices} />
      ) : null}

      <AskFromSiriSetting />
      <TwoFactorSection
        key={
          ownedStatus
            ? `two-factor:${ownedStatus.account.ownerId}:${ownedStatus.account.epoch}`
            : 'unavailable'
        }
        account={appMode === 'cloud' && status ? ownedStatus!.account : null}
        status={appMode === 'cloud' ? status : null}
        statusLabel={twoFactorValue}
        withStepUp={withStepUp}
        onChanged={reloadSecurity}
      />
      {webPagesInApp ? (
        <SettingsGroup>
          <SettingsRow
            label="Advanced Account Security"
            icon={ShieldCheck}
            onPress={() => openOwnedWebPage(WEB_SECURITY_PATH)}
            isLast
          />
        </SettingsGroup>
      ) : null}

      {showSignInMethods ? (
        <SettingsInfo
          title="Sign-in methods"
          body={
            webPagesInApp
              ? 'Add or remove sign-in methods on the web.'
              : 'The ways you can sign in to your account.'
          }
          icon={Fingerprint}
        />
      ) : null}
      {showSignInMethods ? (
        <SettingsGroup>
          {appMode !== 'cloud' ? (
            <SettingsRow
              label="Sign-in methods"
              icon={Fingerprint}
              value="Cloud mode required"
              isLast={!webPagesInApp}
            />
          ) : signInMethodsError ? (
            <SettingsRow
              label="Sign-in methods"
              icon={Fingerprint}
              value="Unavailable"
              isLast={!webPagesInApp}
            />
          ) : !signInMethods ? (
            <SettingsRow
              label="Sign-in methods"
              icon={Fingerprint}
              value="Checking…"
              isLast={!webPagesInApp}
            />
          ) : (
            <>
              {signInMethods.identities.map((identity, index) => (
                <SettingsRow
                  key={identity.id}
                  label={providerLabel(identity.provider)}
                  icon={KeyRound}
                  value={
                    identity.lastAuthenticatedAt
                      ? `Last used ${formatDaysAgo(identity.lastAuthenticatedAt)}`
                      : 'Linked'
                  }
                  isLast={!webPagesInApp && index === signInMethodRows - 1}
                />
              ))}
            </>
          )}
          {webPagesInApp ? (
            <SettingsRow
              label="Add or remove a sign-in method"
              icon={ExternalLink}
              value="Web"
              onPress={() => openOwnedWebPage(WEB_SECURITY_PATH)}
              isLast
            />
          ) : null}
        </SettingsGroup>
      ) : null}
      {appMode === 'cloud' ? (
        <PasskeysSection
          keys={signInMethodsError ? { state: 'failed' } : (signInMethods?.keys ?? null)}
          webKeys={webPasskeys}
          open={passkeysPageOpen}
          onOpenChange={setPasskeysOpen}
          ownerId={clerkUserId}
          withStepUp={withStepUp}
          stepUpModal={passkeysPageOpen ? stepUpModal : null}
          onRetry={retrySignInKeys}
          onChanged={() => void refreshSignInKeys()}
          onOpenWeb={() => openOwnedWebPage(WEB_SECURITY_PATH, webPagesInApp ? 'in-app' : 'system')}
        />
      ) : null}

      <SettingsGroup>
        <SettingsRow
          label={hasPassword ? 'Change password' : 'Set a password'}
          icon={KeyRound}
          value={changingPassword ? 'Saving…' : hasPassword ? 'Change' : 'Set'}
          onPress={
            appMode === 'cloud'
              ? () => {
                  const account = captureCloudAccountEpoch();
                  if (
                    !account ||
                    account.ownerId !== clerkUserId ||
                    clerkUser?.id !== account.ownerId
                  )
                    return;
                  passwordRequest.current += 1;
                  setChangingPassword(false);
                  setPasswordAccount(account);
                }
              : undefined
          }
          isLast
        />
      </SettingsGroup>

      <View testID="account-sessions-section" onLayout={trackDevicesOffset}>
        <SettingsInfo
          title="Sessions"
          body="Sign out any device you don’t recognize."
          icon={Smartphone}
        />
        <SettingsGroup>
          <SettingsRow
            label="Sign out after inactivity"
            icon={Timer}
            value={
              appMode !== 'cloud'
                ? 'Cloud mode required'
                : preferences.timeoutError && sessionTimeout === null
                  ? 'Unavailable'
                  : sessionTimeout === null
                    ? 'Checking…'
                    : savingTimeout
                      ? 'Saving…'
                      : formatSessionTimeout(sessionTimeout)
            }
            onPress={
              appMode === 'cloud' && sessionTimeout !== null && !savingTimeout
                ? () => void preferences.cycleTimeout()
                : undefined
            }
          />
          {preferences.timeoutError ? (
            <SettingsRow
              label={preferences.timeoutError}
              icon={Timer}
              value="Retry"
              onPress={savingTimeout ? undefined : preferences.retryTimeout}
            />
          ) : null}
          {appMode !== 'cloud' ? (
            <SettingsRow
              label="Devices"
              icon={Laptop}
              value="Cloud mode required"
              isLast={!webPagesInApp}
            />
          ) : sessionsError ? (
            <SettingsRow
              label="Devices"
              icon={Laptop}
              value="Unavailable · Retry"
              onPress={() => void loadSessions()}
            />
          ) : sessions === null ? (
            <SettingsRow label="Devices" icon={Laptop} value="Checking…" />
          ) : sessions.sessions.length === 0 ? (
            <SettingsRow label="No active devices" icon={Laptop} />
          ) : (
            <>
              {sessions.sessions.map((row) => (
                <SettingsRow
                  key={row.id}
                  label={formatSessionLabel(row)}
                  icon={row.isCurrent || isAppSession(row) ? Smartphone : Laptop}
                  value={
                    revokingSessionId === row.id
                      ? 'Signing out…'
                      : formatLastActive(row.lastActiveAt)
                  }
                  onPress={
                    row.isCurrent || revokingSessionId !== null
                      ? undefined
                      : () => confirmRevokeSession(row)
                  }
                />
              ))}
              {sessions.currentSessionKnown ? null : (
                <SettingsRow
                  label="This device could not be matched to a listed session"
                  icon={Smartphone}
                />
              )}
            </>
          )}
          {appMode === 'cloud' ? (
            <SettingsRow
              label="Log out of all devices"
              icon={LogOut}
              value={revokingAll ? 'Signing out…' : undefined}
              onPress={revokingAll ? undefined : confirmRevokeAllSessions}
              destructive
              isLast={!webPagesInApp}
            />
          ) : null}
          {webPagesInApp ? (
            <SettingsRow
              label="Open Web account"
              icon={ExternalLink}
              value="Web"
              onPress={() => openOwnedWebPage(WEB_ACCOUNT_PATH)}
              isLast
            />
          ) : null}
        </SettingsGroup>
      </View>

      <SettingsInfo
        title="Recent security activity"
        body="Sign-ins and account changes, newest first."
        icon={History}
      />
      <SettingsGroup>
        {appMode !== 'cloud' ? (
          <SettingsRow label="Activity" icon={History} value="Cloud mode required" isLast />
        ) : auditFailed ? (
          <SettingsRow
            label="Activity"
            icon={History}
            value="Unavailable · Retry"
            onPress={() => void loadAudit()}
            isLast
          />
        ) : auditEntries === null ? (
          <SettingsRow label="Activity" icon={History} value="Checking…" isLast />
        ) : auditEntries.length === 0 ? (
          <SettingsRow label="No activity recorded yet" icon={History} isLast />
        ) : (
          groupedAuditEntries.map((entry, index) => (
            <SettingsRow
              key={entry.id}
              label={
                entry.repeats > 1
                  ? `${formatAuditAction(entry.action)} ×${entry.repeats}`
                  : formatAuditAction(entry.action)
              }
              icon={History}
              value={formatAuditTime(entry.createdAt)}
              isLast={index === groupedAuditEntries.length - 1}
            />
          ))
        )}
      </SettingsGroup>

      {appMode === 'cloud' && lockdown !== null ? (
        <SettingsGroup>
          <SettingsSwitchRow
            label="Lockdown mode"
            description="Blocks connectors, web access, code execution and Deep Research."
            icon={Lock}
            value={lockdown}
            onValueChange={(next) => void preferences.changeLockdown(next)}
            disabled={savingLockdown}
            isLast
          />
        </SettingsGroup>
      ) : null}

      {preferences.lockdownError ? (
        <SettingsGroup>
          <SettingsRow
            label={preferences.lockdownError}
            icon={Lock}
            value="Retry lockdown"
            onPress={savingLockdown ? undefined : preferences.retryLockdown}
          />
        </SettingsGroup>
      ) : null}

      <SettingsInfo
        title="Managed on the web"
        body="Add passkeys and security keys on the web."
        icon={ShieldCheck}
      />
    </SettingsScreenShell>
  );
}
