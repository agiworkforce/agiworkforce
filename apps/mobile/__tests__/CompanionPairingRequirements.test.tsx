/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const transition = { duration: () => transition, springify: () => transition };
  return {
    __esModule: true,
    Easing: { linear: (value: number) => value },
    cancelAnimation: jest.fn(),
    useAnimatedProps: (factory: () => unknown) => factory(),
    useSharedValue: <T,>(value: T) => ({ value }),
    withRepeat: <T,>(value: T) => value,
    withTiming: <T,>(value: T) => value,
    default: { createAnimatedComponent: (component: unknown) => component, View },
    FadeIn: transition,
    FadeOut: transition,
    SlideInDown: transition,
    SlideOutDown: transition,
  };
});

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  return new Proxy({}, { get: () => (props: Record<string, unknown>) => <View {...props} /> });
});

jest.mock('@/components/ui/Text', () => {
  const { Text } = require('react-native');
  return { Text };
});

jest.mock('@/components/ui/Button', () => {
  const { Pressable, Text } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});

jest.mock('@/lib/mmkv', () => ({
  mmkvStorage: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  rehydrateWhenMmkvReady: jest.fn(),
}));

jest.mock('@clerk/expo', () => ({ useUser: () => ({ user: null }) }));

jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('@/src/ui/theme/tokens');
  return {
    ...tokens,
    colors: tokens.colors,
    useThemeColors: () => tokens.colors,
    useTheme: () => ({ colors: tokens.colors, isDark: true, statusBarStyle: 'light' }),
  };
});

import {
  ConnectingView,
  DisconnectedView,
} from '../src/features/companion/components/ConnectionStateViews';
import { CompanionDemoWalkthrough } from '../src/features/companion/components/CompanionDemoWalkthrough';
import { DesktopSetupChecklistView } from '../src/features/companion/components/DesktopSetupChecklistView';

describe('Companion pairing requirements', () => {
  it('states the real Desktop mode and short-lived-code trust boundary', () => {
    const screen = render(<DisconnectedView onScanPress={jest.fn()} />);

    expect(screen.getByText('Desktop setup required')).toBeTruthy();
    expect(screen.getByText(/Sign in on Desktop and switch to Managed Cloud/)).toBeTruthy();
    expect(
      screen.getByText(
        /Sign in on Desktop and switch to Managed Cloud before you create a code\. The code lets this phone control that computer, whichever account it uses\./,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Go to Settings, select Capabilities and choose "Pair a phone"'),
    ).toBeTruthy();
    expect(screen.queryByText(/same AGI account/i)).toBeNull();
  });

  it('does not claim the devices need the same local network', () => {
    const screen = render(<ConnectingView onCancel={jest.fn()} />);

    expect(screen.getByText(/Keep both apps open and online\./)).toBeTruthy();
    expect(screen.queryByText(/same network/i)).toBeNull();
  });

  it('keeps the walkthrough aligned with the production pairing flow', () => {
    const screen = render(<CompanionDemoWalkthrough visible onDone={jest.fn()} />);

    expect(
      screen.getByText(
        /In AGI Desktop, open Settings > Capabilities > Remote Control and choose Pair a phone\. Then scan the QR code\./,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Cowork|Settings > Connections|Managed Cloud/)).toBeNull();
    expect(
      screen.getByText(/Both devices need to be online, but not on the same Wi-Fi\./),
    ).toBeTruthy();
    expect(
      screen.getByText(/Both devices need to be online, but not on the same Wi-Fi\./),
    ).toBeTruthy();
  });

  it('does not require matching account identities during initial setup', () => {
    const screen = render(<DesktopSetupChecklistView />);

    expect(screen.getByText(/short-lived pairing code authorizes this phone/)).toBeTruthy();
    expect(screen.queryByText(/account you use here|same account/i)).toBeNull();
  });
});
