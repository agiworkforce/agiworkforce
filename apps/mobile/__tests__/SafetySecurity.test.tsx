/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockSetItemAsync = jest.fn();
const mockGetEnrolledLevelAsync = jest.fn();
const mockAuthenticateAsync = jest.fn();
const mockPush = jest.fn();
const mockSetReduceSensitiveContent = jest.fn();
let mockMinorMode = false;
let mockReduceSensitiveContent = false;

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: (...args: unknown[]) => mockSetItemAsync(...args),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
}));

jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: () => mockGetEnrolledLevelAsync(),
  authenticateAsync: (...args: unknown[]) => mockAuthenticateAsync(...args),
  SecurityLevel: {
    NONE: 0,
    SECRET: 1,
    BIOMETRIC: 2,
  },
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    canGoBack: jest.fn().mockReturnValue(true),
    back: jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

const mockOpenInAppBrowser = jest.fn().mockResolvedValue(true);
jest.mock('@/lib/safeOpenURL', () => ({
  openInAppBrowser: (...args: unknown[]) => mockOpenInAppBrowser(...args),
}));

jest.mock('../src/features/auth/services/ageGate', () => ({
  isMinorMode: () => mockMinorMode,
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const icon = (props: Record<string, unknown>) => <View {...props} />;
  return {
    ArrowLeft: icon,
    ChevronRight: icon,
    EyeOff: icon,
    CircleHelp: icon,
    Fingerprint: icon,
    KeyRound: icon,
    Shield: icon,
    Smartphone: icon,
  };
});

jest.mock('../stores/settingsStore', () => ({
  useSettingsStore: (
    selector: (state: {
      hapticsEnabled: boolean;
      reduceSensitiveContent: boolean;
      setReduceSensitiveContent: typeof mockSetReduceSensitiveContent;
    }) => unknown,
  ) =>
    selector({
      hapticsEnabled: false,
      reduceSensitiveContent: mockReduceSensitiveContent,
      setReduceSensitiveContent: mockSetReduceSensitiveContent,
    }),
}));

jest.mock('@/components/ui/Switch', () => {
  const { Pressable, Text } = require('react-native');
  return {
    Switch: ({
      value,
      onValueChange,
      disabled,
      accessibilityLabel,
      accessibilityHint,
    }: {
      value: boolean;
      onValueChange: (next: boolean) => void;
      disabled?: boolean;
      accessibilityLabel?: string;
      accessibilityHint?: string;
    }) => (
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={() => onValueChange(!value)}
      >
        <Text>{value ? 'On' : 'Off'}</Text>
      </Pressable>
    ),
  };
});

import SafetySecurityScreen from '../src/features/settings/safety-security';
import { useBiometricFlag } from '../lib/biometricFlagStore';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { helpArticleUrl } from '../src/features/support/HelpArticleLink';

describe('Safety & Security settings', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockMinorMode = false;
    mockReduceSensitiveContent = false;
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true });
    useBiometricFlag.setState({ hydrated: true, enabled: false });
    mockGetEnrolledLevelAsync.mockResolvedValue(2);
    mockAuthenticateAsync.mockResolvedValue({ success: true });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('opens the safety help article from a standalone Learn more link', () => {
    const { getByRole } = render(<SafetySecurityScreen />);

    fireEvent.press(getByRole('link', { name: 'Learn more' }));

    expect(mockOpenInAppBrowser).toHaveBeenCalledWith(helpArticleUrl('crisis-resources'));
  });

  it('shows the app-lock toggle with Face ID and passcode copy', () => {
    const { getByText, getByRole } = render(<SafetySecurityScreen />);

    expect(getByText('App Lock')).toBeTruthy();
    expect(getByText('Require Face ID, Touch ID, or passcode to open AGI.')).toBeTruthy();
    expect(getByRole('switch', { name: 'App Lock', checked: false })).toBeTruthy();
  });

  describe('on Android', () => {
    let platform: jest.ReplaceProperty<'OS', typeof Platform.OS>;

    beforeEach(() => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
    });

    afterEach(() => {
      platform.restore();
    });

    it('names the fingerprint, face unlock and screen lock instead of Face ID and Touch ID', () => {
      const { getByText, queryByText } = render(<SafetySecurityScreen />);

      expect(
        getByText('Require your fingerprint, face unlock, or screen lock to open AGI.'),
      ).toBeTruthy();
      expect(queryByText(/Face ID|Touch ID|passcode/)).toBeNull();
    });

    it('asks for a screen lock without naming Face ID when none is set up', async () => {
      mockGetEnrolledLevelAsync.mockResolvedValue(0);
      const { getByRole } = render(<SafetySecurityScreen />);

      fireEvent.press(getByRole('switch', { name: 'App Lock', checked: false }));

      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalledWith(
          'Set up a device lock first',
          'Set up a fingerprint, face unlock, or screen lock in system settings before enabling AGI app lock.',
        );
      });
    });
  });

  it('does not name a trusted-contact feature the app does not offer', () => {
    const { queryByText } = render(<SafetySecurityScreen />);

    expect(queryByText(/Trusted contact/)).toBeNull();
  });

  it('lets an adult enable stricter content filtering', () => {
    const { getByText, getByRole } = render(<SafetySecurityScreen />);

    expect(getByText('Reduce sensitive content')).toBeTruthy();
    expect(
      getByText('Filters clearly explicit and harmful requests in Local and Cloud chats.'),
    ).toBeTruthy();

    fireEvent.press(getByRole('switch', { name: 'Reduce sensitive content', checked: false }));

    expect(mockSetReduceSensitiveContent).toHaveBeenCalledWith(true);
  });

  it('keeps stricter content filtering on and disabled in minor-safe mode', () => {
    mockMinorMode = true;
    const { getByText, getByRole } = render(<SafetySecurityScreen />);
    const safetySwitch = getByRole('switch', { name: 'Reduce sensitive content', checked: true });

    expect(getByText('Required by age settings while minor-safe mode is on.')).toBeTruthy();
    expect(safetySwitch.props.accessibilityState).toEqual({ checked: true, disabled: true });

    fireEvent.press(safetySwitch);
    expect(mockSetReduceSensitiveContent).not.toHaveBeenCalled();
  });

  it('requires successful OS authentication before enabling app lock', async () => {
    const { getByRole } = render(<SafetySecurityScreen />);

    fireEvent.press(getByRole('switch', { name: 'App Lock', checked: false }));

    await waitFor(() => {
      expect(mockAuthenticateAsync).toHaveBeenCalledWith({
        promptMessage: 'Turn On AGI App Lock',
        fallbackLabel: 'Use Passcode',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });
      expect(mockSetItemAsync).toHaveBeenCalledWith('agi_biometric_lock_enabled_v1', 'true', {
        keychainAccessible: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
      });
    });
    expect(useBiometricFlag.getState().enabled).toBe(true);
  });

  it('does not enable app lock when the device has no enrolled auth', async () => {
    mockGetEnrolledLevelAsync.mockResolvedValue(0);
    const { getByRole } = render(<SafetySecurityScreen />);

    fireEvent.press(getByRole('switch', { name: 'App Lock', checked: false }));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        'Set up a device lock first',
        'Turn on Face ID, Touch ID, or a device passcode in system settings before enabling AGI app lock.',
      );
    });
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();
    expect(mockSetItemAsync).not.toHaveBeenCalled();
    expect(useBiometricFlag.getState().enabled).toBe(false);
  });

  it('does not enable app lock when OS authentication is cancelled', async () => {
    mockAuthenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });
    const { getByRole } = render(<SafetySecurityScreen />);

    fireEvent.press(getByRole('switch', { name: 'App Lock', checked: false }));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        'App lock was not turned on',
        'AGI could not confirm your device lock.',
      );
    });
    expect(mockSetItemAsync).not.toHaveBeenCalled();
    expect(useBiometricFlag.getState().enabled).toBe(false);
  });

  it('has no Security and login row in Local, where there is no account to secure', () => {
    const { queryByText } = render(<SafetySecurityScreen />);

    expect(queryByText('Security and login')).toBeNull();
  });

  it('ends Device boundary with Security and login in Cloud and opens the account security screen', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByRole, getAllByRole } = render(<SafetySecurityScreen />);

    const labels = getAllByRole('button').map((button) => button.props.accessibilityLabel);
    expect(labels.indexOf('Security and login')).toBe(labels.indexOf('Permissions') + 1);
    fireEvent.press(getByRole('button', { name: 'Security and login' }));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account-security');
  });

  it('starts sign-in from Security and login when signed out in Cloud', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    const { getByRole } = render(<SafetySecurityScreen />);

    fireEvent.press(getByRole('button', { name: 'Security and login. Sign in' }));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-account-security' },
    });
  });

  it('says Checking while the sign-in state loads, as the Settings home row does', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: false, isClerkSignedIn: false });
    const { getByRole } = render(<SafetySecurityScreen />);

    expect(getByRole('button', { name: 'Security and login. Checking…' })).toBeTruthy();
  });
});
