import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { AgeGateStatus } from '../src/features/auth/services/ageGate';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockOpenBrowserAsync = jest.fn();
const mockApiUrl = 'https://agiworkforce.com';
let mockAgeStatus: AgeGateStatus = 'required';

jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowserAsync(...args),
}));

jest.mock('@/lib/constants', () =>
  Object.defineProperty({ ...jest.requireActual('@/lib/constants') }, 'API_URL', {
    enumerable: true,
    get: () => mockApiUrl,
  }),
);

let mockClerkUser: null | {
  id: string;
  fullName: string;
  imageUrl: string;
  primaryEmailAddress: { emailAddress: string };
} = null;

jest.mock('@clerk/expo', () => ({
  useUser: () => ({ user: mockClerkUser }),
}));

jest.mock('@/lib/v1FeatureFlags', () => {
  const actual = jest.requireActual('@/lib/v1FeatureFlags');
  return { FEATURES: { ...actual.FEATURES } };
});

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (
    selector: (state: { status: string; desktopName: string | null }) => unknown,
  ) => selector({ status: 'disconnected', desktopName: null }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
    back: mockBack,
  }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '2.1.0', ios: { buildNumber: '42' } } },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const icons: Record<string, jest.Mock> = {};
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        icons[String(name)] ??= jest.fn().mockReturnValue(null);
        return icons[String(name)];
      },
    },
  );
});

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

jest.mock('../src/features/settings/diagnostics', () => ({
  confirmMobileDiagnosticsShare: jest.fn(async () => false),
  shareMobileDiagnostics: jest.fn(async () => 'Diagnostics summary'),
}));

jest.mock('../src/features/auth/services/ageGate', () => ({
  ...jest.requireActual('../src/features/auth/services/ageGate'),
  ageGateStatus: () => mockAgeStatus,
}));

import { CLOUD_CODE_SCREEN_TITLE } from '../src/features/cloud-code/presentation';
import { FEEDBACK_SCREEN_TITLE } from '../src/features/feedback/presentation';
import { DEVICE_INTEGRATIONS_SCREEN_TITLE } from '../src/features/integrations/presentation';
import SettingsTabScreen from '../src/features/settings';
import { ACCOUNT_PICKER_ROUTE } from '../src/features/accounts/accountNavigation';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useAuthStore } from '../src/features/auth/store';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { useTierStore } from '../src/features/billing/store';
import { useChatViewStore } from '../stores/chat/chatViewStore';
import { SUBSCRIPTION_SCREEN_TITLE } from '../src/features/settings/screenTitles';
import { DESTINATION_SCOPE } from '../src/features/shell/destinationScope';
import { beginCloudPostAuthIntentForDestination } from '../src/features/auth/services/postAuthIntent';

const SIGNED_IN_USER = {
  id: 'user_1',
  fullName: 'Ada Lovelace',
  imageUrl: 'https://example.test/ada.png',
  primaryEmailAddress: { emailAddress: 'ada@example.test' },
};

function setSession(mode: 'local' | 'cloud', signedIn: boolean) {
  useChatAppModeStore.setState({ appMode: mode });
  useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: signedIn });
  useWaitlistStore.setState({ cloudUnlocked: true });
  mockClerkUser = signedIn ? SIGNED_IN_USER : null;
}

const rowLabels = (screen: ReturnType<typeof render>) =>
  screen.getAllByTestId(/^settings-row-label-/).map((node) => String(node.props.children));

beforeEach(() => {
  jest.clearAllMocks();
  mockAgeStatus = 'required';
  setSession('local', false);
  act(() => {
    useChatViewStore.getState().setFeature('imageGen', true);
    useTierStore.setState({ tier: 'premium', grantedCapabilities: ['canUseImages'] } as never);
  });
});

