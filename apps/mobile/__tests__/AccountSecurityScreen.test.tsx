/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockOpenInAppBrowser = jest.fn();
const mockOpenExternalUrl = jest.fn();
const mockFetchStatus = jest.fn();
const mockFetchSessionTimeout = jest.fn();
const mockSaveSessionTimeout = jest.fn();
const mockFetchLockdown = jest.fn();
const mockSaveLockdown = jest.fn();
const mockAuthListeners = new Set<
  (next: typeof mockAuthState, previous: typeof mockAuthState) => void
>();
const mockModeListeners = new Set<
  (next: { appMode: string }, previous: { appMode: string }) => void
>();
const mockFetchAuditLog = jest.fn();
const mockFetchAccountSessions = jest.fn();
const mockRevokeAccountSession = jest.fn();
const mockReloadUser = jest.fn();
const mockChangeAccountPassword = jest.fn();
const mockSetAppMode = jest.fn();
let mockAppMode: 'local' | 'cloud' = 'cloud';
let mockOwnerId = 'account-a';
let mockClerkPasskeys: { id: string; name: string | null }[] = [];
let mockStepUpModal: React.ReactElement | null = null;
let mockEpoch = 1;
const mockEpochListeners = new Set<() => void>();
const mockRevokeAll = jest.fn();
const mockTurnOffTwoFactor = jest.fn();
const mockStartSetup = jest.fn();
const mockFetchSignInMethods = jest.fn();
const mockFetchSignInKeys = jest.fn();
const mockRemoveSignInKey = jest.fn();
const mockScrollTo = jest.fn();
const mockCopySecret = jest.fn();
const mockWithStepUp = jest.fn();
const mockSignOut = jest.fn();
let mockClerkInstance: object | null = null;
let mockAuthState = {
  isClerkLoaded: true,
  isClerkSignedIn: true,
  clerkUserId: 'account-a' as string | null,
  signOut: mockSignOut,
};

jest.mock('expo-clipboard', () => ({
  setStringAsync: (...args: unknown[]) => mockCopySecret(...args),
}));

jest.mock('../src/features/auth/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: mockWithStepUp, modal: mockStepUpModal }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const icons = new Map<string, unknown>();
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        const key = String(name);
        if (!icons.has(key)) {
          icons.set(key, (props: Record<string, unknown>) => (
            <View {...props} testID={`icon-${key}`} />
          ));
        }
        return icons.get(key);
      },
    },
  );
});

jest.mock('../lib/safeOpenURL', () => ({
  openInAppBrowser: (...args: unknown[]) => mockOpenInAppBrowser(...args),
  openExternalUrl: (...args: unknown[]) => mockOpenExternalUrl(...args),
}));

jest.mock('../src/features/auth/store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof mockAuthState) => unknown) => selector(mockAuthState),
    {
      getState: () => mockAuthState,
      subscribe: (
        listener: (next: typeof mockAuthState, previous: typeof mockAuthState) => void,
      ) => {
        mockAuthListeners.add(listener);
        return () => mockAuthListeners.delete(listener);
      },
    },
  ),
}));

jest.mock('../src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => ({ ownerId: mockOwnerId, epoch: mockEpoch }),
  isCloudAccountEpochCurrent: (snapshot: { ownerId: string; epoch: number } | null) =>
    Boolean(snapshot && snapshot.ownerId === mockOwnerId && snapshot.epoch === mockEpoch),
  subscribeCloudAccountEpochChange: (listener: () => void) => {
    mockEpochListeners.add(listener);
    return () => mockEpochListeners.delete(listener);
  },
}));

jest.mock('../src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: Object.assign(
    (
      selector: (state: {
        appMode: 'local' | 'cloud';
        setAppMode: typeof mockSetAppMode;
      }) => unknown,
    ) => selector({ appMode: mockAppMode, setAppMode: mockSetAppMode }),
    {
      getState: () => ({ appMode: mockAppMode, setAppMode: mockSetAppMode }),
      subscribe: (listener: (next: { appMode: string }, previous: { appMode: string }) => void) => {
        mockModeListeners.add(listener);
        return () => mockModeListeners.delete(listener);
      },
    },
  ),
}));

jest.mock('@clerk/expo', () => ({
  useUser: () => ({
    user: {
      id: mockOwnerId,
      passwordEnabled: true,
      reload: mockReloadUser,
      passkeys: mockClerkPasskeys,
    },
  }),
  useSession: () => ({ session: null }),
  getClerkInstance: () => mockClerkInstance,
}));

jest.mock('../lib/biometricFlagStore', () => ({
  useBiometricFlag: (selector: (state: { hydrated: boolean; enabled: boolean }) => unknown) =>
    selector({ hydrated: true, enabled: false }),
}));

jest.mock('../src/features/settings/account-security/service', () => ({
  fetchAccountSecurityStatus: (...args: unknown[]) => mockFetchStatus(...args),
  fetchSessionTimeout: (...args: unknown[]) => mockFetchSessionTimeout(...args),
  saveSessionTimeout: (...args: unknown[]) => mockSaveSessionTimeout(...args),
  fetchAuditLog: (...args: unknown[]) => mockFetchAuditLog(...args),
  fetchAccountSessions: (...args: unknown[]) => mockFetchAccountSessions(...args),
  revokeAccountSession: (...args: unknown[]) => mockRevokeAccountSession(...args),
  changeAccountPassword: (...args: unknown[]) => mockChangeAccountPassword(...args),
  groupAuditEntries: jest.requireActual('../src/features/settings/account-security/service')
    .groupAuditEntries,
  DEFAULT_SESSION_TIMEOUT: 0,
  WEB_SECURITY_PATH: '/settings/security',
  fetchLockdownMode: (...args: unknown[]) => mockFetchLockdown(...args),
  saveLockdownMode: (...args: unknown[]) => mockSaveLockdown(...args),
  revokeAllAccountSessions: (...args: unknown[]) => mockRevokeAll(...args),
  startAuthenticatorSetup: (...args: unknown[]) => mockStartSetup(...args),
  verifyAuthenticatorCode: jest.fn(),
  regenerateBackupCodes: jest.fn(),
  turnOffTwoFactor: (...args: unknown[]) => mockTurnOffTwoFactor(...args),
  fetchSignInMethods: (...args: unknown[]) => mockFetchSignInMethods(...args),
  fetchSignInKeys: (...args: unknown[]) => mockFetchSignInKeys(...args),
  removeSignInKey: (...args: unknown[]) => mockRemoveSignInKey(...args),
}));

