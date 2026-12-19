import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@/lib/constants', () => ({
  ...jest.requireActual('@/lib/constants'),
  API_URL: 'https://qa.agi.test',
}));

const mockOpenInAppBrowser = jest.fn().mockResolvedValue(true);
jest.mock('@/lib/safeOpenURL', () => ({
  ...jest.requireActual('@/lib/safeOpenURL'),
  openInAppBrowser: (url: string) => mockOpenInAppBrowser(url),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    canGoBack: jest.fn().mockReturnValue(true),
    back: jest.fn(),
  }),
  useFocusEffect: () => undefined,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

import PermissionsScreen from '../src/features/settings/permissions';

describe('Permissions list footer', () => {
  it('keeps one short sentence and the help link below the permission list', () => {
    const { getByText } = render(<PermissionsScreen />);

    expect(getByText('AGI asks only when a feature you started needs access.')).toBeTruthy();
    expect(getByText('Get help with permissions')).toBeTruthy();
  });

  it('opens permissions help on the server this build talks to', () => {
    const { getByText } = render(<PermissionsScreen />);

    fireEvent.press(getByText('Get help with permissions'));

    const opened = new URL(mockOpenInAppBrowser.mock.calls[0]?.[0] as string);
    expect(opened.origin).toBe('https://qa.agi.test');
    expect(opened.pathname).toBe('/help');
    expect(opened.searchParams.get('q')).toBe('permissions microphone camera');
  });
});