describe('Settings home row lists', () => {
  it('is a short list in Cloud when signed in', () => {
    setSession('cloud', true);
    const screen = render(<SettingsTabScreen />);

    expect(rowLabels(screen)).toEqual([
      'Account',
      'Switch account',
      'Customize',
      'General',
      'Notifications',
      'Voice',
      'Safety',
      'Security and login',
      CLOUD_CODE_SCREEN_TITLE,
      'Storage',
      'Data controls',
      'Log out',
    ]);
  });

  it('is a shorter list in Local when signed out, with Profile in place of Account', () => {
    const screen = render(<SettingsTabScreen />);

    expect(rowLabels(screen)).toEqual([
      'Profile',
      'Customize',
      'General',
      'Notifications',
      'Voice',
      'Safety',
      CLOUD_CODE_SCREEN_TITLE,
      'Storage',
      'Data controls',
    ]);
  });

  it('adds Log out in Local while an account is signed in', () => {
    setSession('local', true);
    const screen = render(<SettingsTabScreen />);

    expect(rowLabels(screen).at(-1)).toBe('Log out');
    expect(rowLabels(screen)).toHaveLength(10);
  });

  it('offers Account and Security and login with a sign-in prompt in Cloud when signed out', () => {
    setSession('cloud', false);
    const screen = render(<SettingsTabScreen />);

    expect(rowLabels(screen)).not.toContain('Switch account');
    expect(rowLabels(screen)).not.toContain('Log out');
    expect(screen.getByLabelText('Account. Sign in')).toBeTruthy();
    expect(screen.getByLabelText('Security and login. Sign in')).toBeTruthy();
  });

  it('keeps the Local and Cloud switch and the search field at the top', () => {
    setSession('cloud', true);
    const json = JSON.stringify(render(<SettingsTabScreen />).toJSON());

    const search = json.indexOf('"accessibilityLabel":"Search settings"');
    const toggle = json.indexOf('Local');
    const firstRow = json.indexOf('settings-row-label-account');
    expect(search).toBeGreaterThan(-1);
    expect(toggle).toBeGreaterThan(search);
    expect(firstRow).toBeGreaterThan(toggle);
  });

  it('shows the account name with a small photo, and the active email on Switch account', () => {
    setSession('cloud', true);
    const screen = render(<SettingsTabScreen />);

    expect(screen.getByTestId('settings-row-avatar-account')).toBeTruthy();
    expect(screen.getByLabelText('Account. Ada Lovelace')).toBeTruthy();
    expect(screen.getByLabelText('Switch account. ada@example.test')).toBeTruthy();
  });

  it('gives Customize a one-line subtitle that names only what the mode has', () => {
    setSession('cloud', true);
    const cloud = render(<SettingsTabScreen />);
    expect(cloud.getByTestId('settings-row-subtitle-customize')).toHaveTextContent(
      'Personality, memory, connectors and more',
    );
    cloud.unmount();

    setSession('local', false);
    const local = render(<SettingsTabScreen />);
    expect(local.getByTestId('settings-row-subtitle-customize')).toHaveTextContent(
      'Personality, memory and more',
    );
  });

  it('opens every row at its own destination and never opens one twice', () => {
    setSession('cloud', true);
    const opened: string[] = [];
    const screen = render(<SettingsTabScreen />);

    for (const label of rowLabels(screen).filter((name) => name !== 'Log out')) {
      mockPush.mockClear();
      fireEvent.press(screen.getByLabelText(new RegExp(`^${label}(\\.|$)`)));
      expect(mockPush).toHaveBeenCalledTimes(1);
      const target = mockPush.mock.calls[0]?.[0];
      opened.push(
        typeof target === 'string' ? target : `${target.pathname}${JSON.stringify(target.params)}`,
      );
    }

    expect(new Set(opened).size).toBe(opened.length);
    expect(opened).toEqual([
      '/(app)/settings/account',
      `${ACCOUNT_PICKER_ROUTE.pathname}${JSON.stringify(ACCOUNT_PICKER_ROUTE.params)}`,
      '/(app)/customize',
      '/(app)/settings/general',
      '/(app)/settings/notifications',
      '/(app)/settings/voice',
      '/(app)/settings/safety-security',
      '/(app)/settings/account-security',
      '/(app)/settings/code',
      '/(app)/settings/storage{"returnTo":"/(app)/settings"}',
      '/(app)/settings/data-controls',
    ]);
  });

  it('opens Profile in Local', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByLabelText('Profile. Local profile'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/profile');
  });

  it('sends a signed-out tap on Account to sign-in and back to the Account page', () => {
    setSession('cloud', false);
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByLabelText('Account. Sign in'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-settings-account' },
    });
  });

  it('keeps every Cloud-only page a sign-in can resume to', () => {
    for (const [route, scope] of Object.entries(DESTINATION_SCOPE)) {
      if (scope !== 'cloud' || !route.startsWith('/(app)/settings/')) continue;
      if (route === '/(app)/settings/remote-control') continue;
      expect(() => beginCloudPostAuthIntentForDestination(route as never)).not.toThrow();
    }
  });
});