jest.mock('../src/features/settings/Common', () => {
  const { Pressable, Text, View } = require('react-native');
  const { useEffect } = require('react');
  return {
    SettingsScreenShell: ({
      title,
      children,
      scrollRef,
    }: {
      title: string;
      children: React.ReactNode;
      scrollRef?: { current: unknown };
    }) => {
      useEffect(() => {
        if (scrollRef)
          scrollRef.current = { scrollTo: (...args: unknown[]) => mockScrollTo(...args) };
      }, [scrollRef]);
      return (
        <View>
          <Text>{title}</Text>
          {children}
        </View>
      );
    },
    SettingsInfo: ({ title, body }: { title: string; body: string }) => (
      <View>
        <Text>{title}</Text>
        <Text>{body}</Text>
      </View>
    ),
    SettingsGroup: ({ children, footnote }: { children: React.ReactNode; footnote?: string }) => (
      <View>
        {children}
        {footnote ? <Text>{footnote}</Text> : null}
      </View>
    ),
    SettingsRow: ({
      label,
      icon: Icon,
      value,
      onPress,
    }: {
      label: string;
      icon?: () => React.ReactElement | null;
      value?: string;
      onPress?: () => void;
    }) => (
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={value ? `${label}. ${value}` : label}
        onPress={onPress}
      >
        {Icon ? <Icon /> : null}
        <Text>{label}</Text>
        {value ? <Text>{value}</Text> : null}
      </Pressable>
    ),
    CloudAccountRequired: ({
      isLoading,
      onSignIn,
    }: {
      isLoading: boolean;
      onSignIn: () => void;
    }) => (
      <Pressable accessibilityLabel="Sign in to AGI Cloud" onPress={onSignIn}>
        <Text>{isLoading ? 'Checking AGI Cloud account…' : 'Sign in to AGI Cloud'}</Text>
      </Pressable>
    ),
    CloudSyncBlockedBanner: ({ onSwitchToCloud }: { onSwitchToCloud: () => void }) => (
      <Pressable accessibilityLabel="Switch to AGI Cloud" onPress={onSwitchToCloud}>
        <Text>Chat is set to Local Mode</Text>
      </Pressable>
    ),
    SettingsSwitchRow: ({
      label,
      value,
      onValueChange,
      disabled,
    }: {
      label: string;
      value: boolean;
      onValueChange: (next: boolean) => void;
      disabled?: boolean;
    }) => (
      <Pressable
        disabled={disabled}
        onPress={() => onValueChange(!value)}
        accessibilityLabel={`${label}. ${value ? 'On' : 'Off'}`}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock('@/src/features/siri', () => ({ AskFromSiriSetting: () => null }));

import { ownerHandler } from '../test-utils/ownerProps';
import { withSignInService } from '../test-utils/clerkDouble';
import { ApiHttpError, CloudCredentialUnavailableError } from '../services/apiErrors';
import { StepUpCancelledError } from '../src/features/auth/services/stepUp';

const WORK_LAPTOP_KEY = { id: 'key-1', name: 'Work laptop', kind: 'passkey' } as const;
const HARDWARE_KEY = { id: 'key-2', name: 'Desk key', kind: 'security_key' } as const;

const AccountSecurityScreen = require('../src/features/settings/account-security')
  .default as typeof import('../src/features/settings/account-security').default;

describe('Mobile Account Security screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppMode = 'cloud';
    mockOwnerId = 'account-a';
    mockClerkPasskeys = [];
    mockStepUpModal = null;
    mockEpoch = 1;
    mockEpochListeners.clear();
    mockModeListeners.clear();
    mockAuthListeners.clear();
    mockFetchLockdown.mockResolvedValue(false);
    mockSaveLockdown.mockResolvedValue(undefined);
    mockReloadUser.mockResolvedValue(undefined);
    mockWithStepUp.mockImplementation(async (_action, _resource, send) => send({}));
    mockFetchSignInMethods.mockResolvedValue({
      identities: [{ id: 'identity-1', provider: 'clerk', lastAuthenticatedAt: null }],
      keys: { state: 'listed', items: [WORK_LAPTOP_KEY] },
    });
    mockFetchSignInKeys.mockResolvedValue({ state: 'listed', items: [WORK_LAPTOP_KEY] });
    mockRemoveSignInKey.mockResolvedValue(undefined);
    mockAuthState = {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'account-a',
      signOut: mockSignOut,
    };
    mockFetchStatus.mockResolvedValue({ twoFactorEnabled: true, backupCodesReady: true });
    mockFetchSessionTimeout.mockResolvedValue(60);
    mockSaveSessionTimeout.mockResolvedValue(undefined);
    mockFetchAuditLog.mockResolvedValue([]);
    mockFetchAccountSessions.mockResolvedValue({
      sessions: [
        {
          id: 'sess_mobile',
          device: 'iPhone',
          browser: null,
          location: null,
          lastActiveAt: new Date().toISOString(),
          isCurrent: true,
        },
        {
          id: 'sess_laptop',
          device: 'Macintosh',
          browser: 'Chrome 141',
          location: null,
          lastActiveAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
          isCurrent: false,
        },
      ],
      currentSessionKnown: true,
    });
    mockRevokeAccountSession.mockResolvedValue(undefined);
  });

  describe('web account pages', () => {
    let platform: jest.ReplaceProperty<'OS', typeof Platform.OS> | null = null;

    afterEach(() => {
      platform?.restore();
      platform = null;
    });

    it('renders authoritative factor and current-session state with bounded Web handoffs', async () => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() => expect(screen.getByLabelText('Backup codes. Ready')).toBeTruthy());
      expect(screen.getByLabelText('Authenticator app. On')).toBeTruthy();
      await waitFor(() =>
        expect(screen.getByLabelText('Passkeys and security keys. 1')).toBeTruthy(),
      );
      expect(screen.queryByLabelText('Work laptop. Passkey')).toBeNull();
      expect(screen.getByLabelText('Add or remove a sign-in method. Web')).toBeTruthy();
      expect(screen.getByText('Add or remove sign-in methods on the web.')).toBeTruthy();

      expect(screen.queryByLabelText('Open Web security. Web')).toBeNull();
      fireEvent.press(screen.getByLabelText('Advanced Account Security'));
      fireEvent.press(screen.getByLabelText('Open Web account. Web'));

      expect(mockOpenInAppBrowser).toHaveBeenNthCalledWith(
        1,
        'https://agiworkforce.com/settings/security?from=mobile',
      );
      expect(mockOpenInAppBrowser).toHaveBeenNthCalledWith(
        2,
        'https://agiworkforce.com/settings/account?from=mobile',
      );
      expect(screen.queryByLabelText(/^App Lock/)).toBeNull();
    });

    it('keeps adding a passkey in the in-app sheet on Android', async () => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. 1'));
      fireEvent.press(await screen.findByLabelText('Add a passkey or security key. Web'));

      expect(mockOpenInAppBrowser).toHaveBeenCalledWith(
        'https://agiworkforce.com/settings/security?from=mobile',
      );
      expect(mockOpenExternalUrl).not.toHaveBeenCalled();
    });

    it('opens no web account page inside the app on iOS and keeps the native rows', async () => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() =>
        expect(screen.getByLabelText('Passkeys and security keys. 1')).toBeTruthy(),
      );
      expect(screen.getByLabelText('AGI account. Linked')).toBeTruthy();
      expect(screen.getByLabelText('Log out of all devices')).toBeTruthy();
      expect(screen.getByLabelText('Change password. Change')).toBeTruthy();
      expect(screen.queryByLabelText('Advanced Account Security')).toBeNull();
      expect(screen.queryByLabelText('Add or remove a sign-in method. Web')).toBeNull();
      expect(screen.queryByLabelText('Open Web account. Web')).toBeNull();
      expect(screen.getByText('The ways you can sign in to your account.')).toBeTruthy();
      expect(screen.queryByText('Add or remove sign-in methods on the web.')).toBeNull();
      expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
    });

    it('leaves out the sign-in methods heading on iOS when there is no method to list', async () => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'listed', items: [WORK_LAPTOP_KEY] },
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() =>
        expect(screen.getByLabelText('Passkeys and security keys. 1')).toBeTruthy(),
      );
      await waitFor(() => expect(screen.queryByLabelText('Sign-in methods. Checking…')).toBeNull());
      expect(screen.queryByText('Sign-in methods')).toBeNull();
      expect(screen.queryByText('The ways you can sign in to your account.')).toBeNull();
    });
  });

  it('names the account sign-in for the reader, never the sign-in vendor', async () => {
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('AGI account')).toBeTruthy());
    expect(screen.queryByText('Clerk')).toBeNull();
  });

  it('leaves App Lock to Safety, since it protects the device and needs no account', async () => {
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByLabelText('Backup codes. Ready')).toBeTruthy());
    expect(screen.queryByText('App Lock')).toBeNull();
    expect(screen.queryByText('Device protection')).toBeNull();
  });

  it('does not fetch Cloud security state while the app is in Local Mode', () => {
    mockAppMode = 'local';
    const screen = render(<AccountSecurityScreen />);

    expect(screen.getByText('Chat is set to Local Mode')).toBeTruthy();
    expect(mockFetchStatus).not.toHaveBeenCalled();
    expect(mockFetchSessionTimeout).not.toHaveBeenCalled();
    expect(mockFetchAuditLog).not.toHaveBeenCalled();
    expect(mockFetchAccountSessions).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Devices. Cloud mode required')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Switch to AGI Cloud'));
    expect(mockSetAppMode).toHaveBeenCalledWith('cloud');
  });

  it('shows the account session timeout and recent activity in Cloud Mode', async () => {
    mockFetchSessionTimeout.mockResolvedValue(30);
    mockFetchAuditLog.mockResolvedValue([
      { id: 'a1', action: 'login_success', ipAddress: null, createdAt: '2026-07-31T18:00:00.000Z' },
      {
        id: 'a2',
        action: 'rate_limit_exceeded',
        ipAddress: null,
        createdAt: '2026-07-31T17:59:00.000Z',
      },
      {
        id: 'a3',
        action: 'rate_limit_exceeded',
        ipAddress: null,
        createdAt: '2026-07-31T17:58:00.000Z',
      },
    ]);

    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('Sign out after inactivity')).toBeTruthy());
    expect(screen.getByText('30 minutes')).toBeTruthy();
    expect(screen.getByText('Change password')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Rate limit exceeded ×2')).toBeTruthy());
    expect(screen.getByText('Login success')).toBeTruthy();
  });

  it('says activity is unavailable when only the history request fails, and retries it', async () => {
    mockFetchAuditLog.mockRejectedValue(new Error('offline'));

    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByLabelText('Backup codes. Ready')).toBeTruthy());
    await waitFor(() =>
      expect(screen.getByLabelText('Activity. Unavailable · Retry')).toBeTruthy(),
    );
    expect(screen.queryByText('No activity recorded yet')).toBeNull();

    mockFetchAuditLog.mockResolvedValue([
      {
        id: 'a1',
        action: 'login_success',
        ipAddress: null,
        createdAt: '2026-07-31T18:00:00.000Z',
      },
    ]);
    fireEvent.press(screen.getByLabelText('Activity. Unavailable · Retry'));

    await waitFor(() => expect(screen.getByText('Login success')).toBeTruthy());
    expect(screen.queryByLabelText('Activity. Unavailable · Retry')).toBeNull();
  });

  it('still reports a genuinely empty history as no recorded activity', async () => {
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('No activity recorded yet')).toBeTruthy());
    expect(screen.queryByLabelText('Activity. Unavailable · Retry')).toBeNull();
  });

  it('reloads the timeout after an unconfirmed save', async () => {
    mockSaveSessionTimeout.mockRejectedValue(new Error('nope'));
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('1 hour')).toBeTruthy());
    fireEvent.press(screen.getByText('Sign out after inactivity'));

    await waitFor(() =>
      expect(mockSaveSessionTimeout).toHaveBeenCalledWith(
        120,
        expect.objectContaining({ accountEpoch: { ownerId: 'account-a', epoch: 1 } }),
      ),
    );
    await waitFor(() => expect(screen.getByText('1 hour')).toBeTruthy());
  });

  it('lists the account devices the server reports and marks this device', async () => {
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('iPhone (this device)')).toBeTruthy());
    expect(screen.getByLabelText('Macintosh · Chrome 141. 3h ago')).toBeTruthy();
    expect(screen.getByLabelText('iPhone (this device). Active now').props.accessibilityRole).toBe(
      undefined,
    );
  });

  describe('naming this app in the device list', () => {
    const { parseAccountSessions } = jest.requireActual(
      '../src/features/settings/account-security/service',
    ) as typeof import('../src/features/settings/account-security/service');

    const laptopRow = {
      id: 'sess_laptop',
      device: 'Macintosh',
      browser: 'Chrome 141',
      os: 'macos',
      surface: 'web',
      location: null,
      lastActiveAt: new Date().toISOString(),
      isCurrent: false,
    };

    function listServerRows(...rows: Array<Record<string, unknown>>) {
      mockFetchAccountSessions.mockResolvedValue(
        parseAccountSessions({ sessions: [...rows, laptopRow], currentSessionKnown: true }),
      );
    }

    it('names this app and its platform instead of the HTTP library on Android', async () => {
      listServerRows({
        id: 'sess_phone',
        device: 'Mobile device',
        browser: 'OkHttp 5.4.0',
        os: 'android',
        surface: 'mobile',
        location: 'Austin',
        lastActiveAt: new Date().toISOString(),
        isCurrent: true,
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() =>
        expect(screen.getByText('AGI Mobile on Android · Austin (this device)')).toBeTruthy(),
      );
      expect(screen.queryByText(/OkHttp/)).toBeNull();
      expect(screen.queryByText(/Mobile device/)).toBeNull();
    });

    it('names this app alone when the platform is not recorded', async () => {
      listServerRows({
        id: 'sess_phone',
        device: 'Mobile device',
        browser: 'OkHttp 5.4.0',
        location: null,
        lastActiveAt: new Date().toISOString(),
        isCurrent: true,
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() => expect(screen.getByText('AGI Mobile (this device)')).toBeTruthy());
      expect(screen.queryByText(/OkHttp/)).toBeNull();
    });

    it('names this app on iOS and in the sign-out confirmation of another phone', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      listServerRows({
        id: 'sess_ios',
        device: 'iPhone',
        browser: 'CFNetwork 1568.100.1',
        os: 'ios',
        surface: 'mobile',
        location: null,
        lastActiveAt: new Date().toISOString(),
        isCurrent: false,
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() => expect(screen.getByText('AGI Mobile on iOS')).toBeTruthy());
      fireEvent.press(screen.getByLabelText('AGI Mobile on iOS. Active now'));

      expect(alertSpy.mock.calls.at(-1)?.[1]).toBe(
        'AGI Mobile on iOS will lose access to your AGI account immediately.',
      );
      alertSpy.mockRestore();
    });

    it('names this app when only the HTTP library identifies it', async () => {
      listServerRows({
        id: 'sess_phone',
        device: 'Mobile device',
        browser: 'okhttp/4.12.0',
        os: 'android',
        location: null,
        lastActiveAt: new Date().toISOString(),
        isCurrent: true,
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() =>
        expect(screen.getByText('AGI Mobile on Android (this device)')).toBeTruthy(),
      );
    });

    it('keeps a desktop client that reports a library agent reading as it did', async () => {
      listServerRows({
        id: 'sess_desktop',
        device: 'Mac',
        browser: 'CFNetwork 1568.100.1',
        os: 'macos',
        surface: 'desktop',
        location: null,
        lastActiveAt: new Date().toISOString(),
        isCurrent: false,
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() => expect(screen.getByText('Mac · CFNetwork 1568.100.1')).toBeTruthy());
      expect(screen.queryByText(/AGI Mobile/)).toBeNull();
    });

    it('draws another phone running this app with the phone icon', async () => {
      listServerRows({
        id: 'sess_ios',
        device: 'iPhone',
        browser: 'CFNetwork 1568.100.1',
        os: 'ios',
        surface: 'mobile',
        location: null,
        lastActiveAt: new Date().toISOString(),
        isCurrent: false,
      });
      const screen = render(<AccountSecurityScreen />);

      const row = await screen.findByLabelText('AGI Mobile on iOS. Active now');
      expect(within(row).queryByTestId('icon-Smartphone')).toBeTruthy();
      expect(within(row).queryByTestId('icon-Laptop')).toBeNull();
    });

    it('leaves a desktop browser session reading as it did', async () => {
      listServerRows({
        id: 'sess_phone',
        device: 'Mobile device',
        browser: 'OkHttp 5.4.0',
        os: 'android',
        surface: 'mobile',
        location: null,
        lastActiveAt: new Date().toISOString(),
        isCurrent: true,
      });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() => expect(screen.getByText('Macintosh · Chrome 141')).toBeTruthy());
    });
  });

  it('revokes another device only after an explicit confirmation, then re-reads the list', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('Macintosh · Chrome 141')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('Macintosh · Chrome 141. 3h ago'));

    expect(mockRevokeAccountSession).not.toHaveBeenCalled();
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as Array<{
      text?: string;
      onPress?: () => void;
    }>;
    await act(async () => {
      buttons.find((button) => button.text === 'Sign out')?.onPress?.();
    });

    await waitFor(() =>
      expect(mockRevokeAccountSession).toHaveBeenCalledWith(
        'sess_laptop',
        { ownerId: 'account-a', epoch: 1 },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(mockFetchAccountSessions).toHaveBeenCalledTimes(2));
    alertSpy.mockRestore();
  });

  it('does not show raw account-provider failures when device revocation fails', async () => {
    mockRevokeAccountSession.mockRejectedValueOnce(
      new Error('Private session token failed at /internal/revoke'),
    );
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByText('Macintosh · Chrome 141')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('Macintosh · Chrome 141. 3h ago'));
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as Array<{
      text?: string;
      onPress?: () => void;
    }>;
    await act(async () => buttons.find((button) => button.text === 'Sign out')?.onPress?.());

    expect(alertSpy).toHaveBeenLastCalledWith(
      'Could not confirm device sign-out',
      "We couldn't confirm this. Refreshing your devices.",
    );
    alertSpy.mockRestore();
  });

  it('says the device list is unavailable instead of showing no other devices', async () => {
    mockFetchAccountSessions.mockRejectedValue(new Error('offline'));
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() => expect(screen.getByLabelText('Devices. Unavailable · Retry')).toBeTruthy());
    expect(screen.queryByText('No active devices')).toBeNull();

    mockFetchAccountSessions.mockResolvedValue({ sessions: [], currentSessionKnown: true });
    fireEvent.press(screen.getByLabelText('Devices. Unavailable · Retry'));
    await waitFor(() => expect(screen.getByText('No active devices')).toBeTruthy());
  });

  it('discloses when the server could not match this device to a listed session', async () => {
    mockFetchAccountSessions.mockResolvedValue({
      sessions: [
        {
          id: 'sess_laptop',
          device: 'Macintosh',
          browser: null,
          location: null,
          lastActiveAt: null,
          isCurrent: false,
        },
      ],
      currentSessionKnown: false,
    });
    const screen = render(<AccountSecurityScreen />);

    await waitFor(() =>
      expect(screen.getByText("This device isn't in the list of sessions")).toBeTruthy(),
    );
    expect(screen.getByLabelText('Macintosh. Unknown')).toBeTruthy();
  });

  it('sign-in gates direct route access before any account request', () => {
    mockAuthState = {
      isClerkLoaded: true,
      isClerkSignedIn: false,
      clerkUserId: null,
      signOut: mockSignOut,
    };
    const screen = render(<AccountSecurityScreen />);

    fireEvent.press(screen.getByLabelText('Sign in to AGI Cloud'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-account-security' },
    });
    expect(mockFetchStatus).not.toHaveBeenCalled();
    expect(mockFetchAccountSessions).not.toHaveBeenCalled();
  });
  it('does not report a failure when every session was revoked but this phone could not end its own', async () => {
    mockRevokeAll.mockResolvedValue(undefined);
    mockSignOut.mockRejectedValue(new Error('session already revoked'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);
    await waitFor(() => expect(screen.getByText('Log out of all devices')).toBeTruthy());
    fireEvent.press(screen.getByText('Log out of all devices'));
    const confirm = alertSpy.mock.calls
      .at(-1)?.[2]
      ?.find((button) => button.text === 'Log out everywhere');

    await act(async () => {
      confirm?.onPress?.();
    });

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(mockRevokeAll).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalledWith(
      'Could not log out of all devices',
      expect.anything(),
    );
    alertSpy.mockRestore();
    warn.mockRestore();
  });

  describe('when nobody answers whether every device was logged out', () => {
    const UNANSWERED = new TypeError('Network request failed');

    async function pressLogOutEverywhere(alertSpy: jest.SpyInstance) {
      const screen = render(<AccountSecurityScreen />);
      await waitFor(() => expect(screen.getByText('Log out of all devices')).toBeTruthy());
      fireEvent.press(screen.getByText('Log out of all devices'));
      const buttons = alertSpy.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
      await act(async () => {
        buttons.find((button) => button.text === 'Log out everywhere')?.onPress?.();
      });
    }

    function hereIs(state: 'over' | 'alive') {
      const clerk = {
        session: { id: 'sess_here' },
        client: { signedInSessions: state === 'alive' ? [{ id: 'sess_here' }] : [] },
        setActive: jest.fn(),
      };
      withSignInService(clerk);
      mockClerkInstance = clerk;
    }

    afterEach(() => {
      mockClerkInstance = null;
    });

    it('logs out here when this session is over, and says the others are not confirmed', async () => {
      hereIs('over');
      mockRevokeAll.mockRejectedValue(UNANSWERED);
      mockSignOut.mockResolvedValue(undefined);
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());

      await pressLogOutEverywhere(alertSpy);

      await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ endedByServer: true }));
      expect(alertSpy).toHaveBeenLastCalledWith(
        'Check your other devices',
        expect.stringContaining(
          "You're logged out here, but we couldn't confirm your other devices. Sign in to check them.",
        ),
      );
      alertSpy.mockRestore();
    });

    it('stays signed in here when this session is alive, and offers another try', async () => {
      hereIs('alive');
      mockRevokeAll.mockRejectedValueOnce(UNANSWERED);
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());

      await pressLogOutEverywhere(alertSpy);

      await waitFor(() =>
        expect(alertSpy).toHaveBeenLastCalledWith(
          'We could not confirm that your devices are logged out',
          expect.any(String),
          expect.arrayContaining([expect.objectContaining({ text: 'Try again' })]),
        ),
      );
      expect(mockSignOut).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('says the others are still signed in when the session here had ended before the request', async () => {
      hereIs('over');
      mockRevokeAll.mockRejectedValue(new CloudCredentialUnavailableError());
      mockSignOut.mockResolvedValue(undefined);
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());

      await pressLogOutEverywhere(alertSpy);

      await waitFor(() =>
        expect(alertSpy).toHaveBeenLastCalledWith(
          'Check your other devices',
          expect.stringContaining(
            "Your other devices weren't logged out. Sign in and log them out again.",
          ),
        ),
      );
      alertSpy.mockRestore();
    });
  });

  it('rejects an old revoke-all confirmation after A to B to A', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);
    await waitFor(() => expect(screen.getByText('Log out of all devices')).toBeTruthy());
    fireEvent.press(screen.getByText('Log out of all devices'));
    const confirm = alertSpy.mock.calls
      .at(-1)?.[2]
      ?.find((button) => button.text === 'Log out everywhere');
    expect(confirm?.onPress).toBeDefined();
    await act(async () => {
      mockEpoch += 2;
      mockEpochListeners.forEach((listener) => listener());
      confirm?.onPress?.();
    });
    expect(mockRevokeAll).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('rejects an old disable-factor confirmation after account replacement', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);
    await waitFor(() => expect(screen.getByText('Turn off two-factor')).toBeTruthy());
    fireEvent.press(screen.getByText('Turn off two-factor'));
    const confirm = alertSpy.mock.calls.at(-1)?.[2]?.find((button) => button.text === 'Turn off');
    expect(confirm?.onPress).toBeDefined();
    await act(async () => {
      mockEpoch += 1;
      mockEpochListeners.forEach((listener) => listener());
      confirm?.onPress?.();
    });
    expect(mockTurnOffTwoFactor).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('closes password input rather than carrying it into a replacement epoch', async () => {
    const screen = render(<AccountSecurityScreen />);
    fireEvent.press(screen.getByText('Change password'));
    fireEvent.changeText(screen.getByLabelText('New password'), 'fixture-password');
    expect(screen.getByLabelText('New password').props.value).toBe('fixture-password');
    await act(async () => {
      mockEpoch += 2;
      mockEpochListeners.forEach((listener) => listener());
    });
    expect(screen.queryByLabelText('New password')).toBeNull();
    fireEvent.press(screen.getByText('Change password'));
    expect(screen.getByLabelText('New password').props.value).toBe('');
    expect(mockChangeAccountPassword).not.toHaveBeenCalled();
  });

  it('does not resend a factor mutation after its step-up wait crosses an epoch', async () => {
    let resume!: () => void;
    const gate = new Promise<void>((resolve) => {
      resume = resolve;
    });
    mockWithStepUp.mockImplementation(async (_action, _resource, send) => {
      await gate;
      return send({ 'x-step-up-token': 'fixture-grant' });
    });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);
    await waitFor(() => expect(screen.getByText('Turn off two-factor')).toBeTruthy());
    fireEvent.press(screen.getByText('Turn off two-factor'));
    await act(async () => {
      alertSpy.mock.calls
        .at(-1)?.[2]
        ?.find((button) => button.text === 'Turn off')
        ?.onPress?.();
    });
    expect(mockWithStepUp).toHaveBeenCalledTimes(1);
    await act(async () => {
      mockEpoch += 2;
      mockEpochListeners.forEach((listener) => listener());
      resume();
      await gate;
    });
    expect(mockTurnOffTwoFactor).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('does not publish a setup secret returned to an obsolete account stage', async () => {
    mockFetchStatus.mockResolvedValue({
      twoFactorEnabled: false,
      backupCodesReady: false,
      enrollmentAvailable: true,
    });
    let finish!: (value: { secret: string; otpauthUrl: string }) => void;
    mockStartSetup.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const screen = render(<AccountSecurityScreen />);
    await waitFor(() => expect(screen.getByText('Set up authenticator app')).toBeTruthy());
    fireEvent.press(screen.getByText('Set up authenticator app'));
    await waitFor(() => expect(mockStartSetup).toHaveBeenCalledTimes(1));
    await act(async () => {
      mockEpoch += 2;
      mockEpochListeners.forEach((listener) => listener());
      finish({ secret: 'fixture-setup-secret', otpauthUrl: 'fixture-url' });
    });
    expect(screen.queryByText('fixture-setup-secret')).toBeNull();
    expect(screen.queryByLabelText('Authenticator code')).toBeNull();
  });

  it('does not copy a setup secret through an obsolete stage callback', async () => {
    mockFetchStatus.mockResolvedValue({
      twoFactorEnabled: false,
      backupCodesReady: false,
      enrollmentAvailable: true,
    });
    mockStartSetup.mockResolvedValueOnce({
      secret: 'fixture-setup-secret',
      otpauthUrl: 'fixture-url',
    });
    const screen = render(<AccountSecurityScreen />);
    fireEvent.press(await screen.findByText('Set up authenticator app'));
    const copy = ownerHandler(await screen.findByLabelText('Copy setup key'), 'onPress');
    await act(async () => {
      mockEpoch += 2;
      mockEpochListeners.forEach((listener) => listener());
      copy();
    });
    expect(mockCopySecret).not.toHaveBeenCalled();
  });

  it('does not make a failed timeout read editable through a fallback', async () => {
    mockFetchSessionTimeout.mockRejectedValueOnce(new Error('offline'));
    const screen = render(<AccountSecurityScreen />);
    await waitFor(() =>
      expect(screen.getByLabelText('Sign out after inactivity. Unavailable')).toBeTruthy(),
    );
    fireEvent.press(screen.getByText('Sign out after inactivity'));
    expect(mockSaveSessionTimeout).not.toHaveBeenCalled();
  });

  it('does not roll an old timeout failure into the replacement account', async () => {
    let reject!: (error: Error) => void;
    mockSaveSessionTimeout.mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    const screen = render(<AccountSecurityScreen />);
    fireEvent.press(await screen.findByLabelText('Sign out after inactivity. 1 hour'));
    await act(async () => {
      mockOwnerId = 'account-b';
      mockAuthState.clerkUserId = 'account-b';
      mockEpoch += 1;
      mockFetchSessionTimeout.mockResolvedValue(15);
      mockEpochListeners.forEach((listener) => listener());
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Sign out after inactivity. 15 minutes')).toBeTruthy(),
    );
    await act(async () => {
      reject(new Error('old write failed'));
    });
    expect(screen.getByLabelText('Sign out after inactivity. 15 minutes')).toBeTruthy();
    fireEvent.press(screen.getByText('Sign out after inactivity'));
    await waitFor(() =>
      expect(mockSaveSessionTimeout).toHaveBeenLastCalledWith(
        30,
        expect.objectContaining({ accountEpoch: { ownerId: 'account-b', epoch: 2 } }),
      ),
    );
  });

  it('serializes timeout saves and uses the read receipt rather than optimistic rollback', async () => {
    let finish!: () => void;
    mockSaveSessionTimeout.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const screen = render(<AccountSecurityScreen />);
    const row = await screen.findByLabelText('Sign out after inactivity. 1 hour');
    fireEvent.press(row);
    fireEvent.press(screen.getByText('Sign out after inactivity'));
    expect(mockSaveSessionTimeout).toHaveBeenCalledTimes(1);
    mockFetchSessionTimeout.mockResolvedValue(480);
    await act(async () => {
      finish();
    });
    await waitFor(() =>
      expect(screen.getByLabelText('Sign out after inactivity. 8 hours')).toBeTruthy(),
    );
  });

  it('does not retain lockdown from a previous account while its replacement loads', async () => {
    mockFetchLockdown.mockResolvedValueOnce(true);
    const screen = render(<AccountSecurityScreen />);
    await screen.findByLabelText('Lockdown mode. On');
    await act(async () => {
      mockOwnerId = 'account-b';
      mockAuthState.clerkUserId = 'account-b';
      mockEpoch += 1;
      mockFetchLockdown.mockReturnValue(new Promise(() => {}));
      mockEpochListeners.forEach((listener) => listener());
    });
    expect(screen.queryByText('Lockdown mode')).toBeNull();
  });

  it.each(['epoch', 'mode', 'auth', 'unmount'])(
    'retires a single-device confirmation on %s',
    async (boundary) => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Macintosh · Chrome 141. 3h ago'));
      const confirm = alertSpy.mock.calls.at(-1)?.[2]?.find((button) => button.text === 'Sign out');
      if (boundary === 'unmount') {
        await act(async () => {
          screen.unmount();
        });
      }
      await act(async () => {
        if (boundary === 'unmount') {
          confirm?.onPress?.();
          return;
        }
        if (boundary === 'epoch') {
          mockEpoch += 2;
          mockEpochListeners.forEach((listener) => listener());
        } else if (boundary === 'auth') {
          const previous = mockAuthState;
          mockAuthState = { ...previous, isClerkLoaded: false };
          mockAuthListeners.forEach((listener) => listener(mockAuthState, previous));
          const unloaded = mockAuthState;
          mockAuthState = previous;
          mockAuthListeners.forEach((listener) => listener(mockAuthState, unloaded));
        } else {
          mockAppMode = 'local';
          mockModeListeners.forEach((listener) =>
            listener({ appMode: 'local' }, { appMode: 'cloud' }),
          );
          mockAppMode = 'cloud';
          mockModeListeners.forEach((listener) =>
            listener({ appMode: 'cloud' }, { appMode: 'local' }),
          );
        }
        confirm?.onPress?.();
      });
      expect(mockRevokeAccountSession).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    },
  );

  it('does not let an obsolete lockdown failure overwrite the new owner', async () => {
    let reject!: (error: Error) => void;
    mockSaveLockdown.mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    const screen = render(<AccountSecurityScreen />);
    fireEvent.press(await screen.findByLabelText('Lockdown mode. Off'));
    await act(async () => {
      mockOwnerId = 'account-b';
      mockAuthState.clerkUserId = 'account-b';
      mockEpoch += 1;
      mockFetchLockdown.mockResolvedValue(true);
      mockEpochListeners.forEach((listener) => listener());
    });
    await screen.findByLabelText('Lockdown mode. On');
    await act(async () => {
      reject(new Error('old write'));
    });
    expect(screen.getByLabelText('Lockdown mode. On')).toBeTruthy();
  });

  it('holds timeout edits closed until an uncertain write can be reconciled', async () => {
    mockSaveSessionTimeout.mockRejectedValueOnce(new Error('receipt lost'));
    const screen = render(<AccountSecurityScreen />);
    await screen.findByLabelText('Sign out after inactivity. 1 hour');
    mockFetchSessionTimeout.mockRejectedValueOnce(new Error('offline'));
    fireEvent.press(screen.getByText('Sign out after inactivity'));
    await screen.findByLabelText('Sign out after inactivity. Unavailable');
    fireEvent.press(screen.getByText('Sign out after inactivity'));
    expect(mockSaveSessionTimeout).toHaveBeenCalledTimes(1);
    mockFetchSessionTimeout.mockResolvedValue(120);
    fireEvent.press(
      screen.getByText(
        'The save could not be confirmed. Retry loading the setting before changing it.',
      ),
    );
    await screen.findByLabelText('Sign out after inactivity. 2 hours');
    expect(mockSaveSessionTimeout).toHaveBeenCalledTimes(1);
  });

  it('admits one native revoke prompt and consumes its confirmation once', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    let finish!: () => void;
    mockRevokeAccountSession.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const screen = render(<AccountSecurityScreen />);
    const row = await screen.findByLabelText('Macintosh · Chrome 141. 3h ago');
    const press = ownerHandler(row, 'onPress');
    act(() => {
      press();
      press();
    });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    const buttons = alertSpy.mock.calls[0]?.[2];
    const confirm = buttons?.find((button) => button.text === 'Sign out');
    await act(async () => {
      confirm?.onPress?.();
      confirm?.onPress?.();
      press();
    });
    expect(mockRevokeAccountSession).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
    });
    alertSpy.mockRestore();
  });

  it('releases a cancelled native revoke prompt without dispatch', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const screen = render(<AccountSecurityScreen />);
    const row = await screen.findByLabelText('Macintosh · Chrome 141. 3h ago');
    fireEvent.press(row);
    const buttons = alertSpy.mock.calls.at(-1)?.[2];
    act(() => {
      buttons?.find((button) => button.text === 'Cancel')?.onPress?.();
    });
    fireEvent.press(row);
    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(mockRevokeAccountSession).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  describe('passkeys and security keys, on iOS', () => {
    let platform: jest.ReplaceProperty<'OS', typeof Platform.OS>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
    });

    afterEach(() => {
      platform.restore();
    });

    const openKeysPage = async (screen: ReturnType<typeof render>) => {
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. 1'));
      return screen.findByLabelText('Remove Work laptop');
    };

    const confirmRemoval = async (alertSpy: jest.SpyInstance) => {
      const buttons = alertSpy.mock.calls.at(-1)?.[2] as
        { text: string; onPress?: () => void }[] | undefined;
      await act(async () => {
        buttons?.find((button) => button.text === 'Remove')?.onPress?.();
      });
    };

    it('shows one row with the key count and the phishing footnote in place of the key rows', async () => {
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'listed', items: [WORK_LAPTOP_KEY, HARDWARE_KEY] },
      });
      const screen = render(<AccountSecurityScreen />);

      expect(await screen.findByLabelText('Passkeys and security keys. 2')).toBeTruthy();
      expect(
        screen.getByText("Sign in with passkeys or security keys. They're safer than passwords."),
      ).toBeTruthy();
      expect(screen.queryByText('Work laptop')).toBeNull();
      expect(screen.queryByText('Desk key')).toBeNull();
    });

    it('lists each key with its kind and hands adding to the browser', async () => {
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'listed', items: [WORK_LAPTOP_KEY, HARDWARE_KEY] },
      });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. 2'));

      expect(await screen.findByLabelText('Work laptop. Passkey')).toBeTruthy();
      expect(screen.getByLabelText('Desk key. Security key')).toBeTruthy();
      expect(screen.getByLabelText('Remove Desk key')).toBeTruthy();
      fireEvent.press(screen.getByLabelText('Add a passkey or security key. Web'));
      expect(mockOpenExternalUrl).toHaveBeenCalledWith(
        'https://agiworkforce.com/settings/security?from=mobile',
      );
      expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
    });

    it('says so when there are no keys yet', async () => {
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'listed', items: [] },
      });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. 0'));

      expect(await screen.findByText('No passkeys or security keys yet.')).toBeTruthy();
      expect(screen.getByLabelText('Add a passkey or security key. Web')).toBeTruthy();
    });

    it('asks before removing, then removes through step-up and refreshes the list', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await openKeysPage(screen));

      expect(alertSpy).toHaveBeenLastCalledWith(
        'Remove Work laptop?',
        'It can no longer sign in to your account.',
        [
          expect.objectContaining({ text: 'Cancel', style: 'cancel' }),
          expect.objectContaining({ text: 'Remove', style: 'destructive' }),
        ],
      );
      expect(mockWithStepUp).not.toHaveBeenCalled();
      mockFetchSignInKeys.mockResolvedValue({ state: 'listed', items: [] });
      await confirmRemoval(alertSpy);

      expect(mockWithStepUp).toHaveBeenCalledWith(
        'account_security.change',
        'key-1',
        expect.any(Function),
      );
      expect(mockRemoveSignInKey).toHaveBeenCalledWith(
        'key-1',
        {},
        { ownerId: 'account-a', epoch: 1 },
      );
      expect(await screen.findByText('No passkeys or security keys yet.')).toBeTruthy();
      alertSpy.mockRestore();
    });

    it('removes nothing when the prompt is cancelled', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await openKeysPage(screen));
      const buttons = alertSpy.mock.calls.at(-1)?.[2];
      await act(async () => {
        buttons?.find((button) => button.text === 'Cancel')?.onPress?.();
      });

      expect(mockWithStepUp).not.toHaveBeenCalled();
      expect(mockRemoveSignInKey).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('shows the server message when the last required key cannot be removed', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      const message =
        'Keep at least 2 passkeys or security keys, including one that works across devices. Add another one before removing this one.';
      mockRemoveSignInKey.mockRejectedValue(new ApiHttpError(message, 409, 'conflict'));
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await openKeysPage(screen));
      await confirmRemoval(alertSpy);

      expect(alertSpy).toHaveBeenLastCalledWith('Could not remove Work laptop', message);
      expect(mockFetchSignInKeys).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Remove Work laptop')).toBeTruthy();
      alertSpy.mockRestore();
    });

    it('refreshes the list without an error when the key is already gone', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      mockRemoveSignInKey.mockRejectedValue(
        new ApiHttpError('That passkey or security key was not found.', 404, 'not_found'),
      );
      mockFetchSignInKeys.mockResolvedValue({ state: 'listed', items: [] });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await openKeysPage(screen));
      await confirmRemoval(alertSpy);

      expect(await screen.findByText('No passkeys or security keys yet.')).toBeTruthy();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('stays quiet when the step-up confirmation is cancelled', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      mockWithStepUp.mockRejectedValue(new StepUpCancelledError());
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await openKeysPage(screen));
      await confirmRemoval(alertSpy);

      expect(mockRemoveSignInKey).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Remove Work laptop')).toBeTruthy();
      alertSpy.mockRestore();
    });

    it('offers a retry when the keys could not be listed', async () => {
      mockFetchSignInMethods.mockResolvedValue({ identities: [], keys: { state: 'failed' } });
      const screen = render(<AccountSecurityScreen />);
      const row = await screen.findByLabelText('Passkeys and security keys. Unavailable · Retry');
      mockFetchSignInKeys.mockResolvedValue({ state: 'listed', items: [WORK_LAPTOP_KEY] });
      fireEvent.press(row);

      expect(await screen.findByLabelText('Passkeys and security keys. 1')).toBeTruthy();
      expect(mockFetchSignInKeys).toHaveBeenCalledTimes(1);
    });

    it('hides the row for an account its organization manages', async () => {
      mockFetchSignInMethods.mockResolvedValue({ identities: [], keys: { state: 'unavailable' } });
      const screen = render(<AccountSecurityScreen />);

      await waitFor(() => expect(mockFetchSignInMethods).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByLabelText('Sign-in methods. Checking…')).toBeNull());
      expect(screen.queryByText('Passkeys and security keys')).toBeNull();
      expect(
        screen.queryByText("Sign in with passkeys or security keys. They're safer than passwords."),
      ).toBeNull();
    });

    it('sends an account that must verify first to the browser instead of listing keys', async () => {
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'verification_required' },
      });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. Web'));

      expect(mockOpenExternalUrl).toHaveBeenCalledWith(
        'https://agiworkforce.com/settings/security?from=mobile',
      );
      expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
    });

    it('counts and lists the passkeys already on the account, read-only, with the web to manage them', async () => {
      mockClerkPasskeys = [
        { id: 'pk_web_1', name: 'Home Mac' },
        { id: 'pk_web_2', name: null },
      ];
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'listed', items: [WORK_LAPTOP_KEY] },
      });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. 3'));

      expect(await screen.findByLabelText('Work laptop. Passkey')).toBeTruthy();
      expect(screen.getByLabelText('Home Mac. Passkey')).toBeTruthy();
      expect(screen.getByLabelText('Passkey. Passkey')).toBeTruthy();
      expect(screen.queryByLabelText('Remove Home Mac')).toBeNull();
      fireEvent.press(screen.getByLabelText('Manage Home Mac on the web'));
      expect(mockOpenExternalUrl).toHaveBeenCalledWith(
        'https://agiworkforce.com/settings/security?from=mobile',
      );
      expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
    });

    it('does not say there are no keys when only the account passkeys exist', async () => {
      mockClerkPasskeys = [{ id: 'pk_web_1', name: 'Home Mac' }];
      mockFetchSignInMethods.mockResolvedValue({
        identities: [],
        keys: { state: 'listed', items: [] },
      });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByLabelText('Passkeys and security keys. 1'));

      expect(await screen.findByLabelText('Home Mac. Passkey')).toBeTruthy();
      expect(screen.queryByText('No passkeys or security keys yet.')).toBeNull();
    });

    it('closes the page and gives the step-up prompt back to the screen when the keys become unavailable', async () => {
      const { Text } = require('react-native');
      mockStepUpModal = <Text>Step-up prompt</Text>;
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await openKeysPage(screen));
      expect(screen.getAllByText('Step-up prompt')).toHaveLength(1);

      mockFetchSignInKeys.mockResolvedValue({ state: 'unavailable' });
      await confirmRemoval(alertSpy);

      await waitFor(() => expect(screen.queryByLabelText('Remove Work laptop')).toBeNull());
      expect(screen.queryByText('Passkeys and security keys')).toBeNull();
      expect(screen.getAllByText('Step-up prompt')).toHaveLength(1);
      alertSpy.mockRestore();
    });

    it('does not show the keys row in Local Mode', () => {
      mockAppMode = 'local';
      const screen = render(<AccountSecurityScreen />);

      expect(screen.queryByText('Passkeys and security keys')).toBeNull();
    });
  });

  describe('security recommendation', () => {
    it('recommends reviewing devices when another device is signed in, and scrolls to them', async () => {
      const screen = render(<AccountSecurityScreen />);

      expect(await screen.findByText('Security recommendations')).toBeTruthy();
      expect(screen.getByText('Review where you’re logged in')).toBeTruthy();
      expect(screen.getByText('Log out of devices you don’t recognize')).toBeTruthy();
      expect(screen.getByTestId('security-recommendation-dot')).toBeTruthy();
      fireEvent(screen.getByTestId('account-sessions-section'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 640, width: 390, height: 300 } },
      });
      fireEvent.press(
        screen.getByLabelText(
          'Review where you’re logged in. Log out of devices you don’t recognize',
        ),
      );

      expect(mockScrollTo).toHaveBeenCalledWith({ y: 632, animated: true });
    });

    it('stays hidden while the devices load', async () => {
      mockFetchAccountSessions.mockReturnValue(new Promise(() => undefined));
      const screen = render(<AccountSecurityScreen />);

      await screen.findByLabelText('Devices. Checking…');
      expect(screen.queryByText('Security recommendations')).toBeNull();
    });

    it('stays hidden when the devices could not be loaded', async () => {
      mockFetchAccountSessions.mockRejectedValue(new Error('offline'));
      const screen = render(<AccountSecurityScreen />);

      await screen.findByLabelText('Devices. Unavailable · Retry');
      expect(screen.queryByText('Security recommendations')).toBeNull();
    });

    it('stays hidden when only this device is signed in', async () => {
      mockFetchAccountSessions.mockResolvedValue({
        sessions: [
          {
            id: 'sess_mobile',
            device: 'iPhone',
            browser: null,
            location: null,
            lastActiveAt: new Date().toISOString(),
            isCurrent: true,
          },
        ],
        currentSessionKnown: true,
      });
      const screen = render(<AccountSecurityScreen />);

      await screen.findByLabelText('iPhone (this device). Active now');
      expect(screen.queryByText('Security recommendations')).toBeNull();
    });

    it('does not guess when this device cannot be matched and only one session is listed', async () => {
      mockFetchAccountSessions.mockResolvedValue({
        sessions: [
          {
            id: 'sess_only',
            device: 'iPhone',
            browser: null,
            location: null,
            lastActiveAt: new Date().toISOString(),
            isCurrent: false,
          },
        ],
        currentSessionKnown: false,
      });
      const screen = render(<AccountSecurityScreen />);

      await screen.findByLabelText('iPhone. Active now');
      expect(screen.queryByText('Security recommendations')).toBeNull();
    });

    it('is not shown in Local Mode', () => {
      mockAppMode = 'local';
      const screen = render(<AccountSecurityScreen />);

      expect(screen.queryByText('Security recommendations')).toBeNull();
    });
  });

  describe('two-factor rows while enrolment is not offered', () => {
    const settled = (screen: ReturnType<typeof render>) =>
      waitFor(() => expect(screen.getByLabelText('Passkeys and security keys. 1')).toBeTruthy());

    it('draws nothing for the section when enrolment is unavailable and two-factor is off', async () => {
      mockFetchStatus.mockResolvedValue({
        twoFactorEnabled: false,
        backupCodesReady: false,
        enrollmentAvailable: false,
      });
      const screen = render(<AccountSecurityScreen />);
      await settled(screen);

      expect(mockFetchStatus).toHaveBeenCalled();
      expect(screen.queryByText('Two-factor sign-in')).toBeNull();
      expect(screen.queryByText('Authenticator app')).toBeNull();
      expect(screen.queryByText('Set up authenticator app')).toBeNull();
      expect(screen.queryByText('Temporarily unavailable')).toBeNull();
      expect(screen.getByLabelText('AGI account. Linked')).toBeTruthy();
    });

    it('keeps only working rows for an enrolled account while enrolment is unavailable', async () => {
      mockFetchStatus.mockResolvedValue({
        twoFactorEnabled: true,
        backupCodesReady: true,
        enrollmentAvailable: false,
      });
      const screen = render(<AccountSecurityScreen />);
      await settled(screen);

      expect(screen.getByLabelText('Authenticator app. On')).toBeTruthy();
      expect(screen.getByLabelText('Backup codes. Ready')).toBeTruthy();
      expect(screen.getByLabelText('Turn off two-factor')).toBeTruthy();
      expect(screen.queryByText('Generate new backup codes')).toBeNull();
      expect(screen.queryByText('Temporarily unavailable')).toBeNull();
    });

    it('offers setup and new backup codes when enrolment is available', async () => {
      mockFetchStatus.mockResolvedValue({
        twoFactorEnabled: false,
        backupCodesReady: false,
        enrollmentAvailable: true,
      });
      const off = render(<AccountSecurityScreen />);
      await settled(off);
      expect(off.getByText('Two-factor sign-in')).toBeTruthy();
      expect(off.getByLabelText('Authenticator app. Off')).toBeTruthy();
      expect(off.getByLabelText('Set up authenticator app').props.accessibilityRole).toBe('button');
      off.unmount();

      mockFetchStatus.mockResolvedValue({
        twoFactorEnabled: true,
        backupCodesReady: true,
        enrollmentAvailable: true,
      });
      const on = render(<AccountSecurityScreen />);
      await settled(on);
      expect(on.getByLabelText('Generate new backup codes').props.accessibilityRole).toBe('button');
      expect(on.getByLabelText('Turn off two-factor')).toBeTruthy();
      expect(on.queryByText('Temporarily unavailable')).toBeNull();
    });

    it('draws nothing while the status is still loading', async () => {
      mockFetchStatus.mockReturnValue(new Promise(() => undefined));
      const screen = render(<AccountSecurityScreen />);
      await settled(screen);

      expect(screen.queryByText('Two-factor sign-in')).toBeNull();
      expect(screen.queryByText('Authenticator app')).toBeNull();
    });

    it('draws nothing when the status never loaded', async () => {
      mockFetchStatus.mockRejectedValue(new Error('offline'));
      const screen = render(<AccountSecurityScreen />);
      await settled(screen);

      expect(screen.queryByText('Two-factor sign-in')).toBeNull();
      expect(screen.queryByText('Authenticator app')).toBeNull();
    });

    it.each([
      [false, true],
      [true, false],
    ])(
      'names the cannot-turn-back-on consequence only while setup is unavailable (available %s)',
      async (enrollmentAvailable, warned) => {
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
        mockFetchStatus.mockResolvedValue({
          twoFactorEnabled: true,
          backupCodesReady: true,
          enrollmentAvailable,
        });
        const screen = render(<AccountSecurityScreen />);
        await waitFor(() => expect(screen.getByLabelText('Turn off two-factor')).toBeTruthy());
        fireEvent.press(screen.getByLabelText('Turn off two-factor'));

        const body = alertSpy.mock.calls.at(-1)?.[1] ?? '';
        expect(body.includes("You can't turn it back on until setup is available again.")).toBe(
          warned,
        );
        alertSpy.mockRestore();
      },
    );

    it('keeps Turn off for an enrolled account when a later status read fails', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
      mockFetchStatus.mockResolvedValue({
        twoFactorEnabled: true,
        backupCodesReady: true,
        enrollmentAvailable: false,
      });
      mockTurnOffTwoFactor.mockResolvedValue(undefined);
      const screen = render(<AccountSecurityScreen />);
      await waitFor(() => expect(screen.getByLabelText('Turn off two-factor')).toBeTruthy());

      mockFetchStatus.mockRejectedValue(new Error('offline'));
      const readsBefore = mockFetchStatus.mock.calls.length;
      fireEvent.press(screen.getByLabelText('Turn off two-factor'));
      const confirm = alertSpy.mock.calls.at(-1)?.[2]?.find((button) => button.text === 'Turn off');
      await act(async () => {
        confirm?.onPress?.();
      });
      await waitFor(() => expect(mockFetchStatus.mock.calls.length).toBeGreaterThan(readsBefore));
      await waitFor(() =>
        expect(screen.getByLabelText('Authenticator app. Unavailable')).toBeTruthy(),
      );

      expect(screen.getByLabelText('Turn off two-factor')).toBeTruthy();
      expect(screen.queryByText('Temporarily unavailable')).toBeNull();
      alertSpy.mockRestore();
    });
  });

  describe('authenticator setup QR code', () => {
    const startSetup = async (otpauthUrl: string) => {
      mockFetchStatus.mockResolvedValue({
        twoFactorEnabled: false,
        backupCodesReady: false,
        enrollmentAvailable: true,
      });
      mockStartSetup.mockResolvedValueOnce({ secret: 'fixture-setup-secret', otpauthUrl });
      const screen = render(<AccountSecurityScreen />);
      fireEvent.press(await screen.findByText('Set up authenticator app'));
      await screen.findByLabelText('Setup key');
      return screen;
    };

    it('draws the QR code above the setup key with its scan line', async () => {
      const screen = await startSetup(
        'otpauth://totp/AGI:person@example.com?secret=FIXTURESECRET&issuer=AGI',
      );

      expect(screen.getByLabelText('QR code for your authenticator app')).toBeTruthy();
      expect(
        screen.getByText('Scan with your authenticator app, or open it on this device'),
      ).toBeTruthy();
      const tree = JSON.stringify(screen.toJSON());
      const at = (text: string) => tree.indexOf(text);
      expect(at('QR code for your authenticator app')).toBeGreaterThan(-1);
      expect(at('QR code for your authenticator app')).toBeLessThan(at('Or enter this key'));
      expect(at('Or enter this key')).toBeLessThan(at('fixture-setup-secret'));
      expect(at('fixture-setup-secret')).toBeLessThan(at('Copy setup key'));
      expect(at('Copy setup key')).toBeLessThan(at('Authenticator code'));
      expect(screen.getByText('Or enter this key')).toBeTruthy();
      expect(screen.getByText('fixture-setup-secret')).toBeTruthy();
      expect(screen.getByLabelText('Copy setup key')).toBeTruthy();
      expect(screen.getByLabelText('Authenticator code')).toBeTruthy();
    });

    it('hides the QR code and keeps the key when the address cannot be encoded', async () => {
      const screen = await startSetup('x'.repeat(8000));

      expect(screen.queryByLabelText('QR code for your authenticator app')).toBeNull();
      expect(screen.queryByText('Or enter this key')).toBeNull();
      expect(screen.getByText('fixture-setup-secret')).toBeTruthy();
      expect(screen.getByLabelText('Copy setup key')).toBeTruthy();
    });
  });
});
