/* eslint-disable @typescript-eslint/no-require-imports */

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

const mockPush = jest.fn();

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: 'disconnected' }),
}));

jest.mock('@/components/ui/Text', () => {
  const RN = require('react-native');
  const Text = (props: Record<string, unknown>) => <RN.Text {...props} />;
  Text.displayName = 'Text';
  return { Text };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const factory = (name: string) => (props: Record<string, unknown>) => (
    <RN.View testID={`icon-${name}`} {...props} />
  );
  return new Proxy(
    {},
    {
      get: (_target, name: string) => {
        if (name === '__esModule') return true;
        return factory(name);
      },
    },
  );
});

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
}));

jest.mock('expo-constants', () => ({
  default: { expoConfig: { version: '1.0.0', ios: { buildNumber: '1' } } },
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock('react-native-safe-area-context', () => {
  const RN = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: Record<string, unknown>) => (
      <RN.View {...props}>{children as React.ReactNode}</RN.View>
    ),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('@/lib/safeOpenURL', () => ({
  openExternalUrl: jest.fn(),
  openInAppBrowser: jest.fn(),
}));

jest.mock('@/lib/v1FeatureFlags', () => ({
  FEATURES: { companion: false, connectors: true },
}));

jest.mock('@clerk/expo', () => ({
  useUser: () => ({
    user: { id: 'user_test', primaryEmailAddress: { emailAddress: 'founder@example.com' } },
    isLoaded: true,
  }),
}));

jest.mock('@/src/features/auth/store', () => {
  const state = {
    user: null,
    signOut: jest.fn(),
    isClerkLoaded: true,
    isClerkSignedIn: true,
    clerkUserId: 'user_test',
  };
  const useAuthStore = (selector: (s: typeof state) => unknown) => selector(state);
  useAuthStore.getState = () => state;
  useAuthStore.subscribe = () => () => undefined;
  return { useAuthStore };
});

jest.mock('@/src/features/waitlist/store', () => ({
  useWaitlistStore: (selector: (s: { cloudUnlocked: boolean }) => unknown) =>
    selector({ cloudUnlocked: true }),
}));

jest.mock('@/src/features/chat/store/appModeStore', () => {
  const state = { appMode: 'cloud' };
  const useChatAppModeStore = (selector: (s: typeof state) => unknown) => selector(state);
  useChatAppModeStore.getState = () => state;
  useChatAppModeStore.subscribe = () => () => undefined;
  return { useChatAppModeStore };
});

jest.mock('@/src/features/chat/hooks/useAppModeSwitch', () => ({
  useAppModeSwitch: () => ({
    appMode: 'cloud',
    cloudUnlocked: true,
    switchToLocal: jest.fn(() => true),
    switchToCloud: jest.fn(() => true),
  }),
}));

import SettingsTabScreen from '@/src/features/settings';

function pressedDestinations() {
  const { getAllByRole } = render(<SettingsTabScreen />);
  mockPush.mockClear();
  for (const button of getAllByRole('button')) fireEvent.press(button);
  return mockPush.mock.calls.map(([target]) =>
    typeof target === 'string' ? target : (target as { pathname: string }).pathname,
  );
}

describe('settings root destinations', () => {
  it('never routes two rows to the same screen', () => {
    const destinations = pressedDestinations();
    const duplicates = [...new Set(destinations)].filter(
      (route) => destinations.filter((d) => d === route).length > 1,
    );
    expect(duplicates).toEqual([]);
  });

  it('reaches About only through the help menu, not from a row or the header button', () => {
    expect(pressedDestinations()).not.toContain('/(app)/about');
    const { getByLabelText } = render(<SettingsTabScreen />);
    mockPush.mockClear();

    fireEvent.press(getByLabelText('Help and information'));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it('names the feedback menu item with the title of the screen it opens', () => {
    const { FEEDBACK_SCREEN_TITLE } = require('@/src/features/feedback/presentation');
    const { getByLabelText, queryByLabelText } = render(<SettingsTabScreen />);
    mockPush.mockClear();
    fireEvent.press(getByLabelText('Help and information'));

    expect(getByLabelText(FEEDBACK_SCREEN_TITLE)).toBeTruthy();
    expect(queryByLabelText('Send Feedback')).toBeNull();
  });
});