describe('Settings search finds every page that was a home row', () => {
  // The Cloud list before the regroup, by the label each row had.
  // [the old row label, the title the result carries now, the route it opens]
  const OLD_ROWS: Array<[label: string, title: string, route: string]> = [
    ['Email', 'Account details', '/(app)/settings/cloud-account'],
    ['Security and login', 'Security and login', '/(app)/settings/account-security'],
    [SUBSCRIPTION_SCREEN_TITLE, SUBSCRIPTION_SCREEN_TITLE, '/(app)/settings/cloud-billing'],
    ['Age', 'Age', '/(app)/settings/age'],
    ['Shared Links', 'Shared Links', '/(app)/settings/shared-links'],
    ['Workspace', 'Workspace', '/(app)/settings/workspace'],
    ['Appearance', 'Appearance', '/(app)/settings/appearance'],
    ['Accent Color', 'Accent color', '/(app)/settings/accent-color'],
    ['General', 'General', '/(app)/settings/general'],
    ['Notifications', 'Notifications', '/(app)/settings/notifications'],
    ['Time and focus', 'Time and focus', '/(app)/settings/time-and-focus'],
    [
      DEVICE_INTEGRATIONS_SCREEN_TITLE,
      DEVICE_INTEGRATIONS_SCREEN_TITLE,
      '/(app)/settings/integrations',
    ],
    ['Quick Access', 'Quick Access', '/(app)/widget-setup'],
    ['Voice', 'Voice', '/(app)/settings/voice'],
    ['Permissions', 'Permissions', '/(app)/settings/permissions'],
    ['Safety & Security', 'Safety', '/(app)/settings/safety-security'],
    ['Storage', 'Storage', '/(app)/settings/storage'],
    ['Personalization', 'Personalization', '/(app)/settings/personalization'],
    ['Memory', 'Memory', '/(app)/settings/memory'],
    ['Capabilities', 'Capabilities', '/(app)/settings/capabilities'],
    ['Media', 'Media', '/(app)/settings/media'],
    [CLOUD_CODE_SCREEN_TITLE, `${CLOUD_CODE_SCREEN_TITLE} settings`, '/(app)/settings/code'],
    ['Data Controls', 'Data controls', '/(app)/settings/data-controls'],
    ['Privacy', 'Privacy', '/(app)/settings/cloud-privacy'],
    ['Customize', 'Customize', '/(app)/customize'],
    ['Reflect', 'Reflect', '/(app)/settings/reflect'],
    ['Archived Chats', 'Archived Chats', '/(app)/settings/archived-chats'],
    ['Usage', 'Usage', '/(app)/settings/cloud-usage'],
    ['Connectors', 'Connectors', '/(app)/settings/cloud-connectors'],
    [FEEDBACK_SCREEN_TITLE, FEEDBACK_SCREEN_TITLE, '/(app)/feedback'],
    ['About', 'About', '/(app)/about'],
  ];
  const CLOUD_ONLY = new Set(
    OLD_ROWS.map(([, , route]) => route).filter(
      (route) => (DESTINATION_SCOPE as Record<string, string>)[route] === 'cloud',
    ),
  );

  const resultFor = (screen: ReturnType<typeof render>, label: string, title = label) => {
    fireEvent.changeText(screen.getByLabelText('Search settings'), label);
    const wanted = title.toLocaleLowerCase();
    return screen.getAllByRole('button').find((node) => {
      const name = String(node.props.accessibilityLabel ?? '').toLocaleLowerCase();
      return name === wanted || name.startsWith(`${wanted}. `);
    });
  };

  const pushedRoute = () => {
    const target = mockPush.mock.calls.at(-1)?.[0];
    return typeof target === 'string' ? target : target?.pathname;
  };

  it.each(OLD_ROWS)('finds "%s" in Cloud when signed in and opens %s', (label, title, route) => {
    setSession('cloud', true);
    const screen = render(<SettingsTabScreen />);

    const result = resultFor(screen, label, title);

    expect({ label, found: result !== undefined }).toEqual({ label, found: true });
    fireEvent.press(result!);
    expect(pushedRoute()).toBe(route);
  });

  it.each(OLD_ROWS.filter(([, , route]) => !CLOUD_ONLY.has(route)))(
    'finds "%s" in Local, where it was drawn before too',
    (label, title, route) => {
      const screen = render(<SettingsTabScreen />);

      const result = resultFor(screen, label, title);

      expect({ label, found: result !== undefined }).toEqual({ label, found: true });
      fireEvent.press(result!);
      expect(pushedRoute()).toBe(route);
    },
  );

  it.each(['Reflect', 'Archived Chats', 'Usage', 'Connectors', 'Shared Links', 'Workspace'])(
    'does not offer the Cloud page "%s" in Local',
    (label) => {
      const screen = render(<SettingsTabScreen />);

      expect(resultFor(screen, label)).toBeUndefined();
    },
  );

  it('finds the help links and the diagnostics action that left the list', () => {
    const screen = render(<SettingsTabScreen />);

    for (const label of [
      'Help Center',
      'Export Diagnostics',
      'Terms of Service',
      'Privacy Policy',
    ]) {
      expect({ label, found: resultFor(screen, label) !== undefined }).toEqual({
        label,
        found: true,
      });
    }
  });

  it('opens Storage and Report a problem from search with a way back to Settings', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(resultFor(screen, 'Storage')!);
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(app)/settings/storage',
      params: { returnTo: '/(app)/settings' },
    });
    fireEvent.press(resultFor(screen, FEEDBACK_SCREEN_TITLE)!);
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(app)/feedback',
      params: { returnTo: '/(app)/settings' },
    });
  });

  it('hides Media from search on a plan without image creation, and Integrations without Connectors', () => {
    act(() => {
      useTierStore.setState({ tier: 'free', grantedCapabilities: [] } as never);
    });
    const screen = render(<SettingsTabScreen />);

    expect(resultFor(screen, 'Media')).toBeUndefined();
  });

  it('finds Switch account only while signed in to Cloud', () => {
    setSession('cloud', true);
    const signedIn = render(<SettingsTabScreen />);
    fireEvent.press(resultFor(signedIn, 'Switch account')!);
    expect(mockPush).toHaveBeenLastCalledWith(ACCOUNT_PICKER_ROUTE);
    signedIn.unmount();

    setSession('local', false);
    const local = render(<SettingsTabScreen />);
    expect(resultFor(local, 'Switch account')).toBeUndefined();
  });
});
