import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { Screen } from 'react-native-screens';
import { SceneStatusBar, useSceneStatusBar } from '@/src/ui/SceneStatusBar';
import { AppLockOverlay } from '@/src/features/auth/components/AppLockOverlay';
import { useLocalSettingsStore } from '@/stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import AuthLayout from '../app/(auth)/_layout';
import LegalLayout from '../app/legal/_layout';
import SettingsLayout from '../app/(app)/settings/_layout';
import TabsLayout from '../app/(app)/(tabs)/_layout';

const mockStackOptions: Record<string, unknown>[] = [];
const mockScreenLayouts: ((props: { children: ReactNode }) => ReactNode)[] = [];
jest.mock('expo-router', () => {
  const Stack = ({ screenOptions }: { screenOptions: Record<string, unknown> }) => {
    mockStackOptions.push(screenOptions);
    return null;
  };
  Stack.Screen = () => null;
  const Tabs = ({ screenLayout }: { screenLayout: (typeof mockScreenLayouts)[number] }) => {
    mockScreenLayouts.push(screenLayout);
    return null;
  };
  Tabs.Screen = () => null;
  return {
    Stack,
    Tabs,
    useNavigation: () => ({ addListener: () => () => {}, dispatch: () => {} }),
  };
});
jest.mock('@/src/features/settings/notifications/TimeFocusReminder', () => ({
  TimeFocusReminder: () => null,
}));

function setTheme(themeMode: 'light' | 'dark') {
  act(() => {
    useLocalSettingsStore.setState({ themeMode });
    useCloudSettingsStore.setState({ themeMode });
  });
}

function DarkPage({ dark }: { dark: boolean }) {
  useSceneStatusBar(dark ? 'light' : null);
  return <Text>page</Text>;
}

describe('SceneStatusBar', () => {
  beforeEach(() => {
    mockStackOptions.length = 0;
    mockScreenLayouts.length = 0;
  });
  afterEach(() => setTheme('light'));

  it('asks the native screen for the theme of the app, not of the phone', () => {
    setTheme('dark');
    const screen = render(
      <SceneStatusBar>
        <Text>page</Text>
      </SceneStatusBar>,
    );
    const requested = () => screen.UNSAFE_getByType(Screen).props.statusBarStyle;
    expect(requested()).toBe('light');

    setTheme('light');
    expect(requested()).toBe('dark');
  });

  it('gives a dark page light text and takes it back when the page is done', () => {
    setTheme('light');
    const screen = render(<DarkPage dark />, { wrapper: SceneStatusBar });
    const requested = () => screen.UNSAFE_getByType(Screen).props.statusBarStyle;
    expect(requested()).toBe('light');

    screen.rerender(<DarkPage dark={false} />);
    expect(requested()).toBe('dark');
  });

  it('gives the bar back to the theme while the lock covers a dark page', () => {
    setTheme('light');
    const screen = render(<DarkPage dark />, { wrapper: SceneStatusBar });
    const requested = () => screen.UNSAFE_getByType(Screen).props.statusBarStyle;
    const lock = render(<AppLockOverlay onUnlock={jest.fn()} />);
    expect(requested()).toBe('dark');

    lock.unmount();
    expect(requested()).toBe('light');
  });

  it.each([
    ['sign-in', AuthLayout],
    ['legal', LegalLayout],
    ['settings', SettingsLayout],
  ])('sets the style on every page of the %s stack', (_name, Layout) => {
    setTheme('dark');
    render(<Layout />);
    expect(mockStackOptions.at(-1)).toMatchObject({ statusBarStyle: 'light' });
  });

  it('covers the pages of the chat tabs', () => {
    setTheme('dark');
    render(<TabsLayout />);
    const page = render(<>{mockScreenLayouts[0]!({ children: <Text>chat</Text> })}</>);
    expect(page.UNSAFE_getByType(Screen).props.statusBarStyle).toBe('light');
  });
});
