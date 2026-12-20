/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockFetchPreferenceNamespace = jest.fn();
const mockPatchPreferenceNamespace = jest.fn();
const mockFlags = new Map<string, string>();

jest.mock('@/services/preferences', () => ({
  fetchPreferenceNamespace: (...args: unknown[]) => mockFetchPreferenceNamespace(...args),
  patchPreferenceNamespace: (...args: unknown[]) => mockPatchPreferenceNamespace(...args),
}));

jest.mock('@/lib/mmkv', () => ({
  ...jest.requireActual('@/lib/mmkv'),
  storage: {
    getString: (key: string) => mockFlags.get(key),
    set: (key: string, value: string) => mockFlags.set(key, value),
    delete: (key: string) => mockFlags.delete(key),
  },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
}));

jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn().mockResolvedValue(2),
  authenticateAsync: jest.fn().mockResolvedValue({ success: true }),
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC: 2 },
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
    back: jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/lib/safeOpenURL', () => ({ openInAppBrowser: jest.fn() }));

jest.mock('@/src/features/auth/services/ageGate', () => ({ isMinorMode: () => false }));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const icon = (props: Record<string, unknown>) => <View {...props} />;
  return new Proxy({}, { get: () => icon });
});

jest.mock('@/components/ui/Switch', () => {
  const { Pressable, Text } = require('react-native');
  return {
    Switch: ({
      value,
      onValueChange,
      disabled,
      accessibilityLabel,
    }: {
      value: boolean;
      onValueChange: (next: boolean) => void;
      disabled?: boolean;
      accessibilityLabel?: string;
    }) => (
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={() => onValueChange(!value)}
      >
        <Text>{value ? 'On' : 'Off'}</Text>
      </Pressable>
    ),
  };
});

import SafetySecurityScreen from '../index';
import { useSettingsStore } from '@/stores/settingsStore';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import {
  activateCloudAccount,
  invalidateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';

const CARRIED_KEY = 'safety.reduceSensitiveContent.deviceChoiceCarried.v1';

function sensitiveSwitch() {
  return screen.getByRole('switch', { name: 'Reduce sensitive content' });
}

async function settledSwitch(state: 'On' | 'Off') {
  return screen.findByRole('switch', {
    name: 'Reduce sensitive content',
    checked: state === 'On',
    disabled: false,
  });
}

describe('Reduce sensitive content follows the account the server enforces', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockFlags.clear();
    mockPatchPreferenceNamespace.mockResolvedValue(undefined);
    invalidateCloudAccount();
    useSettingsStore.setState({ reduceSensitiveContent: false });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('shows the account value turned on from another surface and mirrors it for Local turns', async () => {
    activateCloudAccount('owner-a');
    mockFlags.set(CARRIED_KEY, 'true');
    mockFetchPreferenceNamespace.mockResolvedValue({ reduceSensitiveContent: true });

    render(<SafetySecurityScreen />);

    await settledSwitch('On');
    expect(mockFetchPreferenceNamespace).toHaveBeenCalledWith(
      'safety',
      expect.objectContaining({ accountEpoch: expect.objectContaining({ ownerId: 'owner-a' }) }),
    );
    expect(useSettingsStore.getState().reduceSensitiveContent).toBe(true);
  });

  it('saves a change to the account so the server enforces it', async () => {
    activateCloudAccount('owner-a');
    mockFlags.set(CARRIED_KEY, 'true');
    mockFetchPreferenceNamespace.mockResolvedValue({});

    render(<SafetySecurityScreen />);
    fireEvent.press(await settledSwitch('Off'));

    expect(mockPatchPreferenceNamespace).toHaveBeenCalledWith(
      'safety',
      { reduceSensitiveContent: true },
      expect.objectContaining({ accountEpoch: expect.objectContaining({ ownerId: 'owner-a' }) }),
    );
    await settledSwitch('On');
    expect(useSettingsStore.getState().reduceSensitiveContent).toBe(true);
  });

  it('puts the switch back and says so when the account did not save it', async () => {
    activateCloudAccount('owner-a');
    mockFlags.set(CARRIED_KEY, 'true');
    mockFetchPreferenceNamespace.mockResolvedValue({});
    mockPatchPreferenceNamespace.mockRejectedValueOnce(new Error('offline'));

    render(<SafetySecurityScreen />);
    fireEvent.press(await settledSwitch('Off'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Not saved', expect.any(String)));
    expect(sensitiveSwitch()).not.toBeChecked();
    expect(useSettingsStore.getState().reduceSensitiveContent).toBe(false);
  });

  it('carries an on switch from before the account sync up once instead of turning it off', async () => {
    activateCloudAccount('owner-a');
    useSettingsStore.setState({ reduceSensitiveContent: true });
    mockFetchPreferenceNamespace.mockResolvedValue({});

    const first = render(<SafetySecurityScreen />);
    await settledSwitch('On');
    expect(mockPatchPreferenceNamespace).toHaveBeenCalledWith(
      'safety',
      { reduceSensitiveContent: true },
      expect.anything(),
    );
    first.unmount();

    mockPatchPreferenceNamespace.mockClear();
    render(<SafetySecurityScreen />);
    await settledSwitch('Off');
    expect(mockPatchPreferenceNamespace).not.toHaveBeenCalled();
  });

  it('reads the new account after an account switch', async () => {
    activateCloudAccount('owner-a');
    mockFlags.set(CARRIED_KEY, 'true');
    mockFetchPreferenceNamespace.mockResolvedValueOnce({ reduceSensitiveContent: true });

    render(<SafetySecurityScreen />);
    await settledSwitch('On');

    mockFetchPreferenceNamespace.mockResolvedValueOnce({ reduceSensitiveContent: false });
    act(() => {
      invalidateCloudAccount();
      activateCloudAccount('owner-b');
    });

    await settledSwitch('Off');
    expect(mockFetchPreferenceNamespace).toHaveBeenLastCalledWith(
      'safety',
      expect.objectContaining({ accountEpoch: expect.objectContaining({ ownerId: 'owner-b' }) }),
    );
  });

  it('keeps the switch on the device only without an account', async () => {
    render(<SafetySecurityScreen />);

    fireEvent.press(await settledSwitch('Off'));

    expect(useSettingsStore.getState().reduceSensitiveContent).toBe(true);
    expect(mockFetchPreferenceNamespace).not.toHaveBeenCalled();
    expect(mockPatchPreferenceNamespace).not.toHaveBeenCalled();
  });
});
