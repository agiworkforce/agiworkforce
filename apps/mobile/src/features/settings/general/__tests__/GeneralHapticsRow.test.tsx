import React from 'react';
import { Platform } from 'react-native';
import { render, screen } from '@testing-library/react-native';

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: 'disconnected' }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: jest.fn(() => true),
    back: jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : icon) });
});

jest.mock('@/services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en', resolvedLanguage: 'en' },
  }),
}));

jest.mock('@/src/i18n', () => ({
  DEVICE_LANGUAGE_PREFERENCE: 'device',
  useLanguagePreferenceStore: (selector: (state: { preference: string }) => unknown) =>
    selector({ preference: 'device' }),
}));

import GeneralSettingsScreen from '..';

const originalOS = Platform.OS;
const originalIsPad = (Platform as { isPad?: boolean }).isPad;

function setDevice(os: typeof Platform.OS, isPad: boolean) {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
  Object.defineProperty(Platform, 'isPad', { get: () => isPad, configurable: true });
}

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
  Object.defineProperty(Platform, 'isPad', { get: () => originalIsPad, configurable: true });
});

describe('General settings Haptic Feedback row', () => {
  it('is offered on iPhone', () => {
    setDevice('ios', false);
    render(<GeneralSettingsScreen />);

    expect(screen.getByTestId('settings.general.haptics')).toBeTruthy();
  });

  it('is not offered on iPad, which has no haptics hardware, at any window size', () => {
    setDevice('ios', true);
    render(<GeneralSettingsScreen />);

    expect(screen.queryByTestId('settings.general.haptics')).toBeNull();
    expect(screen.queryByText('Haptic Feedback')).toBeNull();
    expect(screen.getByText('Temporary Chat')).toBeTruthy();
  });

  it('stays on Android, unchanged', () => {
    setDevice('android', false);
    render(<GeneralSettingsScreen />);

    expect(screen.getByTestId('settings.general.haptics')).toBeTruthy();
  });
});
